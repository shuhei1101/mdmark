import type { StateCore, Token } from "markdown-it";
import { defined } from "../shared/narrow.logic.ts";
import { SLOT_MARKER } from "../shared/own.logic.ts";
import {
  featureOn,
  findNestedClose,
  ownBlock,
  textOf,
} from "../shared/tokens.syntax.ts";
import {
  CALLOUT_KINDS,
  type CalloutKind,
  renderCallout,
} from "./callout.part.ts";

/** 引用の 1 行目の頭に記載する `[!種類]`（末尾に `-`・`+` を許し、後ろに空白とタイトルを続けられる） */
const CALLOUT_PATTERN = /^\[!([A-Za-z]+)\]([-+]?)(?:\s+|$)/;

/** 引用の最初の段落の 1 行目（最初の `softbreak` の手前まで）の行内のトークン（段落で始まらなければ空） */
const firstLineOf = ({
  tokens,
  openIndex,
}: {
  tokens: Token[];
  openIndex: number;
}): Token[] => {
  const paragraph = tokens[openIndex + 1];
  const inline = tokens[openIndex + 2];
  if (paragraph?.type !== "paragraph_open" || inline?.type !== "inline") {
    return [];
  }
  const children = inline.children ?? [];
  const lineEnd = children.findIndex((child) => child.type === "softbreak");
  return children.slice(0, lineEnd < 0 ? children.length : lineEnd);
};

/** 引用の最初の段落の 1 行目（最初の `softbreak` の手前まで）から、注意書きの種類・開閉・タイトルの HTML を読み込む。注意書きでなければ `undefined` */
export const readCallout = ({
  state,
  tokens,
  openIndex,
}: {
  state: StateCore;
  tokens: Token[];
  openIndex: number;
}):
  | {
      kind: CalloutKind;
      collapsed: boolean;
      open: boolean;
      title?: string;
      titleText?: string;
    }
  | undefined => {
  const [first, ...others] = firstLineOf({ tokens, openIndex });
  const match =
    first?.type === "text" ? CALLOUT_PATTERN.exec(first.content) : null;
  if (!first || !match) {
    return undefined;
  }
  // 種類の後ろの文字と、1 行目の残りの行内のトークンをタイトルにする
  const rest = new state.Token("text", "", 0);
  rest.content = first.content.slice(match[0].length);
  const line = new state.Token("inline", "", 0);
  line.children = [rest, ...others];
  // 開閉の名前には、画像を代わりの文字にして含める
  const spoken = new state.Token("inline", "", 0);
  spoken.children = line.children.map((child) => {
    if (child.type !== "image") {
      return child;
    }
    const alt = new state.Token("text", "", 0);
    alt.content = child.content;
    return alt;
  });
  const title = state.md.renderer
    .renderInline(line.children, state.md.options, state.env)
    .trim();
  return {
    ...calloutKindOf(match),
    ...(title ? { title, titleText: textOf(spoken).trim() } : {}),
  };
};

/** `[!種類]` の種類（知らない種類は `note`）と、末尾の `-`・`+` の開閉 */
const calloutKindOf = (
  match: RegExpExecArray,
): {
  kind: CalloutKind;
  collapsed: boolean;
  open: boolean;
} => {
  const name = (match[1] ?? "").toLowerCase();
  const sign = match[2] ?? "";
  return {
    kind: CALLOUT_KINDS.find((candidate) => candidate === name) ?? "note",
    collapsed: sign !== "",
    open: sign === "+",
  };
};

/** 種類とタイトルの 1 行を、引用の最初の段落から除外する。段落が空になれば段落ごと削除する */
const removeTitleLine = ({
  tokens,
  openIndex,
}: {
  tokens: Token[];
  openIndex: number;
}): Token[] => {
  const inline: Token = defined(tokens[openIndex + 2]);
  const children = inline.children ?? [];
  const lineEnd = children.findIndex((child) => child.type === "softbreak");
  // 1 行目と、その後の改行を削除する
  inline.children = lineEnd < 0 ? [] : children.slice(lineEnd + 1);
  inline.content = inline.content.replace(/^[^\n]*\n?/, "");
  if (inline.children.length > 0) {
    return [];
  }
  return tokens.slice(openIndex + 1, openIndex + 4);
};

/** `callout` がオンなら、1 行目が `[!種類]` の引用を注意書きの部品にし、1 行目を本文から除外する。知らない種類は `note`。注意書きの本文の中の引用も注意書きにする */
export const buildCallouts = (state: StateCore): void => {
  if (!featureOn({ state, name: "callout" })) {
    return;
  }
  state.tokens = buildCalloutsIn({ state, tokens: state.tokens });
};

/** トークンの並びの中の注意書きの引用を部品にした並びを返却する */
const buildCalloutsIn = ({
  state,
  tokens,
}: {
  state: StateCore;
  tokens: Token[];
}): Token[] => {
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (!token) {
      continue;
    }
    const callout =
      token.type === "blockquote_open"
        ? readCallout({ state, tokens, openIndex: index })
        : undefined;
    const closeIndex = callout
      ? findNestedClose({ tokens, openIndex: index })
      : -1;
    if (!callout || closeIndex < 0) {
      out.push(token);
      continue;
    }
    const emptied = removeTitleLine({ tokens, openIndex: index });
    const html = renderCallout({ ...callout, body: SLOT_MARKER });
    const [head = "", tail = ""] = html.split(SLOT_MARKER);
    out.push(ownBlock({ state, html: head, source: token }));
    const body = tokens
      .slice(index + 1, closeIndex)
      .filter((inner) => !emptied.includes(inner));
    out.push(...buildCalloutsIn({ state, tokens: body }));
    out.push(ownBlock({ state, html: tail }));
    index = closeIndex;
  }
  return out;
};
