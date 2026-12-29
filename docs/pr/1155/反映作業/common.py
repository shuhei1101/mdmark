"""develop-dist の反映作業のスクリプトが共通で使用する、GitHub の読み取り・書き込みと待ち。"""

import json
import subprocess
import time
import urllib.error
import urllib.request
from collections.abc import Callable  # noqa: TC003 注釈を実行時に評価する Python でも読み込めるようにする
from typing import TYPE_CHECKING, cast

if TYPE_CHECKING:
    import http.client

REPO = "shuhei1101/mdmark"
WORKFLOW = "develop-dist.yml"
PR_NUMBER = "1155"
PUBLISH_STEP = "npm へ公開する"
PURGE_STEP = "キャッシュを削除する"
# 確認用のラベルと、応答の種類ごとの確認用のブランチ
LABEL = "reflection-pr1155"
BRANCHES = {"flaky": "reflection/pr1155-flaky", "reject": "reflection/pr1155-reject"}
# 1 回の読み取りの打ち切り（GitHub の応答が数秒で返るのに対し余裕を持たせる）
TIMEOUT_SECONDS = 30
# 一時的な通信エラーの再試行の前に空ける秒数（並びの数が再試行の回数）
RETRY_DELAYS = (2, 5)
# run の状態を照会する間隔（GitHub API の消費を抑える）
POLL_SECONDS = 30
TRANSIENT_ERRORS = ("HTTP 5", "timeout", "connection", "EOF")


class CommandError(RuntimeError):
    """gh の失敗（実行したコマンドと stderr を持つ）。"""


def gh(args: list[str]) -> str:
    """gh を実行して標準出力を返却する。一時的な通信エラーのみ再試行する。"""
    command = ["gh", *args]
    for delay in (*RETRY_DELAYS, None):
        try:
            result = subprocess.run(
                command, capture_output=True, text=True, timeout=TIMEOUT_SECONDS, check=False
            )
            error = result.stderr.strip()
            # 成功: 出力を返却する
            if result.returncode == 0:
                return result.stdout
        except subprocess.TimeoutExpired:
            error = f"timeout: {TIMEOUT_SECONDS} 秒以内に終わりません"
        # 再試行を使い切ったか、一時的なエラーでない: 失敗にする
        if delay is None or not any(word.lower() in error.lower() for word in TRANSIENT_ERRORS):
            message = f"コマンド: {' '.join(command)}\n{error}"
            raise CommandError(message)
        time.sleep(delay)
    raise AssertionError


def gh_json(args: list[str]) -> object:
    """gh の標準出力を JSON として返却する。"""
    return cast("object", json.loads(gh(args) or "null"))


def records(value: object) -> list[dict[str, object]]:
    """JSON の配列のうち、オブジェクトの要素を返却する。"""
    items = cast("list[object]", value) if isinstance(value, list) else []
    return [cast("dict[str, object]", item) for item in items if isinstance(item, dict)]


def record(value: object) -> dict[str, object]:
    """JSON のオブジェクトを返却する（オブジェクトでなければ空）。"""
    return cast("dict[str, object]", value) if isinstance(value, dict) else {}


def branch_exists(branch: str) -> bool:
    """リモートにブランチがあるかを返却する。"""
    refs = gh_json(["api", f"repos/{REPO}/git/matching-refs/heads/{branch}"])
    return any(item.get("ref") == f"refs/heads/{branch}" for item in records(refs))


def label_exists() -> bool:
    """確認用のラベルがあるかを返却する。"""
    labels = gh_json(["label", "list", "-R", REPO, "--search", LABEL, "--json", "name"])
    return any(item.get("name") == LABEL for item in records(labels))


def labeled_issues() -> list[dict[str, object]]:
    """確認用のラベルの open の Issue を返却する。"""
    fields = "number,title,body,url"
    args = ["issue", "list", "-R", REPO, "--label", LABEL, "--state", "open", "--json", fields]
    return records(gh_json(args))


def latest_run(branch: str) -> dict[str, object] | None:
    """ブランチを指定して起動した develop-dist の、最新の実行を返却する（無ければ None）。"""
    fields = "databaseId,status,conclusion,url,headSha"
    args = ["run", "list", "-R", REPO, "--workflow", WORKFLOW, "--branch", branch]
    runs = records(gh_json([*args, "--limit", "1", "--json", fields]))
    return runs[0] if runs else None


def steps_of(run_id: object) -> dict[str, object]:
    """実行の step の名前から結論への対応を返却する。"""
    jobs = record(gh_json(["run", "view", str(run_id), "-R", REPO, "--json", "jobs"])).get("jobs")
    return {
        str(step.get("name")): step.get("conclusion")
        for job in records(jobs)
        for step in records(job.get("steps"))
    }


def wait_until[T](read: Callable[[], T | None], limit_seconds: int) -> T | None:
    """読み取りが値を返却するまで照会し、上限を超えたら None を返却する。"""
    for attempt in range(limit_seconds // POLL_SECONDS + 1):
        if attempt > 0:
            time.sleep(POLL_SECONDS)
        value = read()
        if value is not None:
            return value
    return None


def report(name: str, *, ok: bool, detail: str) -> bool:
    """結果の行と観測した値を出力し、合格したかを返却する。"""
    print(f"{name}: {'ok' if ok else 'failed'}")
    print(f"  {detail}")
    return ok


def fetch(url: str) -> str:
    """URL を GET し、本文を返却する。一時的な通信エラーのみ再試行する。"""
    for delay in (*RETRY_DELAYS, None):
        try:
            response = cast(
                "http.client.HTTPResponse",
                urllib.request.urlopen(url, timeout=TIMEOUT_SECONDS),  # noqa: S310 固定の https の URL
            )
            with response:
                return response.read().decode("utf-8")
        except (urllib.error.URLError, TimeoutError) as error:
            # 4xx か、再試行を使い切った: 失敗にする
            rejected = isinstance(error, urllib.error.HTTPError) and error.code < 500  # noqa: PLR2004 5xx の境界
            if delay is None or rejected:
                message = f"GET {url}\n{error}"
                raise CommandError(message) from error
            time.sleep(delay)
    raise AssertionError


def merge_commit() -> str:
    """作業 PR のマージの commit を返却する（マージされていなければ空）。"""
    args = ["pr", "view", PR_NUMBER, "-R", REPO, "--json", "mergeCommit"]
    return str(record(record(gh_json(args)).get("mergeCommit")).get("oid", ""))


def contains(commit: str, base: str) -> bool:
    """commit が base を含むかを返却する。"""
    path = f"repos/{REPO}/compare/{base}...{commit}"
    return gh(["api", path, "--jq", ".status"]).strip() in {"ahead", "identical"}


def latest_run_containing(sha: str) -> dict[str, object] | None:
    """develop の最新の develop-dist の実行が sha を含む場合に、その実行を返却する（無ければ None）。"""
    run = latest_run("develop")
    return run if run is not None and contains(str(run.get("headSha")), sha) else None
