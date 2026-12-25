"""新規のキーのキャッシュができるのを待ち、develop で test.yml を layer=unit で起動する。"""

import base64
import sys
import time

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    CACHE_KEY_PREFIX,
    POLL_SECONDS,
    REPO,
    WORKFLOW,
    fail,
    find_cache,
    gh,
    report,
    runs_after_cache,
)

# ジョブ cache の完了を待つ上限（秒）。実測の 75 秒に WebKit の導入の約 25 秒を加えた値の 2 倍を超える、間隔の倍数
CACHE_WAIT_SECONDS = 240
KEY_IN_WORKFLOW = "test-deps-chromium-webkit-${{ runner.os }}-"
STEP_CACHE = "キャッシュの作成"
STEP_START = "test.yml の起動"

args = sys.argv[1:]
if args not in ([], ["--dry-run"]):
    fail("前提確認", f"使用できない引数: {args}")
dry_run = args == ["--dry-run"]

# 前提確認: マージした workflow が develop にある
content = gh(
    [
        "api",
        f"repos/{REPO}/contents/.github/workflows/{WORKFLOW}?ref=develop",
        "--jq",
        ".content",
    ],
    step="前提確認",
)
if KEY_IN_WORKFLOW not in base64.b64decode(content).decode():
    fail("前提確認", f"develop の {WORKFLOW} に、キー {KEY_IN_WORKFLOW} が無い")
report("前提確認", "ok")

# 計画: キャッシュが無ければ、マージの push で起動したジョブ cache の完了を待つ
cache = find_cache(STEP_CACHE)
if cache is None and dry_run:
    report(STEP_CACHE, "missing")
    print(f"{CACHE_KEY_PREFIX} で始まるキャッシュが develop に無い")
    report(STEP_START, "changed")
    sys.exit(0)
end = time.monotonic() + CACHE_WAIT_SECONDS
while cache is None:
    if time.monotonic() + POLL_SECONDS > end:
        fail(STEP_CACHE, f"{CACHE_WAIT_SECONDS} 秒で {CACHE_KEY_PREFIX} のキャッシュができない")
    time.sleep(POLL_SECONDS)
    cache = find_cache(STEP_CACHE)
report(STEP_CACHE, "ok")
print(f"{cache['key']}（{cache['createdAt']}）")

# 失敗と取り消しの後は、もう一度起動する
runs = [run for run in runs_after_cache(cache, STEP_START) if run["conclusion"] in ("", "success")]
if runs:
    report(STEP_START, "skipped")
    print(runs[0]["url"])
    sys.exit(0)
if dry_run:
    report(STEP_START, "changed")
    sys.exit(0)

# 適用: 重ねて起動しないよう、再試行しない
output = gh(
    [
        "workflow",
        "run",
        WORKFLOW,
        "--repo",
        REPO,
        "--ref",
        "develop",
        "-f",
        "layer=unit",
    ],
    step=STEP_START,
    retry=False,
)
report(STEP_START, "changed")
print(output.strip())
