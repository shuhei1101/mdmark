/** 中身を持つ部品に中身の代わりに指定し、記法がこの前後で HTML を分ける文字列。Markdown に現れない制御文字だけで作る */
export const SLOT_MARKER = "\u0000mdmark-slot\u0000";

/** 部品の HTML の全ての開始タグに `data-mdmark-own="{nonce}"` を追加する。閉じタグと文字はそのまま */
export const markOwn = ({
  html,
  nonce,
}: {
  html: string;
  nonce: string;
}): string => {
  return html.replace(
    /<([a-zA-Z][a-zA-Z0-9-]*)/g,
    `<$1 data-mdmark-own="${nonce}"`,
  );
};

/** `SLOT_MARKER` の位置で部品の HTML を分ける（差し込みインターフェースが n 個なら n + 1 個に分かれる） */
export const splitSlots = (html: string): string[] => {
  return html.split(SLOT_MARKER);
};
