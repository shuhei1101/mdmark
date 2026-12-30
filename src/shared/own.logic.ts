// 部品の関数は `markOwn` を掛けず、コアルールと操作が差し込む前に掛ける。中身の HTML には掛けない
// 埋め込んだ HTML は例外で、先に sanitize を掛けた中身にも掛ける
// Markdown から作ったトークンに記法の属性を付ける場合は、`data-mdmark-own` も付ける。付けない属性は、利用者が記載した属性とみなされて sanitize が落とす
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

/** 保留した HTML の番号を囲む文字列。`nonce` を含むため、文書や索引に記載した文字では作れない */
const heldMarker = (nonce: string): string =>
  `\u0000mdmark-held-${nonce}\u0000`;

/** 許可の検査が要らない HTML を `held` に保留し、検査の後に `restoreHeld` が戻す位置のマーカーを返却する */
export const holdHtml = ({
  html,
  held,
  nonce,
}: {
  /** 保留する HTML。文字をエスケープし、リンク先を検査したもののみを指定する */
  html: string;
  /** 保留した HTML の並び。末尾に追加する */
  held: string[];
  /** 描くごとに作るマーカーの値 */
  nonce: string;
}): string => {
  const marker = heldMarker(nonce);
  held.push(html);
  return `${marker}${String(held.length - 1)}${marker}`;
};

/** `holdHtml` のマーカーを、保留した HTML に戻す */
export const restoreHeld = ({
  html,
  held,
  nonce,
}: {
  html: string;
  held: readonly string[];
  nonce: string;
}): string =>
  held.length === 0
    ? html
    : html
        .split(heldMarker(nonce))
        .map((...[part, index]) =>
          index % 2 === 1 ? (held[Number(part)] ?? "") : part,
        )
        .join("");
