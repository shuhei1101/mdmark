import type { LibraryEntry } from "./config.ts";
import {
  extensionFor,
  type MdmarkExtension,
  type MdmarkExtensionModule,
  type MdmarkMarkArgs,
  validateMarkArgs,
} from "./extensions.ts";
import { isMarkOptions } from "./render/mark-options.ts";
import { renderNotice } from "./shared/notice.part.ts";
import { renderSyntaxWarning } from "./shared/syntax-warning.part.ts";
import { type TimeoutLimit, withTimeout } from "./shared/timeout.logic.ts";

/** `import()` で読み込んだモジュールが名前付きで export する構造 */
export type LibraryModule = {
  /** マーカーの場所の要素と、マーカーの引数の JSON のオブジェクトを受けて描く */
  draw: (args: {
    slot: HTMLElement;
    options: Record<string, unknown>;
  }) => void | Promise<void>;
};

/** URL のモジュールを読み込む関数 */
export type ImportModule = (url: string) => Promise<LibraryModule>;

/** モジュールが描き終えたマーカーの場所に付ける属性 */
const DRAWN_ATTRIBUTE = "data-mdmark-drawn";

/** `setEmbeddedLibraries` が入れる、マーカーの名前から外部ライブラリのモジュールを返却する関数を参照する表。無ければ対応表の URL から読み込む。ページの中の全ての `mount` に有効になる */
export let embeddedLibraries:
  | Record<string, () => Promise<LibraryModule>>
  | undefined;

/** 埋めた外部ライブラリを置き換える。`undefined` で対応表の URL から読み込む構造に戻す */
export const setEmbeddedLibraries = (
  loaders: Record<string, () => Promise<LibraryModule>> | undefined,
): void => {
  embeddedLibraries = loaders;
};

/** 既定のモジュールの読み込み方: 動的 `import()` */
const importByUrl: ImportModule = (url) => import(/* @vite-ignore */ url);

/** 要素の中のマーカーの場所ごとに、登録した拡張なら引数を検査して `load` で、対応表なら URL でモジュールを読み込んで `draw` を呼ぶ。引数が合わない場所は記載の警告に、読み込めない・描けない・検査が失敗する場所は通知ブロックに替える */
export const loadLibraries = async ({
  root,
  libraries,
  isCurrent,
  limit,
  importModule = importByUrl,
  definitions = [],
}: {
  /** 描いた要素 */
  root: HTMLElement;
  /** 既定を適用した対応表 */
  libraries: Record<string, LibraryEntry>;
  /** 描いた文書がまだ今のものか */
  isCurrent: () => boolean;
  /** モジュール 1 つの読み込みの上限 */
  limit: TimeoutLimit;
  /** モジュールを読み込む関数（単体テストで差し替える） */
  importModule?: ImportModule;
  /** 範囲で記載した拡張のマーカーから読み込んだ部品の定義。マーカーの場所の `data-mdmark-definition` の番号で参照する */
  definitions?: unknown[];
}): Promise<void> => {
  /** 拡張のマーカーの場所 1 つを描かせる: 引数を検査し、合えば `load` で読み込んで `draw` を呼ぶ */
  const drawExtension = async (target: {
    slot: HTMLElement;
    root: HTMLElement;
    extension: MdmarkExtension;
    argsText: string;
    options: Record<string, unknown>;
  }): Promise<void> => {
    const { slot, extension, argsText, options } = target;
    const value: MdmarkMarkArgs = { options };
    // 範囲で記載したマーカーだけが部品の定義を持つ
    const definitionIndex = slot.getAttribute("data-mdmark-definition");
    if (definitionIndex !== null && Number(definitionIndex) in definitions) {
      value.definition = definitions[Number(definitionIndex)];
    }
    try {
      const warning = await argsWarning({ extension, value, argsText });
      if (warning !== undefined) {
        if (isCurrent()) {
          replaceSlot({ root, slot, html: warning });
        }
        return;
      }
      const module = await cached({
        cache: extensionModules,
        key: extension.directive,
        load: () => withTimeout({ run: () => extension.load(), limit }),
      });
      await callDraw({ module, args: { slot, value } });
      if (isCurrent()) {
        markDrawn(slot);
      }
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      console.error("拡張を読み込めない", extension.name, error);
      replaceSlot({
        root,
        slot,
        html: renderNotice({ name: extension.name, source: "extension" }),
      });
    }
  };
  // 同じ名前のモジュールは、1 回の呼び出しの中で 1 回だけ読み込む
  const modules = new Map<string, Promise<LibraryModule>>();
  const extensionModules = new Map<string, Promise<MdmarkExtensionModule>>();
  const slots = [...root.querySelectorAll<HTMLElement>("[data-mdmark-slot]")];
  await Promise.all(
    slots.map(async (slot) => {
      const name = slot.getAttribute("data-mdmark-slot") ?? "";
      const argsText = slot.getAttribute("data-mdmark-args") ?? "";
      const options = optionsOf(argsText);
      // 設定の対応表より登録した拡張を優先する
      const extension = extensionFor(name);
      if (extension) {
        await drawExtension({ slot, root, extension, argsText, options });
        return;
      }
      // 対応表に無い名前は、文書に生の HTML で記載された要素なので取り除く
      const entry = Object.hasOwn(libraries, name)
        ? libraries[name]
        : undefined;
      if (!entry) {
        slot.remove();
        return;
      }
      const url = new URL(entry.url, document.baseURI).href;
      try {
        const module = await cached({
          cache: modules,
          key: name,
          load: () => loadLibraryModule({ name, url, limit, importModule }),
        });
        await callDraw({ module, args: { slot, options } });
        // 待っている間に再描画された文書のマーカーの場所には手を付けない
        if (isCurrent()) {
          markDrawn(slot);
        }
      } catch (error) {
        if (!isCurrent()) {
          return;
        }
        console.error("外部ライブラリを読み込めない", name, url, error);
        replaceSlot({
          root,
          slot,
          html: renderNotice({ name, figure: entry.figure }),
        });
      }
    }),
  );
};

/** 同じ鍵のモジュールは 1 回だけ読み込む */
const cached = <T>({
  cache,
  key,
  load,
}: {
  cache: Map<string, Promise<T>>;
  key: string;
  load: () => Promise<T>;
}): Promise<T> => {
  let loading = cache.get(key);
  if (!loading) {
    loading = load();
    cache.set(key, loading);
  }
  return loading;
};

/** 外部ライブラリのモジュールを読み込む。埋めた外部ライブラリがあれば URL を読み込まない。表に無い名前は埋めていないものとして失敗にする */
const loadLibraryModule = ({
  name,
  url,
  limit,
  importModule,
}: {
  name: string;
  url: string;
  limit: TimeoutLimit;
  importModule: ImportModule;
}): Promise<LibraryModule> => {
  const embedded = embeddedLibraries;
  if (!embedded) {
    return withTimeout({ run: () => importModule(url), limit });
  }
  const loader = Object.hasOwn(embedded, name) ? embedded[name] : undefined;
  return loader ? loader() : Promise.reject(new Error(`埋めていない: ${name}`));
};

/** モジュールの `draw` を呼ぶ。`draw` が関数でなければ例外を投げる */
const callDraw = async ({
  module,
  args,
}: {
  module: { draw?: unknown };
  args: { slot: HTMLElement } & Record<string, unknown>;
}): Promise<void> => {
  const { draw } = module;
  if (typeof draw !== "function") {
    throw new Error("モジュールが draw を export していない");
  }
  await Reflect.apply(draw, module, [args]);
};

/** 描き終えたマーカーの場所に印を付ける */
const markDrawn = (slot: HTMLElement): void => {
  slot.removeAttribute("role");
  slot.setAttribute(DRAWN_ATTRIBUTE, "");
};

/** マーカーの場所を HTML に替える。`draw` が要素を取り除いていたら、替える先が無い */
const replaceSlot = ({
  root,
  slot,
  html,
}: {
  root: HTMLElement;
  slot: HTMLElement;
  html: string;
}): void => {
  if (root.contains(slot)) {
    slot.outerHTML = html;
  }
};

/** 拡張の決まりに引数が合わなければ、記載の警告の HTML */
const argsWarning = async ({
  extension,
  value,
  argsText,
}: {
  extension: MdmarkExtension;
  value: MdmarkMarkArgs;
  argsText: string;
}): Promise<string | undefined> => {
  if (!extension.schema) {
    return undefined;
  }
  const items = await validateMarkArgs({ schema: extension.schema, value });
  if (items.length === 0) {
    return undefined;
  }
  const args = argsText && argsText !== "{}" ? `: ${argsText}` : "";
  return renderSyntaxWarning({
    mark: `<!-- ${extension.directive}${args} -->`,
    message: `の引数が、拡張 \`${extension.name}\` の決まりに合いません。修正してから再読み込みしてください。`,
    items,
  });
};

/** マーカーの場所の `data-mdmark-args` の JSON を読み込む。属性が無いか読めなければ `{}` */
const optionsOf = (text: string): Record<string, unknown> => {
  if (text === "") {
    return {};
  }
  try {
    const value: unknown = JSON.parse(text);
    return isMarkOptions(value) ? value : {};
  } catch {
    // `render` が書いた属性は読める JSON で、読めないのは文書に生の HTML で記載した要素だけ
    return {};
  }
};
