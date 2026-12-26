import { escapeHtml } from "./escape.logic.ts";

/** 折り畳みの HTML を返却する。タイトルを `summary` の外に配置し、中のリンクとコメントのマーカーを開閉と別に操作できるようにする。`body` は `SLOT_MARKER` を指定できる */
export const renderCollapsible = ({
  title,
  label,
  open,
  body,
  detailsClass = "mdmark-collapsible",
  boxClass,
  titleClass,
}: {
  /** タイトルの行内の HTML（エスケープ済み） */
  title: string;
  /** `summary` のスクリーンリーダー向けの名前の文字。省くと、タイトルからタグを除いた文字 */
  label?: string | undefined;
  /** 既定で開くか */
  open: boolean;
  /** 中身の HTML */
  body: string;
  /** `details` の class */
  detailsClass?: string | undefined;
  /** 外側の `div` の `mdmark-fold` の前に加える class */
  boxClass?: string | undefined;
  /** タイトルの `p` の `mdmark-fold-title` の前に加える class */
  titleClass?: string | undefined;
}): string => {
  const name =
    label === undefined
      ? title
          .replace(/<img\b[^>]*?\balt="([^"]*)"[^>]*>/g, "$1")
          .replace(/<[^>]*>/g, "")
      : escapeHtml(label);
  const box = boxClass === undefined ? "" : `${boxClass} `;
  const heading = titleClass === undefined ? "" : `${titleClass} `;
  return `<div class="${box}mdmark-fold"><p class="${heading}mdmark-fold-title"><span class="mdmark-label-text">${title}</span></p><details class="${detailsClass}"${open ? " open" : ""}><summary aria-label="${name}"></summary><div class="mdmark-fold-body">${body}</div></details></div>`;
};
