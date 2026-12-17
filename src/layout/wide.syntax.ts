import type { StateCore, Token } from "markdown-it";
import type { Mark } from "../render/marks.ts";
import { outermostRanges, pairRanges } from "../shared/blocks.syntax.ts";
import { SLOT_MARKER, splitSlots } from "../shared/own.logic.ts";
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
import { renderWide } from "./wide.part.ts";

/** `wide` がオンなら、`<!-- wide -->`（`closed` で `narrow`）〜 `<!-- /wide -->` を wide の範囲で囲む。`closed` 以外の引数はスキップした引数にする。範囲の中の wide のマーカーは取り除く */
export const buildWideRanges = (state: StateCore): void => {
  if (!featureOn({ state, name: "wide" })) {
    return;
  }
  const tokens = state.tokens;
  const ranges = outermostRanges({
    pairs: pairRanges({ tokens, name: "wide" }),
    length: tokens.length,
  });
  const opens = new Map(ranges.map((range) => [range.open, range.close]));
  const closes = new Set(ranges.map((range) => range.close));
  const out: Token[] = [];
  for (const [index, token] of tokens.entries()) {
    const mark = markOf(token);
    if (mark?.name !== "wide") {
      out.push(token);
    } else if (mark.closing) {
      if (closes.has(index)) {
        out.push(
          tabBoundaryBlock({
            state,
            html: "</div>",
            boundary: "end",
            source: token,
          }),
        );
      }
    } else {
      out.push(
        ...wideOpen({ state, open: { token, mark, close: opens.get(index) } }),
      );
    }
  }
  state.tokens = out;
};

/** wide の開きのマーカーの場所の、範囲の頭（閉じが無ければ記載の警告。範囲の中のマーカーは取り除く） */
const wideOpen = ({
  state,
  open,
}: {
  state: StateCore;
  open: { token: Token; mark: Mark; close: number | undefined };
}): Token[] => {
  const { token, mark, close } = open;
  if (close === undefined) {
    return [];
  }
  if (close === -1) {
    return [warningBlock({ state, warning: unclosedWarning(mark) })];
  }
  const opened =
    typeof mark.options["open"] === "boolean"
      ? mark.options["open"]
      : markDefaults("wide").open;
  const rangeState = opened ? "wide" : "narrow";
  const [head = ""] = splitSlots(
    renderWide({ body: SLOT_MARKER, state: rangeState, toggle: false }),
  );
  return [
    tabBoundaryBlock({ state, html: head, boundary: "start", source: token }),
  ];
};
