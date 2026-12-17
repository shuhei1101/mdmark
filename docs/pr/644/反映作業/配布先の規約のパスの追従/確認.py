"""配布先の rules.yaml・agent_context.yaml に変換前の規約などの .md のパスが残っていないかを確かめる。"""

import os
import sys

from common import MAPPING, TARGETS, repo_root

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

root, _ = repo_root([sys.argv[0], *sys.argv[1:2]])
failed = False
for name in TARGETS:
    path = root / name
    if not path.is_file():
        print(f"{name}: skipped")
        continue
    left = [old for old in MAPPING if old in path.read_text(encoding="utf-8")]
    print(f"{name}: {'failed' if left else 'ok'}")
    if left:
        print(f"残っているパス: {left}")
        failed = True
sys.exit(1 if failed else 0)
