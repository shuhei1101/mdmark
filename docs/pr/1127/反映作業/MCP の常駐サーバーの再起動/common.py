"""MCP の常駐サーバー（systemd --user の unit mdmark-mcp）の状態の取得と再起動。"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import TYPE_CHECKING, cast

if TYPE_CHECKING:
    import http.client

sys.dont_write_bytecode = True

UNIT = "mdmark-mcp"
MCP_URL = "http://127.0.0.1:8782/mcp"
REPO = "shuhei1101/mdmark"
# 変更を含む配布物の CLI のみが持つ、設定のキーの文字
CHANGE_MARK = "check.map.idLinks.mode"
# 切り戻しに使用する、再起動の前に稼働していた commit の記録
STATE_FILE = Path.home() / ".local/state/mdmark/restart-pr1127.json"
# 切り戻しが配置する、稼働する commit を固定する unit の上書き
OVERRIDE_FILE = Path.home() / f".config/systemd/user/{UNIT}.service.d/rollback-pr1127.conf"
READ_TIMEOUT_SECONDS = 30
# 再起動の停止を待つ上限: systemd の停止の既定の上限（TimeoutStopSec の 90 秒）に余裕を加えた値
SYSTEMCTL_TIMEOUT_SECONDS = 100
# 起動は npx が GitHub から配布物を取得し直す。複製での実測の最大 124 秒の約 2 倍（スクリプト全体の待ちの上限は index.yaml の説明）
START_TIMEOUT_SECONDS = 240
START_INTERVAL_SECONDS = 2

SAMPLE_FILES = {
    "mdmark.config.yaml": "index: index.yaml\ncheck:\n  map:\n    idLinks:\n      mode: warn\n",
    "index.yaml": "schema: 2\ndocs:\n  - id: sample\n    path: sample.mark.md\n    title: 見本\n",
    "sample.mark.md": '# 見本\n\n<!-- map: {"title": "見本"} -->\n\n```mermaid\nflowchart LR\n  A[受付]\n  click A "id:SC-1"\n```\n\n<!-- /map -->\n',
}


def command_text(*, name: str, args: list[str], timeout: int = READ_TIMEOUT_SECONDS) -> str:
    """コマンドを実行して出力を返却する（失敗したら stderr を含む RuntimeError）。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise RuntimeError(msg)
    result = subprocess.run(
        [path, *args], capture_output=True, text=True, timeout=timeout, check=False
    )
    if result.returncode != 0:
        msg = f"{name} {' '.join(args)}: {result.stderr.strip()}"
        raise RuntimeError(msg)
    return result.stdout.strip()


def systemctl(*args: str) -> str:
    """systemd --user の操作を実行する。"""
    return command_text(name="systemctl", args=["--user", *args], timeout=SYSTEMCTL_TIMEOUT_SECONDS)


def mcp_result(*, method: str, params: dict[str, object]) -> dict[str, object]:
    """常駐サーバーの MCP のメソッドを 1 回呼び、結果のオブジェクトを返却する。"""
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    request = urllib.request.Request(
        MCP_URL,
        data=json.dumps(body).encode(),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        },
    )
    with cast(
        "http.client.HTTPResponse",
        urllib.request.urlopen(request, timeout=READ_TIMEOUT_SECONDS),  # noqa: S310 固定のローカルの URL
    ) as response:
        text = response.read().decode()
    lines = [line.removeprefix("data: ") for line in text.splitlines() if line.startswith("data: ")]
    answer = cast("dict[str, dict[str, object]]", json.loads(lines[0] if lines else text))
    return answer.get("result", {})


def server_version() -> str:
    """稼働中の常駐サーバーの配布物のバージョンを返却する。"""
    result = mcp_result(
        method="initialize",
        params={
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "reflection-pr1127", "version": "1"},
        },
    )
    return cast("dict[str, str]", result.get("serverInfo", {})).get("version", "")


def is_updated() -> bool:
    """稼働中の `check` が、`id:` のリンク先を警告にする設定を適用するか。"""
    with tempfile.TemporaryDirectory(prefix="mdmark-1127-") as name:
        folder = Path(name)
        for file, content in SAMPLE_FILES.items():
            _ = (folder / file).write_text(content, encoding="utf-8")
        result = mcp_result(
            method="tools/call",
            params={
                "name": "check",
                "arguments": {"project_dir": str(folder)},
            },
        )
    text = json.dumps(result, ensure_ascii=False)
    if "issues" not in text:
        msg = f"check の応答にずれの一覧がありません: {text}"
        raise RuntimeError(msg)
    return "map_invalid_value" in text


def develop_has_change() -> bool:
    """develop の配布物の CLI に、変更が入っているか。"""
    text = command_text(
        name="gh",
        args=[
            "api",
            "-H",
            "Accept: application/vnd.github.raw",
            f"repos/{REPO}/contents/dist/cli.js?ref=develop",
        ],
    )
    return CHANGE_MARK in text


def running_commit() -> str:
    """稼働中の常駐サーバーを npx が取得した commit を返却する（取得できなければ空文字）。"""
    control = systemctl("show", UNIT, "--property=ControlGroup", "--value")
    for pid in Path(f"/sys/fs/cgroup{control}/cgroup.procs").read_text(encoding="utf-8").split():
        line = Path(f"/proc/{pid}/cmdline").read_bytes().decode().replace("\0", " ")
        found = re.search(r"(/\S+/_npx/[0-9a-f]+)/node_modules/\.bin/mdmark", line)
        if found is None:
            continue
        lock = (Path(found[1]) / "package-lock.json").read_text(encoding="utf-8")
        commit = re.search(rf"github\.com/{REPO}\.git#([0-9a-f]{{40}})", lock)
        if commit is not None:
            return commit[1]
    return ""


def restart() -> bool:
    """unit を再起動し、MCP の応答が返るまで上限つきで待つ。"""
    _ = systemctl("daemon-reload")
    _ = systemctl("restart", UNIT)
    deadline = time.monotonic() + START_TIMEOUT_SECONDS
    reason = ""
    while time.monotonic() < deadline:
        try:
            version = server_version()
        except (urllib.error.URLError, ConnectionError, TimeoutError) as error:
            # 待ち受けの前: 上限まで再取得する
            reason = str(error)
            time.sleep(START_INTERVAL_SECONDS)
        else:
            print(f"常駐サーバーの応答: ok（{version}）")
            return True
    print("常駐サーバーの応答: failed")
    print(
        f"systemctl --user restart {UNIT}: {START_TIMEOUT_SECONDS} 秒以内に応答しません: {reason}"
    )
    return False
