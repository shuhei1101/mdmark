"""配信元 mdmark の種類 files_pr の文書が 1 件以上返却されるかを、search_docs で参照するだけで確認する。"""

import sys

sys.dont_write_bytecode = True

from common import KIND, served_count  # noqa: E402


def main() -> int:
    """観測した件数つきで結果の行を出す。"""
    try:
        count = served_count()
    except (OSError, RuntimeError) as error:
        print(f"{KIND} の文書の件数: failed")
        print(f"search_docs: {error}")
        return 1
    ok = count > 0
    print(f"{KIND} の文書の件数: {'ok' if ok else 'failed'} ({count} 件)")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
