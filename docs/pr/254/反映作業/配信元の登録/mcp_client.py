"""配信元の登録のスクリプトが共通で使う、dev-docs の MCP を HTTP で 1 回呼ぶ処理。"""

import http.client
import json
import urllib.parse
from pathlib import Path
from typing import TypeGuard, cast

SETTINGS = Path("/home/shuhei2441/.config/dev-docs/settings.yaml")
SOURCE_CONFIG = "/mnt/c/Users/shuhe/repo/mdmark/.claude/worktrees/develop/dev-docs.yaml"
SOURCE_ID = "mdmark"
ADMIN_MCP = "http://127.0.0.1:8781/_admin/mcp"
DOCS_MCP = "http://127.0.0.1:8781/mcp"
CWD = "/mnt/c/Users/shuhe/repo/mdmark"
TIMEOUT_SEC = 120
# tools/call の要求の id
CALL_ID = 2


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


def _extract(body: str, request_id: int) -> dict[str, object] | None:
    """SSE の data 行か JSON の本文から、指定した id の応答を取り出す。"""
    messages = [
        cast("object", json.loads(line[5:]))
        for line in body.splitlines()
        if line.startswith("data:")
    ]
    if not messages and body.strip().startswith("{"):
        messages = [cast("object", json.loads(body))]
    for msg in messages:
        if is_dict(msg) and msg.get("id") == request_id:
            return msg
    return None


def call_tool(url: str, name: str, arguments: dict[str, object]) -> dict[str, object]:
    """MCP のツールを 1 回呼び、tools/call の result を返す。"""
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    payloads: list[dict[str, object]] = [
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "pr254", "version": "1"},
            },
        },
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": name, "arguments": arguments},
        },
    ]
    session_id: str | None = None
    response: dict[str, object] | None = None
    for payload in payloads:
        # サーバーがセッションを返したときだけ、以降の要求に付ける
        if session_id:
            headers["mcp-session-id"] = session_id
        _, received, data = http_request(
            url,
            method="POST",
            body=json.dumps(payload).encode(),
            headers=headers,
            timeout=TIMEOUT_SEC,
        )
        session_id = received.get("mcp-session-id") or session_id
        if payload.get("id") == CALL_ID:
            response = _extract(data.decode(), CALL_ID)
    if response is None or "result" not in response:
        msg = f"{name} の応答がありません: {response}"
        raise OSError(msg)
    return as_dict(response["result"])


def result_text(result: dict[str, object]) -> str:
    """tools/call の result から本文の文字列をつなげて返す。"""
    return "\n".join(str(as_dict(c).get("text", "")) for c in as_list(result.get("content")))
