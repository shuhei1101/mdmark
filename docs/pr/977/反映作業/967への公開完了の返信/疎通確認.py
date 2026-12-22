"""GitHub の公開の workflow・Issue と npm の registry に、読み取りだけでつながるかを確認する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def main() -> int:
    """対象ごとに 1 行の結果を出し、`failed` があれば 1 を返却する。"""
    failed = 0
    try:
        common.publish_run()
        print("GitHub の公開の workflow: ok")
    except RuntimeError as error:
        failed |= common.fail("GitHub の公開の workflow", str(error))
    try:
        common.issue_state()
        common.comment_body()
        print(f"#{common.ISSUE} と確認事項のコメント: ok")
    except RuntimeError as error:
        failed |= common.fail(f"#{common.ISSUE} と確認事項のコメント", str(error))
    try:
        common.is_published()
        print("npm の registry: ok")
    except RuntimeError as error:
        failed |= common.fail("npm の registry", str(error))
    return failed


if __name__ == "__main__":
    sys.exit(main())
