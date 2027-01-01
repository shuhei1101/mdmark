import { afterEach, expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { runSteps } from "../../helpers/layout-steps.ts";
import { CLASS, CLASS_DATA, mapRange } from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";
import {
  expectLinesPlaced,
  expectTextInside,
  rectsOverlap,
  textRectOf,
} from "../../helpers/wrapped-text.ts";

/** クラス図を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadClassView = () => import("../../../../src/map/class-view.ts");
const loadSpec = () => import("../../../../src/map/spec.ts");
const loadConfig = () => import("../../../../src/config.ts");

const handles: Array<{ destroy: () => void }> = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  removeRoots();
  sessionStorage.clear();
  history.replaceState(null, "", location.pathname);
});

/** クラス図を描いて付ける */
const setUp = async ({
  mermaid = CLASS,
  data = CLASS_DATA,
  resolveIdLink,
}: {
  mermaid?: string;
  data?: string;
  resolveIdLink?: (href: string) => string | undefined;
} = {}) => {
  const { attachMapClass } = await loadClassView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid, data }) }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapClass({
        range,
        config: resolveConfig({}),
        options: {
          args: parseMapArgs("").args,
          resolveIdLink,
        },
      }),
    ),
  );
  return root;
};

/** クラスのノード */
const nodeOf = ({ root, id }: { root: HTMLElement; id: string }) =>
  root.querySelector<HTMLElement>(`[data-node="${id}"]`) as HTMLElement;

/** 線の点の並び */
const pointsOf = ({ root, wire }: { root: HTMLElement; wire: string }) => {
  const numbers =
    root
      .querySelector(`path.mdmark-diagram-wire[data-wire="${wire}"]`)
      ?.getAttribute("d")
      ?.match(/-?\d+(\.\d+)?/g)
      ?.map(Number) ?? [];
  const points: Array<[number, number]> = [];
  for (let index = 0; index + 1 < numbers.length; index += 2) {
    points.push([
      defined(numbers[index]) satisfies number,
      defined(numbers[index + 1]) satisfies number,
    ]);
  }
  return points;
};

/** 要素を押して選ぶ（4px 未満の動きで離す） */
const press = (target: HTMLElement | null) => {
  if (!target) return;
  const box = target.getBoundingClientRect();
  const point = {
    bubbles: true,
    pointerId: 1,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  target.dispatchEvent(new PointerEvent("pointerdown", point));
  window.dispatchEvent(new PointerEvent("pointerup", point));
};

// メンバーと関係の端（正常系）
test("test_attach_map_class", async () => {
  // 準備・実行
  const root = await setUp();
  // 検証
  const base = nodeOf({ root, id: "基本図形" });
  const lists = base.querySelectorAll('.map-class-members[role="list"]');
  expect(lists).toHaveLength(2);
  expect(lists[0]?.querySelectorAll('[role="listitem"]')).toHaveLength(2);
  expect(lists[1]?.querySelectorAll('[role="listitem"]')).toHaveLength(1);
  const draw = [
    ...base.querySelectorAll<HTMLElement>(".map-class-member"),
  ].find((row) => row.textContent.includes("描く"));
  expect(draw?.classList.contains("is-abstract")).toBe(true);
  expect(draw?.querySelector("button.map-class-note")).not.toBeNull();
  const triangle = root.querySelector(
    'svg.map-class-ends [data-wire-mark="r1"][data-end-shape="triangle"]',
  );
  expect(triangle).not.toBeNull();
  const cards = [
    ...root.querySelectorAll('svg.map-class-ends text[data-wire-mark="r7"]'),
  ].map((text) => text.textContent);
  expect(cards).toEqual(expect.arrayContaining(["1", "*"]));
});

// メンバーを閉じる（正常系）
test("test_attach_map_class_when_members_collapsed", async () => {
  // 準備
  const root = await setUp();
  // 実行
  nodeOf({ root, id: "基本図形" })
    .querySelector<HTMLButtonElement>("button.map-class-toggle")
    ?.click();
  // 検証
  const base = nodeOf({ root, id: "基本図形" });
  expect(base.querySelectorAll(".map-class-member")).toHaveLength(0);
  const toggle = base.querySelector<HTMLButtonElement>(
    "button.map-class-toggle",
  );
  expect(toggle?.textContent).toBe("");
  expect(toggle?.getAttribute("aria-expanded")).toBe("false");
});

// 同じ点から出る端（正常系）
test("test_attach_map_class_when_shared_ends", async () => {
  // 準備: 「基本図形」から 3 本の線が同じ下の辺へ入るよう、相手を下に並べる
  const source =
    "classDiagram\n  class 親\n  class 甲\n  class 乙\n  class 丙\n  親 <|-- 甲\n  親 <|-- 乙\n  親 <|-- 丙\n";
  const data = JSON.stringify({
    version: 1,
    layout: {
      r1: { ends: { from: { side: "bottom" } } },
      r2: { ends: { from: { side: "bottom" } } },
      r3: { ends: { from: { side: "bottom" } } },
    },
  });
  // 実行
  const root = await setUp({ mermaid: source, data });
  // 検証
  const starts = ["r1", "r2", "r3"].map((wire) => pointsOf({ root, wire })[0]);
  const xs = starts
    .map((point) => point?.[0] ?? Number.NaN)
    .sort((...[a, b]) => a - b);
  expect(
    Math.round(
      (defined(xs[1]) satisfies number) - (defined(xs[0]) satisfies number),
    ),
  ).toBe(16);
  expect(
    Math.round(
      (defined(xs[2]) satisfies number) - (defined(xs[1]) satisfies number),
    ),
  ).toBe(16);
  for (const wire of ["r1", "r2", "r3"]) {
    const [first, second] = pointsOf({ root, wire });
    expect(first?.[0]).toBeCloseTo(second?.[0] ?? Number.NaN, 0);
  }
});

// ノートは選ばない（正常系）
test("test_attach_map_class_when_note_pressed", async () => {
  // 準備
  const root = await setUp();
  // 実行
  press(nodeOf({ root, id: "note_1" }));
  // 検証
  expect(root.querySelectorAll("[data-node][data-selected]")).toHaveLength(0);
  expect(root.querySelectorAll("[data-node].map-dim")).toHaveLength(0);
});

// click・link の行のクラスをリンクにする（正常系）
test("test_attach_map_class_when_linked", async () => {
  // 準備
  const source = [
    "classDiagram",
    "  class 受付",
    "  class 台帳 {",
    "    +番号 int",
    "  }",
    "  class 危険",
    "  class 予約",
    '  click 受付 href "./doc-2"',
    '  link 台帳 "./doc-3"',
    '  click 危険 href "javascript:alert(1)"',
    "",
  ].join("\n");
  // 実行
  const root = await setUp({
    mermaid: source,
    data: JSON.stringify({ version: 1 }),
  });
  // 検証
  const linkOf = (id: string) =>
    nodeOf({ root, id }).querySelector("a.mdmark-diagram-node-link");
  expect(nodeOf({ root, id: "受付" }).classList.contains("has-link")).toBe(
    true,
  );
  expect(linkOf("受付")?.getAttribute("href")).toBe("./doc-2");
  expect(nodeOf({ root, id: "台帳" }).classList.contains("has-link")).toBe(
    true,
  );
  expect(linkOf("台帳")?.getAttribute("href")).toBe("./doc-3");
  for (const id of ["危険", "予約"]) {
    expect(nodeOf({ root, id }).classList.contains("has-link")).toBe(false);
    expect(nodeOf({ root, id }).querySelector("a")).toBeNull();
  }
});

// resolveIdLink が URL を返却する id: のリンクのみ、クラスのノードをリンクにする（正常系）
test("test_attach_map_class_when_id_link", async () => {
  // 準備
  const source = [
    "classDiagram",
    "  class 受付",
    "  class 台帳",
    '  click 受付 href "id:SC-1"',
    '  link 台帳 "id:unknown"',
    "",
  ].join("\n");
  const resolveIdLink = (href: string) =>
    href.startsWith("id:SC-")
      ? `https://docs.example.com/${href.slice("id:".length)}`
      : undefined;
  // 実行
  const root = await setUp({
    mermaid: source,
    data: JSON.stringify({ version: 1 }),
    resolveIdLink,
  });
  // 検証
  expect(nodeOf({ root, id: "受付" }).classList.contains("has-link")).toBe(
    true,
  );
  expect(
    nodeOf({ root, id: "受付" })
      .querySelector("a.mdmark-diagram-node-link")
      ?.getAttribute("href"),
  ).toBe("https://docs.example.com/SC-1");
  expect(nodeOf({ root, id: "台帳" }).classList.contains("has-link")).toBe(
    false,
  );
  expect(nodeOf({ root, id: "台帳" }).querySelector("a")).toBeNull();
});

/** 矩形どうしが重なるか */
const overlaps = ({ a, b }: { a: DOMRect; b: DOMRect }): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** クラスのメンバーの文字が、メンバーの行とクラスのノードの中に収まる */
const expectTextsInside = ({ root, id }: { root: HTMLElement; id: string }) => {
  const node = nodeOf({ root, id }).getBoundingClientRect();
  const texts = [
    ...nodeOf({ root, id }).querySelectorAll<HTMLElement>(".map-class-text"),
  ];
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) {
    const box = text.getBoundingClientRect();
    const row = text.closest(".map-class-member")?.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(node.top - 0.5);
    expect(box.bottom).toBeLessThanOrEqual(node.bottom + 0.5);
    expect(box.right).toBeLessThanOrEqual(node.right + 0.5);
    expect(box.bottom).toBeLessThanOrEqual((row?.bottom ?? 0) + 0.5);
  }
};

// 長いメンバー・補足の幅・長いラベル（正常系）
test("test_attach_map_class_when_long_members", async () => {
  // 準備・実行
  addStyles();
  const root = await setUp({
    mermaid: [
      "classDiagram",
      "  class 検索 {",
      "    +検索(絞り込み条件, 期間, 件数, 詳細度, 件数のみ) dict",
      "  }",
      "  class 単語 {",
      "    +aaaa bbbbbbbbbbbbbbbbbbbb cccccccccccccccccccc dd",
      "  }",
      "  class 設定 {",
      "    +名前: str",
      "  }",
      "  検索 ..> 設定 : ASGI アプリの生成",
      "",
    ].join("\n"),
    data: '{"version": 1, "layout": {"設定": {"width": 320}}}',
  });
  // 検証
  for (const id of ["検索", "単語"]) expectTextsInside({ root, id });
  expect(
    nodeOf({ root, id: "設定" }).getBoundingClientRect().width,
  ).toBeCloseTo(320, 0);
  const label = [
    ...root.querySelectorAll<SVGTextElement>("text.map-class-label"),
  ].find((item) => item.textContent === "ASGI アプリの生成");
  expect(label).toBeDefined();
  const box = defined(label?.getBoundingClientRect());
  for (const node of root.querySelectorAll<HTMLElement>("[data-node]")) {
    expect(overlaps({ a: box, b: node.getBoundingClientRect() })).toBe(false);
  }
});

// 長いラベルでも段の間を変えない（正常系）
test("test_attach_map_class_when_label_gap", async () => {
  // 準備・実行
  const gapWith = async (label: string) => {
    const root = await setUp({
      mermaid: `classDiagram\n  direction LR\n  A --> B : ${label}\n`,
      data: '{"version": 1}',
    });
    const leftOf = (id: string) =>
      Number.parseFloat(nodeOf({ root, id }).style.left);
    const width = Number.parseFloat(nodeOf({ root, id: "A" }).style.width);
    return leftOf("B") - leftOf("A") - width;
  };
  const { classPartInputs, parseClassDiagram } = await import(
    "../../../../src/map/class-diagram.ts"
  );
  const { estimateTextWidth } = await import("../../../../src/map/layout.ts");
  const label = "線".repeat(20);
  const { overrides } = classPartInputs({
    diagram: parseClassDiagram(`classDiagram\n  A --> B : ${label}\n`),
    view: {
      collapsed: new Set(),
      widths: {},
      maxWidth: 220,
      measureText: estimateTextWidth,
      measureLabel: estimateTextWidth,
    },
  });
  const aside = (overrides["A"]?.aside ?? 0) + (overrides["B"]?.aside ?? 0);
  // 検証
  expect(await gapWith(label)).toBeCloseTo(64 + aside, 0);
});

/** 長い名前と長い種類のクラスと、短い名前のクラス */
const LONG_NAMES = [
  "classDiagram",
  `  class Long["${"集約の根と領域の処理をまとめて受け持つクラス".repeat(2)}"] {`,
  "    <<AggregateRootAndDomainService>>",
  "    +save() void",
  "  }",
  "  class Short {",
  "    <<interface>>",
  "    +load() void",
  "  }",
  '  click Long href "#long"',
  "",
].join("\n");

/** クラスの種類のラベル */
const labelOf = ({ root, id }: { root: HTMLElement; id: string }) =>
  nodeOf({ root, id }).querySelector<HTMLElement>(
    ".map-class-annotation",
  ) as HTMLElement;

// 改行を持たない長い名前と種類のラベル（正常系）
test("test_attach_map_class_when_long_name", async () => {
  // 準備・実行
  addStyles();
  const root = await setUp({ mermaid: LONG_NAMES, data: '{"version": 1}' });
  // 検証
  const node = nodeOf({ root, id: "Long" });
  const name = node.querySelector(".mdmark-diagram-node-name") as HTMLElement;
  expectTextInside({ text: name, box: name });
  expectLinesPlaced(root);
  for (const other of node.querySelectorAll(
    ".map-class-annotation, .map-class-toggle, .map-class-member",
  ))
    expect(
      rectsOverlap({ a: textRectOf(name), b: other.getBoundingClientRect() }),
    ).toBe(false);
  const label = labelOf({ root, id: "Long" });
  expect(label.classList.contains("is-truncated")).toBe(true);
  expect(label.offsetWidth).toBeLessThanOrEqual(88);
  expect(
    labelOf({ root, id: "Short" }).classList.contains("is-truncated"),
  ).toBe(false);
});

// 省略した種類のラベルの押下（正常系）
test("test_attach_map_class_when_truncated_label_pressed", async () => {
  // 準備
  addStyles();
  const root = await setUp({ mermaid: LONG_NAMES, data: '{"version": 1}' });
  const label = labelOf({ root, id: "Long" });
  const box = label.getBoundingClientRect();
  const point = {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  // 実行
  expect(document.elementFromPoint(point.clientX, point.clientY)).toBe(label);
  label.dispatchEvent(new PointerEvent("pointerdown", point));
  label.focus();
  label.dispatchEvent(new PointerEvent("pointerup", point));
  const click = new MouseEvent("click", point);
  label.dispatchEvent(click);
  // 検証
  const tip = document.getElementById(
    label.getAttribute("aria-describedby") ?? "",
  );
  expect(tip?.textContent).toContain("«AggregateRootAndDomainService»");
  expect(tip?.hidden).toBe(false);
  expect(root.querySelector("[data-selected]")).toBeNull();
  expect(click.defaultPrevented).toBe(true);
});
