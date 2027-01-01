import { expect } from "vitest";
import type { DrawnText, FigureReader } from "./map-lines.ts";

/** 要素の矩形（ページの座標） */
type Box = DrawnText["holder"];

/** 1 行に収まる短い文字の、最大の文字の数 */
const SHORT_LENGTH = 2;

/** 空白を除いた文字 */
const withoutSpaces = (text: string): string => text.replaceAll(/\s/g, "");

/** `selector` の文字が `contents` と一致し、長い文字は 2 行以上、2 文字の文字は 1 行で全文を描き、`holder` の矩形に収まることを確かめ、描いた文字を返却する */
export const expectWrappedTexts = async ({
  label,
  reader,
  selector,
  holder,
  contents,
}: {
  label: string;
  reader: Pick<FigureReader, "texts">;
  selector: string;
  /** 文字を囲む要素（`selector` の要素かその祖先） */
  holder: string;
  /** 全ての文字（順不同） */
  contents: readonly string[];
}): Promise<DrawnText[]> => {
  const drawn = await reader.texts({ selector, holder: { closest: holder } });
  expect(drawn.map((item) => item.content).sort(), label).toEqual(
    [...contents].sort(),
  );
  for (const { content, lines, text, holder: outer } of drawn) {
    const name = `${label} ${content}`;
    expect(withoutSpaces(lines.join("")), name).toBe(withoutSpaces(content));
    if (content.length > SHORT_LENGTH)
      expect(lines.length, name).toBeGreaterThan(1);
    else expect(lines, name).toHaveLength(1);
    expect(text.top, name).toBeGreaterThanOrEqual(outer.top - 1);
    expect(text.bottom, name).toBeLessThanOrEqual(outer.bottom + 1);
    expect(text.left, name).toBeGreaterThanOrEqual(outer.left - 1);
    expect(text.right, name).toBeLessThanOrEqual(outer.right + 1);
  }
  return drawn;
};

/** `selector` の要素の矩形 */
export const boxesIn = async ({
  reader,
  selector,
}: {
  reader: Pick<FigureReader, "texts">;
  selector: string;
}): Promise<Box[]> =>
  (await reader.texts({ selector, holder: { closest: selector } })).map(
    (item) => item.holder,
  );

/** 2 つの矩形が縦横とも 1px より大きく重なるか */
const isOverlapped = ({ a, b }: { a: Box; b: Box }): boolean =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** 描いた文字が、互いにも `others` の要素にも重ならないことを確かめる（文字を囲む要素そのものは除く） */
export const expectTextsClear = async ({
  label,
  reader,
  texts,
  others,
}: {
  label: string;
  reader: Pick<FigureReader, "texts">;
  texts: DrawnText[];
  others: string;
}): Promise<void> => {
  const boxes = await boxesIn({ reader, selector: others });
  expect(boxes.length, label).toBeGreaterThan(0);
  const hits = texts.flatMap((...[item, index]) => [
    ...texts
      .slice(index + 1)
      .filter((other) => isOverlapped({ a: item.text, b: other.text }))
      .map((other) => `${item.content} と ${other.content}`),
    ...boxes
      .filter(
        (box) =>
          JSON.stringify(box) !== JSON.stringify(item.holder) &&
          isOverlapped({ a: item.text, b: box }),
      )
      .map((box) => `${item.content} と ${others} ${JSON.stringify(box)}`),
  ]);
  expect(hits, label).toEqual([]);
};

/** 描いた文字の矩形の中を、`paths` の線が通らないことを確かめる */
export const expectPathsClear = async ({
  label,
  reader,
  texts,
  paths,
}: {
  label: string;
  reader: Pick<FigureReader, "points">;
  texts: DrawnText[];
  paths: string;
}): Promise<void> => {
  const points = (await reader.points(paths)).flat();
  expect(points.length, label).toBeGreaterThan(0);
  const crossed = texts.filter(({ text }) =>
    points.some(
      ({ x, y }) =>
        x > text.left + 1 &&
        x < text.right - 1 &&
        y > text.top + 1 &&
        y < text.bottom - 1,
    ),
  );
  expect(
    crossed.map((item) => item.content),
    label,
  ).toEqual([]);
};

/** 長い項目を持つ軸と格子の配置の図の種類ごとの、項目の文字の要素・文字を囲む要素・重ならないことを確かめる要素 */
export const AXIS_ITEM_TEXTS = {
  timeline: {
    selector: ".map-axis-item .mdmark-diagram-node-name",
    holder: ".map-axis-item",
    others: ".map-axis-item",
  },
  block: {
    selector: ".map-axis-item .mdmark-diagram-node-name",
    holder: ".map-axis-item",
    others: ".map-axis-item",
  },
  gitGraph: {
    selector: ".map-axis-caption",
    holder: ".mdmark-diagram-stage",
    others: ".map-axis-item, .map-axis-branch",
  },
  journey: {
    selector: ".map-axis-task > span:first-child",
    holder: ".mdmark-diagram-stage",
    others: ".map-axis-item, .map-axis-actors",
  },
} as const;
