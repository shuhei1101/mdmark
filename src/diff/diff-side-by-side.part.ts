import { escapeHtml } from "../shared/escape.logic.ts";
import { renderDiffBlock } from "./diff-blocks.part.ts";

/** 左右に並べる差分の 1 行（向かい合う 1 組のブロック）。`before`・`after` はブロックを描いた HTML */
export type SideBySideRow = {
  kind: "same" | "change" | "add" | "del";
  before?: string;
  after?: string;
};

/** 前の列の変えていないブロックから外す `data-source-line`（前のリビジョンの行番号で、描いた文書の行と対応しない） */
const SOURCE_LINE = /\sdata-source-line="[^"]*"/g;

/** 対の無い向かいの斜線の空き */
const GAP = '<div class="mdmark-diff-pair-gap" aria-hidden="true"></div>';

/** 行の 1 つのセル */
const cell = (html: string): string =>
  `<div class="mdmark-diff-pair-cell">${html}</div>`;

/** 前の列のセルの中身 */
const beforeCell = (row: SideBySideRow): string => {
  if (row.kind === "add") return GAP;
  if (row.kind === "same") return (row.before ?? "").replace(SOURCE_LINE, "");
  return renderDiffBlock({
    kind: "del",
    unit: "block",
    html: row.before ?? "",
  });
};

/** 後の列のセルの中身 */
const afterCell = (row: SideBySideRow): string => {
  if (row.kind === "del") return GAP;
  if (row.kind === "same") return row.after ?? "";
  return renderDiffBlock({ kind: "add", unit: "block", html: row.after ?? "" });
};

/** 列の見出しの文字の HTML: `heading`（行内の HTML）があればそのまま、無ければ `{頭}: {label}` をエスケープした文字 */
const headingOf = ({
  side,
  prefix,
}: {
  side: { label: string; heading?: string };
  prefix: string;
}): string => side.heading ?? escapeHtml(`${prefix}: ${side.label}`);

/** 部品設計『左右に並べる差分』の HTML 文字列を返却する。広い幅の 2 列と狭い幅の 1 列の 2 つの並びを描き、CSS がどちらかを隠す。`printPair` が真なら、印刷では描く先が狭くても 2 列を出す */
export const renderDiffSideBySide = (options: {
  /** `heading` は列の見出しの文字（行内の HTML）。省くと `前: {label}` */
  before: { label: string; heading?: string };
  /** `heading` は列の見出しの文字（行内の HTML）。省くと `後: {label}` */
  after: { label: string; heading?: string };
  rows: SideBySideRow[];
  /** 列の見出しの `id` の頭（差分の場所の `id`） */
  idPrefix: string;
  /** 印刷で 2 列の並びを出すか（既定 `false`） */
  printPair?: boolean;
}): string => {
  const { rows, idPrefix, printPair = false } = options;
  const beforeName = headingOf({ side: options.before, prefix: "前" });
  const afterName = headingOf({ side: options.after, prefix: "後" });
  const column = ({
    side,
    name,
    content,
  }: {
    side: "before" | "after";
    name: string;
    content: (row: SideBySideRow) => string;
  }): string => {
    const id = escapeHtml(`${idPrefix}-${side}`);
    return `<section class="mdmark-diff-pair-col" aria-labelledby="${id}" style="--mdmark-diff-pair-rows: ${rows.length + 1}"><div class="mdmark-diff-pair-head" id="${id}">${name}</div>${rows.map((row) => cell(content(row))).join("")}</section>`;
  };
  const label = (name: string): string =>
    `<p class="mdmark-diff-pair-label">${name}</p>`;
  const stacked = rows
    .map((row) => {
      if (row.kind === "same") return row.after ?? "";
      const parts: string[] = [];
      if (row.kind !== "add") parts.push(label(beforeName), beforeCell(row));
      if (row.kind !== "del") parts.push(label(afterName), afterCell(row));
      return parts.join("");
    })
    .join("");
  const print = printPair ? " data-print-pair" : "";
  return `<div class="mdmark-diff-pair"${print}>${column({ side: "before", name: beforeName, content: beforeCell })}${column({ side: "after", name: afterName, content: afterCell })}</div><div class="mdmark-diff-pair-stacked"${print}>${stacked}</div>`;
};
