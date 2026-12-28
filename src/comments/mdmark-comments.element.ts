import {
  type FetchHead,
  findIconNode,
  type ImportIconModule,
  lucideIconUrl,
  missingIconMessage,
} from "../inline-icons.ts";
import { pageModuleLimit } from "../module-limit.ts";
import { loadPartModule, reportPartFailureOnce } from "../part-modules.ts";
import { openEnclosing } from "../section/section.interact.ts";
import { isFocusLost } from "../shared/focus-target.interact.ts";
import { iconNodeSvg } from "../shared/icon-node.logic.ts";
import { bundledIconNode } from "../shared/icons.part.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { renderSyntaxWarning } from "../shared/syntax-warning.part.ts";
import type { TimeoutLimit } from "../shared/timeout.logic.ts";
import { createCommentBodyDrawer } from "./comment-body.ts";
import type { CommentFocusRecord } from "./comment-focus.interact.ts";
import type { CommentsController } from "./index.ts";
import {
  checkSelectionActions,
  isComment,
  type MdmarkComment,
  type MdmarkCommentDraft,
  type MdmarkCommentStore,
  type MdmarkSelectionAction,
} from "./spec.ts";

/** 要素のイベントの名前 `K` の `detail` の型 */
type EventDetail<K extends keyof HTMLElementEventMap> =
  HTMLElementEventMap[K] extends CustomEvent<infer D> ? D : never;

/** コメントの編集のイベントの値 */
export type MdmarkCommentEditDetail = {
  /** 編集したコメントの `id` */
  id: string;
  /** 確定した本文 */
  body: string;
};

/** コメントの削除のイベントの値 */
export type MdmarkCommentRemoveDetail = {
  /** 削除するコメントの `id` */
  id: string;
};

/** 選んだ箇所のイベントの値 */
export type MdmarkCommentQuoteDetail = Omit<MdmarkCommentDraft, "body">;

/** 選んだ箇所のボタンのイベントの値 */
export type MdmarkSelectionActionDetail = MdmarkCommentQuoteDetail & {
  /** 押したボタンの `id` */
  id: string;
};

/** 探したアイコンの svg を付けた選んだ箇所のボタン（見つからなければ `svg` を持たない） */
type ResolvedAction = MdmarkSelectionAction & { svg?: string };

/** 選んだ箇所のボタンの指定ごとに、アイコンの名前を配布物にまとめたアイコン → Lucide のモジュールの順に探して svg を付け、Lucide に無い名前を返却する */
export const resolveActionIcons = async ({
  actions,
  limit,
  importModule,
  fetchHead,
}: {
  /** `checkSelectionActions` の `actions` */
  actions: Array<MdmarkSelectionAction & { index: number }>;
  /** アイコンの読み込みの上限 */
  limit: TimeoutLimit;
  /** モジュールを読み込む関数（省くと `findIconNode` の既定） */
  importModule?: ImportIconModule;
  /** `HEAD` を送信する関数（省くと `findIconNode` の既定） */
  fetchHead?: FetchHead;
}): Promise<{
  buttons: ResolvedAction[];
  missing: Array<{ index: number; name: string }>;
}> => {
  const names = [...new Set(actions.map((action) => action.icon))];
  const found = new Map(
    await Promise.all(
      names.map(async (name): Promise<[string, string | undefined | false]> => {
        const bundled = bundledIconNode(name);
        if (bundled !== undefined) {
          return [name, iconNodeSvg(bundled)];
        }
        const result = await findIconNode({
          name,
          icons: {},
          limit,
          ...(importModule === undefined ? {} : { importModule }),
          ...(fetchHead === undefined ? {} : { fetchHead }),
        });
        if (result.node !== undefined) {
          return [name, iconNodeSvg(result.node)];
        }
        if (!result.notFound) {
          console.error(
            `mdmark: Lucide のアイコンを読み込めません: ${lucideIconUrl(name)}`,
            result.error,
          );
          return [name, undefined];
        }
        return [name, false];
      }),
    ),
  );
  const buttons = actions.map(({ id, label, icon }): ResolvedAction => {
    const svg = found.get(icon);
    return typeof svg === "string"
      ? { id, label, icon, svg }
      : { id, label, icon };
  });
  const missing = actions
    .filter((action) => found.get(action.icon) === false)
    .map(({ index, icon }) => ({ index, name: icon }));
  return { buttons, missing };
};

/** カスタム要素の名前 */
export const COMMENTS_ELEMENT_NAME = "mdmark-comments";

/** 読み込みと保存の関数に指定する対象の ID（要素ごとに 1 つの対象） */
const ELEMENT_DOC_ID = "element";

/** 代入を受け取るプロパティ */
const PROPERTIES = [
  "comments",
  "editable",
  "removable",
  "externalForm",
  "matchIgnore",
  "selectionActions",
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
type CommentsIssue = { name: string; reason: string };

/** `comments`・`editable`・`removable`・`externalForm`・`matchIgnore` を確かめ、誤りがあれば最初の 1 つを返却する */
const checkComments = ({
  comments,
  editable,
  removable,
  externalForm,
  matchIgnore,
}: {
  comments: unknown;
  editable: unknown;
  removable: unknown;
  externalForm: unknown;
  matchIgnore: unknown;
}): CommentsIssue | undefined => {
  if (!Array.isArray(comments)) {
    return {
      name: "comments",
      reason: "はコメントの配列で指定してください。",
    };
  }
  const ids = new Set<string>();
  for (const [index, comment] of comments.entries()) {
    if (!isComment(comment)) {
      return {
        name: `comments[${String(index)}]`,
        reason:
          "は id・quote・prefix・suffix・body を持つコメントで指定してください。",
      };
    }
    if (ids.has(comment.id)) {
      return {
        name: `comments[${String(index)}].id`,
        reason:
          "がほかのコメントと重なっています。コメントごとに異なる id にしてください。",
      };
    }
    ids.add(comment.id);
  }
  for (const [name, value] of [
    ["editable", editable],
    ["removable", removable],
    ["externalForm", externalForm],
  ] as const) {
    if (typeof value !== "boolean") {
      return { name, reason: "は true か false で指定してください。" };
    }
  }
  if (matchIgnore !== undefined && typeof matchIgnore !== "string") {
    return { name: "matchIgnore", reason: "は文字列で指定してください。" };
  }
  return undefined;
};

/** 付いたコメントを代入すると、子の本文にコメントの操作を付け直し、保存・編集・削除をイベントで送信するカスタム要素 */
export class MdmarkCommentsElement extends BaseElement {
  #comments: MdmarkComment[] | undefined;
  #editable: boolean = false;
  #removable: boolean = false;
  #externalForm: boolean = false;
  #matchIgnore: string | undefined;
  #selectionActions: MdmarkSelectionAction[] | undefined;
  #pending = false;
  #controller: CommentsController | undefined;
  /** 先頭に配置した通知ブロックと記載の警告（配置した順） */
  #notices: HTMLElement[] = [];
  /** 付け直しの番号。部品のモジュールを待つ間に次の付け直しが始まったら、前の付け直しをやめる */
  #attaches = 0;
  /** 最後に終えたか、取り除きで打ち切った付け直しの番号 */
  #settled = 0;
  /** 付け直しを待つ間に保つ、フォーカスの記録 */
  #focusRecord: CommentFocusRecord | undefined;
  /** 付け直しの予約から、最後の付け直しを終えるまでの間か */
  #attaching = false;
  /** 付け直しを待つ、ID を指定した移動の要求 */
  #focusRequest: { id: string; resolve: (moved: boolean) => void } | undefined;

  /** 付いたコメント */
  get comments(): MdmarkComment[] | undefined {
    return this.#comments;
  }

  set comments(value: MdmarkComment[] | undefined) {
    this.#comments = value;
    this.scheduleAttach();
  }

  /** 吹き出しに「編集」を出すか */
  get editable(): boolean {
    return this.#editable;
  }

  set editable(value: boolean) {
    this.#editable = value;
    this.scheduleAttach();
  }

  /** 吹き出しに「削除」を出すか */
  get removable(): boolean {
    return this.#removable;
  }

  set removable(value: boolean) {
    this.#removable = value;
    this.scheduleAttach();
  }

  /** コメントのボタンを押しても入力欄を開かず、選んだ箇所を `mdmark-comment-quote` で送信するか */
  get externalForm(): boolean {
    return this.#externalForm;
  }

  set externalForm(value: boolean) {
    this.#externalForm = value;
    this.scheduleAttach();
  }

  /** 箇所を探す前に、空白のほかに除外する文字。省くと除外しない */
  get matchIgnore(): string | undefined {
    return this.#matchIgnore;
  }

  set matchIgnore(value: string | undefined) {
    this.#matchIgnore = value;
    this.scheduleAttach();
  }

  /** 本文を選んだときにコメントのボタンの直後に並べる、アイコンだけのボタン。省くと出さない */
  get selectionActions(): MdmarkSelectionAction[] | undefined {
    return this.#selectionActions;
  }

  set selectionActions(value: MdmarkSelectionAction[] | undefined) {
    this.#selectionActions = value;
    this.scheduleAttach();
  }

  /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、付け直しを予約する */
  connectedCallback(): void {
    for (const name of PROPERTIES) {
      if (Object.hasOwn(this, name)) {
        const value: unknown = Reflect.get(this, name);
        Reflect.deleteProperty(this, name);
        Reflect.set(this, name, value);
      }
    }
    this.scheduleAttach();
  }

  /** マーカーを削除して文字を元に戻し、`document` の受け取りを解除する */
  disconnectedCallback(): void {
    this.#attaches += 1;
    this.#settled = this.#attaches;
    this.#attaching = this.#pending;
    this.#controller?.detach();
    this.#controller = undefined;
    this.#focusRecord = undefined;
    this.#finishFocusRequest(false);
  }

  /** その `id` のコメントの最初のマーカーへ、囲む閉じたセクション・タブ・行の詳細・`details` を開いて移り、移れたかを返却する。付け直しを待つ間は、終わってから移る */
  focusComment(id: string): Promise<boolean> {
    this.#finishFocusRequest(false);
    if (!this.isConnected) {
      return Promise.resolve(false);
    }
    if (!this.#attaching) {
      return Promise.resolve(this.#controller?.focus(id) ?? false);
    }
    return new Promise((resolve) => {
      this.#focusRequest = { id, resolve };
    });
  }

  /** 待っている移動の要求があれば、移れたかで解決する */
  #finishFocusRequest(moved: boolean): void {
    this.#focusRequest?.resolve(moved);
    this.#focusRequest = undefined;
  }

  /** 付け直しを次のマイクロタスクに 1 回だけ予約する */
  scheduleAttach(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    this.#attaching = true;
    queueMicrotask(() => {
      void this.attachNow();
    });
  }

  /** `attach` の付け直しが最新で、要素がまだ文書にあるか（`await` の後に確かめる） */
  #isCurrentAttach(attach: number): boolean {
    return attach === this.#attaches && this.isConnected;
  }

  /** 付け直しを終え、続く付け直しが無ければ、待っている移動の要求を解決する */
  async attachNow(): Promise<void> {
    this.#pending = false;
    if (!this.isConnected || this.#comments === undefined) {
      // 前の付け直しが読み込みを待っていれば、その付け直しに任せる
      if (this.#settled === this.#attaches) {
        this.#finishAttaching(false);
      }
      return;
    }
    this.#attaches += 1;
    const attach = this.#attaches;
    const moved = await this.#attach({ attach, comments: this.#comments });
    if (attach === this.#attaches) {
      this.#settled = attach;
      this.#finishAttaching(moved);
    }
  }

  /** 続く付け直しが予約されていなければ、付け直しを待つ状態を終え、待っている移動の要求を解決する */
  #finishAttaching(moved: boolean): void {
    if (this.#pending) {
      return;
    }
    this.#attaching = false;
    this.#finishFocusRequest(moved);
  }

  /** 指定を確認し、誤りがあれば先頭に通知ブロックを配置し、無ければイベントを送信する読み込みと保存の関数で `attachComments` を呼ぶ。待っている移動の要求で移れたかを返却する */
  async #attach({
    attach,
    comments,
  }: {
    /** 付け直しの番号 */
    attach: number;
    /** 指定されたコメント */
    comments: MdmarkComment[];
  }): Promise<boolean> {
    for (const notice of this.#notices) {
      notice.remove();
    }
    this.#notices = [];
    this.#detachForAttach();
    const issue = checkComments({
      comments,
      editable: this.#editable,
      removable: this.#removable,
      externalForm: this.#externalForm,
      matchIgnore: this.#matchIgnore,
    });
    if (issue) {
      this.#showNotice(
        renderNotice({
          name: issue.name,
          figure: false,
          source: "data",
          reason: issue.reason,
        }),
      );
    }
    const actions = this.#checkSelectionActions();
    if (issue) {
      this.#focusRecord = undefined;
      return false;
    }
    const resolved = resolveActionIcons({
      actions,
      limit: pageModuleLimit(),
    });
    const [controller] = await Promise.all([
      this.#attachModule({
        comments: [...comments],
        buttonsPromise: resolved.then(({ buttons }) => buttons),
      }),
      resolved.then(({ missing }) => {
        if (attach === this.#attaches) {
          this.#showMissingIcons(missing);
        }
      }),
    ]);
    if (!this.#isCurrentAttach(attach)) {
      controller?.detach();
      return false;
    }
    this.#controller = controller;
    return this.#restoreAfterAttach();
  }

  /** 付け直した後に、待っている移動の要求のコメントへ移り、移れなければ記録したフォーカスを戻す。要求のコメントへ移れたかを返却する */
  #restoreAfterAttach(): boolean {
    const record = this.#focusRecord;
    this.#focusRecord = undefined;
    // 続く付け直しが予約されていれば、移動の要求をその付け直しに任せる
    const request = this.#pending ? undefined : this.#focusRequest;
    if (request && this.#controller?.focus(request.id) === true) {
      return true;
    }
    if (record) {
      this.#controller?.restoreFocus(record);
    }
    return false;
  }

  /** フォーカスの場所を記録してから、前に付けた操作を解除する */
  #detachForAttach(): void {
    if (this.#controller) {
      this.#focusRecord = this.#controller.captureFocus();
      this.#controller.detach();
      this.#controller = undefined;
    } else if (!isFocusLost()) {
      // 付け直しを待つ間に、利用者が別の要素へフォーカスを移した
      this.#focusRecord = undefined;
    }
  }

  /** `selectionActions` を確認し、誤りがあれば通知ブロックを配置して、正しい指定の要素を返却する */
  #checkSelectionActions(): Array<MdmarkSelectionAction & { index: number }> {
    if (this.#selectionActions === undefined) {
      return [];
    }
    const { actions, error } = checkSelectionActions(this.#selectionActions);
    if (error !== undefined) {
      this.#showNotice(
        renderNotice({ name: error, source: "selection-actions" }),
      );
    }
    return actions;
  }

  /** Lucide に無いアイコンの名前ごとに、記載の警告を配置する */
  #showMissingIcons(missing: Array<{ index: number; name: string }>): void {
    for (const { index, name } of missing) {
      this.#showNotice(
        renderSyntaxWarning({
          mark: `selectionActions[${String(index)}].icon`,
          message: missingIconMessage(name),
        }),
      );
    }
  }

  /** コメントの部品のモジュールを読み込み、イベントを送信する読み込みと保存の関数で `attachComments` を呼ぶ。読み込めなければ通知ブロックを配置して `undefined` を返却する */
  async #attachModule({
    comments,
    buttonsPromise,
  }: {
    comments: MdmarkComment[];
    buttonsPromise: Promise<ResolvedAction[]>;
  }): Promise<CommentsController | undefined> {
    try {
      const [{ module }, buttons] = await Promise.all([
        loadPartModule({ name: "comments", limit: pageModuleLimit() }).catch(
          (error: unknown) => {
            reportPartFailureOnce({ name: "comments", error });
            throw error;
          },
        ),
        buttonsPromise,
      ]);
      return await module.attachComments({
        root: this,
        store: this.#store(comments),
        docId: ELEMENT_DOC_ID,
        drawBody: createCommentBodyDrawer(),
        reveal: openEnclosing,
        closeOnEvent: true,
        ...(this.#matchIgnore === undefined
          ? {}
          : { matchIgnore: this.#matchIgnore }),
        ...(this.#externalForm
          ? {
              onQuote: (quote: MdmarkCommentQuoteDetail) => {
                this.dispatchEvent(
                  new CustomEvent<MdmarkCommentQuoteDetail>(
                    "mdmark-comment-quote",
                    { detail: quote, bubbles: true, composed: true },
                  ),
                );
              },
            }
          : {}),
        ...(buttons.length === 0
          ? {}
          : {
              selectionActions: buttons,
              onSelectionAction: (detail: MdmarkSelectionActionDetail) => {
                this.dispatchEvent(
                  new CustomEvent<MdmarkSelectionActionDetail>(
                    "mdmark-selection-action",
                    { detail, bubbles: true, composed: true },
                  ),
                );
              },
            }),
      });
    } catch {
      this.#showNotice(
        renderNotice({ name: "comments", figure: false, source: "part" }),
      );
      return undefined;
    }
  }

  /** `load` は指定されたコメントを返却し、保存・修正・削除はそれぞれのイベントを送信する読み込みと保存の関数 */
  #store(comments: MdmarkComment[]): MdmarkCommentStore {
    const send = <K extends keyof HTMLElementEventMap>({
      type,
      detail,
    }: {
      type: K;
      detail: EventDetail<K>;
    }): void => {
      this.dispatchEvent(
        new CustomEvent(type, { detail, bubbles: true, composed: true }),
      );
    };
    return {
      load: () => Promise.resolve(comments),
      save: ({ comment }) => {
        send({
          type: "mdmark-comment-save",
          detail: comment,
        });
        return Promise.resolve({ id: "", ...comment });
      },
      ...(this.#editable
        ? {
            update: ({ id, body }: { id: string; body: string }) => {
              send({
                type: "mdmark-comment-edit",
                detail: {
                  id,
                  body,
                },
              });
              return Promise.resolve();
            },
          }
        : {}),
      ...(this.#removable
        ? {
            remove: ({ id }: { id: string }) => {
              send({
                type: "mdmark-comment-remove",
                detail: { id },
              });
              return Promise.resolve();
            },
          }
        : {}),
    };
  }

  /** 要素の子の本文を残し、前に配置した通知ブロックと記載の警告の後ろ（無ければ先頭）に配置する */
  #showNotice(html: string): void {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    const notice = holder.firstElementChild;
    if (notice instanceof HTMLElement) {
      const last = this.#notices.at(-1);
      if (last?.parentNode === this) {
        last.after(notice);
      } else {
        this.prepend(notice);
      }
      this.#notices.push(notice);
    }
  }
}

/** 登録先に `mdmark-comments` が登録されていなければ `MdmarkCommentsElement` を登録する */
export const defineCommentsElement = (
  registry: CustomElementRegistry,
): void => {
  if (registry.get(COMMENTS_ELEMENT_NAME) === undefined) {
    registry.define(COMMENTS_ELEMENT_NAME, MdmarkCommentsElement);
  }
};
