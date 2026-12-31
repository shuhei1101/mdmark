import type { TooltipPlacement } from "../config.ts";
import { iconSvg } from "../shared/icons.part.ts";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { ownedElements } from "../shared/own-scope.interact.ts";
import {
  findScrollContainer,
  type ScrollContainer,
} from "../shared/scroller.interact.ts";
import { readStickyTop, stickyTopSteps } from "../shared/sticky-top.ts";
import {
  attachZoomSteps,
  type ZoomControl,
  type ZoomInset,
} from "../shared/zoom.interact.ts";
import { PANEL_CLOSE_LABEL, PANEL_OPEN_LABEL } from "./diagram.part.ts";
import {
  attachDiagramResize,
  diagramHeightKey,
} from "./diagram-resize.interact.ts";
import { attachDiagramTips } from "./diagram-tips.interact.ts";
import { ZOOM } from "./geometry.ts";
import { attachLabelOverflowSteps } from "./label-overflow.interact.ts";

export { ZOOM };

// 倍率を比べるときの誤差
const ZOOM_EPSILON = 0.001;

// 文字を選べる所（ここではドラッグを始めない）
const TEXT_SELECTOR =
  ".mdmark-diagram-node-kind, .mdmark-diagram-node-name, .mdmark-diagram-node-sub, .mdmark-diagram-label, .mdmark-diagram-axis-text, .mdmark-diagram-value-text, .mdmark-term, .mdmark-mermaid svg text, .mdmark-mermaid svg tspan, .mdmark-mermaid svg foreignObject *";

// 操作を付けた回数の通し番号。`id` を重ならせないために使用する
let attachCounter = 0;

/** 図の中身を再描画したときに `figure` へ送信するイベント（ツールチップをもう一度付ける） */
export const DIAGRAM_REDRAW_EVENT = "mdmark-diagram-redraw";

/** 読み込めないノードの画像を削除して名前だけにする（`error` は伝わらないため捕捉の段で受ける） */
const removeBrokenNodeImage = (event: Event): void => {
  const target = event.target;
  if (
    target instanceof HTMLImageElement &&
    target.classList.contains("mdmark-diagram-node-img")
  ) {
    target.remove();
  }
};

/** 図の `id` の頭 `from` を `to` にもう一度振り、それを指す属性も合わせて修正する */
export const renumberIds = ({
  scope,
  from,
  to,
}: {
  scope: HTMLElement;
  from: string;
  to: string;
}): void => {
  if (from === "") {
    return;
  }
  const head = `${from}-`;
  const swap = (value: string): string =>
    value.startsWith(head) ? `${to}-${value.slice(head.length)}` : value;
  for (const element of scope.querySelectorAll("[id]")) {
    element.id = swap(element.id);
  }
  if (scope.id) {
    scope.id = swap(scope.id);
  }
  for (const name of [
    "aria-describedby",
    "aria-details",
    "aria-labelledby",
    "aria-controls",
    "for",
  ]) {
    for (const element of [scope, ...scope.querySelectorAll(`[${name}]`)]) {
      const value = element.getAttribute(name);
      if (value !== null) {
        element.setAttribute(name, value.split(/\s+/).map(swap).join(" "));
      }
    }
  }
  // 矢じり（線の端の記号を含む）と塗りの模様の参照
  for (const name of ["marker-start", "marker-end", "fill"]) {
    for (const element of scope.querySelectorAll(`[${name}]`)) {
      const value = element.getAttribute(name) ?? "";
      element.setAttribute(name, value.replace(`url(#${head}`, `url(#${to}-`));
    }
  }
};

/** 参加者の行を文書のスクロールでも留める図の、表示する枠をスクロールさせる場所（全画面のモーダルと、参加者の行の無い図は `undefined`）を検索する処理 */
const headsScrollerSteps = function* ({
  figure,
  options,
}: {
  figure: HTMLElement;
  options: { modal: boolean; heads: HTMLElement | null };
}): LayoutSteps<ScrollContainer | undefined> {
  if (options.modal || !options.heads) return undefined;
  yield "read";
  const scroller = findScrollContainer(figure);
  yield "write";
  return scroller;
};

/** スクロールする場所の `scroll` を受け取る */
const listenScroller = ({
  scroller,
  listener,
  signal,
}: {
  scroller: ScrollContainer | undefined;
  listener: () => void;
  signal: AbortSignal;
}): void => {
  if (!scroller) return;
  (scroller.page ? window : scroller.target).addEventListener(
    "scroll",
    listener,
    { passive: true, signal },
  );
};

/** シーケンス図の参加者の行を表示する枠の上端から下げる幅（px）。表示する枠の中を縦に動かした分と、文書のスクロールで表示する枠の上端が留める位置より上へ出た分の大きいほうで、表示する枠の下端より下へは出さない */
const headsOffset = (target: {
  viewport: HTMLElement;
  heads: HTMLElement;
  scroller: ScrollContainer | undefined;
  scale: number;
  /** `--mdmark-sticky-top` の px */
  stickyTop: number;
  /** 表示する枠の中身の上端から、図の本体の上端までの長さ（px） */
  stageTop: number;
}): number => {
  const { viewport, heads, scroller, scale, stickyTop, stageTop } = target;
  if (!scroller) return Math.max(0, viewport.scrollTop - stageTop);
  const top = scroller.page ? 0 : scroller.target.getBoundingClientRect().top;
  const page = top + stickyTop - viewport.getBoundingClientRect().top;
  const limit =
    viewport.clientHeight - heads.clientHeight * scale + viewport.scrollTop;
  const offset = Math.max(
    viewport.scrollTop,
    Math.min(viewport.scrollTop + page, limit),
  );
  return Math.max(0, offset - stageTop);
};

/** シーケンス図の参加者の行を留める位置（`--mdmark-sticky-top` の px）を、付けたときと画面の大きさが変わったときだけ求めて返却する関数。参加者の行を持たない図では 0 */
const trackStickyTopSteps = function* ({
  figure,
  enabled,
  onResize,
  signal,
}: {
  figure: HTMLElement;
  enabled: boolean;
  onResize: () => void;
  signal: AbortSignal;
}): LayoutSteps<() => number> {
  if (!enabled) return () => 0;
  let value = yield* stickyTopSteps(figure);
  window.addEventListener(
    "resize",
    () => {
      value = readStickyTop(figure);
      onResize();
    },
    { passive: true, signal },
  );
  return () => value;
};

/** 開閉のボタン: 押すたびにパネルを開閉し、開閉のボタンの状態とスクリーンリーダー向けの名前を合わせる */
const attachPanelToggle = ({
  figure,
  signal,
}: {
  figure: HTMLElement;
  signal: AbortSignal;
}): void => {
  const panel = figure.querySelector<HTMLElement>(".mdmark-diagram-tools");
  const more = figure.querySelector<HTMLButtonElement>('[data-tool="more"]');
  more?.addEventListener(
    "click",
    () => {
      const open = !panel?.hasAttribute("data-open");
      panel?.toggleAttribute("data-open", open);
      more.setAttribute("aria-expanded", String(open));
      more.setAttribute(
        "aria-label",
        open ? PANEL_CLOSE_LABEL : PANEL_OPEN_LABEL,
      );
    },
    { signal },
  );
};

/** `data-wheel-zoom` の図: 図の上のホイールでページのスクロールを止め、ポインターの位置を中心に拡大・縮小する（倍率の範囲はボタンと同じ） */
const attachWheelZoom = ({
  figure,
  viewport,
  zoom,
  signal,
}: {
  figure: HTMLElement;
  viewport: HTMLElement;
  zoom: ZoomControl;
  signal: AbortSignal;
}): void => {
  viewport.addEventListener(
    "wheel",
    (event) => {
      // 図を描いた後に `data-wheel-zoom` を付ける図（map の図のカスタム要素）もあるため、受け取るたびに確かめる
      if (event.deltaY === 0 || !figure.hasAttribute("data-wheel-zoom")) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      const rect = viewport.getBoundingClientRect();
      const offsetX = event.clientX - rect.left;
      const offsetY = event.clientY - rect.top;
      const before = zoom.ratio() * zoom.fit();
      const px = (viewport.scrollLeft + offsetX) / before;
      const py = (viewport.scrollTop + offsetY) / before;
      zoom.setRatio(
        zoom.ratio() * (event.deltaY < 0 ? ZOOM.step : 1 / ZOOM.step),
      );
      const after = zoom.ratio() * zoom.fit();
      viewport.scrollLeft = px * after - offsetX;
      viewport.scrollTop = py * after - offsetY;
    },
    { passive: false, capture: true, signal },
  );
};

/** Raw のボタン: 押すたびに図と記法（`data-raw-source`）を切り替える。倍率・位置・開閉は保つ */
const attachRawToggle = ({
  figure,
  viewport,
  signal,
}: {
  figure: HTMLElement;
  viewport: HTMLElement;
  signal: AbortSignal;
}): void => {
  const sizer = viewport.querySelector<HTMLElement>(".mdmark-diagram-sizer");
  if (!sizer) {
    return;
  }
  // 図を描いた後に Raw のボタンを足す図（map の図のカスタム要素）もあるため、押下を図で受け取る
  figure.addEventListener(
    "click",
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>(
              ".mdmark-diagram-tools .mdmark-code-raw",
            )
          : null;
      if (!button || !figure.contains(button)) {
        return;
      }
      const shown = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(shown));
      sizer.hidden = shown;
      viewport.querySelector(".mdmark-diagram-raw")?.remove();
      if (shown) {
        const pre = document.createElement("pre");
        pre.className = "mdmark-diagram-raw";
        pre.tabIndex = 0;
        pre.setAttribute("aria-label", "元の記法");
        const code = document.createElement("code");
        code.textContent = figure.dataset["rawSource"] ?? "";
        pre.append(code);
        viewport.append(pre);
      }
    },
    { signal },
  );
};

/** 高さいっぱいの図（一番近い `mdmark-map` の要素が `data-fill` を持つ図。ほかの祖先の `data-fill` は参照しない）の印を付け、リサイズハンドルを隠す */
const attachFill = ({
  figure,
  viewport,
  modal,
}: {
  figure: HTMLElement;
  viewport: HTMLElement;
  modal: boolean;
}): {
  /** 高さいっぱいの図か */
  enabled: boolean;
  /** CSS が決める残りの高さで描いている間（`data-fill-fallback` を持たない間）は真 */
  filling: () => boolean;
  /** 要素の大きさが変わるたびに確認し直して `onChange` を呼ぶ（付けたときも 1 回呼ぶ） */
  observe: (args: { onChange: () => void; signal: AbortSignal }) => void;
} => {
  const host = modal
    ? null
    : figure.closest<HTMLElement>("mdmark-map[data-fill]");
  figure.toggleAttribute("data-fill", host !== null);
  figure.removeAttribute("data-fill-fallback");
  if (host === null) {
    return { enabled: false, filling: () => false, observe: () => {} };
  }
  const handle = figure.querySelector<HTMLElement>(".mdmark-diagram-resize");
  if (handle) {
    handle.hidden = true;
  }
  /** 要素に高さが無く表示する枠の高さが 0 になるときは、`fill` の無い図と同じ高さで描く（`data-fill-fallback`）。高さいっぱいで描くときに削除した高さは、呼び出し側が同じ処理の中で付け直す */
  const check = (): void => {
    const { height, maxHeight } = viewport.style;
    figure.removeAttribute("data-fill-fallback");
    viewport.style.height = "";
    viewport.style.maxHeight = "";
    figure.toggleAttribute("data-fill-fallback", viewport.clientHeight === 0);
    // fill の無い図と同じ高さで描く間は、拡大・縮小した後に attachView が付けた高さを保つ
    if (figure.hasAttribute("data-fill-fallback")) {
      viewport.style.height = height;
      viewport.style.maxHeight = maxHeight;
    }
  };
  check();
  return {
    enabled: true,
    filling: () => !figure.hasAttribute("data-fill-fallback"),
    observe: ({ onChange, signal }) => {
      const observer = new ResizeObserver(() => {
        check();
        onChange();
      });
      observer.observe(host);
      signal.addEventListener("abort", () => {
        observer.disconnect();
      });
      onChange();
    },
  };
};

/** 図 1 つの保った高さと、変えた高さを保つ関数。保つ先は指定する側が決める */
export type DiagramHeightRecord = {
  /** 図を付けたときに適用する保った高さ（px）。無ければ `undefined` */
  kept: number | undefined;
  /** リサイズハンドルで高さを変えるたびに、変えた高さ（px の整数）で呼ぶ */
  save: (height: number) => void;
};

/** map の図のみ、図の外へはみ出すラベルを図の大きさに含める処理 */
const mapOverflowSteps = function* (
  options: Parameters<typeof attachLabelOverflowSteps>[0],
): LayoutSteps<void> {
  if (options.figure.dataset["diagram"] !== "map") return;
  yield* attachLabelOverflowSteps(options);
  yield "write";
};

/** 図 1 つの倍率と位置の操作（右上のボタン・キー・ドラッグ・リサイズハンドル）と、グループのタイトルを上端に留める処理を付け、操作と監視を解除する関数を返却する処理 */
const attachViewSteps = function* ({
  figure,
  options,
}: {
  figure: HTMLElement;
  options: {
    modal: boolean;
    /** ドラッグで動かし始めたときに呼ぶ（開いているツールチップを閉じる） */
    onPanStart?: () => void;
    /** リサイズハンドルで変えた高さの読み書き */
    heightRecord?: DiagramHeightRecord;
  };
}): LayoutSteps<() => void> {
  const { modal, onPanStart, heightRecord } = options;
  const viewport = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-viewport",
  );
  const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-stage");
  const heads = figure.querySelector<HTMLElement>(".mdmark-diagram-seq-heads");
  const box = figure.querySelector<HTMLElement>(".mdmark-diagram-box");
  if (!viewport || !stage || !box) {
    return () => {};
  }
  const content = {
    width: Number.parseFloat(stage.style.width),
    height: Number.parseFloat(stage.style.height),
  };
  let scale = 1;
  let inset: ZoomInset = { left: 0, right: 0, top: 0, bottom: 0 };
  /** 図の外へはみ出すラベルを含む、等倍の図の高さ */
  const fullHeight = (): number => content.height + inset.top + inset.bottom;
  // リサイズハンドルで変えた高さ（変えていなければ `null`）
  let userHeight: number | null = null;
  const fill = attachFill({ figure, viewport, modal });
  const filling = fill.filling;
  /** 倍率に合わせて表示する枠の高さを書き換えるか（全画面と、高さいっぱいの図では書き換えない） */
  const sizesViewport = (): boolean => !modal && !filling();
  const scroller = yield* headsScrollerSteps({
    figure,
    options: { modal, heads },
  });
  // 留める位置は付けたときと画面の大きさが変わったときだけ求め、スクロールでは保持した値を使用する
  let stickyTop = (): number => 0;
  /** シーケンス図の相手の名前の行を、表示する枠の上端に留める処理（図の座標で縦に動いた分だけ下げる） */
  const stickHeadsSteps = function* (): LayoutSteps<void> {
    if (!heads) {
      return;
    }
    yield "read";
    const offset = headsOffset({
      viewport,
      heads,
      scroller,
      scale,
      stickyTop: stickyTop(),
      stageTop: inset.top * scale,
    });
    yield "write";
    heads.style.transform = `translateY(${String(Math.round(offset) / scale)}px)`;
    heads.classList.toggle("is-stuck", offset > 0);
  };
  const stickHeads = (): void => {
    runLayoutSteps([stickHeadsSteps()]);
  };

  /** 倍率が変わったとき: 文書の中では表示する枠の高さを合わせ、相手の名前の行をもう一度留める処理 */
  const onChange = function* ({
    zoom,
    fit,
    inset: added,
  }: {
    zoom: number;
    fit: number;
    inset: ZoomInset;
  }): LayoutSteps<void> {
    scale = zoom;
    inset = added;
    if (sizesViewport()) {
      // 全体が収まる倍率では、高さを全体が収まる高さと `--mdmark-diagram-max-height` の小さいほうにする
      if (Math.abs(zoom - fit) < ZOOM_EPSILON && userHeight === null) {
        viewport.style.maxHeight = "";
        yield "read";
        const cap = Number.parseFloat(getComputedStyle(viewport).maxHeight);
        yield "write";
        const height = fullHeight() * fit;
        viewport.style.height = `${String(Number.isNaN(cap) ? height : Math.min(height, cap))}px`;
      }
      // 利用側が高さを変えたときに図の全体が収まる高さまで広げられるよう、上限を今の倍率の図の高さにする（map の図は上限を持たず、ドラッグした分だけ広げる）
      viewport.style.maxHeight =
        figure.dataset["diagram"] === "map"
          ? "none"
          : `${String(fullHeight() * zoom)}px`;
    }
    yield* stickHeadsSteps();
  };

  const controller = new AbortController();
  viewport.addEventListener("scroll", stickHeads, {
    passive: true,
    signal: controller.signal,
  });
  listenScroller({ scroller, listener: stickHeads, signal: controller.signal });
  stickyTop = yield* trackStickyTopSteps({
    figure,
    enabled: heads !== null,
    onResize: stickHeads,
    signal: controller.signal,
  });

  const zoom = yield* attachZoomSteps({
    viewport,
    content: stage,
    size: content,
    tools: figure,
    onChange,
    ...(onPanStart ? { onPanStart } : {}),
    // 文書の中は幅だけで決め、リサイズハンドルで高さを変えた後と高さいっぱいの図では高さでも決める
    fitHeight: () => modal || userHeight !== null || filling(),
    dragIgnore: TEXT_SELECTOR,
    dragOwner: "[data-drag-owner]",
    keyTargets: [box],
    percentBase: "fit",
    touchPan: "native",
    wheelToScroller: true,
    ...(figure.dataset["fitMin"] === undefined
      ? {}
      : {
          // 高さいっぱいに描く間は、全体を収めるため下限を使用しない
          fitMin: () => (filling() ? 0 : Number(figure.dataset["fitMin"])),
        }),
  });

  yield* mapOverflowSteps({ figure, stage, zoom, signal: controller.signal });

  // 隠したリサイズハンドル（高さいっぱいの図）には操作を付けない
  const handle = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-resize:not([hidden])",
  );
  let detachResize = (): void => {};
  if (!modal && handle && heightRecord) {
    const attached = yield* attachDiagramResize({
      viewport,
      handle,
      kept: heightRecord.kept,
      fit: () =>
        fullHeight() * scale + (viewport.offsetHeight - viewport.clientHeight),
      onResize: (height) => {
        userHeight = height;
        heightRecord.save(height);
        zoom.refit();
      },
    });
    detachResize = attached.detach;
    if (attached.restored !== null) {
      // 保った高さで開く: その高さで全体が収まる倍率にする
      userHeight = attached.restored;
      zoom.reset();
    }
  }

  fill.observe({
    onChange: () => {
      zoom.refit();
    },
    signal: controller.signal,
  });

  attachPanelToggle({ figure, signal: controller.signal });
  attachWheelZoom({ figure, viewport, zoom, signal: controller.signal });
  attachRawToggle({ figure, viewport, signal: controller.signal });

  return () => {
    detachResize();
    zoom.detach();
    controller.abort();
  };
};

/** 全画面の枠にコピーした図を、モーダルの図にする: 開いている状態を削除し、`id` をコピーと重ならない値にし、全画面のボタンを閉じるボタンにする */
const prepareModalFigure = (figure: HTMLElement): HTMLElement => {
  const copy = figure.cloneNode(true) as HTMLElement;
  // 全画面の中では高さを変えない
  copy.querySelector(".mdmark-diagram-resize")?.remove();
  const title = copy.querySelector(".mdmark-diagram-head")?.id ?? "";
  const from = title.replace(/-title$/, "");
  renumberIds({ scope: copy, from, to: `${from}-modal` });
  for (const tip of copy.querySelectorAll<HTMLElement>(".mdmark-diagram-tip")) {
    tip.hidden = true;
    tip.style.left = "";
    tip.style.top = "";
  }
  for (const wire of copy.querySelectorAll(".mdmark-diagram-wire.is-active")) {
    wire.classList.remove("is-active");
  }
  const viewport = copy.querySelector<HTMLElement>(".mdmark-diagram-viewport");
  if (viewport) {
    viewport.style.height = "";
    viewport.style.maxHeight = "";
  }
  const opener = copy.querySelector<HTMLButtonElement>(
    '[data-tool="fullscreen"]',
  );
  if (opener) {
    opener.dataset["tool"] = "close";
    opener.setAttribute("aria-label", "全画面を閉じる");
    opener.innerHTML = iconSvg("x");
  }
  return copy;
};

/** 全画面のモーダルに複製した図（modal）に、元の図（source）の部品の操作を付け直し、解除する関数を返す */
export type AttachModal = (args: {
  modal: HTMLElement;
  source: HTMLElement;
}) => () => void;

/** 図を全画面のモーダルで開き、開いた全画面を閉じる関数を返却する。閉じるボタンか Esc で閉じたら、付けた操作と監視を解除して `dialog` を削除し、フォーカスを全画面のボタンへ戻す */
export const openDiagramDialog = ({
  figure,
  opener,
  placement,
  attachModal,
}: {
  /** 開く図 */
  figure: HTMLElement;
  /** 全画面のボタン */
  opener: HTMLButtonElement;
  /** モーダルの中のツールチップを先に出す側 */
  placement: TooltipPlacement;
  /** 複製した図に部品の操作を付け直し、解除する関数を返す（map の図） */
  attachModal?: AttachModal | undefined;
}): (() => void) => {
  const host = figure.closest<HTMLElement>(".mdmark") ?? document.body;
  const dialog = document.createElement("dialog");
  dialog.className = "mdmark-diagram-dialog";
  const modalFigure = prepareModalFigure(figure);
  dialog.append(modalFigure);
  host.append(dialog);
  dialog.showModal();
  let tips = attachDiagramTips({ figure: modalFigure, placement });
  // 部品が中身を描き直したとき（map の図の操作）は、ツールチップをもう一度付ける
  const onRedraw = (): void => {
    tips.detach();
    tips = attachDiagramTips({ figure: modalFigure, placement });
  };
  modalFigure.addEventListener(DIAGRAM_REDRAW_EVENT, onRedraw);
  const [detachView] = runLayoutSteps([
    attachViewSteps({
      figure: modalFigure,
      options: {
        modal: true,
        onPanStart: () => tips.closeOpen(),
      },
    }),
  ]);
  const detachModal = attachModal?.({
    modal: modalFigure,
    source: figure,
  });
  const heading = modalFigure.querySelector(".mdmark-diagram-head");
  if (heading) {
    dialog.setAttribute("aria-labelledby", heading.id);
  }
  const closeButton = modalFigure.querySelector<HTMLButtonElement>(
    '[data-tool="close"]',
  );
  closeButton?.addEventListener("click", () => {
    dialog.close();
  });
  // ツールチップを開いている間の Esc は、ツールチップだけを閉じる（close request を発生させない）
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && tips.closeOpen()) {
      event.preventDefault();
    }
  });
  modalFigure.querySelector<HTMLElement>(".mdmark-diagram-viewport")?.focus();
  dialog.addEventListener(
    "close",
    () => {
      modalFigure.removeEventListener(DIAGRAM_REDRAW_EVENT, onRedraw);
      tips.detach();
      detachView?.();
      detachModal?.();
      dialog.remove();
      opener.focus();
    },
    { once: true },
  );
  return () => {
    if (dialog.open) {
      dialog.close();
    }
  };
};

/** 図の見出しの `id`。無ければ空 */
const titleIdOf = (figure: HTMLElement): string =>
  figure.querySelector(".mdmark-diagram-head")?.id ?? "";

/** 図のタイトルの文字。無ければ空 */
const titleTextOf = (figure: HTMLElement): string =>
  figure.querySelector(".mdmark-diagram-title")?.textContent ?? "";

/** 読み込めないノードの画像を削除し続け、付ける前に読み込みに失敗した画像も削除する。解除する関数を返却する */
const attachBrokenImages = (root: HTMLElement): (() => void) => {
  root.addEventListener("error", removeBrokenNodeImage, true);
  for (const image of root.querySelectorAll<HTMLImageElement>(
    "img.mdmark-diagram-node-img",
  )) {
    if (image.complete && image.naturalWidth === 0) image.remove();
  }
  return () => {
    root.removeEventListener("error", removeBrokenNodeImage, true);
  };
};

/** 図 1 つに、`id` の付け替え・ツールチップ・倍率と位置の操作・全画面のボタンを付け、解除する関数を返却する処理 */
const attachFigureSteps = function* ({
  figure,
  options,
}: {
  figure: HTMLElement;
  options: {
    /** 付け替える `id` の頭 */
    id: string;
    placement: TooltipPlacement;
    /** リサイズハンドルで変えた高さの読み書き */
    heightRecord: DiagramHeightRecord;
    attachModal: AttachModal | undefined;
  };
}): LayoutSteps<() => void> {
  const { id, placement, heightRecord, attachModal } = options;
  // 同じページに文書を 2 つ以上描いても `id` が重ならないようもう一度振る
  renumberIds({
    scope: figure,
    from: titleIdOf(figure).replace(/-title$/, ""),
    to: id,
  });
  let tips = attachDiagramTips({ figure, placement });
  // 中身を再描画したとき（操作できる部品のグラフ）は、ツールチップをもう一度付ける
  const onRedraw = (): void => {
    tips.detach();
    tips = attachDiagramTips({ figure, placement });
  };
  figure.addEventListener(DIAGRAM_REDRAW_EVENT, onRedraw);
  const detachView = yield* attachViewSteps({
    figure,
    options: {
      modal: false,
      onPanStart: () => tips.closeOpen(),
      heightRecord,
    },
  });
  const opener = figure.querySelector<HTMLButtonElement>(
    '[data-tool="fullscreen"]',
  );
  let closeDialog: (() => void) | undefined;
  const onOpen = (): void => {
    if (opener) {
      closeDialog = openDiagramDialog({
        figure,
        opener,
        placement,
        attachModal,
      });
    }
  };
  opener?.addEventListener("click", onOpen);
  return () => {
    opener?.removeEventListener("click", onOpen);
    closeDialog?.();
    figure.removeEventListener(DIAGRAM_REDRAW_EVENT, onRedraw);
    tips.detach();
    detachView();
  };
};

/** `root` の中の図 1 つに、`attachDiagrams` と同じ操作を付ける処理を、書き込みと読み取りの工程に区切って返却する。付け終えると、付けた操作と監視を解除し、開いている全画面を閉じる関数を返却する */
export const attachDiagramSteps = function* ({
  root,
  figure,
  placement,
  heightRecord,
  attachModal,
}: {
  /** 図の範囲の要素 */
  root: HTMLElement;
  /** 付ける図 */
  figure: HTMLElement;
  /** 図のツールチップを先に出す側（`attachDiagramTips` と `openDiagramDialog` へ指定する） */
  placement: TooltipPlacement;
  /** リサイズハンドルで変えた高さの読み書き */
  heightRecord: DiagramHeightRecord;
  /** 全画面のモーダルに複製した図へ部品の操作を付け直す関数（`openDiagramDialog` へ指定する） */
  attachModal?: AttachModal;
}): LayoutSteps<() => void> {
  attachCounter += 1;
  const id = `mdmark-diagram-${String(attachCounter)}-0`;
  const detachImages = attachBrokenImages(root);
  const detachFigure = yield* attachFigureSteps({
    figure,
    options: {
      id,
      placement,
      heightRecord,
      attachModal,
    },
  });
  return () => {
    detachFigure();
    detachImages();
  };
};

/** 鍵ごとの高さの記録から、図 1 つの高さの読み書きを作る */
const heightRecordOf = ({
  heights,
  key,
}: {
  heights: Map<string, number>;
  key: string;
}): DiagramHeightRecord => ({
  kept: heights.get(key),
  save: (height) => {
    heights.set(key, height);
  },
});

/** `root` の中の図ごとに、開いたときの倍率を当て、拡大・縮小・移動・全画面のボタンとキー・ドラッグ、ツールチップを付ける。付けた操作と監視を解除し、開いている全画面を閉じる関数を返却する */
export const attachDiagrams = ({
  root,
  placement,
  heights = new Map<string, number>(),
  figures: figuresOption,
  attachModal,
}: {
  /** 描いた要素 */
  root: HTMLElement;
  /** 図のツールチップを先に出す側（`attachDiagramTips` と `openDiagramDialog` へ指定する） */
  placement: TooltipPlacement;
  /** リサイズハンドルで変えた高さの記録（省くと付けるたびに空の記録） */
  heights?: Map<string, number>;
  /** 付ける図（省くと `root` の中の全ての図。高さのキーの通し番号は `root` の中の順） */
  figures?: HTMLElement[];
  /** 全画面のモーダルに複製した図へ部品の操作を付け直す関数（`openDiagramDialog` へ指定する） */
  attachModal?: AttachModal;
}): (() => void) => {
  attachCounter += 1;
  const id = `mdmark-diagram-${String(attachCounter)}`;
  const detachImages = attachBrokenImages(root);
  const figures = ownedElements<HTMLElement>({
    root,
    selector: "figure.mdmark-diagram",
  }).filter((figure) => !figure.closest("dialog"));
  const targets = figuresOption ? new Set(figuresOption) : undefined;
  // 高さの鍵の通し番号は、後から描かれる map の図を数えない（map の図の範囲を root にしたときは数える）
  const keyed = root.matches("div.mdmark-map")
    ? figures
    : figures.filter((figure) => figure.dataset["diagram"] !== "map");
  const detachers = runLayoutSteps(
    figures.flatMap((...[figure, index]) =>
      targets && !targets.has(figure)
        ? []
        : [
            attachFigureSteps({
              figure,
              options: {
                id: `${id}-${String(index)}`,
                placement,
                heightRecord: heightRecordOf({
                  heights,
                  key: diagramHeightKey({
                    index: keyed.indexOf(figure),
                    title: titleTextOf(figure),
                  }),
                }),
                attachModal,
              },
            }),
          ],
    ),
  );
  return () => {
    for (const detach of detachers.reverse()) {
      detach();
    }
    detachImages();
  };
};
