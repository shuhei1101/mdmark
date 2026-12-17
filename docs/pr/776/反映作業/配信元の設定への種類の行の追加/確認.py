"""配布先の配信元の設定に、8 つの種類の行が knowledge のスキーマの参照で並ぶかを観測する。

使い方: python -B 確認.py [対象のリポジトリ]
"""

import sys
from pathlib import Path
from typing import TypeGuard, cast

import yaml

CONFIG_NAMES = ("project-index.yaml", "dev-docs.yaml")
# 引数の数の上限（スクリプト名と対象のリポジトリ）
MAX_ARGV = 2
KINDS = (
    "agent",
    "mcp_server",
    "launch",
    "agent_flow",
    "llm_call",
    "evaluation",
    "eval_criterion",
    "eval_case",
)


def is_dict(value: object) -> TypeGuard[dict[str, object]]:
    return isinstance(value, dict)


def is_list(value: object) -> TypeGuard[list[object]]:
    return isinstance(value, list)


def documents_of(text: str) -> dict[object, dict[str, object]]:
    """配信元の設定の documents の行を、ID から参照する表にする。"""
    data = cast("object", yaml.safe_load(text))
    rows = data.get("documents") if is_dict(data) else None
    return {d.get("id"): d for d in (rows if is_list(rows) else []) if is_dict(d)}


def main() -> None:
    if len(sys.argv) > MAX_ARGV:
        print("前提確認: failed")
        sys.exit(1)
    root = Path(sys.argv[1] if len(sys.argv) == MAX_ARGV else ".").resolve()
    config = next((root / n for n in CONFIG_NAMES if (root / n).is_file()), None)
    if config is None:
        print("配信元の設定: failed")
        sys.exit(1)
    documents = documents_of(config.read_text(encoding="utf-8"))
    failed = False
    for kid in KINDS:
        schema = documents.get(kid, {}).get("schema")
        if is_dict(schema) and schema.get("source") == "knowledge":
            print(f"{kid} の行: ok（{schema.get('ref')}）")
        else:
            print(f"{kid} の行: failed（{schema!r}）")
            failed = True
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
