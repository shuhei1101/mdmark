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
REPO_URL = f"https://github.com/{REPO}.git"
FETCH_REF = "refs/reflection/pr1175-restart"
# 常駐サーバーが返却するバージョン（develop の配布物は、ビルド元の commit の短縮 SHA を持つ）
VERSION_PATTERN = re.compile(r"(?P<tag>v\d+\.\d+\.\d+)(?:\+develop\.(?P<source>[0-9a-f]+))?")
# 変更を含む配布物の CSS のみが持つ、印刷で参加者の行の位置を図の上端に戻す規則（書き出した HTML では class の接頭辞が変わるため、接頭辞を含めない）
CHANGE_MARK = "-diagram-seq-heads{transform:none!important}"
# 切り戻しに使用する、再起動の前に稼働していた commit の記録
STATE_FILE = Path.home() / ".local/state/mdmark/restart-pr1175.json"
# 切り戻しが配置する、稼働する commit を固定する unit の上書き
OVERRIDE_FILE = Path.home() / f".config/systemd/user/{UNIT}.service.d/rollback-pr1175.conf"
# 稼働中のサーバーの状態
UPDATED = "更新済み"
OUTDATED = "更新前"
NO_RESPONSE = "応答なし"
READ_TIMEOUT_SECONDS = 30
# 再起動の停止を待つ上限: systemd の停止の既定の上限（TimeoutStopSec の 90 秒）に余裕を加えた値
SYSTEMCTL_TIMEOUT_SECONDS = 100
# 起動は npx が GitHub から配布物を取得し直す。複製での実測の最大 124 秒の約 2 倍（スクリプト全体の待ちの上限は index.yaml の説明）
START_TIMEOUT_SECONDS = 240
START_INTERVAL_SECONDS = 2

# シーケンス図の文書
SAMPLE_FILES = {
    "mdmark.config.yaml": "index: index.yaml\n",
    "index.yaml": "schema: 2\ndocs:\n  - id: sample\n    path: sample.mark.md\n    title: 見本\n",
    "sample.mark.md": """# 見本

<!-- map: {"title":"見本"} -->

```mermaid
sequenceDiagram
  participant a as 甲
  participant b as 乙
  a->>b: 依頼
```

<!-- /map -->
""",
}
SAMPLE_OUT = "out.html"
# 書き出した HTML は、図の定義を持つ
MAP_MARK = "sequenceDiagram"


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
            "clientInfo": {"name": "reflection-pr1175", "version": "1"},
        },
    )
    return cast("dict[str, str]", result.get("serverInfo", {})).get("version", "")


def is_updated() -> bool:
    """稼働中の `export_html` が、参加者の行の位置を印刷で戻す CSS を埋めるか。"""
    with tempfile.TemporaryDirectory(prefix="mdmark-1175-") as name:
        folder = Path(name)
        for file, content in SAMPLE_FILES.items():
            _ = (folder / file).write_text(content, encoding="utf-8")
        result = mcp_result(
            method="tools/call",
            params={
                "name": "export_html",
                "arguments": {
                    "project_dir": str(folder),
                    "file": "sample.mark.md",
                    "out": SAMPLE_OUT,
                    "keep_traces": True,
                },
            },
        )
        out = folder / SAMPLE_OUT
        if not out.exists():
            msg = f"export_html が書き出しません: {json.dumps(result, ensure_ascii=False)}"
            raise RuntimeError(msg)
        html = out.read_text(encoding="utf-8")
    if MAP_MARK not in html:
        msg = "書き出した HTML に、見本の図の定義がありません"
        raise RuntimeError(msg)
    return CHANGE_MARK in html


def probe() -> str:
    """稼働中のサーバーの状態を、更新済み・更新前・応答なしのどれかで返却する。"""
    try:
        return UPDATED if is_updated() else OUTDATED
    except urllib.error.URLError, ConnectionError, TimeoutError:
        # unit が active でも、npx の取得中などで待ち受けていない
        return NO_RESPONSE


def recorded_commit() -> str:
    """前の実行が記録した、再起動の前に稼働していた commit を返却する（無ければ空文字）。"""
    if not STATE_FILE.exists():
        return ""
    return cast("dict[str, str]", json.loads(STATE_FILE.read_text(encoding="utf-8")))["commit"]


def develop_has_change() -> bool:
    """develop の、HTML に埋める CSS の配布物に、変更が入っているか。"""
    text = command_text(
        name="gh",
        args=[
            "api",
            "-H",
            "Accept: application/vnd.github.raw",
            f"repos/{REPO}/contents/dist/index.css?ref=develop",
        ],
    )
    return CHANGE_MARK in text


def running_commit() -> str:
    """稼働中のサーバーが返却するバージョンから、その配布物を持つ commit を求める（求められなければ空文字）。

    npx のキャッシュは、ほかのプロセスが同じ参照で起動すると新しい commit に置き換わるため、参照しない。
    """
    found = VERSION_PATTERN.fullmatch(server_version())
    if found is None:
        return ""
    # origin/develop を書き換えないよう、作業に固有の ref へ取得する
    _ = command_text(
        name="git", args=["fetch", "--quiet", REPO_URL, f"+refs/heads/develop:{FETCH_REF}"]
    )
    if found["source"] is None:
        # タグのバージョンの配布物
        lines = command_text(name="git", args=["ls-remote", REPO_URL, f"refs/tags/{found['tag']}"])
        return lines.split("\t")[0]
    return command_text(
        name="git",
        args=[
            "log",
            FETCH_REF,
            "--max-count=1",
            "--format=%H",
            "--fixed-strings",
            f"--grep=develop の配布物を再作成する（{found['source']}）",
        ],
    )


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
