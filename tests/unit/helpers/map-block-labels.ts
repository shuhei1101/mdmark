/** 幅の上限で折り返す長さのラベル（全角 43 文字） */
export const LONG_WIRE_LABEL =
  "申し込みの内容と本人の確認の書類を照合してから次の担当の窓口へ渡して控えを保存する処理";

/** 入れ子のブロックの、パンくずが 1 行目のラベルの上まで届く長さの ID */
export const LONG_NEST_ID = "application_receipt_and_review";

/** 線のラベルが、広げる前の配置ではブロックか線に重なるブロック図 */
export const BLOCK_WIRE_LABELS = {
  /** `space` を挟む 1 本の線の長いラベル */
  single: `block-beta
  columns 3
  a["甲"] space b["乙"]
  a -- "${LONG_WIRE_LABEL}" --> b
`,
  /** `space` を挟む、7 文字と 11 文字のラベル */
  spaced: `block-beta
  columns 3
  a["甲"] space b["乙"]
  c["丙"] space d["丁"]
  a -- "受付を完了する" --> b
  c -- "本人の確認の書類を照合" --> d
`,
  /** 同じ行に続く 2 本の線の長いラベル */
  long: `block-beta
  columns 5
  a["甲"] space b["乙"] space c["丙"]
  a -- "${LONG_WIRE_LABEL}" --> b
  b -- "${LONG_WIRE_LABEL}" --> c
`,
  /** 隣り合う列をつなぐ短い線・縦の線・改行を持つラベル */
  places: `block-beta
  columns 4
  a["甲"] b["乙"] space c["丙"]
  d["丁"] e["戊"] space f["己"]
  a -- "申込書類" --> b
  b -- "申し込みの<br>内容を確認" --> c
  a -- "控えを保存する" --> d
  b -- "申し込みの内容と本人の確認の書類を照合" --> e
`,
  /** 入れ子の中の線と、入れ子の内外をつなぐ線 */
  nested: `block-beta
  columns 3
  a["甲"]
  block:${LONG_NEST_ID}:2
    columns 2
    b["乙"] c["丙"]
  end
  d["丁"] space e["戊"]
  a -- "申込書類" --> b
  b -- "照合の結果" --> c
  d -- "控えの保存" --> e
  c -- "差し戻し" --> e
`,
  /** 同じ 2 つのブロックをつなぐ往復の線 */
  roundTrip: `block-beta
  columns 3
  a["甲"] space b["乙"]
  c["丙"]
  a -- "依頼する" --> b
  b -- "返却する" --> a
  a -- "控えを渡す" --> c
  c -- "控えを戻す" --> a
`,
  /** ほかの線の縦の区間が、ラベルを配置する区間を通る図 */
  crossing: `block-beta
  columns 3
  a["甲"] space:2
  c["丙"] space d["丁"]
  a -- "申込書類" --> d
  c -- "本人の確認の書類" --> d
`,
  /** 幅が 1 列の入れ子の中の線 */
  narrowNest: `block-beta
  columns 2
  block:g1
    columns 2
    a["甲"] b["乙"]
  end
  c["丙"]
  a -- "申込書類" --> b
`,
} as const;

/** 広げる前の配置のままで、線のラベルが重ならないブロック図 */
export const BLOCK_CLEAR_LABELS = {
  short: `block-beta
  columns 3
  a["甲"] space b["乙"]
  c["丙"] d["丁"] e["戊"]
  a -- "依頼" --> b
  a --> c
  d --> e
`,
  /** 260px を超えて収まる、縦の線と、`space` を 3 つ挟む横の線 */
  wideDown: `block-beta
  columns 1
  a["甲"]
  b["乙"]
  a -- "${LONG_WIRE_LABEL}" --> b
`,
  wideAcross: `block-beta
  columns 5
  a["甲"] space:3 b["乙"]
  a -- "申し込みの内容と本人の確認の書類を照合してから次の担当" --> b
`,
  /** 改行を持つ、縦と横の線のラベル */
  breaks: `block-beta
  columns 3
  a["甲"] space b["乙"]
  c["丙"]
  a -- "申し込みの<br>内容を確認" --> b
  a -- "一行<br>二行" --> c
`,
  /** ラベルの無い、入れ子の内外をつなぐ線 */
  plainNest: `block-beta
  columns 3
  a["甲"]
  block:g1:2
    columns 2
    b["乙"] c["丙"]
  end
  d["丁"] space e["戊"]
  a --> b
  c --> d
  b --> e
`,
} as const;

type Box = { x: number; y: number; w: number; h: number };

/** 重なるか（辺が接する矩形は重ならない） */
export const boxesMeet = ({ a, b }: { a: Box; b: Box }): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 縦と横の区間だけの線の `d` の、区間ごとの矩形 */
export const pathBoxes = (d: string): Box[] => {
  const boxes: Box[] = [];
  let at = { x: 0, y: 0 };
  for (const [, command, first, second] of d.matchAll(
    /([MHV])(-?[\d.]+)(?: (-?[\d.]+))?/g,
  )) {
    const value = Number(first);
    const next = {
      x: command === "V" ? at.x : value,
      y: command === "H" ? at.y : Number(command === "V" ? first : second),
    };
    if (command !== "M")
      boxes.push({
        x: Math.min(at.x, next.x),
        y: Math.min(at.y, next.y),
        w: Math.abs(at.x - next.x),
        h: Math.abs(at.y - next.y),
      });
    at = next;
  }
  return boxes;
};

/** 配置した図の、確認に使用する値 */
type Layout = {
  items: Array<{
    stateKey: string;
    shape: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  frames: Array<{
    key: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  links: Array<{
    from: string;
    to: string;
    d: string;
    label: { text: string; x: number; y: number } | undefined;
  }>;
};

/** ラベルの 1 行の高さと左右の余白の和（px） */
const LINE = 16;
const INSET = 12;

/** 線のラベルが重なる相手の一覧（`{線}: {相手}`。無ければ空） */
export const labelOverlaps = ({
  layout: { items, frames, links },
  measure,
  trail,
}: {
  layout: Layout;
  /** 1 行の文字の幅 */
  measure: (text: string) => number;
  /** 上端のパンくずの右端と下端 */
  trail?: { right: number; bottom: number } | undefined;
}): string[] => {
  const labels = links.flatMap(({ from, to, label }) => {
    if (label === undefined) return [];
    const lines = label.text.split("\n");
    const w = Math.max(...lines.map(measure)) + INSET;
    const h = lines.length * LINE;
    const box = { x: label.x - w / 2, y: label.y - h / 2, w, h };
    return [{ name: `${from}->${to}`, box }];
  });
  const others = [
    ...items.map(({ stateKey, x, y, width, height }) => ({
      name: `ブロック ${stateKey}`,
      box: { x, y, w: width, h: height },
    })),
    ...items
      .filter(({ shape }) => shape === "collapsed")
      .map(({ stateKey, x, y }) => ({
        name: `ボタン ${stateKey}`,
        box: { x, y: y - 30, w: 60, h: 28 },
      })),
    ...frames.flatMap(({ key, x, y, width, height }) => [
      { name: `見出し ${key}`, box: { x, y, w: width, h: 32 } },
      { name: `左の枠線 ${key}`, box: { x, y, w: 1, h: height } },
      {
        name: `右の枠線 ${key}`,
        box: { x: x + width - 1, y, w: 1, h: height },
      },
      {
        name: `下の枠線 ${key}`,
        box: { x, y: y + height - 1, w: width, h: 1 },
      },
    ]),
    ...links.flatMap(({ from, to, d }) =>
      pathBoxes(d).map((box) => ({
        name: `線 ${from}->${to}`,
        // 幅の無い区間も重なりとして数える
        box: { x: box.x - 0.5, y: box.y - 0.5, w: box.w + 1, h: box.h + 1 },
      })),
    ),
    ...(trail === undefined
      ? []
      : [
          {
            name: "パンくず",
            box: { x: 0, y: 0, w: trail.right, h: trail.bottom },
          },
        ]),
  ];
  return labels.flatMap((...[{ name, box }, index]) =>
    [
      ...others,
      ...labels
        .slice(index + 1)
        .map((other) => ({ name: `ラベル ${other.name}`, box: other.box })),
    ]
      .filter((other) => boxesMeet({ a: box, b: other.box }))
      .map((other) => `${name}: ${other.name}`),
  );
};
