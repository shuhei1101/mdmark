"""第 1 引数の配布先のリポジトリと、その docs/rules.yaml を読めるかを確かめる。"""

import os
import subprocess
import sys
from pathlib import Path

from command import command_path

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())


def main() -> int:
    """リポジトリであることと、索引の有無を読むだけで確かめる。"""
    if not sys.argv[1:] or not (Path(sys.argv[1]) / ".git").exists():
        print("配布先のリポジトリ: failed")
        return 1
    repo = Path(sys.argv[1])
    result = subprocess.run(
        [command_path("git"), "-C", str(repo), "status", "--porcelain"],
        capture_output=True,
        text=True,
    )
    print(f"配布先のリポジトリ: {'ok' if result.returncode == 0 else 'failed'}")
    old, new = repo / "docs" / "rules.yaml", repo / "rules.yaml"
    print(f"索引（docs/rules.yaml={old.is_file()} / rules.yaml={new.is_file()}）: ok")
    return 0 if result.returncode == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
