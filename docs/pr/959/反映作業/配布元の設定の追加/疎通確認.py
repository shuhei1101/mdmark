"""配布元の設定の追加の前に、設定ファイルと mdmark の行を読み取りで確認する。"""

import sys

sys.dont_write_bytecode = True

from common import SETTINGS, find_project, load_projects  # noqa: E402


def main() -> int:
    """設定ファイルと mdmark の行を確認する。"""
    # 設定ファイルを読み込めるか
    try:
        projects = load_projects(SETTINGS.read_text(encoding="utf-8"))
    except (OSError, KeyError, TypeError, ValueError) as error:
        print("設定ファイル: failed")
        print(f"読み込み: {SETTINGS}\n{error}")
        return 1
    print("設定ファイル: ok")
    # 配布元にする監視対象の行があるか
    if find_project(projects) is None:
        print("mdmark の行: failed")
        return 1
    print("mdmark の行: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
