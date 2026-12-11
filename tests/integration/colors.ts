/** 色の計算値を `rgb(R, G, B)` にそろえる（相対色で求めた色は `color(srgb r g b)` で返るため、0〜1 の成分を 0〜255 に丸める） */
export const toRgb = (value: string): string => {
  const match = /^color\(srgb ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)\)$/.exec(
    value.trim(),
  );
  return match
    ? `rgb(${match
        .slice(1)
        .map((component) => Math.round(Number(component) * 255))
        .join(", ")})`
    : value.trim();
};
