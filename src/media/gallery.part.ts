/** ギャラリーを省いたときの列の数 */
const DEFAULT_COLS = 2;

/** ギャラリーの HTML を返却する */
export const renderGallery = ({
  cols = DEFAULT_COLS,
  body,
}: {
  /** 列の数（既定 2） */
  cols?: number;
  /** 画像の図の並びの HTML（`SLOT_MARKER` を指定できる） */
  body: string;
}): string => {
  return `<div class="mdmark-gallery" style="--mdmark-gallery-cols: ${String(cols)}"><div class="mdmark-gallery-grid">${body}</div></div>`;
};
