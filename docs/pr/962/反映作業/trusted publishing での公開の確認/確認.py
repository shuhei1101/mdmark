"""secret NPM_TOKEN が無く、最後の手動の develop の配布物の再作成が公開に成功し、develop の配布物のバージョンが npm にあるかを参照のみで確認する。"""

import sys
from typing import cast

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    BRANCH,
    PUBLISH_STEP,
    REPO,
    WORKFLOW,
    develop_npm_version,
    gh_json,
    has_npm_token,
    published_versions,
)


def main() -> int:
    failed = False
    if has_npm_token():
        print("secret NPM_TOKEN の削除: failed")
        failed = True
    else:
        print("secret NPM_TOKEN の削除: ok")

    runs = gh_json(
        [
            "run",
            "list",
            "--repo",
            REPO,
            "--workflow",
            WORKFLOW,
            "--event",
            "workflow_dispatch",
            "--branch",
            BRANCH,
            "--json",
            "databaseId,url,conclusion",
            "--limit",
            "1",
        ]
    )
    run_list = cast("list[object]", runs if isinstance(runs, list) else [])
    if not run_list or not isinstance(run_list[0], dict):
        print("手動の再作成の実行: failed")
        return 1
    latest = cast("dict[str, object]", run_list[0])
    print(f"手動の再作成の実行: {latest.get('url')}（{latest.get('conclusion')}）")
    jobs = gh_json(["run", "view", str(latest.get("databaseId")), "--repo", REPO, "--json", "jobs"])
    job_list = cast(
        "list[object]",
        cast("dict[str, object]", jobs).get("jobs", []) if isinstance(jobs, dict) else [],
    )
    steps = [
        cast("dict[str, object]", step)
        for job in job_list
        if isinstance(job, dict)
        for step in cast("list[object]", cast("dict[str, object]", job).get("steps", []))
        if isinstance(step, dict)
    ]
    if any(
        step.get("name") == PUBLISH_STEP and step.get("conclusion") == "success" for step in steps
    ):
        print(f"step「{PUBLISH_STEP}」: ok")
    else:
        print(f"step「{PUBLISH_STEP}」: failed")
        failed = True

    version = develop_npm_version()
    print(f"develop の配布物のバージョン: {version}")
    if version in published_versions():
        print("npm のバージョン: ok")
    else:
        print("npm のバージョン: failed")
        failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
