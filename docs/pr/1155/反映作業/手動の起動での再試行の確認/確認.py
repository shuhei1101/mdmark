"""手動で起動した develop-dist が、再試行で成功する場合と 5xx が続く場合に、定めたとおりに終わったかを参照のみで確認する。"""

import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む

# 2 つの run の完了を待つ上限の合計。run の所要時間の実測最大 170 秒の 1.5 倍に再試行の間隔の最大 40 秒を加えた 295 秒の約 1.5 倍
RUN_LIMIT_SECONDS = 450


def check_logs(mode: str, run_id: object) -> bool:
    """キャッシュの削除の step のログの、ファイルごとの要求の結果を確認する。"""
    log = common.gh(["run", "view", str(run_id), "-R", common.REPO, "--log"])
    lines = [line for line in log.splitlines() if " 回目 HTTP " in line]
    counts = {
        f"{number} 回目 {status}": len(
            [line for line in lines if re.search(rf"{number} 回目 HTTP {status} ", line)]
        )
        for number in (1, 2, 3)
        for status in (200, 503)
    }
    files = counts["1 回目 503"]
    expected = (
        {"2 回目 200": files, "2 回目 503": 0, "3 回目 503": 0}
        if mode == "flaky"
        else {"2 回目 503": files, "3 回目 503": files, "2 回目 200": 0}
    )
    ok = files > 0 and all(counts[key] == value for key, value in expected.items())
    return common.report(f"{mode} のログ", ok=ok, detail=str(counts))


def check_run(mode: str, run: dict[str, object]) -> list[bool]:
    """応答の種類ごとに、実行の結論・step の結論・ログ・Issue を確認する。"""
    run_id = run.get("databaseId")
    steps = common.steps_of(run_id)
    purge = steps.get(common.PURGE_STEP)
    publish = steps.get(common.PUBLISH_STEP)
    expected = "success" if mode == "flaky" else "failure"
    # 失敗の Issue のタイトルは、ビルドしたブランチの名前を持つ
    branch = common.BRANCHES[mode]
    issues = [item for item in common.labeled_issues() if branch in str(item.get("title"))]
    if mode == "flaky":
        issue_ok = not issues
    else:
        bodies = "\n".join(str(item.get("body")) for item in issues)
        short_sha = str(run.get("headSha"))[:7]
        issue_ok = len(issues) == 1 and "  - dist/" in bodies and short_sha in bodies
    return [
        common.report(
            f"{mode} の実行の結論",
            ok=run.get("conclusion") == expected,
            detail=f"{run.get('url')}（{run.get('conclusion')}）",
        ),
        common.report(
            f"{mode} の step の結論",
            ok=purge == expected and publish == "success",
            detail=f"{common.PURGE_STEP}: {purge}・{common.PUBLISH_STEP}: {publish}",
        ),
        check_logs(mode, run_id),
        common.report(
            f"{mode} の Issue", ok=issue_ok, detail=str([item.get("url") for item in issues])
        ),
    ]


def main() -> int:
    """確認の全体を実行し、終了コードを返却する。"""
    runs = {mode: common.latest_run(branch) for mode, branch in common.BRANCHES.items()}
    # 起動していない応答がある: 待たずに失敗にする
    missing = [mode for mode, run in runs.items() if run is None]
    if missing:
        common.report("develop-dist の起動", ok=False, detail=f"実行がありません: {missing}")
        return 1

    def finished() -> dict[str, dict[str, object]] | None:
        found = {mode: common.latest_run(branch) for mode, branch in common.BRANCHES.items()}
        done = {
            mode: run for mode, run in found.items() if run and run.get("status") == "completed"
        }
        return done if len(done) == len(found) else None

    done = common.wait_until(finished, RUN_LIMIT_SECONDS)
    if done is None:
        common.report("develop-dist の完了", ok=False, detail=f"450 秒以内に完了しません: {runs}")
        return 1
    results = [ok for mode, run in done.items() for ok in check_run(mode, run)]
    return 0 if all(results) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except common.CommandError as error:
        print("読み取り: failed")
        print(error)
        sys.exit(1)
