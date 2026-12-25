import { focusFirst, isFocusLost } from "../shared/focus-target.interact.ts";
import { nearestKeys } from "../shared/focus-target.logic.ts";
import { COMMENT_BLOCKS } from "./anchor.ts";
import type { MdmarkComment } from "./spec.ts";

/** マーカーと、付いたコメント */
type MarkedComments = ReadonlyMap<HTMLElement, MdmarkComment[]>;

/** フォーカスを記録するために参照する、付けたコメントの状態 */
type CaptureOptions = {
  /** マーカーと、付いたコメント */
  marked: MarkedComments;
  /** 開いている入力欄か吹き出し（`mark` は吹き出しを開いたマーカー） */
  popover?: { element: HTMLElement; mark?: HTMLElement } | undefined;
  /** コメントのボタンと、選んだ箇所のボタンの並び */
  controls: HTMLElement[];
  /** 入力欄を開いた範囲か、今選んでいる範囲 */
  quoted?: Range | undefined;
};

/** 付け直しの前に記録する、マーカーのコメントの並びとフォーカスの場所 */
export type CommentFocusRecord = {
  /** フォーカスを戻すマーカーのコメントの `id`（入力欄とボタンがフォーカスを持つ場合は空の配列） */
  ids: string[];
  /** 全てのマーカーのコメントの `id` を、本文に出る順に重なりなく並べた配列 */
  order: string[];
  /** マーカーか選んだ文字を含むブロック */
  block: HTMLElement | undefined;
};

/** マーカーと付いたコメントを、本文に出る順に並べる */
const inDocumentOrder = (
  marked: MarkedComments,
): Array<[HTMLElement, MdmarkComment[]]> =>
  [...marked].sort((...[[one], [other]]) =>
    one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1,
  );

/** ノードを囲む、コメントを付けられるブロック */
const blockAround = (node: Node | undefined): HTMLElement | undefined =>
  (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(
    COMMENT_BLOCKS,
  ) ?? undefined;

/** フォーカスを持つマーカーか、フォーカスを持つ吹き出しを開いたマーカー。入力欄かボタンがフォーカスを持てば `null`、どれも持たなければ `undefined` */
const focusedMark = ({
  marked,
  popover,
  controls,
}: CaptureOptions): HTMLElement | null | undefined => {
  const active = document.activeElement;
  if (popover?.element.contains(active)) {
    return popover.mark ?? null;
  }
  const mark = [...marked.keys()].find((candidate) => candidate === active);
  const isControl = controls.some((control) => control === active);
  return mark ?? (isControl ? null : undefined);
};

/** 要素をフォーカスできるようにして、スクロールせずにフォーカスを移す */
export const focusBlock = (block: HTMLElement | null | undefined): void => {
  block?.setAttribute("tabindex", "-1");
  block?.focus({ preventScroll: true });
};

/** マーカー・吹き出し・入力欄・ボタンのどれかがフォーカスを持てば、対応するマーカーのコメントかブロックを記録する */
export const captureCommentFocus = (
  options: CaptureOptions,
): CommentFocusRecord | undefined => {
  const { marked, quoted } = options;
  const mark = focusedMark(options);
  if (mark === undefined) {
    return undefined;
  }
  const order = inDocumentOrder(marked).flatMap(([, comments]) =>
    comments.map(({ id }) => id),
  );
  return {
    ids: mark ? (marked.get(mark) ?? []).map(({ id }) => id) : [],
    order: [...new Set(order)],
    block: blockAround(mark ?? quoted?.startContainer),
  };
};

/** 同じコメント、次、前、先頭のマーカーの順に移し、マーカーが無ければブロック、ブロックも無ければ要素へ移す（待つ間に利用者が別の要素へ移していれば何もしない） */
export const restoreCommentFocus = ({
  root,
  marked,
  record: { ids, order, block },
}: {
  root: HTMLElement;
  marked: MarkedComments;
  record: CommentFocusRecord;
}): void => {
  if (!isFocusLost()) {
    return;
  }
  /** コメントの `id` から、本文で最初に出るマーカーへの対応 */
  const markOf = new Map<string, HTMLElement>();
  for (const [mark, comments] of inDocumentOrder(marked)) {
    for (const { id } of comments) {
      if (!markOf.has(id)) {
        markOf.set(id, mark);
      }
    }
  }
  const [key] = ids;
  if (key !== undefined) {
    const nearest = nearestKeys({
      key,
      before: order,
      after: [...markOf.keys()],
    });
    const [first] = markOf.values();
    const targets = [...ids, ...nearest].map((id) => markOf.get(id));
    if (focusFirst([...targets, first])) {
      return;
    }
  }
  focusBlock(block && root.contains(block) ? block : root);
};
