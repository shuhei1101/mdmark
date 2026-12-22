"""open の追従 Issue に、修正後のスクリプトの案内と連絡の依頼があるかを、参照するだけで観測する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def main() -> int:
    """観測した値を出し、どれかが合わなければ 1 を返却する。"""
    try:
        commit = common.merge_commit()
        issues = [common.read_issue(repo, number) for repo, number in common.TARGETS]
    except RuntimeError as error:
        return common.fail("GitHub", str(error))
    failed = False
    for issue in issues:
        # 閉じた Issue は案内の対象外
        if not issue.is_open:
            print(f"{issue.name}: skipped（closed）")
            continue
        count = issue.body.count(common.START_MARK)
        passed = count == 1 and common.section(commit) in issue.body
        print(f"{issue.name} 案内のセクション（{count} 件）: {'ok' if passed else 'failed'}")
        failed |= not passed
        # 着手済みの Issue は、連絡の依頼のコメントと確認ラベルも要る
        if issue.work_pr is not None:
            noticed = issue.notice_id is not None and issue.is_labeled
            print(
                f"{issue.name} 連絡の依頼（作業 PR #{issue.work_pr}）: {'ok' if noticed else 'failed'}"
            )
            failed |= not noticed
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
