"""v0.16.0 の公開の成功を確認してから、#967 の確認事項へ返信し、担当者と議論中のラベルを外す。

公開の成功を確認できないときは、返信も解除もせずに `failed` で止まる。
モニターが #967 の planner を起動するのは議論中のラベルが外れた後のため、ラベルは最後に外す。
"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402


def check_preconditions() -> tuple[str, str, list[str], list[str]]:
    """公開の成功と Issue の状態を確認し、`(実行の URL, コメントの本文, ラベル, 担当者)` を返却する。"""
    url = common.wait_published()
    state, labels, assignees = common.issue_state()
    body = common.comment_body()
    # 返信済みなら #967 の planner が先へ進み、Issue の状態とラベルが変わっていることがある
    if not common.has_reply(body) and (state != "OPEN" or common.KEPT_LABEL not in labels):
        message = f"#{common.ISSUE} が open で {common.KEPT_LABEL} を持つ状態ではありません: {state} {labels}"
        raise RuntimeError(message)
    return url, body, labels, assignees


def main(argv: list[str]) -> int:
    """前提確認 → 計画 → 適用の順に進める。"""
    # 前提確認: 引数は無しか --dry-run だけ
    if argv not in ([], ["--dry-run"]):
        return common.fail("前提確認", f"受け付けない引数です: {argv}")
    try:
        url, body, labels, assignees = check_preconditions()
    except RuntimeError as error:
        return common.fail("前提確認", str(error))
    print(f"公開の実行: {url}")
    print("前提確認: ok")

    # 計画: 書き込みごとに適用済みかを判定する
    steps = {
        "確認事項への返信": not common.has_reply(body),
        "担当者の解除": common.ASSIGNEE in assignees,
        "議論中のラベルの解除": common.DISCUSSION_LABEL in labels,
    }
    if argv:
        if steps["確認事項への返信"]:
            print(f"追記するブロック:{common.REPLY_BLOCK}")
        for step, needed in steps.items():
            print(f"{step}: {'changed' if needed else 'skipped'}")
        return 0

    # 適用: 返信 → 担当者 → ラベルの順に書き込む
    for step, needed in steps.items():
        if not needed:
            print(f"{step}: skipped")
            continue
        try:
            apply(step, body)
        except RuntimeError as error:
            return common.fail(step, str(error))
        print(f"{step}: changed")
    return 0


def apply(step: str, body: str) -> None:
    """手順 1 つを書き込む。"""
    if step == "確認事項への返信":
        common.write_comment(
            body.rstrip() + common.REPLY_BLOCK, lambda: common.has_reply(common.comment_body())
        )
    elif step == "担当者の解除":
        common.edit_issue(
            "--remove-assignee",
            common.ASSIGNEE,
            lambda: common.ASSIGNEE not in common.issue_state()[2],
        )
    else:
        common.edit_issue(
            "--remove-label",
            common.DISCUSSION_LABEL,
            lambda: common.DISCUSSION_LABEL not in common.issue_state()[1],
        )


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
