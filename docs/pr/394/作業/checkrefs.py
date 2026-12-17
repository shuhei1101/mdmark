"""文書の見出しへのリンクと、設計書の項目への参照（`dev/設計書/...#項目[名前]`）の切れを数える。"""

import pathlib
import re
import shutil
import subprocess
import urllib.parse
from typing import cast

import yaml


def command_path(name: str) -> str:
    """PATH の中のコマンド name の完全なパス。見つからなければ例外を投げる。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise FileNotFoundError(msg)
    return path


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


files = [
    f
    for f in subprocess.run(
        [command_path("git"), "ls-files"], capture_output=True, text=True, check=False
    ).stdout.split("\n")
    if f and not f.startswith(("dev/pr/", "dev/mock/refs/", "docs/_theme/"))
]


def missing_anchors(f: str) -> int:
    """文書 f の、リンク先の文書に無い見出しを指すリンクの数。"""
    p = pathlib.Path(f)
    t = p.read_text(encoding="utf-8")
    count = 0
    for m in re.finditer(r"\]\(([^()\s#]*)#([^()\s]+)\)", t):
        url, frag = m.group(1), urllib.parse.unquote(m.group(2))
        if url.startswith(("http", "mailto:")):
            continue
        tp = p if url == "" else p.parent / urllib.parse.unquote(url)
        if not tp.exists() or tp.suffix != ".md":
            continue
        if frag not in headings(tp.read_text(encoding="utf-8")):
            count += 1
    return count


bad_a = sum(missing_anchors(f) for f in files if f.endswith(".md"))
# design refs
cache: dict[str, object] = {}


def names(did: str, sec: str) -> set[object] | None:
    if did not in cache:
        fp = pathlib.Path(did + ".yaml")
        cache[did] = (
            cast("object", yaml.safe_load(fp.read_text(encoding="utf-8"))) if fp.exists() else None
        )
    d = cache[did]
    if d is None:
        return None
    v = cast("dict[str, object]", d).get(sec) if isinstance(d, dict) else None
    if not isinstance(v, list):
        return set()
    return {
        cast("dict[str, object]", x).get(k)
        for x in cast("list[object]", v)
        if isinstance(x, dict)
        for k in ("name", "item", "title")
    }


def read_text(f: str) -> str | None:
    """f を文字として読む。読めなければ None。"""
    try:
        return pathlib.Path(f).read_text(encoding="utf-8")
    except UnicodeDecodeError, OSError:
        return None


bad_r = 0
for f in files:
    if not f.endswith((".yaml", ".md", ".ts")):
        continue
    t = read_text(f)
    if t is None:
        continue
    for m in re.finditer(r'(dev/設計書/[^\s#\'"`、。（）]+)#(\w+)\[([^\]\n]+)\]', t):
        n = names(m.group(1), m.group(2))
        if n is None or m.group(3) not in n:
            bad_r += 1
print("anchors_missing", bad_a, "design_refs_missing", bad_r)
