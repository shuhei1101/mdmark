import {
  type CommentFormState,
  type CommentRemoveState,
  commentBubbleTitle,
  type DrawCommentBody,
  renderCommentGroup,
  renderCommentItem,
} from "./comment.part.ts";
import type { CommentGroup } from "./marks.interact.ts";
import type { MdmarkCommentStore } from "./spec.ts";

/** 入力欄か削除の確認を開いているコメント */
type OpenItem = {
  /** 入力欄か削除の確認か */
  kind: "edit" | "confirm";
  /** コメントの `id` */
  id: string;
  /** 閉じたときに出す本文（再読み込みで変わる） */
  body: string;
  /** 編集を始めた時の本文（書き換えたかを比べる） */
  initial: string;
  /** 再読み込みの結果にコメントが無いか */
  missing: boolean;
  /** 入力欄の本文の欄の通知を指す `id` の頭 */
  fieldId: string;
};

/** 吹き出しに出しているまとまり */
type ShownGroup = Pick<CommentGroup, "key" | "quote"> & {
  /** まとまりの `section` */
  section: HTMLElement;
};

// 入力欄の本文の欄の `id` を文書の中で重ならせないための通し番号
let fieldCounter = 0;

// 再読み込みで増えたまとまりの先頭の文字の `id` を、文書の中で重ならせないための通し番号
let groupCounter = 0;

/** コメントの並びの中のスクロールのみで、要素を並びの表示範囲に入れる。収まらなければ下端の操作のボタンを優先する */
const revealIn = ({
  scroller,
  element,
}: {
  scroller: HTMLElement;
  element: HTMLElement;
}): void => {
  const area = scroller.getBoundingClientRect();
  const { top, bottom } = element.getBoundingClientRect();
  if (bottom > area.bottom) {
    scroller.scrollTop += bottom - area.bottom;
  } else if (top < area.top) {
    scroller.scrollTop -= Math.min(area.top - top, area.bottom - bottom);
  }
};

/** HTML の文字から要素 1 つを作る */
const elementFrom = (html: string): HTMLElement => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
};

/** `attachCommentActions` の戻り値 */
export type CommentActions = {
  /** 開いている入力欄か削除の確認を閉じる。閉じたか、確認で残したか、修正・削除を待っているなら真、どちらも開いていなければ偽を返却する */
  cancel: () => boolean;
  /** 吹き出しを閉じてよいか。書き換えた本文があれば破棄の確認を出す */
  canLeave: () => boolean;
  /** 修正・削除を待つ間は `busy`、本文を書き換えていれば `dirty`、ほかは `clean` */
  state: () => "clean" | "dirty" | "busy";
  /** 再読み込みで残した吹き出しに、読み込んだコメントを反映する */
  sync: (groups: CommentGroup[]) => void;
};

/** 開いた吹き出しのコメントごとの「編集」「削除」に、入力欄・削除の確認と `store.update`・`store.remove` の呼び出しを付け、開いている入力欄か削除の確認を扱う関数を返却する */
export const attachCommentActions = ({
  bubble,
  groups,
  drawBody,
  store,
  docId,
  isActive,
  onUpdated,
  onRemoved,
  confirmDiscard,
  onEmpty,
  onLayout,
  closeOnEvent = false,
}: {
  /** `renderCommentBubble` で開いた吹き出し */
  bubble: HTMLElement;
  /** 吹き出しに出したコメントのまとまり */
  groups: CommentGroup[];
  /** 本文を描く関数 */
  drawBody: DrawCommentBody;
  /** 読み込みと保存の関数 */
  store: MdmarkCommentStore;
  /** 対象の ID */
  docId: string;
  /** 付けたコメントがまだ削除されていないか */
  isActive: () => boolean;
  /** 修正できたときに通知する */
  onUpdated: (args: { id: string; body: string }) => void;
  /** 削除できたときに通知し、同じマーカーに残るコメントのまとまりを受け取る */
  onRemoved: (id: string) => CommentGroup[];
  /** 書き換えた本文を破棄してよいかを確認する */
  confirmDiscard: () => boolean;
  /** 再読み込みで無くなったコメントを除き、1 件も残らなくなったときに通知する */
  onEmpty: () => void;
  /** 吹き出しの中を書き換えた後に、位置と並びのスクロールを調整し直させる */
  onLayout: () => void;
  /** 修正・削除の関数の戻り値を待たずに編集欄・削除の確認を閉じ、本文の表示を変えないか（既定 `false`） */
  closeOnEvent?: boolean;
}): CommentActions => {
  // 描いた要素の文字からは Markdown の記号が失われるため、入力した文字のままの本文をコメントの `id` ごとに保持する
  const bodiesOf = (shownGroups: CommentGroup[]): Map<string, string> =>
    new Map(
      shownGroups.flatMap(({ comments }) =>
        comments.map(({ id, body }): [string, string] => [id, body]),
      ),
    );
  let bodies = bodiesOf(groups);
  const container = bubble.querySelector<HTMLElement>(".mdmark-comment-groups");
  const sections = [...(container?.children ?? [])] as HTMLElement[];
  let shown = groups.flatMap((...[{ key, quote }, index]): ShownGroup[] => {
    const section = sections[index];
    return section ? [{ key, quote, section }] : [];
  });
  /** コメントの無いまとまりを除き、タイトルとまとまりの先頭の文字を、今のまとまりに合わせる */
  const relabel = (): void => {
    shown = shown.filter(({ section }) => {
      const isFilled = section.querySelector("li") !== null;
      if (!isFilled) section.remove();
      return isFilled;
    });
    const labelled = shown.length > 1;
    for (const { section } of shown) {
      const heading = section.querySelector<HTMLElement>(
        ":scope > .mdmark-comment-quote",
      );
      if (heading) {
        heading.hidden = !labelled;
        if (labelled) section.setAttribute("aria-labelledby", heading.id);
        else section.removeAttribute("aria-labelledby");
      }
    }
    const title = bubble.querySelector<HTMLElement>(
      ".mdmark-comment-head .mdmark-comment-quote",
    );
    const [first] = shown;
    if (title && first) {
      title.textContent = commentBubbleTitle(
        shown.map(({ quote, section }) => ({
          quote,
          count: section.querySelectorAll("li").length,
        })),
      );
      if (labelled) title.removeAttribute("title");
      else title.title = first.quote;
    }
  };
  /** 修正の関数の戻り値を待ち、修正できたら本文の表示に戻し、できなければ編集欄に失敗を出す */
  const waitEdit = async ({
    current,
    request,
  }: {
    current: OpenItem;
    request: { draft: string; call: () => Promise<unknown>; body: string };
  }): Promise<void> => {
    const edit = editOf({ current, draft: request.draft });
    busy = true;
    redraw({
      id: current.id,
      props: { body: current.body, edit: edit("saving") },
    });
    const saved = await runStore({
      call: request.call,
      failure: {
        message: "コメントを修正できません",
        action: "update",
        id: current.id,
      },
    });
    if (!isActive()) {
      return;
    }
    busy = false;
    if (!saved) {
      focusField(
        redraw({
          id: current.id,
          props: { body: current.body, edit: edit("failed") },
        }),
      );
      return;
    }
    finishEdit({ current, body: request.body });
  };
  /** 修正できた本文の表示に戻し、「編集」へフォーカスを移す。再読み込みで無くなったコメントは除く */
  const finishEdit = ({
    current,
    body,
  }: {
    current: OpenItem;
    body: string;
  }): void => {
    open = undefined;
    if (current.missing) {
      removeItem(current.id);
      return;
    }
    bodies.set(current.id, body);
    onUpdated({ id: current.id, body });
    redraw({ id: current.id, props: { body } })
      ?.querySelector<HTMLElement>('[data-action="edit"]')
      ?.focus();
  };
  /** そのコメントの `li` を除き、隣のコメントのボタンへフォーカスを移す。1 件も残らなければ通知する */
  const removeItem = (id: string): void => {
    // まとまりをまたいで、次（無ければ前）のコメントを探す
    const items = [
      ...bubble.querySelectorAll<HTMLElement>("li[data-comment-id]"),
    ];
    const item = itemOf(id);
    const at = item ? items.indexOf(item) : -1;
    const next = items[at + 1] ?? items[at - 1];
    item?.remove();
    if (!next) {
      onEmpty();
      return;
    }
    relabel();
    onLayout();
    next.querySelector<HTMLElement>("button")?.focus();
  };
  /** 閉じてよければ、入力欄を閉じて「編集」へフォーカスを移す */
  const cancelEdit = (): void => {
    if (canLeave()) close("edit");
  };
  /** ボタンの `data-action` の操作を、そのコメントに行う */
  const runAction = ({
    action,
    id,
  }: {
    action: string | undefined;
    id: string;
  }): void => {
    switch (action) {
      case "edit":
        openEdit(id);
        break;
      case "remove":
        openConfirm(id);
        break;
      case "cancel-edit":
        cancelEdit();
        break;
      case "cancel-remove":
        close("remove");
        break;
      case "confirm-remove":
        if (open?.kind === "confirm" && open.id === id) {
          void confirmRemove(open);
        }
        break;
      case undefined:
        break;
    }
  };
  const canEdit = typeof store.update === "function";
  const canRemove = typeof store.remove === "function";
  let open: OpenItem | undefined;
  // 修正か削除を待っているか
  let busy = false;

  /** その `id` のコメントの `li` を返却する */
  const itemOf = (id: string): HTMLElement | null =>
    bubble.querySelector<HTMLElement>(
      `li[data-comment-id="${CSS.escape(id)}"]`,
    );
  /** その `id` の `li` を再描画し、描いた `li` を返却する */
  const redraw = ({
    id,
    props,
  }: {
    id: string;
    props: {
      body: string;
      edit?: { draft: string; state: CommentFormState; fieldId: string };
      confirm?: { state: CommentRemoveState };
    };
  }): HTMLElement | undefined => {
    const item = itemOf(id);
    if (!item) {
      return undefined;
    }
    const next = elementFrom(
      renderCommentItem({ id, drawBody, canEdit, canRemove, ...props }),
    );
    item.replaceWith(next);
    onLayout();
    return next;
  };
  /** 待つ間か、本文を書き換えているか */
  const stateOf = (): ReturnType<CommentActions["state"]> => {
    if (busy) return "busy";
    if (open?.kind !== "edit") return "clean";
    const draft = itemOf(open.id)?.querySelector("textarea")?.value;
    return draft === undefined || draft === open.initial ? "clean" : "dirty";
  };
  /** 開いている入力欄か削除の確認を閉じてよいか。書き換えた本文を破棄しないなら、本文の欄へフォーカスを移す */
  const canLeave = (): boolean => {
    const state = stateOf();
    if (state !== "dirty") return state === "clean";
    if (confirmDiscard()) return true;
    if (open) focusField(itemOf(open.id) ?? undefined);
    return false;
  };
  /** 開いている入力欄か削除の確認を本文の表示に戻し、`focusAction` のボタンへフォーカスを移す。再読み込みで無くなったコメントは除く */
  const close = (focusAction?: "edit" | "remove"): void => {
    if (!open) {
      return;
    }
    const { id, body, missing } = open;
    open = undefined;
    if (missing) {
      removeItem(id);
      return;
    }
    const item = redraw({ id, props: { body } });
    if (focusAction) {
      item
        ?.querySelector<HTMLElement>(`[data-action="${focusAction}"]`)
        ?.focus();
    }
  };
  /** 入力欄か削除の確認の中の要素へフォーカスを移し、入力欄か確認の全体を並びの表示範囲に入れる */
  const focusIn = ({
    item,
    selector,
  }: {
    item: HTMLElement | undefined;
    selector: string;
  }): void => {
    if (!item) {
      return;
    }
    item.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
    if (container) {
      const confirm = item.querySelector<HTMLElement>(
        ".mdmark-comment-confirm",
      );
      revealIn({ scroller: container, element: confirm ?? item });
    }
  };
  /** 本文の欄へフォーカスを移す */
  const focusField = (item: HTMLElement | undefined): void => {
    focusIn({ item, selector: "textarea" });
  };

  // ─── 修正 ───
  /** そのコメントを入力欄に替える */
  const openEdit = (id: string): void => {
    if (!canLeave()) return;
    const body = bodies.get(id) ?? "";
    close();
    fieldCounter += 1;
    open = {
      kind: "edit",
      id,
      body,
      initial: body,
      missing: false,
      fieldId: `mdmark-comment-edit-${String(fieldCounter)}`,
    };
    focusField(
      redraw({
        id,
        props: {
          body,
          edit: { draft: body, state: "idle", fieldId: open.fieldId },
        },
      }),
    );
  };
  /** 保存先の処理を呼び、失敗したら（まだ付けたままなら）エラーを出して `false` を返却する */
  const runStore = async ({
    call,
    failure,
  }: {
    call: () => Promise<unknown>;
    failure: { message: string; action: string; id: string };
  }): Promise<boolean> => {
    try {
      await call();
      return true;
    } catch (error) {
      if (isActive()) {
        console.error(
          `[mdmark] ${failure.message}`,
          failure.action,
          docId,
          failure.id,
          error,
        );
      }
      return false;
    }
  };
  /** 修正・削除の関数を呼び、戻り値を待たずに編集欄・削除の確認を閉じて、本文の表示とその操作のボタンへ戻す */
  const sendAndClose = ({
    current,
    request,
  }: {
    current: OpenItem;
    request: {
      call: () => Promise<unknown>;
      message: string;
      action: "update" | "remove";
    };
  }): void => {
    void runStore({
      call: request.call,
      failure: {
        message: request.message,
        action: request.action,
        id: current.id,
      },
    });
    open = undefined;
    const button = request.action === "update" ? "edit" : "remove";
    redraw({ id: current.id, props: { body: current.body } })
      ?.querySelector<HTMLElement>(`[data-action="${button}"]`)
      ?.focus();
  };
  /** 編集欄の本文の記載と状態の表示に渡す値 */
  const editOf =
    ({ current, draft }: { current: OpenItem; draft: string }) =>
    (state: CommentFormState) => ({
      draft,
      state,
      fieldId: current.fieldId,
    });
  /** 入力欄の本文で `store.update` を呼び、修正できたら本文の表示に戻す */
  const saveEdit = async (current: OpenItem): Promise<void> => {
    const update = store.update;
    const draft = itemOf(current.id)?.querySelector("textarea")?.value ?? "";
    const body = draft.trim();
    if (body === "") {
      focusField(
        redraw({
          id: current.id,
          props: {
            body: current.body,
            edit: editOf({ current, draft })("empty"),
          },
        }),
      );
      return;
    }
    if (!update) {
      return;
    }
    // 再読み込みで無くなったコメントは、修正の関数を呼ばずに失敗を出す
    if (current.missing) {
      focusField(
        redraw({
          id: current.id,
          props: {
            body: current.body,
            edit: editOf({ current, draft })("failed"),
          },
        }),
      );
      return;
    }
    if (closeOnEvent) {
      sendAndClose({
        current,
        request: {
          call: () => update({ docId, id: current.id, body }),
          message: "コメントを修正できません",
          action: "update",
        },
      });
      return;
    }
    await waitEdit({
      current,
      request: {
        draft,
        call: () => update({ docId, id: current.id, body }),
        body,
      },
    });
  };

  // ─── 削除 ───
  /** そのコメントの下に削除の確認を出す */
  const openConfirm = (id: string): void => {
    if (!canLeave()) return;
    const body = bodies.get(id) ?? "";
    close();
    open = {
      kind: "confirm",
      id,
      body,
      initial: body,
      missing: false,
      fieldId: "",
    };
    focusIn({
      item: redraw({ id, props: { body, confirm: { state: "idle" } } }),
      selector: '[data-action="cancel-remove"]',
    });
  };
  /** `store.remove` を呼び、削除できたら `li` を除いて隣のコメントへフォーカスを移す */
  const confirmRemove = async (current: OpenItem): Promise<void> => {
    const remove = store.remove;
    if (!remove) {
      return;
    }
    if (closeOnEvent) {
      sendAndClose({
        current,
        request: {
          call: () => remove({ docId, id: current.id }),
          message: "コメントを削除できません",
          action: "remove",
        },
      });
      return;
    }
    busy = true;
    redraw({
      id: current.id,
      props: { body: current.body, confirm: { state: "removing" } },
    });
    const removed = await runStore({
      call: () => remove({ docId, id: current.id }),
      failure: {
        message: "コメントを削除できません",
        action: "remove",
        id: current.id,
      },
    });
    if (!isActive()) {
      return;
    }
    busy = false;
    if (!removed) {
      focusIn({
        item: redraw({
          id: current.id,
          props: { body: current.body, confirm: { state: "failed" } },
        }),
        selector: '[data-action="confirm-remove"]',
      });
      return;
    }
    open = undefined;
    if (onRemoved(current.id).length > 0 || current.missing) {
      removeItem(current.id);
    }
  };

  // ─── 再読み込み ───
  /** 文書の中で動かさずに残す要素の前後に、ほかの要素を並べる。残す要素が無ければ全て入れ替える */
  const arrange = ({
    parent,
    items,
    kept,
  }: {
    parent: Element;
    /** 並べる順の要素（`kept` を含む） */
    items: HTMLElement[];
    /** 動かすと入力とフォーカスが失われるため、残す要素 */
    kept: HTMLElement | undefined;
  }): void => {
    for (const child of [...parent.children]) {
      if (child !== kept) child.remove();
    }
    const at = kept ? items.indexOf(kept) : items.length;
    parent.prepend(...items.slice(0, at));
    parent.append(...items.slice(at + 1));
  };
  /** まとまりの `li` を、残す `li` を除いて読み込んだコメントで描き直す */
  const fillSection = ({
    section,
    comments,
    kept,
  }: {
    section: HTMLElement;
    comments: CommentGroup["comments"];
    kept: HTMLElement | undefined;
  }): void => {
    const list = section.querySelector(".mdmark-comment-list");
    if (!list) return;
    const at = kept ? [...list.children].indexOf(kept) : 0;
    const keptId = kept?.dataset["commentId"];
    const items = comments.map(({ id, body }) =>
      kept && id === keptId
        ? kept
        : elementFrom(
            renderCommentItem({ id, body, drawBody, canEdit, canRemove }),
          ),
    );
    // 無くなったコメントは、今の並びの位置に残す
    if (kept && !items.includes(kept)) items.splice(at, 0, kept);
    arrange({ parent: list, items, kept });
  };
  /** 読み込んだまとまりのうち、編集中・処理中のコメントを出す位置。コメントが無くなっていれば同じ範囲のまとまりにし、それも無ければ負の値 */
  const keptGroupIndex = ({
    loaded,
    key,
  }: {
    loaded: CommentGroup[];
    key: string;
  }): number => {
    const at = loaded.findIndex(({ comments }) =>
      comments.some(({ id }) => id === open?.id),
    );
    return at < 0 ? loaded.findIndex((group) => group.key === key) : at;
  };
  /** 編集中・処理中のコメントの `li` を残して、まとまりとほかの `li` を読み込んだコメントに描き直す */
  const sync = (loaded: CommentGroup[]): void => {
    if (!container) return;
    bodies = bodiesOf(loaded);
    const kept = (open && itemOf(open.id)) ?? undefined;
    const position = shown.findIndex(({ section }) =>
      section.contains(kept ?? null),
    );
    const keptGroup = shown[position];
    if (open) {
      open.missing = !bodies.has(open.id);
      open.body = bodies.get(open.id) ?? open.body;
    }
    const at = keptGroup ? keptGroupIndex({ loaded, key: keptGroup.key }) : -1;
    const next = loaded.map(
      (...[{ key, quote, comments }, index]): ShownGroup => {
        const isKept = keptGroup !== undefined && index === at;
        groupCounter += 1;
        const section = isKept
          ? keptGroup.section
          : elementFrom(
              renderCommentGroup({
                quote,
                items: "",
                id: `mdmark-comment-group-${String(groupCounter)}`,
                labelled: true,
              }),
            );
        fillSection({ section, comments, kept: isKept ? kept : undefined });
        return { key, quote, section };
      },
    );
    if (keptGroup && at < 0) {
      fillSection({ section: keptGroup.section, comments: [], kept });
      next.splice(position, 0, keptGroup);
    }
    arrange({
      parent: container,
      items: next.map(({ section }) => section),
      kept: keptGroup?.section,
    });
    shown = next;
    relabel();
    onLayout();
  };

  // ─── 受け取り ───
  const onClick = (event: Event): void => {
    const target = event.target;
    const button =
      target instanceof Element
        ? target.closest<HTMLElement>("button[data-action]")
        : null;
    const id = button
      ?.closest<HTMLElement>("li[data-comment-id]")
      ?.getAttribute("data-comment-id");
    if (!button || !id || busy) {
      return;
    }
    runAction({ action: button.dataset["action"], id });
  };
  const onSubmit = (event: Event): void => {
    event.preventDefault();
    if (!busy && open?.kind === "edit") {
      void saveEdit(open);
    }
  };
  bubble.addEventListener("click", onClick);
  bubble.addEventListener("submit", onSubmit);

  return {
    cancel: () => {
      if (busy) {
        return true;
      }
      if (!open) {
        return false;
      }
      if (canLeave()) close(open.kind === "edit" ? "edit" : "remove");
      return true;
    },
    canLeave,
    state: stateOf,
    sync,
  };
};
