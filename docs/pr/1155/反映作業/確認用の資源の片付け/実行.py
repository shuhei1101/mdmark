"""手動の起動での再試行の確認で作成した、確認用の Issue を閉じ、ブランチとラベルを削除する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む


def plan() -> list[tuple[str, list[str]]]:
    """まだ残っている確認用の資源の片付けの、手順の名前と gh の引数を返却する。"""
    writes: list[tuple[str, list[str]]] = []
    has_label = common.label_exists()
    # ラベルを削除すると Issue を探せなくなるため、Issue を先に閉じる
    for issue in common.labeled_issues() if has_label else []:
        number = str(issue.get("number"))
        writes.append((f"Issue #{number} を閉じる", ["issue", "close", number, "-R", common.REPO]))
    for branch in common.BRANCHES.values():
        if common.branch_exists(branch):
            path = f"repos/{common.REPO}/git/refs/heads/{branch}"
            writes.append((f"ブランチ {branch} の削除", ["api", "-X", "DELETE", path]))
        else:
            print(f"ブランチ {branch} の削除: skipped")
    if has_label:
        delete = ["label", "delete", common.LABEL, "-R", common.REPO, "--yes"]
        writes.append(("確認用のラベルの削除", delete))
    else:
        print("確認用のラベルの削除: skipped")
    return writes


def main(argv: list[str]) -> int:
    """前提確認・計画・適用の順に実行し、終了コードを返却する。"""
    if argv not in ([], ["--dry-run"]):
        print("前提確認: failed")
        print("引数は --dry-run のみ指定できます")
        return 1
    # 完了していない実行があると、削除の後に Issue とブランチへ書き込まれる
    runs = [common.latest_run(branch) for branch in common.BRANCHES.values()]
    running = [run for run in runs if run and run.get("status") != "completed"]
    if running:
        print("前提確認: failed")
        print(f"完了していない実行があります: {running}")
        return 1
    print("前提確認: ok")
    for name, args in plan():
        if argv == []:
            common.gh(args)
        else:
            print(f"  gh {' '.join(args)}")
        print(f"{name}: changed")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except common.CommandError as error:
        print("書き込み: failed")
        print(error)
        sys.exit(1)
