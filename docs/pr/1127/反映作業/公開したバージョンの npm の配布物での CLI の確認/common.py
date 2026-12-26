"""公開したパッケージを一時フォルダへ取得し、CLI の全てのコマンドを確認する処理。"""

import json
import os
import shutil
import signal
import socket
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

REPO = "shuhei1101/mdmark"
PR_NUMBER = "1127"
PACKAGE = "@shuhei_nishikawa/mdmark"
REGISTRY_URL = f"https://registry.npmjs.org/{PACKAGE}"
# 1 回の読み取りの打ち切り（GitHub・npm の応答が数秒で返るのに対し余裕を持たせる）
READ_TIMEOUT_SECONDS = 30
# 取得と CLI の 1 回の実行の打ち切り（手元の実測は、取得が約 6 秒、CLI が 1〜2 秒。最も重い取得の 10 倍）
COMMAND_TIMEOUT_SECONDS = 60
# 常駐サーバーの待ち受けの確認の間隔と上限（手元の実測は 4 秒以内）
SERVE_INTERVAL_SECONDS = 1
SERVE_TIMEOUT_SECONDS = 40

CONFIG = """version: {version}
index: index.yaml
check:
  map:
    idLinks:
      mode: {mode}
build:
  include: ["*.mark.md"]
  out: out/docs.html
"""
INDEX = """schema: 2
docs:
  - id: sample
    path: sample.mark.md
    title: 見本
"""
SAMPLE = """# 見本

<!-- map: {"title": "見本"} -->

```mermaid
flowchart LR
  A[受付]
  click A "id:SC-1"
```

<!-- /map -->
"""


def require_command(name: str) -> str:
    """コマンドの絶対パスを返却する（無ければ RuntimeError）。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise RuntimeError(msg)
    return path


def gh_text(*args: str) -> str:
    """gh を実行して出力を返却する（失敗したら stderr を含む RuntimeError）。"""
    result = subprocess.run(
        [require_command("gh"), *args],
        capture_output=True,
        text=True,
        timeout=READ_TIMEOUT_SECONDS,
        check=False,
    )
    if result.returncode != 0:
        msg = f"gh {' '.join(args)}: {result.stderr.strip()}"
        raise RuntimeError(msg)
    return result.stdout.strip()


def merge_commit() -> str:
    """この作業 PR のマージの commit を返却する（マージの前は空文字）。"""
    return gh_text(
        "pr",
        "view",
        PR_NUMBER,
        "--repo",
        REPO,
        "--json",
        "mergeCommit",
        "--jq",
        ".mergeCommit.oid // empty",
    )


def contains_commit(*, base: str, target: str) -> bool:
    """`target` の履歴に `base` の commit が含まれるか。"""
    status = gh_text("api", f"repos/{REPO}/compare/{base}...{target}", "--jq", ".status")
    return status in {"ahead", "identical"}


def dist_tag(name: str) -> str:
    """npm の registry の dist-tag が指すバージョンを返却する（無ければ空文字）。"""
    request = urllib.request.Request(REGISTRY_URL, headers={"Accept": "application/json"})
    with cast(
        "http.client.HTTPResponse",
        urllib.request.urlopen(request, timeout=READ_TIMEOUT_SECONDS),  # noqa: S310 固定の https の URL
    ) as response:
        body = cast("dict[str, dict[str, str]]", json.loads(response.read()))
    return body.get("dist-tags", {}).get(name, "")


def run_cli(*, root: Path, site: Path, args: list[str]) -> tuple[int, str]:
    """取得したパッケージの CLI を実行し、終了コードと出力を返却する。"""
    command = [require_command("npx"), "--no", "--prefix", str(root), "--", "mdmark", *args]
    result = subprocess.run(
        command,
        cwd=site,
        env=isolated_env(root),
        capture_output=True,
        text=True,
        timeout=COMMAND_TIMEOUT_SECONDS,
        check=False,
    )
    return result.returncode, result.stdout + result.stderr


def isolated_env(root: Path) -> dict[str, str]:
    """端末の設定と状態のフォルダを、一時フォルダの中に限定した環境変数。"""
    return {
        **os.environ,
        "MDMARK_CONFIG": str(root / "settings.yaml"),
        "MDMARK_STATE_DIR": str(root / "state"),
    }


def report(*, name: str, ok: bool, detail: str) -> bool:
    """結果の行を出し、失敗では詳細も出す。"""
    print(f"{name}: {'ok' if ok else 'failed'}")
    if not ok:
        print(detail.strip())
    return ok


def write_site(*, site: Path, version: str, mode: str) -> None:
    """`id:` のリンク先を持つ文書のフォルダを作る。"""
    site.mkdir(exist_ok=True)
    _ = (site / "mdmark.config.yaml").write_text(
        CONFIG.format(version=version, mode=mode), encoding="utf-8"
    )
    _ = (site / "index.yaml").write_text(INDEX, encoding="utf-8")
    _ = (site / "sample.mark.md").write_text(SAMPLE, encoding="utf-8")


def check_commands(*, root: Path, css_version: str) -> bool:
    """`serve` 以外の全てのコマンドを実行し、期待する結果かを確認する。"""
    results: list[bool] = []

    def expect(*, args: list[str], code: int, text: str = "", output: Path | None = None) -> None:
        """終了コード・出力の文字・作られるファイルを確認する。"""
        actual, printed = run_cli(root=root, site=site, args=args)
        ok = actual == code and text in printed and (output is None or output.exists())
        results.append(
            report(name=f"mdmark {' '.join(args)}", ok=ok, detail=f"終了コード {actual}\n{printed}")
        )

    site = root / "site"
    write_site(site=site, version=css_version.split("+")[0], mode="skip")
    expect(args=["--version"], code=0, text=css_version)
    expect(args=["init", "../init"], code=0, output=root / "init" / "mdmark.config.yaml")
    expect(args=["check"], code=0)
    expect(
        args=["export", "sample.mark.md", "--out", "out/sample.html"],
        code=0,
        output=site / "out" / "sample.html",
    )
    expect(
        args=["export-markdown", "sample.mark.md", "--out", "out/md"],
        code=0,
        output=site / "out" / "md",
    )
    expect(args=["build"], code=0, output=site / "out" / "docs.html")
    expect(args=["upgrade", "--plan"], code=0)
    # 今回追加した点検の設定: 警告にすると、ずれが 1 件になる
    write_site(site=site, version=css_version.split("+")[0], mode="warn")
    expect(args=["check"], code=1, text="map_invalid_value")
    return all(results)


def check_serve(root: Path) -> bool:
    """空きポートで `serve` を起動し、MCP の初期化に応答するかを確認して止める。"""
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = cast("tuple[str, int]", probe.getsockname())[1]
    body = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "reflection-check", "version": "1"},
        },
    }
    request = urllib.request.Request(
        f"http://127.0.0.1:{port}/mcp",
        data=json.dumps(body).encode(),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        },
    )
    log = root / "serve.log"
    with log.open("w", encoding="utf-8") as output:
        process = subprocess.Popen(
            [require_command("npx"), "--no", "--prefix", str(root), "--", "mdmark", "serve"],
            cwd=root,
            env={**isolated_env(root), "MDMARK_PORT": str(port)},
            stdout=output,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        answer = ""
        try:
            deadline = time.monotonic() + SERVE_TIMEOUT_SECONDS
            while time.monotonic() < deadline and process.poll() is None:
                try:
                    with cast(
                        "http.client.HTTPResponse",
                        urllib.request.urlopen(request, timeout=READ_TIMEOUT_SECONDS),  # noqa: S310 自分で起動したローカルのサーバー
                    ) as response:
                        answer = response.read().decode()
                    break
                except urllib.error.URLError:
                    # 待ち受けの前: 上限まで再取得する
                    time.sleep(SERVE_INTERVAL_SECONDS)
        finally:
            # npx が起動した子のプロセスも含めて止める
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
            _ = process.wait(timeout=COMMAND_TIMEOUT_SECONDS)
    return report(
        name="mdmark serve", ok='"name":"mdmark"' in answer, detail=log.read_text(encoding="utf-8")
    )


def check_package(*, spec: str, css_version: str) -> bool:
    """`spec` のみを `npm install` した一時フォルダで、CLI の全てのコマンドを確認する。"""
    with tempfile.TemporaryDirectory(prefix="mdmark-1127-") as name:
        root = Path(name)
        _ = (root / "package.json").write_text('{"private": true}\n', encoding="utf-8")
        result = subprocess.run(
            [require_command("npm"), "install", "--no-audit", "--no-fund", spec],
            cwd=root,
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT_SECONDS,
            check=False,
        )
        if not report(
            name=f"npm install {spec}",
            ok=result.returncode == 0,
            detail=result.stdout + result.stderr,
        ):
            return False
        commands = check_commands(root=root, css_version=css_version)
        return check_serve(root) and commands
