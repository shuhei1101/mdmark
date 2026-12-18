"""配布先の ER 図の `source` を持たないテーブルごとにデータの設計書を作成し、テーブルとカラムの `source` で指す。"""

import difflib
import io
import os
import sys
from typing import TYPE_CHECKING, Protocol, cast

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

from common import (
    DATA_DIR,
    DATA_ROW,
    DEV_DOCS,
    ID_RE,
    INDEX_SUMMARY,
    as_dict,
    as_list,
    build_data_doc,
    data_mid,
    dirty_paths,
    er_files,
    er_schema_ref,
    fail,
    field_key,
    ignored_rule,
    parse_args,
)

# 対象のリポジトリの場所が無ければ、作業ディレクトリ（叩いたブランチのリポジトリの直下）を対象にする
if not sys.argv[1:] or sys.argv[1].startswith("--"):
    sys.argv.insert(1, os.getcwd())

args = parse_args(sys.argv[1:])
if args is None:
    fail(
        "前提確認",
        "第 1 引数に配布先のリポジトリの直下を、第 2 引数に --dry-run だけを渡してください",
    )
root, dry_run = args
try:
    import yaml
    from ruamel.yaml import YAML
    from ruamel.yaml.comments import CommentedMap
except ImportError as e:
    fail("前提確認", f"PyYAML と ruamel.yaml が要ります: {e}")


class RoundTripMap(Protocol):
    """ruamel.yaml が読んだマッピング（CommentedMap）のうち、使用するメソッド。"""

    def __iter__(self) -> Iterator[object]: ...
    def get(self, key: str) -> object: ...
    def insert(self, pos: int, key: str, value: object) -> None: ...
    def __contains__(self, key: object) -> bool: ...


class RoundTripYaml(Protocol):
    """ruamel.yaml の YAML のうち、使用する属性とメソッド。"""

    preserve_quotes: bool
    width: int

    def indent(self, *, mapping: int, sequence: int, offset: int) -> None: ...
    def load(self, stream: str) -> object: ...
    def dump(self, data: object, stream: io.StringIO) -> None: ...


def load(text: str) -> object:
    return cast("object", yaml.safe_load(text))


files = er_files(root)
if not files:
    print("前提確認: ok")
    print("データの設計書の作成: skipped")
    sys.exit(0)
dirty = dirty_paths(root, [p.relative_to(root) for p in files] + [DEV_DOCS, DATA_DIR])
if dirty:
    fail("前提確認", "書き換える対象に未 commit の変更があります:\n" + "\n".join(dirty))
dev_docs_path = root / DEV_DOCS
dev_docs = dev_docs_path.read_text(encoding="utf-8")
schema_ref = er_schema_ref(load(dev_docs))
if not schema_ref:
    fail("前提確認", "dev-docs.yaml に schema.ref を持つ er の行がありません")
print("前提確認: ok")

rt = cast("RoundTripYaml", YAML())
rt.preserve_quotes = True
rt.width = 4096
rt.indent(mapping=2, sequence=4, offset=2)
data_folder = root / DATA_DIR
existing: list[object] = (
    [
        as_dict(load(p.read_text(encoding="utf-8")))
        for p in sorted(data_folder.glob("*.yaml"))
        if p.name != "index.yaml"
    ]
    if data_folder.is_dir()
    else []
)
er_docs = [(p, p.read_text(encoding="utf-8")) for p in files]
mid = data_mid(existing, [as_dict(load(t)) for _, t in er_docs])
if mid is None:
    fail(
        "前提確認",
        "ER 図の ID から番号を決められません（`{種類}-{番号}-{連番}` の形の ID がありません）",
    )
next_n = 1 + max(
    [int(m.group("n")) for d in existing if (m := ID_RE.match(str(as_dict(d).get("id", ""))))]
    or [0]
)


def insert_source(row: RoundTripMap, value: str) -> None:
    """ER 図の行の `title` の次（無ければ 2 番目）に `source` を入れる。"""
    keys = [str(k) for k in row]
    row.insert(keys.index("title") + 1 if "title" in keys else 1, "source", value)


def round_trip_map(value: object) -> RoundTripMap | None:
    return cast("RoundTripMap", value) if isinstance(value, CommentedMap) else None


def maps(value: object) -> list[RoundTripMap]:
    """ruamel.yaml で読んだ並びのうち、マッピングの要素。"""
    return [m for v in as_list(value) if (m := round_trip_map(v)) is not None]


writes: dict[Path, tuple[str, str]] = {}
new_docs: list[dict[str, object]] = []
for path, text in er_docs:
    doc = round_trip_map(rt.load(text))
    if doc is None:
        continue
    changed = False
    for table in maps(doc.get("tables")):
        if table.get("source"):
            continue
        doc_id = f"DATA-{mid}-{next_n}"
        next_n += 1
        insert_source(table, f"{doc_id}#")
        for c in maps(table.get("columns")):
            if "source" not in c:
                insert_source(c, f"{doc_id}#fields[{field_key(c.get('name'))}]")
        new_docs.append(build_data_doc(doc_id, doc.get("id"), as_dict(cast("object", table))))
        changed = True
    if changed:
        buf = io.StringIO()
        rt.dump(doc, buf)
        writes[path] = (text, buf.getvalue())

if not new_docs:
    print("データの設計書の作成: skipped")
    sys.exit(0)
rule = ignored_rule(root)
if rule:
    fail("docs/data/ の追跡", f"docs/data/ が .gitignore で除外されています: {rule}")
print("docs/data/ の追跡: ok")

index_path = data_folder / "index.yaml"
index: dict[str, object] = (
    as_dict(load(index_path.read_text(encoding="utf-8")))
    if index_path.is_file()
    else {"summary": INDEX_SUMMARY, "items": []}
)
items = as_list(index.setdefault("items", []))
for d in new_docs:
    body = yaml.safe_dump(d, allow_unicode=True, sort_keys=False, width=1000)
    writes[data_folder / f"{d['id']}.yaml"] = ("", body)
    items.append({"page": f"{d['id']}.yaml", "summary": str(d["title"]).split(": ", 1)[1]})
old_index = index_path.read_text(encoding="utf-8") if index_path.is_file() else ""
writes[index_path] = (
    old_index,
    yaml.safe_dump(index, allow_unicode=True, sort_keys=False, width=1000),
)
if not any(
    as_dict(d).get("id") == "data" for d in as_list(as_dict(load(dev_docs)).get("documents"))
):
    marker = "documents:\n"
    if marker not in dev_docs:
        fail("dev-docs.yaml の data の行", "documents: の行がありません")
    writes[dev_docs_path] = (
        dev_docs,
        dev_docs.replace(marker, marker + DATA_ROW.format(ref=schema_ref), 1),
    )
    print("dev-docs.yaml の data の行: changed")
else:
    print("dev-docs.yaml の data の行: skipped")

for path, (old, new) in writes.items():
    rel = path.relative_to(root)
    sys.stdout.writelines(
        difflib.unified_diff(
            old.splitlines(keepends=True),
            new.splitlines(keepends=True),
            fromfile="/dev/null" if not old else str(rel),
            tofile=str(rel),
        )
    )
for d in new_docs:
    print(f"{d['title']}（{d['id']}）: changed")
if dry_run:
    sys.exit(0)

# 適用（検証 → 書き込み）
for path, (_, new) in writes.items():
    try:
        load(new)
    except yaml.YAMLError as e:
        fail("検証", f"{path}: {e}")
print("検証: ok")
data_folder.mkdir(parents=True, exist_ok=True)
for path, (_, new) in writes.items():
    path.write_text(new, encoding="utf-8")
print("データの設計書の作成: changed")
