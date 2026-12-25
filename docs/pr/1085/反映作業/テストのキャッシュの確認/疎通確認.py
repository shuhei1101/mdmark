"""GitHub の認証と、test.yml の実行・キャッシュを参照できることを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import REPO, WORKFLOW, fail, find_cache, gh, list_runs, report  # noqa: E402

gh(["auth", "status"], step="GitHub の認証")
report("GitHub の認証", "ok")

state = gh(
    ["api", f"repos/{REPO}/actions/workflows/{WORKFLOW}", "--jq", ".state"],
    step="workflow の参照",
).strip()
if state != "active":
    fail("workflow の参照", f"{WORKFLOW} の状態が active ではない: {state}")
report("workflow の参照", "ok")

list_runs("push", "実行の参照")
report("実行の参照", "ok")

find_cache("キャッシュの参照")
report("キャッシュの参照", "ok")
