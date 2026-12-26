import type { StateCore } from "markdown-it";
import { envOf, featureOn, markOf, ownBlock } from "../shared/tokens.syntax.ts";
import { renderToc, type TocHeading } from "./toc.part.ts";

/** `toc` がオンなら、`toc` のマーカーの場所に文書の h2・h3 の目次を配置する。見出しの ID を出さない文書では、マーカーを取り除いて何も出さない */
export const buildToc = (state: StateCore): void => {
  if (!featureOn({ state, name: "toc" })) {
    return;
  }
  if (envOf(state).headingIds === false) {
    state.tokens = state.tokens.filter(
      (token) => markOf(token)?.name !== "toc",
    );
    return;
  }
  const headings = envOf(state).headings.flatMap(
    ({ level, ...heading }): TocHeading[] =>
      level === 2 || level === 3 ? [{ ...heading, level }] : [],
  );
  state.tokens = state.tokens.map((token) => {
    const mark = markOf(token);
    if (mark?.name !== "toc" || mark.closing) {
      return token;
    }
    return ownBlock({ state, html: renderToc({ headings }) });
  });
};
