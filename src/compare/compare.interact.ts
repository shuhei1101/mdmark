import { createSegmenter, scopeIds } from "../diff/panel.ts";
import { attachTabGroup } from "../tabs/tabs.interact.ts";
import {
  COMPARE_MODES,
  type CompareMode,
  renderCompare,
} from "./compare.part.ts";
import { type CompareRow, pairCompareRows } from "./rows.ts";

/** 描く先の幅がこの値（rem）未満の間、横並びをインラインで出す */
export const COMPARE_NARROW_REM = 48;

/** 描き直した中身に本文と同じ記法の操作を付け、削除する関数を返却する */
export type AttachContent = (element: HTMLElement) => () => void;

/** 見せ方の値か */
const isCompareMode = (value: string | null): value is CompareMode =>
  COMPARE_MODES.some((mode) => mode === value);

/** 範囲から読み込んだ、描き直しに使用する値 */
type CompareSource = {
  names: string[];
  texts: string[];
  sources: Array<{ markdown: string; line: number }> | undefined;
  mode: CompareMode;
};

/** 文 1 つの要素から、名前の HTML・中身の HTML・中身の Markdown と開始の行を読み込む */
const readText = (text: HTMLElement) => {
  const clone = text.cloneNode(true) as HTMLElement;
  const name = clone.querySelector(":scope > .mdmark-compare-name");
  name?.remove();
  const markdown = text.getAttribute("data-source");
  const line = Number(text.getAttribute("data-source-line"));
  return {
    name: name?.innerHTML ?? "",
    text: clone.innerHTML,
    source:
      markdown === null || Number.isNaN(line) ? undefined : { markdown, line },
  };
};

/** 範囲の要素から、描き直しに使用する値を読み込む */
const readCompare = (element: HTMLElement): CompareSource => {
  const texts = [
    ...element.querySelectorAll<HTMLElement>(":scope > .mdmark-compare-text"),
  ].map(readText);
  const sources = texts.map((text) => text.source);
  const mode = element.getAttribute("data-mode");
  return {
    names: texts.map((text) => text.name),
    texts: texts.map((text) => text.text),
    sources: sources.every((source) => source !== undefined)
      ? sources
      : undefined,
    mode: isCompareMode(mode) ? mode : "tabs",
  };
};

/** 中身の HTML を画面に配置する前の断片にし、`data-source-line` を文の中の行にして `id` に頭を付ける */
const fragmentOf = (options: {
  html: string;
  line: number;
  prefix: string;
}): HTMLElement => {
  const holder = document.createElement("div");
  holder.innerHTML = options.html;
  for (const element of holder.querySelectorAll<HTMLElement>(
    "[data-source-line]",
  )) {
    const line = Number(element.getAttribute("data-source-line"));
    element.setAttribute("data-source-line", String(line - options.line));
  }
  scopeIds({ root: holder, prefix: options.prefix });
  return holder;
};

/** 2 つの文の組（文の中身の Markdown が無ければ空） */
const rowsOf = ({
  source,
  idPrefix,
}: {
  source: CompareSource;
  idPrefix: string;
}): CompareRow[] => {
  const [before, after] = source.sources ?? [];
  if (before === undefined || after === undefined) {
    return [];
  }
  return pairCompareRows({
    before: {
      root: fragmentOf({
        html: source.texts[0] ?? "",
        line: before.line,
        prefix: `${idPrefix}-before-`,
      }),
      markdown: before.markdown,
    },
    after: {
      root: fragmentOf({
        html: source.texts[1] ?? "",
        line: after.line,
        prefix: `${idPrefix}-after-`,
      }),
      markdown: after.markdown,
    },
    segmenter: createSegmenter(),
  });
};

/** 描く先の幅が横並びを出さない幅か */
const isNarrow = (root: HTMLElement): boolean => {
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  return root.getBoundingClientRect().width < COMPARE_NARROW_REM * rem;
};

/** HTML の文字列の最初の要素 */
const elementOf = (html: string): HTMLElement => {
  const template = document.createElement("template");
  template.innerHTML = html;
  const element = template.content.firstElementChild;
  if (!(element instanceof HTMLElement)) {
    throw new Error("2 つの文を比べる範囲を描けません");
  }
  return element;
};

/** 範囲の中の操作できる部品に、`root` の中の順を `data-param-index` で残す。描き直した部品も、`root` に指定した部品の定義を同じ順で参照する */
const tagParams = ({
  root,
  element,
}: {
  root: HTMLElement;
  element: HTMLElement;
}): void => {
  const params = [...root.querySelectorAll<HTMLElement>(".mdmark-param")];
  for (const param of element.querySelectorAll<HTMLElement>(".mdmark-param")) {
    param.dataset.paramIndex ??= String(params.indexOf(param));
  }
};

/** 描き直した範囲の中身に操作を付け、削除する関数を返却する。タブの見せ方は範囲のタブの組だけに切り替えを付けてタブの並びをバーの左へ移し、中身へは文ごとに操作を付ける */
const attachShown = (options: {
  element: HTMLElement;
  next: CompareMode;
  attach: AttachContent;
}): (() => void) => {
  const { element, next, attach } = options;
  const detachers: Array<() => void> = [];
  const body = element.querySelector<HTMLElement>(
    ":scope > .mdmark-compare-body",
  );
  const tabs = body?.querySelector<HTMLElement>(":scope > .mdmark-tabs");
  if (next === "tabs" && tabs) {
    detachers.push(attachTabGroup({ tabs }));
    const tablist =
      tabs.querySelector(":scope > .mdmark-tablist-wrap") ??
      tabs.querySelector(":scope > .mdmark-tablist");
    if (tablist !== null) {
      element.querySelector(".mdmark-compare-lead")?.append(tablist);
    }
    for (const panel of tabs.querySelectorAll<HTMLElement>(
      ":scope > .mdmark-tab-panel",
    )) {
      detachers.push(attach(panel));
    }
  } else if (body) {
    detachers.push(attach(body));
  }
  return () => {
    for (const detach of detachers) {
      detach();
    }
  };
};

/** 範囲の通し番号 */
let compareCount = 0;

/** 範囲 1 つに操作を付け、`render` の構造に戻す関数を返却する */
const attachOne = (options: {
  root: HTMLElement;
  element: HTMLElement;
  attach: AttachContent;
}): (() => void) => {
  const { root, attach } = options;
  tagParams({ root, element: options.element });
  const source = readCompare(options.element);
  compareCount += 1;
  const idPrefix = `mdmark-compare-${compareCount}`;
  const rows = rowsOf({ source, idPrefix });
  let element = options.element;
  let chosen = source.mode;
  let printing = false;
  let shown: CompareMode | undefined;
  let detachContent: (() => void) | undefined;

  /** 今の幅と印刷の状態で出す見せ方（`undefined` はバーを持たない状態） */
  const shownNow = (): CompareMode | undefined => {
    if (printing) {
      return chosen === "tabs" ? undefined : chosen;
    }
    return chosen === "side-by-side" && isNarrow(root) ? "inline" : chosen;
  };

  /** 見せ方のボタンを持つ状態で、描く先の幅が狭いか（印刷では狭い幅の並びにしない） */
  const narrowNow = (): boolean => !printing && isNarrow(root);

  /** 中身の操作と、タブの並びの操作を削除する */
  const clear = () => {
    detachContent?.();
    detachContent = undefined;
  };

  /** 見せ方で描き直し、中身に操作を付ける */
  const render = (next: CompareMode | undefined) => {
    clear();
    shown = next;
    const replaced = elementOf(
      renderCompare({
        names: source.names,
        texts: source.texts,
        ...(source.sources === undefined ? {} : { sources: source.sources }),
        mode: source.mode,
        ...(next === undefined
          ? {}
          : { shown: next, rows, idPrefix, narrow: narrowNow() }),
      }),
    );
    element.replaceWith(replaced);
    element = replaced;
    if (next === undefined) {
      return;
    }
    detachContent = attachShown({ element: replaced, next, attach });
  };

  /** 見せ方のボタン（中身の比べる範囲のボタンを除く） */
  const buttons = () => [
    ...element.querySelectorAll<HTMLButtonElement>(
      ":scope > .mdmark-compare-bar .mdmark-compare-modes > button",
    ),
  ];

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>(
      ".mdmark-compare-mode",
    );
    const mode = button?.getAttribute("data-mode") ?? null;
    if (
      button?.closest(".mdmark-compare") !== element ||
      !isCompareMode(mode)
    ) {
      return;
    }
    chosen = mode;
    render(shownNow());
    element
      .querySelector<HTMLElement>(`.mdmark-compare-mode[data-mode="${mode}"]`)
      ?.focus();
  };

  const onKeydown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const current = buttons();
    const index = current.indexOf(event.target as HTMLButtonElement);
    if (step === undefined || index < 0) {
      return;
    }
    event.preventDefault();
    current[(index + step + current.length) % current.length]?.focus();
  };

  const onBeforePrint = () => {
    printing = true;
    render(shownNow());
  };

  const onAfterPrint = () => {
    printing = false;
    render(shownNow());
  };

  const observer = new ResizeObserver(() => {
    const next = shownNow();
    if (next !== shown) {
      render(next);
    } else if (next !== undefined) {
      element.toggleAttribute("data-narrow", narrowNow());
    }
  });

  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKeydown);
  window.addEventListener("beforeprint", onBeforePrint);
  window.addEventListener("afterprint", onAfterPrint);
  render(shownNow());
  observer.observe(root);
  return () => {
    observer.disconnect();
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKeydown);
    window.removeEventListener("beforeprint", onBeforePrint);
    window.removeEventListener("afterprint", onAfterPrint);
    render(undefined);
  };
};

/** 各 `mdmark-compare` を見せ方のボタンを持つ状態で描き直し、見せ方の切り替え・狭い幅での切り替え（`data-narrow`）・印刷の前後の切り替えを付ける。監視と受け取りを削除し、範囲を `render` の構造に戻す関数を返却する */
export const attachCompare = ({
  root,
  options,
}: {
  root: HTMLElement;
  options: { attach: AttachContent };
}): (() => void) => {
  const detachers = [...root.querySelectorAll<HTMLElement>(".mdmark-compare")]
    .filter(
      (element) => element.parentElement?.closest(".mdmark-compare") === null,
    )
    .map((element) => attachOne({ root, element, attach: options.attach }));
  return () => {
    for (const detach of detachers) {
      detach();
    }
  };
};
