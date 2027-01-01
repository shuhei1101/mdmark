import { createCommentBodyDrawer } from "./comments/comment-body.ts";
import type { CommentsController } from "./comments/index.ts";
import {
  checkCommentOptions,
  type MdmarkCommentStore,
  type MdmarkCommentsHandle,
} from "./comments/spec.ts";
import type { ResolvedConfig } from "./config.ts";
import type { MapState } from "./map/state.ts";
import { mountModuleLimit, pageModuleLimit } from "./module-limit.ts";
import {
  loadPartModule,
  reportPartFailure,
  reportPartFailureOnce,
} from "./part-modules.ts";
import type { ResolveIdLink } from "./render/sanitize.ts";
import { openEnclosing } from "./section/section.interact.ts";
import type { MdmarkIconNode } from "./shared/icon-node.logic.ts";
import { renderNotice } from "./shared/notice.part.ts";
import { continueReadingPosition } from "./shared/reading-position.interact.ts";
import type { TimeoutLimit } from "./shared/timeout.logic.ts";
import {
  checkViewOptions,
  type MdmarkViewHandle,
  type MdmarkViewOptions,
} from "./views/spec.ts";

/** `mountView` と `mountComments` が呼んだ要素から、まだ片付けていない戻り値を参照する。同じ要素への 2 回目の呼び出しが前を片付けるのに使用する */
const mountedViews = new WeakMap<HTMLElement, MdmarkViewHandle>();
const mountedComments = new WeakMap<HTMLElement, MdmarkCommentsHandle>();

/** 呼び出しの戻り値の片付けの関数を、2 回目以降は何もしない関数に包む */
const once = (detach: () => void): (() => void) => {
  let done = false;
  return () => {
    if (!done) {
      done = true;
      detach();
    }
  };
};

/** 要素の中にビューを描く。引数を同期で検め、ビューの部品のモジュールを読み込んで描く */
export const mountView = ({
  el,
  ...opts
}: MdmarkViewOptions & { el: HTMLElement }): Promise<MdmarkViewHandle> => {
  checkViewOptions({ el, ...opts });
  // 同じ要素へ 2 回目の呼び出しは、前を先に片付ける
  mountedViews.get(el)?.destroy();
  let stop: (() => void) | undefined;
  let destroyed = false;
  const handle: MdmarkViewHandle = {
    destroy: () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      stop?.();
      if (mountedViews.get(el) === handle) {
        mountedViews.delete(el);
      }
    },
  };
  mountedViews.set(el, handle);
  return loadPartModule({ name: "view", limit: pageModuleLimit() }).then(
    ({ module }) => {
      // 読み込みを待つ間に片付けたら、描かない
      if (!destroyed) {
        stop = once(module.drawView({ el, opts }));
      }
      return handle;
    },
    (error: unknown) => {
      destroyed = true;
      mountedViews.delete(el);
      const notice = document.createElement("div");
      notice.className = "mdmark";
      notice.innerHTML = renderNotice({
        name: "view",
        figure: false,
        source: "part",
      });
      el.replaceChildren(notice);
      reportPartFailure({ name: "view", error });
      throw error;
    },
  );
};

/** 要素の中の選んだ箇所にコメントを付けられるようにする。引数を同期で検め、コメントの部品のモジュールを読み込んで付ける */
export const mountComments = ({
  el,
  ...opts
}: {
  el: HTMLElement;
  store: MdmarkCommentStore;
  docId: string;
  matchIgnore?: string;
}): Promise<MdmarkCommentsHandle> => {
  checkCommentOptions({ el, ...opts });
  mountedComments.get(el)?.destroy();
  let stop: (() => void) | undefined;
  let destroyed = false;
  // `await` の間に `destroy` が書き換えるため、関数で読む
  const isDestroyed = (): boolean => destroyed;
  const handle: MdmarkCommentsHandle = {
    destroy: () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      stop?.();
      if (mountedComments.get(el) === handle) {
        mountedComments.delete(el);
      }
    },
  };
  mountedComments.set(el, handle);
  return loadPartModule({ name: "comments", limit: pageModuleLimit() }).then(
    async ({ module }) => {
      if (isDestroyed()) {
        return handle;
      }
      const { detach: detachComments } = await module.attachComments({
        root: el,
        store: opts.store,
        docId: opts.docId,
        drawBody: createCommentBodyDrawer(),
        ...(opts.matchIgnore === undefined
          ? {}
          : { matchIgnore: opts.matchIgnore }),
      });
      const detach = once(detachComments);
      // 読み込みを待つ間に片付けたら、付けたマーカーをすぐ削除する
      if (isDestroyed()) {
        detach();
      } else {
        stop = detach;
      }
      return handle;
    },
    (error: unknown) => {
      destroyed = true;
      mountedComments.delete(el);
      reportPartFailure({ name: "comments", error });
      throw error;
    },
  );
};

/** `attachParts` に指定する、`mount` ごとに 1 つ作る記録 */
export type PartsWarned = {
  /** コメントの機能に読み込みと保存の関数が要ることを出したか */
  missingStore: boolean;
};

/** `attachParts` の戻り値 */
export type PartsHandle = {
  /** 付けた部品を削除する。読み込みを待っている間に呼ぶと、読み込めた後に付けない */
  detach: () => void;
  /** 付けたコメントの `reload` を呼ぶ。コメントを付けていないときは解決した Promise を返却する */
  reloadComments: () => Promise<void>;
  /** 付けたコメントの `focus` を呼ぶ。コメントを付けていないときは何もしない */
  focusComment: (id: string) => void;
  /** ビューと map の図を付け終え、呼んだ時点で空の図のアイコンを読み込み終えたら解決する。読み込めない場合と、付けるものが無い場合も解決する。コメントは待たない */
  whenDrawn: () => Promise<void>;
};

/** map の部品を読み込めないか、図を描く処理が失敗したとき、コードブロックが残る map の範囲ごとにコードブロック（`code` の機能がオフなら `pre`）の前へ通知ブロックを配置する（コードブロックは残す） */
const placeMapNotices = (root: HTMLElement): void => {
  for (const range of root.querySelectorAll<HTMLElement>("div.mdmark-map")) {
    const code =
      range.querySelector<HTMLElement>("div.mdmark-code") ??
      range.querySelector<HTMLElement>("pre");
    if (
      !code ||
      code.previousElementSibling?.classList.contains("mdmark-notice")
    ) {
      continue;
    }
    code.insertAdjacentHTML(
      "beforebegin",
      renderNotice({ name: "map", figure: true, source: "part" }),
    );
  }
};

/** 部品のモジュールの読み込みを待つ上限。設定が無い場合はページ全体の既定 */
const partLimit = (config: ResolvedConfig | undefined): TimeoutLimit =>
  config === undefined ? pageModuleLimit() : mountModuleLimit(config);

/** `mount` が描くたびに呼ぶ。ビューのマーカーとコメントの機能があるときだけ部品のモジュールを読み込んで付け、削除する関数と付けたコメントの操作を返却する */
export const attachParts = ({
  root,
  features,
  commentStore,
  docId,
  isCurrent,
  warned,
  config,
  resolveIdLink,
  icons,
  mapStates,
}: {
  /** 描いた要素 */
  root: HTMLElement;
  /** 文書で決まった機能のオン・オフ */
  features: Record<string, boolean>;
  /** `mount` に指定されたコメントの読み込みと保存の関数 */
  commentStore?: MdmarkCommentStore | undefined;
  /** `mount` に指定された文書の ID */
  docId?: string | undefined;
  /** 描いた文書がまだ今のものか */
  isCurrent: () => boolean;
  /** `mount` ごとに記録する、読み込みと保存の関数が無いことを出したか */
  warned: PartsWarned;
  /** 既定を当てた設定（map の図が使う） */
  config?: ResolvedConfig | undefined;
  /** `mount` の `resolveIdLink`（map のノードの `id:` のリンク先を URL に変える） */
  resolveIdLink?: ResolveIdLink | undefined;
  /** `mount` の `icons`（map の図のまとめていない名前のアイコンを先にここから探す） */
  icons?: Record<string, MdmarkIconNode> | undefined;
  /** map の図の状態の記録（`DocumentStates` の `mapStates`。省くと `attachMap` ごとに空の記録） */
  mapStates?: Map<string, Partial<MapState>> | undefined;
}): PartsHandle => {
  const detachers: Array<() => void> = [];
  let detached = false;
  // 付けたコメントの操作と、それを得るまでの待ち（読み込めない・削除したときは `undefined` で解決する）
  let comments: CommentsController | undefined;
  let commentsReady: Promise<CommentsController | undefined> | undefined;
  // ビューと map の図を付け終えるまでの待ち
  const attaching: Array<Promise<void>> = [];
  // 図のアイコンの読み込みを待つ関数（map の図を付けたときに受け取る）
  let whenIconsReady: (() => Promise<void>) | undefined;
  const active = (): boolean => !detached && isCurrent();
  const limit = partLimit(config);

  if (features["views"] === true && root.querySelector("div.mdmark-view")) {
    const attached = loadPartModule({ name: "view", limit })
      .then(({ module }) => {
        if (!active()) {
          return;
        }
        for (const view of root.querySelectorAll<HTMLElement>(
          "div.mdmark-view",
        )) {
          detachers.push(
            continueReadingPosition({
              element: root,
              redraw: () => module.attachView(view),
            }),
          );
        }
      })
      .catch((error: unknown) => {
        reportPartFailureOnce({ name: "view", error });
      });
    attaching.push(attached);
  }
  if (
    features["map"] === true &&
    config !== undefined &&
    root.querySelector("div.mdmark-map")
  ) {
    const attached = loadPartModule({ name: "map", limit })
      .then(({ module }) => {
        if (active())
          detachers.push(
            continueReadingPosition({
              element: root,
              redraw: () =>
                module.attachMap({
                  root,
                  config,
                  hooks: {
                    resolveIdLink,
                    icons,
                    moduleLimit: limit,
                    states: mapStates,
                    onError: (error) => {
                      placeMapNotices(root);
                      console.error("[mdmark] map の図を描けません", error);
                    },
                    onIcons: (wait) => {
                      whenIconsReady = wait;
                    },
                  },
                }),
            }),
          );
      })
      .catch((error: unknown) => {
        if (active()) {
          placeMapNotices(root);
        }
        reportPartFailureOnce({ name: "map", error });
      });
    attaching.push(attached);
  }
  if (features["comments"] === true) {
    if (commentStore === undefined || docId === undefined) {
      if (!warned.missingStore) {
        warned.missingStore = true;
        console.error(
          "[mdmark] コメントの機能には、mount に commentStore（コメントの読み込みと保存の関数）を指定する必要があります",
        );
      }
    } else {
      commentsReady = loadPartModule({ name: "comments", limit })
        .then(async ({ module }) => {
          if (!active()) {
            return undefined;
          }
          const controller = await module.attachComments({
            root,
            store: commentStore,
            docId,
            drawBody: createCommentBodyDrawer({ resolveIdLink }),
            reveal: openEnclosing,
            margin: true,
          });
          // 待つ間に削除したら、得た削除する関数をすぐ呼ぶ
          if (!active()) {
            controller.detach();
            return undefined;
          }
          detachers.push(controller.detach);
          comments = controller;
          return controller;
        })
        .catch((error: unknown) => {
          reportPartFailureOnce({ name: "comments", error });
          return undefined;
        });
    }
  }

  return {
    detach: () => {
      detached = true;
      for (const detach of detachers.splice(0).reverse()) {
        detach();
      }
      // 拡張の `draw` から呼んだ `mountView`・`mountComments` も片付ける
      for (const el of root.querySelectorAll<HTMLElement>("*")) {
        mountedViews.get(el)?.destroy();
        mountedComments.get(el)?.destroy();
      }
    },
    reloadComments: async () => {
      const controller = await commentsReady;
      if (controller && !detached) {
        await controller.reload();
      }
    },
    focusComment: (id) => {
      if (comments && !detached) {
        comments.focus(id);
      }
    },
    whenDrawn: async () => {
      await Promise.all(attaching);
      await whenIconsReady?.();
    },
  };
};
