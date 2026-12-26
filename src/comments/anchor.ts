import type { MdmarkComment, MdmarkCommentDraft } from "./spec.ts";

/** 下書きの `prefix`・`suffix` に取る文字の上限 */
export const CONTEXT_CHARS = 32;

/** コメントを付けない場所: この中の選びにはボタンを出さない */
export const COMMENT_EXCLUDED =
  "input, textarea, pre, code, .mdmark-view-switch, .mdmark-view-board, .mdmark-filter-drawer, .mdmark-comment-mark, .mdmark-comment-popover, .mdmark-comment-add, .mdmark-comment-orphans";

/** 選んだ文字の始まりと終わりが同じ 1 つに入っていればコメントを付けられるブロック */
export const COMMENT_BLOCKS =
  "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote";

/** 箇所を探す本文の文字に数えない場所。マーカーは本文の文字を変えないため、マーカーの中の文字は数える */
const TEXT_EXCLUDED = COMMENT_EXCLUDED.split(", ")
  .filter((selector) => selector !== ".mdmark-comment-mark")
  .join(", ");

/** コメントの箇所にしない場所。操作できる要素の中と画面に表示しないタブ名にマーカーを配置すると、マーカーを個別に操作できない */
const UNMARKABLE = "button, summary, .mdmark-tab-title";

/** 本文の文字の中の範囲 */
type TextRange = { start: number; end: number };

/** 本文の文字と、文字のセクションごとの始まりの位置 */
export type CommentText = {
  /** 文字のセクションをつないだ本文の文字 */
  text: string;
  /** 文字のセクションと、`text` の中の始まりの位置 */
  nodes: Array<{ node: Text; start: number }>;
  /** `text` の中の、箇所にしない範囲 */
  blocked: TextRange[];
};

/** `root` の中の、`TEXT_EXCLUDED` に入らない文字のセクションを順に集め、つないだ文字とセクションごとの始まりの位置を返却する */
export const commentText = (root: HTMLElement): CommentText => {
  const nodes: CommentText["nodes"] = [];
  const blocked: TextRange[] = [];
  let text = "";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const excluded = node.parentElement?.closest(TEXT_EXCLUDED);
    // 除く場所が `root` の外の祖先なら、除かない
    if (excluded && root.contains(excluded)) {
      continue;
    }
    nodes.push({ node: node as Text, start: text.length });
    const start = text.length;
    text += node.textContent ?? "";
    const holder = node.parentElement?.closest(UNMARKABLE);
    if (holder && root.contains(holder)) {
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
  const collected = commentText(root);
  let start = positionOf({
    collected,
    container: range.startContainer,
    offset: range.startOffset,
  });
  let end = positionOf({
    collected,
    container: range.endContainer,
    offset: range.endOffset,
  });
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

/** コメント 1 つの `quote` の始まりの位置を探す。箇所にできる候補のうち、前後の文字を含めて一致する最初の位置、無ければ `quote` が 1 か所だけ一致する位置。見つからなければ `undefined` */
const findStart = ({
  text,
  comment,
  allowed,
}: {
  text: string;
  comment: MdmarkComment;
  /** `quote` の始まりの位置が、箇所にできる候補か */
  allowed: (start: number) => boolean;
}): number | undefined => {
  const { prefix, quote, suffix } = comment;
  const full = occurrences({ text, quote: prefix + quote + suffix })
    .map((position) => position + prefix.length)
    .find(allowed);
  if (full !== undefined) {
    return full;
  }
  const only = occurrences({ text, quote }).filter(allowed);
  return only.length === 1 ? only[0] : undefined;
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

/** コメント 1 つの箇所を探す。`matchIgnore` があれば、除いた本文の文字 `stripped` の中で、コメントから空白と除外する文字を除いて探し、除く前の位置に戻す。除いた `quote` が空か、見つからなければ `undefined` */
const findRange = ({
  text,
  comment,
  match,
  blocked,
}: {
  text: string;
  comment: MdmarkComment;
  blocked: TextRange[];
  match:
    | { ignore: string; stripped: { text: string; positions: number[] } }
    | undefined;
}): { start: number; end: number } | undefined => {
  /** 箇所にしない範囲と 1 文字も重ならないか */
  const isFree = (range: TextRange): boolean =>
    blocked.every(({ start, end }) => range.end <= start || end <= range.start);
  if (match === undefined) {
    const start = findStart({
      text,
      comment,
      allowed: (position) =>
        isFree({ start: position, end: position + comment.quote.length }),
    });
    return start === undefined
      ? undefined
      : { start, end: start + comment.quote.length };
  }
  const { ignore, stripped } = match;
  const strip = (value: string) => stripForMatch({ text: value, ignore }).text;
  const target = {
    ...comment,
    prefix: strip(comment.prefix),
    quote: strip(comment.quote),
    suffix: strip(comment.suffix),
  };
  /** 除いた文字の中の始まりの位置を、除く前の範囲に戻す */
  const rangeAt = (start: number): TextRange => ({
    start: stripped.positions[start] ?? 0,
    end: (stripped.positions[start + target.quote.length - 1] ?? 0) + 1,
  });
  const start =
    target.quote === ""
      ? undefined
      : findStart({
          text: stripped.text,
          comment: target,
          allowed: (position) => isFree(rangeAt(position)),
        });
  return start === undefined ? undefined : rangeAt(start);
};

/** 本文の文字の中で、コメントごとに箇所を探し、同じ箇所のコメントをまとめ、見つからないものを分ける */
export const locateComments = ({
  text,
  comments,
  matchIgnore,
  blocked = [],
}: {
  /** 本文の文字 */
  text: string;
  /** 箇所にしない範囲（`commentText` の `blocked`）。省くと、全ての文字を箇所にできる */
  blocked?: TextRange[] | undefined;
  /** 読み込んだコメント */
  comments: MdmarkComment[];
  /** 比べる前に、空白のほかに除外する文字。省くと除外しない */
  matchIgnore?: string | undefined;
}): { anchors: CommentAnchor[]; orphans: MdmarkComment[] } => {
  const orphans: MdmarkComment[] = [];
  const found = new Map<string, CommentAnchor>();
  const match =
    matchIgnore === undefined
      ? undefined
      : {
          ignore: matchIgnore,
          stripped: stripForMatch({ text, ignore: matchIgnore }),
        };
  for (const comment of comments) {
    const range = findRange({ text, comment, match, blocked });
    if (range === undefined) {
      orphans.push(comment);
      continue;
    }
    const { start, end } = range;
    const key = `${String(start)}:${String(end)}`;
    const anchor = found.get(key);
    if (anchor) {
      anchor.comments.push(comment);
    } else {
      found.set(key, { start, end, comments: [comment] });
    }
  }
  // 始まりの順に並べ、前の箇所と重なる箇所のコメントは見つからないものにする
  const anchors: CommentAnchor[] = [];
  for (const anchor of [...found.values()].sort(
    (...[a, b]) => a.start - b.start,
  )) {
    const previous = anchors.at(-1);
    if (previous && anchor.start < previous.end) {
      orphans.push(...anchor.comments);
    } else {
      anchors.push(anchor);
    }
  }
  return { anchors, orphans };
};
