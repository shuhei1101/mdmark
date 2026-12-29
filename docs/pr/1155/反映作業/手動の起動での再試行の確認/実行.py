"""確認用のラベルとブランチを作成し、代役の応答ごとに develop-dist を手動で起動する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む


def plan() -> list[tuple[str, list[str]]]:
    """まだ済んでいない書き込みの、手順の名前と gh の引数を、実行する順に返却する。"""
    writes: list[tuple[str, list[str]]] = []
    if common.label_exists():
        print("確認用のラベルの作成: skipped")
    else:
        writes.append(
            ("確認用のラベルの作成", ["label", "create", common.LABEL, "-R", common.REPO])
        )
    head = common.gh(["api", f"repos/{common.REPO}/commits/develop", "--jq", ".sha"]).strip()
    for mode, branch in common.BRANCHES.items():
        # 配布物のバージョンはビルドした commit の SHA を持つため、develop の先頭から分けるのみで差分が出る
        if common.branch_exists(branch):
            print(f"ブランチ {branch} の作成: skipped")
        else:
            ref = ["-f", f"ref=refs/heads/{branch}", "-f", f"sha={head}"]
            writes.append(
                (f"ブランチ {branch} の作成", ["api", f"repos/{common.REPO}/git/refs", *ref])
            )
        # 実行が既にある応答は、もう一度起動しない
        if common.latest_run(branch) is not None:
            print(f"{mode} の起動: skipped")
            continue
        inputs = {
            "ref": branch,
            "failure_label": common.LABEL,
            "test_purge": mode,
            "test_registry": "accept",
        }
        fields = [part for key, value in inputs.items() for part in ("-f", f"{key}={value}")]
        run = ["workflow", "run", common.WORKFLOW, "-R", common.REPO, "--ref", branch, *fields]
        writes.append((f"{mode} の起動", run))
    return writes


def main(argv: list[str]) -> int:
    """前提確認・計画・適用の順に実行し、終了コードを返却する。"""
    if argv not in ([], ["--dry-run"]):
        print("前提確認: failed")
        print("引数は --dry-run のみ指定できます")
        return 1
    # develop の workflow が代役の入力を持つか
    path = f"repos/{common.REPO}/contents/.github/workflows/{common.WORKFLOW}?ref=develop"
    workflow = common.gh(["api", path, "-H", "Accept: application/vnd.github.raw"])
    if "test_purge:" not in workflow:
        print("前提確認: failed")
        print("develop の workflow に入力 test_purge がありません（PR #1155 のマージの前）")
        # 計画のみの場合は、マージの前でも書き込みの一覧を出す
        if argv == []:
            return 1
    else:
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
