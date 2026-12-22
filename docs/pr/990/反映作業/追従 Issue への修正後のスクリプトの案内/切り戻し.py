"""追従 Issue の本文から案内のセクションを除き、連絡の依頼のコメントを削除する。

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
    if issue.notice_id is None:
        print(f"{issue.name} コメントの削除: skipped")
        return
    common.write(
        "DELETE",
        f"repos/{issue.repo}/issues/comments/{issue.notice_id}",
        None,
        lambda: common.read_issue(issue.repo, issue.number).notice_id is None,
    )
    print(f"{issue.name} コメントの削除: changed")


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
