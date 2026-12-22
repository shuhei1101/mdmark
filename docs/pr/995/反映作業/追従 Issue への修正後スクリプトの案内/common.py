"""追従 Issue への修正後スクリプトの案内で、各スクリプトが共有する値と処理。"""

from __future__ import annotations

import json
import random
import re
import subprocess
import sys
import time
import urllib.parse
from dataclasses import dataclass
from typing import TYPE_CHECKING, TypeGuard, cast

if TYPE_CHECKING:
    from collections.abc import Callable

sys.dont_write_bytecode = True

REPO = "shuhei1101/mdmark"
# 修正を入れた作業 PR。マージの commit に固定した URL を案内する
PR = 995
# 案内する追従 Issue
TARGETS = (
    ("shuhei1101/ai-monitor", 4047),
    ("shuhei1101/aituber", 681),
    ("shuhei1101/dev-docs", 476),
    ("shuhei1101/gui-support", 292),
    ("shuhei1101/knowledge", 736),
    ("shuhei1101/mindstella", 950),
    ("shuhei1101/project-index", 420),
)
# 案内するスクリプトの場所
WORK_NAMES = ("mdmark の読み込み先の固定", "公開関数の呼び出しの書き換え")
WORK_ROOT = "docs/pr/959/反映作業"
# 追記するセクションの見出し
SECTION_TITLE = "配布先の反映作業スクリプトの訂正（git の失敗の検出）"
SCRIPTS = ("common.py", "疎通確認.py", "実行.py", "確認.py")
# 本文へ追記するセクションの前後と、コメントの末尾に配置する目印
START_MARK = f"<!-- mdmark-pr-{PR}:start -->"
END_MARK = f"<!-- mdmark-pr-{PR}:end -->"
COMMENT_MARK = f"<!-- mdmark-pr-{PR}:notice -->"
# 着手済みの Issue の作業 PR で、連絡を届ける担当の確認ラベル
PLANNER_LABEL = "確認:planner"
# エージェントが担当か作業中であることを表すラベルの先頭。付いていれば、担当が次のターンでコメントを参照する
ACTIVE_LABEL_PREFIXES = ("確認:", "処理中:")
# 着手済みの Issue の本文にある、作業 PR の行
WORK_PR_LINE = re.compile(r"^作業 PR: #(\d+)\s*$", re.M)
# 実行の全体の期限。1 回の呼び出しの上限は、この期限までの残り時間にする
# 外側のコマンドの待ちの上限 300 秒から余裕 50% を除いた 300 ÷ 1.5 = 200 秒
DEADLINE_SEC = 200
STARTED = time.monotonic()
# 一時的なエラーの試行の回数と、指数バックオフの 1 回目の間隔の上限（1 秒・2 秒。0 からのジッター）
ATTEMPTS = 3
BACKOFF_BASE_SEC = 1
# gh の stderr のうち、一時的なエラーを表す文字列
TRANSIENT_MARKS = ("HTTP 5", "timeout", "connection", "EOF", "dial tcp", "TLS")


class TransientError(Exception):
    """一時的な通信エラー（接続の失敗・タイムアウト・5xx）。"""


@dataclass(frozen=True)
class WorkPull:
    """着手済みの追従 Issue の、open の作業 PR の今の状態。"""

    number: int
    # 連絡のコメントの ID。投稿していなければ None
    notice_id: int | None
    # 担当のエージェントが、連絡のコメントを参照する状態か（確認ラベルを付ける必要が無いか）
    is_assigned: bool


@dataclass(frozen=True)
class Issue:
    """追従 Issue の今の状態。"""

    repo: str
    number: int
    is_open: bool
    body: str
    # open の作業 PR。着手前か、作業 PR が閉じていれば None
    work_pull: WorkPull | None

    @property
    def name(self) -> str:
        """`{owner}/{repo}#{番号}` を返却する。"""
        return f"{self.repo}#{self.number}"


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


def write(
    method: str, path: str, payload: dict[str, object] | None, is_applied: Callable[[], bool]
) -> None:
    """GitHub の REST で書き込む。一時的なエラーの後は、適用済みかを判定してから再試行する。"""
    args = ["api", "--method", method, path, "--silent"]
    if payload is not None:
        args += ["--input", "-"]
    stdin = None if payload is None else json.dumps(payload)
    tried = False

    def attempt() -> None:
        nonlocal tried
        if tried and is_applied():
            return
        tried = True
        _ = _gh_once(args, stdin)

    _retry(attempt)


def merge_commit() -> str:
    """作業 PR のマージの commit を返却する。マージされていなければ `RuntimeError`。"""
    pull = gh_json(["api", f"repos/{REPO}/pulls/{PR}"])
    if not is_object(pull) or pull.get("merged") is not True:
        message = f"{REPO}#{PR} がマージされていません"
        raise RuntimeError(message)
    return str(pull["merge_commit_sha"])


def _pages(path: str) -> list[dict[str, object]]:
    """一覧の API の全てのページの項目を返却する。"""
    pages = gh_json(["api", "--paginate", "--slurp", f"{path}?per_page=100"])
    # --slurp はページごとの配列を 1 つの配列に入れて返却する
    if not is_array(pages):
        message = f"{path} を参照できません"
        raise RuntimeError(message)
    return [item for page in pages if is_array(page) for item in page if is_object(item)]


def _is_active_label(label: object) -> bool:
    """エージェントが担当か作業中であることを表すラベルか。"""
    return is_object(label) and str(label["name"]).startswith(ACTIVE_LABEL_PREFIXES)


def _read_work_pull(repo: str, number: int) -> WorkPull | None:
    """作業 PR の状態を返却する。閉じていれば None。"""
    path = f"repos/{repo}/issues/{number}"
    pull = gh_json(["api", path])
    if not is_object(pull):
        message = f"{repo}#{number} を参照できません"
        raise RuntimeError(message)
    if pull["state"] != "open":
        return None
    notice = next((c for c in _pages(f"{path}/comments") if COMMENT_MARK in str(c["body"])), None)
    labels = pull["labels"]
    is_assigned = is_array(labels) and any(_is_active_label(label) for label in labels)
    # 今は付いていなくても、連絡の後に付いていれば、担当が参照を終えている
    if notice is not None and not is_assigned:
        is_assigned = any(
            event["event"] == "labeled"
            and _is_active_label(event["label"])
            and str(event["created_at"]) >= str(notice["created_at"])
            for event in _pages(f"{path}/events")
        )
    return WorkPull(
        number=number,
        notice_id=int(str(notice["id"])) if notice else None,
        is_assigned=is_assigned,
    )


def read_issue(repo: str, number: int) -> Issue:
    """追従 Issue の状態・本文と、open の作業 PR の状態を返却する。"""
    issue = gh_json(["api", f"repos/{repo}/issues/{number}"])
    if not is_object(issue):
        message = f"{repo}#{number} を参照できません"
        raise RuntimeError(message)
    body = str(issue["body"] or "").replace("\r\n", "\n")
    work_pr = WORK_PR_LINE.search(body)
    return Issue(
        repo=repo,
        number=number,
        is_open=issue["state"] == "open",
        body=body,
        work_pull=_read_work_pull(repo, int(work_pr.group(1))) if work_pr else None,
    )


def _work_guide(commit: str, work_name: str) -> str:
    """作業 1 つの、修正後スクリプトの URL と差し替えのコマンドを返却する。"""
    path = f"{commit}/{urllib.parse.quote(f'{WORK_ROOT}/{work_name}')}"
    raw = f"https://raw.githubusercontent.com/{REPO}/{path}"
    downloads = "\n".join(
        f'curl -fsSL -o "{name}" "{raw}/{urllib.parse.quote(name)}"' for name in SCRIPTS
    )
    return f"""### {work_name}

[修正後のスクリプト](https://github.com/{REPO}/tree/{path})を `反映作業/{work_name}/` へ配置する。そのフォルダで次を実行する。

```bash
{downloads}
```"""


def section(commit: str) -> str:
    """追従 Issue の本文へ追記する案内のセクションを返却する。"""
    guides = "\n\n".join(_work_guide(commit, name) for name in WORK_NAMES)
    return f"""{START_MARK}
## {SECTION_TITLE}

これまでに案内したスクリプト（`v0.16.0` のタグと `ce1ffcf6`）は、`git ls-files` が失敗すると対象を 0 件として扱い、`確認.py` が残りの参照・呼び出しを検出せずに合格を出力する（[{REPO}#992](https://github.com/{REPO}/issues/992)）。
次の 2 つの作業では、このセクションのスクリプトを使用する。

- 作業が未実施の場合は、タグのスクリプトをコピーした後に差し替える
- 作業が実施済みの場合は、差し替えた `確認.py` のみを実行し、残りの参照・呼び出しを確認する
- `git ls-files` の失敗を検出する修正を適用済みの場合は、差し替えない

{guides}
{END_MARK}"""


def notice(issue: Issue) -> str:
    """作業 PR の planner へ、本文に追記した案内を伝えるコメントを返却する。"""
    # from が宛先と同じ名前だと、planner が自分の投稿とみなして対応しないため、mdmark の planner と分かる名前にする
    return f"""> from: mdmark-planner
> to: planner

## {SECTION_TITLE}の連絡

起点 Issue #{issue.number} の本文の末尾に、「{SECTION_TITLE}」のセクションを追記した。
対象は、反映作業「{WORK_NAMES[0]}」「{WORK_NAMES[1]}」のスクリプト。

- 作業が未実施の場合は、修正後のスクリプトを使用する
- 作業が実施済みの場合は、修正後の `確認.py` のみを実行し、残りの参照・呼び出しを確認する
- `git ls-files` の失敗を検出する修正を適用済みの場合は、対応は不要
- 連絡元: [{REPO}#{PR}](https://github.com/{REPO}/pull/{PR}) の反映作業

{COMMENT_MARK}"""


def without_section(body: str) -> str:
    """本文から案内のセクションを除いて返却する。前後の段落の間の空行は残す。"""
    pattern = rf"\n*{re.escape(START_MARK)}.*?{re.escape(END_MARK)}\n*"
    return re.sub(pattern, "\n\n", body, flags=re.S).rstrip() + "\n"


def with_section(body: str, commit: str) -> str:
    """本文の末尾に案内のセクションを 1 つ持つ本文を返却する。"""
    return f"{without_section(body)}\n{section(commit)}\n"


def fail(step: str, detail: str) -> int:
    """失敗の行と詳細を出して 1 を返却する。"""
    print(f"{step}: failed")
    print(detail, file=sys.stderr)
    return 1
