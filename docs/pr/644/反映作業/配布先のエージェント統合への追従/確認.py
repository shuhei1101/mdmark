"""配布先のリポジトリの agent_context.yaml と .claude/agent-settings/ に、3 つのエージェントが無いかを確かめる。"""

import os
import sys
from pathlib import Path
from typing import cast

import follow
import yaml

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())


def main() -> int:
    """引数のリポジトリを読むだけで確かめ、残っているものを出す。"""
    repo = Path(sys.argv[1])
    path = repo / follow.AGENT_CONTEXT
    data = (
        cast("object", yaml.safe_load(path.read_text(encoding="utf-8"))) if path.is_file() else None
    )
    docs = [follow.as_dict(doc) for doc in follow.as_list(follow.as_dict(data).get("docs"))]
    left = sorted(
        {
            f"{doc.get('path')} の {name}"
            for doc in docs
            for key in ("full_text", "index_only")
            for name in follow.as_list(doc.get(key))
            if name in follow.REASSIGN
        }
    )
    left += [name for name in follow.AGENT_SETTINGS if (repo / name).exists()]
    # 残っていない: 効いている
    if not left:
        print("エージェント統合への追従: ok")
        return 0
    print(f"エージェント統合への追従: failed（残っている: {'、'.join(left)}）")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
