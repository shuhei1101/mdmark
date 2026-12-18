"""配布先のデータの設計書の作成の共通の定義。"""

import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import NoReturn, TypeGuard


def command_path(name: str) -> str:
    """PATH の中のコマンド name の完全なパス。見つからなければ例外を投げる。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise FileNotFoundError(msg)
    return path


ER_DIR = Path("docs/er")
DATA_DIR = Path("docs/data")
# mdmark は配信元の定義を project-index.yaml に改名している
DEV_DOCS = Path("project-index.yaml")
DATA_ROW = """  - id: data
    title: データ
    paths: ["docs/data/**/*.yaml"]
    exclude: [index.yaml]
    schema:
      source: knowledge
      path: schemas/design/data.schema.yaml
      ref: {ref}
    writable: true
    metadata:
      name: title
      description: lead
      visibility: visibility
"""
INDEX_SUMMARY = "ER 図のテーブルが保存するデータの構造を、オブジェクトのキーの表で記載する設計書。"
MAX_ARGS = 2
CODE_QUOTES = 2
ID_RE = re.compile(r"^(?P<prefix>[A-Z]+)-(?P<mid>\d+)-(?P<n>\d+)$")


def is_dict(value: object) -> TypeGuard[dict[str, object]]:
    return isinstance(value, dict)


def is_list(value: object) -> TypeGuard[list[object]]:
    return isinstance(value, list)


def as_dict(value: object) -> dict[str, object]:
    """YAML の値がマッピングならその値。違えば空。"""
    return value if is_dict(value) else {}


def as_list(value: object) -> list[object]:
    """YAML の値が並びならその値。違えば空。"""
    return value if is_list(value) else []


def fail(step: str, detail: str) -> NoReturn:
    print(f"{step}: failed")
    print(detail, file=sys.stderr)
    sys.exit(1)


def parse_args(argv: list[str]) -> tuple[Path, bool] | None:
    """第 1 引数のリポジトリの直下と、第 2 引数の `--dry-run` を返す（不正なら None）。"""
    if not argv or len(argv) > MAX_ARGS or (len(argv) == MAX_ARGS and argv[1] != "--dry-run"):
        return None
    root = Path(argv[0])
    if not (root / ".git").exists():
        return None
    return root, len(argv) == MAX_ARGS


def er_schema_ref(dev_docs: object) -> object:
    """`dev-docs.yaml` の `er` の行の `schema.ref` を返す（無ければ None）。"""
    for d in as_list(as_dict(dev_docs).get("documents")):
        row = as_dict(d)
        schema = row.get("schema")
        if row.get("id") == "er" and is_dict(schema):
            return schema.get("ref")
    return None


def dirty_paths(root: Path, paths: list[Path]) -> list[str]:
    """`paths`（リポジトリの直下からの相対パス）のうち、未 commit の変更があるものを返す。"""
    r = subprocess.run(
        [
            command_path("git"),
            "-C",
            str(root),
            "status",
            "--porcelain",
            "--",
            *[str(p) for p in paths],
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return [line for line in r.stdout.splitlines() if line.strip()]


def er_files(root: Path) -> list[Path]:
    folder = root / ER_DIR
    if not folder.is_dir():
        return []
    return sorted(p for p in folder.rglob("*.yaml") if p.name != "index.yaml")


def ignored_rule(root: Path) -> str | None:
    """`docs/data/` のファイルを除外する .gitignore の行を返す（除外されなければ None）。"""
    probe = str(DATA_DIR / "probe.yaml")
    r = subprocess.run(
        [command_path("git"), "-C", str(root), "check-ignore", "-v", "--no-index", probe],
        capture_output=True,
        text=True,
        check=False,
    )
    return r.stdout.strip() if r.returncode == 0 else None


def strip_code(value: object) -> str | None:
    if value is None:
        return None
    value = str(value).strip()
    if value.startswith("`") and value.endswith("`") and value.count("`") == CODE_QUOTES:
        value = value[1:-1]
    return value.strip('"') or None


def logical_type(name: str, column_type: object) -> str:
    t = str(column_type or "").lower()
    if t in ("bool", "boolean"):
        return "bool"
    if any(k in t for k in ("int", "serial", "number")):
        return "int"
    if any(k in t for k in ("timestamp", "datetime", "date")) or name.endswith("_at"):
        return "datetime"
    if t in ("object", "json", "jsonb", "map"):
        return "object"
    if t in ("array", "list") or t.endswith("[]"):
        return "array"
    return "string"


def field_key(name: object) -> str:
    """カラム名をデータの設計書のキーにする（`fields[...]` で指せない文字は `_` にする）。"""
    return re.sub(r"[\[\]\s`]+", "_", str(name)).strip("_") or "value"


def data_mid(er_docs: list[object], data_docs: list[object]) -> str | None:
    """作成するデータの設計書の ID の中の番号を、既存の ER 図・データの設計書の ID から決める。"""
    for doc in [*data_docs, *er_docs]:
        m = ID_RE.match(str(as_dict(doc).get("id", "")))
        if m:
            return m.group("mid")
    return None


def build_field(c: dict[str, object]) -> dict[str, object]:
    """ER 図のカラム c から、データの設計書のキーの行を作る。"""
    name = c["name"]
    f: dict[str, object] = {
        "key": field_key(name),
        "title": str(c.get("title") or name),
        "type": logical_type(str(name), c.get("type")),
        "description": str(c.get("description") or c.get("title") or name),
    }
    if c.get("not_null"):
        f["required"] = True
    ex = strip_code(c.get("example"))
    if ex:
        f["example"] = ex
    if c.get("primary_key") or c.get("unique") is True:
        f["unique"] = "全体"
    return f


def build_data_doc(doc_id: str, er_id: object, table: dict[str, object]) -> dict[str, object]:
    fields = [build_field(as_dict(c)) for c in as_list(table.get("columns"))]
    doc: dict[str, object] = {
        "id": doc_id,
        "visibility": "internal",
        "title": f"データ: {table.get('title') or table['name']}",
        "lead": str(table.get("summary") or table.get("title") or table["name"]).rstrip("。")
        + "。",
        "datastore": str(table.get("datastore") or "-"),
        "fields": fields,
    }
    if "]" not in str(table["name"]):
        doc["refs"] = [f"{er_id}#tables[{table['name']}]"]
    return doc
