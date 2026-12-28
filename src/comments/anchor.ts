import type { MdmarkComment, MdmarkCommentDraft } from "./spec.ts";

/** 下書きの `prefix`・`suffix` に取る文字の上限 */
export const CONTEXT_CHARS = 32;

/** 選んだ最初と最後の文字がそれぞれ入っていればコメントを付けられるブロック */
export const COMMENT_BLOCKS =
  "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre";

/** 本文の文字に数えない要素。この中の文字には、コメントを付けられない */
export const TEXT_EXCLUDED =
  "input, textarea, .mdmark-view-switch, .mdmark-view-board, .mdmark-filter-drawer, .mdmark-comment-popover, .mdmark-comment-add, .mdmark-comment-orphans, button, [role='status'], [role='alert'], [aria-live], output, dialog, .mdmark-code-bar, figure.mdmark-diagram, .mdmark-param, svg, [data-mdmark-slot], .mdmark-map, [data-mdmark-mermaid], details.map-collapse > summary, .mdmark-syntax-warning, [data-mdmark-icon-fallback], .mdmark-term-tip, .mdmark-fn-tip, .mdmark-tree-tip, .mdmark-visually-hidden, .mdmark-side-toc, pre.mdmark-raw, [data-mdmark-markdown] > pre, [data-mdmark-raw] > .mdmark-code-preview, .mdmark-table-count, .mdmark-table-pager, .mdmark-table-menu, .mdmark-table-menu-panel, .mdmark-table-settings, .mdmark-table-total, .mdmark-table-empty, .mdmark-copy-panel, .mdmark-diff";

/** 以前の規則で本文の文字に数えない要素。コードの文字を持たないコメントを探すのに使用する。値を変えると、保存済みのコメントが箇所を失う */
export const LEGACY_TEXT_EXCLUDED =
  "input, textarea, pre, code, .mdmark-view-switch, .mdmark-view-board, .mdmark-filter-drawer, .mdmark-comment-popover, .mdmark-comment-add, .mdmark-comment-orphans";

/** 本文の文字に数えるが、コメントの始まりと終わりにせず、マーカーでも包まない要素。操作できる要素の中と画面に表示しないタブ名にマーカーを配置すると、マーカーを個別に操作できない */
const UNMARKABLE = "summary, .mdmark-tab-title";

/** コメントの始まりと終わりにできない要素 */
const NOT_ENDS = `${UNMARKABLE}, ${TEXT_EXCLUDED}`;

/** 本文の文字の中の範囲 */
type TextRange = { start: number; end: number };

/** 本文の文字と、文字のセクションごとの始まりの位置 */
export type CommentText = {
  /** 文字のセクションをつないだ本文の文字 */
  text: string;
  /** 文字のセクションと、`text` の中の始まりの位置 */
  nodes: Array<{ node: Text; start: number }>;
  /** `text` の中の、コメントの始まりと終わりにしない範囲 */
  blocked: TextRange[];
};

/** `selector` に該当する要素の中にあるか。該当する要素が `root` の外の祖先なら、該当しないものとする */
const isWithin = ({
  root,
  node,
  selector,
}: {
  root: HTMLElement;
  node: Node;
  selector: string;
}): boolean => {
  const found = node.parentElement?.closest(selector);
  return found != null && root.contains(found);
};

/** `root` の中の、`excluded` に入らない文字のセクションを順に集め、つないだ文字とセクションごとの始まりの位置を返却する */
export const commentText = ({
  root,
  excluded = TEXT_EXCLUDED,
}: {
  /** 範囲の要素 */
  root: HTMLElement;
  /** 文字を数えない要素のセレクタ（既定 `TEXT_EXCLUDED`） */
  excluded?: string;
}): CommentText => {
  const nodes: CommentText["nodes"] = [];
  const blocked: TextRange[] = [];
  let text = "";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const data = node.textContent ?? "";
    if (data === "" || isWithin({ root, node, selector: excluded })) {
      continue;
    }
    const start = text.length;
    nodes.push({ node: node as Text, start });
    text += data;
    if (isWithin({ root, node, selector: NOT_ENDS })) {
      blocked.push({ start, end: text.length });
    }
  }
  return { text, nodes, blocked };
};

/** 範囲の端（要素の中の位置を含む）を、本文の文字の中の位置にする */
const positionOf = ({
  collected,
  container,
  offset,
}: {
  collected: CommentText;
  container: Node;
  offset: number;
}): number => {
  const hit = collected.nodes.find(({ node }) => node === container);
  if (hit) {
    return hit.start + offset;
  }
  // 要素の中の位置は、その位置より後ろで最初の文字のセクションの始まりにする
  const point = document.createRange();
  point.setStart(container, offset);
  point.collapse(true);
  const after = collected.nodes.find(
    ({ node }) => point.comparePoint(node, 0) > 0,
  );
  return after ? after.start : collected.text.length;
};

/** 範囲の始まりと終わりを、本文の文字の位置で返却する */
export const spanOf = ({
  collected,
  range,
}: {
  /** 本文の文字 */
  collected: CommentText;
  /** 範囲 */
  range: Range;
}): TextRange => ({
  start: positionOf({
    collected,
    container: range.startContainer,
    offset: range.startOffset,
  }),
  end: positionOf({
    collected,
    container: range.endContainer,
    offset: range.endOffset,
  }),
});

/** 本文の文字の中の位置から、今の文字のセクションの範囲を作る。位置が本文の文字の外なら `undefined` */
export const rangeOf = ({
  collected,
  span,
}: {
  /** 本文の文字 */
  collected: CommentText;
  /** 本文の文字の中の位置 */
  span: TextRange;
}): Range | undefined => {
  const first = collected.nodes.find(
    ({ node, start }) =>
      start <= span.start && span.start < start + node.length,
  );
  const last = collected.nodes.find(
    ({ node, start }) => start < span.end && span.end <= start + node.length,
  );
  if (!first || !last) {
    return undefined;
  }
  const range = document.createRange();
  range.setStart(first.node, span.start - first.start);
  range.setEnd(last.node, span.end - last.start);
  return range;
};

/** 選んだ最後のブロックの直後に配置するボタン。次のブロックの先頭までの範囲には、ボタン自体の文字も入る */
const SELECTION_CONTROLS = ".mdmark-comment-add, .mdmark-selection-actions";

/** 利用者が選んだとみなさない文字か（コメントのボタンの文字と、コードブロックの言語の名前など、範囲に入っても選択の色が付かず、コピーもされない文字） */
const isUnselected = (node: Text): boolean => {
  if (!node.parentElement) {
    return false;
  }
  if (node.parentElement.closest(SELECTION_CONTROLS)) {
    return true;
  }
  // WebKit は接頭辞の付いたプロパティのみを持つ
  const style = getComputedStyle(node.parentElement);
  return ["user-select", "-webkit-user-select"].some(
    (name) => style.getPropertyValue(name) === "none",
  );
};

/** 範囲に入る、空白でなく選択できる文字を持つ文字のセクションか */
const hasSelectedText = ({
  node,
  range,
}: {
  node: Text;
  range: Range;
}): boolean => {
  const start = node === range.startContainer ? range.startOffset : 0;
  const end = node === range.endContainer ? range.endOffset : node.length;
  return node.data.slice(start, end).trim() !== "" && !isUnselected(node);
};

/** 要素の中の最後の子孫。子を持たなければそのまま返却する */
const deepestLast = (node: Node): Node => {
  let last = node;
  while (last.lastChild) {
    last = last.lastChild;
  }
  return last;
};

/** 範囲の端から内側へ辿り始めるノードと、そのノードが範囲の内側にあるか。端の後ろに子が無い要素では、最後の子孫から辿る */
const edgeNodeOf = ({
  container,
  offset,
  side,
}: {
  container: Node;
  offset: number;
  side: "start" | "end";
}): { from: Node; isInside: boolean } => {
  const child =
    container instanceof Text ? undefined : container.childNodes[offset];
  return {
    from: child ?? deepestLast(container),
    isInside:
      container instanceof Text || (side === "start") === (child !== undefined),
  };
};

/** 範囲の端から内側へ文字のセクションを辿り、空白でない文字を持つ最初のものを返却する */
const nearestText = ({
  range,
  side,
}: {
  range: Range;
  /** 辿り始める端 */
  side: "start" | "end";
}): Text | undefined => {
  const isStart = side === "start";
  const walker = document.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
  );
  const step = (): Node | null =>
    isStart ? walker.nextNode() : walker.previousNode();
  /** 範囲の反対側の端を過ぎたか */
  const isPast = (node: Text): boolean =>
    isStart
      ? range.comparePoint(node, 0) > 0
      : range.comparePoint(node, node.length) < 0;
  const { from, isInside } = isStart
    ? edgeNodeOf({
        container: range.startContainer,
        offset: range.startOffset,
        side,
      })
    : edgeNodeOf({
        container: range.endContainer,
        offset: range.endOffset,
        side,
      });
  walker.currentNode = from;
  for (
    let node = isInside && from instanceof Text ? from : step();
    node instanceof Text && !isPast(node);
    node = step()
  ) {
    if (hasSelectedText({ node, range })) {
      return node;
    }
  }
  return undefined;
};

/** 選んだ範囲の、空白を除いた最初と最後の文字のセクションを、どちらもコメントを付けられる場合のみ返却する */
export const selectedEnds = ({
  root,
  range,
}: {
  /** 範囲の要素 */
  root: HTMLElement;
  /** 選んだ範囲 */
  range: Range;
}): { first: Text; last: Text } | undefined => {
  const first = nearestText({ range, side: "start" });
  const last = nearestText({ range, side: "end" });
  /** コメントを付けられるブロックの中にあり、始まりと終わりにできない要素に入らないか */
  const isAllowed = (node: Text): boolean =>
    isWithin({ root, node, selector: COMMENT_BLOCKS }) &&
    !isWithin({ root, node, selector: NOT_ENDS });
  return first && last && isAllowed(first) && isAllowed(last)
    ? { first, last }
    : undefined;
};

/** 範囲の文字と、範囲の前後の本文の文字から、コメントの下書きを作る */
export const draftFromRange = ({
  root,
  range,
  body,
}: {
  /** 範囲の要素 */
  root: HTMLElement;
  /** 選んだ範囲 */
  range: Range;
  /** コメントの本文 */
  body: string;
}): MdmarkCommentDraft => {
  const collected = commentText({ root });
  let { start, end } = spanOf({ collected, range });
  // 選んだ文字の前後の空白を落とし、落とした分だけ位置をずらす
  const raw = collected.text.slice(start, end);
  start += raw.length - raw.trimStart().length;
  end -= raw.length - raw.trimEnd().length;
  return {
    quote: collected.text.slice(start, end),
    // 前後の文字の外側の空白（ブロックの間の改行）は落とす
    prefix: collected.text
      .slice(Math.max(0, start - CONTEXT_CHARS), start)
      .trimStart(),
    suffix: collected.text.slice(end, end + CONTEXT_CHARS).trimEnd(),
    body: body.trim(),
  };
};

/** 本文の文字に付ける箇所と、そこに付くコメント */
export type CommentAnchor = {
  /** `text` の中の始まりの位置 */
  start: number;
  /** `text` の中の終わりの位置 */
  end: number;
  /** この箇所に付くコメント（保存の順） */
  comments: MdmarkComment[];
};

/** `quote` が本文に現れる位置を全て返却する */
const occurrences = ({
  text,
  quote,
}: {
  text: string;
  quote: string;
}): number[] => {
  const positions: number[] = [];
  for (
    let found = text.indexOf(quote);
    found >= 0;
    found = text.indexOf(quote, found + 1)
  ) {
    positions.push(found);
  }
  return positions;
};

/** 空白と `ignore` の文字を除いた文字と、除いた文字のコード単位ごとの除く前の位置を返却する */
export const stripForMatch = ({
  ignore,
  text: textOption,
}: {
  /** 除く前の文字 */
  text: string;
  /** 空白のほかに除外する文字 */
  ignore: string;
}): { text: string; positions: number[] } => {
  const ignored = new Set(ignore);
  const positions: number[] = [];
  let text = "";
  let position = 0;
  for (const char of textOption) {
    if (!/\s/u.test(char) && !ignored.has(char)) {
      text += char;
      for (let unit = 0; unit < char.length; unit++) {
        positions.push(position + unit);
      }
    }
    position += char.length;
  }
  return { text, positions };
};

/** コメントの箇所を探す本文の文字。`positions` は、除外した文字の位置から除外する前の位置への対応（除外しなければ持たない） */
type SearchText = {
  collected: CommentText;
  text: string;
  positions?: number[];
};

/** 探す文字の中で、始まりと終わりの文字にコメントを付けられる候補の範囲を、除外する前の位置で返却する */
const candidatesOf = ({
  search: { collected, text, positions },
  target: { prefix, quote, suffix },
}: {
  search: SearchText;
  target: { prefix: string; quote: string; suffix: string };
}): TextRange[] => {
  /** その位置の文字を、始まりか終わりにできるか */
  const isFree = (position: number): boolean =>
    !collected.blocked.some(
      ({ start, end }) => start <= position && position < end,
    );
  return occurrences({ text, quote: prefix + quote + suffix })
    .map((found): TextRange => {
      const start = found + prefix.length;
      const last = start + quote.length - 1;
      return {
        start: positions?.[start] ?? start,
        end: (positions?.[last] ?? last) + 1,
      };
    })
    .filter(({ start, end }) => isFree(start) && isFree(end - 1));
};

/** 以前の規則の文字で見つけた範囲を、本文の文字の位置に変換する。始まりと終わりの文字は、どちらの規則でも数える文字のセクションにある */
const convertRange = ({
  range,
  from,
  to,
}: {
  range: TextRange;
  from: CommentText;
  to: CommentText;
}): TextRange | undefined => {
  /** その位置の文字の、変換した後の位置 */
  const convert = (position: number): number | undefined => {
    const source = from.nodes.find(
      ({ node, start }) => start <= position && position < start + node.length,
    );
    const target = to.nodes.find(({ node }) => node === source?.node);
    return source && target && target.start + position - source.start;
  };
  const start = convert(range.start);
  const last = convert(range.end - 1);
  return start === undefined || last === undefined
    ? undefined
    : { start, end: last + 1 };
};

/** コメント 1 つの箇所を、前後の文字を含めて一致する最初の箇所、選んだ文字が 1 か所のみ一致する箇所の順に、本文の文字・以前の規則の文字の順で探す。見つからなければ `undefined` */
const findRange = ({
  target,
  current,
  legacy,
}: {
  target: { prefix: string; quote: string; suffix: string };
  current: SearchText;
  legacy: SearchText;
}): TextRange | undefined => {
  if (target.quote === "") {
    return undefined;
  }
  const alone = { prefix: "", quote: target.quote, suffix: "" };
  const attempts = [false, true].flatMap((isAlone) =>
    [current, legacy].map((search) => ({ isAlone, search })),
  );
  for (const { isAlone, search } of attempts) {
    const found = candidatesOf({ search, target: isAlone ? alone : target });
    const range = isAlone && found.length !== 1 ? undefined : found[0];
    if (range) {
      return search === current
        ? range
        : convertRange({
            range,
            from: legacy.collected,
            to: current.collected,
          });
    }
  }
  return undefined;
};

/** 本文の文字と以前の規則の文字の中で、コメントごとに箇所を探し、同じ箇所のコメントをまとめ、見つからないものを分ける */
export const locateComments = ({
  current,
  legacy,
  comments,
  matchIgnore,
}: {
  /** 本文の文字 */
  current: CommentText;
  /** 以前の規則の文字（`commentText` に `LEGACY_TEXT_EXCLUDED` を指定した結果） */
  legacy: CommentText;
  /** 読み込んだコメント */
  comments: MdmarkComment[];
  /** 比べる前に、空白のほかに除外する文字。省くと除外しない */
  matchIgnore?: string | undefined;
}): { anchors: CommentAnchor[]; orphans: MdmarkComment[] } => {
  const searchText = (collected: CommentText): SearchText => ({
    collected,
    ...(matchIgnore === undefined
      ? { text: collected.text }
      : stripForMatch({ text: collected.text, ignore: matchIgnore })),
  });
  const strip = (text: string): string =>
    matchIgnore === undefined
      ? text
      : stripForMatch({ text, ignore: matchIgnore }).text;
  const searches = {
    current: searchText(current),
    legacy: searchText(legacy),
  };
  const orphans: MdmarkComment[] = [];
  const found = new Map<string, CommentAnchor>();
  for (const comment of comments) {
    const range = findRange({
      ...searches,
      target: {
        prefix: strip(comment.prefix),
        quote: strip(comment.quote),
        suffix: strip(comment.suffix),
      },
    });
    if (range === undefined) {
      orphans.push(comment);
      continue;
    }
    const key = `${String(range.start)}:${String(range.end)}`;
    const anchor = found.get(key);
    if (anchor) {
      anchor.comments.push(comment);
    } else {
      found.set(key, { ...range, comments: [comment] });
    }
  }
  const anchors = [...found.values()].sort(
    (...[a, b]) => a.start - b.start || a.end - b.end,
  );
  return { anchors, orphans };
};
