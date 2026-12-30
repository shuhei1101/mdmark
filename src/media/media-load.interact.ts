import { ownedElements } from "../shared/own-scope.interact.ts";
import { shouldAutoplay } from "./media-autoplay.logic.ts";

// 読み込みを始める余裕（画面とスクロールする領域の上下に 1 画面分）
const MEDIA_LOAD_MARGIN = "100% 0px";
// 初めて画面に入るまで自動再生を待つ動画・音声に付ける属性
const PENDING_AUTOPLAY_ATTRIBUTE = "data-autoplay-pending";
// 再生バーを持つ動画・音声
const MEDIA_SELECTOR = "figure.mdmark-media video, figure.mdmark-media audio";

/** 解放した動画・音声を入れ直した時に戻す値 */
type ReleasedMedia = {
  /** 解放する前の `src` の属性の値 */
  src: string;
  /** 解放する前の再生位置（秒） */
  time: number;
  /** 解放する前の再生の速度 */
  rate: number;
};

/** ページで共有する監視 */
type MediaObservers = {
  /** 画面に近づいたか */
  near: IntersectionObserver;
  /** 画面に入ったか */
  visible: IntersectionObserver;
  // 読み込みを始めた後に別の Shadow Root の中へ移された要素は、取り除いた通知を受け取れない。監視する範囲で次に子孫が変わった時に解放する
  /** 文書の子孫の追加と削除 */
  removal: MutationObserver;
};

// 監視と記録はページで 1 つを共有し、`destroy` の後も解放を続ける
let sharedObservers: MediaObservers | undefined;
// 読み込みを始めた、文書にある要素
const loaded = new Set<HTMLMediaElement>();
// 文書から取り除かれ、解放を待つ要素（先に取り除かれた順）
const waiting = new Set<HTMLMediaElement>();
// 解放した要素の、入れ直した時に戻す値
const releasedMedia = new WeakMap<HTMLMediaElement, ReleasedMedia>();
// 自動再生を待つ要素の、再生の開始の指定。監視を共有しても、要素を描いた文書の指定を呼ぶ
const autoplayOptions = new WeakMap<HTMLMediaElement, () => boolean>();
// 次のフレームの解放を予約しているか（`waiting` は予約の間に空になることがあるため、件数では判定しない）
let releaseScheduled = false;

/** 監視に加え直し、今の状態の通知をもう一度受ける */
const observeAgain = ({
  observer,
  media,
}: {
  observer: IntersectionObserver;
  media: HTMLMediaElement;
}): void => {
  observer.unobserve(media);
  observer.observe(media);
};

/** 解放した要素に `src` を戻し、読み込み次第、再生位置と速度を戻す。利用側が `src` を設定していれば、記録を削除するのみにする */
const restore = (media: HTMLMediaElement): void => {
  const released = releasedMedia.get(media);
  if (released === undefined) {
    return;
  }
  if (media.hasAttribute("src")) {
    releasedMedia.delete(media);
    return;
  }
  media.addEventListener(
    "loadedmetadata",
    () => {
      // 読み込みを待つ間に解放し直した場合は、新しい記録で戻す
      if (releasedMedia.get(media) !== released) {
        return;
      }
      releasedMedia.delete(media);
      // 読み込みを待つ間に、利用側が別の `src` を設定した場合は戻さない
      if (media.getAttribute("src") === released.src) {
        media.currentTime = released.time;
        media.playbackRate = released.rate;
      }
    },
    { once: true },
  );
  media.setAttribute("src", released.src);
};

/** 読み込みを始めた要素として記録し、文書に届くまでの全ての根で、取り除かれたかを監視する */
const track = ({
  observers,
  media,
}: {
  observers: MediaObservers;
  media: HTMLMediaElement;
}): void => {
  loaded.add(media);
  let root = media.getRootNode();
  observers.removal.observe(root, { childList: true, subtree: true });
  while (root instanceof ShadowRoot) {
    root = root.host.getRootNode();
    observers.removal.observe(root, { childList: true, subtree: true });
  }
};

/** 要素の読み込みを始める */
const startLoad = ({
  observers,
  media,
}: {
  observers: MediaObservers;
  media: HTMLMediaElement;
}): void => {
  observers.near.unobserve(media);
  waiting.delete(media);
  track({ observers, media });
  media.setAttribute("preload", "metadata");
  restore(media);
};

/** 要素の読み込みを解放し、文書へ戻った時に読み込めるよう監視に加える */
const release = ({
  observers,
  media,
}: {
  observers: MediaObservers;
  media: HTMLMediaElement;
}): void => {
  const src = media.getAttribute("src");
  // 再生位置を戻す前にもう一度取り除かれた場合は、始めの記録を残す
  if (src !== null && releasedMedia.get(media)?.src !== src) {
    releasedMedia.set(media, {
      src,
      time: media.currentTime,
      rate: media.playbackRate,
    });
  }
  media.removeAttribute("src");
  media.removeAttribute("autoplay");
  media.setAttribute("preload", "none");
  if (src !== null) {
    media.load();
  }
  observers.near.observe(media);
  if (media.hasAttribute(PENDING_AUTOPLAY_ATTRIBUTE)) {
    observers.visible.observe(media);
  }
};

/** 次のフレームの解放を予約する。予約は 1 つのみにする */
const scheduleRelease = (observers: MediaObservers): void => {
  if (releaseScheduled || waiting.size === 0) {
    return;
  }
  releaseScheduled = true;
  requestAnimationFrame(() => {
    releaseScheduled = false;
    releaseNext(observers);
  });
};

/** 解放を待つ要素を 1 個解放し、残りを次のフレームに回す。待つ間に文書へ戻った要素は解放しない */
const releaseNext = (observers: MediaObservers): void => {
  for (const media of waiting) {
    waiting.delete(media);
    if (!media.isConnected) {
      release({ observers, media });
      break;
    }
    if (media.getAttribute("preload") === "none") {
      observers.near.observe(media);
    } else {
      track({ observers, media });
    }
  }
  scheduleRelease(observers);
  if (waiting.size === 0 && loaded.size === 0) {
    observers.removal.disconnect();
  }
};

/** 読み込みを始めた要素のうち、文書から取り除かれたものを解放の順番に入れる */
const queueRemoved = (observers: MediaObservers): void => {
  for (const media of loaded) {
    if (media.isConnected) {
      continue;
    }
    loaded.delete(media);
    waiting.add(media);
    // 順番を待つ間に利用側が設定した `src` を読み込ませない
    if (!media.hasAttribute("src")) {
      media.setAttribute("preload", "none");
    }
  }
  scheduleRelease(observers);
};

/** 待っていた自動再生を始める。再生の開始の指定が始めないと決めた要素は、止めたままにする */
const startAutoplay = (media: HTMLMediaElement): void => {
  media.removeAttribute(PENDING_AUTOPLAY_ATTRIBUTE);
  if (!shouldAutoplay(autoplayOptions.get(media))) {
    return;
  }
  media.setAttribute("autoplay", "");
  media.play().catch(() => {
    // ブラウザが自動再生を許可しない場合と、読み込む前に取り除かれた場合は、読者が再生バーから再生する
  });
};

/** 範囲に入った通知を受けた要素のうち、文書にあるものに `onEnter` を呼ぶ */
const createEnterObserver = ({
  options,
  onEnter,
}: {
  options: IntersectionObserverInit & { scrollMargin?: string };
  onEnter: (media: HTMLMediaElement) => void;
}): IntersectionObserver =>
  new IntersectionObserver((...[entries, observer]) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !(target instanceof HTMLMediaElement)) {
        continue;
      }
      // 通知は交差の計算の後に届くため、取り除かれた後に受けることがある
      if (target.isConnected) {
        onEnter(target);
      } else {
        observeAgain({ observer, media: target });
      }
    }
  }, options);

/** ページで共有する監視を作る */
const createObservers = (): MediaObservers => {
  const observers: MediaObservers = {
    near: createEnterObserver({
      options: {
        rootMargin: MEDIA_LOAD_MARGIN,
        scrollMargin: MEDIA_LOAD_MARGIN,
      },
      onEnter: (media) => {
        startLoad({ observers, media });
      },
    }),
    visible: createEnterObserver({
      options: {},
      onEnter: (media) => {
        observers.visible.unobserve(media);
        if (!loaded.has(media)) {
          startLoad({ observers, media });
        }
        startAutoplay(media);
      },
    }),
    removal: new MutationObserver(() => {
      queueRemoved(observers);
    }),
  };
  return observers;
};

/** 文書へ入れる前の本文の、再生バーを持つ動画・音声の読み込みと自動再生を遅らせる */
export const deferMediaLoads = (root: ParentNode): void => {
  for (const media of root.querySelectorAll<HTMLMediaElement>(MEDIA_SELECTOR)) {
    media.setAttribute("preload", "none");
    if (media.hasAttribute("autoplay")) {
      media.removeAttribute("autoplay");
      media.setAttribute(PENDING_AUTOPLAY_ATTRIBUTE, "");
    }
  }
};

/** `root` の中の再生バーを持つ動画・音声を、画面に近づいた時に読み込み、文書から取り除かれた時に解放する。まだ近づいていない要素と、まだ画面に入っていない要素の監視を解除する関数を返却する（読み込みを始めた要素の解放は続ける） */
export const attachMediaLoads = ({
  root,
  mediaAutoplay,
}: {
  /** 描いた文書の根 */
  root: HTMLElement;
  /** 自動再生の動画・音声が初めて画面に入った時に呼び、再生を始めるかを返却する（省くと始める） */
  mediaAutoplay?: (() => boolean) | undefined;
}): (() => void) => {
  sharedObservers ??= createObservers();
  const { near, visible } = sharedObservers;
  const targets = ownedElements<HTMLMediaElement>({
    root,
    selector: MEDIA_SELECTOR,
  });
  for (const media of targets) {
    near.observe(media);
    if (media.hasAttribute(PENDING_AUTOPLAY_ATTRIBUTE)) {
      visible.observe(media);
      if (mediaAutoplay !== undefined) {
        autoplayOptions.set(media, mediaAutoplay);
      }
    }
  }
  return () => {
    for (const media of targets) {
      // 解放した要素は、文書へ戻った時に読み込めるよう監視を続ける
      if (!releasedMedia.has(media)) {
        near.unobserve(media);
        visible.unobserve(media);
      }
    }
  };
};
