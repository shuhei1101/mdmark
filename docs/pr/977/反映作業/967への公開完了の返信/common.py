"""#967 への公開完了の返信で、各スクリプトが共有する値と処理。"""

from __future__ import annotations

import http.client
import json
import random
import subprocess
import sys
import time
from typing import TYPE_CHECKING, TypeGuard, cast

if TYPE_CHECKING:
    from collections.abc import Callable

sys.dont_write_bytecode = True

REPO = "shuhei1101/mdmark"
# 公開を確認するタグ・バージョンと、公開の workflow
TAG = "v0.16.0"
VERSION = "0.16.0"
WORKFLOW = "npm-publish.yml"
REGISTRY_HOST = "registry.npmjs.org"
REGISTRY_PATH = "/@shuhei_nishikawa%2Fmdmark"
# 返信する Issue と、確認事項のコメント
ISSUE = 967
COMMENT_ID = 7846312415
# 外すラベル・担当者と、残すラベル
DISCUSSION_LABEL = "議論中"
ASSIGNEE = "shuhei1101"
KEPT_LABEL = "確認:planner"
# 追記するブロック。from 行の無いブロックがユーザーの回答になる
REQUEST_URL = "https://github.com/shuhei1101/mdmark/pull/977#issuecomment-7936011352"
REPLY = (
    f"trusted publisher は作り直し済みで、{TAG} の公開が成功した。\n\n"
    f"（{ASSIGNEE} の[反映作業の依頼]({REQUEST_URL})による回答。PR #977 の反映作業が投稿した）"
)
REPLY_BLOCK = f"\n\n------\n\n{REPLY}\n"
# 実行の全体の期限。1 回の呼び出しの上限は、この期限までの残り時間にする
# 外側のコマンドの待ちの上限 300 秒から余裕 50% を除いた 300 ÷ 1.5 = 200 秒（規約『資源値の決め方』）
# 公開の workflow の実測の最大 44 秒（2026-12-18 の 10 回）を待つ時間を含む
DEADLINE_SEC = 200
STARTED = time.monotonic()
# 公開の完了と registry への反映を確認し直す間隔
POLL_SEC = 10
# 一時的なエラーの試行の回数と、指数バックオフの 1 回目の間隔の上限（1 秒・2 秒。0 からのジッター）
ATTEMPTS = 3
BACKOFF_BASE_SEC = 1
HTTP_OK = 200
HTTP_SERVER_ERROR = 500
# gh の stderr のうち、一時的なエラーを表す文字列
TRANSIENT_MARKS = ("HTTP 5", "timeout", "connection", "EOF", "dial tcp", "TLS")


class TransientError(Exception):
    """一時的な通信エラー（接続の失敗・タイムアウト・5xx）。"""


def is_object(value: object) -> TypeGuard[dict[str, object]]:
    """JSON のオブジェクトか。"""
    return isinstance(value, dict)


def is_array(value: object) -> TypeGuard[list[object]]:
    """JSON の配列か。"""
    return isinstance(value, list)


def remaining() -> float:
    """実行の全体の期限までの残り時間（秒）を返却する。期限を過ぎていれば `RuntimeError`。"""
    left = DEADLINE_SEC - (time.monotonic() - STARTED)
    if left <= 0:
        message = f"実行の全体の期限 {DEADLINE_SEC} 秒を過ぎました"
        raise RuntimeError(message)
    return left


def _wait_backoff(attempt: int) -> None:
    """次の試行の前に、指数バックオフ + ジッターで待つ。"""
    # ジッターは暗号の用途ではない
    backoff = random.uniform(0, BACKOFF_BASE_SEC * (1 << attempt))  # noqa: S311
    time.sleep(min(backoff, remaining()))


def _wait_rate_limit(message: str) -> None:
    """GitHub のレートリミットの回復まで待つ。期限までに回復しなければ `RuntimeError`。"""
    try:
        reset = _gh_once(["api", "rate_limit", "--jq", ".resources.core.reset"]).strip()
    except TransientError as error:
        raise RuntimeError(message) from error
    wait = int(reset) - time.time() + 1
    if wait >= remaining():
        at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(reset)))
        detail = f"{message}\nレートリミットの回復の時刻: {at}"
        raise RuntimeError(detail)
    time.sleep(max(wait, 0))


def _gh_once(args: list[str], stdin: str | None = None) -> str:
    """`gh` を 1 回実行して標準出力を返却する。一時的なエラーは `TransientError`。"""
    command = ["gh", *args]
    try:
        result = subprocess.run(
            command, input=stdin, capture_output=True, text=True, timeout=remaining(), check=False
        )
    except subprocess.TimeoutExpired as error:
        raise TransientError(str(error)) from error
    if result.returncode == 0:
        return result.stdout
    message = f"{' '.join(command)}: {result.stderr.strip()}"
    if "rate limit" not in message.lower() and any(mark in message for mark in TRANSIENT_MARKS):
        raise TransientError(message)
    raise RuntimeError(message)


def _retry[T](call: Callable[[], T]) -> T:
    """一時的なエラーとレートリミットの間だけ、上限つきで `call` を呼び直す。"""
    last = ""
    for attempt in range(ATTEMPTS):
        try:
            return call()
        except TransientError as error:
            last = str(error)
            if attempt < ATTEMPTS - 1:
                _wait_backoff(attempt)
        except RuntimeError as error:
            last = str(error)
            if "rate limit" not in last.lower():
                raise
            _wait_rate_limit(last)
    raise RuntimeError(last)


def gh_json(args: list[str]) -> object:
    """`gh` で参照し、JSON の出力を返却する。"""
    return cast("object", json.loads(_retry(lambda: _gh_once(args)) or "null"))


def publish_run() -> tuple[str, str, str]:
    """タグの push で動いた公開の最新の実行の `(状態, 結論, URL)` を返却する。無ければ全て空文字。"""
    runs = gh_json(
        [
            *("run", "list", "--repo", REPO, "--workflow", WORKFLOW, "--branch", TAG),
            *("--event", "push", "--limit", "1", "--json", "status,conclusion,url"),
        ]
    )
    if not is_array(runs) or not runs or not is_object(run := runs[0]):
        return "", "", ""
    return str(run["status"]), str(run["conclusion"]), str(run["url"])


def _registry_document() -> object:
    """npm の registry のパッケージの文書を返却する。"""
    connection = http.client.HTTPSConnection(REGISTRY_HOST, timeout=remaining())
    try:
        connection.request("GET", REGISTRY_PATH, headers={"Accept": "application/json"})
        response = connection.getresponse()
        text = response.read().decode(errors="replace")
        message = f"GET https://{REGISTRY_HOST}{REGISTRY_PATH}: {response.status} {text[:200]}"
        if response.status >= HTTP_SERVER_ERROR:
            raise TransientError(message)
        if response.status != HTTP_OK:
            raise RuntimeError(message)
        return cast("object", json.loads(text))
    except (OSError, http.client.HTTPException, json.JSONDecodeError) as error:
        message = f"GET https://{REGISTRY_HOST}{REGISTRY_PATH}: {error!r}"
        raise TransientError(message) from error
    finally:
        connection.close()


def is_published() -> bool:
    """npm の registry の `versions` に `VERSION` があるかを返却する。"""
    document = _retry(_registry_document)
    versions = document.get("versions") if is_object(document) else None
    return is_object(versions) and VERSION in versions


def wait_published() -> str:
    """公開の実行の成功と registry への反映を期限まで待ち、実行の URL を返却する。

    実行が失敗していれば待たずに `RuntimeError`。
    """
    while True:
        status, conclusion, url = publish_run()
        if not status:
            reason = f"{TAG} の push で動いた {WORKFLOW} の実行がありません"
            raise RuntimeError(reason)
        if status == "completed" and conclusion != "success":
            reason = f"{WORKFLOW} の実行が成功していません（{conclusion}）: {url}"
            raise RuntimeError(reason)
        if status == "completed" and is_published():
            return url
        if remaining() <= POLL_SEC:
            reason = f"期限までに公開を確認できません（実行の状態: {status}）: {url}"
            raise RuntimeError(reason)
        time.sleep(POLL_SEC)


def comment_body() -> str:
    """確認事項のコメントの本文を返却する。"""
    comment = gh_json(["api", f"repos/{REPO}/issues/comments/{COMMENT_ID}"])
    if not is_object(comment):
        message = f"コメント {COMMENT_ID} を参照できません"
        raise RuntimeError(message)
    return str(comment["body"])


def issue_state() -> tuple[str, list[str], list[str]]:
    """Issue の `(状態, ラベル, 担当者)` を返却する。"""
    issue = gh_json(
        ["issue", "view", str(ISSUE), "--repo", REPO, "--json", "state,labels,assignees"]
    )
    if not is_object(issue):
        message = f"#{ISSUE} を参照できません"
        raise RuntimeError(message)
    return str(issue["state"]), _names(issue["labels"], "name"), _names(issue["assignees"], "login")


def _names(items: object, key: str) -> list[str]:
    """オブジェクトの配列から `key` の値の並びを返却する。"""
    return [str(item[key]) for item in items if is_object(item)] if is_array(items) else []


def has_reply(body: str) -> bool:
    """返信のブロックを追記済みか。"""
    return REPLY in body.replace("\r\n", "\n")


def write(args: list[str], is_applied: Callable[[], bool], stdin: str | None = None) -> None:
    """`gh` で書き込む。一時的なエラーの後は、適用済みかを判定してから再試行する。"""
    tried = False

    def attempt() -> None:
        nonlocal tried
        if tried and is_applied():
            return
        tried = True
        _ = _gh_once(args, stdin)

    _retry(attempt)


def write_comment(body: str, is_applied: Callable[[], bool]) -> None:
    """確認事項のコメントの本文を書き換える。"""
    path = f"repos/{REPO}/issues/comments/{COMMENT_ID}"
    write(
        ["api", "--method", "PATCH", path, "--input", "-", "--silent"],
        is_applied,
        json.dumps({"body": body}),
    )


def edit_issue(option: str, value: str, is_applied: Callable[[], bool]) -> None:
    """Issue のラベル・担当者を 1 つ変える。"""
    write(["issue", "edit", str(ISSUE), "--repo", REPO, option, value], is_applied)


def fail(step: str, detail: str) -> int:
    """失敗の行と詳細を出して 1 を返却する。"""
    print(f"{step}: failed")
    print(detail, file=sys.stderr)
    return 1
