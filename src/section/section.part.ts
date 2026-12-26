import { escapeHtml } from "../shared/escape.logic.ts";

/** 見出しの中身の HTML から、タグを除いた文字を取り出す */
const plainText = (html: string): string => {
  return html.replace(/<[^>]*>/g, "");
};

/** セクション（見出しとその中身）の HTML を返却する。`toggle` が `false` のときは開閉のボタンを配置せず中身を隠さない。`headingIds` が `false` のときは見出しの ID とアンカーを出さず、中身に開閉の記録の鍵を出す */
export const renderSection = ({
  level,
  id,
  title,
  open = true,
  toggle = true,
  anchor = true,
  headingIds = true,
  bodyId: bodyIdOption,
  body,
}: {
  /** 見出しの階層 */
  level: 1 | 2 | 3 | 4;
  /** 見出しの ID。中身の `id` を `section-{id}` にする */
  id: string;
  /** 見出しの中身の HTML */
  title: string;
  /** 中身が開いているか（既定 `true`） */
  open?: boolean | undefined;
  /** 開閉のボタンを付けるか（既定 `true`） */
  toggle?: boolean | undefined;
  /** 見出しに ID へのアンカーを付けるか（既定 `true`） */
  anchor?: boolean;
  /** 見出しの ID を出すか（既定 `true`） */
  headingIds?: boolean | undefined;
  /** 中身の `id`（省くと `section-{id}`。`headingIds` が `false` のときは無し） */
  bodyId?: string | undefined;
  /** 中身の HTML（`SLOT_MARKER` を指定できる） */
  body: string;
}): string => {
  const escapedId = escapeHtml(id);
  const key = `section-${escapedId}`;
  const ownId = headingIds ? key : undefined;
  const bodyId = bodyIdOption === undefined ? ownId : escapeHtml(bodyIdOption);
  const controls = bodyId === undefined ? "" : ` aria-controls="${bodyId}"`;
  const heading = toggle
    ? `<button class="mdmark-section-toggle" type="button" aria-expanded="${String(open)}"${controls}>${title}</button>`
    : title;
  const anchorHtml =
    anchor && headingIds
      ? `<a class="mdmark-anchor" href="#${escapedId}" aria-label="「${plainText(title)}」へのリンク"></a>`
      : "";
  const hidden = toggle && !open ? ' hidden="until-found"' : "";
  const headingId = headingIds ? ` id="${escapedId}"` : "";
  const bodyAttributes = `${bodyId === undefined ? "" : ` id="${bodyId}"`}${headingIds ? "" : ` data-section-key="${key}"`}`;
  return `<h${String(level)} class="mdmark-heading"${headingId}>${heading}${anchorHtml}</h${String(level)}><div class="mdmark-section-body"${bodyAttributes} data-section="${open ? "open" : "closed"}"${hidden}>${body}</div>`;
};
