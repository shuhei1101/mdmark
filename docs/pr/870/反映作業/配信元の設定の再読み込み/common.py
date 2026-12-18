"""反映作業のスクリプトが共有する、対象のパスと project-index の MCP の呼び出し。"""

import http.client
import json
import re
import time
import urllib.parse
from pathlib import Path
from typing import TypeGuard, cast

# project-index の端末の設定
TERMINAL_SETTINGS = Path.home() / ".config/project-index/settings.yaml"
# 端末の設定の配信元 mdmark の config が指す、develop の worktree の配信元の設定
SOURCE_CONFIG = Path("/home/shuhei2441/repo/mdmark/.claude/worktrees/develop/project-index.yaml")
SOURCE_ID = "mdmark"
# 配信元の設定に追加した PR ドキュメントの Markdown の行
KIND = "files_pr"
KIND_LINE = "  - id: files_pr\n"
# search_docs の作業場所。端末の設定の scope.read の /home/shuhei2441/repo/mdmark/** に該当する
DOCS_CWD = "/home/shuhei2441/repo/mdmark/.claude/worktrees/develop"
# 端末の設定に port が無いときに project-index が待ち受けるポート
DEFAULT_PORT = 8786
# reload の実測 7.1 秒 × 10 ≒ 71 秒を切り上げ（ハングの検知にだけ使用する）
TIMEOUT_SEC = 120
# 一時的な通信エラーの再試行。reload は冪等なので、適用済みかを再判定せずに再試行できる
RETRY_COUNT = 3
RETRY_INTERVAL_SEC = 10
PROTOCOL_VERSION = "2025-06-18"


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


# 再試行する 5xx の下限
SERVER_ERROR_MIN = 500


def is_dict(value: object) -> TypeGuard[dict[str, object]]:
    return isinstance(value, dict)


def is_list(value: object) -> TypeGuard[list[object]]:
    return isinstance(value, list)


def as_dict(value: object) -> dict[str, object]:
    return value if is_dict(value) else {}


def as_list(value: object) -> list[object]:
    return value if is_list(value) else []


def _port() -> int:
    """端末の設定の最上位の port を返却する（無ければ project-index の既定のポート）。"""
    match = re.search(r"^port:\s*(\d+)\s*$", TERMINAL_SETTINGS.read_text(encoding="utf-8"), re.M)
    return int(match.group(1)) if match else DEFAULT_PORT


def admin_mcp_url() -> str:
    """管理の MCP の URL。"""
    return f"http://127.0.0.1:{_port()}/_admin/mcp/"


def docs_mcp_url() -> str:
    """文書の MCP の URL。"""
    return f"http://127.0.0.1:{_port()}/mcp/"


def _post(
    url: str, body: dict[str, object], session_id: str | None
) -> tuple[dict[str, object] | None, str | None]:
    """JSON-RPC を 1 回送信し、応答の JSON とセッション ID を返却する。"""
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if session_id:
        headers["mcp-session-id"] = session_id
    _, received, data = http_request(
        url, method="POST", body=json.dumps(body).encode(), headers=headers, timeout=TIMEOUT_SEC
    )
    new_session_id = received.get("mcp-session-id") or session_id
    content_type = received.get("content-type") or ""
    text = data.decode()
    # SSE で返却されたときは最後の data 行を応答の JSON にする
    if "text/event-stream" in content_type:
        data_lines = [
            line[len("data:") :].strip() for line in text.splitlines() if line.startswith("data:")
        ]
        text = data_lines[-1] if data_lines else ""
    payload = cast("object", json.loads(text)) if text.strip() else None
    return (payload if is_dict(payload) else None), new_session_id


def initialize(url: str) -> str | None:
    """initialize と initialized の通知を送信し、セッション ID を返却する。"""
    body: dict[str, object] = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": {"name": "pr870-reflection", "version": "0"},
        },
    }
    _, session_id = _post(url, body, None)
    _post(url, {"jsonrpc": "2.0", "method": "notifications/initialized"}, session_id)
    return session_id


def _call_once(url: str, name: str, arguments: dict[str, object]) -> dict[str, object]:
    """MCP のツールを 1 回呼び、structuredContent を返却する。エラーの結果は RuntimeError にする。"""
    session_id = initialize(url)
    body: dict[str, object] = {
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments},
    }
    payload, _ = _post(url, body, session_id)
    if payload is None or "error" in payload:
        raise RuntimeError(json.dumps(payload, ensure_ascii=False))
    result = as_dict(payload["result"])
    if result.get("isError"):
        text = "\n".join(
            str(as_dict(item).get("text", "")) for item in as_list(result.get("content"))
        )
        raise RuntimeError(text)
    return as_dict(result["structuredContent"])


def _transient(error: Exception) -> bool:
    """接続の失敗・タイムアウト・HTTP 5xx か。"""
    if isinstance(error, HttpStatusError):
        return error.status >= SERVER_ERROR_MIN
    return isinstance(error, OSError)


def call_tool(url: str, name: str, arguments: dict[str, object]) -> dict[str, object]:
    """MCP のツールを呼ぶ。一時的な通信エラーは上限まで再試行する。"""
    for attempt in range(1, RETRY_COUNT + 1):
        try:
            return _call_once(url, name, arguments)
        except OSError as error:
            # 一時的な通信エラーで上限に達していない: 間隔を空けて再試行する
            if _transient(error) and attempt < RETRY_COUNT:
                time.sleep(RETRY_INTERVAL_SEC)
                continue
            # 一時的でない・上限に達した: 呼び出し元へ送出する
            raise
    msg = "unreachable"
    raise AssertionError(msg)


def served_count() -> int:
    """配信元 mdmark の種類 files_pr の文書の件数を返却する。"""
    content = call_tool(
        docs_mcp_url(),
        "search_docs",
        {
            "source": SOURCE_ID,
            "cwd": DOCS_CWD,
            "filter": {"field": "kind", "op": "eq", "values": [KIND]},
            "view": "count",
            "format": "json",
        },
    )
    total = content["total_count"]
    return total if isinstance(total, int) else int(str(total))
