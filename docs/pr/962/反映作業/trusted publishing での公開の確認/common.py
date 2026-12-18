"""trusted publishing での公開の確認の疎通確認・実行・確認が使用する定数と読み取り。"""

import base64
import http
import http.client
import json
import re
import subprocess
import urllib.error
import urllib.request
from typing import cast

REPO = "shuhei1101/mdmark"
WORKFLOW = "develop-dist.yml"
BRANCH = "develop"
PUBLISH_STEP = "npm へ公開する"
REGISTRY_URL = "https://registry.npmjs.org/@shuhei_nishikawa/mdmark"
# 1 回の読み取りの打ち切り（GitHub・npm の応答が数秒で返るのに対し余裕を持たせる）
TIMEOUT_SECONDS = 30
# 配布物の CSS の先頭のバージョンの宣言
CSS_VERSION = re.compile(r'--mdmark-version:"v(\d+\.\d+\.\d+)\+develop\.([0-9a-f]+)"')


def run(command: list[str], timeout: int = TIMEOUT_SECONDS) -> subprocess.CompletedProcess[str]:
    """コマンドを実行して結果を返却する。"""
    return subprocess.run(command, capture_output=True, text=True, timeout=timeout, check=False)


def gh_json(args: list[str]) -> object:
    """gh を実行して JSON の出力を返却する（失敗したら RuntimeError）。"""
    result = run(["gh", *args])
    if result.returncode != 0:
        message = f"gh {' '.join(args)}: {result.stderr.strip()}"
        raise RuntimeError(message)
    return cast("object", json.loads(result.stdout or "null"))


def report_failure(step: str, command: list[str] | str, stderr: str) -> None:
    """失敗の行と、実行したコマンド・stderr を出す。"""
    print(f"{step}: failed")
    print(f"コマンド: {command if isinstance(command, str) else ' '.join(command)}")
    if stderr:
        print(stderr.rstrip())


def has_npm_token() -> bool:
    """リポジトリの secret に NPM_TOKEN があるかを返却する。"""
    secrets = gh_json(["secret", "list", "--repo", REPO, "--json", "name"])
    entries = cast("list[object]", secrets if isinstance(secrets, list) else [])
    return any(
        isinstance(entry, dict) and cast("dict[str, object]", entry).get("name") == "NPM_TOKEN"
        for entry in entries
    )


def develop_npm_version() -> str:
    """develop の先頭の dist/index.css の --mdmark-version から npm のバージョンを返却する。"""
    content = gh_json(["api", f"repos/{REPO}/contents/dist/index.css?ref={BRANCH}"])
    encoded = (
        cast("dict[str, object]", content).get("content") if isinstance(content, dict) else None
    )
    css = base64.b64decode(str(encoded or "")).decode("utf-8")
    matched = CSS_VERSION.search(css)
    if matched is None:
        message = "develop の dist/index.css に develop のビルドのバージョンがありません"
        raise RuntimeError(message)
    return f"{matched.group(1)}-develop.g{matched.group(2)}"


def published_versions() -> list[str]:
    """npm に公開済みのバージョンを返却する（パッケージが無ければ空）。"""
    request = urllib.request.Request(REGISTRY_URL, headers={"Accept": "application/json"})
    try:
        response = cast(
            "http.client.HTTPResponse",
            urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS),  # noqa: S310 固定の https の URL
        )
    except urllib.error.HTTPError as error:
        if error.code == http.HTTPStatus.NOT_FOUND:
            return []
        raise
    with response:
        document = cast("object", json.loads(response.read()))
    versions = (
        cast("dict[str, object]", document).get("versions") if isinstance(document, dict) else None
    )
    return (
        [str(name) for name in cast("dict[object, object]", versions)]
        if isinstance(versions, dict)
        else []
    )
