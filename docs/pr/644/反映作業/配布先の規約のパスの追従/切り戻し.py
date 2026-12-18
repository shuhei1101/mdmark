"""実行で退避した rules.yaml・agent_context.yaml を書き戻す。"""

import os
import shutil
import sys

from common import TARGETS, repo_root

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

root, _ = repo_root([sys.argv[0], *sys.argv[1:2]])
for name in TARGETS:
    backup = root / (name + ".bak")
    if not backup.is_file():
        print(f"{name}: skipped")
        continue
    shutil.copy2(backup, root / name)
    print(f"{name}: changed")
