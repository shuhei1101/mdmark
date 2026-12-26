import { renderCollapsible } from "../shared/collapsible.part.ts";
import { escapeHtml } from "../shared/escape.logic.ts";

/** ステップの HTML を返却する。`start` が 1 のときは属性を省く。`collapse` が `closed`・`open` なら、折り畳みに入れる */
export const renderSteps = ({
  items,
  start = 1,
  collapse = "none",
  title,
}: {
  /** 項目の HTML */
  items: string[];
  /** 最初の番号（既定 1） */
  start?: number;
  /** 折り畳みに入れるかと既定の開閉（既定 `none`） */
  collapse?: "none" | "closed" | "open" | undefined;
  /** 折り畳みの見出し（既定は `手順（{項目の数} ステップ）`） */
  title?: string | undefined;
}): string => {
  const attribute = start === 1 ? "" : ` start="${String(start)}"`;
  const list = `<ol class="mdmark-steps"${attribute}>${items.map((item) => `<li>${item}</li>`).join("")}</ol>`;
  if (collapse === "none") {
    return list;
  }
  return renderCollapsible({
    title: escapeHtml(title ?? `手順（${String(items.length)} ステップ）`),
    open: collapse === "open",
    body: list,
  });
};
