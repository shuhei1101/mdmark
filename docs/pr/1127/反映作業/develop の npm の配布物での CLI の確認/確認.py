"""マージの後の develop のプレリリースを npm から取得し、CLI の全てのコマンドを確認する。"""

import re
import sys
import time

sys.dont_write_bytecode = True

from common import PACKAGE, check_package, contains_commit, dist_tag, merge_commit  # noqa: E402

# develop の配布物の再作成（実測の最大 393 秒）に安全率 20% を加えて切り上げた、公開を待つ上限と確認の間隔
PUBLISH_TIMEOUT_SECONDS = 480
PUBLISH_INTERVAL_SECONDS = 30
DEVELOP_VERSION = re.compile(r"^(\d+\.\d+\.\d+)-develop\.g([0-9a-f]+)$")


def wait_version(merged: str) -> tuple[str, str] | None:
    """マージの commit を含む develop のプレリリースを待ち、npm と配布物のバージョンを返却する。"""
    deadline = time.monotonic() + PUBLISH_TIMEOUT_SECONDS
    while True:
        version = dist_tag("develop")
        matched = DEVELOP_VERSION.match(version)
        if matched is not None and contains_commit(base=merged, target=matched[2]):
            return version, f"v{matched[1]}+develop.{matched[2]}"
        if time.monotonic() >= deadline:
            print("develop の公開: failed")
            print(f"dist-tag develop が {version} のままで、{merged} を含みません")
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
    found = wait_version(merged)
    if found is None:
        return 1
    version, css_version = found
    print(f"develop の公開: ok（{version}）")
    return 0 if check_package(spec=f"{PACKAGE}@{version}", css_version=css_version) else 1


if __name__ == "__main__":
    sys.exit(main())
