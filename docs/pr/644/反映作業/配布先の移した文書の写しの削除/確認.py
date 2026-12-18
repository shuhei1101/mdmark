"""配布先のリポジトリに、移した文書の写しと、無いファイルを指す索引のエントリが残っていないかを読むだけで確かめる。"""

import os
import sys
from pathlib import Path

import copies

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())


def main() -> int:
    """残った写しと、無いファイルを指すエントリを出す。"""
    if not sys.argv[1:]:
        print("配布先のリポジトリ: failed")
        return 1
    repo = Path(sys.argv[1])
    found, dangling = copies.find_copies(repo), copies.dangling_rules(repo)
    print(f"移した文書の写し（{found or 'なし'}）: {'failed' if found else 'ok'}")
    print(f"無いファイルを指すエントリ（{dangling or 'なし'}）: {'failed' if dangling else 'ok'}")
    return 1 if found or dangling else 0


if __name__ == "__main__":
    raise SystemExit(main())
