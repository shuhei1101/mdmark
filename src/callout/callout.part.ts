import { renderCollapsible } from "../shared/collapsible.part.ts";

/** 注意書きの種類 */
export type CalloutKind = "note" | "tip" | "important" | "warning" | "caution";

/** 注意書きの種類（引用の 1 行目に記載できる。知らない種類は `note`） */
export const CALLOUT_KINDS: readonly CalloutKind[] = [
  "note",
  "tip",
  "important",
  "warning",
  "caution",
];

/** 種類ごとのタイトルの文言 */
const CALLOUT_TITLES: Record<CalloutKind, string> = {
  note: "補足",
  tip: "ヒント",
  important: "重要",
  warning: "警告",
  caution: "注意",
};

/** 注意書きの HTML を返却する */
export const renderCallout = ({
  kind,
  collapsed = false,
  open = false,
  body,
  title: titleOption,
  titleText,
}: {
  /** 種類 */
  kind: CalloutKind;
  /** 折り畳みか */
  collapsed?: boolean | undefined;
  /** 折り畳みが開いているか */
  open?: boolean | undefined;
  /** タイトルの行内の HTML（エスケープ済み）。指定すると種類の名前はスクリーンリーダーだけにする */
  title?: string | undefined;
  /** 折り畳みの開閉の名前に使用する、タイトルの文字（脚注と注記の参照を含まない）。省くと、`title` からタグを除いた文字 */
  titleText?: string | undefined;
  /** 本文の HTML（`SLOT_MARKER` を指定できる） */
  body: string;
}): string => {
  const label =
    titleOption === undefined
      ? CALLOUT_TITLES[kind]
      : `<span class="mdmark-visually-hidden">${CALLOUT_TITLES[kind]}: </span>${titleOption}`;
  const classes = `markdown-alert markdown-alert-${kind}`;
  if (collapsed) {
    return renderCollapsible({
      title: label,
      label:
        titleOption === undefined || titleText === undefined
          ? undefined
          : `${CALLOUT_TITLES[kind]}: ${titleText}`,
      open,
      body,
      detailsClass: "mdmark-alert-details",
      boxClass: classes,
      titleClass: "markdown-alert-title",
    });
  }
  // アイコンと並べても文の中で折り返すよう、文字を 1 つの要素にまとめる
  return `<div class="${classes}"><p class="markdown-alert-title"><span class="mdmark-label-text">${label}</span></p>${body}</div>`;
};
