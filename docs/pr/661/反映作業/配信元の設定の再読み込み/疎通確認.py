"""project-index・dev-docs・develop の worktree に読み取りだけでつながるかを確かめる。"""

import sys

from common import (
    CONFIG_FILE,
    CONFIG_TIMEOUT_SEC,
    DEV_DOCS_URL,
    SOURCE_CONFIG_URL,
    http_request,
)

failed = False
for name, url in [
    ("project-index の配信元 mdmark", SOURCE_CONFIG_URL),
    ("dev-docs の画面", DEV_DOCS_URL),
]:
    try:
        http_request(url, timeout=CONFIG_TIMEOUT_SEC)
        print(f"{name}: ok")
    except (OSError, ValueError) as error:
        print(f"{name}: failed")
        print(f"GET {url}: {error}", file=sys.stderr)
        failed = True
if CONFIG_FILE.is_file():
    print("develop の worktree の project-index.yaml: ok")
else:
    print("develop の worktree の project-index.yaml: failed")
    print(f"ファイルが無い: {CONFIG_FILE}", file=sys.stderr)
    failed = True
sys.exit(1 if failed else 0)
