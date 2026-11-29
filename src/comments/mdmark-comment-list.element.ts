import { renderNotice } from "../shared/notice.part.ts";
import { renderCommentList } from "./comment-list.part.ts";
import type { MdmarkCommentEditDetail } from "./mdmark-comments.element.ts";

/** 一覧のコメント（`comments` の要素） */
export type MdmarkCommentListItem = {
  /** コメントの ID */
  id: string;
  /** 文書の ID */
  docId: string;
  /** 文書のタイトル */
  docTitle: string;
  /** 選んだ文字 */
  quote: string;
  /** 本文 */
  body: string;
  /** ISO 8601 の作成日時 */
  createdAt: string;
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

/** カスタム要素の名前 */
export const COMMENT_LIST_ELEMENT_NAME = "mdmark-comment-list";

/** 代入を受け取るプロパティ */
const PROPERTIES = ["comments", "selected", "actions", "emptyText"] as const;

/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement === "undefined"
    ? (class {} as unknown as typeof HTMLElement)
    : HTMLElement;

/** 指定の誤り */
type ListIssue = { name: string; reason: string };

/** 要素ごとの `id` の通し番号 */
let listCounter = 0;

/** 値がオブジェクト（`null`・配列を除く）か */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** コメントの必須のキー */
const COMMENT_KEYS = [
  "id",
  "docId",
  "docTitle",
  "quote",
  "body",
  "createdAt",
] as const;

/** `comments` の誤り */
const commentsIssue = (comments: unknown): ListIssue | undefined => {
  if (!Array.isArray(comments)) {
    return { name: "comments", reason: "はコメントの配列で指定してください。" };
  }
  const ids = new Set<string>();
  for (const [index, comment] of comments.entries()) {
    if (!isRecord(comment)) {
      return {
        name: `comments[${index}]`,
        reason:
          "は id・docId・docTitle・quote・body・createdAt を持つオブジェクトで指定してください。",
      };
    }
    const key = COMMENT_KEYS.find((name) => typeof comment[name] !== "string");
    if (key) {
      return {
        name: `comments[${index}].${key}`,
        reason: "は文字列で指定してください。",
      };
    }
    if (Number.isNaN(Date.parse(String(comment.createdAt)))) {
      return {
        name: `comments[${index}].createdAt`,
        reason: "は ISO 8601 の日時の文字列で指定してください。",
      };
    }
    const id = String(comment.id);
    if (ids.has(id)) {
      return {
        name: `comments[${index}].id`,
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
        name: `actions[${index}]`,
        reason: "は key と label を持つオブジェクトで指定してください。",
      };
    }
    for (const name of ["key", "label"] as const) {
      if (typeof action[name] !== "string" || action[name] === "") {
        return {
          name: `actions[${index}].${name}`,
          reason: "は空でない文字列で指定してください。",
        };
      }
    }
    const key = String(action.key);
    if (keys.has(key)) {
      return {
        name: `actions[${index}].key`,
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
  return spec.emptyText !== undefined && typeof spec.emptyText !== "string"
    ? { name: "emptyText", reason: "は文字列で指定してください。" }
    : undefined;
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
  #editing: { id: string; value: string } | undefined;
  #savedBodies = new Map<string, string>();
  #pending = false;
  #detach: (() => void) | undefined;
  #id = `${COMMENT_LIST_ELEMENT_NAME}-${++listCounter}`;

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
    this.#selected = Array.isArray(value)
      ? [...value]
      : (value as unknown as string[]);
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

  /** 登録する前に代入されていた自身のプロパティを取り出してアクセサーへ設定し、受け取りを付けて描画を予約する */
  connectedCallback(): void {
    for (const name of PROPERTIES) {
      if (Object.hasOwn(this, name)) {
        const value: unknown = (this as Record<string, unknown>)[name];
        delete (this as Record<string, unknown>)[name];
        (this as Record<string, unknown>)[name] = value;
      }
    }
    const onClick = (event: MouseEvent): void => this.handleClick(event);
    const onChange = (event: Event): void => this.handleChange(event);
    const onKeydown = (event: KeyboardEvent): void => this.handleKeydown(event);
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
    queueMicrotask(() => this.renderNow());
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
    });
    this.replaceChildren(this.#container(html));
    this.#restoreControls(focus);
  }

  /** 描き直した後に、途中の状態のチェックボックスと、修正中の入力欄か描く前のフォーカスを戻す */
  #restoreControls(focus: string | undefined): void {
    for (const box of this.querySelectorAll<HTMLInputElement>(
      "input[data-indeterminate]",
    )) {
      box.indeterminate = true;
    }
    if (this.#editing) {
      this.querySelector<HTMLTextAreaElement>("textarea")?.focus();
    } else if (focus) {
      this.querySelector<HTMLElement>(focus)?.focus();
    }
  }

  /** 押した要素の種類で、箇所への移動・操作・修正の開始・保存・取り消し・削除を実行する */
  handleClick(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const main = target?.closest<HTMLElement>(".mdmark-comment-list-main");
    if (main) {
      this.#send<MdmarkCommentLocateDetail>("mdmark-comment-locate", {
        id: main.dataset.id ?? "",
      });
      return;
    }
    const action = target?.closest<HTMLButtonElement>("button[data-action]");
    if (action) {
      this.#send<MdmarkCommentsActionDetail>("mdmark-comments-action", {
        action: action.dataset.action ?? "",
        ids: this.selected,
      });
      return;
    }
    const button = target?.closest<HTMLButtonElement>(
      "button[data-item-action]",
    );
    if (button) {
      this.#runItemAction(button);
    }
  }

  /** コメント 1 件のボタンの修正の開始・保存・取り消し・削除を実行する */
  #runItemAction(button: HTMLButtonElement): void {
    const id = button.dataset.id ?? "";
    const item = this.#comments?.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    const kind = button.dataset.itemAction;
    if (kind === "edit") {
      this.#editing = { id, value: this.#bodyOf(item) };
      this.renderNow();
    } else if (kind === "save") {
      this.#save(item);
    } else if (kind === "cancel") {
      this.#cancel(id);
    } else if (kind === "delete") {
      this.#send<MdmarkCommentDeleteDetail>("mdmark-comment-delete", { id });
    }
  }

  /** チェックボックスで選択を切り替え、`mdmark-comments-select` を 1 回送信する */
  handleChange(event: Event): void {
    const input =
      event.target instanceof HTMLInputElement ? event.target : null;
    if (input?.type !== "checkbox" || !this.#comments) {
      return;
    }
    const all = this.#comments.map((item) => item.id);
    if (input.hasAttribute("data-select-all")) {
      this.#selected = this.selected.length === all.length ? [] : all;
    } else {
      const id = input.dataset.id ?? "";
      const chosen = new Set(this.selected);
      if (chosen.has(id)) {
        chosen.delete(id);
      } else {
        chosen.add(id);
      }
      this.#selected = all.filter((entry) => chosen.has(entry));
    }
    this.renderNow();
    this.#send<MdmarkCommentsSelectDetail>("mdmark-comments-select", {
      ids: this.selected,
    });
  }

  /** 入力欄の Esc は「キャンセル」と同じ処理をする */
  handleKeydown(event: KeyboardEvent): void {
    if (
      event.key === "Escape" &&
      event.target instanceof HTMLTextAreaElement &&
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
      this.querySelector<HTMLTextAreaElement>("textarea")?.value ?? "";
    if (value !== this.#bodyOf(item)) {
      const accepted = this.#send<MdmarkCommentEditDetail>(
        "mdmark-comment-edit",
        { id: item.id, body: value },
        true,
      );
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
  #send<T>(type: string, detail: T, cancelable = false): boolean {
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
    ]) {
      if (active.hasAttribute(name)) {
        const extra =
          name === "data-item-action" && active.dataset.id !== undefined
            ? `[data-id="${CSS.escape(active.dataset.id)}"]`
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
