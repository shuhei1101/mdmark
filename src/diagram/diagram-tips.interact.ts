import type { TooltipPlacement } from "../config.ts";
import { contentsOf } from "../shared/focus-target.interact.ts";
import { chooseTipSide } from "../shared/placement.logic.ts";

// ポインターが持ち主とツールチップの間を移る間、閉じるのを待つ時間（ミリ秒）
const CLOSE_DELAY_MS = 150;

// ツールチップと持ち主の間・画面の端との間に空ける幅（px）
const TIP_GAP_PX = 6;
const VIEWPORT_MARGIN_PX = 16;

// 開いているツールチップの線に付ける class
const ACTIVE_CLASS = "is-active";

// 開いているヒントの要素に付ける class
const HINT_OPEN_CLASS = "is-hint-open";

// 全文のツールチップの持ち主（省略した文字）が持つ属性
const FULL_TEXT_ATTRIBUTE = "data-tip-full";

// 埋め込んだ HTML のヒントの持ち主（ブロックの要素のマーカー・行内の要素）と、ツールチップの class
const HINT_OWNER_SELECTOR = ".mdmark-hint-mark, .mdmark-hint-inline";
const HINT_HOST_SELECTOR = ".mdmark-hint-block, .mdmark-hint-inline";
const HINT_TIP_CLASS = "mdmark-hint-tip";

// 埋め込んだ HTML のヒントに操作を付けた回数の通し番号。`id` を重ならせないために使用する
let hintCounter = 0;

/** 図のツールチップ（線の詳細・ノードの説明と入力・処理・出力・ノードの中の用語）と、埋め込んだ HTML のヒント（`div.mdmark-html` を指定したとき）の操作を付け、開いているものを閉じる関数と、操作を削除する関数を返却する。ポインターとフォーカスで開き、上に乗っても消えず、Esc で閉じる。タッチは持ち主のタップで開閉を切り替え、開いている間はツールチップと持ち主の外の `pointerdown` で閉じる。ノードは右上のマーカーの上、ヒントはブロックの要素のマーカーか行内の要素の上でだけ開く。配置する側は `chooseTipSide` が決める。`data-tip-full` を持つ持ち主（省略した文字）は、`placement` によらず上を先にし、もう一度タップしても閉じず、表示する枠か画面の外にある間はツールチップを見せない */
export const attachDiagramTips = ({
  figure,
  placement,
}: {
  /** 図か、埋め込んだ HTML の `div.mdmark-html` */
  figure: HTMLElement;
  /** ツールチップを先に出す側 */
  placement: TooltipPlacement;
}): {
  closeOpen: () => boolean;
  detach: () => void;
} => {
  /** 埋め込んだ HTML のヒントのツールチップを、画面に対して持ち主の上か下（`placement` の側を先に、収まらなければ反対側）に、画面からはみ出さないよう配置する */
  const placeHint = ({
    tip,
    anchor,
  }: {
    tip: HTMLElement;
    anchor: HTMLElement;
  }): void => {
    const a = anchor.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const above = tipSideOf({ a, height, anchor }) === "top";
    const left = Math.max(
      VIEWPORT_MARGIN_PX,
      Math.min(a.left, window.innerWidth - width - VIEWPORT_MARGIN_PX),
    );
    tip.style.left = `${String(left)}px`;
    tip.style.top = `${String(above ? a.top - TIP_GAP_PX - height : a.bottom + TIP_GAP_PX)}px`;
  };

  // 開いている間だけ受け取る。印刷の前は閉じる（紙には出さない）
  const watch = (): void => {
    document.addEventListener("keydown", onKeydown);
    document.addEventListener("pointerdown", onPointerdown, { capture: true });
    // 横にスクロールする埋め込んだ HTML の中のスクロールも受けるため、キャプチャーフェーズで受ける
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    window.addEventListener("beforeprint", close);
  };
  const unwatch = (): void => {
    document.removeEventListener("keydown", onKeydown);
    document.removeEventListener("pointerdown", onPointerdown, {
      capture: true,
    });
    window.removeEventListener("scroll", follow, { capture: true });
    window.removeEventListener("resize", follow);
    window.removeEventListener("beforeprint", close);
  };
  const embedded = figure.classList.contains("mdmark-html");
  const box = figure.querySelector<HTMLElement>(".mdmark-diagram-box");
  const viewport = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-viewport",
  );
  // 埋め込んだ HTML を受けたときは、中の図の部品の分は図の側が扱うので、図の外のヒントだけを確認する
  const tips = new Map<string, HTMLElement>(
    embedded
      ? []
      : [...figure.querySelectorAll<HTMLElement>(".mdmark-diagram-tip")].map(
          (tip) => [tip.dataset["tipFor"] ?? "", tip],
        ),
  );
  // 埋め込んだ HTML のヒントの持ち主（ツールチップを配置する基準にもなる）
  const hintOwners = new Map<string, HTMLElement>();
  const controller = new AbortController();
  const { signal } = controller;
  let current: string | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  // タッチのタップで開いたか。タッチで開いている間は、持ち主のタップ・外の `pointerdown`・Esc だけで閉じる
  let touchOpened = false;

  /** 持ち主の名前から、ツールチップを配置する基準の要素（フォーカスできる要素）を参照する */
  const anchorOf = (owner: string): HTMLElement | null =>
    hintOwners.get(owner) ??
    figure.querySelector<HTMLElement>(
      `[data-tip-owner="${CSS.escape(owner)}"]:not(.mdmark-diagram-wire-hit)`,
    );

  /** ヒントの持ち主の名前から、開いているマーカーを付ける要素（ブロックの要素か行内の要素）を参照する */
  const hintHostOf = (owner: string): Element | null | undefined =>
    hintOwners.get(owner)?.closest(HINT_HOST_SELECTOR);

  /** 持ち主の線 */
  const wireOf = (owner: string): Element | null =>
    figure.querySelector(
      `.mdmark-diagram-wire[data-wire="${CSS.escape(owner)}"]`,
    );

  /** 持ち主の枠とツールチップの高さから、ツールチップを配置する側を決める。省略した文字の全文は、上を先にする */
  const tipSideOf = ({
    a,
    height,
    anchor,
  }: {
    a: DOMRect;
    height: number;
    anchor: HTMLElement;
  }) =>
    chooseTipSide({
      anchorTop: a.top,
      anchorBottom: a.bottom,
      height,
      gap: TIP_GAP_PX,
      viewportHeight: window.innerHeight,
      placement: anchor.hasAttribute(FULL_TEXT_ATTRIBUTE) ? "top" : placement,
    });

  /** 省略した文字が、図の表示する枠か画面の外にある間は、全文のツールチップを見せない */
  const syncVisibility = ({
    tip,
    anchor,
  }: {
    tip: HTMLElement;
    anchor: HTMLElement;
  }): void => {
    if (!viewport || !anchor.hasAttribute(FULL_TEXT_ATTRIBUTE)) {
      return;
    }
    const a = anchor.getBoundingClientRect();
    const screen = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const visible = [screen, viewport.getBoundingClientRect()].every(
      (frame) =>
        a.bottom > frame.top &&
        a.top < frame.bottom &&
        a.right > frame.left &&
        a.left < frame.right,
    );
    tip.style.visibility = visible ? "" : "hidden";
  };

  /** ツールチップを持ち主の上か下（`placement` の側を先に、収まらなければ反対側）に、画面からはみ出さないよう配置する */
  const place = ({
    tip,
    anchor,
  }: {
    tip: HTMLElement;
    anchor: HTMLElement;
  }): void => {
    // ノードのマーカーは、マーカーでなくノードに付けて配置する
    const target = anchor.classList.contains("mdmark-diagram-info")
      ? (anchor.closest<HTMLElement>(".mdmark-diagram-node") ?? anchor)
      : anchor;
    syncVisibility({ tip, anchor });
    if (tip.classList.contains(HINT_TIP_CLASS)) {
      placeHint({ tip, anchor: target });
      return;
    }
    if (!box) {
      return;
    }
    const a = target.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const above = tipSideOf({ a, height, anchor }) === "top";
    const left = Math.max(
      VIEWPORT_MARGIN_PX,
      Math.min(a.left, window.innerWidth - width - VIEWPORT_MARGIN_PX),
    );
    tip.style.left = `${String(left - b.left)}px`;
    tip.style.top = `${String((above ? a.top - TIP_GAP_PX - height : a.bottom + TIP_GAP_PX) - b.top)}px`;
  };

  /** ツールチップを閉じ、持ち主の線の強調を解除する */
  const close = (): void => {
    clearTimeout(closeTimer);
    if (current === undefined) {
      return;
    }
    const tip = tips.get(current);
    if (tip) {
      tip.hidden = true;
    }
    wireOf(current)?.classList.remove(ACTIVE_CLASS);
    hintHostOf(current)?.classList.remove(HINT_OPEN_CLASS);
    current = undefined;
    touchOpened = false;
    unwatch();
  };

  /** ほかのツールチップを閉じてから、この持ち主のツールチップを開く */
  const open = (owner: string): void => {
    clearTimeout(closeTimer);
    if (owner === current) {
      return;
    }
    close();
    const tip = tips.get(owner);
    const anchor = anchorOf(owner);
    if (!tip || !anchor) {
      return;
    }
    tip.hidden = false;
    place({ tip, anchor });
    wireOf(owner)?.classList.add(ACTIVE_CLASS);
    hintHostOf(owner)?.classList.add(HINT_OPEN_CLASS);
    current = owner;
    watch();
  };

  /** ポインターもフォーカスも持ち主とツールチップを離れたら、少し待って閉じる */
  const closeLater = (): void => {
    if (touchOpened) {
      return;
    }
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      const tip = current === undefined ? undefined : tips.get(current);
      const anchor = current === undefined ? null : anchorOf(current);
      if (
        tip?.matches(":hover, :focus-within") ||
        anchor?.matches(":hover, :focus")
      ) {
        return;
      }
      close();
    }, CLOSE_DELAY_MS);
  };

  // 持ち主の要素と名前。外の `pointerdown` を見分けるために使用する
  const ownerNames = new Map<Element, string>();

  /** 持ち主にポインターとフォーカスの操作を付ける。タッチは `pointerenter`・`pointerleave` で開閉せず、`pointerdown` で切り替える（iOS の Safari はタップした持ち主に `:hover` を残すため） */
  const bind = ({
    owner,
    name,
  }: {
    owner: HTMLElement;
    name: string;
  }): void => {
    // map の線の押せる範囲は区間ごとの帯に分かれ、持ち主は最も長い区間の帯だけのため、ポインターは線ごとの g で受ける
    const pointerArea = owner.closest<HTMLElement>("g.map-wire-hit") ?? owner;
    ownerNames.set(pointerArea, name);
    pointerArea.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType !== "touch") {
          open(name);
        }
      },
      { signal },
    );
    pointerArea.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType !== "touch") {
          closeLater();
        }
      },
      { signal },
    );
    pointerArea.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType !== "touch") {
          return;
        }
        if (current === name) {
          // 省略した文字は、もう一度押しても全文を出したままにする
          if (owner.hasAttribute(FULL_TEXT_ATTRIBUTE)) {
            touchOpened = true;
          } else {
            close();
          }
        } else {
          open(name);
          touchOpened = current === name;
        }
      },
      { signal },
    );
    owner.addEventListener(
      "focus",
      () => {
        open(name);
      },
      { signal },
    );
    owner.addEventListener("blur", closeLater, { signal });
  };

  // 持ち主: 線のラベル・透明の太い線・ノードのマーカー・ノードの中の用語（埋め込んだ HTML の中の図は、図の側が扱う）
  for (const owner of embedded
    ? []
    : figure.querySelectorAll<HTMLElement>("[data-tip-owner]")) {
    bind({ owner, name: owner.dataset["tipOwner"] ?? "" });
  }
  // 埋め込んだ HTML のヒント: ツールチップの `id` を、ページの中で一意な値にもう一度振って持ち主と結ぶ
  if (embedded) {
    hintCounter += 1;
    const owners = [
      ...figure.querySelectorAll<HTMLElement>(HINT_OWNER_SELECTOR),
    ].filter((owner) => !owner.closest("figure.mdmark-diagram"));
    owners.forEach((...[owner, position]) => {
      const tip = figure.querySelector<HTMLElement>(
        `#${CSS.escape(owner.getAttribute("aria-describedby") ?? "")}`,
      );
      if (!tip) {
        return;
      }
      const name = `mdmark-hint-${String(hintCounter)}-${String(position + 1)}`;
      tip.id = name;
      owner.setAttribute("aria-describedby", name);
      tips.set(name, tip);
      hintOwners.set(name, owner);
      bind({ owner, name });
    });
  }
  for (const tip of tips.values()) {
    tip.addEventListener(
      "pointerenter",
      () => {
        clearTimeout(closeTimer);
      },
      {
        signal,
      },
    );
    tip.addEventListener("pointerleave", closeLater, { signal });
    tip.addEventListener("focusout", closeLater, { signal });
  }

  /** 開いているツールチップの中の要素へ、持ち主の直後にあるように Tab キーで出入りする。ツールチップは図の枠線の内側の末尾にあり、DOM の順が持ち主の直後でないため */
  const moveFocus = ({
    event,
    owner,
  }: {
    event: KeyboardEvent;
    owner: string;
  }): void => {
    const tip = tips.get(owner);
    const anchor = anchorOf(owner);
    const targets = tip ? contentsOf(tip) : [];
    const first = targets[0];
    if (!anchor || !first) {
      return;
    }
    const active = document.activeElement;
    if (active === anchor && !event.shiftKey) {
      event.preventDefault();
      first.focus();
    } else if (active === first && event.shiftKey) {
      event.preventDefault();
      anchor.focus();
    } else if (active === targets.at(-1) && !event.shiftKey) {
      // 既定の動きは止めず、持ち主の次の移動先へブラウザに移させる
      anchor.focus();
    }
  };

  /** Esc: 開いているツールチップを閉じる。フォーカスは持ち主に残し、ツールチップの中にあったときは持ち主へ戻す。Tab: ツールチップの中へ出入りする */
  const onKeydown = (event: KeyboardEvent): void => {
    if (current === undefined) {
      return;
    }
    if (event.key === "Tab") {
      moveFocus({ event, owner: current });
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (tips.get(current)?.contains(document.activeElement)) {
        anchorOf(current)?.focus();
      }
      close();
    }
  };
  /** 開いているツールチップと持ち主の外の `pointerdown`: 閉じる。持ち主の `pointerdown` より先に受けるため、キャプチャーフェーズで受ける */
  const onPointerdown = (event: PointerEvent): void => {
    if (current === undefined || !(event.target instanceof Node)) {
      return;
    }
    if (tips.get(current)?.contains(event.target)) {
      return;
    }
    for (const [owner, name] of ownerNames) {
      if (name === current && owner.contains(event.target)) {
        return;
      }
    }
    close();
  };
  /** 図を動かしたとき・画面をスクロールしたとき: 開いているツールチップを持ち主に付いて動かす */
  const follow = (): void => {
    if (current === undefined) {
      return;
    }
    const tip = tips.get(current);
    const anchor = anchorOf(current);
    if (tip && anchor) {
      place({ tip, anchor });
    }
  };
  viewport?.addEventListener("scroll", follow, { passive: true, signal });

  return {
    closeOpen: () => {
      if (current === undefined) {
        return false;
      }
      close();
      return true;
    },
    detach: () => {
      close();
      controller.abort();
    },
  };
};
