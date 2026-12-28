import {
  TimeoutError,
  type TimeoutLimit,
  withAbort,
  withTimeout,
} from "../../../../../../src/shared/timeout.logic.ts";
import type { DiffSource } from "./diff-source.ts";

/** `mount` の戻り値 */
export type MountHandle = {
  update: (options: {
    markdown: string;
    includes?: Record<string, string>;
  }) => void;
  destroy: () => void;
};

/** `import()` で読み込んだ mdmark の配布物のうち、Webview が使用するもの。`diffModes` を持たない前のバージョンもある */
export type Mdmark = {
  mount: (options: {
    el: HTMLElement;
    markdown: string;
    config?: unknown;
    diffSource?: DiffSource;
    docId?: string;
    diffMode?: "blocks";
    /** 取り込む文書の表（前のバージョンは読み込まない） */
    includes?: Record<string, string>;
    /** 設定の `aliases` から作ったエイリアス（前のバージョンは読み込まない） */
    aliases?: unknown[];
    /** 読者が変えた部品の状態を保つ文書のキー（前のバージョンは読み込まない） */
    documentKey?: string;
  }) => MountHandle;
  diffModes?: unknown;
  /** 拡張を登録する。配布物を読み込んだ後、`mount` の前に呼ぶ */
  registerExtension?: (extension: unknown) => void;
};

/** 配布物を実行時の `import()` で読み込む（React Compiler は `import()` を持つコンポーネントを変換しないため、コンポーネントの外に配置する） */
export const loadMdmark = (url: string): Promise<Mdmark> =>
  import(/* @vite-ignore */ url);

/** 配布物の CSS を、テーマとパネルの CSS に上書きされる位置に配置し、適用されるまで待つ。読み込めなくても、CSS の無いまま描けるよう解決する */
export const loadStylesheet = (url: string): Promise<void> =>
  new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url;
    const finish = (): void => {
      resolve();
    };
    link.addEventListener("load", finish, { once: true });
    link.addEventListener("error", finish, { once: true });
    const first = document.head.querySelector('link[rel="stylesheet"]');
    if (first === null) {
      document.head.append(link);
    } else {
      first.before(link);
    }
  });

/** 拡張のモジュールを読み込む関数 */
export type ImportModule = (url: string) => Promise<{ default?: unknown }>;

/** 拡張を実行時の `import()` で読み込む */
const importByUrl: ImportModule = (url) => import(/* @vite-ignore */ url);

/** 拡張の URL を順に読み込み、`default` を読み込んだ配布物の `registerExtension` に指定する。読み込めない・登録できない拡張は飛ばして続ける。上限を超えた拡張は `onTimeout` に渡し、後から読み込めても登録しない */
export const registerExtensions = async ({
  importModule: importModuleOption,
  urls,
  mdmark,
  limit,
  onTimeout,
}: {
  /** 読み込んだ配布物 */
  mdmark: Mdmark;
  /** `boot.extensions` */
  urls: string[];
  /** 拡張 1 つの読み込みの上限 */
  limit: TimeoutLimit;
  /** 上限を超えた拡張の URL を受ける */
  onTimeout: (url: string) => void;
  /** 拡張を読み込む関数 */
  importModule?: ImportModule | undefined;
}): Promise<void> => {
  const importModule = importModuleOption ?? importByUrl;
  for (const url of urls) {
    try {
      const module = await withTimeout({
        run: () => importModule(url),
        limit,
      });
      mdmark.registerExtension?.(module.default);
    } catch (error) {
      console.error("拡張を登録できません:", url, error);
      if (error instanceof TimeoutError) {
        onTimeout(url);
      }
    }
  }
};

/** 配布物を読み込めなかった理由と、待ちの上限を超えたか */
export type LoadFailure = {
  reason: "offline" | "versionMissing";
  timedOut: boolean;
};

/** 読み込めなかった `index.js` の URL を `fetch` の `HEAD` で確認し、404 なら `versionMissing`、それ以外は `offline` と、`HEAD` が上限を超えたかを返却する */
export const classifyLoadFailure = async ({
  fetch: fetchOption,
  url,
  limit,
}: {
  /** 読み込めなかった URL */
  url: string;
  /** 要求に使用する `fetch` */
  fetch: typeof fetch;
  /** `HEAD` の上限 */
  limit: TimeoutLimit;
}): Promise<LoadFailure> => {
  try {
    const { status } = await withAbort({
      run: (signal) => fetchOption(url, { method: "HEAD", signal }),
      limit,
    });
    return {
      reason: status === 404 ? "versionMissing" : "offline",
      timedOut: false,
    };
  } catch (error) {
    return { reason: "offline", timedOut: error instanceof TimeoutError };
  }
};

/** 読み込んだ配布物の `diffModes` が配列で `blocks` を含むとき、差分の色分けに対応する */
export const supportsDiffBlocks = (mdmark: { diffModes?: unknown }): boolean =>
  Array.isArray(mdmark.diffModes) && mdmark.diffModes.includes("blocks");
