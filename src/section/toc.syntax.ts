import type { StateCore } from "markdown-it";
import { envOf, featureOn, markOf, ownBlock } from "../shared/tokens.syntax.ts";
import { renderToc, type TocHeading } from "./toc.part.ts";

/** `toc` がオンなら、`toc` のマーカーの場所に文書の h2・h3 の目次を配置する */
export const buildToc = (state: StateCore): void => {
  if (!featureOn({ state, name: "toc" })) {
    return;
  }
  const headings = envOf(state)
    .headings.filter((heading) => heading.level === 2 || heading.level === 3)
    .map((heading) => ({ ...heading }) as TocHeading);
  state.tokens = state.tokens.map((token) => {
    const mark = markOf(token);
    if (mark?.name !== "toc" || mark.closing) {
      return token;
    }
    return ownBlock({ state, html: renderToc({ headings }) });
  });
};
