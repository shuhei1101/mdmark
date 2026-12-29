"""確認用のブランチとラベルが残っていないことを、参照のみで確認する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む


def main() -> int:
    """確認の全体を実行し、終了コードを返却する。"""
    left = [branch for branch in common.BRANCHES.values() if common.branch_exists(branch)]
    has_label = common.label_exists()
    results = [
        common.report("確認用のブランチ", ok=not left, detail=str(left)),
        common.report("確認用のラベル", ok=not has_label, detail=str(has_label)),
    ]
    return 0 if all(results) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except common.CommandError as error:
        print("読み取り: failed")
        print(error)
        sys.exit(1)
