"""open の追従 Issue に、修正後のスクリプトの案内と、作業 PR への連絡があるかを、参照するだけで観測する。"""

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
        # 着手済みの Issue は、open の作業 PR への連絡と、担当のエージェントのラベルも要る
        pull = issue.work_pull
        if pull is not None:
            is_noticed = pull.notice_id is not None and pull.is_assigned
            print(
                f"{issue.name} 作業 PR #{pull.number} への連絡（コメント: {pull.notice_id}・"
                f"担当のラベル: {pull.is_assigned}）: {'ok' if is_noticed else 'failed'}"
            )
            failed |= not is_noticed
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
