"""配布先の rules.yaml・agent_context.yaml の規約などの .md のパスを、変換後の YAML のパスへ書き換える。"""

import difflib
import os
import shutil
import sys
from typing import TYPE_CHECKING

from common import TARGETS, repo_root, rewrite

if TYPE_CHECKING:
    from pathlib import Path

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

# 前提確認
root, dry_run = repo_root(sys.argv)
print("前提確認: ok")

# 計画（--dry-run もここを通る）
plans: list[tuple[Path, str]] = []
for name in TARGETS:
    path = root / name
    if not path.is_file():
        print(f"{name}: skipped")
        continue
    old = path.read_text(encoding="utf-8")
    new = rewrite(old)
    if new == old:
        print(f"{name}: skipped")
        continue
    sys.stdout.writelines(
        difflib.unified_diff(
            old.splitlines(keepends=True), new.splitlines(keepends=True), str(path), str(path)
        )
    )
    plans.append((path, new))
    if dry_run:
        print(f"{name}: changed")
if dry_run:
    sys.exit(0)

# 適用（退避 → 置き換え）
for path, new in plans:
    shutil.copy2(path, path.with_name(path.name + ".bak"))
    path.write_text(new, encoding="utf-8")
    print(f"{path.name}: changed")
