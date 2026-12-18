"""Pages の最新のビルドが読み込み先の commit で、サイトが npm の完全なバージョンの配布物を読み込むかを確認する。"""

import sys

sys.dont_write_bytecode = True
sys.path.insert(0, __file__.rsplit("/", 1)[0])

from common import (  # noqa: E402
    COMMIT_MESSAGE,
    DIST_PREFIX,
    HTTP_OK,
    REPO,
    SITE_URL,
    field,
    gh_api,
    http_get,
)


def main() -> int:
    """確認方法の値を観測し、満たせば 0 を返却する。"""
    build = gh_api(f"repos/{REPO}/pages/builds/latest")
    sha = field(build, "commit")
    status = field(build, "status")
    commit = gh_api(f"repos/{REPO}/commits/{sha}")
    message = field(commit, "commit", "message").split("\n", 1)[0]
    match = COMMIT_MESSAGE.match(message)
    print(f"Pages の最新のビルドの commit: {sha}（{message}・状態 {status}）")
    if match is None or status != "built":
        print("Pages のビルドの commit: failed")
        return 1
    print("Pages のビルドの commit: ok")
    base = f"{DIST_PREFIX}{match.group(1)}/dist/"
    _, html = http_get(SITE_URL)
    has_css = f'href="{base}index.css"' in html
    has_url = f'data-mdmark-url="{base}"' in html
    print(f"サイトの配布物の CSS（{base}index.css）: {'ok' if has_css else 'failed'}")
    print(f"サイトの data-mdmark-url（{base}）: {'ok' if has_url else 'failed'}")
    ok = has_css and has_url
    for name in ("index.js", "index.css"):
        code, _ = http_get(f"{base}{name}", method="HEAD")
        print(f"{base}{name}: {code} {'ok' if code == HTTP_OK else 'failed'}")
        ok = ok and code == HTTP_OK
    return 0 if ok else 1


sys.exit(main())
