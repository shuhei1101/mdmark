import type { StateCore, Token } from "markdown-it";
import type { Mark } from "../render/marks.ts";
import { type CollapseMode, readCollapse } from "../shared/collapse.logic.ts";
import { SLOT_MARKER } from "../shared/own.logic.ts";
import { warningBlock } from "../shared/syntax-warning.syntax.ts";
import {
  envOf,
  featureOn,
  findClose,
  markOf,
  ownBlock,
} from "../shared/tokens.syntax.ts";
import {
  COMPARE_MODES,
  type CompareMode,
  renderCompare,
} from "./compare.part.ts";

/** 2 つの文を比べるマーカーの名前 */
const COMPARE_MARK = "compare";

/** 比べる文の数 */
export const COMPARE_TEXT_COUNT = 2;

/** 見せ方の値か */
const isCompareMode = (value: unknown): value is CompareMode =>
  COMPARE_MODES.some((mode) => mode === value);

/** マーカーの設定から既定の見せ方（無ければ `tabs`）と折り畳みの指定を読み込む */
export const readCompareOptions = (
  mark: Mark,
): { mode: CompareMode; collapse: CollapseMode; title?: string } => {
  const { collapse, title } = readCollapse(mark.options);
  const mode = isCompareMode(mark.options.mode) ? mark.options.mode : "tabs";
  return { mode, collapse, ...(title === undefined ? {} : { title }) };
};

/** 範囲（`from` から `to` の前まで）の中で最初に出る見出しの階層の `heading_open` の位置を、文の区切りとして返却する */
export const splitCompareTexts = (options: {
  tokens: Token[];
  from: number;
  to: number;
}): number[] => {
  const { tokens, from, to } = options;
  const positions: number[] = [];
  let first: Token | undefined;
  for (let index = from; index < to; index++) {
    const token = tokens[index];
    if (token?.type !== "heading_open") {
      continue;
    }
    first ??= token;
    if (token.tag === first.tag && token.level === first.level) {
      positions.push(index);
    }
  }
  return positions;
};

/** 見出しの行内のトークンを HTML にした名前（見出しのアンカーは入れない） */
const nameOf = ({
  state,
  inline,
}: {
  state: StateCore;
  inline: Token | undefined;
}): string =>
  inline === undefined
    ? ""
    : state.md.renderer.renderInline(
        (inline.children ?? []).filter(
          (child) =>
            (child.meta satisfies { role?: string } | null)?.role !==
            "heading-anchor",
        ),
        state.md.options,
        state.env,
      );

/** 文ごとの中身の Markdown（見出しの次の行から次の区切りの前の行まで）と開始の行 */
const sourcesOf = (options: {
  state: StateCore;
  tokens: Token[];
  positions: number[];
  end: number | undefined;
}): Array<{ markdown: string; line: number }> | undefined => {
  const { state, tokens, positions, end } = options;
  const lines = state.src.split("\n");
  const sources = positions.map((...[position, index]) => {
    const start = tokens[position]?.map?.[1];
    const next = positions[index + 1];
    const stop =
      next === undefined ? (end ?? lines.length) : tokens[next]?.map?.[0];
    return start === undefined || stop === undefined
      ? undefined
      : { markdown: lines.slice(start, stop).join("\n"), line: start };
  });
  return sources.every((source) => source !== undefined) ? sources : undefined;
};

/** 範囲 1 つを部品のトークンの並びにする。文が 2 つでなければ記載の警告と中身にする */
const compareTokens = ({
  state,
  range,
}: {
  state: StateCore;
  range: { open: Token; mark: Mark; content: Token[]; end: number | undefined };
}): Token[] => {
  const { open, mark, content, end } = range;
  const positions = splitCompareTexts({
    tokens: content,
    from: 0,
    to: content.length,
  });
  if (positions.length !== COMPARE_TEXT_COUNT) {
    return [
      warningBlock({
        state,
        warning: {
          message: `\`<!-- compare -->\` の範囲を見出しで区切った文が ${positions.length} つあります。比べられるのは 2 つの文です。比べる文ごとに見出し（\`### 変更前\`・\`### 変更後\` など）を記載してください。範囲の中身はそのまま描いています。`,
        },
        source: open,
      }),
      ...content,
    ];
  }
  const env = envOf(state);
  const ids = new Set(
    positions.map((position) => content[position]?.attrGet("id")),
  );
  // 文の名前にした見出しは本文の見出しではないので、目次に記載しない
  env.headings = env.headings.filter((heading) => !ids.has(heading.id));
  const sources = sourcesOf({ state, tokens: content, positions, end });
  const pieces = renderCompare({
    names: positions.map((position) =>
      nameOf({ state, inline: content[position + 1] }),
    ),
    texts: positions.map(() => SLOT_MARKER),
    ...(sources === undefined ? {} : { sources }),
    ...readCompareOptions(mark),
  }).split(SLOT_MARKER);
  const out = content.slice(0, positions[0]);
  positions.forEach((...[position, index]) => {
    out.push(
      ownBlock({
        state,
        html: pieces[index] ?? "",
        source: index === 0 ? open : undefined,
      }),
    );
    const next = positions[index + 1] ?? content.length;
    // 区切りの見出しの 3 つのトークンは名前になるので出さない
    out.push(...content.slice(position + 3, next));
  });
  out.push(ownBlock({ state, html: pieces[positions.length] ?? "" }));
  return out;
};

/** 範囲の閉じのマーカーの位置と行。閉じが無ければ文書の終わり */
const closeOf = ({
  tokens,
  openIndex,
}: {
  tokens: Token[];
  openIndex: number;
}): { index: number; line: number | undefined } => {
  const index = findClose({ tokens, openIndex, name: COMPARE_MARK });
  return index < 0
    ? { index: tokens.length, line: undefined }
    : { index, line: tokens[index]?.map?.[0] };
};

/** コアルール。`compare` がオンなら、`compare` の範囲を見出しで 2 つの文に区切って部品にする */
export const buildCompare = (state: StateCore): void => {
  if (!featureOn({ state, name: COMPARE_MARK })) {
    return;
  }
  const tokens = state.tokens;
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const mark = markOf(token);
    if (token === undefined || mark?.name !== COMPARE_MARK || mark.closing) {
      if (token !== undefined) out.push(token);
      continue;
    }
    const close = closeOf({ tokens, openIndex: index });
    out.push(
      ...compareTokens({
        state,
        range: {
          open: token,
          mark,
          content: tokens.slice(index + 1, close.index),
          end: close.line,
        },
      }),
    );
    index = close.index;
  }
  state.tokens = out;
};
