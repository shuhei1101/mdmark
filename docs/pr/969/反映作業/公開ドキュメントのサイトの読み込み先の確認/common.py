"""公開ドキュメントのサイトの読み込み先の確認が使用する値の取得。"""

import json
import re
import shutil
import subprocess
import sys
import urllib.request
from typing import TYPE_CHECKING, cast

if TYPE_CHECKING:
    import http.client

sys.dont_write_bytecode = True

REPO = "shuhei1101/mdmark"
SITE_URL = "https://shuhei1101.github.io/mdmark/"
DIST_PREFIX = "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@"
COMMIT_MESSAGE = re.compile(r"^公開ドキュメントのサイトの読み込み先を (\S+) にする$")
TIMEOUT_SECONDS = 30
HTTP_OK = 200


def gh_api(path: str) -> dict[str, object]:
    """gh api で JSON のオブジェクトを取得する（失敗したら stderr を含む RuntimeError）。"""
    gh = shutil.which("gh")
    if gh is None:
        msg = "gh が PATH にありません"
        raise RuntimeError(msg)
    result = subprocess.run(
        [gh, "api", path], capture_output=True, text=True, timeout=TIMEOUT_SECONDS, check=False
    )
    if result.returncode != 0:
        msg = f"gh api {path}: {result.stderr.strip()}"
        raise RuntimeError(msg)
    body = cast("object", json.loads(result.stdout))
    if not isinstance(body, dict):
        msg = f"gh api {path} の応答がオブジェクトではありません"
        raise TypeError(msg)
    return cast("dict[str, object]", body)


def field(body: dict[str, object], *keys: str) -> str:
    """入れ子のオブジェクトから文字列の値を取り出す（無ければ空文字）。"""
    value: object = body
    for key in keys:
        value = cast("dict[str, object]", value).get(key) if isinstance(value, dict) else None  # pyright: ignore[reportUnnecessaryCast]
    return value if isinstance(value, str) else ""


def http_get(url: str, method: str = "GET") -> tuple[int, str]:
    """https の URL を取得し、状態と本文を返却する。"""
    if not url.startswith("https://"):
        msg = f"https でない URL です: {url}"
        raise ValueError(msg)
    request = urllib.request.Request(url, method=method)  # noqa: S310
    with cast(
        "http.client.HTTPResponse",
        urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS),  # noqa: S310
    ) as response:
        body = response.read().decode("utf-8") if method == "GET" else ""
        return response.status, body
