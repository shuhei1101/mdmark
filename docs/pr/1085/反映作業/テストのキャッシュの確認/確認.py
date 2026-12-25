"""ジョブ cache がキャッシュを作り、その後の実行がキャッシュを復元して成功したことを確認する。"""

import sys
import time

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    CACHE_KEY_PREFIX,
    POLL_SECONDS,
    fail,
    find_cache,
    list_runs,
    read_jobs,
    read_time,
    report,
    runs_after_cache,
)

# 起動した実行の完了を待つ上限（秒）。単体テストのジョブの実測 175 秒の 2 倍に、ランナーの割り当てを待つ 5 分を加えた、間隔の倍数
RUN_WAIT_SECONDS = 660
STEP_CACHE = "ジョブ cache"
STEP_RUN = "キャッシュを復元した実行"
# キャッシュを復元した場合の、step ごとの結論
EXPECTED_STEPS = {
    "依存とブラウザを復元する": "success",
    "依存をインストールする": "skipped",
    "ブラウザをインストールする": "skipped",
    "ブラウザの OS のライブラリを入れる": "success",
}

cache = find_cache(STEP_CACHE)
if cache is None:
    fail(STEP_CACHE, f"{CACHE_KEY_PREFIX} で始まるキャッシュが develop に無い")
print(f"{cache['key']}（{cache['createdAt']}）")

# キャッシュを作った時刻を含む実行の、ジョブ cache の結論を確認する
created = read_time(cache["createdAt"])
makers = [
    run
    for event in ("push", "schedule", "workflow_dispatch")
    for run in list_runs(event, STEP_CACHE)
    if read_time(run["createdAt"]) <= created <= read_time(run["updatedAt"])
]
cache_jobs = [read_jobs(run["databaseId"], STEP_CACHE)["cache"] for run in makers]
if not any(job["conclusion"] == "success" for job in cache_jobs):
    fail(STEP_CACHE, f"成功したジョブ cache が無い: {[run['url'] for run in makers]}")
report(STEP_CACHE, "ok")

end = time.monotonic() + RUN_WAIT_SECONDS
while True:
    runs = runs_after_cache(cache, STEP_RUN)
    if runs and runs[0]["status"] == "completed":
        break
    if time.monotonic() + POLL_SECONDS > end:
        fail(STEP_RUN, f"{RUN_WAIT_SECONDS} 秒で完了しない。最後の状態: {runs[:1]}")
    time.sleep(POLL_SECONDS)

run = runs[0]
print(run["url"])
job = read_jobs(run["databaseId"], STEP_RUN)["test"]
print(f"  ジョブ test: {job['conclusion']}")
steps = {step["name"]: step["conclusion"] for step in job["steps"]}
actual = {name: steps.get(name) for name in EXPECTED_STEPS}
for name, conclusion in actual.items():
    print(f"  {name}: {conclusion}")
if job["conclusion"] != "success" or actual != EXPECTED_STEPS:
    fail(STEP_RUN, f"ジョブの成功と、step の結論が想定と異なる。想定: {EXPECTED_STEPS}")
report(STEP_RUN, "ok")
