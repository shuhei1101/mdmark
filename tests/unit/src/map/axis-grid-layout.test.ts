import { expect, test } from "vitest";
import {
  BLOCK,
  GANTT,
  GIT_GRAPH,
  JOURNEY,
  TIMELINE,
} from "../../helpers/map.ts";
import {
  BLOCK_CLEAR_LABELS,
  BLOCK_WIRE_LABELS,
  LONG_NEST_ID,
  labelOverlaps,
  pathBoxes,
} from "../../helpers/map-block-labels.ts";

/** 軸と格子の配置を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLayout = () => import("../../../../src/map/axis-grid-layout.ts");
const loadAxisGrid = () => import("../../../../src/map/axis-grid.ts");

/** 見つかった値を返し、無ければテストを失敗させる */
const present = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error("配置が見つかりません");
  return value;
};

/** 読み取って配置する */
const layOut = async ({
  kind,
  source,
  entered,
  collapsed,
  selected,
  titleLines,
  itemLines,
  branchColors,
  measureLabel,
  trail,
}: {
  kind: "gantt" | "timeline" | "gitGraph" | "journey" | "block";
  source: string;
  entered?: string;
  collapsed?: string[];
  selected?: { kind: "item" | "branch" | "actor"; key: string };
  titleLines?: Record<string, 1 | 2>;
  itemLines?: Record<string, number>;
  branchColors?: Record<string, string>;
  measureLabel?: (text: string) => number;
  trail?: { right: number; bottom: number };
}) => {
  const { parseAxisGrid } = await loadAxisGrid();
  const { layoutAxisGrid } = await loadLayout();
  const grid = parseAxisGrid({ kind, source });
  const layout = layoutAxisGrid({
    grid,
    entered,
    collapsed: new Set(collapsed ?? []),
    today: "2026-11-12",
    selected,
    ...(titleLines === undefined ? {} : { titleLines }),
    ...(itemLines === undefined ? {} : { itemLines }),
    ...(branchColors === undefined ? {} : { branchColors }),
    measureLabel,
    trail,
  });
  const keyOf = (label: string) =>
    grid.items.find((item) => item.label === label || item.id === label)
      ?.stateKey;
  const placed = (label: string) =>
    layout.items.find(
      (item) => item.stateKey === keyOf(label) || item.stateKey === label,
    );
  return { grid, layout, placed };
};

// 日付の軸（正常系）
test("test_layout_axis_grid_when_gantt", async () => {
  // 準備・実行
  const { layout, placed } = await layOut({ kind: "gantt", source: GANTT });
  const off = await layOut({
    kind: "gantt",
    source: GANTT.replace(
      "excludes weekends",
      "excludes weekends\n  todayMarker off",
    ),
  });
  // 検証
  const req = placed("要件を決める");
  const des = placed("設計する");
  expect(des?.x).toBe((req?.x ?? 0) + (req?.width ?? 0));
  expect(layout.ticks[0]?.value).toBe("2026-11-02");
  const tick = layout.ticks.find((item) => item.value === "2026-11-12");
  expect(layout.today).toBe(tick?.x);
  expect(off.layout.today).toBeUndefined();
});

// 閉じた section と中へ入った section（正常系）
test("test_layout_axis_grid_when_gantt_collapsed_entered", async () => {
  // 準備
  const whole = await layOut({ kind: "gantt", source: GANTT });
  // 実行
  const closed = await layOut({
    kind: "gantt",
    source: GANTT,
    collapsed: ["開発"],
  });
  const entered = await layOut({
    kind: "gantt",
    source: GANTT,
    entered: "s3",
  });
  // 検証
  const dev = closed.layout.items.find((item) => item.stateKey === "開発");
  expect(dev).toMatchObject({ shape: "collapsed", count: 2 });
  expect(closed.layout.ticks).toEqual(whole.layout.ticks);
  expect(entered.layout.items).toHaveLength(2);
  expect(entered.layout.ticks[0]?.value).toBe("2026-11-09");
  expect(entered.layout.ticks.at(-1)?.value).toBe("2026-11-17");
});

// 記載順の軸と閉じた section（正常系）
test("test_layout_axis_grid_when_timeline", async () => {
  // 準備
  const { AXIS_GRID_LAYOUT } = await loadLayout();
  // 実行
  const open = await layOut({ kind: "timeline", source: TIMELINE });
  const closed = await layOut({
    kind: "timeline",
    source: TIMELINE,
    collapsed: ["記法を作る"],
  });
  // 検証
  const xs = [
    "2026-04",
    "2026-05",
    "2026-06",
    "2026-08",
    "2026-10",
    "2026-11",
  ].map((label) => open.placed(label)?.x ?? Number.NaN);
  for (let index = 1; index < xs.length; index += 1) {
    expect((xs[index] ?? 0) - (xs[index - 1] ?? 0)).toBe(AXIS_GRID_LAYOUT.step);
  }
  const first = closed.placed("2026-04")?.x ?? 0;
  expect(closed.placed("2026-08")?.x).toBe(first + AXIS_GRID_LAYOUT.step * 2);
});

// ブランチの線（正常系）
test("test_layout_axis_grid_when_git_graph", async () => {
  // 準備・実行
  const { grid, layout, placed } = await layOut({
    kind: "gitGraph",
    source: GIT_GRAPH,
  });
  // 検証
  const lanes = layout.lanes.filter((lane) => lane.kind === "branch");
  expect(lanes.map((lane) => lane.key)).toEqual(["main", "develop", "feat"]);
  const xs = grid.items.map(
    (item) =>
      layout.items.find((placedItem) => placedItem.stateKey === item.stateKey)
        ?.x ?? Number.NaN,
  );
  for (let index = 1; index < xs.length; index += 1) {
    expect(xs[index]).toBeGreaterThan(xs[index - 1] ?? 0);
  }
  const axis = placed("axis");
  const feat = lanes.find((lane) => lane.key === "feat");
  expect((axis?.y ?? 0) + (axis?.height ?? 0) / 2).toBe(feat?.y);
});

// 点数の高さと人の線（正常系）
test("test_layout_axis_grid_when_journey", async () => {
  // 準備・実行
  const selected = await layOut({
    kind: "journey",
    source: JOURNEY,
    selected: { kind: "actor", key: "AI" },
  });
  const closed = await layOut({
    kind: "journey",
    source: JOURNEY,
    collapsed: ["点検する"],
  });
  // 検証
  const ys = selected.layout.items.map((item) => item.y);
  expect(selected.placed("文書を開く")?.y).toBe(Math.min(...ys));
  expect(selected.placed("ずれを直す")?.y).toBe(Math.max(...ys));
  const actorLane = selected.layout.lanes.find(
    (lane) => lane.kind === "actor" && lane.key === "AI",
  );
  expect(actorLane?.members).toHaveLength(3);
  const check = closed.layout.items.find(
    (item) => item.stateKey === "点検する",
  );
  expect(check?.y).toBe(closed.placed("記法を調べる")?.y);
});

// 格子と閉じた入れ子（正常系）
test("test_layout_axis_grid_when_block", async () => {
  // 準備
  const { AXIS_GRID_LAYOUT } = await loadLayout();
  // 実行
  const open = await layOut({ kind: "block", source: BLOCK });
  const closed = await layOut({
    kind: "block",
    source: BLOCK,
    collapsed: ["core"],
  });
  // 検証
  const page = present(open.placed("page"));
  const cdn = present(open.placed("cdn"));
  expect(page.width).toBeGreaterThan(cdn.width * 2);
  expect(open.placed("mdmark")?.x).toBe(page.x);
  const openCore = present(
    open.layout.frames.find((frame) => frame.key === "core"),
  );
  expect(openCore.x).toBe(cdn.x);
  expect(
    closed.layout.items.find((item) => item.stateKey === "core"),
  ).toMatchObject({ width: openCore.width, height: AXIS_GRID_LAYOUT.row });
  expect(closed.placed("doc")?.x).toBe(open.placed("doc")?.x);
});

// 改行を持つ期間と出来事（正常系）
test("test_layout_axis_grid_when_timeline_line_breaks", async () => {
  // 準備・実行
  const { placed } = await layOut({
    kind: "timeline",
    source: "timeline\n  期間の一<br>期間の二 : 一<br>二<br>三 : 出来事\n",
  });
  // 検証
  expect(present(placed("期間の一\n期間の二")).height).toBe(42);
  const first = present(placed("一\n二\n三"));
  expect(first.height).toBe(65);
  expect(present(placed("出来事")).y).toBeGreaterThan(first.y + first.height);
});

// 改行を持つ commit の ID（正常系）
test("test_layout_axis_grid_when_git_graph_line_breaks", async () => {
  // 準備・実行
  const { layout } = await layOut({
    kind: "gitGraph",
    source:
      'gitGraph\n  commit id: "印の一<br>印の二"\n  branch dev\n  commit id: "map"\n',
  });
  // 検証
  const [main, dev] = layout.lanes;
  expect(present(dev).y - present(main).y).toBe(79);
});

// 改行を持つタスク名（正常系）
test("test_layout_axis_grid_when_journey_line_breaks", async () => {
  // 準備・実行
  const source = (name: string) =>
    `journey\n  ${name}: 3: 作成者\n  図を書く: 4: 作成者\n`;
  const two = await layOut({
    kind: "journey",
    source: source("記法を<br>調べる"),
  });
  const one = await layOut({ kind: "journey", source: source("記法を調べる") });
  // 検証
  expect(two.layout.height - one.layout.height).toBe(16);
  const positions = ({ layout }: typeof one) =>
    layout.items.map(({ x, y, width, height }) => ({ x, y, width, height }));
  expect(positions(two)).toEqual(positions(one));
});

// 改行を持つブロックと線のラベル（正常系）
test("test_layout_axis_grid_when_block_line_breaks", async () => {
  // 準備・実行
  const { placed } = await layOut({
    kind: "block",
    source:
      'block-beta\n  columns 1\n  a["箱の一<br>箱の二"]\n  b["保存先"]\n  a -- "線の一<br>線の二" --> b\n',
  });
  // 検証
  const a = present(placed("a"));
  expect(a.height).toBe(42);
  expect(present(placed("b")).y - (a.y + a.height)).toBe(52);
});

// 改行を持つブロックと同じ行のブロック（正常系）
test("test_layout_axis_grid_when_block_row_line_breaks", async () => {
  // 準備・実行
  const { placed } = await layOut({
    kind: "block",
    source:
      'block-beta\n  columns 2\n  a["箱の一<br>箱の二"] b["隣の箱"]\n  c["下の箱"] d["下の隣"]\n  b --> c\n',
  });
  // 検証
  const [a, b, c, d] = ["a", "b", "c", "d"].map((key) => present(placed(key)));
  expect([a?.height, b?.height]).toEqual([42, 42]);
  expect([c?.height, d?.height]).toEqual([32, 32]);
});

// タイムラインとジャーニーのボタンの下の見出し（正常系）
test("test_layout_axis_grid_when_title_lines", async () => {
  // 準備
  const sources = {
    timeline:
      "timeline\n  section 一\n    期間 1 : 出来事 1\n  section 二\n    期間 2 : 出来事 2\n",
    journey:
      "journey\n  section 一\n    調べる: 3: 作成者\n  section 二\n    記載する: 5: 作成者\n",
  };
  /** 線の `d` の y 座標だけを `shift` 下げた文字にする */
  const lowered = ({ d, shift }: { d: string; shift: number }): string =>
    d.replace(
      /([ ,V])(-?[\d.]+)/gu,
      (...[, before, y]: string[]) =>
        `${before ?? ""}${String(Number(y) + shift)}`,
    );
  for (const kind of ["timeline", "journey"] as const) {
    // 実行
    const source = sources[kind];
    const { layout: before } = await layOut({ kind, source });
    const { layout: after } = await layOut({
      kind,
      source,
      titleLines: { 一: 2, 二: 1 },
    });
    // 検証
    expect(after.height).toBe(before.height + 36);
    expect(after.items).toEqual(
      before.items.map((item) => ({ ...item, y: item.y + 36 })),
    );
    expect(after.ticks).toEqual(
      before.ticks.map((tick) => ({ ...tick, y: tick.y + 36 })),
    );
    expect(after.links.map(({ d }) => d)).toEqual(
      before.links.map(({ d }) => lowered({ d, shift: 36 })),
    );
    expect(before.frames.map(({ titleLines }) => titleLines)).toEqual([0, 0]);
    expect(after.frames.map(({ titleLines }) => titleLines)).toEqual([2, 1]);
  }
});

// ブロック図の同じ行の入れ子の見出し（正常系）
test("test_layout_axis_grid_when_block_title_lines", async () => {
  // 準備
  const source = [
    "block-beta",
    "  columns 2",
    "  block:one",
    '    a["一"]',
    "  end",
    "  block:two",
    '    b["二"]',
    "  end",
    "  block:three:2",
    '    c["三"]',
    "  end",
  ].join("\n");
  // 実行
  const before = await layOut({ kind: "block", source });
  const after = await layOut({
    kind: "block",
    source,
    titleLines: { one: 2 },
  });
  // 検証
  const yOf = ([{ placed }, key]: [typeof before, string]) =>
    present(placed(key)).y;
  const topOf = ([{ layout }, key]: [typeof before, string]) =>
    present(layout.frames.find((frame) => frame.key === key)).y;
  for (const key of ["a", "b", "c"])
    expect(yOf([after, key])).toBe(yOf([before, key]) + 36);
  for (const key of ["one", "two"])
    expect(topOf([after, key])).toBe(topOf([before, key]));
  expect(topOf([after, "three"])).toBe(topOf([before, "three"]) + 36);
  expect(yOf([after, "c"]) - topOf([after, "three"])).toBe(
    yOf([before, "c"]) - topOf([before, "three"]),
  );
});

// ブロック図の矢じりの無い線（正常系）
test("test_layout_axis_grid_when_headless_link", async () => {
  // 準備・実行
  const { layout } = await layOut({
    kind: "block",
    source: "block-beta\n  columns 3\n  a b c\n  a --- b\n  b --> c\n",
  });
  // 検証
  expect(layout.links.map(({ head }) => head)).toEqual([false, true]);
});

// 色を指定したブランチ（正常系）
test("test_layout_axis_grid_when_branch_color", async () => {
  // 準備
  const source = [
    "gitGraph",
    '  commit id: "a"',
    "  branch feat",
    '  commit id: "b"',
    "  checkout main",
    "  merge feat",
  ].join("\n");
  // 実行
  const plain = await layOut({ kind: "gitGraph", source });
  const colored = await layOut({
    kind: "gitGraph",
    source,
    branchColors: { feat: "purple" },
  });
  // 検証
  const colorsOf = ({ layout, placed }: typeof plain) => ({
    feat: layout.lanes.find((lane) => lane.key === "feat")?.color,
    commit: placed("b")?.color,
    merge: layout.links.find((wire) => wire.kind === "merge")?.color,
    main: layout.lanes.find((lane) => lane.key === "main")?.color,
    first: placed("a")?.color,
  });
  const before = colorsOf(plain);
  expect(before.feat).not.toBe("purple");
  expect(colorsOf(colored)).toEqual({
    feat: "purple",
    commit: "purple",
    merge: "purple",
    main: before.main,
    first: before.first,
  });
  const withoutColors = (layout: typeof plain.layout) =>
    JSON.stringify(layout, (...[key, value]: [string, unknown]) =>
      key === "color" ? undefined : value,
    );
  expect(withoutColors(colored.layout)).toBe(withoutColors(plain.layout));
});

// 描いて測った行の数（正常系）
test("test_layout_axis_grid_when_item_lines", async () => {
  // 準備
  const long = "長".repeat(30);
  const cases = [
    {
      kind: "timeline",
      source: (name: string) => `timeline\n  期間 : ${name} : 次\n`,
    },
    {
      kind: "gitGraph",
      source: (name: string) =>
        `gitGraph\n  commit id: "${name}"\n  branch feat\n  commit id: "次"\n`,
    },
    {
      kind: "journey",
      source: (name: string) => `journey\n  ${name}: 3: 人\n  次: 3: 人\n`,
    },
    {
      kind: "block",
      source: (name: string) =>
        `block-beta\n  columns 1\n  a["${name}"]\n  b["次"]\n`,
    },
  ] as const;
  // 実行
  const measured = await Promise.all(
    cases.map(async ({ kind, source }) => {
      const first = await layOut({ kind, source: source(long) });
      const key = present(first.placed(long)).stateKey;
      const withLines = (lines: number) =>
        layOut({ kind, source: source(long), itemLines: { [key]: lines } });
      const short = await layOut({ kind, source: source("短い") });
      return {
        kind,
        long,
        three: await withLines(3),
        one: await withLines(1),
        short,
      };
    }),
  );
  // 検証
  const at = (kind: string) =>
    present(measured.find((entry) => entry.kind === kind));
  for (const { three, one, short } of measured) {
    expect(present(three.placed(long)).lines).toBe(3);
    const geometry = ({ layout }: typeof one) => ({
      height: layout.height,
      items: layout.items.map(({ x, y, width, height, lines }) => ({
        x,
        y,
        width,
        height,
        lines,
      })),
    });
    expect(geometry(one)).toEqual(geometry(short));
  }
  expect(present(at("timeline").three.placed(long)).height).toBe(17 * 3 + 14);
  expect(present(at("block").three.placed(long)).height).toBe(17 * 3 + 8);
  const git = at("gitGraph");
  expect(
    present(git.three.placed("次")).y - present(git.one.placed("次")).y,
  ).toBe(15 * 2);
  const journey = at("journey");
  expect(journey.three.layout.height - journey.one.layout.height).toBe(16 * 2);
});

/** 1 文字 12px の幅 */
const measureLabel = (text: string): number => Array.from(text).length * 12;

/** ラベルの無い図と、重なりの無い図の、広げない配置（図の大きさ・ブロックの矩形・線の経路） */
const CLEAR_LAYOUTS = [
  {
    name: "short",
    source: BLOCK_CLEAR_LABELS.short,
    size: [548, 148],
    items: [
      [24, 24, 156, 32],
      [368, 24, 156, 32],
      [24, 92, 156, 32],
      [196, 92, 156, 32],
      [368, 92, 156, 32],
    ],
    wires: [
      "M180 40 H274 V40 H368",
      "M102 56 V74 H102 V92",
      "M352 108 H360 V108 H368",
    ],
  },
  {
    name: "wideDown",
    source: BLOCK_CLEAR_LABELS.wideDown,
    size: [204, 148],
    items: [
      [24, 24, 156, 32],
      [24, 92, 156, 32],
    ],
    wires: ["M102 56 V74 H102 V92"],
  },
  {
    name: "wideAcross",
    source: BLOCK_CLEAR_LABELS.wideAcross,
    size: [892, 80],
    items: [
      [24, 24, 156, 32],
      [712, 24, 156, 32],
    ],
    wires: ["M180 40 H446 V40 H712"],
  },
  {
    name: "breaks",
    source: BLOCK_CLEAR_LABELS.breaks,
    size: [548, 164],
    items: [
      [24, 24, 156, 32],
      [368, 24, 156, 32],
      [24, 108, 156, 32],
    ],
    wires: ["M180 40 H274 V40 H368", "M102 56 V82 H102 V108"],
  },
  {
    name: "plainNest",
    source: BLOCK_CLEAR_LABELS.plainNest,
    size: [548, 188],
    items: [
      [24, 24, 156, 32],
      [204, 56, 148, 32],
      [368, 56, 148, 32],
      [24, 132, 156, 32],
      [368, 132, 156, 32],
    ],
    wires: [
      "M180 40 H192 V72 H204",
      "M368 72 H274 V148 H180",
      "M352 72 H360 V148 H368",
    ],
  },
];

// 重なりの無いブロック図は配置を変えない（正常系）
test("test_layout_axis_grid_when_block_labels_already_clear", async () => {
  for (const { name, source, ...expected } of CLEAR_LAYOUTS) {
    // 準備・実行
    const { layout } = await layOut({ kind: "block", source, measureLabel });
    // 検証
    expect([layout.width, layout.height], name).toEqual(expected.size);
    expect(
      layout.items.map(({ x, y, width, height }) => [x, y, width, height]),
      name,
    ).toEqual(expected.items);
    expect(
      layout.links.map(({ d }) => d),
      name,
    ).toEqual(expected.wires);
    expect(labelOverlaps({ layout, measure: measureLabel }), name).toEqual([]);
    // 折り返さず、記載した改行のみを持つ
    const written = [...source.matchAll(/-- "(.*)" -->/g)].map(([, text]) =>
      (text ?? "").replaceAll("<br>", "\n"),
    );
    expect(
      layout.links.flatMap(({ label }) => (label ? [label.text] : [])),
      name,
    ).toEqual(written);
  }
});

// 線のラベルをブロック・ほかのラベル・線に重ねない（正常系）
test("test_layout_axis_grid_when_block_labels_overlap", async () => {
  for (const [name, source] of Object.entries(BLOCK_WIRE_LABELS)) {
    // 準備・実行
    const { layout } = await layOut({ kind: "block", source, measureLabel });
    // 検証
    expect(labelOverlaps({ layout, measure: measureLabel }), name).toEqual([]);
    const texts = layout.links.map(({ label }) =>
      label?.text.replaceAll("\n", ""),
    );
    expect(texts, name).toEqual(
      [...source.matchAll(/-- "(.*)" -->/g)].map(([, text]) =>
        (text ?? "").replaceAll("<br>", ""),
      ),
    );
    // 横の線のラベルは線の上、縦の線のラベルは線の右
    for (const { d, label } of layout.links) {
      const [first] = pathBoxes(d);
      const boxes = pathBoxes(d);
      if (label === undefined || first === undefined) continue;
      if (first.h === 0)
        expect(label.y, name).toBeLessThan(
          Math.min(...boxes.map(({ y }) => y)),
        );
      else
        expect(label.x, name).toBeGreaterThan(
          Math.max(...boxes.map(({ x, w }) => x + w)),
        );
    }
  }
});

// 入れ子を閉じた図と、中へ入った図の線のラベル（正常系）
test("test_layout_axis_grid_when_block_labels_nested", async () => {
  // 準備
  const source = BLOCK_WIRE_LABELS.nested;
  const trail = { right: 260, bottom: 22 };
  const base = { kind: "block", source, measureLabel } as const;
  // 実行
  const open = await layOut(base);
  const closed = await layOut({ ...base, collapsed: [LONG_NEST_ID] });
  const inside = await layOut({ ...base, entered: LONG_NEST_ID, trail });
  // 検証
  for (const { layout } of [closed, inside])
    expect(labelOverlaps({ layout, measure: measureLabel })).toEqual([]);
  expect(
    labelOverlaps({ layout: inside.layout, measure: measureLabel, trail }),
  ).toEqual([]);
  // 閉じても、ほかのブロックの列の位置は変わらない
  for (const key of ["a", "d", "e"])
    expect(closed.placed(key)?.x).toBe(open.placed(key)?.x);
  expect(closed.placed(LONG_NEST_ID)?.width).toBe(
    open.layout.frames.find(({ key }) => key === LONG_NEST_ID)?.width,
  );
});

// 描く書体で測った幅で広げる（正常系）
test("test_layout_axis_grid_when_block_label_measured", async () => {
  // 準備
  const source = 'block-beta\n  columns 2\n  a b\n  a -- "申込書類" --> b\n';
  const gapOf = async (measure: (text: string) => number) => {
    const { placed } = await layOut({
      kind: "block",
      source,
      measureLabel: measure,
    });
    const [a, b] = [present(placed("a")), present(placed("b"))];
    return b.x - (a.x + a.width);
  };
  // 実行・検証: 文字の幅に、余白 12px と、矢じりを隠さない左右 16px を加える
  expect(await gapOf(measureLabel)).toBe(48 + 12 + 32);
  expect(await gapOf((text) => measureLabel(text) * 2)).toBe(96 + 12 + 32);
});

// 入れ子とその中のブロックをつなぐ線のラベル（正常系）
test("test_layout_axis_grid_when_block_label_joins_own_nest", async () => {
  // 準備・実行
  const { layout } = await layOut({
    kind: "block",
    source: [
      "block-beta",
      "  columns 2",
      "  block:g1:2",
      "    columns 2",
      '    a["甲"] b["乙"]',
      "  end",
      '  c["丙"]',
      '  g1 -- "本人の確認" --> a',
      '  g1 -- "控え" --> c',
    ].join("\n"),
    measureLabel,
  });
  // 検証: 重なる相手は線のみ
  const others = labelOverlaps({ layout, measure: measureLabel }).filter(
    (entry) => !entry.includes(": 線 "),
  );
  expect(others).toEqual([]);
  expect(layout.links[0]?.label?.text).toBe("本人の確認");
});
