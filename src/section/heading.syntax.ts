import type { StateCore, Token } from "markdown-it";
import { outsideFootnoteDefinitions } from "../footnote/footnote.syntax.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { markOwn } from "../shared/own.logic.ts";
import { pushWarning } from "../shared/syntax-warning.syntax.ts";
import { envOf, featureOn, textOf } from "../shared/tokens.syntax.ts";

/** GitHub と同じ規則で文字を ID の元にする。作れないときは空文字 */
export const slugBase = (text: string): string => {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, "")
    .replaceAll(" ", "-");
};

/** 見出しの文字から GitHub と同じ規則で ID を作り、使用済みの ID には `-1`・`-2` を付ける */
export const slugify = ({
  text,
  used,
}: {
  text: string;
  used: Map<string, number>;
}): string => {
  const base = slugBase(text) || "heading";
  const count = used.get(base);
  if (count === undefined) {
    used.set(base, 0);
    return base;
  }
  used.set(base, count + 1);
  return `${base}-${String(count + 1)}`;
};

/** 見出しの文字の末尾の空白と `{#名前}`（名前は空白と `}` を含まない 1 文字以上） */
const HEADING_NAME_PATTERN = /^(.*\S)\s+\{#([^\s}]+)\}$/su;

/** 見出しの文字の末尾の `{#名前}` を分け、名前を除いた文字と名前を返却する。名前にならないときは `name` を持たず、文字はそのまま */
export const splitHeadingName = (
  text: string,
): { text: string; name?: string } => {
  const match = HEADING_NAME_PATTERN.exec(text);
  const [, rest, name] = match ?? [];
  return rest !== undefined && name !== undefined
    ? { text: rest, name }
    : { text };
};

/** ID を付ける見出し */
type HeadingEntry = {
  open: Token;
  inline: Token;
  /** `{#名前}` を除いた文字 */
  text: string;
  /** 記載した名前 */
  name: string | undefined;
  /** ID に使用する名前（同じ名前の 2 つ目からは無い） */
  idName: string | undefined;
};

/** 見出しの inline から `{#名前}` を取り除く */
const removeHeadingName = (inline: Token): void => {
  const pattern = /\s+\{#[^\s}]+\}$/u;
  inline.content = inline.content.replace(pattern, "");
  const last = inline.children?.at(-1);
  if (last?.type === "text") {
    last.content = last.content.replace(pattern, "");
  }
};

/** 脚注の定義の外の見出しを、文字と名前に分けて並べる */
const collectHeadings = (state: StateCore): HeadingEntry[] => {
  // 脚注の定義の中の見出しは、目次に記載しないよう ID を振らない
  const tokens = outsideFootnoteDefinitions(state.tokens);
  const entries: HeadingEntry[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const open = tokens[index];
    const inline = tokens[index + 1];
    if (open?.type !== "heading_open" || inline?.type !== "inline") {
      continue;
    }
    const { text, name } = splitHeadingName(textOf(inline));
    if (name !== undefined) {
      removeHeadingName(inline);
    }
    entries.push({ open, inline, text, name, idName: name });
  }
  return entries;
};

/** 同じ名前の 2 つ目からの見出しの `idName` を外し、外した見出しを返却する */
const dropDuplicatedNames = (entries: HeadingEntry[]): HeadingEntry[] => {
  const names = new Set<string>();
  const duplicated: HeadingEntry[] = [];
  for (const entry of entries) {
    if (entry.name === undefined) {
      continue;
    }
    if (names.has(entry.name)) {
      entry.idName = undefined;
      duplicated.push(entry);
    } else {
      names.add(entry.name);
    }
  }
  return duplicated;
};

/** 脚注の定義の外の全ての見出しに ID（`{#名前}` を記載した見出しは名前）を付け、`anchors` がオンで見出しの ID を出す文書なら見出しの文字の後にアンカーを追加し、見出しを `env.headings` に記録する */
export const assignHeadingIds = (state: StateCore): void => {
  const env = envOf(state);
  const entries = collectHeadings(state);
  const duplicated = dropDuplicatedNames(entries);
  // 名前を先に使用済みにし、名前と重なる文字の ID に -1 を付ける
  const used = new Map<string, number>(
    entries.flatMap((entry) =>
      entry.idName === undefined ? [] : [[entry.idName, 0] as const],
    ),
  );
  for (const { open, inline, text, idName } of entries) {
    const id = idName ?? slugify({ text, used });
    open.attrSet("id", id);
    open.attrSet("data-mdmark-own", env.nonce);
    env.headings.push({ level: Number(open.tag.slice(1)), id, text });
    if (env.headingIds !== false && featureOn({ state, name: "anchors" })) {
      const anchor = new state.Token("html_inline", "", 0);
      anchor.content = markOwn({
        html: `<a class="mdmark-anchor" href="#${escapeHtml(id)}" aria-label="「${escapeHtml(text)}」へのリンク"></a>`,
        nonce: env.nonce,
      });
      anchor.meta = { role: "heading-anchor" };
      inline.children?.push(anchor);
    }
  }
  for (const entry of duplicated.reverse()) {
    pushWarning({
      state,
      index: state.tokens.indexOf(entry.open),
      warning: {
        mark: `{#${String(entry.name)}}`,
        message: `見出しの名前 \`${String(entry.name)}\` がほかの見出しと重なっています。別の名前にしてください。`,
        source: entry.open,
      },
    });
  }
};

/** 見出しの ID を出さない文書なら、残っている全ての見出しから ID を取り除く。タブ・セクション・目次が見出しの ID を使用した後に実行する */
export const dropHeadingIds = (state: StateCore): void => {
  if (envOf(state).headingIds !== false) {
    return;
  }
  for (const token of state.tokens) {
    if (token.type === "heading_open") {
      token.attrs = token.attrs?.filter(([name]) => name !== "id") ?? null;
    }
  }
};
