"""既存のタグ v0.1.0〜v0.15.0 を、タグの公開の workflow を v0.1.0 から 1 本ずつ手動で起動して npm へ公開する。"""

import json
import sys
import time
from typing import cast

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    REGISTRY_URL,
    REPO,
    TAGS,
    WORKFLOW,
    WORKFLOW_REF,
    published_versions,
    report_failure,
    run,
)

# 起動した実行が一覧に出るまでの待ち（間隔 5 秒・回数 12。GitHub が実行を作るまでの数秒に余裕を持たせる）
RUN_LOOKUP_INTERVAL_SECONDS = 5
RUN_LOOKUP_COUNT = 12
# 1 回の公開の実行の待ちの上限（npm の取得・公開を含む job が数分で終わるのに対し、ランナーの割り当て待ちを含めて 20 分）
RUN_WATCH_TIMEOUT_SECONDS = 1200


def dispatch_and_watch(tag: str) -> bool:
    """タグの公開の workflow を起動し、完了まで待って成功したかを返却する。"""
    started = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 5))
    command = [
        "gh",
        "workflow",
        "run",
        WORKFLOW,
        "--repo",
        REPO,
        "--ref",
        WORKFLOW_REF,
        "-f",
        f"tag={tag}",
    ]
    result = run(command)
    if result.returncode != 0:
        report_failure(f"{tag} の公開の起動", command, result.stderr)
        return False
    run_id = ""
    list_command = [
        "gh",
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
        "databaseId,createdAt",
        "--limit",
        "1",
    ]
    for _ in range(RUN_LOOKUP_COUNT):
        listed = run(list_command)
        runs: object = (
            cast("object", json.loads(listed.stdout or "[]")) if listed.returncode == 0 else None
        )
        if isinstance(runs, list) and runs:
            first = cast("object", runs[0])
            if isinstance(first, dict):
                run_id = str(cast("dict[str, object]", first).get("databaseId", ""))
                break
        time.sleep(RUN_LOOKUP_INTERVAL_SECONDS)
    if run_id == "":
        report_failure(f"{tag} の公開の実行", list_command, "起動した実行が一覧に出ません")
        return False
    print(f"{tag} の公開の実行: https://github.com/{REPO}/actions/runs/{run_id}")
    watch_command = ["gh", "run", "watch", run_id, "--repo", REPO, "--exit-status"]
    watched = run(watch_command, timeout=RUN_WATCH_TIMEOUT_SECONDS)
    if watched.returncode != 0:
        report_failure(f"{tag} の公開", watch_command, watched.stderr or watched.stdout[-2000:])
        return False
    return True


def main(argv: list[str]) -> int:
    # 前提確認
    if len(argv) > 1 or (len(argv) == 1 and argv[0] != "--dry-run"):
        report_failure("前提確認", "実行.py " + " ".join(argv), "引数は無しか --dry-run のみです")
        return 1
    dry_run = argv == ["--dry-run"]
    try:
        versions, dist_tags = published_versions()
    except RuntimeError as error:
        report_failure("前提確認", f"GET {REGISTRY_URL}", str(error))
        return 1
    print("前提確認: ok")
    print(f"公開済みのバージョン: {', '.join(versions) if versions else 'なし'}")
    print(f"dist-tags: {json.dumps(dist_tags, ensure_ascii=False)}")

    # 計画（--dry-run もここを通る）
    pending = [tag for tag in TAGS if tag[1:] not in versions]
    for tag in TAGS:
        print(f"{tag} の公開: {'changed' if tag in pending else 'skipped'}")
    if dry_run or not pending:
        return 0

    # 適用（v0.1.0 から 1 本ずつ。起動の前に公開済みかを再判定する）
    for tag in pending:
        versions, _ = published_versions()
        if tag[1:] in versions:
            print(f"{tag} の公開: skipped")
            continue
        if not dispatch_and_watch(tag):
            return 1
        versions, _ = published_versions()
        if tag[1:] not in versions:
            report_failure(
                f"{tag} の公開",
                f"GET {REGISTRY_URL}",
                "実行は成功したがバージョンがありません",
            )
            return 1
        print(f"{tag} の公開: changed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
