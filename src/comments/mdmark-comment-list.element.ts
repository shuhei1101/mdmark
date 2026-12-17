import { isRecord } from "../shared/narrow.logic.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { renderCommentList } from "./comment-list.part.ts";
import type { MdmarkCommentEditDetail } from "./mdmark-comments.element.ts";

/** 一覧のコメント（`comments` の要素） */
export type MdmarkCommentListItem = {
  /** コメントの ID */
  id: string;
  /** 文書の ID（無いコメントは文書に紐付かないまとまりに並べる） */
  docId?: string;
  /** 文書のタイトル（`docId` を持つときは必須） */
  docTitle?: string;
  /** 選んだ文字（無いコメントは引用を出さない） */
  quote?: string;
  /** 本文 */
  body: string;
  /** ISO 8601 の作成日時 */
  createdAt: string;
  /** コメントを付けた箇所の場所（無いコメントは場所を出さない） */
  location?: string;
};

/** 選んだコメントへの操作（`actions` の要素） */
export type MdmarkCommentListAction = {
  /** 操作のキー */
  key: string;
  /** ボタンの文言 */
  label: string;
};

/** 選択のイベントの値 */
export type MdmarkCommentsSelectDetail = {
  /** 選択中のコメントの `id`（`comments` の順） */
  ids: string[];
};

/** 操作のイベントの値 */
export type MdmarkCommentsActionDetail = {
  /** 押した操作の `actions[].key` */
  action: string;
  /** 押したときの選択中のコメントの `id`（`comments` の順） */
  ids: string[];
};

/** 箇所への移動のイベントの値 */
export type MdmarkCommentLocateDetail = {
  /** 押したコメントの `id` */
  id: string;
};

/** 削除のイベントの値 */
export type MdmarkCommentDeleteDetail = {
  /** 削除を押したコメントの `id` */
  id: string;
};

/** 修正の依頼のイベントの値 */
export type MdmarkCommentEditRequestDetail = {
  /** 修正のボタンを押したコメントの `id` */
  id: string;
};

/** 元に戻すイベントの値 */
export type MdmarkCommentRestoreDetail = {
  /** 「元に戻す」を押したコメントの `id` */
  id: string;
};

/** 行の頭・本文の下に差し込む中身の描き方。`null` を返却するとその場所を配置しない */
export type MdmarkCommentListRenderRow = (
  comment: MdmarkCommentListItem,
) => Node | string | null;

/** 本文の描き方 */
export type MdmarkCommentListRenderBody = (
  comment: MdmarkCommentListItem,
) => Node | string;

/** カスタム要素の名前 */
export const COMMENT_LIST_ELEMENT_NAME = "mdmark-comment-list";

/** 代入を受け取るプロパティ */
const PROPERTIES = [
  "comments",
  "selected",
  "actions",
  "emptyText",
  "unanchoredTitle",
  "externalForm",
  "removed",
  "renderRowLead",
  "renderRowFooter",
  "renderBody",
  "quoteLines",
] as const;

/** `extends` に渡せる関数かを確認する。HTMLElement の無い環境（Node）の基底に使用する */
const isElementClass = (value: unknown): value is typeof HTMLElement =>
  typeof value === "function";

/** HTMLElement の無い環境（Node）で `extends` に渡す空の関数 */
const emptyBase: unknown = function emptyBase() {};

/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement === "undefined" && isElementClass(emptyBase)
    ? emptyBase
    : HTMLElement;

/** 指定の誤り */
type ListIssue = { name: string; reason: string };

/** アプリが中身を入れる場所（中の押下は一覧の操作にしない） */
const SLOT_SELECTOR =
  ".mdmark-comment-list-lead, .mdmark-comment-list-body, .mdmark-comment-list-footer";

/** 修正中の行の入力欄 */
const EDITOR_SELECTOR = "textarea.mdmark-comment-list-textarea";

/** 要素ごとの `id` の通し番号 */
let listCounter = 0;

/** コメントの必須のキー */
const COMMENT_KEYS = ["id", "body", "createdAt"] as const;

/** コメントの省略できる文字列のキー */
const OPTIONAL_COMMENT_KEYS = ["docId", "quote", "location"] as const;

/** `comments` の誤り */
const commentsIssue = (comments: unknown): ListIssue | undefined => {
  if (!Array.isArray(comments)) {
    return { name: "comments", reason: "はコメントの配列で指定してください。" };
  }
  const ids = new Set<string>();
  for (const [index, comment] of comments.entries()) {
    if (!isRecord(comment)) {
      return {
        name: `comments[${String(index)}]`,
        reason: "は id・body・createdAt を持つオブジェクトで指定してください。",
      };
    }
    const key =
      COMMENT_KEYS.find((name) => typeof comment[name] !== "string") ??
      OPTIONAL_COMMENT_KEYS.find(
        (name) =>
          comment[name] !== undefined && typeof comment[name] !== "string",
      );
    if (key) {
      return {
        name: `comments[${String(index)}].${key}`,
        reason: "は文字列で指定してください。",
      };
    }
    if (
      comment["docId"] !== undefined &&
      typeof comment["docTitle"] !== "string"
    ) {
      return {
        name: `comments[${String(index)}].docTitle`,
        reason:
          "は docId を持つコメントでは文書のタイトルの文字列で指定してください。",
      };
    }
    if (Number.isNaN(Date.parse(String(comment["createdAt"])))) {
      return {
        name: `comments[${String(index)}].createdAt`,
        reason: "は ISO 8601 の日時の文字列で指定してください。",
      };
    }
    const id = String(comment["id"]);
    if (ids.has(id)) {
      return {
        name: `comments[${String(index)}].id`,
        reason:
          "がほかのコメントと重なっています。コメントごとに異なる ID にしてください。",
      };
    }
    ids.add(id);
  }
  return undefined;
};

/** `actions` の誤り */
const actionsIssue = (actions: unknown): ListIssue | undefined => {
  if (actions === undefined) {
    return undefined;
  }
  if (!Array.isArray(actions)) {
    return { name: "actions", reason: "は操作の配列で指定してください。" };
  }
  const keys = new Set<string>();
  for (const [index, action] of actions.entries()) {
    if (!isRecord(action)) {
      return {
        name: `actions[${String(index)}]`,
        reason: "は key と label を持つオブジェクトで指定してください。",
      };
    }
    for (const name of ["key", "label"] as const) {
      if (typeof action[name] !== "string" || action[name] === "") {
        return {
          name: `actions[${String(index)}].${name}`,
          reason: "は空でない文字列で指定してください。",
        };
      }
    }
    const key = String(action["key"]);
    if (keys.has(key)) {
      return {
        name: `actions[${String(index)}].key`,
        reason:
          "がほかの操作と重なっています。操作ごとに異なるキーにしてください。",
      };
    }
    keys.add(key);
  }
  return undefined;
};

/** 要素に代入された指定を確認し、最初に見つけた誤り（指定の名前と内容と修正方法）を返却する */
export const checkCommentList = (spec: {
  comments: unknown;
  selected: unknown;
  actions: unknown;
  emptyText: unknown;
  unanchoredTitle: unknown;
  externalForm: unknown;
  removed: unknown;
  renderRowLead: unknown;
  renderRowFooter: unknown;
  renderBody: unknown;
  quoteLines?: unknown;
}): ListIssue | undefined => {
  const issue = commentsIssue(spec.comments);
  if (issue) {
    return issue;
  }
  if (
    spec.selected !== undefined &&
    !(
      Array.isArray(spec.selected) &&
      spec.selected.every((id) => typeof id === "string")
    )
  ) {
    return {
      name: "selected",
      reason: "はコメントの id の配列で指定してください。",
    };
  }
  const actionIssue = actionsIssue(spec.actions);
  if (actionIssue) {
    return actionIssue;
  }
  return optionsIssue(spec);
};

/** 値が文字列の配列か */
const isStringArray = (value: unknown): boolean =>
  Array.isArray(value) && value.every((id) => typeof id === "string");

/** `emptyText` から `quoteLines` までの指定ごとの、正しい値かの判定と誤りの内容 */
const OPTION_RULES: Array<{
  names: readonly string[];
  valid: (value: unknown) => boolean;
  reason: string;
}> = [
  {
    names: ["emptyText", "unanchoredTitle"],
    valid: (value) => typeof value === "string",
    reason: "は文字列で指定してください。",
  },
  {
    names: ["externalForm"],
    valid: (value) => typeof value === "boolean",
    reason: "は true か false で指定してください。",
  },
  {
    names: ["removed"],
    valid: isStringArray,
    reason: "はコメントの id の配列で指定してください。",
  },
  {
    names: ["renderRowLead", "renderRowFooter", "renderBody"],
    valid: (value) => typeof value === "function",
    reason: "は関数で指定してください。",
  },
  {
    names: ["quoteLines"],
    valid: (value) => Number.isInteger(value) && Number(value) >= 1,
    reason: "は 1 以上の整数で指定してください。",
  },
];

/** `emptyText` から `quoteLines` までの指定の誤り */
const optionsIssue = (spec: Record<string, unknown>): ListIssue | undefined => {
  for (const rule of OPTION_RULES) {
    const name = rule.names.find(
      (key) => spec[key] !== undefined && !rule.valid(spec[key]),
    );
    if (name !== undefined) {
      return { name, reason: rule.reason };
    }
  }
  return undefined;
};

/** 作成日時を利用者の言語の書式にする */
const formatDate = (value: string): string =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));

/** コメントを代入すると、次のマイクロタスクで文書ごとにまとめた一覧か通知ブロックを描き、一覧の操作をイベントで送信するカスタム要素 */
export class MdmarkCommentListElement extends BaseElement {
  #comments: MdmarkCommentListItem[] | undefined;
  #selected: string[] = [];
  #actions: MdmarkCommentListAction[] = [];
  #emptyText: string | undefined;
  #unanchoredTitle: string | undefined;
  #externalForm = false;
  #removed: string[] = [];
  #renderRowLead: MdmarkCommentListRenderRow | undefined;
  #renderRowFooter: MdmarkCommentListRenderRow | undefined;
  #renderBody: MdmarkCommentListRenderBody | undefined;
  #quoteLines: number | undefined;
  /** 前の描画で元に戻す行にした `id` */
  #renderedRemoved = new Set<string>();
  #editing: { id: string; value: string } | undefined;
  #savedBodies = new Map<string, string>();
  #pending = false;
  #detach: (() => void) | undefined;
  #id = `${COMMENT_LIST_ELEMENT_NAME}-${String(++listCounter)}`;

  /** コメント */
  get comments(): MdmarkCommentListItem[] | undefined {
    return this.#comments;
  }

  set comments(value: MdmarkCommentListItem[] | undefined) {
    this.#comments = value;
    this.#savedBodies.clear();
    this.#editing = undefined;
    this.scheduleRender();
  }

  /** 選択中のコメントの `id`。読み取ると今の選択のコピー（`comments` の順、無い ID を除く）を返却する */
  get selected(): string[] {
    const chosen = new Set(this.#selected);
    return (this.#comments ?? [])
      .map((item) => item.id)
      .filter((id) => chosen.has(id));
  }

  set selected(value: string[]) {
    this.#selected = Array.isArray(value) ? [...value] : value;
    this.#editing = undefined;
    this.scheduleRender();
  }

  /** 選んだコメントへの操作 */
  get actions(): MdmarkCommentListAction[] {
    return this.#actions;
  }

  set actions(value: MdmarkCommentListAction[]) {
    this.#actions = value;
    this.#editing = undefined;
    this.scheduleRender();
  }

  /** 空のときの文言 */
  get emptyText(): string | undefined {
    return this.#emptyText;
  }

  set emptyText(value: string | undefined) {
    this.#emptyText = value;
    this.#editing = undefined;
    this.scheduleRender();
  }

  /** 文書に紐付かないまとまりの見出し */
  get unanchoredTitle(): string | undefined {
    return this.#unanchoredTitle;
  }

  set unanchoredTitle(value: string | undefined) {
    this.#unanchoredTitle = value;
    this.scheduleRender();
  }

  /** `true` のとき修正のボタンで入力欄を開かず `mdmark-comment-edit-request` を送信する */
  get externalForm(): boolean {
    return this.#externalForm;
  }

  set externalForm(value: boolean) {
    this.#externalForm = value;
    this.#editing = undefined;
    this.scheduleRender();
  }

  /** 元に戻す行で描くコメントの `id`。代入しても修正中の入力欄はほかの行で保つ */
  get removed(): string[] {
    return [...(Array.isArray(this.#removed) ? this.#removed : [])];
  }

  set removed(value: string[]) {
    this.#removed = Array.isArray(value) ? [...value] : value;
    this.scheduleRender();
  }

  /** 一覧の中の選んだ文字を切る行数（`undefined` は切らない） */
  get quoteLines(): number | undefined {
    return this.#quoteLines;
  }

  set quoteLines(value: number | undefined) {
    this.#quoteLines = value;
    this.scheduleRender();
  }

  /** 行の頭に差し込む中身の描き方 */
  get renderRowLead(): MdmarkCommentListRenderRow | undefined {
    return this.#renderRowLead;
  }

  set renderRowLead(value: MdmarkCommentListRenderRow | undefined) {
    this.#renderRowLead = value;
    this.scheduleRender();
  }

  /** 本文の下に差し込む中身の描き方 */
  get renderRowFooter(): MdmarkCommentListRenderRow | undefined {
    return this.#renderRowFooter;
  }

  set renderRowFooter(value: MdmarkCommentListRenderRow | undefined) {
    this.#renderRowFooter = value;
    this.scheduleRender();
  }

  /** 本文の描き方 */
  get renderBody(): MdmarkCommentListRenderBody | undefined {
    return this.#renderBody;
  }

  set renderBody(value: MdmarkCommentListRenderBody | undefined) {
    this.#renderBody = value;
    this.scheduleRender();
  }

  /** 登録する前に代入されていた自身のプロパティを取り出してアクセサーへ設定し、受け取りを付けて描画を予約する */
  connectedCallback(): void {
    for (const name of PROPERTIES) {
      if (Object.hasOwn(this, name)) {
        const value: unknown = Reflect.get(this, name);
        Reflect.deleteProperty(this, name);
        Reflect.set(this, name, value);
      }
    }
    const onClick = (event: MouseEvent): void => {
      this.handleClick(event);
    };
    const onChange = (event: Event): void => {
      this.handleChange(event);
    };
    const onKeydown = (event: KeyboardEvent): void => {
      this.handleKeydown(event);
    };
    this.addEventListener("click", onClick);
    this.addEventListener("change", onChange);
    this.addEventListener("keydown", onKeydown);
    this.#detach = () => {
      this.removeEventListener("click", onClick);
      this.removeEventListener("change", onChange);
      this.removeEventListener("keydown", onKeydown);
    };
    this.scheduleRender();
  }

  /** 受け取りを解除する。プロパティと中身は残し、ページへ戻すと描き直す */
  disconnectedCallback(): void {
    this.#detach?.();
    this.#detach = undefined;
  }

  /** 描画を次のマイクロタスクに 1 回だけ予約する */
  scheduleRender(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    queueMicrotask(() => {
      this.renderNow();
    });
  }

  /** 指定を確認し、誤りがあれば通知ブロックを、無ければ一覧を描く */
  renderNow(): void {
    this.#pending = false;
    if (!this.isConnected || this.#comments === undefined) {
      return;
    }
    const issue = checkCommentList({
      comments: this.#comments,
      selected: this.#selected,
      actions: this.#actions,
      emptyText: this.#emptyText,
      unanchoredTitle: this.#unanchoredTitle,
      externalForm: this.#externalForm,
      removed: this.#removed,
      renderRowLead: this.#renderRowLead,
      renderRowFooter: this.#renderRowFooter,
      renderBody: this.#renderBody,
      quoteLines: this.#quoteLines,
    });
    if (issue) {
      this.replaceChildren(
        this.#container(
          renderNotice({
            name: issue.name,
            figure: false,
            source: "data",
            reason: issue.reason,
          }),
        ),
      );
      return;
    }
    const focus = this.#focusedTarget();
    const focusedRow = this.#focusedRow();
    const removed = new Set(this.#removed);
    if (this.#editing && removed.has(this.#editing.id)) {
      this.#editing = undefined;
    }
    const html = renderCommentList({
      comments: this.#comments.map((item) => ({
        ...item,
        body: this.#bodyOf(item),
        createdAtText: formatDate(item.createdAt),
      })),
      selected: this.selected,
      actions: this.#actions,
      ...(this.#editing ? { editing: this.#editing } : {}),
      ...(this.#emptyText === undefined ? {} : { emptyText: this.#emptyText }),
      id: this.#id,
      ...(this.#unanchoredTitle === undefined
        ? {}
        : { unanchoredTitle: this.#unanchoredTitle }),
      removed: this.#removed,
      leadSlots: this.#renderRowLead !== undefined,
      bodySlots: this.#renderBody !== undefined,
      footerSlots: this.#renderRowFooter !== undefined,
      quoteLines: this.#quoteLines,
    });
    this.replaceChildren(this.#container(html));
    this.#restoreControls(focus);
    this.#moveFocusOnRemoved({ id: focusedRow, removed });
    this.fillSlots();
    this.#renderedRemoved = removed;
  }

  /** フォーカスを持つ行が元に戻す行に変わったら「元に戻す」へ、元の行に戻ったら削除のボタンへフォーカスを移す */
  #moveFocusOnRemoved({
    id,
    removed,
  }: {
    id: string | undefined;
    removed: Set<string>;
  }): void {
    if (id === undefined) {
      return;
    }
    const escaped = CSS.escape(id);
    if (!this.#renderedRemoved.has(id) && removed.has(id)) {
      this.querySelector<HTMLElement>(
        `button[data-restore="${escaped}"]`,
      )?.focus();
    } else if (this.#renderedRemoved.has(id) && !removed.has(id)) {
      this.querySelector<HTMLElement>(
        `button[data-item-action="delete"][data-id="${escaped}"]`,
      )?.focus();
    }
  }

  /** フォーカスを持つ行の `id`（無ければ `undefined`） */
  #focusedRow(): string | undefined {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !this.contains(active)) {
      return undefined;
    }
    return active.closest<HTMLElement>("li[data-id]")?.dataset["id"];
  }

  /** 行の頭・本文・本文の下の場所ごとに描き方の関数を呼び、返却値を入れる */
  fillSlots(): void {
    const byId = new Map((this.#comments ?? []).map((item) => [item.id, item]));
    const fill = ({
      name,
      render,
    }: {
      name: "lead" | "body" | "footer";
      render: ((comment: MdmarkCommentListItem) => unknown) | undefined;
    }): void => {
      if (!render) {
        return;
      }
      for (const slot of this.querySelectorAll<HTMLElement>(
        `div.mdmark-comment-list-${name}[data-id]`,
      )) {
        const item = byId.get(slot.dataset["id"] ?? "");
        if (!item) {
          continue;
        }
        const comment = { ...item, body: this.#bodyOf(item) };
        this.#fillSlot({ slot, name, comment, render });
      }
    };
    fill({ name: "lead", render: this.#renderRowLead });
    fill({ name: "body", render: this.#renderBody });
    fill({ name: "footer", render: this.#renderRowFooter });
  }

  /** 1 つの場所に描き方の関数の返却値を入れる。失敗したら本文は文字を入れ、ほかは場所を除いてエラーを出す */
  #fillSlot({
    slot,
    name,
    comment,
    render,
  }: {
    slot: HTMLElement;
    name: "lead" | "body" | "footer";
    comment: MdmarkCommentListItem;
    render: (comment: MdmarkCommentListItem) => unknown;
  }): void {
    const fail = (problem: unknown): void => {
      if (name === "body") {
        slot.textContent = comment.body;
      } else {
        slot.remove();
      }
      console.error(problem);
    };
    let content: unknown;
    try {
      content = render(comment);
    } catch (error) {
      fail(error);
      return;
    }
    if (content instanceof Node) {
      slot.replaceChildren(content);
    } else if (typeof content === "string") {
      slot.textContent = content;
    } else if (content === null && name !== "body") {
      slot.remove();
    } else {
      fail(
        new TypeError(
          `${name === "lead" ? "renderRowLead" : name === "footer" ? "renderRowFooter" : "renderBody"} は Node か文字列を返却してください。`,
        ),
      );
    }
  }

  /** 描き直した後に、途中の状態のチェックボックスと、修正中の入力欄か描く前のフォーカスを戻す */
  #restoreControls(focus: string | undefined): void {
    for (const box of this.querySelectorAll<HTMLInputElement>(
      "input[data-indeterminate]",
    )) {
      box.indeterminate = true;
    }
    if (this.#editing) {
      this.querySelector<HTMLTextAreaElement>(EDITOR_SELECTOR)?.focus();
    } else if (focus) {
      this.querySelector<HTMLElement>(focus)?.focus();
    }
  }

  /** 押した要素の種類で、箇所への移動・操作・修正の開始・保存・取り消し・削除を実行する */
  handleClick(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest(SLOT_SELECTOR)) {
      return;
    }
    const restore = target.closest<HTMLButtonElement>("button[data-restore]");
    if (restore) {
      this.#send<MdmarkCommentRestoreDetail>({
        type: "mdmark-comment-restore",
        detail: {
          id: restore.dataset["restore"] ?? "",
        },
      });
      return;
    }
    this.#handleItemClick(target);
  }

  /** 箇所へ移るボタン・バーの操作・コメント 1 件のボタンの押下を実行する */
  #handleItemClick(target: Element): void {
    const main = target.closest<HTMLElement>(".mdmark-comment-list-main");
    if (main) {
      this.#send<MdmarkCommentLocateDetail>({
        type: "mdmark-comment-locate",
        detail: {
          id: main.dataset["id"] ?? "",
        },
      });
      return;
    }
    const action = target.closest<HTMLButtonElement>("button[data-action]");
    if (action) {
      this.#send<MdmarkCommentsActionDetail>({
        type: "mdmark-comments-action",
        detail: {
          action: action.dataset["action"] ?? "",
          ids: this.selected,
        },
      });
      return;
    }
    const button = target.closest<HTMLButtonElement>(
      "button[data-item-action]",
    );
    if (button) {
      this.#runItemAction(button);
    }
  }

  /** コメント 1 件のボタンの修正の開始・保存・取り消し・削除を実行する */
  #runItemAction(button: HTMLButtonElement): void {
    const id = button.dataset["id"] ?? "";
    const item = this.#comments?.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    const kind = button.dataset["itemAction"];
    if (kind === "edit" && this.#externalForm) {
      this.#send<MdmarkCommentEditRequestDetail>({
        type: "mdmark-comment-edit-request",
        detail: { id },
      });
    } else if (kind === "edit") {
      this.#editing = { id, value: this.#bodyOf(item) };
      this.renderNow();
    } else if (kind === "save") {
      this.#save(item);
    } else if (kind === "cancel") {
      this.#cancel(id);
    } else if (kind === "delete") {
      this.#send<MdmarkCommentDeleteDetail>({
        type: "mdmark-comment-delete",
        detail: { id },
      });
    }
  }

  /** チェックボックスで選択を切り替え、`mdmark-comments-select` を 1 回送信する */
  handleChange(event: Event): void {
    const input =
      event.target instanceof HTMLInputElement ? event.target : null;
    if (
      input?.type !== "checkbox" ||
      input.closest(SLOT_SELECTOR) ||
      !this.#comments
    ) {
      return;
    }
    const removed = new Set(this.#removed);
    const all = this.#comments
      .map((item) => item.id)
      .filter((id) => !removed.has(id));
    if (input.hasAttribute("data-select-all")) {
      const chosen = new Set(this.selected);
      this.#selected = all.every((id) => chosen.has(id)) ? [] : all;
    } else {
      const id = input.dataset["id"] ?? "";
      const chosen = new Set(this.selected);
      if (chosen.has(id)) {
        chosen.delete(id);
      } else {
        chosen.add(id);
      }
      this.#selected = all.filter((entry) => chosen.has(entry));
    }
    this.renderNow();
    this.#send<MdmarkCommentsSelectDetail>({
      type: "mdmark-comments-select",
      detail: {
        ids: this.selected,
      },
    });
  }

  /** 入力欄の Esc は「キャンセル」と同じ処理をする */
  handleKeydown(event: KeyboardEvent): void {
    if (
      event.key === "Escape" &&
      event.target instanceof HTMLTextAreaElement &&
      event.target.matches(EDITOR_SELECTOR) &&
      this.#editing
    ) {
      event.preventDefault();
      this.#cancel(this.#editing.id);
    }
  }

  /** 今の本文（保存した本文があればその値） */
  #bodyOf(item: MdmarkCommentListItem): string {
    return this.#savedBodies.get(item.id) ?? item.body;
  }

  /** 修正を保存する。値が変わったときだけ送信し、取り消されなければ保存した本文にする */
  #save(item: MdmarkCommentListItem): void {
    const value =
      this.querySelector<HTMLTextAreaElement>(
        `${EDITOR_SELECTOR}[data-id="${CSS.escape(item.id)}"]`,
      )?.value ?? "";
    if (value !== this.#bodyOf(item)) {
      const accepted = this.#send<MdmarkCommentEditDetail>({
        type: "mdmark-comment-edit",
        detail: { id: item.id, body: value },
        cancelable: true,
      });
      if (accepted) {
        this.#savedBodies.set(item.id, value);
      }
    }
    this.#editing = undefined;
    this.renderNow();
  }

  /** 修正を取り消し、修正のボタンへフォーカスを戻す */
  #cancel(id: string): void {
    this.#editing = undefined;
    this.renderNow();
    this.querySelector<HTMLElement>(
      `button[data-item-action="edit"][data-id="${CSS.escape(id)}"]`,
    )?.focus();
  }

  /** 要素から `CustomEvent` を送信し、取り消されなかったかを返却する */
  #send<T>({
    type,
    detail,
    cancelable = false,
  }: {
    type: string;
    detail: T;
    cancelable?: boolean;
  }): boolean {
    return this.dispatchEvent(
      new CustomEvent<T>(type, {
        detail,
        bubbles: true,
        composed: true,
        cancelable,
      }),
    );
  }

  /** 今フォーカスを持つ要素を、描き直した後に探せる selector にする（無ければ `undefined`） */
  #focusedTarget(): string | undefined {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !this.contains(active)) {
      return undefined;
    }
    const tag = active.tagName.toLowerCase();
    for (const name of [
      "data-id",
      "data-action",
      "data-select-all",
      "data-item-action",
      "data-restore",
    ]) {
      if (active.hasAttribute(name)) {
        const extra =
          name === "data-item-action" && active.dataset["id"] !== undefined
            ? `[data-id="${CSS.escape(active.dataset["id"])}"]`
            : "";
        const value = active.getAttribute(name) ?? "";
        const classSelector = active.classList.contains(
          "mdmark-comment-list-main",
        )
          ? ".mdmark-comment-list-main"
          : "";
        return `${tag}${classSelector}[${name}${value === "" ? "" : `="${CSS.escape(value)}"`}]${extra}`;
      }
    }
    return undefined;
  }

  /** class `mdmark` の要素に HTML を入れて返却する */
  #container(html: string): HTMLElement {
    const root = document.createElement("div");
    root.className = "mdmark";
    root.innerHTML = html;
    return root;
  }
}

/** 登録先に `mdmark-comment-list` が登録されていなければ `MdmarkCommentListElement` を登録する */
export const defineCommentListElement = (
  registry: CustomElementRegistry,
): void => {
  if (registry.get(COMMENT_LIST_ELEMENT_NAME) === undefined) {
    registry.define(COMMENT_LIST_ELEMENT_NAME, MdmarkCommentListElement);
  }
};
