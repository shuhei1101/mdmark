import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type * as MediaLoadModule from "../../../../src/media/media-load.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 読み込みと解放を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMediaLoad = () =>
  loadSource(
    import.meta.glob<typeof MediaLoadModule>(
      "../../../../src/media/media-load.interact.ts",
    ),
  );

/** 再生できる 30 秒の webm（VP8） */
const LONG_WEBM = new URL("../../helpers/media/long.webm", import.meta.url)
  .href;
/** 再生できる 3 秒の webm（VP8） */
const SHORT_WEBM = new URL("../../helpers/media/short.webm", import.meta.url)
  .href;

const VIEWPORT = { width: 800, height: 600 };
const PENDING_AUTOPLAY = "data-autoplay-pending";

const detachers: Array<() => void> = [];
const elements: HTMLElement[] = [];

/** 範囲に入った通知を届ける直前に呼ぶ処理 */
let beforeNotify: (() => void) | undefined;

// 監視はページで 1 つを共有するため、実装が作る前に、通知の直前へ処理を挟める `IntersectionObserver` にする
const RealObserver = window.IntersectionObserver;
window.IntersectionObserver = class extends RealObserver {
  constructor(
    ...[callback, options]: ConstructorParameters<typeof IntersectionObserver>
  ) {
    super((...[entries, observer]) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        beforeNotify?.();
      }
      callback(entries, observer);
    }, options);
  }
};

beforeEach(async () => {
  await page.viewport(VIEWPORT.width, VIEWPORT.height);
});

afterEach(() => {
  beforeNotify = undefined;
  vi.restoreAllMocks();
  for (const detach of detachers.splice(0)) {
    detach();
  }
  for (const element of elements.splice(0)) {
    element.remove();
  }
  removeRoots();
  window.scrollTo(0, 0);
});

/** 読み込みを遅らせた動画か音声の図の HTML。`top` を指定すると、親の上端からの位置に配置する */
const figureHtml = ({
  kind = "video",
  src = SHORT_WEBM,
  top,
  attributes = "",
}: {
  kind?: "video" | "audio";
  src?: string;
  top?: number;
  attributes?: string;
} = {}): string => {
  const style =
    top === undefined
      ? "margin:0"
      : `margin:0;position:absolute;top:${String(top)}px`;
  return `<figure class="mdmark-figure mdmark-media" style="${style}"><${kind} src="${src}" controls preload="none" style="display:block;width:64px;height:48px" ${attributes}></${kind}></figure>`;
};

/** 中の図を位置で配置できる、高さ `height` の要素の HTML */
const tallHtml = ({
  height,
  content,
}: {
  height: number;
  content: string;
}): string =>
  `<div style="position:relative;height:${String(height)}px">${content}</div>`;

/** 動画と音声を文書の順に返却する */
const mediaIn = (root: ParentNode): HTMLMediaElement[] => [
  ...root.querySelectorAll<HTMLMediaElement>("video, audio"),
];

/** 最初の動画か音声 */
const firstMedia = (root: ParentNode): HTMLMediaElement => {
  const [media] = mediaIn(root);
  if (media === undefined) {
    throw new Error("動画と音声がありません");
  }
  return media;
};

/** `preload` の属性の並び */
const preloadsOf = (root: ParentNode): Array<string | null> =>
  mediaIn(root).map((media) => media.getAttribute("preload"));

/** 再生の開始の指定とともに読み込みと解放を付け、後始末のために戻り値を記録する */
const attachWithAutoplay = async (
  options: Parameters<typeof MediaLoadModule.attachMediaLoads>[0],
): Promise<() => void> => {
  const { attachMediaLoads } = await loadMediaLoad();
  const detach = attachMediaLoads(options);
  detachers.push(detach);
  return detach;
};

/** 読み込みと解放を付け、後始末のために戻り値を記録する */
const attachTracked = (root: HTMLElement): Promise<() => void> =>
  attachWithAutoplay({ root });

/** 交差と変更の通知が届くまで待つ */
const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 150);
  });

/** 動画と音声の読み込みが始まるまで待つ */
const waitForLoads = (media: HTMLMediaElement[]): Promise<void> =>
  vi.waitFor(
    () => {
      for (const item of media) {
        expect(item.getAttribute("preload")).toBe("metadata");
        expect(item.readyState).toBeGreaterThanOrEqual(1);
      }
    },
    { timeout: 5_000 },
  );

/** 解放されるまで待つ */
const waitForRelease = (media: HTMLMediaElement): Promise<void> =>
  vi.waitFor(() => {
    expect(media.hasAttribute("src")).toBe(false);
  });

/** `requestAnimationFrame` を、テストが 1 フレームずつ進める関数に差し替える */
const stubFrames = (): (() => void) => {
  const callbacks: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) =>
    callbacks.push(callback),
  );
  return () => {
    for (const callback of callbacks.splice(0)) {
      callback(performance.now());
    }
  };
};

/** `play` を、呼ばれた回数を記録する関数に差し替える */
const stubPlay = () =>
  vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(() => Promise.resolve());

/** 再生位置を変え、変わり終えるまで待つ */
const seekTo = async ({
  media,
  time,
}: {
  media: HTMLMediaElement;
  time: number;
}): Promise<void> => {
  media.currentTime = time;
  await vi.waitFor(() => {
    expect(media.seeking).toBe(false);
    expect(media.currentTime).toBeCloseTo(time, 0);
  });
};

// 動画と音声の読み込みと自動再生を止め、ほかの属性を変えない（正常系）
test("test_defer_media_loads", async () => {
  // 準備
  const { deferMediaLoads } = await loadMediaLoad();
  const template = document.createElement("template");
  template.innerHTML = [
    '<figure class="mdmark-figure mdmark-media"><video src="a.mp4" controls autoplay muted loop preload="metadata" poster="a.png"></video></figure>',
    '<figure class="mdmark-figure mdmark-media"><audio src="b.mp3" controls preload="metadata"></audio></figure>',
    '<div class="mdmark-compare"><figure class="mdmark-figure mdmark-media"><video src="c.mp4" controls preload="metadata"></video></figure></div>',
    '<video src="d.mp4" autoplay preload="metadata"></video>',
  ].join("");
  // 実行
  deferMediaLoads(template.content);
  // 検証
  /** 属性の値を文書の順に返却する */
  const valuesOf = (name: string): Array<string | null> =>
    mediaIn(template.content).map((media) => media.getAttribute(name));
  expect(valuesOf("preload")).toEqual(["none", "none", "none", "metadata"]);
  expect(valuesOf("autoplay")).toEqual([null, null, null, ""]);
  expect(valuesOf(PENDING_AUTOPLAY)).toEqual(["", null, null, null]);
  expect(valuesOf("src")).toEqual(["a.mp4", "b.mp3", "c.mp4", "d.mp4"]);
  expect(valuesOf("muted")).toEqual(["", null, null, null]);
  expect(valuesOf("loop")).toEqual(["", null, null, null]);
  expect(valuesOf("poster")).toEqual(["a.png", null, null, null]);
});

// 近い動画のみを読み込み、離れた動画と隠れた動画は開くまで読み込まない（正常系）
test("test_attach_media_loads", async () => {
  // 準備
  const root = createRootFromHtml(
    tallHtml({
      height: 9_000,
      content: [
        figureHtml({ top: 0 }),
        figureHtml({ top: 1_000 }),
        figureHtml({ top: 5_000 }),
        `<div style="display:none">${figureHtml({ top: 100 })}</div>`,
      ].join(""),
    }),
  );
  // 実行
  await attachTracked(root);
  await settle();
  // 検証
  expect(preloadsOf(root)).toEqual(["metadata", "metadata", "none", "none"]);
  // 実行: 隠れた要素を表示する
  const hidden = mediaIn(root)[3]?.closest<HTMLElement>("div");
  hidden?.style.setProperty("display", "block");
  // 検証
  await vi.waitFor(() => {
    expect(preloadsOf(root)).toEqual([
      "metadata",
      "metadata",
      "none",
      "metadata",
    ]);
  });
});

// スクロールする領域の中では、領域の見える範囲から 1 画面分を余裕にする（正常系）
test("test_attach_media_loads_when_scroll_area", async () => {
  // 準備
  const root = createRootFromHtml(
    `<div style="height:300px;overflow:auto">${tallHtml({
      height: 4_000,
      content: figureHtml({ top: 500 }) + figureHtml({ top: 2_000 }),
    })}</div>`,
  );
  // 実行
  await attachTracked(root);
  await settle();
  // 検証
  expect(preloadsOf(root)).toEqual(["metadata", "none"]);
});

// 自動再生の動画を、初めて画面に入った時に再生する（正常系）
test("test_attach_media_loads_when_autoplay", async () => {
  // 準備
  const rejections: unknown[] = [];
  const onRejection = (event: PromiseRejectionEvent): void => {
    event.preventDefault();
    rejections.push(event.reason);
  };
  window.addEventListener("unhandledrejection", onRejection);
  detachers.push(() => {
    window.removeEventListener("unhandledrejection", onRejection);
  });
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(() =>
      Promise.reject(new DOMException("拒否", "NotAllowedError")),
    );
  const root = createRootFromHtml(
    tallHtml({
      height: 5_000,
      content: figureHtml({
        top: VIEWPORT.height + 200,
        attributes: `${PENDING_AUTOPLAY} muted`,
      }),
    }),
  );
  const media = firstMedia(root);
  // 実行・検証: 近づいただけでは再生しない
  await attachTracked(root);
  await settle();
  expect(media.getAttribute("preload")).toBe("metadata");
  expect(play).not.toHaveBeenCalled();
  expect(media.hasAttribute("autoplay")).toBe(false);
  // 実行・検証: 画面に入れる
  window.scrollTo(0, 500);
  await settle();
  expect(play).toHaveBeenCalledTimes(1);
  expect(media.hasAttribute("autoplay")).toBe(true);
  expect(media.hasAttribute(PENDING_AUTOPLAY)).toBe(false);
  // 実行・検証: 外へ出してもう一度入れる
  window.scrollTo(0, 0);
  await settle();
  window.scrollTo(0, 500);
  await settle();
  expect(play).toHaveBeenCalledTimes(1);
  expect(rejections).toEqual([]);
});

// 取り除かれた動画と音声を、1 フレームに 1 個ずつ解放する（正常系）
test("test_attach_media_loads_when_removed", async () => {
  // 準備
  const count = 64;
  const root = createRootFromHtml(
    Array.from({ length: count }, (...[, index]) =>
      figureHtml({ kind: index % 2 === 0 ? "video" : "audio", top: 0 }),
    ).join(""),
  );
  await attachTracked(root);
  const media = mediaIn(root);
  await vi.waitFor(() => {
    expect(preloadsOf(root).every((value) => value === "metadata")).toBe(true);
  });
  const nextFrame = stubFrames();
  const reads = new Map<HTMLMediaElement, number>();
  for (const item of media) {
    Object.defineProperty(item, "isConnected", {
      configurable: true,
      get: () => {
        reads.set(item, (reads.get(item) ?? 0) + 1);
        return item.ownerDocument.contains(item);
      },
    });
  }
  // 実行・検証: 別の場所への追加では、要素ごとに 1 度だけ確認する
  const other = document.createElement("p");
  elements.push(other);
  document.body.append(other);
  await settle();
  expect(media.map((item) => reads.get(item))).toEqual(
    Array.from({ length: count }, () => 1),
  );
  // 実行・検証: 取り除いた後、1 フレームに 1 個ずつ解放する
  root.remove();
  await settle();
  const released = (): number =>
    media.filter((item) => !item.hasAttribute("src")).length;
  expect(released()).toBe(0);
  const counts: number[] = [];
  for (let frame = 0; frame < count; frame++) {
    nextFrame();
    counts.push(released());
  }
  expect(counts).toEqual(
    Array.from({ length: count }, (...[, index]) => index + 1),
  );
  for (const item of media) {
    expect(item.getAttribute("preload")).toBe("none");
    expect(item.readyState).toBe(0);
  }
});

// 移動した動画と、順番を待つ間に戻った動画を解放しない（正常系）
test("test_attach_media_loads_when_moved", async () => {
  // 準備
  const root = createRootFromHtml(figureHtml() + figureHtml());
  await attachTracked(root);
  const [moved, returned] = mediaIn(root);
  if (moved === undefined || returned === undefined) {
    throw new Error("動画がありません");
  }
  await waitForLoads([moved, returned]);
  const nextFrame = stubFrames();
  // 実行: 1 つ目を同じ処理の中で移し、2 つ目を取り除いてから戻す
  const wrap = document.createElement("div");
  root.append(wrap);
  wrap.append(moved);
  const figure = returned.closest("figure");
  if (figure === null) {
    throw new Error("図がありません");
  }
  figure.remove();
  await settle();
  root.append(figure);
  nextFrame();
  nextFrame();
  // 検証
  expect(moved.hasAttribute("src")).toBe(true);
  expect(returned.hasAttribute("src")).toBe(true);
  // 実行: 2 つ目をもう一度取り除く
  await settle();
  figure.remove();
  await settle();
  nextFrame();
  // 検証
  expect(moved.hasAttribute("src")).toBe(true);
  expect(returned.hasAttribute("src")).toBe(false);
});

// 入れ直した動画を、止めたまま同じ再生位置と速度に戻す（正常系）
test("test_attach_media_loads_when_reinserted", async () => {
  // 準備
  const root = createRootFromHtml(
    figureHtml({ src: LONG_WEBM, attributes: `${PENDING_AUTOPLAY} muted` }),
  );
  const media = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([media]);
  await vi.waitFor(() => {
    expect(media.paused).toBe(false);
  });
  media.playbackRate = 1.5;
  await seekTo({ media, time: 20 });
  /** 戻した後の状態を確認する */
  const expectRestored = async (): Promise<void> => {
    await waitForLoads([media]);
    await settle();
    expect(media.getAttribute("src")).toBe(LONG_WEBM);
    expect(Math.abs(media.currentTime - 20)).toBeLessThanOrEqual(0.5);
    expect(media.playbackRate).toBe(1.5);
    expect(media.hasAttribute("autoplay")).toBe(false);
    expect(media.paused).toBe(true);
  };
  // 実行
  root.remove();
  await waitForRelease(media);
  document.body.append(root);
  // 検証
  await expectRestored();
  // 実行: `loadedmetadata` の前にもう一度取り除いて解放する
  root.remove();
  await waitForRelease(media);
  const early = new Promise<number>((resolve) => {
    const observer = new MutationObserver(() => {
      observer.disconnect();
      resolve(media.readyState);
      root.remove();
    });
    observer.observe(media, { attributeFilter: ["src"] });
  });
  document.body.append(root);
  expect(await early).toBe(0);
  await waitForRelease(media);
  document.body.append(root);
  // 検証
  await expectRestored();
});

// 画面に入る前に取り除いた自動再生の動画は、入れ直して画面に入った時に再生する（正常系）
test("test_attach_media_loads_when_pending_autoplay_reinserted", async () => {
  // 準備
  const play = stubPlay();
  const root = createRootFromHtml(
    tallHtml({
      height: 3_000,
      content: figureHtml({
        top: VIEWPORT.height + 200,
        attributes: `${PENDING_AUTOPLAY} muted`,
      }),
    }),
  );
  const media = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([media]);
  // 実行
  root.remove();
  await waitForRelease(media);
  // 検証
  expect(play).not.toHaveBeenCalled();
  // 実行
  media.closest("figure")?.style.setProperty("top", "0");
  document.body.append(root);
  // 検証
  await waitForLoads([media]);
  await settle();
  expect(play).toHaveBeenCalledTimes(1);
});

// 再生の開始の指定が `false` を返却した動画を、読み込むのみで止めたままにする（正常系）
test("test_attach_media_loads_when_autoplay_off", async () => {
  // 準備
  const play = stubPlay();
  let allow = false;
  const mediaAutoplay = vi.fn(() => allow);
  const root = createRootFromHtml(
    tallHtml({
      height: 5_000,
      content: figureHtml({
        top: VIEWPORT.height + 200,
        attributes: `${PENDING_AUTOPLAY} muted`,
      }),
    }),
  );
  const media = firstMedia(root);
  /** 指定を 1 回のみ呼び、読み込んだ動画を止めたままにしていることを確認する */
  const expectStopped = (): void => {
    expect(mediaAutoplay).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();
    expect(media.getAttribute("preload")).toBe("metadata");
    expect(media.hasAttribute("autoplay")).toBe(false);
    expect(media.hasAttribute(PENDING_AUTOPLAY)).toBe(false);
  };
  // 実行・検証: 近づいただけでは呼ばない
  await attachWithAutoplay({ root, mediaAutoplay });
  await settle();
  expect(mediaAutoplay).not.toHaveBeenCalled();
  // 実行・検証: 画面に入れる
  window.scrollTo(0, 500);
  await settle();
  expectStopped();
  // 実行・検証: 始める指定に変え、外へ出してもう一度入れる
  allow = true;
  window.scrollTo(0, 0);
  await settle();
  window.scrollTo(0, 500);
  await settle();
  expectStopped();
  // 実行・検証: 解放した後に画面の中へ入れ直す
  root.remove();
  await waitForRelease(media);
  media.closest("figure")?.style.setProperty("top", "0");
  document.body.append(root);
  window.scrollTo(0, 0);
  await waitForLoads([media]);
  await settle();
  expectStopped();
});

// 再生の開始の指定が例外を投げた動画を止めたままにし、ほかの動画の処理を続ける（異常系）
test("test_attach_media_loads_when_autoplay_throws", async () => {
  // 準備
  const play = stubPlay();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new Error("boom");
  const mediaAutoplay = vi
    .fn(() => true)
    .mockImplementationOnce(() => {
      throw error;
    });
  const attributes = `${PENDING_AUTOPLAY} muted`;
  const root = createRootFromHtml(
    figureHtml({ attributes }) + figureHtml({ attributes }),
  );
  // 実行
  await attachWithAutoplay({ root, mediaAutoplay });
  await settle();
  // 検証
  const media = mediaIn(root);
  expect(preloadsOf(root)).toEqual(["metadata", "metadata"]);
  expect(media.filter((item) => item.hasAttribute(PENDING_AUTOPLAY))).toEqual(
    [],
  );
  expect(media.filter((item) => item.hasAttribute("autoplay"))).toHaveLength(1);
  expect(play).toHaveBeenCalledTimes(1);
  expect(logged).toHaveBeenCalledTimes(1);
  expect(logged.mock.calls[0]).toContain("mediaAutoplay");
  expect(logged.mock.calls[0]).toContain(error);
});

// 要素を描いた `mount` の再生の開始の指定を呼び、解除して入れ直した後も同じ関数を呼ぶ（正常系）
test("test_attach_media_loads_when_autoplay_differs_by_root", async () => {
  // 準備
  const played: HTMLMediaElement[] = [];
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    played.push(this);
    return Promise.resolve();
  });
  const attributes = `${PENDING_AUTOPLAY} muted`;
  const stopped = createRootFromHtml(
    tallHtml({
      height: 100,
      content:
        figureHtml({ top: 0, attributes }) +
        figureHtml({ top: VIEWPORT.height + 200, attributes }),
    }),
  );
  const started = createRootFromHtml(figureHtml({ attributes }));
  const refuse = vi.fn(() => false);
  const allow = vi.fn(() => true);
  // 実行
  const detach = await attachWithAutoplay({
    root: stopped,
    mediaAutoplay: refuse,
  });
  await attachWithAutoplay({ root: started, mediaAutoplay: allow });
  await waitForLoads([...mediaIn(stopped), ...mediaIn(started)]);
  await settle();
  // 検証
  expect(refuse).toHaveBeenCalledTimes(1);
  expect(allow).toHaveBeenCalledTimes(1);
  expect(played).toEqual(mediaIn(started));
  // 実行: 解放して解除した後に、近い位置の動画を画面の中へ入れ直す
  const near = mediaIn(stopped)[1];
  if (near === undefined) {
    throw new Error("動画がありません");
  }
  stopped.remove();
  await waitForRelease(near);
  detach();
  near.closest("figure")?.style.setProperty("top", "0");
  document.body.append(stopped);
  await waitForLoads([near]);
  await settle();
  // 検証
  expect(refuse).toHaveBeenCalledTimes(2);
  expect(allow).toHaveBeenCalledTimes(1);
  expect(played).toEqual(mediaIn(started));
});

// `src` が無い時に取り除いた動画は、後から設定した `src` を読み込まない（正常系）
test("test_attach_media_loads_when_src_missing", async () => {
  // 準備
  const root = createRootFromHtml(figureHtml());
  const media = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([media]);
  const nextFrame = stubFrames();
  // 実行
  media.removeAttribute("src");
  root.remove();
  await settle();
  // 検証
  expect(media.getAttribute("preload")).toBe("none");
  // 実行
  media.setAttribute("src", LONG_WEBM);
  nextFrame();
  document.body.append(root);
  // 検証
  await vi.waitFor(() => {
    expect(media.getAttribute("preload")).toBe("metadata");
  });
  expect(media.getAttribute("src")).toBe(LONG_WEBM);
});

// `src` が無い時に取り除き、順番を待つ間に戻した動画は、後から設定した `src` を読み込む（正常系）
test("test_attach_media_loads_when_src_missing_and_returned", async () => {
  // 準備
  const root = createRootFromHtml(figureHtml());
  const media = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([media]);
  const nextFrame = stubFrames();
  // 実行
  media.removeAttribute("src");
  root.remove();
  await settle();
  expect(media.getAttribute("preload")).toBe("none");
  document.body.append(root);
  nextFrame();
  await settle();
  media.setAttribute("src", LONG_WEBM);
  // 検証
  await waitForLoads([media]);
});

// 近づいた通知を受ける前に取り除いた動画の読み込みを始めず、入れ直すと読み込む（正常系）
test("test_attach_media_loads_when_removed_before_notified", async () => {
  // 準備
  const play = stubPlay();
  // 入れ直すのが、次の交差の計算の前の場合と後の場合
  for (const returnsAtOnce of [true, false]) {
    play.mockClear();
    const root = createRootFromHtml(
      figureHtml({ attributes: `${PENDING_AUTOPLAY} muted` }),
    );
    const media = firstMedia(root);
    // 近づいたかと画面に入ったかの 2 つの通知を、どちらも取り除いた後に届ける
    const notified = new Promise<void>((resolve) => {
      let count = 0;
      beforeNotify = () => {
        root.remove();
        count += 1;
        if (count === 2) {
          beforeNotify = undefined;
          queueMicrotask(resolve);
        }
      };
    });
    // 実行
    await attachTracked(root);
    await notified;
    if (!returnsAtOnce) {
      await settle();
    }
    // 検証
    expect(media.getAttribute("preload")).toBe("none");
    expect(play).not.toHaveBeenCalled();
    // 実行
    document.body.append(root);
    // 検証
    await waitForLoads([media]);
    await settle();
    expect(play).toHaveBeenCalledTimes(1);
  }
});

// 順番を待つ動画が画面に入って待ちが空になっても、1 フレームに 1 個ずつ解放する（正常系）
test("test_attach_media_loads_when_waiting_returned_visible", async () => {
  // 準備
  stubPlay();
  const others = createRootFromHtml(figureHtml() + figureHtml() + figureHtml());
  await attachTracked(others);
  const media = mediaIn(others);
  await waitForLoads(media);
  const root = createRootFromHtml(
    tallHtml({
      height: 3_000,
      content: figureHtml({
        top: VIEWPORT.height + 200,
        attributes: `${PENDING_AUTOPLAY} muted`,
      }),
    }),
  );
  const pending = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([pending]);
  const nextFrame = stubFrames();
  // 取り除いて順番に入れた後、フレームを進める前に画面の中へ戻す
  root.remove();
  await Promise.resolve();
  pending.closest("figure")?.style.setProperty("top", "0");
  document.body.prepend(root);
  await vi.waitFor(() => {
    expect(pending.hasAttribute("autoplay")).toBe(true);
  });
  // 実行
  others.remove();
  await settle();
  const counts = media.map(() => {
    nextFrame();
    return media.filter((item) => !item.hasAttribute("src")).length;
  });
  // 検証
  expect(counts).toEqual([1, 2, 3]);
});

// 戻す前に `src` を変えて取り除き直した動画は、変えた後の記録で戻す（正常系）
test("test_attach_media_loads_when_src_changed_before_restored", async () => {
  // 準備
  const root = createRootFromHtml(figureHtml({ src: LONG_WEBM }));
  const media = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([media]);
  root.remove();
  await waitForRelease(media);
  // 実行: `src` が戻った直後に、読み込みを待たずに別の `src` と速度へ変えて取り除く
  const changed = new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      observer.disconnect();
      media.setAttribute("src", SHORT_WEBM);
      media.playbackRate = 1.5;
      root.remove();
      resolve();
    });
    observer.observe(media, { attributeFilter: ["src"] });
  });
  document.body.append(root);
  await changed;
  await waitForRelease(media);
  document.body.append(root);
  // 検証
  await waitForLoads([media]);
  await settle();
  expect(media.getAttribute("src")).toBe(SHORT_WEBM);
  expect(media.playbackRate).toBe(1.5);
});

// 解放した後に設定された `src` を優先し、再生位置を戻さない（正常系）
test("test_attach_media_loads_when_src_replaced_after_release", async () => {
  // 準備
  const root = createRootFromHtml(figureHtml({ src: LONG_WEBM }));
  const media = firstMedia(root);
  await attachTracked(root);
  await waitForLoads([media]);
  await seekTo({ media, time: 20 });
  root.remove();
  await waitForRelease(media);
  // 実行
  media.setAttribute("src", SHORT_WEBM);
  document.body.append(root);
  // 検証
  await waitForLoads([media]);
  await settle();
  expect(media.getAttribute("src")).toBe(SHORT_WEBM);
  expect(media.currentTime).toBe(0);
});

// Shadow Root の中からの除去と、ホストごとの除去で解放する（正常系）
test("test_attach_media_loads_when_shadow_root", async () => {
  // 準備
  const outer = document.createElement("div");
  elements.push(outer);
  document.body.append(outer);
  const inner = document.createElement("div");
  outer.attachShadow({ mode: "open" }).append(inner);
  const root = document.createElement("div");
  root.innerHTML = figureHtml() + figureHtml();
  inner.attachShadow({ mode: "open" }).append(root);
  await attachTracked(root);
  const [first, second] = mediaIn(root);
  if (first === undefined || second === undefined) {
    throw new Error("動画がありません");
  }
  await waitForLoads([first, second]);
  // 実行・検証: Shadow Root の中から取り除く
  first.closest("figure")?.remove();
  await waitForRelease(first);
  expect(second.hasAttribute("src")).toBe(true);
  // 実行・検証: 外側のホストごと取り除く
  outer.remove();
  await waitForRelease(second);
});

// 解除の後は近づいても読み込まず、読み込みを始めた動画の解放は続ける（正常系）
test("test_attach_media_loads_when_detached", async () => {
  // 準備
  const root = createRootFromHtml(
    tallHtml({
      height: 9_000,
      content: figureHtml({ top: 0 }) + figureHtml({ top: 5_000 }),
    }),
  );
  const detach = await attachTracked(root);
  const [first, far] = mediaIn(root);
  if (first === undefined || far === undefined) {
    throw new Error("動画がありません");
  }
  await waitForLoads([first]);
  // 実行・検証
  detach();
  window.scrollTo(0, 5_000);
  await settle();
  expect(far.getAttribute("preload")).toBe("none");
  // 実行・検証
  root.remove();
  await waitForRelease(first);
});
