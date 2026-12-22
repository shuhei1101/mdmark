"""追従 Issue の本文から案内のセクションを除き、open の作業 PR への連絡のコメントを削除する。

確認ラベルは、ほかの用件で付いたものと区別できないため外さない。
"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def revert(issue: common.Issue) -> None:
    """Issue 1 件の本文とコメントを戻す。"""
    if common.START_MARK in issue.body:
        common.write(
            "PATCH",
            f"repos/{issue.repo}/issues/{issue.number}",
            {"body": common.without_section(issue.body)},
            lambda: common.START_MARK not in common.read_issue(issue.repo, issue.number).body,
        )
        print(f"{issue.name} 本文の書き戻し: changed")
    else:
        print(f"{issue.name} 本文の書き戻し: skipped")
    notice_id = issue.work_pull.notice_id if issue.work_pull else None
    if notice_id is None:
        print(f"{issue.name} 連絡の削除: skipped")
        return

    def is_deleted() -> bool:
        pull = common.read_issue(issue.repo, issue.number).work_pull
        return pull is None or pull.notice_id is None

    common.write("DELETE", f"repos/{issue.repo}/issues/comments/{notice_id}", None, is_deleted)
    print(f"{issue.name} 連絡の削除: changed")


def main() -> int:
    """追従 Issue ごとに戻す。"""
    for repo, number in common.TARGETS:
        try:
            revert(common.read_issue(repo, number))
        except RuntimeError as error:
            return common.fail(f"{repo}#{number} の切り戻し", str(error))
    return 0


if __name__ == "__main__":
    sys.exit(main())
