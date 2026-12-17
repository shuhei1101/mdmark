# NG の単語の件数を数える。引数: 対応表の YAML・数える範囲のフォルダ・結果の JSON の出力先
import collections
import json
import os
import pathlib
import re
import sys
from typing import NotRequired, TypedDict, cast

import yaml


class WordListEntry(TypedDict):
    id: str
    ng: str
    pattern: NotRequired[str]
    allow: NotRequired[list[str]]


class WordList(TypedDict):
    entries: list[WordListEntry]


wl = cast("WordList", yaml.safe_load(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")))
root = pathlib.Path(sys.argv[2])
rules = [
    (
        e["id"],
        e["ng"],
        re.compile(e["pattern"]) if "pattern" in e else re.compile(re.escape(e["ng"])),
        e.get("allow", []),
    )
    for e in wl["entries"]
]
ext = {".md", ".html", ".yaml", ".yml", ".ts", ".tsx", ".js", ".mjs", ".css", ".json", ".txt"}
skip = {".git", "node_modules", "dist", "tmp", "coverage", ".claude"}
by_word: collections.Counter[str] = collections.Counter()
files: collections.Counter[str] = collections.Counter()
by_top: collections.Counter[str] = collections.Counter()
names: list[tuple[str, list[str]]] = []


def hits(t: str) -> list[str]:
    """t の中の、許可の文脈に当たらない NG の単語の並び。"""
    out: list[str] = []
    for _i, ng, pat, allow in rules:
        for m in pat.finditer(t):
            s = m.start()
            ok = any(
                t.startswith(a, k) for a in allow for k in range(max(0, s - len(a) + 1), s + 1)
            )
            if not ok:
                out.append(ng)
    return out


def read_text(p: pathlib.Path) -> str | None:
    try:
        return p.read_text(encoding="utf-8")
    except UnicodeDecodeError, OSError:
        return None


def scan_file(p: pathlib.Path) -> None:
    r = str(p.relative_to(root))
    nh = hits(p.stem.split(".")[0])
    if nh:
        names.append((r, sorted(set(nh))))
    if p.suffix not in ext:
        return
    t = read_text(p)
    if t is None:
        return
    h = hits(t)
    if h:
        files[r] = len(h)
        by_word.update(h)
        by_top[r.split("/")[0] if "/" in r else r] += len(h)


for dp, dn, fn in os.walk(root):
    dn[:] = [d for d in dn if d not in skip]
    rel = pathlib.Path(dp).relative_to(root)
    if str(rel).startswith("dev/pr"):
        dn[:] = []
        continue
    for f in fn:
        scan_file(pathlib.Path(dp) / f)
print(
    json.dumps(
        {
            "hits": sum(files.values()),
            "files": len(files),
            "by_top": by_top.most_common(),
            "by_word": by_word.most_common(),
        },
        ensure_ascii=False,
    )
)
with pathlib.Path(sys.argv[3]).open("w", encoding="utf-8") as out:
    json.dump({"files": files, "names": names}, out, ensure_ascii=False, indent=1)
