"""配布先の ER 図の全てのテーブルが `source` を持ち、テーブルとカラムの `source` が指すデータの設計書とキーがあることを読むだけで確かめる。"""

import os
import re
import sys
from typing import cast

import yaml
from common import DATA_DIR, as_dict, as_list, er_files, fail, parse_args

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

REF = re.compile(r"^(?P<id>[A-Z]+-\d+(?:-\d+)?)#(?:fields\[(?P<key>.+)\])?$")
args = parse_args(sys.argv[1:])
if args is None:
    fail("前提確認", "第 1 引数に配布先のリポジトリの直下を渡してください")
root, _ = args


def load(text: str) -> dict[str, object]:
    return as_dict(cast("object", yaml.safe_load(text)))


data: dict[str, set[str]] = {}
folder = root / DATA_DIR
if folder.is_dir():
    for p in folder.rglob("*.yaml"):
        if p.name != "index.yaml":
            d = load(p.read_text(encoding="utf-8"))
            data[str(d.get("id"))] = {str(as_dict(f).get("key")) for f in as_list(d.get("fields"))}


def broken_refs(t: dict[str, object], where: str) -> list[str]:
    """テーブル t とそのカラムの `source` のうち、指すデータの設計書かキーが無いもの。"""
    refs = [("tables", t.get("name"), t.get("source"))] + [
        ("columns", c.get("name"), c.get("source"))
        for c in (as_dict(x) for x in as_list(t.get("columns")))
    ]
    out: list[str] = []
    for kind, name, ref in refs:
        if not ref:
            continue
        m = REF.match(str(ref))
        if (
            not m
            or m.group("id") not in data
            or (m.group("key") and m.group("key") not in data[m.group("id")])
        ):
            out.append(f"{where}: {kind}[{name}].source = {ref}")
    return out


missing: list[str] = []
broken: list[str] = []
tables = 0
for path in er_files(root):
    doc = load(path.read_text(encoding="utf-8"))
    for t in (as_dict(x) for x in as_list(doc.get("tables"))):
        tables += 1
        if not t.get("source"):
            missing.append(f"{path.relative_to(root)}: tables[{t.get('name')}]")
        broken.extend(broken_refs(t, str(path.relative_to(root))))
print(f"ER 図のテーブル: {tables} 件")
if missing:
    fail("tables[].source の欠落", "\n".join(missing))
print("tables[].source の欠落: ok（0 件）")
if broken:
    fail("参照先の ID の設計書", "\n".join(broken))
print("参照先の ID の設計書: ok（0 件）")
