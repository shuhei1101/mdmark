"""open の追従 Issue の本文へ修正後のスクリプトの案内を追記し、着手済みの Issue では作業 PR の planner へ連絡する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import common  # noqa: E402

BODY_STEP = "本文への追記"
COMMENT_STEP = "作業 PR への連絡"
LABEL_STEP = "作業 PR の確認ラベル"


def steps(issue: common.Issue, commit: str) -> dict[str, bool]:
    """Issue 1 件の書き込みごとに、書き込みが要るかを返却する。"""
    # 着手前の Issue は着手するときに本文を参照するため、連絡は着手済みの Issue のみ
    pull = issue.work_pull if issue.is_open else None
    return {
        # 閉じた Issue は追従を終えているため、何も書き込まない
        BODY_STEP: issue.is_open and common.section(commit) not in issue.body,
        COMMENT_STEP: pull is not None and pull.notice_id is None,
        # planner がコメントの無い状態で起動しないよう、コメントの後に付ける
        LABEL_STEP: pull is not None and not pull.is_assigned,
    }


def apply(step: str, issue: common.Issue, commit: str) -> None:
    """手順 1 つを書き込む。"""

    def latest() -> common.Issue:
        return common.read_issue(issue.repo, issue.number)

    def latest_pull() -> common.WorkPull | None:
        return latest().work_pull

    if step == BODY_STEP:
        # 計画の後に変わった本文を上書きしないよう、取得し直した本文へ追記する
        common.write(
            "PATCH",
            f"repos/{issue.repo}/issues/{issue.number}",
            {"body": common.with_section(latest().body, commit)},
            lambda: common.section(commit) in latest().body,
        )
        return
    # 計画の後に閉じた作業 PR には書き込まない
    pull = latest_pull()
    if pull is None:
        return
    path = f"repos/{issue.repo}/issues/{pull.number}"
    if step == COMMENT_STEP:
        common.write(
            "POST",
            f"{path}/comments",
            {"body": common.notice(issue)},
            lambda: (now := latest_pull()) is None or now.notice_id is not None,
        )
    elif not pull.is_assigned:
        common.write(
            "POST",
            f"{path}/labels",
            {"labels": [common.PLANNER_LABEL]},
            lambda: (now := latest_pull()) is None or now.is_assigned,
        )


def apply_all(plans: list[tuple[common.Issue, dict[str, bool]]], commit: str) -> int:
    """Issue ごとに、本文 → コメント → ラベルの順に書き込む。失敗したら 1 を返却して止まる。"""
    for issue, needed in plans:
        for step, is_needed in needed.items():
            if not is_needed:
                print(f"{issue.name} {step}: skipped")
                continue
            try:
                apply(step, issue, commit)
            except RuntimeError as error:
                return common.fail(f"{issue.name} {step}", str(error))
            print(f"{issue.name} {step}: changed")
    return 0


def main(argv: list[str]) -> int:
    """前提確認 → 計画 → 適用の順に進める。"""
    # 前提確認: 引数は無しか --dry-run だけで、作業 PR がマージ済み
    if argv not in ([], ["--dry-run"]):
        return common.fail("前提確認", f"受け付けない引数です: {argv}")
    try:
        commit = common.merge_commit()
        issues = [common.read_issue(repo, number) for repo, number in common.TARGETS]
    except RuntimeError as error:
        return common.fail("前提確認", str(error))
    print(f"前提確認: ok（{commit}）")

    # 計画: 書き込みごとに適用済みかを判定する
    plans = [(issue, steps(issue, commit)) for issue in issues]
    if argv:
        print(f"追記するセクション:\n{common.section(commit)}\n")
        for issue, needed in plans:
            for step, is_needed in needed.items():
                print(f"{issue.name} {step}: {'changed' if is_needed else 'skipped'}")
        return 0

    # 適用
    return apply_all(plans, commit)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
