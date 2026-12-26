import type { MarkdownIt as MarkdownItParser, Token } from "markdown-it";
import MarkdownIt from "markdown-it";
import { isAllowedUrl } from "../render/sanitize.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { VALUE_CODE_ATTRIBUTES } from "./value-html.logic.ts";

/** 記載したリンク先から、出力するリンク先を返却する関数。リンクにしない場合は `undefined` を返却する */
export type ResolveValueHref = (href: string) => string | undefined;

/** 値で使用できない記法の規則（記載した文字のまま出す） */
const DISABLED_RULES = [
  "table",
  "code",
  "hr",
  "reference",
  "html_block",
  "heading",
  "lheading",
  "entity",
  "html_inline",
  "image",
  "strikethrough",
];

/** 画像の記載（`![代替の文字](URL)`）に該当する正規表現 */
const IMAGE_PATTERN = /!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])?/y;

/** 値の解析器。初めて使用するときに作り、以降は使い回す */
let parser: MarkdownItParser | undefined;

/** 値の解析器を返却する */
const valueParser = (): MarkdownItParser => {
  if (parser !== undefined) {
    return parser;
  }
  const created = new MarkdownIt({ html: false, linkify: true });
  created.linkify.set({
    fuzzyLink: false,
    fuzzyEmail: false,
    fuzzyIP: false,
  });
  created.disable(DISABLED_RULES);
  // `image` を無効にするのみでは `!` とリンクに分かれるため、画像の記載の全体を文字にする
  created.inline.ruler.before(
    "link",
    "mdmark_value_image",
    (...[state, silent]) => {
      IMAGE_PATTERN.lastIndex = state.pos;
      const found = IMAGE_PATTERN.exec(state.src)?.[0];
      if (found === undefined) {
        return false;
      }
      if (!silent) {
        // `text` にすると、後に動く `linkify` が中の URL をリンクにする
        state.push("mdmark_value_text", "", 0).content = found;
      }
      state.pos += found.length;
      return true;
    },
  );
  parser = created;
  return created;
};

/** 値の描き方 */
type ValueOptions = {
  breaks: boolean;
  interactive: boolean;
  resolveHref: ResolveValueHref;
};

/** 行内のトークンの、リンクを除く種類ごとの HTML */
const simpleInline = ({
  token,
  breaks,
}: {
  token: Token;
  breaks: boolean;
}): string => {
  switch (token.type) {
    case "strong_open":
    case "em_open":
      return `<${token.tag}>`;
    case "strong_close":
    case "em_close":
      return `</${token.tag}>`;
    case "code_inline":
      return `<code>${escapeHtml(token.content)}</code>`;
    case "hardbreak":
      return "<br>";
    case "softbreak":
      return breaks ? "<br>" : " ";
    default:
      return escapeHtml(token.content);
  }
};

/** リンクの開始タグ。リンクにしない場合は `undefined` */
const linkTag = ({
  token,
  options,
}: {
  token: Token;
  options: ValueOptions;
}): string | undefined => {
  if (!options.interactive) {
    return undefined;
  }
  const href = options.resolveHref(String(token.attrGet("href") ?? ""));
  if (href === undefined || !isAllowedUrl(href)) {
    return undefined;
  }
  const title = token.attrGet("title");
  const titleAttribute = title ? ` title="${escapeHtml(String(title))}"` : "";
  return `<a href="${escapeHtml(href)}"${titleAttribute}>`;
};

/** 行内のトークンを HTML にする */
const renderInline = ({
  tokens,
  options,
}: {
  tokens: Token[];
  options: ValueOptions;
}): string => {
  let html = "";
  // リンクは入れ子にならないため、開いているリンクの開始タグを出したかのみを覚える
  let linked = false;
  for (const token of tokens) {
    if (token.type === "link_open") {
      const tag = linkTag({ token, options });
      linked = tag !== undefined;
      html += tag ?? "";
    } else if (token.type === "link_close") {
      html += linked ? "</a>" : "";
    } else {
      html += simpleInline({ token, breaks: options.breaks });
    }
  }
  return html;
};

/** 番号付きリストの開始の番号 */
const startNumber = (token: Token): number => {
  const start = token.attrGet("start");
  return start === null ? 1 : Number(start);
};

/** コードブロックの HTML */
const renderCode = ({
  token,
  interactive,
}: {
  token: Token;
  interactive: boolean;
}): string => {
  const attributes = interactive ? VALUE_CODE_ATTRIBUTES : "";
  return `<span class="mdmark-value-code"${attributes}><code>${escapeHtml(token.content.replace(/\n$/, ""))}</code></span>`;
};

/** 中身を持たないブロックのトークンの HTML（リストの開始と終了・項目の開始を除く） */
const BLOCK_TAGS: Partial<Record<string, string>> = {
  paragraph_open: '<span class="mdmark-value-block">',
  paragraph_close: "</span>",
  blockquote_open: '<span class="mdmark-value-quote" role="blockquote">',
  blockquote_close: "</span>",
  list_item_close: "</span>",
};

/** リストの開始と終了・項目の開始を描く関数を作る。項目の番号を数えるため、開いているリストごとの次の番号を持つ */
const createListRenderer = (): ((token: Token) => string | undefined) => {
  /** 開いているリストごとの次の番号（箇条書きは `undefined`） */
  const lists: Array<number | undefined> = [];
  const renderItem = (): string => {
    const number = lists.at(-1);
    if (number === undefined) {
      return '<span class="mdmark-value-item" role="listitem">';
    }
    lists[lists.length - 1] = number + 1;
    return `<span class="mdmark-value-item" role="listitem" data-marker="${String(number)}.">`;
  };
  return (token) => {
    switch (token.type) {
      case "bullet_list_open":
      case "ordered_list_open":
        lists.push(
          token.type === "ordered_list_open" ? startNumber(token) : undefined,
        );
        return '<span class="mdmark-value-list" role="list">';
      case "bullet_list_close":
      case "ordered_list_close":
        lists.pop();
        return "</span>";
      case "list_item_open":
        return renderItem();
      default:
        return undefined;
    }
  };
};

/** ブロックのトークンを HTML にする */
const renderBlocks = ({
  tokens,
  options,
}: {
  tokens: Token[];
  options: ValueOptions;
}): string => {
  const renderList = createListRenderer();
  const renderBlock = (token: Token): string => {
    if (token.type === "inline") {
      return renderInline({ tokens: token.children ?? [], options });
    }
    if (token.type === "fence") {
      return renderCode({ token, interactive: options.interactive });
    }
    // 間隔の詰まったリストの項目の段落は、隠したトークンになる
    return token.hidden
      ? ""
      : (renderList(token) ?? BLOCK_TAGS[token.type] ?? "");
  };
  return tokens.map(renderBlock).join("");
};

/** 用語の意味・説明・コメントの本文を、範囲を絞った Markdown で描く。行内の要素のみで組み、文字は全てエスケープする。空白のみの値では空の文字を返却する */
export const renderMarkdownValue = ({
  markdown,
  breaks = false,
  interactive = true,
  resolveHref = (href) => href,
}: {
  /** 描く値 */
  markdown: string;
  /** 段落の中の 1 つの改行を改行として出すか（既定は空白にする） */
  breaks?: boolean | undefined;
  /** リンクとコードブロックにフォーカスできるか */
  interactive?: boolean | undefined;
  /** 記載したリンク先から、出力するリンク先を返却する関数。許可の検査はこの後に適用する */
  resolveHref?: ResolveValueHref | undefined;
}): string => {
  if (markdown.trim() === "") {
    return "";
  }
  const html = renderBlocks({
    tokens: valueParser().parse(markdown, {}),
    options: { breaks, interactive, resolveHref },
  });
  return `<span class="mdmark-value">${html}</span>`;
};
