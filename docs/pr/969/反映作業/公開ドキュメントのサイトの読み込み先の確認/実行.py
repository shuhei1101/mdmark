"""確認のみの作業。対象を変えず、確認する値（Pages の最新のビルドの commit）を計画として出す。"""

import sys

sys.dont_write_bytecode = True
sys.path.insert(0, __file__.rsplit("/", 1)[0])

from common import REPO, field, gh_api  # noqa: E402

args = sys.argv[1:]
if args not in ([], ["--dry-run"]):
    print("前提確認: failed")
    print(f"受け付けない引数: {args}")
    sys.exit(1)
print("前提確認: ok")
try:
    build = gh_api(f"repos/{REPO}/pages/builds/latest")
except (RuntimeError, TypeError) as error:
    print("Pages の最新のビルド: failed")
    print(f"gh api repos/{REPO}/pages/builds/latest: {error}")
    sys.exit(1)
print(f"Pages の最新のビルドの commit: {field(build, 'commit')}（状態 {field(build, 'status')}）")
# 書き換える対象を持たない（読み込み先の commit は develop の配布物の再作成が push する）
print("サイトの読み込み先: skipped")
