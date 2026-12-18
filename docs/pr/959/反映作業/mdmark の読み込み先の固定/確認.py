"""配布先のリポジトリの mdmark の参照が全て最新のタグのバージョンを指し、mdmark-version.ini がそのタグかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import COMPLIANCE_FILE, latest_version, remaining, target_root  # noqa: E402


def main(argv: list[str]) -> int:
    """準拠バージョンと残りの参照を観測する。"""
    try:
        root, _ = target_root(argv)
    except ValueError as error:
        print("対象のリポジトリ: failed")
        print(error)
        return 1
    version = latest_version()
    failed = False
    # 準拠バージョンのファイル
    ini = root / COMPLIANCE_FILE
    first = ini.read_text(encoding="utf-8").splitlines()[0] if ini.exists() else None
    print(f"{COMPLIANCE_FILE}: {first}")
    if first == f"v{version}":
        print("準拠バージョン: ok")
    else:
        print("準拠バージョン: failed")
        failed = True
    # ほかのバージョンを指す参照
    rest = remaining(root, version)
    for line in rest:
        print(line)
    if rest:
        print(f"mdmark の参照: failed（{len(rest)} 行）")
        failed = True
    else:
        print("mdmark の参照: ok")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
