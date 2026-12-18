"""反映作業『配信元の設定の再読み込み』のスクリプトが共通で使う値と関数。"""

import http.client
import json
import shutil
import urllib.parse
from pathlib import Path
from typing import TypeGuard, cast

import yaml


def command_path(name: str) -> str:
    """PATH の中のコマンド name の完全なパス。見つからなければ例外を投げる。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise FileNotFoundError(msg)
    return path


ADMIN_MCP = "http://127.0.0.1:8786/_admin/mcp"
SOURCE_CONFIG_URL = "http://127.0.0.1:8786/sources/mdmark/config"
DEV_DOCS_URL = "http://127.0.0.1:8781/"
DEVELOP_WORKTREE = Path("/home/shuhei2441/repo/mdmark/.claude/worktrees/develop")
CONFIG_FILE = DEVELOP_WORKTREE / "project-index.yaml"
# 管理の MCP と配信の設定の要求の上限
ADMIN_TIMEOUT_SEC = 120
CONFIG_TIMEOUT_SEC = 30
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
    return value if is_dict(value) else {}


def as_list(value: object) -> list[object]:
    return value if is_list(value) else []


def load_json(data: bytes | str) -> object:
    return cast("object", json.loads(data))


def call_admin(tool: str, arguments: dict[str, object]) -> str:
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments},
        }
    ).encode()
    _, _, data = http_request(
        ADMIN_MCP,
        method="POST",
        body=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        },
        timeout=ADMIN_TIMEOUT_SEC,
    )
    result = as_dict(load_json(data))
    if "error" in result:
        raise RuntimeError(json.dumps(result["error"], ensure_ascii=False))
    payload = as_dict(result["result"])
    text = str(as_dict(as_list(payload.get("content"))[0])["text"])
    if payload.get("isError"):
        raise RuntimeError(text)
    return text


def tab_titles(config: object) -> list[str]:
    """配信の設定の nav のタブのタイトル。"""
    tabs = as_list(as_dict(as_dict(config).get("nav")).get("tabs"))
    return [str(as_dict(tab)["title"]) for tab in tabs]


def served_tab_titles() -> list[str]:
    _, _, data = http_request(SOURCE_CONFIG_URL, timeout=CONFIG_TIMEOUT_SEC)
    return tab_titles(load_json(data))


def file_tab_titles() -> list[str]:
    return tab_titles(cast("object", yaml.safe_load(CONFIG_FILE.read_text(encoding="utf-8"))))
