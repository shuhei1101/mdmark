import { updateStickyHeights } from "../shared/sticky-heights.interact.ts";
import {
  COMMENT_BLOCKS,
  COMMENT_EXCLUDED,
  commentText,
  draftFromRange,
  locateComments,
} from "./anchor.ts";
import { attachCommentActions, type CommentActions } from "./bubble.ts";
import {
  COMMENT_HINT_ID,
  COMMENT_MESSAGES,
  type DrawCommentBody,
  renderCommentBubble,
  renderCommentButton,
  renderCommentForm,
  renderCommentMark,
  renderCommentOrphans,
  renderSelectionActions,
} from "./comment.part.ts";
import {
  type CommentFocusRecord,
  captureCommentFocus,
  focusBlock,
  restoreCommentFocus,
} from "./comment-focus.interact.ts";
import { attachMarginMarkers } from "./margin.ts";
import { attachOutsidePress } from "./outside-press.ts";
import {
  isComment,
  type MdmarkComment,
  type MdmarkCommentDraft,
  type MdmarkCommentStore,
  type MdmarkSelectionAction,
} from "./spec.ts";

/** 2 つの範囲が同じ始まりと終わりを持つか */
const sameRange = ({ a, b }: { a: Range; b: Range }): boolean =>
  a.startContainer === b.startContainer &&
  a.startOffset === b.startOffset &&
  a.endContainer === b.endContainer &&
  a.endOffset === b.endOffset;

/** `attachComments` の Promise の値 */
export type CommentsController = {
  /** マーカーを削除して文字を元に戻し、配置した要素と受け取りを解除する。2 回目以降は何もしない */
  detach: () => void;
  /** `load` をもう一度呼んでマーカーをもう一度付ける */
  reload: () => Promise<void>;
  /** その `id` のコメントのマーカーへ移って強調する */
  focus: (id: string) => void;
  /** マーカー・吹き出し・入力欄・ボタンのフォーカスの場所を記録する。`detach` より先に呼ぶ */
  captureFocus: () => CommentFocusRecord | undefined;
  /** 記録に対応するマーカーかブロックへフォーカスを戻す */
  restoreFocus: (record: CommentFocusRecord) => void;
};

/** コメントの部品のモジュール（`dist/comments.js`）が export する関数 */
export type CommentsPartModule = {
  /** `mountComments` と `mount` が呼ぶ */
  attachComments: (options: {
    root: HTMLElement;
    store: MdmarkCommentStore;
    docId: string;
    drawBody: DrawCommentBody;
    reveal?: (element: HTMLElement) => void;
    margin?: boolean;
    closeOnEvent?: boolean;
    onQuote?: CommentQuoteHandler;
    matchIgnore?: string;
    selectionActions?: Array<MdmarkSelectionAction & { svg?: string }>;
    onSelectionAction?: SelectionActionHandler;
  }) => Promise<CommentsController>;
};

/** ボタンを押したときに入力欄を開かずに選んだ箇所を受け取る関数 */
export type CommentQuoteHandler = (
  draft: Omit<MdmarkCommentDraft, "body">,
) => void;

/** 選んだ箇所のボタンを押したときに、ボタンの `id` と選んだ箇所を受け取る関数 */
export type SelectionActionHandler = (
  detail: Omit<MdmarkCommentDraft, "body"> & { id: string },
) => void;

/** 入力欄を開いている間の選んだ文字に適用する Custom Highlight の名前（CSS の `::highlight()` と統一する） */
const PENDING_HIGHLIGHT = "mdmark-comment-pending";

/** 記載した本文がある入力欄か、書き換えた編集欄を閉じるときの `window.confirm` の文 */
const DISCARD_MESSAGE = "記載したコメントを捨てて閉じますか？";

/** ボタン・入力欄・吹き出しを箇所から離す幅（px） */
const POPOVER_GAP_PX = 6;

/** ボタン・入力欄・吹き出しを画面の端から離す幅（px） */
const POPOVER_GUTTER_PX = 8;

/** コメントのボタンと選んだ箇所のボタンの並びの間に空ける幅（px。同じ行では横、折り返したときは縦） */
const SELECTION_ACTIONS_GAP_PX = 4;

/** マーカーのスクリーンリーダーの説明の文 */
const HINT_TEXT = "コメントが付いた箇所";

// マーカーの説明を使用している `attachComments` の数。最後の 1 つが削除されたら説明を取り除く
let hintUsers = 0;

// 入力欄と吹き出しの `id` を文書の中で重ならせないための通し番号
let popoverCounter = 0;

/** HTML の文字から要素 1 つを作る */
const elementFrom = (html: string): HTMLElement => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
};

/** 枠を箇所の下に配置し、下に収まらなければ上に配置し、左右は画面の中に収める */
export const placePopover = ({
  element,
  rect,
}: {
  /** 配置する枠 */
  element: HTMLElement;
  /** 箇所の矩形 */
  rect: DOMRect;
}): void => {
  const left = Math.min(
    Math.max(rect.left, POPOVER_GUTTER_PX),
    window.innerWidth - element.offsetWidth - POPOVER_GUTTER_PX,
  );
  const below = rect.bottom + POPOVER_GAP_PX;
  const top =
    below + element.offsetHeight > window.innerHeight - POPOVER_GUTTER_PX
      ? Math.max(
          POPOVER_GUTTER_PX,
          rect.top - element.offsetHeight - POPOVER_GAP_PX,
        )
      : below;
  element.style.left = `${String(left)}px`;
  element.style.top = `${String(top)}px`;
};

/** 開いている入力欄か吹き出し */
type OpenPopover = {
  /** 枠の要素 */
  element: HTMLElement;
  /** 入力欄か吹き出しか */
  kind: "form" | "bubble";
  /** 元の箇所の矩形を返却する（スクロールや幅の変化で付いていくのに使用する） */
  anchor: () => DOMRect;
  /** 開いた元の要素（入力欄はボタン、吹き出しはマーカー） */
  returnTo: HTMLElement;
  /** 閉じた後に、開いた元へフォーカスを戻す */
  returnFocus: () => void;
  /** 入力欄の保存を待っているか */
  saving: boolean;
};

/** 今の選びの範囲と、その範囲にコメントを付けられるブロック。選びが無い・空・付けられないときは無い */
const selectedBlock = (
  root: HTMLElement,
): {
  range?: Range | undefined;
  block?: HTMLElement | undefined;
} => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return {};
  }
  const range = selection.getRangeAt(0);
  if (range.toString().trim() === "") {
    return { range };
  }
  return { range, block: blockOf({ root, range }) };
};

/** 真なら属性に `true` を入れ、偽なら属性を削除する */
const setFlag = ({
  element,
  name,
  on,
}: {
  element: Element | null;
  name: string;
  on: boolean;
}): void => {
  if (on) {
    element?.setAttribute(name, "true");
  } else {
    element?.removeAttribute(name);
  }
};

/** 入力欄の状態を DOM に記載する */
const setFormState = ({
  form,
  state,
}: {
  form: HTMLElement;
  state: "idle" | "saving" | "empty" | "failed";
}): void => {
  const error = form.querySelector<HTMLElement>(".mdmark-comment-error");
  const submit = form.querySelector<HTMLButtonElement>(".is-primary");
  const message = state === "empty" || state === "failed" ? state : undefined;
  if (error) {
    error.hidden = message === undefined;
    const text = error.querySelector("span");
    if (text) {
      text.textContent = message ? COMMENT_MESSAGES[message] : "";
    }
  }
  setFlag({
    element: form.querySelector("textarea"),
    name: "aria-invalid",
    on: message !== undefined,
  });
  if (submit) {
    submit.disabled = state === "saving";
    submit.textContent =
      state === "saving" ? "保存しています…" : "コメントを保存";
  }
  setFlag({ element: form, name: "aria-busy", on: state === "saving" });
};

/** 範囲の端の要素から、同じ 1 つのコメントを付けられるブロックを返却する。付けられなければ `undefined` */
const blockOf = ({
  root,
  range,
}: {
  root: HTMLElement;
  range: Range;
}): HTMLElement | undefined => {
  const closest = (node: Node): HTMLElement | null =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
      COMMENT_BLOCKS,
    ) ?? null;
  const start = closest(range.startContainer);
  const end = closest(range.endContainer);
  if (!start || start !== end || !root.contains(start)) {
    return undefined;
  }
  const excluded = (node: Node): boolean => {
    const found = (
      node instanceof Element ? node : node.parentElement
    )?.closest(COMMENT_EXCLUDED);
    return found != null && root.contains(found);
  };
  if (excluded(range.startContainer) || excluded(range.endContainer)) {
    return undefined;
  }
  return start;
};

/** 選んだ箇所のボタンの並びの操作。指定が無いときの操作は何もしない */
type SelectionActionRow = {
  /** 並びを出すか隠す */
  setHidden: (hidden: boolean) => void;
  /** 並びの中のボタンにフォーカスがあるか */
  focused: () => boolean;
  /** 並びのボタン */
  buttons: () => HTMLElement[];
  /** 並びをコメントのボタンの直後に配置する（Tab の順をボタンの直後にする） */
  insertAfter: (button: HTMLElement) => void;
  /** 並びをコメントのボタンの右か下に配置する */
  place: (button: HTMLElement) => void;
  /** 並びのボタンの押下と、並びからフォーカスが出たことを受け取る */
  listen: (handlers: {
    onAction: (id: string) => void;
    onFocusOut: () => void;
  }) => void;
  /** 並びを取り除く */
  remove: () => void;
};

/** 指定が無いときの選んだ箇所のボタンの並びの操作 */
const NO_SELECTION_ACTION_ROW: SelectionActionRow = {
  setHidden: () => {},
  focused: () => false,
  buttons: () => [],
  insertAfter: () => {},
  place: () => {},
  listen: () => {},
  remove: () => {},
};

/** 選んだ箇所のボタンの並びの 1 行の幅（ボタンの幅とボタンどうしの間の合計） */
const actionLineWidth = (row: HTMLElement): number => {
  const buttons = [...row.children] as HTMLElement[];
  const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
  return (
    buttons.reduce((...[sum, button]) => sum + button.offsetWidth, 0) +
    gap * Math.max(buttons.length - 1, 0)
  );
};

/** 並びを、1 行に収まればコメントのボタンの右（右端を超える分はボタンとまとめて左へずらす）、収まらなければボタンの下に折り返して配置する */
const placeSelectionActions = ({
  row,
  button,
}: {
  row: HTMLElement;
  button: HTMLElement;
}): void => {
  const lineWidth = actionLineWidth(row);
  const buttonWidth = button.offsetWidth;
  const top = Number.parseFloat(button.style.top) || 0;
  if (
    buttonWidth + SELECTION_ACTIONS_GAP_PX + lineWidth >
    window.innerWidth - POPOVER_GUTTER_PX * 2
  ) {
    row.setAttribute("data-wrapped", "");
    row.style.left = `${String(POPOVER_GUTTER_PX)}px`;
    row.style.top = `${String(top + button.offsetHeight + SELECTION_ACTIONS_GAP_PX)}px`;
    return;
  }
  row.removeAttribute("data-wrapped");
  const left = Math.max(
    POPOVER_GUTTER_PX,
    Math.min(
      Number.parseFloat(button.style.left) || 0,
      window.innerWidth -
        POPOVER_GUTTER_PX -
        lineWidth -
        SELECTION_ACTIONS_GAP_PX -
        buttonWidth,
    ),
  );
  button.style.left = `${String(left)}px`;
  row.style.left = `${String(left + buttonWidth + SELECTION_ACTIONS_GAP_PX)}px`;
  row.style.top = `${String(top)}px`;
};

/** 選んだ箇所のボタンの並びを作り、その操作を返却する。指定が無いか空なら何もしない操作を返却する */
const createSelectionActionRow = (
  actions: Array<MdmarkSelectionAction & { svg?: string }> | undefined,
): SelectionActionRow => {
  if (actions === undefined || actions.length === 0) {
    return NO_SELECTION_ACTION_ROW;
  }
  const row = elementFrom(renderSelectionActions({ actions }));
  row.hidden = true;
  return {
    setHidden: (hidden) => {
      row.hidden = hidden;
    },
    focused: () => row.contains(document.activeElement),
    buttons: () => [...row.querySelectorAll<HTMLElement>("button")],
    insertAfter: (button) => {
      button.after(row);
    },
    place: (button) => {
      placeSelectionActions({ row, button });
    },
    listen: ({ onAction, onFocusOut }) => {
      row.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const id = target
          ?.closest("button.mdmark-selection-action")
          ?.getAttribute("data-action-id");
        if (typeof id === "string") {
          onAction(id);
        }
      });
      row.addEventListener("focusout", onFocusOut);
    },
    remove: () => {
      row.remove();
    },
  };
};

/** 読み込んだコメントにマーカーを付け、文字の選び・ボタン・入力欄・吹き出しの操作を付け、削除する関数を返却する */
export const attachComments = async ({
  root,
  store,
  docId,
  drawBody,
  reveal,
  margin = false,
  closeOnEvent = false,
  onQuote,
  matchIgnore,
  selectionActions,
  onSelectionAction,
}: {
  /** 範囲の要素 */
  root: HTMLElement;
  /** 読み込みと保存の関数 */
  store: MdmarkCommentStore;
  /** 対象の ID */
  docId: string;
  /** 本文を描く関数 */
  drawBody: DrawCommentBody;
  /** マーカーを囲む閉じたセクションと行の詳細を開く */
  reveal?: (element: HTMLElement) => void;
  /** 余白のマーカーを配置するか（既定 `false`） */
  margin?: boolean;
  /** 保存・修正・削除の関数の戻り値を待たずに閉じ、表示を変えないか（既定 `false`。コメントのカスタム要素だけが `true` を指定する） */
  closeOnEvent?: boolean;
  /** ボタンを押したときに入力欄を開かずに選んだ箇所を受け取る（`externalForm` のコメントのカスタム要素だけが指定する） */
  onQuote?: CommentQuoteHandler;
  /** 箇所を探す前に、空白のほかに除外する文字。省くと除外しない */
  matchIgnore?: string;
  /** コメントのボタンの直後に並べる選んだ箇所のボタン（`svg` は探したアイコン。コメントのカスタム要素だけが指定する） */
  selectionActions?: Array<MdmarkSelectionAction & { svg?: string }>;
  /** 選んだ箇所のボタンを押したときに、ボタンの `id` と選んだ箇所を受け取る */
  onSelectionAction?: SelectionActionHandler | undefined;
}): Promise<CommentsController> => {
  /** 保存の関数を呼び、保存できたコメントを返却する。保存できなければエラーを出して `undefined` */
  const saveComment = async ({
    range,
    body,
  }: {
    range: Range;
    body: string;
  }): Promise<MdmarkComment | undefined> => {
    try {
      const saved: unknown = await store.save({
        docId,
        comment: draftFromRange({ root, range, body }),
      });
      if (!isComment(saved)) {
        throw new Error("save が返却した値がコメントの構造に合いません");
      }
      return saved;
    } catch (error) {
      console.error("[mdmark] コメントを保存できません", "save", docId, error);
      return undefined;
    }
  };
  /** キャンセルか Esc で入力欄を閉じ、ボタンへフォーカスを戻す。捨てないと回答したときは残す */
  const cancelForm = (): void => {
    if (!closeForm(false)) {
      return;
    }
    setButtonsHidden(false);
    if (pending) {
      placeButton(pending.getBoundingClientRect());
    }
    addButton.focus();
  };

  // ─── 修正と削除の反映 ───
  /** 修正できたコメントの本文を、記録したコメントとマーカーに付いたコメントで書き換える */
  const onUpdated = ({ id, body }: { id: string; body: string }): void => {
    const replace = (comment: MdmarkComment): MdmarkComment =>
      comment.id === id ? { ...comment, body } : comment;
    comments = comments.map(replace);
    for (const [mark, list] of marked) {
      marked.set(mark, list.map(replace));
    }
  };
  /** 削除できたコメントを除き、コメントが残らないマーカーは削除する。同じマーカーにコメントが残るかを返却する */
  const onRemoved = (id: string): boolean => {
    comments = comments.filter((comment) => comment.id !== id);
    let remains = true;
    for (const [mark, list] of [...marked]) {
      if (!list.some((comment) => comment.id === id)) {
        continue;
      }
      const rest = list.filter((comment) => comment.id !== id);
      if (rest.length > 0) {
        marked.set(mark, rest);
        continue;
      }
      // 開いている吹き出しのマーカーなら閉じ、フォーカスを移す先のブロックを記録してからマーカーを削除する
      remains = false;
      const wasOpen = open?.kind === "bubble" && open.returnTo === mark;
      if (wasOpen) {
        closeBubble(false);
      }
      const block = mark.parentElement?.closest<HTMLElement>(COMMENT_BLOCKS);
      marked.delete(mark);
      mark.replaceWith(...mark.childNodes);
      if (wasOpen) focusBlock(block);
    }
    root.normalize();
    return remains;
  };
  /** ボタンと並びを隠し、選んだ範囲を `quoted` に記録して箇所を返却する。隠した後の続けた押下では `undefined` */
  const takeQuote = (): Omit<MdmarkCommentDraft, "body"> | undefined => {
    if (!pending || addButton.hidden) {
      return undefined;
    }
    setButtonsHidden(true);
    quoted = pending;
    const { quote, prefix, suffix } = draftFromRange({
      root,
      range: pending,
      body: "",
    });
    return { quote, prefix, suffix };
  };
  let destroyed = false;
  let comments: MdmarkComment[] = [];
  // マーカー → そのマーカーに付いたコメント
  const marked = new Map<HTMLElement, MdmarkComment[]>();
  let open: OpenPopover | undefined;
  // 開いている吹き出しの修正と削除の操作
  let actions: CommentActions | undefined;
  let pending: Range | undefined;
  // onQuote に渡した範囲。同じ範囲を選んでいる間はボタンを出し直さない
  let quoted: Range | undefined;
  let frame = 0;
  // 再読み込みの番号。後から再読み込みしたら前の再読み込みの結果を捨てる
  let reloadCount = 0;

  // ─── 読み込み ───
  try {
    const loaded: unknown = await store.load({ docId });
    if (Array.isArray(loaded) && loaded.every(isComment)) {
      comments = loaded;
    } else {
      console.error("[mdmark] コメントを読み込めません", "load", docId, loaded);
    }
  } catch (error) {
    console.error("[mdmark] コメントを読み込めません", "load", docId, error);
  }

  // ─── スクリーンリーダーの説明 ───
  hintUsers += 1;
  if (document.getElementById(COMMENT_HINT_ID) === null) {
    const hint = document.createElement("span");
    hint.id = COMMENT_HINT_ID;
    hint.hidden = true;
    hint.textContent = HINT_TEXT;
    document.body.append(hint);
  }

  // ─── マーカー ───
  /** 付けたマーカーを削除して中の文字のセクションに戻し、箇所が見つからないコメントの一覧を取り除く */
  const clearMarks = (): void => {
    for (const mark of marked.keys()) {
      mark.replaceWith(...mark.childNodes);
    }
    marked.clear();
    root.querySelector(":scope > .mdmark-comment-orphans")?.remove();
    root.normalize();
  };
  /** 文字のセクションの `start`〜`end` をマーカーで包む */
  const wrap = ({
    node,
    start,
    end,
  }: {
    node: Text;
    start: number;
    end: number;
  }): HTMLElement => {
    let target = node;
    if (end < target.length) {
      target.splitText(end);
    }
    if (start > 0) {
      target = target.splitText(start);
    }
    const mark = elementFrom(renderCommentMark({ text: "" }));
    mark.textContent = "";
    target.replaceWith(mark);
    mark.append(target);
    return mark;
  };
  /** 読み込んだコメントの箇所を探してマーカーをもう一度付け、見つからないものを末尾の一覧に出す */
  const applyMarks = (): void => {
    clearMarks();
    const { text, nodes, blocked } = commentText(root);
    const { anchors, orphans } = locateComments({
      text,
      comments,
      matchIgnore,
      blocked,
    });
    // 文字のセクションの位置がずれないよう、後ろの箇所から包む
    for (const anchor of [...anchors].reverse()) {
      for (const { node, start } of [...nodes].reverse()) {
        const from = Math.max(anchor.start, start) - start;
        const to = Math.min(anchor.end, start + node.length) - start;
        if (from < to) {
          marked.set(wrap({ node, start: from, end: to }), anchor.comments);
        }
      }
    }
    popoverCounter += 1;
    const list = renderCommentOrphans({
      comments: orphans,
      id: `mdmark-comment-orphans-${String(popoverCounter)}`,
      drawBody,
    });
    if (list) {
      root.append(elementFrom(list));
    }
  };
  applyMarks();

  // ─── ボタン ───
  const addButton = elementFrom(renderCommentButton());
  addButton.hidden = true;
  const actionRow = createSelectionActionRow(selectionActions);
  /** コメントのボタンと選んだ箇所のボタンの並びを、まとめて出すか隠す */
  const setButtonsHidden = (hidden: boolean): void => {
    addButton.hidden = hidden;
    actionRow.setHidden(hidden);
  };
  /** コメントのボタンか選んだ箇所のボタンにフォーカスがあるか */
  const buttonsFocused = (): boolean =>
    document.activeElement === addButton || actionRow.focused();
  /** ボタンの位置を、選んだ文字の終わりの下（収まらなければ上）にし、選んだ箇所のボタンの並びを続けて配置する */
  const placeButton = (rect: DOMRect): void => {
    const left = Math.min(
      Math.max(rect.right - addButton.offsetWidth, POPOVER_GUTTER_PX),
      window.innerWidth - addButton.offsetWidth - POPOVER_GUTTER_PX,
    );
    const below = rect.bottom + POPOVER_GAP_PX;
    addButton.style.left = `${String(left)}px`;
    addButton.style.top = `${String(
      below + addButton.offsetHeight > window.innerHeight - POPOVER_GUTTER_PX
        ? rect.top - addButton.offsetHeight - POPOVER_GAP_PX
        : below,
    )}px`;
    actionRow.place(addButton);
  };
  /** 選びが変わらないまま、ボタンか選んだ箇所のボタンにフォーカスがあるか（付け直すとフォーカスが外れる） */
  const focusedOnSameRange = (range: Range): boolean =>
    pending !== undefined &&
    sameRange({ a: pending, b: range }) &&
    buttonsFocused();
  /** ボタンを付け直さずに済む選びか（選んだ箇所を送信した後の同じ選び・フォーカスを持つ同じ選び） */
  const keepsButtons = (range: Range): boolean =>
    (quoted !== undefined && sameRange({ a: quoted, b: range })) ||
    focusedOnSameRange(range);
  /** 選びに合わせてボタンを出し入れする。ボタンは選んだ文字のブロックの直後（表のセルのときはセルを含む表の直後）に配置し、Tab で届くようにする */
  const syncButton = (): void => {
    frame = 0;
    if (destroyed || open) {
      return;
    }
    const { range, block } = selectedBlock(root);
    if (!range || !block) {
      quoted = undefined;
      // ボタンか選んだ箇所のボタンにフォーカスがあるうちは隠さない
      if (!buttonsFocused()) {
        setButtonsHidden(true);
      }
      return;
    }
    if (keepsButtons(range)) {
      return;
    }
    quoted = undefined;
    pending = range.cloneRange();
    // 表のセルのときは、ボタンが行の子にならないよう表の直後に配置する
    const table = block.matches("td, th") ? block.closest("table") : null;
    (table ?? block).after(addButton);
    actionRow.insertAfter(addButton);
    setButtonsHidden(false);
    placeButton(range.getBoundingClientRect());
  };
  /** 選びの変わりを 1 フレームにまとめて受ける */
  const scheduleSync = (): void => {
    if (frame === 0) {
      frame = requestAnimationFrame(syncButton);
    }
  };

  // ─── 入力欄と吹き出しの閉じ方 ───
  /** 記載した本文を破棄してよいかを確認する */
  const confirmDiscard = (): boolean => window.confirm(DISCARD_MESSAGE);
  /** 開いている入力欄か吹き出しの状態（保存・修正・削除を待つ間・記載した本文がある・どちらでもない） */
  const openState = (): ReturnType<CommentActions["state"]> => {
    if (open?.kind !== "form") return actions?.state() ?? "clean";
    if (open.saving) return "busy";
    const body = open.element.querySelector("textarea")?.value.trim() ?? "";
    return body === "" ? "clean" : "dirty";
  };
  /** 入力欄か吹き出しを閉じてよいか。記載した本文を破棄しないなら、本文の欄へフォーカスを移す */
  const canLeave = (): boolean => {
    if (open?.kind !== "form") return actions?.canLeave() ?? true;
    const state = openState();
    if (state !== "dirty") return state === "clean";
    if (confirmDiscard()) return true;
    open.element.querySelector("textarea")?.focus();
    return false;
  };
  /** 入力欄を閉じる。`force` が偽なら、閉じてよいかを確認してから閉じる。閉じたら真を返却する */
  const closeForm = (force: boolean): boolean => {
    if (open?.kind !== "form") {
      return true;
    }
    if (!force && !canLeave()) {
      return false;
    }
    open.element.remove();
    open = undefined;
    if ("highlights" in CSS) {
      CSS.highlights.delete(PENDING_HIGHLIGHT);
    }
    return true;
  };
  /** 吹き出しを閉じる。`returnFocus` が真なら開いた元へフォーカスを戻す */
  const closeBubble = (returnFocus: boolean): void => {
    if (open?.kind !== "bubble") {
      return;
    }
    const { element, returnTo, returnFocus: focusOrigin } = open;
    element.remove();
    returnTo.setAttribute("aria-expanded", "false");
    open = undefined;
    actions = undefined;
    if (returnFocus) {
      focusOrigin();
    }
  };

  // ─── 入力欄 ───
  /** 入力欄の本文を返却する。空なら空の通知を出して本文の欄へフォーカスを移し、`undefined` を返却する */
  const filledBody = ({
    form,
    range,
  }: {
    form: HTMLElement;
    range: Range;
  }): string | undefined => {
    const field = form.querySelector("textarea");
    const body = field?.value.trim() ?? "";
    if (body !== "") {
      return body;
    }
    setFormState({ form, state: "empty" });
    placePopover({ element: form, rect: range.getBoundingClientRect() });
    field?.focus();
    return undefined;
  };
  /** 保存の関数を呼び、戻り値を待たずに入力欄を閉じる（表示はアプリが指定し直したコメントで変える） */
  const sendDraft = ({ range, body }: { range: Range; body: string }): void => {
    void store
      .save({ docId, comment: draftFromRange({ root, range, body }) })
      .catch((error: unknown) => {
        console.error(
          "[mdmark] コメントを保存できません",
          "save",
          docId,
          error,
        );
      });
    closeForm(true);
    window.getSelection()?.removeAllRanges();
    setButtonsHidden(true);
  };
  /** 保存の関数を呼び、保存できたら入力欄を閉じて選んだ箇所にマーカーを付ける */
  const save = async ({
    form,
    range,
  }: {
    form: HTMLElement;
    range: Range;
  }): Promise<void> => {
    const field = form.querySelector("textarea");
    const body = filledBody({ form, range });
    if (body === undefined) {
      return;
    }
    if (closeOnEvent) {
      sendDraft({ range, body });
      return;
    }
    setFormState({ form, state: "saving" });
    if (open) open.saving = true;
    const saved = await saveComment({ range, body });
    if (destroyed) {
      return;
    }
    if (open) open.saving = false;
    if (saved === undefined) {
      setFormState({ form, state: "failed" });
      placePopover({ element: form, rect: range.getBoundingClientRect() });
      field?.focus();
      return;
    }
    closeForm(true);
    window.getSelection()?.removeAllRanges();
    setButtonsHidden(true);
    comments = [...comments, saved];
    applyMarks();
    markWith(saved.id)?.focus();
  };
  /** 選んだ範囲の下に入力欄を開く */
  const openForm = (range: Range): void => {
    if (open) {
      return;
    }
    popoverCounter += 1;
    const quote = range.toString().trim();
    const form = elementFrom(
      renderCommentForm({
        quote,
        id: `mdmark-comment-form-${String(popoverCounter)}`,
      }),
    );
    document.body.append(form);
    open = {
      element: form,
      kind: "form",
      anchor: () => range.getBoundingClientRect(),
      returnTo: addButton,
      returnFocus: () => {
        addButton.focus();
      },
      saving: false,
    };
    placePopover({ element: form, rect: range.getBoundingClientRect() });
    setButtonsHidden(true);
    // 選びが入力欄へ移って消えても、選んだ箇所に色を残す。Custom Highlight API の無いブラウザでは色を残さない
    if ("highlights" in CSS && typeof Highlight !== "undefined") {
      CSS.highlights.set(PENDING_HIGHLIGHT, new Highlight(range));
    }
    form.querySelector("textarea")?.focus();
    form
      .querySelector('[data-action="cancel"]')
      ?.addEventListener("click", () => {
        cancelForm();
      });
    form.querySelector("form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      void save({ form, range });
    });
  };

  // ─── 吹き出し ───
  /** マーカーに付いたコメントの吹き出しの要素を作る */
  const renderBubble = ({
    mark,
    can,
  }: {
    mark: HTMLElement;
    can: { canEdit: boolean; canRemove: boolean };
  }): HTMLElement => {
    const list = marked.get(mark) ?? [];
    return elementFrom(
      renderCommentBubble({
        quote: list[0]?.quote ?? mark.textContent,
        bodies: list.map((comment) => comment.body),
        drawBody,
        ids: list.map((comment) => comment.id),
        ...can,
      }),
    );
  };
  /** マーカーの下に、付いたコメントの吹き出しを開く */
  const openBubble = (mark: HTMLElement): void => {
    if (!canLeave()) {
      return;
    }
    closeForm(true);
    closeBubble(false);
    const canEdit = typeof store.update === "function";
    const canRemove = typeof store.remove === "function";
    const bubble = renderBubble({ mark, can: { canEdit, canRemove } });
    document.body.append(bubble);
    open = {
      element: bubble,
      kind: "bubble",
      anchor: () => mark.getBoundingClientRect(),
      returnTo: mark,
      returnFocus: () => {
        mark.focus();
      },
      saving: false,
    };
    mark.setAttribute("aria-expanded", "true");
    placePopover({ element: bubble, rect: mark.getBoundingClientRect() });
    bubble
      .querySelector(".mdmark-comment-close")
      ?.addEventListener("click", () => {
        if (canLeave()) closeBubble(true);
      });
    if (canEdit || canRemove) {
      actions = attachCommentActions({
        bubble,
        comments: marked.get(mark) ?? [],
        drawBody,
        store,
        docId,
        isActive: () => !destroyed,
        onUpdated,
        onRemoved,
        confirmDiscard,
        onEmpty: () => {
          closeBubble(true);
        },
        closeOnEvent,
      });
    }
    bubble.focus();
  };

  // ─── 受け取り ───
  const markOf = (event: Event): HTMLElement | undefined => {
    const target = event.target;
    const mark =
      target instanceof Element
        ? target.closest<HTMLElement>("mark.mdmark-comment-mark")
        : null;
    return mark && marked.has(mark) ? mark : undefined;
  };
  const onClick = (event: Event): void => {
    const mark = markOf(event);
    if (mark) {
      openBubble(mark);
    }
  };
  const onKeyDownMark = (event: KeyboardEvent): void => {
    const mark = markOf(event);
    if (mark && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openBubble(mark);
    }
  };
  /** Esc: 開いている入力欄か吹き出しを閉じ、開いた元へフォーカスを戻す */
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !open) {
      return;
    }
    if (open.kind === "form") {
      cancelForm();
    } else if (!actions?.cancel()) {
      closeBubble(true);
    }
  };
  /** スクロールと幅の変化: 開いている枠を元の箇所に付いていかせる */
  const onFollow = (): void => {
    if (open) {
      placePopover({ element: open.element, rect: open.anchor() });
    } else {
      scheduleSync();
    }
  };
  const onButtonClick = (): void => {
    if (!pending) {
      return;
    }
    if (onQuote) {
      const draft = takeQuote();
      if (draft) {
        onQuote(draft);
      }
      return;
    }
    openForm(pending);
  };
  /** 選んだ箇所のボタンの押下（Enter・Space を含む）で、押したボタンの `id` と選んだ箇所を 1 回だけ通知する */
  const onAction = (id: string): void => {
    const draft = takeQuote();
    if (draft) {
      onSelectionAction?.({ id, ...draft });
    }
  };
  addButton.addEventListener("click", onButtonClick);
  addButton.addEventListener("focusout", scheduleSync);
  actionRow.listen({ onAction, onFocusOut: scheduleSync });
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKeyDownMark);
  document.addEventListener("selectionchange", scheduleSync);
  document.addEventListener("keydown", onKeyDown);
  const detachOutsidePress = attachOutsidePress({
    current: () => {
      if (!open) return undefined;
      const { element, kind, returnTo } = open;
      return {
        element,
        state: openState(),
        contains: (node) =>
          element.contains(node) ||
          (kind === "bubble" && returnTo.contains(node)),
      };
    },
    close: () => {
      closeForm(true);
      closeBubble(false);
    },
    confirmLeave: canLeave,
  });
  document.addEventListener("scroll", onFollow, true);
  window.addEventListener("resize", onFollow);
  const detachMargin =
    margin && root.matches("div.mdmark-content")
      ? attachMarginMarkers({ content: root })
      : undefined;

  // ─── 再読み込みとマーカーへ移る ───
  /** `load` をもう一度呼び、読み込めたらマーカーと一覧をもう一度付ける。読み込めなければマーカーを残して reject する */
  const reload = async (): Promise<void> => {
    reloadCount += 1;
    const count = reloadCount;
    let loaded: unknown;
    try {
      loaded = await store.load({ docId });
    } catch (error) {
      if (destroyed || count !== reloadCount) {
        return;
      }
      console.error("[mdmark] コメントを読み込めません", "load", docId, error);
      throw error;
    }
    if (destroyed || count !== reloadCount) {
      return;
    }
    if (!Array.isArray(loaded) || !loaded.every(isComment)) {
      console.error("[mdmark] コメントを読み込めません", "load", docId, loaded);
      throw new TypeError(
        "load が返却した値がコメントの配列の構造に合いません",
      );
    }
    comments = loaded;
    if (openState() === "clean") closeBubble(false);
    // マーカーを付け直す前に、残す吹き出しのコメントとブロックを記録する
    const kept = keptBubble();
    applyMarks();
    if (kept) rebindBubble(kept);
  };
  /** 再読み込みで残す吹き出しの、コメントの `id`（開いているコメントが先）・マーカーを含むブロック・今の位置 */
  const keptBubble = ():
    | {
        bubble: OpenPopover;
        ids: string[];
        block: HTMLElement | null;
        rect: DOMRect;
      }
    | undefined => {
    if (open?.kind !== "bubble") return undefined;
    const { element, returnTo, anchor } = open;
    const items = [
      ...element.querySelectorAll<HTMLElement>("li[data-comment-id]"),
    ];
    const editing = items.filter(
      (item) =>
        item.querySelector("textarea, .mdmark-comment-confirm") !== null,
    );
    return {
      bubble: open,
      ids: [...editing, ...items].map(
        (item) => item.dataset["commentId"] ?? "",
      ),
      block:
        returnTo.parentElement?.closest<HTMLElement>(COMMENT_BLOCKS) ?? null,
      rect: anchor(),
    };
  };
  /** 残した吹き出しを、付け直したマーカーに対応付ける。マーカーが無ければ今の位置に留め、閉じた後はマーカーを含んでいたブロックへフォーカスを移す */
  const rebindBubble = ({
    bubble,
    ids,
    block,
    rect,
  }: NonNullable<ReturnType<typeof keptBubble>>): void => {
    const mark = ids
      .map((id) => markWith(id))
      .find((found) => found !== undefined);
    if (!mark) {
      bubble.anchor = () => rect;
      bubble.returnFocus = () => {
        focusBlock(block);
      };
      // 箇所が見つからないだけのコメントは、編集を続けて保存できるように残す
      actions?.sync(comments.filter(({ id }) => ids.includes(id)));
      return;
    }
    mark.setAttribute("aria-expanded", "true");
    bubble.anchor = () => mark.getBoundingClientRect();
    bubble.returnTo = mark;
    bubble.returnFocus = () => {
      mark.focus();
    };
    actions?.sync(marked.get(mark) ?? []);
    placePopover({ element: bubble.element, rect: bubble.anchor() });
  };
  /** その `id` のコメントを持つ最初のマーカー */
  const markWith = (id: string): HTMLElement | undefined =>
    [...marked].find(([, list]) =>
      list.some((comment) => comment.id === id),
    )?.[0];
  /** その `id` のコメントのマーカーを開いて見せ、フォーカスを移して強調する */
  const focus = (id: string): void => {
    if (destroyed) {
      return;
    }
    const targets = [...marked]
      .filter(([, list]) => list.some((comment) => comment.id === id))
      .map(([mark]) => mark);
    const first = targets[0];
    if (!first) {
      return;
    }
    for (const mark of marked.keys()) {
      mark.removeAttribute("data-focused");
    }
    reveal?.(first);
    first.focus({ preventScroll: true });
    updateStickyHeights(first);
    first.scrollIntoView({ block: "nearest" });
    for (const mark of targets) {
      mark.setAttribute("data-focused", "");
    }
  };

  /** マーカー・開いている入力欄か吹き出し・ボタンのフォーカスの場所を記録する */
  const captureFocus = (): CommentFocusRecord | undefined =>
    captureCommentFocus({
      marked,
      popover: open && {
        element: open.element,
        ...(open.kind === "bubble" ? { mark: open.returnTo } : {}),
      },
      controls: [addButton, ...actionRow.buttons()],
      quoted: pending,
    });
  /** 記録に対応する、今のマーカーかブロックへフォーカスを戻す */
  const restoreFocus = (record: CommentFocusRecord): void => {
    restoreCommentFocus({ root, marked, record });
  };

  /** 受け取りを解除し、配置した要素とマーカーを取り除く */
  const detach = (): void => {
    if (destroyed) {
      return;
    }
    destroyed = true;
    cancelAnimationFrame(frame);
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKeyDownMark);
    document.removeEventListener("selectionchange", scheduleSync);
    document.removeEventListener("keydown", onKeyDown);
    detachOutsidePress();
    document.removeEventListener("scroll", onFollow, true);
    window.removeEventListener("resize", onFollow);
    detachMargin?.();
    open?.element.remove();
    open = undefined;
    if ("highlights" in CSS) {
      CSS.highlights.delete(PENDING_HIGHLIGHT);
    }
    addButton.remove();
    actionRow.remove();
    clearMarks();
    hintUsers -= 1;
    if (hintUsers <= 0) {
      document.getElementById(COMMENT_HINT_ID)?.remove();
    }
  };

  // 付け終える前に選んだ文字にも、selectionchange を待たずにボタンを出す
  syncButton();
  return { detach, reload, focus, captureFocus, restoreFocus };
};
