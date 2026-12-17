"""配布先のリポジトリの ER 図・dev-docs.yaml・依存のライブラリへ読み取りだけでつながるかを確かめる。"""

import importlib.util
import os
import sys

from common import DEV_DOCS, er_files, fail, parse_args

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

args = parse_args(sys.argv[1:])
if args is None:
    fail("前提確認", "第 1 引数に配布先のリポジトリの直下を渡してください")
root, _ = args
missing = [name for name in ("yaml", "ruamel.yaml") if importlib.util.find_spec(name) is None]
if missing:
    fail("ライブラリ", f"PyYAML と ruamel.yaml が要ります: {', '.join(missing)}")
print("ライブラリ: ok")
if not (root / DEV_DOCS).is_file():
    fail("dev-docs.yaml", str(root / DEV_DOCS))
print("dev-docs.yaml: ok")
print(f"ER 図: ok（{len(er_files(root))} 件）")
