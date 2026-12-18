"""見出しのアンカーと設計書の項目名の参照を付け替える。引数: renames.tsv base の ref"""

import pathlib
import re
import shutil
import subprocess
import sys
import urllib.parse
from typing import TypeGuard, cast

import yaml


def command_path(name: str) -> str:
    """PATH の中のコマンド name の完全なパス。見つからなければ例外を投げる。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise FileNotFoundError(msg)
    return path


rows = [
    line.rstrip("\n").split("\t")
    for line in pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").splitlines(keepends=True)
    if line.strip()
]
BASE = sys.argv[2]
new2old = {n: o for o, n in rows}
# 参照の項目の名前を持つキー
NAME_KEYS = ("name", "item", "title")


def git_lines(*args: str) -> list[str]:
    """git の出力の空でない行。"""
    out = subprocess.run(
        [command_path("git"), *args], capture_output=True, text=True, check=False
    ).stdout
    return [f for f in out.split("\n") if f]


def base_text(path: str) -> str | None:
    old = new2old.get(path, path)
    r = subprocess.run(
        [command_path("git"), "show", f"{BASE}:{old}"], capture_output=True, text=True, check=False
    )
    return r.stdout if r.returncode == 0 else None


def slug(t: str) -> str:
    t = re.sub(r"<[^>]+>", "", t).strip().lower()
    t = re.sub(r"[^\w\- ]", "", t)
    return t.replace(" ", "-")


def headings(text: str) -> list[str]:
    out: list[str] = []
    fence = False
    for line in text.split("\n"):
        if line.startswith("```"):
            fence = not fence
            continue
        if fence:
            continue
        m = re.match(r"(#{1,6})\s+(.*)", line)
        if m:
            out.append(slug(m.group(2)))
    return out


# 1. アンカー
md_files = [
    f
    for f in git_lines("ls-files", "*.md")
    if not f.startswith(("dev/pr/", "dev/mock/refs/", "docs/_theme/"))
]
amap: dict[str, dict[str, str]] = {}
for f in md_files:
    bt = base_text(f)
    if bt is None:
        continue
    ob, nb = headings(bt), headings(pathlib.Path(f).read_text(encoding="utf-8"))
    if len(ob) == len(nb):
        amap[f] = {o: n for o, n in zip(ob, nb, strict=True) if o != n}


def link_target(*, p: pathlib.Path, f: str, url: str) -> str | None:
    """文書 f（p）のリンクの url が指す文書の、作業ツリーの直下からのパス。無ければ None。"""
    if url == "":
        return f
    path = p.parent / urllib.parse.unquote(url)
    if not path.exists():
        return None
    return str(path.resolve().relative_to(pathlib.Path.cwd().resolve()))


def relink(*, p: pathlib.Path, f: str, t: str) -> tuple[str, int]:
    """文書 f の本文 t のアンカーを付け替えた本文と、付け替えた数。"""
    fixed = 0

    def fix(m: re.Match[str]) -> str:
        nonlocal fixed
        url, frag = m.group(1), m.group(2)
        if url.startswith(("http", "mailto:")):
            return m.group(0)
        target = link_target(p=p, f=f, url=url)
        if target is None or target not in amap:
            return m.group(0)
        tf = urllib.parse.unquote(frag)
        if tf in amap[target]:
            fixed += 1
            return f"({url}#{amap[target][tf]})"
        return m.group(0)

    return re.sub(r"\(([^()\s#]*)#([^()\s]+)\)", fix, t), fixed


fixed_total = 0
for f in md_files:
    p = pathlib.Path(f)
    t = p.read_text(encoding="utf-8")
    s, count = relink(p=p, f=f, t=t)
    fixed_total += count
    if s != t:
        p.write_text(s, encoding="utf-8")
print("anchors fixed", fixed_total)


# 2. 設計書の項目名
def is_list(value: object) -> TypeGuard[list[object]]:
    return isinstance(value, list)


def load_mapping(text: str) -> dict[str, object] | None:
    """YAML の文字を読み、最上位がマッピングならその値。読めないか違えば None。"""
    try:
        value = cast("object", yaml.safe_load(text))
    except yaml.YAMLError:
        return None
    return cast("dict[str, object]", value) if isinstance(value, dict) else None


def renamed_items(
    *, did: str, sec: str, bv: list[object], nv: list[object]
) -> list[tuple[str, str]]:
    """項目の並び bv（base）と nv（今）の、名前が変わった項目の参照の組。"""
    pairs: list[tuple[str, str]] = []
    for a, b in zip(bv, nv, strict=True):
        if not (isinstance(a, dict) and isinstance(b, dict)):
            continue
        before = cast("dict[str, object]", a)
        after = cast("dict[str, object]", b)
        for key in NAME_KEYS:
            old, new = before.get(key), after.get(key)
            if isinstance(old, str) and isinstance(new, str) and old != new:
                pairs.append((f"{did}#{sec}[{old}]", f"{did}#{sec}[{new}]"))
    return pairs


def design_pairs(f: str) -> list[tuple[str, str]]:
    """設計書 f の、名前が変わった項目の参照の組。"""
    bt = base_text(f)
    if not bt:
        return []
    bo = load_mapping(bt)
    no = load_mapping(pathlib.Path(f).read_text(encoding="utf-8"))
    if bo is None or no is None:
        return []
    pairs: list[tuple[str, str]] = []
    for sec, bv in bo.items():
        nv = no.get(sec)
        if is_list(bv) and is_list(nv) and len(bv) == len(nv):
            pairs.extend(renamed_items(did=f[:-5], sec=sec, bv=bv, nv=nv))
    return pairs


pairs = [
    pair
    for f in git_lines("ls-files", "dev/設計書/*.yaml", "dev/設計書/**/*.yaml")
    for pair in design_pairs(f)
]
pairs.sort(key=lambda x: -len(x[0]))
files = [
    f
    for f in git_lines("ls-files")
    if not f.startswith(("dev/pr/", "dev/mock/refs/", "docs/_theme/"))
    and f.endswith((".yaml", ".yml", ".md", ".ts"))
]
cnt = 0
for f in files:
    p = pathlib.Path(f)
    try:
        t = p.read_text(encoding="utf-8")
    except UnicodeDecodeError, OSError:
        t = None
    if t is None:
        continue
    s = t
    for a, b in pairs:
        if a in s:
            cnt += s.count(a)
            s = s.replace(a, b)
    if s != t:
        p.write_text(s, encoding="utf-8")
print("item refs fixed", cnt)
