"""secret NPM_TOKEN の無い状態で develop の配布物の再作成を手動で起動し、trusted publishing でプレリリースを公開させる。"""

import sys
import time
from typing import cast

sys.dont_write_bytecode = True

from common import BRANCH, REPO, WORKFLOW, gh_json, has_npm_token, report_failure, run  # noqa: E402

# 起動した実行が一覧に出るまでの待ち（間隔 5 秒・回数 12。GitHub が実行を作るまでの数秒に余裕を持たせる）
RUN_LOOKUP_INTERVAL_SECONDS = 5
RUN_LOOKUP_COUNT = 12
# 1 回の再作成の実行の待ちの上限（ビルドと公開を含む job が数分で終わるのに対し、ランナーの割り当て待ちを含めて 20 分）
RUN_WATCH_TIMEOUT_SECONDS = 1200


def find_run(started: str) -> str:
    """起動した時刻の後の手動の実行の ID を返却する（見つからなければ空文字）。"""
    args = [
        "run",
        "list",
        "--repo",
        REPO,
        "--workflow",
        WORKFLOW,
        "--event",
        "workflow_dispatch",
        "--created",
        f">={started}",
        "--json",
        "databaseId",
        "--limit",
        "1",
    ]
    for _ in range(RUN_LOOKUP_COUNT):
        runs = gh_json(args)
        if isinstance(runs, list) and runs and isinstance(runs[0], dict):
            return str(cast("dict[str, object]", runs[0]).get("databaseId", ""))
        time.sleep(RUN_LOOKUP_INTERVAL_SECONDS)
    return ""


def main(argv: list[str]) -> int:
    # 前提確認
    if len(argv) > 1 or (len(argv) == 1 and argv[0] != "--dry-run"):
        report_failure("前提確認", "実行.py " + " ".join(argv), "引数は無しか --dry-run のみです")
        return 1
    try:
        token = has_npm_token()
    except RuntimeError as error:
        report_failure("前提確認", f"gh secret list --repo {REPO}", str(error))
        return 1
    if token:
        # NPM_TOKEN が残っている: トークンで公開され trusted publishing の確認にならないため止める
        report_failure("前提確認", f"gh secret list --repo {REPO}", "NPM_TOKEN が残っています")
        return 1
    print("前提確認: ok")

    # 計画（--dry-run もここを通る）
    print(f"{WORKFLOW} の手動の起動（ref={BRANCH}・test_registry=none）: changed")
    if argv == ["--dry-run"]:
        return 0

    # 適用
    started = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 5))
    command = [
        "gh",
        "workflow",
        "run",
        WORKFLOW,
        "--repo",
        REPO,
        "--ref",
        BRANCH,
        "-f",
        f"ref={BRANCH}",
    ]
    result = run(command)
    if result.returncode != 0:
        report_failure(f"{WORKFLOW} の起動", command, result.stderr)
        return 1
    run_id = find_run(started)
    if run_id == "":
        report_failure(f"{WORKFLOW} の実行", "gh run list", "起動した実行が一覧に出ません")
        return 1
    print(f"{WORKFLOW} の実行: https://github.com/{REPO}/actions/runs/{run_id}")
    watch = ["gh", "run", "watch", run_id, "--repo", REPO, "--exit-status"]
    watched = run(watch, timeout=RUN_WATCH_TIMEOUT_SECONDS)
    if watched.returncode != 0:
        report_failure(f"{WORKFLOW} の実行", watch, watched.stderr or watched.stdout[-2000:])
        return 1
    print(f"{WORKFLOW} の手動の起動（ref={BRANCH}・test_registry=none）: changed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
