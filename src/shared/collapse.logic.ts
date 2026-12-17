import type { MarkOptions } from "../render/mark-options.ts";
import { isRecord } from "./narrow.logic.ts";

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
  if (options["collapse"] === undefined) {
    return { collapse: "none" };
  }
  // オブジェクトでない指定（`true` など）は、閉じた折り畳みにする
  const collapse = isRecord(options["collapse"]) ? options["collapse"] : {};
  const title =
    typeof collapse["title"] === "string" && collapse["title"] !== ""
      ? collapse["title"]
      : undefined;
  return { collapse: collapse["open"] === true ? "open" : "closed", title };
};
