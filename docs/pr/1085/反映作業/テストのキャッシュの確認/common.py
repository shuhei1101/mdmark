"""テストの workflow のキャッシュの確認のスクリプトが共有する、GitHub の読み取り。"""

import json
import subprocess
import sys
import time
from datetime import datetime
from typing import NoReturn, TypedDict, cast

REPO = "shuhei1101/mdmark"
WORKFLOW = "test.yml"
# マージで入る、ブラウザの名前を含むキャッシュのキーの頭
CACHE_KEY_PREFIX = "test-deps-chromium-webkit-Linux-"
# 完了を確認する間隔（秒）
POLL_SECONDS = 30
# 1 回の gh の待ちの上限（秒）
GH_TIMEOUT_SECONDS = 30
# gh の一時的な失敗の再試行の回数
GH_ATTEMPTS = 3


class Cache(TypedDict):
    """gh cache list の 1 件。"""

    key: str
    createdAt: str


class Run(TypedDict):
    """gh run list の 1 件。"""

    databaseId: int
    status: str
    conclusion: str
    createdAt: str
    updatedAt: str
    url: str


class Step(TypedDict):
    """ジョブの step 1 件。"""

    name: str
    conclusion: str


class Job(TypedDict):
    """実行のジョブ 1 件。"""

    name: str
    conclusion: str
    steps: list[Step]


class RunView(TypedDict):
    """gh run view の結果。"""

    jobs: list[Job]


def report(step: str, result: str) -> None:
    """手順の結果の行を出す。"""
    print(f"{step}: {result}", flush=True)


def fail(step: str, detail: str) -> NoReturn:
    """失敗の行と理由を出して終える。"""
    report(step, "failed")
    print(detail, flush=True)
    sys.exit(1)


def gh(args: list[str], *, step: str, retry: bool = True) -> str:
    """gh を実行して出力を返却する。読み取りの失敗は上限つきで再試行する。"""
    detail = ""
    for attempt in range(GH_ATTEMPTS if retry else 1):
        if attempt > 0:
            time.sleep(attempt * 2)
        try:
            done = subprocess.run(
                ["gh", *args],  # noqa: S607
                capture_output=True,
                text=True,
                timeout=GH_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired:
            detail = f"{GH_TIMEOUT_SECONDS} 秒で終わらない"
            continue
        if done.returncode == 0:
            return done.stdout
        detail = done.stderr.strip()
    fail(step, f"$ gh {' '.join(args)}\n{detail}")


def read_time(value: str) -> datetime:
    """GitHub の時刻を読み取る。"""
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def find_cache(step: str) -> Cache | None:
    """develop の、新規のキーの最新のキャッシュ（無ければ None）。"""
    caches = cast(
        "list[Cache]",
        json.loads(
            gh(
                [
                    "cache",
                    "list",
                    "--repo",
                    REPO,
                    "--ref",
                    "refs/heads/develop",
                    "--key",
                    CACHE_KEY_PREFIX,
                    "--json",
                    "key,createdAt",
                ],
                step=step,
            )
        ),
    )
    return max(caches, key=lambda cache: read_time(cache["createdAt"]), default=None)


def list_runs(event: str, step: str) -> list[Run]:
    """develop の test.yml の実行を、新しい順に返却する。"""
    return cast(
        "list[Run]",
        json.loads(
            gh(
                [
                    "run",
                    "list",
                    "--repo",
                    REPO,
                    "--workflow",
                    WORKFLOW,
                    "--branch",
                    "develop",
                    "--event",
                    event,
                    "--limit",
                    "20",
                    "--json",
                    "databaseId,status,conclusion,createdAt,updatedAt,url",
                ],
                step=step,
            )
        ),
    )


def runs_after_cache(cache: Cache, step: str) -> list[Run]:
    """キャッシュを作った後に手動で起動した実行を、新しい順に返却する。"""
    created = read_time(cache["createdAt"])
    return [
        run for run in list_runs("workflow_dispatch", step) if read_time(run["createdAt"]) > created
    ]


def read_jobs(run_id: int, step: str) -> dict[str, Job]:
    """実行のジョブを、名前から参照できる表で返却する。"""
    text = gh(["run", "view", str(run_id), "--repo", REPO, "--json", "jobs"], step=step)
    return {job["name"]: job for job in cast("RunView", json.loads(text))["jobs"]}
