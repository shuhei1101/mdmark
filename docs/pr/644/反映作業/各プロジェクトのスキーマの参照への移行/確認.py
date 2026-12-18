"""配布先の dev-docs.yaml がコピーを指さず、コピーが無いことを読むだけで確かめる。"""

import os
import sys

from common import COPIES, SCHEMA_LINE, config_path, copies, fail, parse_args

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

args = parse_args(sys.argv[1:])
if args is None:
    fail("前提確認", "第 1 引数に配布先のリポジトリの直下を渡してください")
root, _ = args
remaining = [
    line.strip()
    for line in config_path(root).read_text(encoding="utf-8").splitlines()
    if (m := SCHEMA_LINE.match(line)) and COPIES.get(m.group("name"))
]
if remaining:
    fail("dev-docs.yaml の参照", "\n".join(remaining))
print("dev-docs.yaml の参照: ok")
left = copies(root)
if left:
    fail("コピー", "\n".join(str(p) for p in left))
print("コピー: ok")
