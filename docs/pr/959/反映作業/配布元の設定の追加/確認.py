"""AI Monitor の設定の mdmark の行が配布元の設定 distribution を持つかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import DISTRIBUTION, SETTINGS, find_project, load_projects  # noqa: E402


def main() -> int:
    """mdmark の行の distribution を観測する。"""
    project = find_project(load_projects(SETTINGS.read_text(encoding="utf-8")))
    actual = None if project is None else project.get("distribution")
    print(f"mdmark の distribution: {actual}")
    # 追加した値と一致するか
    if actual != DISTRIBUTION:
        print("配布元の設定: failed")
        return 1
    print("配布元の設定: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
