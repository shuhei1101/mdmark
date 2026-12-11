import type { MarkOptions } from "../render/mark-options.ts";

/** 折り畳みに入れるかと、既定の開閉 */
export type CollapseMode = "none" | "closed" | "open";

/** 表・タブ・ステップのマーカーの `collapse` を読み込んだ結果 */
export type CollapseSpec = {
  /** 折り畳みに入れるかと既定の開閉 */
  collapse: CollapseMode;
  /** 折り畳みの見出し（`collapse.title`）。折り畳まないときと空の文字では入れない */
  title?: string | undefined;
};

/** 表・タブ・ステップのマーカーの設定の `collapse`（共通のオブジェクトの折り畳み）を読み込む */
export const readCollapse = (options: MarkOptions): CollapseSpec => {
  const collapse = options.collapse as
    | { open?: unknown; title?: unknown }
    | undefined;
  if (collapse === undefined) {
    return { collapse: "none" };
  }
  const title =
    typeof collapse.title === "string" && collapse.title !== ""
      ? collapse.title
      : undefined;
  return { collapse: collapse.open === true ? "open" : "closed", title };
};
