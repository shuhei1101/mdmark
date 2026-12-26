import type { Token } from "markdown-it";
import { renderMarkdownValue } from "../markdown-value/markdown-value.part.ts";
import { escapeHtml } from "../shared/escape.logic.ts";

/** 改行のタグ */
const BREAK_PATTERN = /^<br\s*\/?>$/i;

/** 値の中の改行（`\` と改行） */
const HARD_BREAK = "\\\n";

/** 自動リンク（URL の文字から作られたリンク）か */
const isAutomaticLink = (token: Token): boolean => token.markup === "linkify";

/** `<br>` のトークンか */
const isBreak = (token: Token): boolean =>
  token.type === "html_inline" && BREAK_PATTERN.test(token.content);

/** 保つ記法のトークンか */
const isKept = (token: Token): boolean =>
  token.type === "strong_open" ||
  token.type === "em_open" ||
  token.type === "code_inline" ||
  (token.type === "link_open" && !isAutomaticLink(token)) ||
  isBreak(token);

/** 記号として解釈される文字の直前に `\` を付ける。英数字に挟まれた `_` は、URL の自動リンクを途切れさせないため変えない */
const escapeSymbols = (text: string): string =>
  text
    .replace(/[\\`*[\]<]/g, "\\$&")
    .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, "\\_");

/** 行内のコードを、中の逆引用符より長い逆引用符の並びで囲む */
const codeOf = (content: string): string => {
  const longest = Math.max(
    0,
    ...[...content.matchAll(/`+/g)].map(([run]) => run.length),
  );
  const fence = "`".repeat(longest + 1);
  const pad = /^[` ]|[` ]$/.test(content) ? " " : "";
  return `${fence}${pad}${content}${pad}${fence}`;
};

/** リンクの閉じの記載（リンク先とタイトル） */
const linkEnd = (open: Token | undefined): string => {
  const title = open?.attrGet("title");
  const titleText = title
    ? ` "${String(title).replace(/["\\]/g, "\\$&")}"`
    : "";
  return `](<${String(open?.attrGet("href") ?? "")}>${titleText})`;
};

/** 強調の開始と終了のトークンの記号 */
const EMPHASIS_MARKS: Partial<Record<string, string>> = {
  strong_open: "**",
  strong_close: "**",
  em_open: "*",
  em_close: "*",
};

/** 開始のトークンの記載。リンクの終了では、開いているリンクの閉じの記載 */
const linkMarkdown = ({
  token,
  open,
}: {
  token: Token;
  /** 開いているリンク */
  open: Token | undefined;
}): string => {
  if (token.type === "link_open") {
    return isAutomaticLink(token) ? "" : "[";
  }
  return open === undefined || isAutomaticLink(open) ? "" : linkEnd(open);
};

/** 行内のトークンを、打ち消しと改行を加えた Markdown にする */
const markdownOf = (tokens: Token[]): string => {
  let markdown = "";
  let link: Token | undefined;
  for (const token of tokens) {
    if (isBreak(token)) {
      markdown += HARD_BREAK;
    } else if (token.type === "text") {
      // 改行の直後の空白は描くと取り除かれ、後ろの記号が行の先頭になるため、先に取り除く
      markdown += escapeSymbols(
        /\n(?:\*|\[)*$/.test(markdown)
          ? token.content.trimStart()
          : token.content,
      );
    } else if (token.type === "code_inline") {
      markdown += codeOf(token.content);
    } else if (token.type === "link_open" || token.type === "link_close") {
      markdown += linkMarkdown({ token, open: link });
      link = token.type === "link_open" ? token : undefined;
    } else {
      markdown += EMPHASIS_MARKS[token.type] ?? "";
    }
  }
  return markdown;
};

/** 先頭と末尾の改行を取り除き、行の先頭でブロックの記法になる記号を打ち消す */
const plainBlocks = (markdown: string): string =>
  markdown
    .replace(/^(?:\s*\\\n)+/, "")
    .replace(/(?:\\\n\s*)+$/, "")
    .trim()
    .replace(/^([-+]) /gm, "\\$1 ")
    .replace(/^(\d+)([.)]) /gm, "$1\\$2 ")
    .replace(/^>/gm, "\\>");

/** 描いた HTML から、空白を除いた文字を取り出す（文字参照は戻さない） */
const solidText = (html: string): string =>
  html.replace(/<[^>]*>/g, "").replace(/\s+/g, "");

/** 用語集の表の意味のセルから、強調・行内のコード・リンク・`<br>` を保った Markdown を作る。保つ記法が無いセルと、描いた文字が `meaning` と違うセルでは `undefined` */
export const meaningMarkdownOf = ({
  inline,
  meaning,
}: {
  /** 意味のセルの行内のトークン */
  inline: Token;
  /** 同じセルの文字のみの意味 */
  meaning: string;
}): string | undefined => {
  const tokens = inline.children ?? [];
  if (!tokens.some(isKept)) {
    return undefined;
  }
  const markdown = plainBlocks(markdownOf(tokens));
  // `<br>` の前後の空白は、`meaning` には残り、描くと取り除かれるため、空白を除いて比べる
  return solidText(renderMarkdownValue({ markdown })) ===
    solidText(escapeHtml(meaning))
    ? markdown
    : undefined;
};
