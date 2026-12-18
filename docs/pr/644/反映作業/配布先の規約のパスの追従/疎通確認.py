"""配布先のリポジトリと書き換える対象のファイルを読めるかを確かめる。"""

import os
import sys

from common import TARGETS, repo_root

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

root, _ = repo_root([sys.argv[0], *sys.argv[1:2]])
print("配布先のリポジトリ: ok")
for name in TARGETS:
    path = root / name
    print(f"{name}: {'ok' if path.is_file() else 'skipped'}")
