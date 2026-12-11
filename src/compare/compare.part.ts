import { renderDiffBlock } from "../diff/diff-blocks.part.ts";
import { renderDiffMessage } from "../diff/diff-message.part.ts";
import { renderDiffSideBySide } from "../diff/diff-side-by-side.part.ts";
import { renderCollapsible } from "../shared/collapsible.part.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { renderTabs } from "../tabs/tabs.part.ts";
import type { CompareRow } from "./rows.ts";

/** 2 つの文を比べる範囲の見せ方 */
export type CompareMode = "tabs" | "side-by-side" | "inline";

/** 見せ方の値の並び（ボタンの並びの順） */
export const COMPARE_MODES = ["tabs", "side-by-side", "inline"] as const;

/** 見せ方ごとのボタンの文言 */
const MODE_LABELS = {
  tabs: "タブ",
  "side-by-side": "横並び",
  inline: "インライン",
} as const satisfies Record<CompareMode, string>;

/** 名前の行内の HTML から、タグを除き文字参照を文字に戻した文字を取り出す */
const plainText = (html: string): string =>
  html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");

/** 文 1 つの要素（名前と中身）。`source` があれば中身の Markdown と開始の行を付ける */
const renderText = (options: {
  name: string;
  text: string;
  source: { markdown: string; line: number } | undefined;
  hidden: boolean;
}): string => {
  const { name, text, source, hidden } = options;
  const attributes =
    source === undefined
      ? ""
      : ` data-source="${escapeHtml(source.markdown)}" data-source-line="${source.line}"`;
  return `<div class="mdmark-compare-text"${attributes}${hidden ? " hidden" : ""}><p class="mdmark-compare-name">${name}</p>${text}</div>`;
};

/** 見せ方のボタンの並び */
const renderModeButtons = (shown: CompareMode): string =>
  `<div class="mdmark-compare-modes" role="group" aria-label="見せ方">${COMPARE_MODES.map(
    (mode) =>
      `<button class="mdmark-compare-mode" type="button" data-mode="${mode}" aria-pressed="${mode === shown}">${MODE_LABELS[mode]}</button>`,
  ).join("")}</div>`;

/** インラインの凡例（記号は読み上げない） */
const renderLegend = (names: string[]): string =>
  `<span class="mdmark-compare-legend" data-kind="del"><span class="mdmark-compare-legend-sign" aria-hidden="true">−</span>${names[0] ?? ""}</span><span class="mdmark-compare-legend" data-kind="add"><span class="mdmark-compare-legend-sign" aria-hidden="true">+</span>${names[1] ?? ""}</span>`;

/** インラインの中身: 組の順に、変えていないブロック・削除と追加のブロック・行をまとめたものを並べる */
const renderInline = (rows: CompareRow[]): string =>
  rows
    .map((row) => {
      if (row.kind === "same") return row.after ?? "";
      if (row.unit !== "block") return row.merged ?? "";
      const parts: string[] = [];
      if (row.kind !== "add") {
        parts.push(
          renderDiffBlock({
            kind: "del",
            unit: "block",
            html: row.before ?? "",
          }),
        );
      }
      if (row.kind !== "del") {
        parts.push(
          renderDiffBlock({
            kind: "add",
            unit: "block",
            html: row.after ?? "",
          }),
        );
      }
      return parts.join("");
    })
    .join("");

/** 2 つの文が同じときの中身: `差分なし` と、色を付けない文を 1 つ */
const renderIdentical = (rows: CompareRow[]): string =>
  `${renderDiffMessage({ kind: "identical" })}${renderInline(rows)}`;

/** 横並びの中身: 列の見出しを 2 つの文の名前にし、印刷でも 2 列にする */
const renderSideBySide = (options: {
  names: string[];
  rows: CompareRow[];
  idPrefix: string;
}): string => {
  const { names, rows, idPrefix } = options;
  const side = (name: string) => ({ label: plainText(name), heading: name });
  return renderDiffSideBySide({
    before: side(names[0] ?? ""),
    after: side(names[1] ?? ""),
    rows: rows.map(({ kind, before, after }) => ({
      kind,
      ...(before === undefined ? {} : { before }),
      ...(after === undefined ? {} : { after }),
    })),
    idPrefix,
    printPair: true,
  });
};

/** タブ名の並び（タブの部品の先頭の要素） */
const TABLIST = /<div class="mdmark-tablist" role="tablist">[\s\S]*?<\/div>/;

/** タブの見せ方: `selected` を指定するとタブ名の並びをバーの左へ移し、指定しなければバーの左を空にする（`mount` がタブ名の並びを作って移す） */
const renderTabsShown = (options: {
  names: string[];
  texts: string[];
  selected: number | undefined;
  idPrefix: string;
}): { lead: string; body: string } => {
  const { names, texts, selected, idPrefix } = options;
  const tabs = renderTabs({
    id: idPrefix,
    titles: names,
    panels: texts,
    ...(selected === undefined ? {} : { selected }),
  });
  const lead = TABLIST.exec(tabs)?.[0] ?? "";
  return { lead, body: tabs.replace(lead, "") };
};

/** 見せ方ごとのバーの左の中身と、本体の中身 */
const renderShown = (options: {
  names: string[];
  texts: string[];
  shown: CompareMode;
  selected: number | undefined;
  rows: CompareRow[];
  idPrefix: string;
}): { lead: string; body: string } => {
  const { names, texts, shown, selected, rows, idPrefix } = options;
  const identical = rows.length > 0 && rows.every((row) => row.kind === "same");
  switch (shown) {
    case "tabs":
      return renderTabsShown({ names, texts, selected, idPrefix });
    case "side-by-side":
      return {
        lead: "",
        body: identical
          ? renderIdentical(rows)
          : renderSideBySide({ names, rows, idPrefix }),
      };
    case "inline":
      return {
        lead: renderLegend(names),
        body: identical ? renderIdentical(rows) : renderInline(rows),
      };
    default:
      return shown satisfies never;
  }
};

/** 範囲の要素の `data-shown`・`data-narrow` の属性 */
const rootAttributes = ({
  shown,
  narrow,
}: {
  shown: CompareMode | undefined;
  narrow: boolean;
}): string =>
  `${shown === undefined ? "" : ` data-shown="${shown}"`}${narrow ? " data-narrow" : ""}`;

/** 部品設計『2つの文を比べる』の HTML を返却する。`shown` が無ければ 2 つの文を名前つきで順に出し、`shown` があれば見せ方のバーとその見せ方の中身を出す。`narrow` なら `data-narrow` を付ける。`collapse` が `closed`・`open` なら折り畳みに入れる */
export const renderCompare = (options: {
  /** 文ごとの名前の行内の HTML（エスケープ済み） */
  names: string[];
  /** 文ごとの中身の HTML */
  texts: string[];
  /** 文ごとの中身の Markdown と開始の行（0 から） */
  sources?: Array<{ markdown: string; line: number }>;
  /** マーカーの見せ方（既定 `tabs`） */
  mode?: CompareMode;
  /** 出している見せ方。省くと見せ方のバーを持たない */
  shown?: CompareMode;
  /** タブの見せ方で選んだ文の位置（省くとタブ名の並びを作らない） */
  selected?: number;
  /** 2 つの文の向かい合う組（`shown` が `side-by-side`・`inline` のとき） */
  rows?: CompareRow[];
  /** 中身の `id` の頭 */
  idPrefix?: string;
  /** 折り畳みに入れるかと既定の開閉（既定 `none`） */
  collapse?: "none" | "closed" | "open";
  /** 折り畳みの見出し（既定は `比較（{名前を・で並べたもの}）`） */
  title?: string;
  /** 描く先の幅が狭いか（真なら横並びのボタンを出さず、タブの見せ方の切り替えをタブ名の並びの上の行へ移す） */
  narrow?: boolean;
}): string => {
  const {
    names,
    texts,
    sources,
    mode = "tabs",
    shown,
    selected,
    rows = [],
    idPrefix = "mdmark-compare",
    collapse = "none",
    title,
    narrow = false,
  } = options;
  const textElements = (hidden: boolean): string =>
    texts
      .map((...[text, index]) =>
        renderText({
          name: names[index] ?? "",
          text,
          source: sources?.[index],
          hidden,
        }),
      )
      .join("");
  let inner: string;
  if (shown === undefined) {
    inner = textElements(false);
  } else {
    const { lead, body } = renderShown({
      names,
      texts,
      shown,
      selected,
      rows,
      idPrefix,
    });
    const kept = sources === undefined ? "" : textElements(true);
    inner = `<div class="mdmark-compare-bar"><div class="mdmark-compare-lead">${lead}</div>${renderModeButtons(shown)}</div><div class="mdmark-compare-body">${body}</div>${kept}`;
  }
  const compare = `<div class="mdmark-compare" data-mode="${mode}"${rootAttributes({ shown, narrow })}>${inner}</div>`;
  if (collapse === "none") {
    return compare;
  }
  return renderCollapsible({
    title: title ?? `比較（${names.map(plainText).join("・")}）`,
    open: collapse === "open",
    body: compare,
  });
};
