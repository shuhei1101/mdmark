import type { Page } from "playwright";
import { expect } from "vitest";
import type { MAP_LINE_BREAKS } from "../unit/helpers/map-line-breaks.ts";

/** map の図の枠（書き出した HTML ではクラスの名前が変わるため、属性で指す） */
export const MAP_FIGURE = 'figure[data-diagram="map"]';

/** 要素の矩形（ページの座標） */
type Box = { left: number; top: number; right: number; bottom: number };

/** 文字の要素を囲む矩形の場所（`closest` の祖先。`inner` があれば、祖先の中の最初に該当する要素） */
type Holder = { closest: string; inner?: string };

/** 文字の要素を読む指定（`index` 番目の図の中の、`selector` に該当する要素） */
export type ReadTextsArgs = {
  index: number;
  selector: string;
  holder?: Holder | undefined;
};

/** 描いた文字の要素の、文字・描いた行ごとの文字と上端・文字の矩形・囲む矩形 */
export type DrawnText = {
  content: string;
  lines: string[];
  tops: number[];
  text: Box;
  holder: Box;
};

/** 図の中の文字の要素を読む（ページの中で実行するため、関数の外の値を参照しない。囲む場所を省くと図の表示の範囲で囲む） */
export const readDrawnTexts = ({
  index,
  selector,
  holder = { closest: ".mdmark-diagram-stage" },
}: ReadTextsArgs): DrawnText[] => {
  const boxOf = (target: Element | Range): Box => {
    const { left, top, right, bottom } = target.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  /** 要素の中の文字を、描いた位置の上端が 4px 以上離れた所で行に分ける */
  const linesOf = (element: Element): Array<{ top: number; text: string }> => {
    const lines: Array<{ top: number; text: string }> = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent ?? "";
      for (let at = 0; at < text.length; at++) {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0) continue;
        const last = lines.at(-1);
        if (last && Math.abs(last.top - rect.top) < 4)
          last.text += text.charAt(at);
        else lines.push({ top: rect.top, text: text.charAt(at) });
      }
    }
    return lines;
  };
  const figure = document.querySelectorAll('figure[data-diagram="map"]')[index];
  if (!figure) throw new Error(`図が無い: ${String(index)}`);
  return [...figure.querySelectorAll(selector)].map((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const outer = element.closest(holder.closest);
    const around =
      holder.inner === undefined ? outer : outer?.querySelector(holder.inner);
    if (!around) throw new Error(`囲む要素が無い: ${selector}`);
    const lines = linesOf(element);
    return {
      content: element.textContent,
      lines: lines.map((line) => line.text.trim()),
      tops: lines.map((line) => line.top),
      text: boxOf(range),
      holder: boxOf(around),
    };
  });
};

/** 図の中の、スクリーンリーダー向けの名前と `title` の文字・全ての文字（ページの中で実行するため、関数の外の値を参照しない） */
export const readFigureTexts = (
  index: number,
): { names: string[]; content: string } => {
  const figure = document.querySelectorAll('figure[data-diagram="map"]')[index];
  if (!figure) throw new Error(`図が無い: ${String(index)}`);
  return {
    names: [figure, ...figure.querySelectorAll("*")].flatMap((element) =>
      ["aria-label", "title"].flatMap((name) => {
        const value = element.getAttribute(name);
        return value === null ? [] : [value];
      }),
    ),
    content: figure.textContent,
  };
};

/** 線の指定（`index` 番目の図の中の、`selector` に該当する `path` と `line`） */
export type ReadPointsArgs = { index: number; selector: string };

/** 図の中の線の上の点を、4px ごとにページの座標で読む（ページの中で実行するため、関数の外の値を参照しない） */
export const readPathPoints = ({
  index,
  selector,
}: ReadPointsArgs): Array<{ x: number; y: number }[]> => {
  const figure = document.querySelectorAll('figure[data-diagram="map"]')[index];
  if (!figure) throw new Error(`図が無い: ${String(index)}`);
  return [...figure.querySelectorAll<SVGGeometryElement>(selector)].map(
    (path) => {
      const matrix = path.getScreenCTM();
      if (!matrix) throw new Error(`線を描いていない: ${selector}`);
      const length = path.getTotalLength();
      return Array.from({ length: Math.ceil(length / 4) + 1 }, (...[, at]) => {
        const point = path.getPointAtLength(Math.min(at * 4, length));
        const { x, y } = point.matrixTransform(matrix);
        return { x, y };
      });
    },
  );
};

/** 図の種類 */
export type LineBreakKind = keyof typeof MAP_LINE_BREAKS;

/** 図の種類ごとの文字の要素の期待値（`lines` は改行する文字の要素ごとの行、`singles` は改行を空白にする 1 行の文字、`wrapped` は改行を空白にし、枠の幅で自動で折り返す文字） */
type TextSpec = {
  selector: string;
  holder?: Holder;
  lines?: string[][];
  singles?: string[];
  wrapped?: string[];
};

/** `{箇所}の一`・`{箇所}の二` の 2 行 */
const twoLines = (place: string): string[] => [`${place}の一`, `${place}の二`];

/** 改行の位置を空白にした 1 行 */
const singleLine = (place: string): string => `${place}の一 ${place}の二`;

const NODE_HOLDER = { closest: ".mdmark-diagram-node" };

/** 開いたグループの見出し（囲む場所は、上端の動かす範囲） */
const groupTitle = (lines: string[]): TextSpec => ({
  selector: ".map-group .map-group-title",
  holder: { closest: ".map-group", inner: ".map-group-bar" },
  lines: [lines],
});

/** ノードの名前 */
const nodeNames = (...places: string[]): TextSpec => ({
  selector: ".mdmark-diagram-node-name",
  holder: NODE_HOLDER,
  lines: places.map(twoLines),
});

/** 線のラベル（ラベルの札で囲む） */
const wireLabels = (...lines: string[][]): TextSpec => ({
  selector: ".mdmark-diagram-label",
  holder: { closest: ".mdmark-diagram-label" },
  lines,
});

const FIGURE_TITLE: TextSpec = {
  selector: ".mdmark-diagram-title",
  holder: { closest: ".mdmark-diagram-head" },
  singles: [singleLine("図名")],
};

const SECTION_TITLE: TextSpec = {
  selector: ".map-axis-frame-title",
  holder: { closest: ".map-axis-frame-head" },
  singles: [singleLine("節名")],
};

/** C4 の図の期待値（`element` は要素の種類の行に出る名前。技術の名前を持たない要素は省く） */
const c4Texts = ({
  title,
  element,
  prefix = "",
}: {
  title: string[];
  element?: string;
  prefix?: string;
}): TextSpec[] => [
  FIGURE_TITLE,
  groupTitle(title),
  nodeNames("名前"),
  {
    selector: ".map-c4-description",
    holder: NODE_HOLDER,
    lines: [twoLines("説明")],
  },
  wireLabels([`${prefix}関係の一`, "関係の二 [技術の一", "技術の二]"]),
  {
    selector: ".mdmark-diagram-node-kind",
    holder: NODE_HOLDER,
    singles:
      element === undefined ? [] : [`[${element}: ${singleLine("技術")}]`],
  },
];

const BOUNDARY_TITLE = ["境界の一", "境界の二［Software System］"];

/** 図の種類ごとの、改行を持つ文字の期待値 */
export const MAP_LINE_TEXTS: Record<LineBreakKind, TextSpec[]> = {
  flowchart: [
    groupTitle(twoLines("枠名")),
    nodeNames("名前", "名前", "名前", "名前", "名前"),
    wireLabels(twoLines("線名")),
  ],
  state: [
    groupTitle(twoLines("枠名")),
    nodeNames("名前", "説明", "注記"),
    wireLabels(twoLines("遷移")),
    { selector: ".map-state-loop-label", lines: [twoLines("保存")] },
  ],
  class: [
    groupTitle(twoLines("枠名")),
    nodeNames("名前", "注記"),
    {
      selector: ".map-class-text",
      holder: NODE_HOLDER,
      lines: [twoLines("属性"), ["操作の一", "操作の二()"]],
    },
    { selector: ".map-class-label", lines: [twoLines("関係")] },
    { selector: ".map-class-card", singles: [singleLine("多重")] },
  ],
  er: [
    groupTitle(twoLines("枠名")),
    nodeNames("名前"),
    { selector: ".map-er-label", lines: [twoLines("関連")] },
  ],
  architecture: [groupTitle(twoLines("枠名")), nodeNames("名前")],
  "c4-context": c4Texts({ title: BOUNDARY_TITLE }),
  "c4-container": c4Texts({ title: BOUNDARY_TITLE, element: "Container" }),
  "c4-component": c4Texts({ title: BOUNDARY_TITLE, element: "Component" }),
  "c4-dynamic": c4Texts({
    title: BOUNDARY_TITLE,
    element: "Container",
    prefix: "1: ",
  }),
  "c4-deployment": c4Texts({
    title: ["配置の一", "配置の二［技術の一", "技術の二］"],
    element: "Container",
  }),
  sequence: [
    nodeNames("元名", "先名"),
    wireLabels(twoLines("文字"), twoLines("自分")),
    {
      selector: ".map-seq-note",
      holder: { closest: ".map-seq-note" },
      lines: [twoLines("注記"), twoLines("右注")],
    },
    {
      selector: ".map-seq-fragment-title",
      holder: { closest: ".map-seq-fragment-tab" },
      lines: [
        ["loop 繰返の一", "繰返の二"],
        ["alt 条件の一", "条件の二"],
      ],
    },
    {
      selector: ".map-seq-section-label",
      holder: { closest: ".map-seq-section-label" },
      lines: [["[別件の一", "別件の二]"]],
    },
  ],
  mindmap: [nodeNames("根名", "項目", "末端")],
  gantt: [
    FIGURE_TITLE,
    SECTION_TITLE,
    { selector: ".map-axis-name", singles: [singleLine("作業")] },
  ],
  timeline: [FIGURE_TITLE, SECTION_TITLE, nodeNames("期間", "出来")],
  gitGraph: [
    {
      selector: ".map-axis-caption",
      lines: [twoLines("印名"), twoLines("文字")],
    },
    {
      selector: ".map-axis-branch",
      holder: { closest: ".map-axis-branch" },
      singles: [singleLine("枝名")],
    },
    {
      selector: ".map-axis-tag",
      holder: { closest: ".map-axis-tag" },
      singles: [singleLine("札名")],
    },
  ],
  journey: [
    FIGURE_TITLE,
    {
      selector: ".map-axis-frame-title",
      holder: { closest: ".map-axis-frame-head" },
      wrapped: [singleLine("節名")],
    },
    {
      selector: ".map-axis-task > span:first-child",
      lines: [twoLines("仕事")],
    },
    {
      selector: ".map-axis-legend",
      holder: { closest: ".mdmark-diagram-legend" },
      singles: [singleLine("担当")],
    },
  ],
  block: [
    nodeNames("箱名"),
    {
      selector: ".map-axis-wire-label",
      holder: { closest: ".map-axis-wire-label" },
      lines: [twoLines("線名")],
    },
  ],
};

/** 改行の記載を持つ箇所の文字（一覧の表示の名前の「の一覧」を除く） */
const BROKEN_PLACE = /の(?:一(?!覧)|二)/;

/** 改行の記載を持つ箇所から出た文字か */
const isBroken = ({ content }: DrawnText): boolean =>
  BROKEN_PLACE.test(content);

/** 内側の矩形が外側の矩形に収まるか（1px 未満の端数を許す） */
const isInside = ({ inner, outer }: { inner: Box; outer: Box }): boolean =>
  inner.left >= outer.left - 1 &&
  inner.top >= outer.top - 1 &&
  inner.right <= outer.right + 1 &&
  inner.bottom <= outer.bottom + 1;

/** 2 つの矩形が縦横とも 1px より大きく重なるか */
const isOverlapped = ({ a, b }: { a: Box; b: Box }): boolean =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** 1 つの図の文字の要素と線を読む関数 */
export type FigureReader = {
  texts: (
    args: Omit<ReadTextsArgs, "index">,
  ) => DrawnText[] | Promise<DrawnText[]>;
  figure: () =>
    | ReturnType<typeof readFigureTexts>
    | Promise<ReturnType<typeof readFigureTexts>>;
  points: (
    selector: string,
  ) =>
    | ReturnType<typeof readPathPoints>
    | Promise<ReturnType<typeof readPathPoints>>;
};

/** Playwright で開いたページの、最初の map の図を読む関数 */
export const figureReaderOf = (page: Page): FigureReader => ({
  texts: (args) => page.evaluate(readDrawnTexts, { index: 0, ...args }),
  figure: () => page.evaluate(readFigureTexts, 0),
  points: (selector) => page.evaluate(readPathPoints, { index: 0, selector }),
});

/** 図の文字が期待値の行に分かれ、改行した文字が囲む矩形に収まることを確かめる（`titled` が偽なら、Mermaid の `title` から出る図の枠のタイトルを除く） */
export const expectLineTexts = async ({
  kind,
  reader,
  titled = true,
}: {
  kind: LineBreakKind;
  reader: Pick<FigureReader, "texts">;
  titled?: boolean;
}): Promise<void> => {
  const specs = MAP_LINE_TEXTS[kind].filter(
    (spec) => titled || spec !== FIGURE_TITLE,
  );
  for (const spec of specs) {
    const label = `${kind} ${spec.selector}`;
    const { selector, holder } = spec;
    const drawn = (await reader.texts({ selector, holder })).filter(isBroken);
    if (spec.wrapped !== undefined) {
      expect(
        drawn.map((item) => item.content),
        label,
      ).toEqual(spec.wrapped);
      for (const item of drawn) {
        expect(item.lines.length, `${label} の行の数`).toBeGreaterThan(1);
        expect(
          isInside({ inner: item.text, outer: item.holder }),
          `${label} が収まるか`,
        ).toBe(true);
      }
      continue;
    }
    const expected = [
      ...(spec.lines ?? []),
      ...(spec.singles ?? []).map((text) => [text]),
    ];
    expect(
      drawn.map((item) => item.lines),
      label,
    ).toEqual(expected);
    if (spec.lines !== undefined)
      expect(
        drawn
          .filter((item) => !isInside({ inner: item.text, outer: item.holder }))
          .map((item) => item.content),
        `${label} が収まらない`,
      ).toEqual([]);
  }
};

/** 図の文字・スクリーンリーダー向けの名前・`title` に改行の記載が無く、名前と `title` では改行の位置が空白 1 つになることを確かめる */
export const expectNoBreakTags = async ({
  label,
  reader,
}: {
  label: string;
  reader: Pick<FigureReader, "figure">;
}): Promise<void> => {
  const { names, content } = await reader.figure();
  expect(content, label).not.toMatch(/<\/?br\s*\/?>/i);
  expect(names.length, label).toBeGreaterThan(0);
  expect(
    names.filter((name) => /<\/?br\s*\/?>|\n/i.test(name)),
    label,
  ).toEqual([]);
  const broken = names.filter((name) => BROKEN_PLACE.test(name));
  expect(broken.length, label).toBeGreaterThan(0);
  expect(
    broken.filter((name) =>
      BROKEN_PLACE.test(name.replaceAll(/(\S\S)の一 \1の二/g, "")),
    ),
    label,
  ).toEqual([]);
};

/** `selector` の改行を持つ文字が、`others` の要素に重ならないことを確かめる（`holder` を指定すると、文字を囲む要素を除く） */
export const expectTextsApart = async ({
  label,
  reader,
  selector,
  others,
  holder,
}: {
  label: string;
  reader: Pick<FigureReader, "texts">;
  selector: string;
  others: string;
  holder?: string;
}): Promise<void> => {
  const texts = (
    await reader.texts({
      selector,
      holder: holder === undefined ? undefined : { closest: holder },
    })
  ).filter(isBroken);
  const boxes = await reader.texts({
    selector: others,
    holder: { closest: others },
  });
  const name = `${label} ${selector} と ${others}`;
  expect(texts.length, name).toBeGreaterThan(0);
  expect(boxes.length, name).toBeGreaterThan(0);
  const pairs = texts.flatMap((item) =>
    boxes
      .filter(
        (box) =>
          JSON.stringify(box.holder) !== JSON.stringify(item.holder) &&
          isOverlapped({ a: item.text, b: box.holder }),
      )
      .map((box) => `${item.content} と ${box.content}`),
  );
  expect(pairs, name).toEqual([]);
};

/** `selector` の要素の矩形が、互いに重ならないことを確かめる */
export const expectBoxesApart = async ({
  label,
  reader,
  selector,
}: {
  label: string;
  reader: Pick<FigureReader, "texts">;
  selector: string;
}): Promise<void> => {
  const boxes = await reader.texts({
    selector,
    holder: { closest: selector },
  });
  expect(boxes.length, label).toBeGreaterThan(1);
  const pairs = boxes.flatMap((...[a, index]) =>
    boxes
      .slice(index + 1)
      .filter((b) => isOverlapped({ a: a.holder, b: b.holder }))
      .map((b) => `${a.content} と ${b.content}`),
  );
  expect(pairs, label).toEqual([]);
};

/** `selector` の改行を持つ文字の矩形の中を、`paths` の線が通らないことを確かめる */
export const expectTextsOffPaths = async ({
  label,
  reader,
  selector,
  paths,
}: {
  label: string;
  reader: Pick<FigureReader, "texts" | "points">;
  selector: string;
  paths: string;
}): Promise<void> => {
  const texts = (await reader.texts({ selector })).filter(isBroken);
  const points = (await reader.points(paths)).flat();
  expect(texts.length, label).toBeGreaterThan(0);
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

/** `selector` の全ての文字が、`holder` の要素に収まることを確かめる */
export const expectTextsInside = async ({
  label,
  reader,
  selector,
  holder,
}: {
  label: string;
  reader: Pick<FigureReader, "texts">;
  selector: string;
  holder: string;
}): Promise<void> => {
  const texts = await reader.texts({ selector, holder: { closest: holder } });
  expect(texts.length, label).toBeGreaterThan(0);
  expect(
    texts
      .filter((item) => !isInside({ inner: item.text, outer: item.holder }))
      .map((item) => item.content),
    label,
  ).toEqual([]);
};

/** 構成図の部品で描く図の線のラベルの要素 */
const FLOW_LABELS: Partial<Record<LineBreakKind, string | undefined>> = {
  architecture: undefined,
  class: ".map-class-label",
  er: ".map-er-label",
  state: ".mdmark-diagram-label, .map-state-loop-label",
};

/** 名前の下に行を持つ図の、行の要素と行の文字 */
const ROW_TEXTS: Partial<Record<LineBreakKind, { row: string; text: string }>> =
  {
    class: { row: ".map-class-member", text: ".map-class-text" },
    er: { row: ".map-er-column", text: ".map-er-name" },
  };

/** 構成図の部品で描く図の、グループの見出し・線のラベル・名前が、ノードと行に重ならないことを確かめる */
export const expectFlowApart = async ({
  kind,
  reader,
}: {
  kind: LineBreakKind;
  reader: Pick<FigureReader, "texts">;
}): Promise<void> => {
  const label = kind;
  const others = ".mdmark-diagram-node";
  await expectTextsApart({
    label,
    reader,
    selector: ".map-group .map-group-title",
    others,
  });
  const labels =
    kind in FLOW_LABELS ? FLOW_LABELS[kind] : ".mdmark-diagram-label";
  if (labels !== undefined)
    await expectTextsApart({ label, reader, selector: labels, others });
  const rows = ROW_TEXTS[kind];
  if (rows === undefined) return;
  await expectTextsApart({
    label,
    reader,
    selector: ".map-multiline-name > .mdmark-diagram-node-name",
    others: rows.row,
  });
  await expectTextsInside({
    label,
    reader,
    selector: rows.text,
    holder: others,
  });
};

/** シーケンス図の、行の位置に配置する文字の要素 */
export const SEQUENCE_ROW_TEXTS =
  ".mdmark-diagram-label, .map-seq-note, .map-seq-fragment-tab, .map-seq-section-label";

/** シーケンス図の、メッセージ・ノート・ブロックのタイトル・区切りのラベルが、互いにもメッセージの線にも重ならないことを確かめる */
export const expectSequenceApart = async (
  reader: Pick<FigureReader, "texts" | "points">,
): Promise<void> => {
  await expectBoxesApart({
    label: "sequence",
    reader,
    selector: SEQUENCE_ROW_TEXTS,
  });
  await expectTextsOffPaths({
    label: "sequence",
    reader,
    selector: SEQUENCE_ROW_TEXTS,
    paths: "path[data-message]",
  });
};

/** マインドマップと軸と格子の配置の図の、改行した文字がほかの項目・ブランチの線・人の丸に重ならないことを確かめる */
export const expectAxisApart = async ({
  kind,
  reader,
}: {
  kind: LineBreakKind;
  reader: Pick<FigureReader, "texts" | "points">;
}): Promise<void> => {
  const node = ".mdmark-diagram-node";
  if (kind === "mindmap" || kind === "timeline" || kind === "block")
    await expectTextsApart({
      label: kind,
      reader,
      selector: ".mdmark-diagram-node-name",
      others: node,
      holder: node,
    });
  if (kind === "block")
    await expectTextsApart({
      label: kind,
      reader,
      selector: ".map-axis-wire-label",
      others: node,
    });
  if (kind === "gitGraph") {
    const selector = ".map-axis-caption";
    await expectTextsApart({ label: kind, reader, selector, others: node });
    await expectTextsOffPaths({
      label: kind,
      reader,
      selector,
      paths: ".map-axis-lane",
    });
  }
  if (kind === "journey")
    await expectTextsApart({
      label: kind,
      reader,
      selector: ".map-axis-task > span:first-child",
      others: ".map-axis-actor",
    });
};
