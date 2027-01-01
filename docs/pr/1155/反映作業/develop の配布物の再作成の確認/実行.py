"""マージの commit を含む develop-dist の実行が成功も実行中もしていない場合のみ、develop の配布物の再作成を起動する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む

# 起動した実行が一覧に現れるまで待つ上限（通常は数秒で現れる）
APPEAR_LIMIT_SECONDS = 90


def plan(run: dict[str, object] | None) -> list[str] | None:
    """マージの commit を含む最新の実行から、起動する gh の引数を決める（起動が不要なら None）。"""
    # 実行が無い（後の push で止められ、一覧に残らない場合を含む）: 手動で起動する
    dispatch = ["workflow", "run", common.WORKFLOW, "-R", common.REPO, "--ref", "develop"]
    if run is None:
        return dispatch
    # 実行中か成功: 何もしない
    if run.get("status") != "completed" or run.get("conclusion") == "success":
        return None
    # 失敗: push の実行のまま再実行する
    if run.get("conclusion") == "failure":
        return ["run", "rerun", str(run.get("databaseId")), "-R", common.REPO]
    # 取り消し・開始の失敗など、再実行できない場合がある結論: 手動で起動する
    return dispatch


def main(argv: list[str]) -> int:
    """前提確認・計画・適用の順に実行し、終了コードを返却する。"""
    if argv not in ([], ["--dry-run"]):
        print("前提確認: failed")
        print("引数は --dry-run のみ指定できます")
        return 1
    sha = common.merge_commit()
    # まだマージされていない: 実行の時期の前
    if sha == "":
        print("前提確認: failed")
        print(f"PR #{common.PR_NUMBER} がマージされていません")
        return 1
    print("前提確認: ok")
    before = common.latest_run_containing(sha)
    print(f"  マージの commit: {sha}")
    print(f"  最新の実行: {before}")
    args = plan(before)
    if args is None:
        print("配布物の再作成の起動: skipped")
        return 0
    print(f"  gh {' '.join(args)}")
    if argv == ["--dry-run"]:
        print("配布物の再作成の起動: changed")
        return 0
    common.gh(args)
    print("配布物の再作成の起動: changed")

    # 確認が起動の前の実行で判定しないように、起動した実行が一覧に現れるまで待つ
    def started() -> dict[str, object] | None:
        run = common.latest_run_containing(sha)
        if run is None:
            return None
        is_new = before is None or run.get("databaseId") != before.get("databaseId")
        return run if is_new or run.get("status") != "completed" else None

    run = common.wait_until(started, APPEAR_LIMIT_SECONDS)
    ok = common.report("起動した実行", ok=run is not None, detail=str(run))
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except common.CommandError as error:
        print("書き込み: failed")
        print(error)
        sys.exit(1)
