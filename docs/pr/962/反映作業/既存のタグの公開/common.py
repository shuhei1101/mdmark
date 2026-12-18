"""既存のタグの公開の疎通確認・実行・確認が使用する定数と読み取り。"""

import http
import http.client
import json
import subprocess
import time
import urllib.error
import urllib.request
from typing import cast

REPO = "shuhei1101/mdmark"
WORKFLOW = "npm-publish.yml"
WORKFLOW_REF = "develop"
REGISTRY_URL = "https://registry.npmjs.org/@shuhei_nishikawa/mdmark"
TAGS = [f"v0.{minor}.0" for minor in range(1, 16)]
LATEST = "0.15.0"
CDN_URL = f"https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{LATEST}/dist/index.js"
# 2FA を回避できないトークンを登録した時刻。再登録の後の更新時刻はこれより後になる
REREGISTER_AFTER = "2026-12-18T08:16:04Z"

# 一時的な通信エラーの再試行（回数 3・間隔 5 秒。1 回の打ち切り 30 秒と合わせ、待ちの合計を 300 秒以内に収める）
RETRY_COUNT = 3
RETRY_INTERVAL_SECONDS = 5
REQUEST_TIMEOUT_SECONDS = 30
ALLOWED_URL_PREFIX = "https://"


def http_get(url: str) -> tuple[int, bytes]:
    """URL を取得して状態と本文を返却する（404 は例外にしない。5xx と通信エラーは再試行する）。"""
    if not url.startswith(ALLOWED_URL_PREFIX):
        message = f"https の URL のみ取得します: {url}"
        raise RuntimeError(message)
    last_error: Exception | None = None
    for attempt in range(RETRY_COUNT):
        try:
            request = urllib.request.Request(url, headers={"Accept": "application/json"})  # noqa: S310 先頭で https に限る
            response = cast(
                "http.client.HTTPResponse",
                urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS),  # noqa: S310 先頭で https に限る
            )
            with response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            if error.code < http.HTTPStatus.INTERNAL_SERVER_ERROR:
                return error.code, error.read()
            last_error = error
        except (urllib.error.URLError, TimeoutError) as error:
            last_error = error
        if attempt < RETRY_COUNT - 1:
            time.sleep(RETRY_INTERVAL_SECONDS)
    message = f"{url} を取得できません: {last_error}"
    raise RuntimeError(message)


def published_versions() -> tuple[list[str], dict[str, str]]:
    """npm に公開済みのバージョンと dist-tags を返却する（パッケージが無ければ空）。"""
    status, body = http_get(REGISTRY_URL)
    if status == http.HTTPStatus.NOT_FOUND:
        return [], {}
    if status != http.HTTPStatus.OK:
        message = f"{REGISTRY_URL} が {status} を返却しました"
        raise RuntimeError(message)
    document = cast("object", json.loads(body))
    if not isinstance(document, dict):
        return [], {}
    entries = cast("dict[str, object]", document)
    versions = entries.get("versions")
    dist_tags = entries.get("dist-tags")
    version_names = (
        [str(name) for name in cast("dict[object, object]", versions)]
        if isinstance(versions, dict)
        else []
    )
    tags = (
        {str(key): str(value) for key, value in cast("dict[object, object]", dist_tags).items()}
        if isinstance(dist_tags, dict)
        else {}
    )
    return version_names, tags


def run(
    command: list[str], timeout: int = REQUEST_TIMEOUT_SECONDS
) -> subprocess.CompletedProcess[str]:
    """コマンドを実行して結果を返却する。"""
    return subprocess.run(command, capture_output=True, text=True, timeout=timeout, check=False)


def report_failure(step: str, command: list[str] | str, stderr: str) -> None:
    """失敗の行と、実行したコマンド・stderr を出す。"""
    print(f"{step}: failed")
    print(f"コマンド: {command if isinstance(command, str) else ' '.join(command)}")
    if stderr:
        print(stderr.rstrip())
