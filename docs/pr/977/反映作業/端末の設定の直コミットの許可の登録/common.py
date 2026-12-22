"""端末の設定の直コミットの許可の登録で、各スクリプトが共有する値と処理。"""

from __future__ import annotations

import http.client
import json
import random
import sys
import time
from pathlib import Path
from typing import TYPE_CHECKING, TypeGuard, cast

if TYPE_CHECKING:
    from collections.abc import Callable

sys.dont_write_bytecode = True

# project-index の端末の設定の API
API_HOST = "127.0.0.1"
API_PORT = 8786
# 直コミットを許可する配信元
TARGET = "mdmark"
# 直コミットの許可を追加する種類
KIND = "rule_index"
# 配信元の設定（端末の設定の行の config が指す develop のワークツリーのファイル）
CONFIG = Path("/home/shuhei2441/repo/mdmark/.claude/worktrees/develop/project-index.yaml")
# 要求 1 回の上限。どちらもハングの検知だけに使用し、実測の最大の 10 倍にする（規約『資源値の決め方』）
# 実測（2026-12-22）: GET /settings/sources 37 回の最大 0.60 秒、
# 配信元 project-index の行の再読み込みを伴う POST・PATCH 6 回の最大 2.79 秒、
# 配信元 mdmark の作業ブランチの設定を追加する POST 1 回 2.06 秒
# project-index が高負荷の間は GET が 38 秒かかることがあり、上限を超えたら failed で止まる（負荷が下がってから再実行する）
GET_TIMEOUT_SEC = 6
PATCH_TIMEOUT_SEC = 28
# 一時的なエラーの試行の回数と、指数バックオフの 1 回目の間隔の上限（1 秒・2 秒。0 からのジッター）
# 実行の全体の最大は、GET の組（6 × 3 + 3 = 21 秒）が前提確認と PATCH の後の 3 回で 84 秒、
# PATCH が 28 × 3 = 84 秒、PATCH の間隔が 3 秒の合計 171 秒
# 余裕 50% を加えた 257 秒が、コマンドの待ちの上限 300 秒に収まる
ATTEMPTS = 3
BACKOFF_BASE_SEC = 1
# 成功の状態コード・古い version を送信したときの状態コード・失敗（4xx）と一時的なエラー（5xx）の状態コードの下限
HTTP_OK = 200
HTTP_CONFLICT = 409
HTTP_CLIENT_ERROR = 400
HTTP_SERVER_ERROR = 500


class TransientError(Exception):
    """一時的な通信エラー（接続の失敗・タイムアウト・5xx）。"""


def is_object(value: object) -> TypeGuard[dict[str, object]]:
    """JSON・YAML のオブジェクトか。"""
    return isinstance(value, dict)


def is_array(value: object) -> TypeGuard[list[object]]:
    """JSON・YAML の配列か。"""
    return isinstance(value, list)


def _send(method: str, path: str, timeout: float, body: object | None = None) -> tuple[int, object]:
    """端末の設定の API を 1 回呼び、状態コードと本文（成功は JSON、失敗は文字列）を返却する。"""
    data = None if body is None else json.dumps(body).encode()
    connection = http.client.HTTPConnection(API_HOST, API_PORT, timeout=timeout)
    try:
        connection.request(method, path, body=data, headers={"Content-Type": "application/json"})
        response = connection.getresponse()
        status = response.status
        text = response.read().decode(errors="replace")
        if status >= HTTP_SERVER_ERROR:
            message = f"{method} {path}: {status} {text}"
            raise TransientError(message)
        if status >= HTTP_CLIENT_ERROR:
            return status, text
        result = cast("object", json.loads(text or "null"))
    except (OSError, http.client.HTTPException, json.JSONDecodeError) as error:
        message = f"{method} {path}: {error!r}"
        raise TransientError(message) from error
    finally:
        connection.close()
    return status, result


def _wait(attempt: int) -> None:
    """次の試行の前に、指数バックオフ + ジッターで待つ（最後の試行の後は待たない）。"""
    if attempt < ATTEMPTS - 1:
        # ジッターは暗号の用途ではない
        time.sleep(random.uniform(0, BACKOFF_BASE_SEC * (1 << attempt)))  # noqa: S311


def fetch() -> tuple[str, dict[str, object]]:
    """端末の設定の `version` と対象の配信元の行を返却する。取得できなければ `RuntimeError`。"""
    last = ""
    for attempt in range(ATTEMPTS):
        try:
            status, body = _send("GET", "/settings/sources", GET_TIMEOUT_SEC)
        except TransientError as error:
            last = str(error)
            _wait(attempt)
            continue
        if status != HTTP_OK:
            message = f"GET /settings/sources: {status} {body}"
            raise RuntimeError(message)
        if not is_object(body) or not is_array(rows := body.get("sources")):
            message = f"GET /settings/sources: 応答に sources がありません: {body}"
            raise RuntimeError(message)
        row = next((row for row in rows if is_object(row) and row.get("id") == TARGET), None)
        if row is None:
            message = f"GET /settings/sources: 端末の設定に {TARGET} の行がありません"
            raise RuntimeError(message)
        return str(body["version"]), row
    raise RuntimeError(last)


def apply_kinds(
    version: str, row: dict[str, object], plan: Callable[[list[str]], list[str]]
) -> None:
    """`write_api_kinds` を `plan` の並びへ書き換える。適用できなければ `RuntimeError`。

    失敗したら行を取り直し、適用済み（`plan` で変わらない）なら終える。
    未適用なら、取り直した `version` と並びから送信内容を組み立て直して再送信する。
    """
    path = f"/settings/sources/{TARGET}"
    last = ""
    for attempt in range(ATTEMPTS):
        kinds = plan(write_api_kinds(row))
        body = {
            "expectedVersion": version,
            "source": {"direct_commit": {"write_api_kinds": kinds}},
        }
        try:
            status, result = _send("PATCH", path, PATCH_TIMEOUT_SEC, body)
        except TransientError as error:
            last = str(error)
        else:
            if status == HTTP_OK:
                return
            last = f"PATCH {path}: {status} {result}"
            # 409 は端末の設定が先に変わったとき。取り直した version で再送信する
            if status != HTTP_CONFLICT:
                raise RuntimeError(last)
        _wait(attempt)
        version, row = fetch()
        current = write_api_kinds(row)
        if plan(current) == current:
            return
    raise RuntimeError(last)


def allowed_kinds() -> list[str] | None:
    """配信元の設定の `direct_commit.kinds` の種類の ID を返却する。`direct_commit` が無ければ `None`。"""
    import yaml

    config = cast("object", yaml.safe_load(CONFIG.read_text(encoding="utf-8")))
    direct = config.get("direct_commit") if is_object(config) else None
    if not is_object(direct):
        return None
    kinds = direct.get("kinds")
    return [_kind_id(kind) for kind in kinds] if is_array(kinds) else []


def _kind_id(item: object) -> str:
    """種類の要素（文字列か `{id, body}` のオブジェクト）から種類の ID を返却する。"""
    return str(item["id"]) if is_object(item) else str(item)


def write_api_kinds(row: dict[str, object]) -> list[str]:
    """端末の設定の API の行の `directCommit.writeApiKinds` を返却する。"""
    direct = row.get("directCommit")
    kinds = direct.get("writeApiKinds") if is_object(direct) else None
    return [str(kind) for kind in kinds] if is_array(kinds) else []


def with_kind(kinds: list[str]) -> list[str]:
    """`KIND` を加えた並びを返却する（既にあれば変えない）。"""
    return kinds if KIND in kinds else [*kinds, KIND]


def without_kind(kinds: list[str]) -> list[str]:
    """`KIND` を除いた並びを返却する。"""
    return [kind for kind in kinds if kind != KIND]


def fail(step: str, detail: str) -> int:
    """失敗の行と詳細を出して 1 を返却する。"""
    print(f"{step}: failed")
    print(detail, file=sys.stderr)
    return 1
