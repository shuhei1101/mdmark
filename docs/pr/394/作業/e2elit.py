"""E2E のテストの文字列リテラルのうち、テストの名前と、製品側で変えた文言を期待値に持つ行だけに reword を当てる。

fixture の入力（製品側に無い文字列）は変えない。判定の結果を標準出力に書き込む。
"""

import contextlib
import os
import pathlib
import re
import sys
import tempfile

import reword as r

JA = re.compile(r"[぀-ヿ一-鿿]")
# リテラルの直前がテストの名前の引数か
TITLE = re.compile(r"\b(test|it|describe)(\.(describe|step|skip|only|fixme))*\(\s*$")
# 製品側・文書にあるかを調べる行の最小の字数
MIN_KEY_LEN = 2
# 比べる作業ツリー（base は変える前、cur は変えた後）
TREES = pathlib.Path(tempfile.gettempdir(), "e2e-lit")


def corpus(root: pathlib.Path, subs: list[str]) -> str:
    """root の下の subs のテキストファイルを 1 つの文字列にする（plugin/scripts の生成物を除く）。"""
    parts: list[str] = []
    for dp, _, fs in (w for sub in subs for w in os.walk(root / sub)):
        if "/plugin/scripts" in dp:
            continue
        for f in fs:
            with contextlib.suppress(UnicodeDecodeError, OSError):
                parts.append(pathlib.Path(dp, f).read_text(encoding="utf-8"))
    return "\n\0".join(parts)


CODE = ["src", "vscode", "plugin", "templates", "schemas", "scripts"]
DOCS = ["docs", "guide"]
BASE = corpus(TREES / "base", CODE)
CUR = corpus(TREES / "cur", CODE)
BASE_DOCS = corpus(TREES / "base", DOCS)
APPLY = "--apply" in sys.argv
report: list[tuple[str, str, str]] = []


def decide_line(line: str) -> str:
    """テストの名前でないリテラルの 1 行を、製品で変えた文言なら置き換え、それ以外は残す。"""
    new = r.reword_line(line)
    key = line.strip()
    # 変わらない行はそのまま
    if new == line:
        return line
    # base の製品側にあり今の製品側に無い文言: 製品の文言を期待値に持つため置き換える
    if len(key) >= MIN_KEY_LEN and key in BASE and key not in CUR:
        report.append(("product" if new.strip() in CUR else "product?", line, new))
        return new
    # base の公開ドキュメントにある文言: テストが文書を読み込むかを手で確かめる
    # それ以外は fixture の入力として残す
    docs = len(key) >= MIN_KEY_LEN and key in BASE_DOCS
    report.append(("docs" if docs else "keep", line, new))
    return line


def decide(src: str, start: int, seg: str) -> str:
    """リテラルの中身 seg を、テストの名前・製品で変えた文言なら置き換え、それ以外は残す。"""
    if not JA.search(seg):
        return seg
    # テストの名前: 全て置き換える
    if TITLE.search(src[max(0, start - 80) : start - 1]):
        new = "\n".join(r.reword_line(x) for x in seg.split("\n"))
        if new != seg:
            report.append(("title", seg, new))
        return new
    return "\n".join(decide_line(line) for line in seg.split("\n"))


def literal_end(src: str, q: str, i: int) -> tuple[int, str]:
    """引用符 q のリテラルの i からの終わりの位置と、終わり方（end か、テンプレートの ${ の expr）。"""
    n = len(src)
    j = i
    while j < n:
        c = src[j]
        if c == "\\":
            j += 2
            continue
        if c == q:
            return j, "end"
        if q == "`" and src.startswith("${", j):
            return j, "expr"
        if q != "`" and c == "\n":
            return j, "end"
        j += 1
    return n, "end"


def comment_end(src: str, i: int) -> int | None:
    """i から始まるコメントの終わりの位置。コメントでなければ None。"""
    if src.startswith("//", i) and not src.startswith("://", i - 1):
        j = src.find("\n", i)
        return len(src) if j < 0 else j
    if src.startswith("/*", i):
        j = src.find("*/", i + 2)
        return len(src) if j < 0 else j + 2
    return None


def transform(src: str) -> str:
    """コメントの外の文字列リテラル（テンプレートは ${} の外）に decide を当てる。"""
    out: list[str] = []
    i = 0
    stack: list[int] = []

    def string_from(q: str, i: int) -> int:
        j, kind = literal_end(src, q, i)
        out.append(decide(src, i, src[i:j]))
        if kind == "expr":
            out.append("${")
            stack.append(0)
            return j + 2
        out.append(src[j : j + 1])
        return j + 1

    while i < len(src):
        c = src[i]
        if stack and c == "}" and stack[-1] == 0:
            stack.pop()
            out.append(c)
            i = string_from("`", i + 1)
            continue
        if stack and c in "{}":
            stack[-1] += 1 if c == "{" else -1
        end = comment_end(src, i)
        if end is not None:
            out.append(src[i:end])
            i = end
            continue
        out.append(c)
        i = string_from(c, i + 1) if c in "'\"`" else i + 1
    return "".join(out)


if __name__ == "__main__":
    for f in [a for a in sys.argv[1:] if not a.startswith("--")]:
        report.clear()
        p = pathlib.Path(f)
        s = p.read_text(encoding="utf-8")
        d = transform(s)
        for kind, a, b in report:
            print(f"{kind}\t{p.name}\t{a.strip()[:150]}\t{b.strip()[:150]}")
        if APPLY and d != s:
            p.write_text(d, encoding="utf-8")
