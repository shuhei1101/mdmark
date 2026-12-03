"""develop の worktree の配信元の設定に入った files_pr の行を、project-index の管理の MCP の reload で配信に入れる。

`--dry-run` を付けると計画まで進んで止まる。
"""

import sys

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    KIND,
    KIND_LINE,
    SOURCE_CONFIG,
    SOURCE_ID,
    TERMINAL_SETTINGS,
    admin_mcp_url,
    call_tool,
    served_count,
)


def reload() -> int:
    """reload を呼び、配信元 mdmark が検証に失敗していないかを確認する。"""
    try:
        content = call_tool(admin_mcp_url(), "reload", {"format": "json"})
    except (OSError, RuntimeError) as error:
        print("配信元の設定の再読み込み: failed")
        print(f"reload: {error}")
        return 1
    errors = [
        row for row in content.get("not_served", []) if row.get("id") == SOURCE_ID
    ]
    # 配信元 mdmark が検証に失敗して配信から外れた: 違反を出して止める
    if errors:
        print("配信元の設定の再読み込み: failed")
        print(f"not_served: {errors}")
        return 1
    print("配信元の設定の再読み込み: changed")
    return 0


def main() -> int:
    """前提確認 → 計画 → 適用の順に進め、手順ごとに結果の行を出す。"""
    args = sys.argv[1:]

    # 前提確認
    if args not in ([], ["--dry-run"]):
        print(f"前提確認: failed (受け付けない引数: {' '.join(args)})")
        return 1
    if not TERMINAL_SETTINGS.is_file():
        print(f"前提確認: failed (端末の設定がありません: {TERMINAL_SETTINGS})")
        return 1
    # develop の worktree へマージが取り込まれていない: reload しても配信に入らないため止める
    if KIND_LINE not in SOURCE_CONFIG.read_text(encoding="utf-8"):
        print(f"前提確認: failed ({SOURCE_CONFIG} に {KIND} の行がありません)")
        return 1
    print("前提確認: ok")

    # 計画（--dry-run もここを通る）
    try:
        count = served_count()
    except (OSError, RuntimeError) as error:
        print("配信の件数: failed")
        print(f"search_docs: {error}")
        return 1
    # 既に files_pr の文書を配信している: 再読み込みは要らない
    if count > 0:
        print(f"配信元の設定の再読み込み: skipped ({KIND} の文書 {count} 件を配信中)")
        return 0
    print(f"{SOURCE_ID} の {KIND} の文書: 0 件 → reload で配信に入れる")
    if args == ["--dry-run"]:
        print("配信元の設定の再読み込み: changed")
        return 0

    # 適用
    return reload()


if __name__ == "__main__":
    sys.exit(main())
