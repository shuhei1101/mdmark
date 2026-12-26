import { escapeHtml } from "../shared/escape.logic.ts";

/** 見出しの中身の HTML から、タグを除いた文字を取り出す */
const plainText = (html: string): string => {
  return html.replace(/<[^>]*>/g, "");
};

/** 見出しの中身。開閉のボタンを付けるときは、中身の `id` をボタンから指す */
const headingContent = ({
  title,
  toggle,
  open,
  bodyId,
  labelId,
}: {
  title: string;
  /** 見出しの文字の要素の `id` */
  labelId: string;
  toggle: boolean;
  open: boolean;
  bodyId: string | undefined;
}): string => {
  if (!toggle) {
    return title;
  }
  const controls = bodyId === undefined ? "" : ` aria-controls="${bodyId}"`;
  return `<span class="mdmark-label-text" id="${labelId}">${title}</span><button class="mdmark-section-toggle" type="button" aria-labelledby="${labelId}" aria-expanded="${String(open)}"${controls}></button>`;
};

/** 中身の開閉の属性。開閉のボタンを付けない中身は、閉じていても隠さない */
const openAttributes = ({
  open,
  toggle,
}: {
  open: boolean;
  toggle: boolean;
}): string => {
  if (open) {
    return ' data-section="open"';
  }
  return ` data-section="closed"${toggle ? ' hidden="until-found"' : ""}`;
};

/** 見出しの ID へのアンカー */
const headingAnchor = ({ id, title }: { id: string; title: string }): string =>
  `<a class="mdmark-anchor" href="#${id}" aria-label="「${plainText(title)}」へのリンク"></a>`;

/** 見出しと中身の `id` と、`id` の無い見出しの中身が持つ開閉の記録の鍵の属性 */
const sectionIds = ({
  id,
  headingIds,
  bodyId: bodyIdOption,
}: {
  id: string;
  headingIds: boolean;
  bodyId: string | undefined;
}): { heading: string; body: string; bodyId: string | undefined } => {
  const key = `section-${id}`;
  const bodyId = bodyIdOption ?? (headingIds ? key : undefined);
  const body = bodyId === undefined ? "" : ` id="${bodyId}"`;
  return headingIds
    ? { heading: ` id="${id}"`, body, bodyId }
    : { heading: "", body: `${body} data-section-key="${key}"`, bodyId };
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
  bodyId,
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
  const ids = sectionIds({
    id: escapedId,
    headingIds,
    bodyId: bodyId === undefined ? undefined : escapeHtml(bodyId),
  });
  const labelId = `${ids.bodyId ?? `section-${escapedId}`}-label`;
  const heading = headingContent({
    title,
    toggle,
    open,
    bodyId: ids.bodyId,
    labelId,
  });
  const labelled = toggle ? ` aria-labelledby="${labelId}"` : "";
  const anchorHtml =
    anchor && headingIds ? headingAnchor({ id: escapedId, title }) : "";
  const state = openAttributes({ open, toggle });
  return `<h${String(level)} class="mdmark-heading"${ids.heading}${labelled}>${heading}${anchorHtml}</h${String(level)}><div class="mdmark-section-body"${ids.body}${state}>${body}</div>`;
};
