"""タグの push で公開したバージョンを npm から取得し、CLI の全てのコマンドを確認する。"""

import sys
import time

sys.dont_write_bytecode = True

from common import PACKAGE, check_package, contains_commit, dist_tag, merge_commit  # noqa: E402

# タグの公開（実測の最大 42 秒）と registry への反映を待つ上限と確認の間隔。公開の実測の約 4 倍
PUBLISH_TIMEOUT_SECONDS = 180
PUBLISH_INTERVAL_SECONDS = 30


def wait_version(merged: str) -> str | None:
    """マージの commit を含むバージョンが dist-tag latest になるまで待って返却する。"""
    deadline = time.monotonic() + PUBLISH_TIMEOUT_SECONDS
    while True:
        version = dist_tag("latest")
        if contains_commit(base=merged, target=f"v{version}"):
            return version
        if time.monotonic() >= deadline:
            print("バージョンの公開: failed")
            print(f"dist-tag latest が {version} のままで、{merged} を含みません")
            return None
        time.sleep(PUBLISH_INTERVAL_SECONDS)


def main() -> int:
    """結果の行を出し、全て成功なら 0 を返却する。"""
    merged = merge_commit()
    if merged == "":
        # まだマージされていない: 確認の時期の前
        print("マージの commit: failed")
        return 1
    print(f"マージの commit: ok（{merged}）")
    version = wait_version(merged)
    if version is None:
        return 1
    print(f"バージョンの公開: ok（{version}）")
    return 0 if check_package(spec=f"{PACKAGE}@{version}", css_version=f"v{version}") else 1


if __name__ == "__main__":
    sys.exit(main())
