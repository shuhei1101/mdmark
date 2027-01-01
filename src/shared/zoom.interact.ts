import { fitScale, ZOOM } from "../diagram/geometry.ts";
import { type LayoutSteps, runLayoutSteps } from "./layout-steps.logic.ts";
import { defined } from "./narrow.logic.ts";

// 倍率を比べるときの誤差
const ZOOM_EPSILON = 0.001;

// ドラッグを始めない、押せる所
const CONTROL_SELECTOR = "button, a, input";

// 押せる所のうち、上からもドラッグを始めるリンク先を持つノードのリンク
const NODE_LINK_SELECTOR = ".mdmark-diagram-node-link";

/** 押した位置からこの px を超えて動いたときだけ図を動かしたことにし、リンク先を開かない。超えないうちはグラフの項目のツールチップを優先する */
export const DRAG_THRESHOLD = 4;

/** 表示の操作の名前（ボタンの `data-tool` と同じ） */
type ZoomAction = "in" | "out" | "fit" | "left" | "right" | "up" | "down";

// キーと操作の対応: 表示する枠かボタンにフォーカスがあるとき
const KEY_ACTIONS: Record<string, ZoomAction> = {
  "+": "in",
  "=": "in",
  "-": "out",
  "0": "fit",
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/** 矢印キーとボタンで動かす向き */
const PAN_ACTIONS = new Set<ZoomAction>(["left", "right", "up", "down"]);

/** `deltaMode` が行（`1`）の `wheel` を px に直すときの 1 行の量（px） */
export const WHEEL_LINE = 16;

/** ホイールの量を px に直す。行は `WHEEL_LINE` 倍、ページは横を `page.width`・縦を `page.height` 倍にする */
export const wheelDelta = ({
  event,
  page,
}: {
  event: { deltaX: number; deltaY: number; deltaMode: number };
  page: { width: number; height: number };
}): { x: number; y: number } => {
  if (event.deltaMode === 1) {
    return { x: event.deltaX * WHEEL_LINE, y: event.deltaY * WHEEL_LINE };
  }
  if (event.deltaMode === 2) {
    return { x: event.deltaX * page.width, y: event.deltaY * page.height };
  }
  return { x: event.deltaX, y: event.deltaY };
};

/** 祖先のうち縦にスクロールする最も近い要素を返却する。無ければ文書のスクロールする要素 */
export const scrollParentOf = (element: HTMLElement): Element => {
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const overflow = getComputedStyle(parent).overflowY;
    if (
      (overflow === "auto" || overflow === "scroll") &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
  }
  return document.scrollingElement ?? document.documentElement;
};

/** 倍率が変わったときに呼ぶ関数。工程に区切った処理を返却すると、倍率を適用する処理の中で続けて進める */
export type ZoomChange = (args: {
  zoom: number;
  fit: number;
  /** 中身の上下左右に加えた長さ */
  inset: ZoomInset;
}) => LayoutSteps<void> | void;

/** 中身の上下左右に加える長さ（倍率を掛ける前の px）。中身の座標は変えず、加えた長さも含めて、スクロールの範囲と全体が収まる倍率を求める */
export type ZoomInset = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

/** 長さを加えない指定 */
const NO_INSET: ZoomInset = { left: 0, right: 0, top: 0, bottom: 0 };

/** 2 つの加える長さが同じか */
const isSameInset = ({ a, b }: { a: ZoomInset; b: ZoomInset }): boolean =>
  a.left === b.left &&
  a.right === b.right &&
  a.top === b.top &&
  a.bottom === b.bottom;

/** `attachZoom` が返却する操作 */
export type ZoomControl = {
  /** 全体が収まる倍率と位置に戻す */
  reset(): void;
  /** 今の全体が収まる倍率を返却する */
  fit(): number;
  /** 今の倍率と位置を保ったまま、全体が収まる倍率とボタンの状態をもう一度求める */
  refit(): void;
  /** 中身の座標の矩形と周りの余白が表示する枠に収まる倍率と位置へ、`duration` ミリ秒かけて移す */
  focusRect(args: {
    rect: FocusRect;
    options: { margin: number; duration: number };
  }): void;
  /** 倍率を変えずに、中身の座標の矩形の中心が表示する枠の中央に来る位置へ `duration` ミリ秒かけて移す。全体が収まる倍率で矩形が見えていれば移さない */
  centerRect(args: { rect: FocusRect; options: { duration: number } }): void;
  /** 中身の大きさを差し替え、全体が収まる倍率に対する今の倍率の比（倍率の文字）を保つ */
  resize(next: { width: number; height: number }): void;
  /** `resize` と同じ処理を、工程に区切って返却する */
  resizeSteps(next: { width: number; height: number }): LayoutSteps<void>;
  /** 中身の上下左右に加える長さを差し替える処理。`keep` が真なら、今の倍率と、中身の画面上の位置を保つ（スクロールの範囲が足りない分は動く）。偽なら `resize` と同じく倍率の比を保つ */
  setInsetSteps(args: { inset: ZoomInset; keep: boolean }): LayoutSteps<void>;
  /** 全体が収まる倍率に対する今の倍率の比を返却する */
  ratio(): number;
  /** 倍率を「全体が収まる倍率 × `ratio`」（下限・上限に収める）にし、表示する枠の中央にあった中身の座標を中央に保つ */
  setRatio(ratio: number): void;
  /** 付けた操作と監視を解除する */
  detach(): void;
};

/** 倍率を掛ける前の中身の座標の矩形 */
export type FocusRect = { x: number; y: number; width: number; height: number };

// 付けた表示する枠ごとの操作
const controls = new WeakMap<HTMLElement, ZoomControl>();

/** `attachZoom` を付けた表示する枠の操作を返却する（付けていなければ `undefined`） */
export const zoomControlOf = (viewport: HTMLElement): ZoomControl | undefined =>
  controls.get(viewport);

// 読者が操作したとみなすイベント（矩形へ移している途中で止める）
const STOP_EVENTS = ["wheel", "pointerdown", "keydown", "touchstart"] as const;

/** 表示する枠の操作とツールのボタン（`data-tool`）の押下で `stop` を呼ぶ（帯の区切りなど、ほかの押下では止めない） */
const listenStops = ({
  viewport,
  tools,
  stop,
  signal,
}: {
  viewport: HTMLElement;
  tools: HTMLElement;
  stop: () => void;
  signal: AbortSignal;
}): void => {
  for (const type of STOP_EVENTS)
    viewport.addEventListener(type, stop, { passive: true, signal });
  tools.addEventListener(
    "click",
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-tool]")
      )
        stop();
    },
    { signal },
  );
};

/** ホイール: `enabled` のとき、拡大して縦にスクロールできる間は、表示する枠をスクロールさせず、縦の量を祖先のスクロールに、横の量（Shift を押しながらの縦の量を含む）を表示する枠の横のスクロールにする */
const listenWheelToScroller = ({
  viewport,
  enabled,
  signal,
}: {
  viewport: HTMLElement;
  enabled: boolean;
  signal: AbortSignal;
}): void => {
  if (!enabled) {
    return;
  }
  viewport.addEventListener(
    "wheel",
    (event) => {
      if (
        event.ctrlKey ||
        viewport.hasAttribute("data-at-fit") ||
        viewport.scrollHeight <= viewport.clientHeight
      ) {
        return;
      }
      event.preventDefault();
      const scroller = scrollParentOf(viewport);
      const delta = wheelDelta({
        event,
        page: { width: viewport.clientWidth, height: scroller.clientHeight },
      });
      // Shift＋ホイールを縦の量のまま送るブラウザでは、縦の量を横に動かす量にする
      const sideways = event.shiftKey && delta.x === 0;
      scroller.scrollTop += sideways ? 0 : delta.y;
      viewport.scrollLeft += sideways ? delta.y : delta.x;
    },
    { passive: false, signal },
  );
};

/** `attachZoom` の付ける処理を、書き込みと読み取りの工程に区切って返却する */
export const attachZoomSteps = function* ({
  viewport,
  content,
  size,
  tools,
  onChange,
  onPanStart,
  fitHeight = true,
  dragIgnore,
  dragOwner,
  keyTargets = [viewport, tools],
  percentBase = "content",
  fitMin = 0,
  touchPan,
  wheelToScroller,
}: {
  /** 表示する枠 */
  viewport: HTMLElement;
  /** 倍率を掛ける中身（親の要素を倍率を掛けた大きさのノードにする） */
  content: HTMLElement;
  /** 中身の大きさ */
  size: { width: number; height: number };
  /** `data-tool` のボタンを持つ要素 */
  tools: HTMLElement;
  /** 倍率が変わったときに呼ぶ関数（ボタンの状態を書き換える前に呼ぶ） */
  onChange?: ZoomChange;
  /** ドラッグで動かし始めたときに呼ぶ関数 */
  onPanStart?: () => void;
  /** 全体が収まる倍率を高さでも決めるか（既定 `true`。文書の中の図は幅だけで決める）。関数のときは倍率を求めるたびに呼ぶ */
  fitHeight?: boolean | (() => boolean);
  /** ドラッグを始めない要素のセレクタ（押せる所に加える） */
  dragIgnore?: string;
  /** 部品が自分でドラッグを受け持つ要素のセレクタ（ノードのリンクの上でもドラッグを始めない） */
  dragOwner?: string;
  /** キーを受ける要素（既定は表示する枠とボタンを持つ要素） */
  keyTargets?: HTMLElement[];
  /** 倍率の文字の基準（`fit` は全体が収まる倍率、`content` は中身の大きさを 100% とする。既定 `content`） */
  percentBase?: "fit" | "content";
  /** 全体が収まる倍率の下限（既定は下限なし。関数は全体が収まる倍率を求めるたびに呼ぶ） */
  fitMin?: number | (() => number);
  /** 指の移動の扱い（`native` は表示する枠のスクロールとしてブラウザに任せ、`pointer` は指もドラッグで動かす。既定 `pointer`） */
  touchPan?: "native" | "pointer";
  /** 拡大して縦にスクロールできる間のホイールを、縦にスクロールする祖先へ渡すか（既定 `false`） */
  wheelToScroller?: boolean;
}): LayoutSteps<ZoomControl> {
  /** 倍率の文字とスクリーンリーダー向けの名前を合わせる */
  const showZoomText = (scale: number): void => {
    if (!zoomText) {
      return;
    }
    const base = percentBase === "fit" ? state.fit : 1;
    zoomText.textContent = `${String(Math.round((scale / base) * 100))}%`;
    zoomText.setAttribute(
      "aria-label",
      `倍率 ${zoomText.textContent}。全体が収まる倍率に戻す`,
    );
  };
  /** 押したボタンが押せなくなったときは、フォーカスを表示する枠へ移して失わせない */
  const keepFocus = (): void => {
    const active = document.activeElement;
    if (
      active instanceof HTMLButtonElement &&
      tools.contains(active) &&
      active.disabled
    ) {
      viewport.focus({ preventScroll: true });
    }
  };

  /** 中身の座標の矩形の中心 */
  const centerOf = (rect: FocusRect): { x: number; y: number } => ({
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  });

  /** 倍率 `target` と、表示する枠の中央に来る中身の座標 `to` へ、`duration` ミリ秒かけて移す */
  const moveTo = ({
    target,
    to,
    duration,
  }: {
    target: number;
    to: { x: number; y: number };
    duration: number;
  }): void => {
    if (duration <= 0) {
      place({ scale: target, cx: to.x, cy: to.y });
      return;
    }
    const from = { scale: state.scale, ...viewCenter() };
    const start = performance.now();
    const step = (now: number): void => {
      const progress = Math.min(1, (now - start) / duration);
      // 始めと終わりをゆるやかにする
      const eased =
        progress < 0.5 ? 2 * progress ** 2 : 1 - (-2 * progress + 2) ** 2 / 2;
      place({
        scale: from.scale + (target - from.scale) * eased,
        cx: from.x + (to.x - from.x) * eased,
        cy: from.y + (to.y - from.y) * eased,
      });
      moving = progress < 1 ? requestAnimationFrame(step) : undefined;
    };
    moving = requestAnimationFrame(step);
  };
  const sizer = content.parentElement ?? content;
  const zoomText = tools.querySelector<HTMLElement>('[data-tool="fit"]');
  const button = (name: string): HTMLButtonElement | null =>
    tools.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`);
  const state = { scale: 1, fit: 1, atFit: true, inset: NO_INSET };
  /** 加えた長さを含む中身の大きさ */
  const outerSize = (): { width: number; height: number } => ({
    width: size.width + state.inset.left + state.inset.right,
    height: size.height + state.inset.top + state.inset.bottom,
  });
  /** 表示する枠の中央にある中身の座標 */
  const viewCenter = (): { x: number; y: number } => ({
    x:
      (viewport.scrollLeft + viewport.clientWidth / 2) / state.scale -
      state.inset.left,
    y:
      (viewport.scrollTop + viewport.clientHeight / 2) / state.scale -
      state.inset.top,
  });
  /** 全体が収まる倍率を高さでも決めるか */
  const useHeight = (): boolean =>
    typeof fitHeight === "function" ? fitHeight() : fitHeight;
  /** 全体が収まる倍率の下限 */
  const minFit = (): number =>
    typeof fitMin === "function" ? fitMin() : fitMin;
  const controller = new AbortController();
  const { signal } = controller;

  /** 枠に中身の全体が収まる倍率 */
  const computeFit = (): number =>
    // 隠れた場所（閉じたセクション・選んでいないタブ）では枠の幅が 0 なので、表示されて大きさが変わるまで等倍にする
    viewport.clientWidth === 0
      ? 1
      : Math.max(
          minFit(),
          fitScale({
            content: outerSize(),
            box: {
              width: viewport.clientWidth,
              height: useHeight()
                ? viewport.clientHeight
                : Number.POSITIVE_INFINITY,
            },
          }),
        );

  /** 倍率の下限（全体が収まる倍率の `ZOOM.minRatio` 倍） */
  const floor = (): number => state.fit * ZOOM.minRatio;
  /** 倍率の上限（全体が収まる倍率の `ZOOM.maxRatio` 倍） */
  const ceil = (): number => state.fit * ZOOM.maxRatio;
  /** 倍率を下限と上限の間に収める */
  const clamp = (scale: number): number =>
    Math.min(ceil(), Math.max(floor(), scale));

  /** 中身が表示する枠からはみ出しているか */
  const overflows = (): boolean => {
    const { width, height } = outerSize();
    return (
      width * state.scale > viewport.clientWidth + 1 ||
      height * state.scale > viewport.clientHeight + 1
    );
  };

  /** 左と上に加えた長さの分、中身をずらす（全画面の図は、ずらした図の複製から始まるため、0 に戻す場合も書き込む） */
  const placeContent = (scale: number): void => {
    const { style } = content;
    const inline = `${String(state.inset.left * scale)}px`;
    const block = `${String(state.inset.top * scale)}px`;
    if ((style.insetInlineStart || "0px") !== inline)
      style.insetInlineStart = inline;
    if ((style.insetBlockStart || "0px") !== block)
      style.insetBlockStart = block;
  };

  /** 倍率を当て、ボタンの有効・無効と倍率の文字を合わせる処理。当てた後のスクロールの位置を返却する */
  const applySteps = function* (
    scale: number,
  ): LayoutSteps<{ left: number; top: number }> {
    state.scale = scale;
    const outer = outerSize();
    placeContent(scale);
    content.style.transform = `scale(${String(scale)})`;
    // 倍率で縮む押せる部品が、倍率の逆数で大きさを補えるようにする
    content.style.setProperty("--mdmark-zoom", String(scale));
    sizer.style.width = `${String(outer.width * scale)}px`;
    sizer.style.height = `${String(outer.height * scale)}px`;
    const change = onChange?.({
      zoom: scale,
      fit: state.fit,
      inset: state.inset,
    });
    if (typeof change === "object") {
      yield* change;
      yield "write";
    }
    showZoomText(scale);
    const out = button("out");
    const zoomIn = button("in");
    if (out) {
      out.disabled = scale <= floor() + ZOOM_EPSILON;
    }
    if (zoomIn) {
      zoomIn.disabled = scale >= ceil() - ZOOM_EPSILON;
    }
    yield "read";
    const { clientHeight, scrollLeft, scrollTop } = viewport;
    yield "write";
    // 全体が収まる倍率でも、中身が表示する枠に縦に収まらない間は付けない（指の縦の動きを図の中の移動にする）
    viewport.toggleAttribute(
      "data-at-fit",
      scale <= state.fit + ZOOM_EPSILON &&
        outer.height * scale <= clientHeight + 1,
    );
    keepFocus();
    return { left: scrollLeft, top: scrollTop };
  };
  const apply = (scale: number): void => {
    runLayoutSteps([applySteps(scale)]);
  };

  /** 全体が収まる倍率と位置に戻す処理 */
  const resetSteps = function* (): LayoutSteps<void> {
    yield "read";
    state.fit = computeFit();
    yield "write";
    state.atFit = true;
    const { left, top } = yield* applySteps(state.fit);
    // 左上にある図のスクロールの位置は書き込まない（書き込みのたびにレイアウトの計算が起きる）
    if (left !== 0) viewport.scrollLeft = 0;
    if (top !== 0) viewport.scrollTop = 0;
  };
  const reset = (): void => {
    runLayoutSteps([resetSteps()]);
  };

  /** 表示する枠の中央を保ったまま倍率を変える */
  const zoomTo = (scale: number): void => {
    const next = clamp(scale);
    if (Math.abs(next - state.fit) < ZOOM_EPSILON) {
      reset();
      return;
    }
    const cx = (viewport.scrollLeft + viewport.clientWidth / 2) / state.scale;
    const cy = (viewport.scrollTop + viewport.clientHeight / 2) / state.scale;
    state.atFit = false;
    apply(next);
    viewport.scrollLeft = cx * next - viewport.clientWidth / 2;
    viewport.scrollTop = cy * next - viewport.clientHeight / 2;
  };

  /** 表示する枠の中の点（`clientX`・`clientY`）の下の中身の点を保ったまま倍率を変える */
  const zoomAt = ({
    scale,
    clientX,
    clientY,
  }: {
    scale: number;
    clientX: number;
    clientY: number;
  }): void => {
    const next = clamp(scale);
    const rect = viewport.getBoundingClientRect();
    const offsetX = clientX - rect.left;
    const offsetY = clientY - rect.top;
    const px = (viewport.scrollLeft + offsetX) / state.scale;
    const py = (viewport.scrollTop + offsetY) / state.scale;
    state.atFit = Math.abs(next - state.fit) < ZOOM_EPSILON;
    apply(next);
    viewport.scrollLeft = px * next - offsetX;
    viewport.scrollTop = py * next - offsetY;
  };

  /** 中身を動かす（右・下が正） */
  const pan = ({ dx, dy }: { dx: number; dy: number }): void => {
    viewport.scrollLeft += dx;
    viewport.scrollTop += dy;
    state.atFit = false;
  };

  const actions: Record<ZoomAction, () => void> = {
    in: () => {
      zoomTo(state.scale * ZOOM.step);
    },
    out: () => {
      zoomTo(state.scale / ZOOM.step);
    },
    fit: reset,
    left: () => {
      pan({ dx: -ZOOM.pan, dy: 0 });
    },
    right: () => {
      pan({ dx: ZOOM.pan, dy: 0 });
    },
    up: () => {
      pan({ dx: 0, dy: -ZOOM.pan });
    },
    down: () => {
      pan({ dx: 0, dy: ZOOM.pan });
    },
  };
  for (const [name, action] of Object.entries(actions)) {
    button(name)?.addEventListener("click", action, { signal });
  }

  // キー: +・-・0 で拡大・縮小・戻す、矢印キーで動かす。動かせるときだけ既定の動きを止める
  const onKey = (event: KeyboardEvent): void => {
    const name = KEY_ACTIONS[event.key];
    if (
      !name ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }
    if (PAN_ACTIONS.has(name) && !overflows()) {
      return;
    }
    event.preventDefault();
    actions[name]();
  };
  for (const target of new Set(keyTargets)) {
    target.addEventListener("keydown", onKey, { signal });
  }

  // ドラッグ: 押せる所（と `dragIgnore`）の外と、ノードのリンクの上でつかんで動かす。`DRAG_THRESHOLD` を超えて動いたときだけ動かしたことにし、ドラッグ中は文字を選ばせない
  const ignore = dragIgnore
    ? `${dragIgnore}, ${CONTROL_SELECTOR}`
    : CONTROL_SELECTOR;
  // ピンチの始めの 2 本の指の距離と倍率（2 本の指の間はドラッグを始めない）
  let pinch: { distance: number; scale: number } | undefined;
  let drag:
    | {
        x: number;
        y: number;
        left: number;
        top: number;
        id: number;
        moved: boolean;
      }
    | undefined;
  // 動かした後の次の 1 回の `click` を止める受け取り（リンク先を開かない）
  let releaseClick: (() => void) | undefined;
  const suppressNextClick = (): void => {
    const release = (): void => {
      window.removeEventListener("click", onClick, true);
      clearTimeout(timer);
      releaseClick = undefined;
    };
    releaseClick?.();
    const onClick = (event: MouseEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      release();
    };
    const timer = setTimeout(() => {
      release();
    }, 0);
    window.addEventListener("click", onClick, true);
    releaseClick = release;
  };
  viewport.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target as Element;
      if (
        pinch ||
        (touchPan === "native" && event.pointerType === "touch") ||
        event.button !== 0 ||
        (dragOwner !== undefined && target.closest(dragOwner)) ||
        (!target.closest(NODE_LINK_SELECTOR) && target.closest(ignore))
      ) {
        return;
      }
      drag = {
        x: event.clientX,
        y: event.clientY,
        left: viewport.scrollLeft,
        top: viewport.scrollTop,
        id: event.pointerId,
        moved: false,
      };
    },
    { signal },
  );
  // ノードのリンクの上の押下で、ブラウザのリンクのドラッグを始めない（図のドラッグを `pointercancel` で止めさせない）
  viewport.addEventListener(
    "dragstart",
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(NODE_LINK_SELECTOR)
      ) {
        event.preventDefault();
      }
    },
    { signal },
  );
  viewport.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || event.pointerId !== drag.id) {
        return;
      }
      if (!drag.moved) {
        // しきい値までは動かさない（グラフの項目の上で押したときのツールチップを優先する）
        const distance = Math.hypot(
          event.clientX - drag.x,
          event.clientY - drag.y,
        );
        if (distance <= DRAG_THRESHOLD) {
          return;
        }
        drag.moved = true;
        viewport.setPointerCapture(event.pointerId);
        viewport.classList.add("is-dragging");
        onPanStart?.();
        state.atFit = false;
      }
      viewport.scrollLeft = drag.left - (event.clientX - drag.x);
      viewport.scrollTop = drag.top - (event.clientY - drag.y);
    },
    { signal },
  );
  const endDrag = (event: PointerEvent): void => {
    if (event.type === "pointerup" && drag?.moved) {
      suppressNextClick();
    }
    drag = undefined;
    viewport.classList.remove("is-dragging");
  };
  viewport.addEventListener("pointerup", endDrag, { signal });
  viewport.addEventListener("pointercancel", endDrag, { signal });

  // ピンチ: 2 本の指の間隔の変化を、中点の下の中身の点を保った倍率の変更にし、ブラウザのページの拡大を止める
  /** 2 本の指の距離と中点 */
  const fingers = (
    touches: TouchList,
  ): { distance: number; x: number; y: number } | undefined => {
    const first = touches[0];
    const second = touches[1];
    if (touches.length !== 2 || !first || !second) {
      return undefined;
    }
    return {
      distance: Math.hypot(
        second.clientX - first.clientX,
        second.clientY - first.clientY,
      ),
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
    };
  };
  viewport.addEventListener(
    "touchstart",
    (event) => {
      const pair = fingers(event.touches);
      if (!pair || pair.distance === 0) {
        return;
      }
      pinch = { distance: pair.distance, scale: state.scale };
      drag = undefined;
      viewport.classList.remove("is-dragging");
    },
    { passive: true, signal },
  );
  viewport.addEventListener(
    "touchmove",
    (event) => {
      const pair = fingers(event.touches);
      if (!pinch || !pair) {
        return;
      }
      event.preventDefault();
      zoomAt({
        scale: (pinch.scale * pair.distance) / pinch.distance,
        clientX: pair.x,
        clientY: pair.y,
      });
    },
    { passive: false, signal },
  );
  const endPinch = (event: TouchEvent): void => {
    if (event.touches.length < 2) {
      pinch = undefined;
    }
  };
  viewport.addEventListener("touchend", endPinch, { signal });
  viewport.addEventListener("touchcancel", endPinch, { signal });
  // Safari のジェスチャーでページを拡大させない
  const preventGesture = (event: Event): void => {
    event.preventDefault();
  };
  viewport.addEventListener("gesturestart", preventGesture, { signal });
  viewport.addEventListener("gesturechange", preventGesture, { signal });

  listenWheelToScroller({
    viewport,
    enabled: wheelToScroller === true,
    signal,
  });

  // スクロール: Shift＋ホイールなどで動いたときも、全体が収まる位置から削除されたことにする
  viewport.addEventListener(
    "scroll",
    () => {
      if (viewport.scrollLeft || viewport.scrollTop) {
        state.atFit = false;
      }
    },
    { passive: true, signal },
  );

  // 表示する枠の大きさが変わったとき: 全体が収まる倍率で確認していたなら、新しい大きさで収まる倍率にもう一度合わせる
  const sizeOf = (): string =>
    `${String(viewport.clientWidth)}x${String(useHeight() ? viewport.clientHeight : 0)}`;
  yield "read";
  let lastSize = sizeOf();
  yield* resetSteps();
  const observer = new ResizeObserver(() => {
    const current = sizeOf();
    if (current === lastSize) {
      return;
    }
    lastSize = current;
    if (state.atFit) {
      reset();
    } else {
      state.fit = computeFit();
      apply(clamp(state.scale));
    }
  });
  observer.observe(viewport);

  /** 今の倍率と位置を保ったまま、全体が収まる倍率をもう一度求める（倍率が新しい下限より小さいときは下限にする） */
  const refit = (): void => {
    state.fit = computeFit();
    const scale = clamp(state.scale);
    state.atFit = Math.abs(scale - state.fit) < ZOOM_EPSILON;
    apply(scale);
  };

  // 矩形へ移している途中のアニメーション（読者の操作で止める）
  let moving: number | undefined;
  const stopMoving = (): void => {
    if (moving !== undefined) {
      cancelAnimationFrame(moving);
      moving = undefined;
    }
  };
  listenStops({ viewport, tools, stop: stopMoving, signal });

  /** 倍率と、表示する枠の中央に来る中身の座標を当てる処理 */
  const placeSteps = function* ({
    scale,
    cx,
    cy,
  }: {
    scale: number;
    cx: number;
    cy: number;
  }): LayoutSteps<void> {
    state.atFit = Math.abs(scale - state.fit) < ZOOM_EPSILON;
    yield* applySteps(scale);
    yield "read";
    const { clientWidth, clientHeight } = viewport;
    yield "write";
    viewport.scrollLeft = (cx + state.inset.left) * scale - clientWidth / 2;
    viewport.scrollTop = (cy + state.inset.top) * scale - clientHeight / 2;
  };
  const place = (target: { scale: number; cx: number; cy: number }): void => {
    runLayoutSteps([placeSteps(target)]);
  };

  const focusRect = ({
    rect,
    options: { margin, duration },
  }: {
    rect: FocusRect;
    options: { margin: number; duration: number };
  }): void => {
    stopMoving();
    const fit = Math.min(
      (viewport.clientWidth - margin * 2) / Math.max(rect.width, 1),
      (viewport.clientHeight - margin * 2) / Math.max(rect.height, 1),
    );
    const target = Math.min(ceil(), Math.max(state.fit, fit));
    moveTo({ target, to: centerOf(rect), duration });
  };

  /** 中身の座標の矩形の全体が表示する枠に見えているか */
  const isVisible = (rect: FocusRect): boolean => {
    const left = viewport.scrollLeft / state.scale - state.inset.left;
    const top = viewport.scrollTop / state.scale - state.inset.top;
    const right = left + viewport.clientWidth / state.scale;
    const bottom = top + viewport.clientHeight / state.scale;
    return (
      rect.x >= left - ZOOM_EPSILON &&
      rect.y >= top - ZOOM_EPSILON &&
      rect.x + rect.width <= right + ZOOM_EPSILON &&
      rect.y + rect.height <= bottom + ZOOM_EPSILON
    );
  };

  const centerRect = ({
    rect,
    options: { duration },
  }: {
    rect: FocusRect;
    options: { duration: number };
  }): void => {
    stopMoving();
    if (state.atFit && isVisible(rect)) {
      return;
    }
    moveTo({ target: state.scale, to: centerOf(rect), duration });
  };

  /** 中身の大きさを `change` で変え、全体が収まる倍率に対する今の倍率の比と、表示する枠の中央にある中身の座標を保つ処理 */
  const rescaleSteps = function* (change: () => void): LayoutSteps<void> {
    yield "read";
    const ratio = state.scale / state.fit;
    const center = viewCenter();
    change();
    if (state.atFit) {
      yield* resetSteps();
      return;
    }
    state.fit = computeFit();
    yield "write";
    yield* placeSteps({
      scale: clamp(ratio * state.fit),
      cx: center.x,
      cy: center.y,
    });
  };

  const resizeSteps = function* (next: {
    width: number;
    height: number;
  }): LayoutSteps<void> {
    stopMoving();
    yield* rescaleSteps(() => {
      size.width = next.width;
      size.height = next.height;
    });
  };

  /** 加える長さを差し替え、今の倍率と、中身の画面上の位置を保つ処理 */
  const keepInsetSteps = function* (inset: ZoomInset): LayoutSteps<void> {
    yield "read";
    const { scale } = state;
    const left = viewport.scrollLeft + (inset.left - state.inset.left) * scale;
    const top = viewport.scrollTop + (inset.top - state.inset.top) * scale;
    state.inset = inset;
    state.fit = computeFit();
    state.atFit = state.atFit && Math.abs(scale - state.fit) < ZOOM_EPSILON;
    yield "write";
    const now = yield* applySteps(scale);
    if (now.left !== left) viewport.scrollLeft = left;
    if (now.top !== top) viewport.scrollTop = top;
  };

  const setInsetSteps = function* ({
    inset,
    keep,
  }: {
    inset: ZoomInset;
    keep: boolean;
  }): LayoutSteps<void> {
    if (isSameInset({ a: inset, b: state.inset })) return;
    // 矩形へ移している途中のアニメーションは止めない（移す先は、加えた長さを含まない中身の座標で持つ）
    if (keep) yield* keepInsetSteps(inset);
    else
      yield* rescaleSteps(() => {
        state.inset = inset;
      });
  };

  const setRatio = (ratio: number): void => {
    stopMoving();
    const center = viewCenter();
    place({ scale: clamp(ratio * state.fit), cx: center.x, cy: center.y });
  };

  const control: ZoomControl = {
    reset,
    fit: () => state.fit,
    refit,
    focusRect,
    centerRect,
    resize: (next) => {
      runLayoutSteps([resizeSteps(next)]);
    },
    resizeSteps,
    setInsetSteps,
    ratio: () => state.scale / state.fit,
    setRatio,
    detach: () => {
      stopMoving();
      releaseClick?.();
      observer.disconnect();
      controller.abort();
      controls.delete(viewport);
    },
  };
  controls.set(viewport, control);
  return control;
};

/** 表示する枠と中身に、全体が収まる倍率の `ZOOM.minRatio` 倍から `ZOOM.maxRatio` 倍までの拡大・縮小（ボタン・キー・ピンチ）と、拡大中の移動（キー・ドラッグ）を付ける */
export const attachZoom = (
  options: Parameters<typeof attachZoomSteps>[0],
): ZoomControl => defined(runLayoutSteps([attachZoomSteps(options)])[0]);
