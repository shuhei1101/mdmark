import type { StateCore, Token } from "markdown-it";
import { MARK_TOKEN, type Mark } from "../render/marks.ts";
import type { RenderEnv } from "../render/parser.ts";
import { markOwn } from "./own.logic.ts";

/** 解析の環境を取り出す */
export const envOf = (state: StateCore): RenderEnv => {
  return state.env as RenderEnv;
};

/** 記法の機能がオンか */
export const featureOn = ({
  state,
  name,
}: {
  state: StateCore;
  name: string;
}): boolean => {
  return envOf(state).features[name] === true;
};

/** mdmark が出した要素としてマーカーを付けた HTML を、`html_block` のトークンにする。`source` を指定すると、その `map`（元の行）を写す */
export const ownBlock = ({
  state,
  html,
  source,
}: {
  state: StateCore;
  html: string;
  source?: Token;
}): Token => {
  const token = new state.Token("html_block", "", 0);
  token.block = true;
  if (source?.map) {
    token.map = [...source.map];
  }
  token.content = markOwn({ html, nonce: envOf(state).nonce });
  return token;
};

/** タブの中身の境目: タブの先頭（`start`）・中身の間（`between`）・タブの終わり（`end`） */
export type TabBoundary = "start" | "between" | "end";

/** タブの中身の境目として `ownBlock` に付ける `meta` のキー */
const TAB_BOUNDARY_KEY = "tabBoundary";

/** `ownBlock` と同じ HTML のトークンに、タブの中身の境目の目印を付ける */
export const tabBoundaryBlock = (options: {
  state: StateCore;
  html: string;
  boundary: TabBoundary;
  source?: Token | undefined;
}): Token => {
  const token = ownBlock({
    state: options.state,
    html: options.html,
    source: options.source,
  });
  token.meta = { [TAB_BOUNDARY_KEY]: options.boundary };
  return token;
};

/** タブの中身の境目のトークンなら、その境目を返却する */
export const tabBoundaryOf = (
  token: Token | undefined,
): TabBoundary | undefined => {
  const meta = token?.meta as Record<string, unknown> | null | undefined;
  return token?.type === "html_block"
    ? (meta?.[TAB_BOUNDARY_KEY] as TabBoundary | undefined)
    : undefined;
};

/** マーカーのトークンなら、そのマーカーを返却する */
export const markOf = (token: Token | undefined): Mark | undefined => {
  return token?.type === MARK_TOKEN ? (token.meta as Mark) : undefined;
};

/** `openIndex` のマーカーに対する閉じのマーカーの位置を返却する。無ければ `-1` */
export const findClose = ({
  tokens,
  openIndex,
  name,
}: {
  tokens: Token[];
  openIndex: number;
  name: string;
}): number => {
  const level = tokens[openIndex]?.level;
  for (let index = openIndex + 1; index < tokens.length; index++) {
    const token = tokens[index];
    const mark = markOf(token);
    if (mark?.closing && mark.name === name && token?.level === level) {
      return index;
    }
  }
  return -1;
};

/** `open` に対応する閉じのトークンの位置を、階層で探す */
export const findNestedClose = ({
  tokens,
  openIndex,
}: {
  tokens: Token[];
  openIndex: number;
}): number => {
  const open = tokens[openIndex];
  for (let index = openIndex + 1; index < tokens.length; index++) {
    const token = tokens[index];
    if (
      token?.nesting === -1 &&
      token.level === open?.level &&
      token.type === open?.type.replace("_open", "_close")
    ) {
      return index;
    }
  }
  return -1;
};

/** インライン要素の文字（タグを除いたもの）を集める */
export const textOf = (token: Token): string => {
  return (token.children ?? [])
    .filter((child) => child.type === "text" || child.type === "code_inline")
    .map((child) => child.content)
    .join("");
};
