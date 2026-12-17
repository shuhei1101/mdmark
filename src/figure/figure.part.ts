import { escapeHtml } from "../shared/escape.logic.ts";

/** 図表の番号のタイトルで囲んだ HTML を返却する。画像はタイトルを下、表はタイトルを上に配置する。`id` を省くと `id` を付けない */
export const renderFigure = ({
  kind,
  id,
  number,
  caption = "",
  body,
}: {
  /** 囲むものの種類 */
  kind: "image" | "table";
  /** マーカーに記載した ID */
  id?: string | undefined;
  /** 文書の頭から種類ごとに数えた番号 */
  number: number;
  /** 画像の title（番号の後ろに配置する） */
  caption?: string | undefined;
  /** 囲む画像か表の HTML（`SLOT_MARKER` を指定できる） */
  body: string;
}): string => {
  const idAttribute = id === undefined ? "" : ` id="fig-${escapeHtml(id)}"`;
  const label = kind === "image" ? "図" : "表";
  const text = kind === "image" ? escapeHtml(caption) : "";
  const figcaption = `<figcaption class="mdmark-figure-caption"><b>${label} ${String(number)}</b>${text}</figcaption>`;
  const content =
    kind === "image" ? `${body}${figcaption}` : `${figcaption}${body}`;
  return `<figure class="mdmark-figure"${idAttribute}>${content}</figure>`;
};
