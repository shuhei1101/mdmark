"""端末の設定・develop の worktree の配信元の設定・project-index の管理の MCP と文書の MCP へ、読み取りだけでつながるかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    SOURCE_CONFIG,
    TERMINAL_SETTINGS,
    admin_mcp_url,
    docs_mcp_url,
    initialize,
)


def reachable(url: str) -> bool:
    """MCP が initialize に応じるか。"""
    try:
        initialize(url)
    except OSError as error:
        print(f"{url}: {error}", file=sys.stderr)
        return False
    return True


def main() -> int:
    """対象ごとに結果の行を出す。"""
    results = [
        ("端末の設定", TERMINAL_SETTINGS.is_file()),
        ("配信元の設定", SOURCE_CONFIG.is_file()),
    ]
    # 端末の設定が無いと MCP の URL を組めないため、ある場合だけつなぐ
    if TERMINAL_SETTINGS.is_file():
        results.append(("管理の MCP", reachable(admin_mcp_url())))
        results.append(("文書の MCP", reachable(docs_mcp_url())))
    for name, ok in results:
        print(f"{name}: {'ok' if ok else 'failed'}")
    return 0 if all(ok for _, ok in results) else 1


if __name__ == "__main__":
    sys.exit(main())
