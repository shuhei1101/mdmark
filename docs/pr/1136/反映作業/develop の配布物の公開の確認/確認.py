"""マージの後の develop のプレリリースを CDN から取得し、`boardColumns` を含むことを確認する。"""

import json
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from typing import TYPE_CHECKING, cast

if TYPE_CHECKING:
    import http.client

sys.dont_write_bytecode = True

REPO = "shuhei1101/mdmark"
PR_NUMBER = "1136"
PACKAGE = "@shuhei_nishikawa/mdmark"
REGISTRY_URL = f"https://registry.npmjs.org/{PACKAGE}"
CDN_URL = f"https://cdn.jsdelivr.net/npm/{PACKAGE}"
DEVELOP_VERSION = re.compile(r"^\d+\.\d+\.\d+-develop\.g([0-9a-f]+)$")
# 利用側が読み込むファイルと、追加した機能を含む場合のみ持つ文字
EXPECTED = {
    "dist/index.js": "boardColumns",
    "dist/view.js": "mdmark-view-column-footer",
    "dist/index.css": "mdmark-view-column-footer",
    "dist/views/spec.d.ts": "MdmarkViewBoardColumn",
}
# 1 回の読み取りの打ち切り（GitHub・npm・CDN の応答が数秒で返るのに対し余裕を持たせる）
READ_TIMEOUT_SECONDS = 30
# develop の配布物の再作成（PR #1127 の反映作業が記録した実測の最大 393 秒）に安全率 20% を加えて切り上げた、公開を待つ上限と確認の間隔
PUBLISH_TIMEOUT_SECONDS = 480
PUBLISH_INTERVAL_SECONDS = 30


def gh_text(*args: str) -> str:
    """gh を実行して出力を返却する（失敗したら stderr を含む RuntimeError）。"""
    path = shutil.which("gh")
    if path is None:
        msg = "gh が PATH にありません"
        raise RuntimeError(msg)
    result = subprocess.run(
        [path, *args], capture_output=True, text=True, timeout=READ_TIMEOUT_SECONDS, check=False
    )
    if result.returncode != 0:
        msg = f"gh {' '.join(args)}: {result.stderr.strip()}"
        raise RuntimeError(msg)
    return result.stdout.strip()


def fetch(url: str) -> str:
    """URL の本文を取得する。"""
    with cast(
        "http.client.HTTPResponse",
        urllib.request.urlopen(url, timeout=READ_TIMEOUT_SECONDS),  # noqa: S310 固定の https の URL
    ) as response:
        return response.read().decode()


def published_version(merged: str) -> str | None:
    """dist-tag develop が、マージの commit を含むプレリリースを指せば、そのバージョンを返却する。"""
    body = cast("dict[str, dict[str, str]]", json.loads(fetch(REGISTRY_URL)))
    version = body.get("dist-tags", {}).get("develop", "")
    matched = DEVELOP_VERSION.match(version)
    if matched is None:
        return None
    status = gh_text("api", f"repos/{REPO}/compare/{merged}...{matched[1]}", "--jq", ".status")
    return version if status in {"ahead", "identical"} else None


def missing_files(version: str) -> list[str]:
    """CDN のファイルのうち、取得できないか、追加した機能の文字を持たないものを返却する。"""
    missing: list[str] = []
    for path, mark in EXPECTED.items():
        try:
            text = fetch(f"{CDN_URL}@{version}/{path}")
        except urllib.error.HTTPError as error:
            missing.append(f"{path}（HTTP {error.code}）")
            continue
        if mark not in text:
            missing.append(f"{path}（{mark} が無い）")
    return missing


def main() -> int:
    """結果の行を出し、全て成功なら 0 を返却する。"""
    merged = gh_text(
        "pr",
        "view",
        PR_NUMBER,
        "--repo",
        REPO,
        "--json",
        "mergeCommit",
        "--jq",
        ".mergeCommit.oid // empty",
    )
    if merged == "":
        # まだマージされていない: 確認の時期の前
        print("マージの commit: failed")
        return 1
    print(f"マージの commit: ok（{merged}）")
    deadline = time.monotonic() + PUBLISH_TIMEOUT_SECONDS
    state = ""
    while True:
        version = published_version(merged)
        missing = missing_files(version) if version else []
        if version and not missing:
            print(f"develop の公開: ok（{version}）")
            print(f"CDN の配布物: ok（{'・'.join(EXPECTED)}）")
            return 0
        state = f"{version}: {'・'.join(missing)}" if version else f"{merged} を含みません"
        if time.monotonic() >= deadline:
            break
        # 公開と CDN への反映を待つ
        time.sleep(PUBLISH_INTERVAL_SECONDS)
    print("develop の公開: failed")
    print(f"{PUBLISH_TIMEOUT_SECONDS} 秒以内に確認できません。dist-tag develop は {state}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
