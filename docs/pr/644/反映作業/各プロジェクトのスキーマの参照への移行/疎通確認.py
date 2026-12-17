"""配布先の dev-docs.yaml と knowledge のクローンのタグを読めるかを確かめる。"""

import os
import subprocess
import sys

from common import REF, command_path, config_path, fail, knowledge_clone, parse_args

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

args = parse_args(sys.argv[1:])
if args is None:
    fail("前提確認", "第 1 引数に配布先のリポジトリの直下を渡してください")
root, _ = args
if not config_path(root).is_file():
    fail("dev-docs.yaml", f"{config_path(root)} がありません")
print("dev-docs.yaml: ok")
# knowledge のクローンは、AI Monitor と同じく端末の project-index の設定から引く
knowledge = knowledge_clone()
if knowledge is None:
    fail("knowledge のクローン", "端末の project-index の設定に knowledge の配信元がありません")
print("knowledge のクローン: ok")
result = subprocess.run(
    [command_path("git"), "-C", str(knowledge), "rev-parse", "--verify", f"{REF}^{{commit}}"],
    capture_output=True,
    text=True,
    check=False,
)
if result.returncode != 0:
    fail("knowledge のタグ", result.stderr)
print("knowledge のタグ: ok")
