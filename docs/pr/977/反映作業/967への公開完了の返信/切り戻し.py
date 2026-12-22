"""#967 の議論中のラベルと担当者を付け直し、確認事項のコメントから返信のブロックを除く。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def main() -> int:
    """planner が起動しないように、ラベル → 担当者 → 返信の順に戻す。"""
    try:
        _, labels, assignees = common.issue_state()
        body = common.comment_body().replace("\r\n", "\n")
        if common.DISCUSSION_LABEL in labels:
            print("議論中のラベルの付与: skipped")
        else:
            common.edit_issue(
                "--add-label",
                common.DISCUSSION_LABEL,
                lambda: common.DISCUSSION_LABEL in common.issue_state()[1],
            )
            print("議論中のラベルの付与: changed")
        if common.ASSIGNEE in assignees:
            print("担当者の設定: skipped")
        else:
            common.edit_issue(
                "--add-assignee",
                common.ASSIGNEE,
                lambda: common.ASSIGNEE in common.issue_state()[2],
            )
            print("担当者の設定: changed")
        if not common.has_reply(body):
            print("返信の削除: skipped")
            return 0
        common.write_comment(
            body.replace(common.REPLY_BLOCK.rstrip(), ""),
            lambda: not common.has_reply(common.comment_body()),
        )
        print("返信の削除: changed")
    except RuntimeError as error:
        return common.fail("切り戻し", str(error))
    return 0


if __name__ == "__main__":
    sys.exit(main())
