"""用語集の表で名前を変えた用語に、変える前の名前を別名として加える。"""

import pathlib
import shutil
import subprocess
import sys


def command_path(name: str) -> str:
    """PATH の中のコマンド name の完全なパス。見つからなければ例外を投げる。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise FileNotFoundError(msg)
    return path


# 用語集の表の行の最少の列の数
MIN_COLUMNS = 4

p = pathlib.Path("docs/リファレンス/用語集.md")
new = p.read_text(encoding="utf-8").split("\n")
base = subprocess.run(
    [command_path("git"), "show", "7a9367dd:docs/リファレンス/用語集.md"],
    capture_output=True,
    text=True,
    check=False,
).stdout.split("\n")
if len(new) != len(base):
    sys.exit("用語集の行の数が base と違います")


def with_old_name(nl: str, bl: str) -> str:
    """今の行 nl の別名の列に、base の行 bl の用語の名前が変わっていればその名前を加える。"""
    if not (
        nl.startswith("| ")
        and bl.startswith("| ")
        and not nl.startswith("| ---")
        and not nl.startswith("| 用語 |")
    ):
        return nl
    nc = nl.split(" | ")
    bc = bl.split(" | ")
    if len(nc) < MIN_COLUMNS or len(bc) < MIN_COLUMNS:
        return nl
    nterm = nc[0][2:]
    bterm = bc[0][2:]
    aliases = [a for a in bc[1].split("・") if a]
    if nterm != bterm and bterm not in aliases:
        aliases.insert(0, bterm)
    nc[1] = "・".join(aliases)
    return " | ".join(nc)


out = [with_old_name(nl, bl) for nl, bl in zip(new, base, strict=True)]
p.write_text("\n".join(out), encoding="utf-8")
