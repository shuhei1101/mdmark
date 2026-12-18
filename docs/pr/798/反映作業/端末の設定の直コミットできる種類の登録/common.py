"""端末の設定の直コミットできる種類の登録で、各スクリプトが共有する値と処理。"""

import http.client
import json
import time
import urllib.parse
from pathlib import Path
from typing import TypeGuard, cast

import yaml

# project-index の端末の設定のファイル
SETTINGS = Path.home() / ".config/project-index/settings.yaml"
# 実行の前の write_api_kinds を記録するファイル（端末の設定と同じフォルダ。切り戻しが最新を読む）
BACKUP_PREFIX = "mdmark-write_api_kinds.bak-"
# project-index の端末の設定の API
API = "http://127.0.0.1:8786"
# 直コミットできる種類を登録する配信元
TARGET = "mdmark"
# 一時的な通信エラー（再読み込みの間の接続の失敗・5xx）の再試行の回数と間隔
RETRIES = 3
RETRY_INTERVAL_SEC = 2
# 端末の設定の API の 1 回の要求の上限（project-index の再読み込みを待つ）
REQUEST_TIMEOUT_SEC = 60
# 再試行する 5xx の下限
SERVER_ERROR_MIN = 500
# 要求が成功した状態コード
HTTP_OK = 200


# 4xx・5xx の境目と、GET で追う転送の状態コード
HTTP_ERROR_MIN = 400
REDIRECT_CODES = (301, 302, 303, 307, 308)
# 追う転送の回数の上限（urllib の既定と同じ）
MAX_REDIRECTS = 10


class HttpStatusError(OSError):
    """HTTP の応答が 4xx・5xx だった。"""

    def __init__(self, status: int, body: bytes) -> None:
        super().__init__(f"HTTP {status}")
        self.status = status
        self.body = body


def http_request(
    url: str,
    *,
    method: str = "GET",
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: float,
) -> tuple[int, dict[str, str], bytes]:
    """http の URL へ要求を送信し、応答の状態コード・ヘッダー（名前は小文字）・本文を返却する。

    GET の転送は追い、4xx・5xx は HttpStatusError を送出する。
    """
    for _ in range(MAX_REDIRECTS + 1):
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "http" or parts.hostname is None:
            msg = f"http の URL ではありません: {url}"
            raise ValueError(msg)
        connection = http.client.HTTPConnection(parts.hostname, parts.port, timeout=timeout)
        try:
            target = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
            connection.request(method, target, body=body, headers=headers or {})
            response = connection.getresponse()
            data = response.read()
            received = {name.lower(): value for name, value in response.getheaders()}
        finally:
            connection.close()
        if method == "GET" and response.status in REDIRECT_CODES and "location" in received:
            url = urllib.parse.urljoin(url, received["location"])
            continue
        if response.status >= HTTP_ERROR_MIN:
            raise HttpStatusError(response.status, data)
        return response.status, received, data
    msg = f"転送が {MAX_REDIRECTS} 回を超えました: {url}"
    raise OSError(msg)


def is_dict(value: object) -> TypeGuard[dict[str, object]]:
    return isinstance(value, dict)


def is_list(value: object) -> TypeGuard[list[object]]:
    return isinstance(value, list)


def as_dict(value: object) -> dict[str, object]:
    """値がマッピングならその値。違えば空。"""
    return value if is_dict(value) else {}


def as_list(value: object) -> list[object]:
    """値が並びならその値。違えば空。"""
    return value if is_list(value) else []


def load_json(data: bytes) -> object:
    return cast("object", json.loads(data or b"null"))


def load_yaml(path: Path) -> object:
    """YAML のファイルを読み込む。"""
    return cast("object", yaml.safe_load(path.read_text(encoding="utf-8")))


def request(method: str, path: str, body: object | None = None) -> tuple[int, object]:
    """端末の設定の API を呼び、状態コードと JSON の本文を返却する。

    書き換え（PATCH）は、適用された後に応答だけが失われると再試行が 409 になり
    適用済みかを判定できないため、再試行せず 1 回だけ送信する。
    """
    data = None if body is None else json.dumps(body).encode()
    last: Exception | None = None
    attempts = RETRIES if method == "GET" else 1
    for _ in range(attempts):
        try:
            status, _, received = http_request(
                API + path,
                method=method,
                body=data,
                headers={"Content-Type": "application/json"},
                timeout=REQUEST_TIMEOUT_SEC,
            )
            return status, load_json(received)
        except HttpStatusError as error:
            # 4xx: 再試行せずに状態コードを返却する
            if error.status < SERVER_ERROR_MIN:
                return error.status, load_json(error.body)
            last = error
        except OSError as error:
            last = error
        time.sleep(RETRY_INTERVAL_SEC)
    msg = f"{method} {path}: {last}"
    raise RuntimeError(msg)


def target_row(settings: object) -> dict[str, object] | None:
    """端末の設定の `sources[]` から配信元 mdmark の行を返却する。"""
    for row in as_list(as_dict(settings).get("sources")):
        if is_dict(row) and row.get("id") == TARGET:
            return row
    return None


def allowed_kinds(row: dict[str, object] | None) -> list[str] | None:
    """配信元の設定の `direct_commit.kinds` の種類の ID を返却する。`direct_commit` が無ければ `None`。"""
    if row is None:
        return None
    config_value = row["config"]
    configs = config_value if is_list(config_value) else [config_value]
    kinds: list[str] = []
    found = False
    for config in configs:
        direct = as_dict(load_yaml(Path(str(config)))).get("direct_commit")
        if not direct:
            continue
        found = True
        for kind in as_list(as_dict(direct).get("kinds")):
            # 種類は文字列か `{id, body}` のどちらかで記載されている
            kind_id = str(kind["id"]) if is_dict(kind) else str(kind)
            if kind_id not in kinds:
                kinds.append(kind_id)
    return kinds if found else None


def api_row(body: object) -> dict[str, object] | None:
    """`GET /settings/sources` の応答から配信元 mdmark の行を返却する。"""
    for row in as_list(as_dict(body)["sources"]):
        if is_dict(row) and row.get("id") == TARGET:
            return row
    return None


def write_api_kinds(row: dict[str, object] | None) -> list[str] | None:
    """`GET /settings/sources` の行の `directCommit.writeApiKinds` を返却する。"""
    kinds = as_dict(as_dict(row).get("directCommit")).get("writeApiKinds")
    return [str(kind) for kind in kinds] if is_list(kinds) else None
