"""配信元 mdmark の行の write_api_kinds に module を戻し、再読み込みさせる。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def main() -> int:
    """1 行の変更で module を戻した write_api_kinds を送信する。"""
    step = "直コミットできる種類の戻し"
    try:
        version, row = common.fetch()
        if common.KIND in common.write_api_kinds(row):
            print(f"{step}: skipped")
            return 0
        common.apply_kinds(version, row, common.with_kind)
    except RuntimeError as error:
        return common.fail(step, str(error))
    print(f"{step}: changed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
