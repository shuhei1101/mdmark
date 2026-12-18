import type { SideTocMode } from "../config.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";
import { renderCopyPanel } from "../table/table.part.ts";

/** 右側の目次に並べる見出し 1 つ */
export type SideTocHeading = {
  /** 見出しのレベル */
  level: 1 | 2 | 3;
  /** 見出しの ID */
  id: string;
  /** 目次に出す見出しの文字 */
  text: string;
  /** 比較元から変わったセクションか。`true` なら項目と右端の線に変更のマーカーを付ける */
  changed?: boolean;
};

/** 変更のマーカーの読み上げで、項目の名前に続ける文言 */
const CHANGED_LABEL = "（変更）";

/** 入れ子にした目次の項目 */
type SideTocItem = {
  heading: SideTocHeading;
  children: SideTocItem[];
};

/** パネルの ID の既定。目次を出すボタンの `aria-controls` に写す */
const DEFAULT_PANEL_ID = "mdmark-side-toc-panel";

/** 見出しの並びを、深いレベルが直前の浅いレベルの入れ子になる木にする */
const nestHeadings = (headings: SideTocHeading[]): SideTocItem[] => {
  const roots: SideTocItem[] = [];
  // 今の見出しまでの祖先の項目（浅いレベルから順）
  const ancestors: SideTocItem[] = [];
  for (const heading of headings) {
    // 同じか浅いレベルの項目は祖先にならない
    while (
      (ancestors[ancestors.length - 1]?.heading.level ?? 0) >= heading.level
    ) {
      ancestors.pop();
    }
    const item: SideTocItem = { heading, children: [] };
    (ancestors[ancestors.length - 1]?.children ?? roots).push(item);
    ancestors.push(item);
  }
  return roots;
};

/** 項目の並びを `li` の並びにする */
const renderItems = ({
  items,
  current,
}: {
  items: SideTocItem[];
  current: string | undefined;
}): string => {
  return items
    .map(({ heading, children }) => {
      const mark = heading.id === current ? ' aria-current="location"' : "";
      const text = escapeHtml(heading.text);
      // 変わったセクションは読み上げの文言をリンクの名前に持たせ、リンクの文字には足さない（目次を出すボタンへ写す文字を変えない）
      const changed =
        heading.changed === true
          ? ` data-changed aria-label="${text}${CHANGED_LABEL}"`
          : "";
      const marker =
        heading.changed === true
          ? '<span class="mdmark-side-toc-changed" aria-hidden="true"></span>'
          : "";
      const link = `<a href="#${escapeHtml(heading.id)}" data-heading-id="${escapeHtml(heading.id)}"${mark}${changed}>${text}${marker}</a>`;
      const nested = children.length
        ? `<ul>${renderItems({ items: children, current })}</ul>`
        : "";
      return `<li>${link}${nested}</li>`;
    })
    .join("");
};

/** すべて展開・すべて折りたたむのボタンの HTML を返却する。文字を持たず、スクリーンリーダー向けの名前とツールチップで操作を伝える */
const renderFoldAll = (): string => {
  const buttons: Array<
    [name: string, label: string, icon: "chevrons-up-down" | "chevrons-down-up"]
  > = [
    ["open", "すべて展開", "chevrons-up-down"],
    ["close", "すべて折りたたむ", "chevrons-down-up"],
  ];
  return buttons
    .map(
      ([name, label, icon]) =>
        `<button class="mdmark-fold-all" type="button" data-fold-all="${name}" aria-label="${label}" title="${label}">${iconSvg(icon)}</button>`,
    )
    .join("");
};

/** 右端の線を見出しの数だけ並べた HTML を返却する */
const renderBars = ({
  headings,
  current,
}: {
  headings: SideTocHeading[];
  current: string | undefined;
}) => {
  return headings
    .map(
      ({ level, id, changed }) =>
        `<span class="mdmark-side-toc-bar" data-level="${String(level)}"${id === current ? " data-current" : ""}${changed === true ? " data-changed" : ""}></span>`,
    )
    .join("");
};

/** Markdown でコピーの状態 */
export type MarkdownCopyState = "idle" | "copied" | "failed";

/** コピーの状態ごとの、コピーのボタンのアイコン */
const MARKDOWN_COPY_ICONS = {
  idle: "copy",
  copied: "check",
  failed: "circle-alert",
} as const satisfies Record<MarkdownCopyState, string>;

/** Markdown でコピー・Markdown でエクスポートのボタンと、読み上げの文を入れる要素の HTML を返却する */
const renderMarkdownButtons = (copy: MarkdownCopyState): string => {
  const button = ({
    name,
    label,
    icon,
  }: {
    name: string;
    label: string;
    icon: string;
  }): string =>
    `<button class="mdmark-markdown-button" type="button" data-markdown="${name}" aria-label="${label}" title="${label}">${icon}</button>`;
  return `<div class="mdmark-side-toc-markdown" role="group" aria-label="Markdown">${button({ name: "copy", label: "Markdown でコピー", icon: iconSvg(MARKDOWN_COPY_ICONS[copy]) })}${button({ name: "export", label: "Markdown でエクスポート", icon: iconSvg("download") })}<span class="mdmark-visually-hidden" role="status"></span></div>`;
};

/** パネルの頭（すべて展開・すべて折りたたむのボタン、Markdown のボタン、ピン止めのボタン）の HTML を返却する */
const renderHead = ({
  sections,
  pinned,
  markdownButtons,
  markdownCopy,
}: {
  sections: boolean;
  pinned: boolean;
  markdownButtons: boolean;
  markdownCopy: MarkdownCopyState;
}): string => {
  const actions = sections
    ? `<div class="mdmark-side-toc-actions">${renderFoldAll()}</div>`
    : "";
  const markdown = markdownButtons ? renderMarkdownButtons(markdownCopy) : "";
  // ピン止めのボタン: 押す前と押した後のアイコンを両方置き、CSS が aria-pressed で片方を出す
  const pin = `<button class="mdmark-side-toc-pin" type="button" aria-pressed="${String(pinned)}" aria-label="目次をピン止め" title="目次をピン止め"><span class="mdmark-side-toc-pin-off">${iconSvg("panel-right-dashed")}</span><span class="mdmark-side-toc-pin-on">${iconSvg("panel-right")}</span></button>`;
  return `<div class="mdmark-side-toc-head">${actions}${markdown}${pin}</div>`;
};

/** Markdown のボタンの指定に既定を適用する */
const markdownOptionsOf = ({
  markdownButtons,
  markdownCopy,
  markdownCopyReason,
  markdownText,
}: {
  markdownButtons?: boolean | undefined;
  markdownCopy?: MarkdownCopyState | undefined;
  markdownCopyReason?: string | undefined;
  markdownText?: string | undefined;
}): {
  markdownButtons: boolean;
  markdownCopy: MarkdownCopyState;
  markdownCopyReason: string | undefined;
  markdownText: string;
} => {
  return {
    markdownButtons: markdownButtons ?? true,
    markdownCopy: markdownCopy ?? "idle",
    markdownCopyReason,
    markdownText: markdownText ?? "",
  };
};

/** コピーできなかったときに頭の後ろへ配置する、手でコピーさせるパネルの HTML。コピーできなかったとき以外は空 */
const renderMarkdownPanel = ({
  markdownButtons,
  markdownCopy,
  panelId,
  markdownText,
  markdownCopyReason,
}: {
  markdownButtons: boolean;
  markdownCopy: MarkdownCopyState;
  markdownCopyReason: string | undefined;
  markdownText: string;
  panelId: string;
}): string => {
  if (!markdownButtons || markdownCopy !== "failed") {
    return "";
  }
  return renderCopyPanel({
    id: `${panelId}-markdown`,
    format: "document",
    text: markdownText,
    reason: markdownCopyReason,
  });
};

/** 右側の目次の HTML を返却する。深いレベルの見出しは直前の浅いレベルの入れ子にし、右端の線を見出しの数だけ並べる */
export const renderSideToc = ({
  headings,
  mode = "hover",
  sections = true,
  markdownButtons,
  markdownCopy,
  markdownCopyReason,
  markdownText,
  open = false,
  pinned = false,
  current,
  panelId = DEFAULT_PANEL_ID,
}: {
  /** 文書の頭からの h1・h2・h3 */
  headings: SideTocHeading[];
  /** 出し方（既定 `hover`） */
  mode?: SideTocMode | undefined;
  /** すべて展開・すべて折りたたむのボタンを配置するか（既定 `true`） */
  sections?: boolean | undefined;
  /** Markdown でコピー・Markdown でエクスポートのボタンを配置するか（既定 `true`） */
  markdownButtons?: boolean | undefined;
  /** Markdown でコピーの状態（既定 `idle`） */
  markdownCopy?: MarkdownCopyState | undefined;
  /** コピーできなかった理由 */
  markdownCopyReason?: string | undefined;
  /** コピーできなかったときにパネルへ入れる Markdown */
  markdownText?: string | undefined;
  /** 目次を出しているか（既定 `false`） */
  open?: boolean | undefined;
  /** ピン止めしているか（既定 `false`） */
  pinned?: boolean | undefined;
  /** 今いるセクションの見出しの ID */
  current?: string | undefined;
  /** パネルの ID */
  panelId?: string;
}): string => {
  const escapedPanelId = escapeHtml(panelId);
  const bars = renderBars({ headings, current });
  const markdown = markdownOptionsOf({
    markdownButtons,
    markdownCopy,
    markdownCopyReason,
    markdownText,
  });
  const head = renderHead({ sections, pinned, ...markdown });
  const panel = renderMarkdownPanel({ ...markdown, panelId });
  const flags = `${open ? " data-open" : ""}${pinned ? " data-pinned" : ""}`;
  return `<aside class="mdmark-side-toc" data-mode="${mode}"${flags}><button class="mdmark-side-toc-toggle" type="button" aria-expanded="${String(open)}" aria-controls="${escapedPanelId}" aria-label="目次を表示" title="目次を表示"><span class="mdmark-side-toc-toggle-wide">${iconSvg("ellipsis")}</span><span class="mdmark-side-toc-toggle-narrow">${iconSvg("panel-right")}</span></button><div class="mdmark-side-toc-rail" aria-hidden="true">${bars}</div><nav class="mdmark-side-toc-panel" id="${escapedPanelId}" aria-label="右側の目次">${head}${panel}<ul class="mdmark-side-toc-list">${renderItems({ items: nestHeadings(headings), current })}</ul></nav></aside>`;
};
