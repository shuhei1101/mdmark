"""反映作業のスクリプトが共有する、対象のパスと project-index の MCP の呼び出し。"""

import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

# project-index の端末の設定
TERMINAL_SETTINGS = Path.home() / ".config/project-index/settings.yaml"
# 端末の設定の配信元 mdmark の config が指す、develop の worktree の配信元の設定
SOURCE_CONFIG = Path(
    "/home/shuhei2441/repo/mdmark/.claude/worktrees/develop/project-index.yaml"
)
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


def _port() -> int:
    """端末の設定の最上位の port を返却する（無ければ project-index の既定のポート）。"""
    match = re.search(
        r"^port:\s*(\d+)\s*$", TERMINAL_SETTINGS.read_text(encoding="utf-8"), re.M
    )
    return int(match.group(1)) if match else DEFAULT_PORT


def admin_mcp_url() -> str:
    """管理の MCP の URL。"""
    return f"http://127.0.0.1:{_port()}/_admin/mcp/"


def docs_mcp_url() -> str:
    """文書の MCP の URL。"""
    return f"http://127.0.0.1:{_port()}/mcp/"


def _post(
    url: str, body: dict[str, Any], session_id: str | None
) -> tuple[dict[str, Any] | None, str | None]:
    """JSON-RPC を 1 回送信し、応答の JSON とセッション ID を返却する。"""
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if session_id:
        headers["mcp-session-id"] = session_id
    request = urllib.request.Request(
        url, data=json.dumps(body).encode(), headers=headers
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT_SEC) as response:
        new_session_id = response.headers.get("mcp-session-id") or session_id
        content_type = response.headers.get("Content-Type") or ""
        text = response.read().decode()
    # SSE で返却されたときは最後の data 行を応答の JSON にする
    if "text/event-stream" in content_type:
        data_lines = [
            line[len("data:") :].strip()
            for line in text.splitlines()
            if line.startswith("data:")
        ]
        text = data_lines[-1] if data_lines else ""
    return (json.loads(text) if text.strip() else None), new_session_id


def initialize(url: str) -> str | None:
    """initialize と initialized の通知を送信し、セッション ID を返却する。"""
    body = {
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


def _call_once(url: str, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """MCP のツールを 1 回呼び、structuredContent を返却する。エラーの結果は RuntimeError にする。"""
    session_id = initialize(url)
    body = {
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments},
    }
    payload, _ = _post(url, body, session_id)
    if payload is None or "error" in payload:
        raise RuntimeError(json.dumps(payload, ensure_ascii=False))
    result = payload["result"]
    if result.get("isError"):
        text = "\n".join(item.get("text", "") for item in result.get("content", []))
        raise RuntimeError(text)
    return result["structuredContent"]


def _transient(error: Exception) -> bool:
    """接続の失敗・タイムアウト・HTTP 5xx か。"""
    if isinstance(error, urllib.error.HTTPError):
        return error.code >= 500
    return isinstance(error, OSError)


def call_tool(url: str, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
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
    raise AssertionError("unreachable")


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
    return int(content["total_count"])
