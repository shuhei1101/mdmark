import { defined } from "../../../src/shared/narrow.logic.ts";
import { createRootFromHtml } from "./dom.ts";
import { renderDoc } from "./render.ts";

/** 60 行の表の 20 行目の行の詳細に、指定した Markdown を入れた文書（表の後ろに `after` を続ける） */
export const longTableWithDetail = ({
  detail,
  after = "",
}: {
  detail: string;
  after?: string;
}): string =>
  [
    "| 名前 | 値 |",
    "| --- | --- |",
    ...Array.from(
      { length: 60 },
      (...[, index]) => `| 行${String(index + 1)} | 値 |`,
    ),
    "",
    '<!-- row-detail: {"at": 20} -->',
    "",
    detail,
    "",
    "<!-- /row-detail -->",
    "",
    after,
    "",
  ].join("\n");

/** Markdown を描いた本文の列（`mount` と同じ `.mdmark-content`）を持つ、描く先の要素をページに配置する */
export const createContentRoot = (markdown: string): HTMLElement =>
  createRootFromHtml(
    `<div class="mdmark-content">${renderDoc({ markdown }).html}</div>`,
  );

/** 描画の更新を、指定した回数だけ待つ */
export const nextFrames = async (count = 2): Promise<void> => {
  for (let frame = 0; frame < count; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** 要素の中の最初の表の、見出し行の下端 */
export const headBottomOf = (root: Element): number =>
  defined(root.querySelector("thead th")).getBoundingClientRect().bottom;

/** 要素の縦の中央と、見出し行の下端から画面の下端までの範囲の中央との差 */
export const centerGap = ({
  root,
  target,
}: {
  root: Element;
  target: Element;
}): number => {
  const { top, bottom } = target.getBoundingClientRect();
  return Math.abs(
    (top + bottom) / 2 -
      (headBottomOf(root) + document.documentElement.clientHeight) / 2,
  );
};
