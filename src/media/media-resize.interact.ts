import {
  readStoredSize,
  storedSizeKey,
  writeStoredSize,
} from "../shared/stored-size.logic.ts";
import { fileNameOf } from "./media.part.ts";

/** リサイズハンドルで変えた幅を sessionStorage に記載するキーの頭 */
export const MEDIA_WIDTH_KEY_PREFIX = "mdmark-media-width:";

/** 1 回の `↑`・`↓` で変える高さ・幅の下限・ドラッグにする動きの下限（px） */
export const MEDIA_RESIZE = { step: 32, minWidth: 160, dragThreshold: 4 };

// ドラッグの間にハンドルに付ける class
const RESIZING_CLASS = "is-resizing";
// 動画の図の幅の CSS 変数
const WIDTH_PROPERTY = "--mdmark-image-width";
// 読者がハンドルで大きさを変えた図に付ける属性（CSS が高さの上限を外し、変えた幅で出す）
const RESIZED_ATTRIBUTE = "data-media-resized";

// 上下キーと、高さを変える向き
const KEY_STEPS: Record<string, number> = {
  ArrowUp: -MEDIA_RESIZE.step,
  ArrowDown: MEDIA_RESIZE.step,
};

/** 幅を下限以上、本文の幅以下の整数にする（本文の幅が下限より狭いときは本文の幅） */
export const clampMediaWidth = (options: {
  width: number;
  maxWidth: number;
}): number =>
  Math.round(
    Math.min(options.maxWidth, Math.max(MEDIA_RESIZE.minWidth, options.width)),
  );

/** 同じページの同じ順の同じ動画だけが同じ幅を読み込む、sessionStorage のキー */
export const mediaWidthKey = (options: {
  pathname: string;
  index: number;
  src: string;
}): string =>
  storedSizeKey({
    prefix: MEDIA_WIDTH_KEY_PREFIX,
    pathname: options.pathname,
    index: options.index,
    name: options.src,
  });

/** 動画の縦横の比（高さ ÷ 幅）。読み込んでいないときは描いた大きさから求める */
const ratioOf = (video: HTMLVideoElement): number => {
  if (video.videoWidth > 0 && video.videoHeight > 0) {
    return video.videoHeight / video.videoWidth;
  }
  const rect = video.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect.height / rect.width : 1;
};

/** リサイズハンドルで、縦横の比を保って動画の幅を変える操作を付ける。付けたときに保った幅を当て、その幅と操作を削除する関数を返却する */
export const attachMediaResize = (options: {
  /** 動画の図 */
  figure: HTMLElement;
  /** 動画 */
  video: HTMLVideoElement;
  /** リサイズハンドル */
  handle: HTMLButtonElement;
  /** 幅を保つキー（`mediaWidthKey`） */
  key: string;
  /** 幅を保つ先（sessionStorage。使用できないときは `null`） */
  storage: Storage | null;
  /** 本文の幅を返却する */
  maxWidth: () => number;
}): { restored: number | null; detach: () => void } => {
  const { figure, video, handle, key, storage, maxWidth } = options;
  const controller = new AbortController();
  const { signal } = controller;
  // render が付けた幅（無ければ空）。戻すときにこの値にする
  const original = figure.style.getPropertyValue(WIDTH_PROPERTY);
  const currentWidth = (): number => video.getBoundingClientRect().width;
  /** 変えた幅を図に当て、高さの上限より優先する印を付ける */
  const applyWidth = (width: number): void => {
    figure.style.setProperty(WIDTH_PROPERTY, `${width}px`);
    figure.setAttribute(RESIZED_ATTRIBUTE, "");
  };

  /** 幅を範囲に収めて当て、保つ。本文の幅がまだ無ければ変えない */
  const setWidth = (width: number): void => {
    const limit = maxWidth();
    if (limit === 0) {
      return;
    }
    const next = clampMediaWidth({ width, maxWidth: limit });
    applyWidth(next);
    writeStoredSize(storage, key, next);
  };

  /** 開いた直後の大きさ（render が付けた幅と高さの上限）に戻し、保った幅を削除する */
  const reset = (): void => {
    figure.removeAttribute(RESIZED_ATTRIBUTE);
    if (original === "") {
      figure.style.removeProperty(WIDTH_PROPERTY);
    } else {
      figure.style.setProperty(WIDTH_PROPERTY, original);
    }
    writeStoredSize(storage, key, null);
  };

  /** 高さを `step` px 分だけ変える幅を加える */
  const stepWidth = (step: number): void => {
    setWidth(currentWidth() + step / ratioOf(video));
  };

  // ドラッグ: 横の動きと「縦の動き ÷ 縦横の比」の大きい方を、押したときの幅に加える
  let drag:
    | { x: number; y: number; width: number; id: number; moved: boolean }
    | undefined;
  let dragged = false;
  handle.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) {
        return;
      }
      // 文字の選択を止めるため既定の動作を止めるので、ハンドルへフォーカスを移して上下キーを受け取る
      event.preventDefault();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
      dragged = false;
      drag = {
        x: event.clientX,
        y: event.clientY,
        width: currentWidth(),
        id: event.pointerId,
        moved: false,
      };
    },
    { signal },
  );
  handle.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || event.pointerId !== drag.id) {
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = (event.clientY - drag.y) / ratioOf(video);
      if (
        !drag.moved &&
        Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <
          MEDIA_RESIZE.dragThreshold
      ) {
        return;
      }
      drag.moved = true;
      dragged = true;
      handle.classList.add(RESIZING_CLASS);
      setWidth(drag.width + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
    },
    { signal },
  );
  const endDrag = (): void => {
    drag = undefined;
    handle.classList.remove(RESIZING_CLASS);
  };
  handle.addEventListener("pointerup", endDrag, { signal });
  handle.addEventListener("pointercancel", endDrag, { signal });

  // ドラッグした後の click: 既定の動作を止める
  handle.addEventListener(
    "click",
    (event) => {
      if (!dragged) {
        return;
      }
      dragged = false;
      event.preventDefault();
    },
    { signal },
  );

  // 上下キー: 高さを `MEDIA_RESIZE.step` 分ずつ変える
  handle.addEventListener(
    "keydown",
    (event) => {
      const step = KEY_STEPS[event.key];
      if (step === undefined) {
        return;
      }
      event.preventDefault();
      stepWidth(step);
    },
    { signal },
  );

  // ダブルクリック: 開いた直後の大きさに戻す
  handle.addEventListener("dblclick", reset, { signal });

  // 保った幅は、操作で変えるときと同じく範囲に収めて適用する。本文の幅がまだ無ければ、幅が付くまで待つ
  const kept = readStoredSize(storage, key);
  let observer: ResizeObserver | undefined;
  let restored: number | null = null;
  if (kept !== null && maxWidth() > 0) {
    restored = clampMediaWidth({ width: kept, maxWidth: maxWidth() });
    applyWidth(restored);
  } else if (kept !== null) {
    const target = figure.parentElement ?? figure;
    observer = new ResizeObserver(() => {
      const limit = maxWidth();
      if (target.getBoundingClientRect().width > 0 && limit > 0) {
        observer?.disconnect();
        observer = undefined;
        applyWidth(clampMediaWidth({ width: kept, maxWidth: limit }));
      }
    });
    observer.observe(target);
  }
  return {
    restored,
    detach: () => {
      observer?.disconnect();
      controller.abort();
    },
  };
};

/** `root` の中の再生バーを持つ動画ごとに、入れ物とリサイズハンドルを配置して操作を付け、配置した要素と操作を削除する関数を返却する */
export const attachMediaResizes = (options: {
  /** 描いた文書の根 */
  root: HTMLElement;
  /** 幅を保つ先（sessionStorage。使用できないときは `null`） */
  storage: Storage | null;
}): (() => void) => {
  const { root, storage } = options;
  const cleanups: Array<() => void> = [];
  const videos = root.querySelectorAll<HTMLVideoElement>(
    "figure.mdmark-media > video",
  );
  videos.forEach((video, index) => {
    const figure = video.parentElement;
    if (!figure) {
      return;
    }
    const src = video.getAttribute("src") ?? "";
    const alt = video.getAttribute("aria-label") ?? "";
    const label = alt === "" ? fileNameOf(src) : alt;
    const frame = document.createElement("div");
    frame.className = "mdmark-media-frame";
    video.before(frame);
    frame.append(video);
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "mdmark-media-resize";
    handle.setAttribute("aria-label", `「${label}」の大きさを変える`);
    handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
    frame.append(handle);
    const { detach } = attachMediaResize({
      figure,
      video,
      handle,
      key: mediaWidthKey({ pathname: location.pathname, index, src }),
      storage,
      maxWidth: () => figure.parentElement?.clientWidth ?? figure.clientWidth,
    });
    cleanups.push(() => {
      detach();
      frame.before(video);
      frame.remove();
    });
  });
  return () => {
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
  };
};
