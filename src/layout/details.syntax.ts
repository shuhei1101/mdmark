import type { StateCore, Token } from "markdown-it";
import MarkdownIt from "markdown-it";
import type { MarkOptions } from "../render/mark-options.ts";
import { pairRanges } from "../shared/blocks.syntax.ts";
import { renderCollapsible } from "../shared/collapsible.part.ts";
import { SLOT_MARKER } from "../shared/own.logic.ts";
import {
  unclosedWarning,
  warningBlock,
} from "../shared/syntax-warning.syntax.ts";
import {
  featureOn,
  markOf,
  tabBoundaryBlock,
} from "../shared/tokens.syntax.ts";
import { markDefaults } from "../syntax-definitions.ts";

/** タイトルを行内の Markdown として描く解析器（記法のコアルールを持たない） */
const titleParser = new MarkdownIt();

/** `details` のマーカーの `title` が空の文字か無いときのタイトル。mdmark-style の `blocks.ts` も参照する */
export const DEFAULT_DETAILS_TITLE: string = markDefaults("details").title;

/** マーカーの設定の `title`（空の文字か省くと `DEFAULT_DETAILS_TITLE`）と `open`（省くと既定）を読み込む */
export const readDetailsOptions = (
  options: MarkOptions,
): { title: string; open: boolean } => ({
  title:
    typeof options["title"] === "string" && options["title"] !== ""
      ? options["title"]
      : DEFAULT_DETAILS_TITLE,
  open:
    typeof options["open"] === "boolean"
      ? options["open"]
      : markDefaults("details").open,
});

/** `details` がオンなら、`<!-- details: … -->` 〜 `<!-- /details -->` を開閉する `details` にする。閉じのマーカーが無いときは警告を差し込んで囲まない */
export const buildDetailsRanges = (state: StateCore): void => {
  if (!featureOn({ state, name: "details" })) {
    return;
  }
  const tokens = state.tokens;
  const pairs = pairRanges({ tokens, name: "details" });
  const closes = new Set([...pairs.values()]);
  // 閉じのタグは、タイトルと開閉によらず同じ
  const [, tail = ""] = renderCollapsible({
    title: "",
    open: false,
    body: SLOT_MARKER,
  }).split(SLOT_MARKER);
  const out: Token[] = [];
  for (const [index, token] of tokens.entries()) {
    const mark = markOf(token);
    if (mark?.name !== "details") {
      out.push(token);
      continue;
    }
    if (mark.closing) {
      if (closes.has(index)) {
        out.push(
          tabBoundaryBlock({
            state,
            html: tail,
            boundary: "end",
            source: token,
          }),
        );
      }
      continue;
    }
    if (pairs.get(index) === -1) {
      out.push(warningBlock({ state, warning: unclosedWarning(mark) }));
      continue;
    }
    const { title, open } = readDetailsOptions(mark.options);
    const [head = ""] = renderCollapsible({
      title: titleParser.renderInline(title),
      open,
      body: SLOT_MARKER,
    }).split(SLOT_MARKER);
    out.push(
      tabBoundaryBlock({
        state,
        html: head,
        boundary: "start",
        source: token,
      }),
    );
  }
  state.tokens = out;
};
