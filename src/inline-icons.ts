import { iconNodeSvg, type MdmarkIconNode } from "./shared/icon-node.logic.ts";
import { isRecord } from "./shared/narrow.logic.ts";
import { renderNotice } from "./shared/notice.part.ts";
import { renderSyntaxWarning } from "./shared/syntax-warning.part.ts";
import {
  TimeoutError,
  type TimeoutLimit,
  withTimeout,
} from "./shared/timeout.logic.ts";

declare const __MDMARK_LUCIDE_VERSION__: string;

/** まとめた lucide のバージョン（ビルドと単体テストの `define` で埋める） */
export const LUCIDE_VERSION = __MDMARK_LUCIDE_VERSION__;

/** URL のアイコンのモジュールを読み込む関数 */
export type ImportIconModule = (url: string) => Promise<unknown>;

/** URL へ `HEAD` を送信する関数 */
export type FetchHead = (url: string) => Promise<Response>;

/** 既定のモジュールの読み込み方: 動的 `import()` */
const importByUrl: ImportIconModule = (url) => import(/* @vite-ignore */ url);

/** 既定の `HEAD` の送信方法 */
const fetchHeadByUrl: FetchHead = (url) => fetch(url, { method: "HEAD" });

/** まとめていない名前のアイコンを読み込む jsDelivr の URL を返却する */
export const lucideIconUrl = (name: string): string =>
  `https://cdn.jsdelivr.net/npm/lucide@${LUCIDE_VERSION}/dist/esm/icons/${name}.mjs`;

/** 読み込んだモジュールの既定の export が IconNode の構造か */
const iconNodeOf = (module: unknown): MdmarkIconNode | undefined => {
  const node = isRecord(module) ? module["default"] : undefined;
  return Array.isArray(node) &&
    node.every(
      (item) =>
        Array.isArray(item) &&
        typeof item[0] === "string" &&
        typeof item[1] === "object" &&
        item[1] !== null,
    )
    ? (node satisfies MdmarkIconNode)
    : undefined;
};

/** 読み込めなかった名前の場所を、記載した文字の行内のコードに戻す */
const revertToCode = ({
  element,
  name,
}: {
  element: HTMLElement;
  name: string;
}): HTMLElement => {
  const code = document.createElement("code");
  code.textContent = `icon:${name}`;
  // アイコンの読み込みの後に現れる文字を、コメントの箇所を探す本文の文字に数えないための目印
  code.setAttribute("data-mdmark-icon-fallback", "");
  element.replaceWith(code);
  return code;
};

/** 要素を含む、描く先の要素の直下のブロックを返却する */
const blockOf = ({
  root,
  element,
}: {
  root: HTMLElement;
  element: Element;
}): Element => {
  let block = element;
  while (block.parentElement && block.parentElement !== root) {
    block = block.parentElement;
  }
  return block;
};

/** アイコンの名前を `icons` → Lucide のモジュールの順に探し、見つからなければ Lucide に無い名前であること（`HEAD` が 404）か、読み込めなかった元のエラーを返却する */
export const findIconNode = async ({
  name,
  icons,
  limit,
  importModule = importByUrl,
  fetchHead = fetchHeadByUrl,
}: {
  /** アイコンの名前 */
  name: string;
  /** `icons`（`<mdmark-comments>` は空のオブジェクト） */
  icons: Record<string, MdmarkIconNode>;
  /** モジュールの読み込みと `HEAD` の、それぞれの上限 */
  limit: TimeoutLimit;
  /** モジュールを読み込む関数（既定 `(url) => import(url)`） */
  importModule?: ImportIconModule;
  /** `HEAD` を送信する関数（既定 `(url) => fetch(url, { method: "HEAD" })`） */
  fetchHead?: FetchHead;
}): Promise<
  | { node: MdmarkIconNode }
  | { node: undefined; notFound: true }
  | { node: undefined; notFound: false; error: unknown }
> => {
  const own = Object.hasOwn(icons, name) ? icons[name] : undefined;
  if (own !== undefined) {
    return { node: own };
  }
  const url = lucideIconUrl(name);
  let importError: unknown;
  try {
    const node = iconNodeOf(
      await withTimeout({ run: () => importModule(url), limit }),
    );
    if (node !== undefined) {
      return { node };
    }
    importError = new Error("既定のエクスポートがアイコンの形状ではありません");
  } catch (error) {
    importError = error;
  }
  // 応答が無い読み込み先へは、HEAD を送信しない
  if (importError instanceof TimeoutError) {
    return { node: undefined, notFound: false, error: importError };
  }
  try {
    const { status } = await withTimeout({ run: () => fetchHead(url), limit });
    return status === 404
      ? { node: undefined, notFound: true }
      : { node: undefined, notFound: false, error: importError };
  } catch (error) {
    return { node: undefined, notFound: false, error };
  }
};

/** Lucide に無いアイコンの名前の記載の警告の本文を返却する */
export const missingIconMessage = (name: string): string =>
  `の \`${name}\` は Lucide に無いアイコンの名前です。https://lucide.dev/icons/ で名前を確認してください。記載した文字のまま表示しています。`;

/** 描けなかったアイコンを記載した文字に戻し、Lucide に無い名前なら、ブロックの前に記載の警告を配置する */
const revertIcons = ({
  root,
  name,
  elements,
  notFound,
}: {
  root: HTMLElement;
  name: string;
  elements: HTMLElement[];
  notFound: boolean;
}): void => {
  for (const element of elements) {
    const code = revertToCode({ element, name });
    if (notFound) {
      blockOf({ root, element: code }).insertAdjacentHTML(
        "beforebegin",
        renderSyntaxWarning({
          mark: `icon:${name}`,
          message: missingIconMessage(name),
        }),
      );
    }
  }
};

/** 中が空の行内のアイコンの名前ごとに、`icons` に無ければ jsDelivr のモジュールを 1 回だけ読み込み、svg を同じ名前の全ての場所に入れる。読み込めない名前は行内のコードに戻し、404 は記載の警告、それ以外は文書の先頭に通知ブロックを 1 つだけ配置する */
export const loadInlineIcons = async ({
  root,
  icons,
  isCurrent,
  limit,
  importModule = importByUrl,
  fetchHead = fetchHeadByUrl,
}: {
  /** 描く先の要素 */
  root: HTMLElement;
  /** `icons` */
  icons: Record<string, MdmarkIconNode>;
  /** 描いた文書がまだ今のものか。`import()`・`HEAD` の後に偽なら DOM に触れずに戻る */
  isCurrent: () => boolean;
  /** モジュールの読み込みと `HEAD` の、それぞれの上限 */
  limit: TimeoutLimit;
  /** モジュールを読み込む関数（既定 `(url) => import(url)`） */
  importModule?: ImportIconModule;
  /** `HEAD` を送信する関数（既定 `(url) => fetch(url, { method: "HEAD" })`） */
  fetchHead?: FetchHead;
}): Promise<void> => {
  const byName = new Map<string, HTMLElement[]>();
  for (const element of root.querySelectorAll<HTMLElement>(
    "span.mdmark-inline-icon[data-icon]",
  )) {
    const name = element.dataset["icon"] ?? "";
    if (element.childElementCount > 0 || name === "") {
      continue;
    }
    byName.set(name, [...(byName.get(name) ?? []), element]);
  }
  const status = { offline: false };
  await Promise.all(
    [...byName].map(async ([name, elements]) => {
      const found = await findIconNode({
        name,
        icons,
        limit,
        importModule,
        fetchHead,
      });
      if (!isCurrent()) {
        return;
      }
      if (found.node !== undefined) {
        const svg = iconNodeSvg(found.node);
        for (const element of elements) {
          element.innerHTML = svg;
        }
        return;
      }
      revertIcons({ root, name, elements, notFound: found.notFound });
      if (!found.notFound) {
        status.offline = true;
        console.error(
          `mdmark: Lucide のアイコンを読み込めません: ${lucideIconUrl(name)}`,
          found.error,
        );
      }
    }),
  );
  if (status.offline && isCurrent()) {
    root.insertAdjacentHTML(
      "afterbegin",
      renderNotice({ name: "lucide", source: "icons" }),
    );
  }
};
