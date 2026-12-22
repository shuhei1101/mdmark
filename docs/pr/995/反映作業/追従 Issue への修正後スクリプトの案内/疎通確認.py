"""作業 PR と追従 Issue に、読み取りだけでつながるかを確認する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def main() -> int:
    """対象ごとに 1 行の結果を出し、`failed` があれば 1 を返却する。"""
    failed = 0
    try:
        _ = common.gh_json(["api", f"repos/{common.REPO}/pulls/{common.PR}"])
        print(f"{common.REPO}#{common.PR}: ok")
    except RuntimeError as error:
        failed |= common.fail(f"{common.REPO}#{common.PR}", str(error))
    for repo, number in common.TARGETS:
        try:
            _ = common.read_issue(repo, number)
            print(f"{repo}#{number}: ok")
        except RuntimeError as error:
            failed |= common.fail(f"{repo}#{number}", str(error))
    return failed


if __name__ == "__main__":
    sys.exit(main())
