"""GitHub の Pages の API と公開ドキュメントのサイトへ読み取りだけでつながるかを確認する。"""

import sys
import urllib.error

sys.dont_write_bytecode = True
sys.path.insert(0, __file__.rsplit("/", 1)[0])

from common import HTTP_OK, REPO, SITE_URL, gh_api, http_get  # noqa: E402

failed = False
try:
    _ = gh_api(f"repos/{REPO}/pages/builds/latest")
    print("Pages のビルドの API: ok")
except (RuntimeError, TypeError) as error:
    print("Pages のビルドの API: failed")
    print(f"gh api repos/{REPO}/pages/builds/latest: {error}")
    failed = True
try:
    status, _ = http_get(SITE_URL)
    print(f"公開ドキュメントのサイト: {'ok' if status == HTTP_OK else 'failed'}")
    failed = failed or status != HTTP_OK
except (urllib.error.URLError, TimeoutError) as error:
    print("公開ドキュメントのサイト: failed")
    print(f"GET {SITE_URL}: {error}")
    failed = True
sys.exit(1 if failed else 0)
