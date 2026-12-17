"""配布先の dev-docs.yaml の schema を knowledge の参照に書き換え、AI Monitor から配ったスキーマのコピーを削除する。"""

import difflib
import os
import shutil
import sys
import tempfile
from pathlib import Path
from typing import cast

import yaml
from common import config_path, copies, fail, parse_args, rewrite

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

args = parse_args(sys.argv[1:])
if args is None:
    fail("前提確認", "引数は {配布先のリポジトリの直下} [--dry-run] だけを受け付けます")
root, dry_run = args
config = config_path(root)
if not config.is_file():
    fail("前提確認", f"{config} がありません")
print("前提確認: ok")

# 計画
text = config.read_text(encoding="utf-8")
new_text = rewrite(text)
targets = copies(root)
if new_text != text:
    sys.stdout.writelines(
        difflib.unified_diff(
            text.splitlines(keepends=True),
            new_text.splitlines(keepends=True),
            str(config),
            str(config),
        )
    )
for path in targets:
    print(f"削除: {path.relative_to(root)}")
if new_text == text and not targets:
    print("dev-docs.yaml の書き換え: skipped")
    print("コピーの削除: skipped")
    sys.exit(0)
if dry_run:
    print(f"dev-docs.yaml の書き換え: {'changed' if new_text != text else 'skipped'}")
    print(f"コピーの削除: {'changed' if targets else 'skipped'}")
    sys.exit(0)


def document_count(text: str) -> int:
    """配信元の定義の documents[] の行の数。"""
    data = cast("object", yaml.safe_load(text))
    rows = cast("dict[str, object]", data).get("documents") if isinstance(data, dict) else None
    return len(cast("list[object]", rows)) if isinstance(rows, list) else 0


# 適用（一時ファイル → 検証 → 退避 → 置き換え）
work = Path(tempfile.mkdtemp(prefix="schema-migration-"))
staged = work / config.name
staged.write_text(new_text, encoding="utf-8")
try:
    before = document_count(text)
    after = document_count(staged.read_text(encoding="utf-8"))
except yaml.YAMLError as e:
    fail("検証", f"書き換えた dev-docs.yaml を YAML として読めません: {e}")
if before != after:
    fail("検証", "書き換えの前後で documents[] の行の数が違います")
print("検証: ok")
backup = work / "backup"
backup.mkdir()
shutil.copy2(config, backup / config.name)
for path in targets:
    shutil.copy2(path, backup / path.name)
print(f"退避: ok（{backup}）")
if new_text != text:
    shutil.move(str(staged), str(config))
    print("dev-docs.yaml の書き換え: changed")
else:
    print("dev-docs.yaml の書き換え: skipped")
for path in targets:
    path.unlink()
print(f"コピーの削除: {'changed' if targets else 'skipped'}")
