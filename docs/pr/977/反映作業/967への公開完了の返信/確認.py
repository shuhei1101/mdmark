"""v0.16.0 の公開と、#967 の返信・担当者・ラベルを、参照するだけで観測する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def main() -> int:
    """観測した値を出し、どれかが合わなければ 1 を返却する。"""
    try:
        status, conclusion, url = common.publish_run()
        published = common.is_published()
        _, labels, assignees = common.issue_state()
        replied = common.has_reply(common.comment_body())
    except RuntimeError as error:
        return common.fail("GitHub と npm の registry", str(error))
    checks = {
        f"公開の実行（{status}・{conclusion}・{url}）": conclusion == "success",
        f"npm の versions の {common.VERSION}": published,
        "確認事項への返信": replied,
        f"担当者（{assignees}）": common.ASSIGNEE not in assignees,
        f"ラベル（{labels}）": common.DISCUSSION_LABEL not in labels,
    }
    for name, passed in checks.items():
        print(f"{name}: {'ok' if passed else 'failed'}")
    return 0 if all(checks.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
