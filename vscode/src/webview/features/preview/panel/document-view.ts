import type {
  AxeViolation,
  HostMessage,
  InspectedElement,
  PreviewTheme,
} from "../../../../messages.ts";
import type { PreviewState } from "../../../shared/adapters/vscode-api.ts";
import {
  createDiffSource,
  DIFF_DOC_ID,
  type DiffTexts,
} from "./diff-source.ts";
import {
  type Mdmark,
  type MountHandle,
  supportsDiffBlocks,
} from "./load-mdmark.ts";
import {
  type Anchor,
  collectAnchors,
  fractionalLineForTop,
  lineForTop,
  topForLine,
  topInset,
} from "./scroll.ts";

/** `inspect` の `play` で、再生の位置がこの秒数まで進むのを待つ */
const INSPECT_PLAYED_SEC = 0.5;

/** `inspect` の `play` で、再生の位置が進むのを待つ上限（ミリ秒）。実測の最大（722 ミリ秒）の 10 倍が、条件の成立を待つ待機の下限値 10 秒を下回るため、下限値にする */
const INSPECT_PLAY_LIMIT_MS = 10_000;

/** `inspect` の `play` で、再生の位置を確認する間隔（ミリ秒） */
const INSPECT_PLAY_POLL_MS = 50;

/** `render` のメッセージ */
type RenderMessage = Extract<HostMessage, { type: "render" }>;

/** axe-core の `run` の結果のうち、使用するもの */
type AxeResult = {
  violations: {
    id: string;
    impact?: string | null;
    nodes: { target: unknown[] }[];
  }[];
};

/** 結合テストのビルドが配置する axe-core（UMD のため `window.axe` に入る） */
type AxeGlobal = {
  axe?: {
    run: (context: {
      include: Element[];
      exclude: Element[];
    }) => Promise<AxeResult>;
  };
};

// 描く先の要素の子は mdmark のみが書き換え、React は子を描かない
/** React の外の DOM として持つ描く先の要素に、mdmark の `mount`・`update` で文書を描き、スクロールの位置と配色の class を持つ */
export type DocumentView = {
  /** React が描いた描く先の要素を受ける */
  attach: (element: HTMLElement) => void;
  /** 描画を destroy し、描く先の要素と描画を削除する */
  detach: () => void;
  /** 読み込み終えた配布物を受ける */
  useMdmark: (mdmark: Mdmark) => void;
  /** 受けた配布物が差分の色分けに対応するか。受ける前は true */
  supportsDiff: () => boolean;
  /** `render` を受けて文書を描く */
  render: (message: RenderMessage) => void;
  /** 元の行番号の位置を先頭に配置する */
  scrollToLine: (line: number) => void;
  /** 自分が発生させたスクロールなら `undefined`、そうでなければ見えている先頭の行 */
  takeScroll: () => number | undefined;
  /** 見えている先頭の元の行番号。描く前は `undefined` */
  currentLine: () => number | undefined;
  /** 見えている先頭の、切り捨てない元の行番号。描く前は `undefined` */
  currentPosition: () => number | undefined;
  /** `currentPosition()` の位置と今の描画の `uri`。描く前は `undefined` */
  snapshot: () => PreviewState | undefined;
  /** 描く先を包む要素の倍率を替え、見えている先頭の行を保つ */
  setZoom: (level: number) => void;
  /** `selector` に該当する要素ごとの様子を返却する（テストのときだけ） */
  inspect: (args: {
    selector: string;
    play?: boolean | undefined;
  }) => Promise<InspectedElement[]>;
  /** パネルの部品を axe で検査する（テストのときだけ） */
  audit: () => Promise<AxeViolation[]>;
};

/** 画面がスクロールする要素 */
const scroller = (): Element =>
  document.scrollingElement ?? document.documentElement;

/** `light`・`dark` のときだけ包む要素に配色の class を付け、`auto` のときは両方を削除する */
const applyTheme = ({
  root,
  theme,
}: {
  root: HTMLElement;
  theme: PreviewTheme;
}): void => {
  root.classList.toggle("mdmark-theme-light", theme === "light");
  root.classList.toggle("mdmark-theme-dark", theme === "dark");
};

/** 要素 1 つの様子 */
const inspectElement = (element: Element): InspectedElement => {
  const rect = element.getBoundingClientRect();
  const inspected: InspectedElement = {
    tagName: element.tagName.toLowerCase(),
    className: element.getAttribute("class") ?? "",
    attributes: Object.fromEntries(
      element
        .getAttributeNames()
        .map((name) => [name, element.getAttribute(name) ?? ""]),
    ),
    text: element.textContent,
    top: rect.top,
    height: rect.height,
    width: rect.width,
    clientWidth: element.clientWidth,
    clientHeight: element.clientHeight,
    scrollWidth: element.scrollWidth,
    maxHeight: getComputedStyle(element).maxHeight,
  };
  if (element instanceof HTMLImageElement) {
    inspected.naturalWidth = element.naturalWidth;
  }
  if (element instanceof HTMLMediaElement) {
    inspected.currentTime = element.currentTime;
    inspected.readyState = element.readyState;
  }
  return inspected;
};

/** 該当した動画・音声を `muted` で再生し、`play()` を受け付けた要素の再生の位置が `INSPECT_PLAYED_SEC` まで進むのを `INSPECT_PLAY_LIMIT_MS` まで待つ（`play()` が拒まれた要素もそのまま） */
const playMedia = async (selector: string): Promise<void> => {
  const media = [...document.querySelectorAll(selector)].filter(
    (element): element is HTMLMediaElement =>
      element instanceof HTMLMediaElement,
  );
  const playing: HTMLMediaElement[] = [];
  for (const element of media) {
    element.muted = true;
    await element.play().then(
      () => playing.push(element),
      () => undefined,
    );
  }
  const deadline = Date.now() + INSPECT_PLAY_LIMIT_MS;
  while (
    playing.some((element) => element.currentTime < INSPECT_PLAYED_SEC) &&
    Date.now() < deadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, INSPECT_PLAY_POLL_MS));
  }
};

/** `window.axe` が axe-core の `run` を持つか */
const isAxe = (value: unknown): value is NonNullable<AxeGlobal["axe"]> =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "run") === "function";

/** `preview.js` と同じ場所の `test/axe.js` を読み込み、`window.axe` を返却する */
const loadAxe = async (): Promise<NonNullable<AxeGlobal["axe"]>> => {
  const script = document.querySelector<HTMLScriptElement>(
    "script[src$='preview.js']",
  );
  if (script === null) {
    throw new Error("preview.js の script が無い");
  }
  await import(
    /* @vite-ignore */ script.src.replace(/preview\.js$/, "test/axe.js")
  );
  const axe: unknown = Reflect.get(window, "axe");
  if (!isAxe(axe)) {
    throw new Error("axe を読み込めなかった");
  }
  return axe;
};

/** 描く先を包む要素と保存した状態を受け、`DocumentView` を作る */
export const createDocumentView = ({
  root,
  mdmark: mdmarkOption,
  saved: savedOption,
}: {
  /** 描く先を包む要素（`#mdmark-preview`） */
  root: HTMLElement;
  /** 再作成した Webview が `getState` で読み込んだ状態 */
  saved?: PreviewState | undefined;
  /** 読み込んだ配布物（単体テストが指定する） */
  mdmark?: Mdmark;
}): DocumentView => {
  let element: HTMLElement | undefined;
  let mdmark = mdmarkOption;
  let handle: MountHandle | undefined;
  let configKey: string | undefined;
  let pendingScrollTop: number | undefined;
  let diffTexts: DiffTexts | undefined;
  let saved = savedOption;
  let uri: string | undefined;

  /** 描いた文書の要素の `getBoundingClientRect` の値を `scrollTop` の単位に換算する倍率。CSS の `zoom` の中の要素の `getBoundingClientRect` が倍率をかける前の値を返すブラウザ（VS Code の Webview）では `zoom` の値、かけた後の値を返すブラウザでは 1 */
  const rectScale = (target: HTMLElement): number => {
    const level = Number(root.style.zoom) || 1;
    const { height } = target.getBoundingClientRect();
    return height > 0 && target.offsetHeight > 0
      ? (target.offsetHeight * level) / height
      : 1;
  };

  /** 行のマーカーと、見えている先頭の位置（上端の帯があればその下端）。描く前は `undefined` */
  const visibleTop = (): { anchors: Anchor[]; top: number } | undefined => {
    if (handle === undefined || element === undefined) {
      return undefined;
    }
    const scrolling = scroller();
    const scale = rectScale(element);
    return {
      anchors: collectAnchors({ root: element, scroller: scrolling, scale }),
      top:
        scrolling.scrollTop +
        topInset({ root: element, scroller: scrolling, scale }),
    };
  };

  const scrollToLine = (line: number): void => {
    if (element === undefined) {
      return;
    }
    const scrolling = scroller();
    const scale = rectScale(element);
    const anchors = collectAnchors({
      root: element,
      scroller: scrolling,
      scale,
    });
    const before = scrolling.scrollTop;
    // 狭い幅で右側の目次が上端の帯のときは、帯の下端に配置する。帯は動かした後に上端へ留まって下端が変わるため、留まった帯の下端でもう一度配置する
    for (let pass = 0; pass < 2; pass += 1) {
      scrolling.scrollTop =
        topForLine({ anchors, line }) -
        topInset({ root: element, scroller: scrolling, scale });
    }
    if (scrolling.scrollTop !== before) {
      pendingScrollTop = scrolling.scrollTop;
    }
  };

  const currentLine = (): number | undefined => {
    const top = visibleTop();
    return top === undefined
      ? undefined
      : lineForTop({ anchors: top.anchors, top: top.top });
  };

  const currentPosition = (): number | undefined => {
    const top = visibleTop();
    return top === undefined
      ? undefined
      : fractionalLineForTop({ anchors: top.anchors, top: top.top });
  };

  /** 初回と `uri`・`config`・`aliases` のどれかが変わったときは `mount`（前の描画は `destroy`）、それ以外は `update` */
  const draw = ({
    loaded,
    target,
    message,
  }: {
    loaded: Mdmark;
    target: HTMLElement;
    message: RenderMessage;
  }): void => {
    const key = JSON.stringify([message.uri, message.config, message.aliases]);
    const includes: { includes?: Record<string, string> } =
      message.includes === undefined ? {} : { includes: message.includes };
    if (handle !== undefined && key === configKey) {
      // 取り込む文書の表を持たないメッセージ（前のバージョンの拡張機能）は、前の表のまま再描画する
      handle.update({ markdown: message.markdown, ...includes });
      return;
    }
    handle?.destroy();
    handle = loaded.mount({
      el: target,
      markdown: message.markdown,
      config: message.config,
      ...includes,
      ...(message.aliases === undefined ? {} : { aliases: message.aliases }),
      documentKey: message.uri,
      ...(diffTexts === undefined
        ? {}
        : {
            diffSource: createDiffSource(diffTexts),
            docId: DIFF_DOC_ID,
            diffMode: "blocks" as const,
          }),
    });
    configKey = key;
  };

  /** 再作成した Webview は、背面に回す前に保存した行へ戻す（`pendingScrollTop` に覚えるため `revealLine` は送信しない） */
  const restoreSavedLine = (line: number): void => {
    scrollToLine(line);
    // 差分のパネルは描いた後に色分けで再描画して高さが変わるため、その間に動かされていなければ次の描画のタイミングでもう一度配置する
    const placedTop = scroller().scrollTop;
    requestAnimationFrame(() => {
      if (scroller().scrollTop === placedTop) {
        scrollToLine(line);
      }
    });
  };

  return {
    attach: (target) => {
      element = target;
    },
    detach: () => {
      handle?.destroy();
      handle = undefined;
      configKey = undefined;
      element = undefined;
    },
    useMdmark: (loaded) => {
      mdmark = loaded;
    },
    supportsDiff: () => mdmark === undefined || supportsDiffBlocks(mdmark),
    render: (message) => {
      if (mdmark === undefined || element === undefined) {
        throw new Error("mdmark の配布物を読み込む前に render を受けた");
      }
      applyTheme({ root, theme: message.theme });
      // 再描画でスクロールの位置が動かないよう、描く前の位置と Markdown を記録する
      const scrollTop = scroller().scrollTop;
      const previousUri = uri;
      uri = message.uri;
      if (message.previous !== undefined) {
        diffTexts ??= { modified: "", original: "" };
        diffTexts.modified = message.markdown;
        diffTexts.original = message.previous;
      }
      draw({ loaded: mdmark, target: element, message });
      const restoring = saved;
      saved = undefined;
      if (restoring !== undefined && restoring.uri === message.uri) {
        restoreSavedLine(restoring.line);
        return;
      }
      scroller().scrollTop = previousUri === message.uri ? scrollTop : 0;
    },
    scrollToLine,
    takeScroll: () => {
      const pending = pendingScrollTop;
      pendingScrollTop = undefined;
      if (scroller().scrollTop === pending) {
        return undefined;
      }
      return currentLine();
    },
    currentLine,
    currentPosition,
    snapshot: () => {
      const line = currentPosition();
      return line === undefined || uri === undefined
        ? undefined
        : { line, uri };
    },
    setZoom: (level) => {
      const line = currentPosition();
      root.style.zoom = String(level);
      if (line !== undefined) {
        scrollToLine(line);
      }
    },
    inspect: async ({ selector, play = false }) => {
      if (play) {
        await playMedia(selector);
      }
      return [...document.querySelectorAll(selector)].map(inspectElement);
    },
    audit: async () => {
      const axe = await loadAxe();
      const result = await axe.run({
        include: [root],
        exclude: element === undefined ? [] : [element],
      });
      return result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact ?? null,
        targets: violation.nodes.map((node) => node.target.join(" ")),
      }));
    },
  };
};
