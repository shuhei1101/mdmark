import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { LONG_NAME } from "../../unit/helpers/map.ts";
import { LONG_ID } from "../../unit/helpers/map-long-labels.ts";
import {
  boxesIn,
  expectTextsClear,
  expectWrappedTexts,
} from "../long-labels.ts";
import {
  expectFlowApart,
  expectLineTexts,
  expectNoBreakTags,
  figureReaderOf,
} from "../map-lines.ts";
import {
  type Box,
  createBrowserHolder,
  expectCountBelowTitle,
  expectLabelInTooltip,
  overlaps,
  pageOverflows,
  targetSizeViolations,
  textContrastsOf,
  wireLabelOverlaps,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// ER 図を開く画面の大きさ（図の全体を表示する）
const WIDE = { width: 1920, height: 1100 };

/** map の ER 図のストーリーを開く */
const openEr = ({
  id,
  viewport = WIDE,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-maper--${id}`, viewport });
};

/** 矩形の並びのどの 2 つも重ならないことを確かめる（失敗のメッセージは `nameOf` の名前の対） */
const expectApart = <T extends Box>({
  boxes,
  nameOf,
}: {
  boxes: T[];
  nameOf: (box: T) => string;
}) => {
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlaps({ a, b }), `${nameOf(a)} と ${nameOf(b)}`).toBe(false);
};

/** 内側の矩形が外側の矩形の中に収まるか（外側が無ければ収まらない） */
const isInside = ({ inner, outer }: { inner: Box; outer: Box | undefined }) =>
  outer !== undefined &&
  inner.left >= outer.left &&
  inner.right <= outer.right &&
  inner.top >= outer.top &&
  inner.bottom <= outer.bottom;

/** セレクターの要素ごとの ID と矩形（ページの座標） */
const boxesOf = ({
  page,
  selector,
  attribute,
}: {
  page: Page;
  selector: string;
  attribute: string;
}) => {
  return page.locator(selector).evaluateAll(
    (...[elements, name]) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect();
        return {
          id: element.getAttribute(name satisfies string) ?? "",
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
        };
      }),
    attribute,
  );
};

/** テーブル・関連の線・多重度とラベルの文字の、薄くしたか */
const dimsOf = (page: Page) => {
  return page
    .locator(
      ".mdmark-diagram-stage :is(.mdmark-diagram-node[data-node], path.mdmark-diagram-wire[data-wire], [data-wire-mark])",
    )
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id:
          element.getAttribute("data-node") ??
          element.getAttribute("data-wire") ??
          element.getAttribute("data-wire-mark") ??
          "",
        mark: element.hasAttribute("data-wire-mark"),
        node: element.hasAttribute("data-node"),
        dim: element.classList.contains("map-dim"),
        opacity: Number(getComputedStyle(element).opacity),
      })),
    );
};

/** 関連の線の端の点（ページの座標） */
const wireEnds = ({ page, wire }: { page: Page; wire: string }) => {
  return page
    .locator(`path.mdmark-diagram-wire[data-wire="${wire}"]`)
    .evaluate((element) => {
      const path = element as SVGPathElement;
      const svg = path.ownerSVGElement;
      const box = svg?.getBoundingClientRect();
      const scale = box && svg ? box.width / svg.width.baseVal.value : 1;
      const at = (length: number) => {
        const point = path.getPointAtLength(length);
        return {
          x: (box?.left ?? 0) + point.x * scale,
          y: (box?.top ?? 0) + point.y * scale,
        };
      };
      return { start: at(0), end: at(path.getTotalLength()) };
    });
};

/** テーブルのノードの中の列の行の矩形 */
const rowBox = async ({
  page,
  table,
  column,
}: {
  page: Page;
  table: string;
  column: string;
}) => {
  const [box] = await boxesOf({
    page,
    selector: `.mdmark-diagram-node[data-node="${table}"] .map-er-column[data-column="${column}"]`,
    attribute: "data-column",
  });
  if (!box) throw new Error(`${table}.${column} の行が無い`);
  return box;
};

// テーブル 5 つ・分類「記録」・関連 5 本。列の行・関連の端・両端の多重度・ラベルを描き、ノード・ラベル・多重度が重ならない（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openEr({ id: "default" });
  // 検証: テーブルと分類
  const tables = await boxesOf({
    page,
    selector: ".mdmark-diagram-stage > .mdmark-diagram-node[data-node]",
    attribute: "data-node",
  });
  expect(tables.map((table) => table.id).sort()).toEqual(
    ["支払い", "明細", "注文", "商品", "顧客"].sort(),
  );
  expectApart({ boxes: tables, nameOf: (table) => table.id });
  const [group] = await boxesOf({
    page,
    selector: ".map-group[data-group]",
    attribute: "data-group",
  });
  expect(group).toMatchObject({ id: "記録" });
  for (const table of tables) {
    expect(isInside({ inner: table, outer: group }), table.id).toBe(
      ["注文", "明細", "支払い"].includes(table.id),
    );
  }
  // 検証: 列の行（キー・名前・型・説明のボタン）。行はノードの中に収まる
  const order = page.locator('.mdmark-diagram-node[data-node="注文"]');
  await expect(order.locator(".map-er-column").count()).resolves.toBe(8);
  await expect(
    order.locator('[data-column="顧客ID"] .map-er-key').innerText(),
  ).resolves.toBe("FK");
  await expect(
    order.locator('[data-column="注文日"] .map-er-type').innerText(),
  ).resolves.toBe("date");
  await expect(
    order.locator('[data-column="状態"] button.map-er-note').count(),
  ).resolves.toBe(1);
  const [orderBox] = await boxesOf({
    page,
    selector: '.mdmark-diagram-node[data-node="注文"]',
    attribute: "data-node",
  });
  if (!orderBox) throw new Error("注文のノードが無い");
  const last = await rowBox({ page, table: "注文", column: "更新日時" });
  expect(last.bottom).toBeLessThanOrEqual(orderBox.bottom + 1);
  // 検証: 「顧客」→「注文」の線の「注文」の側の端が、列 顧客ID の行の高さの左右の辺にある
  const row = await rowBox({ page, table: "注文", column: "顧客ID" });
  const { end } = await wireEnds({ page, wire: "r1" });
  expect(end.y).toBeGreaterThanOrEqual(row.top);
  expect(end.y).toBeLessThanOrEqual(row.bottom);
  expect(
    Math.min(Math.abs(end.x - orderBox.left), Math.abs(end.x - orderBox.right)),
  ).toBeLessThanOrEqual(1);
  // 検証: 矢じりを持たず、.. の関連は破線
  const heads = await page
    .locator("path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) =>
      paths.map((path) => ({
        id: path.getAttribute("data-wire"),
        head: path.getAttribute("marker-end"),
        dash: path.getAttribute("stroke-dasharray"),
      })),
    );
  for (const head of heads) expect(head.head, head.id ?? "").toBeFalsy();
  expect(heads.find((head) => head.id === "r4")?.dash).toBeTruthy();
  expect(heads.find((head) => head.id === "r1")?.dash).toBeFalsy();
  // 検証: 両端の多重度とラベル
  const texts = await page.locator("[data-wire-mark]").evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return {
        wire: element.getAttribute("data-wire-mark"),
        kind: element.classList.contains("map-er-label")
          ? "label"
          : "cardinality",
        text: element.textContent,
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
      };
    }),
  );
  const cardinalities = (wire: string) =>
    texts
      .filter((text) => text.wire === wire && text.kind === "cardinality")
      .map((text) => text.text)
      .sort();
  expect(cardinalities("r1")).toEqual(["0..n", "1"]);
  expect(cardinalities("r2")).toEqual(["1", "1..n"]);
  expect(cardinalities("r5")).toEqual(["0..1", "1"]);
  expect(
    texts
      .filter((text) => text.kind === "label")
      .map((text) => text.text)
      .sort(),
  ).toEqual(["含む", "指す", "支払う", "最後に見た", "注文する"].sort());
  expectApart({
    boxes: texts,
    nameOf: (text) => `${text.text}(${String(text.wire)})`,
  });
  // 検証: 同じ辺につながる線どうしの間隔（「注文」の左の辺の 注文する（先の端）と 含む（元の端）。見える線の、辺の隣の点の x が辺から出た縦の区間の x）
  const r1 = await wireEnds({ page, wire: "r1" });
  const r2 = await wireEnds({ page, wire: "r2" });
  expect(Math.abs(r1.end.x - r2.start.x)).toBeLessThan(1);
  const stubs = await page
    .locator('path.mdmark-diagram-wire:is([data-wire="r1"], [data-wire="r2"])')
    .evaluateAll((paths) =>
      paths.map((path) => {
        const numbers =
          (path.getAttribute("d") ?? "").match(/-?\d+(\.\d+)?/g)?.map(Number) ??
          [];
        // 含む は元の端の隣（2 つ目の点）、注文する は先の端の隣（最後から 2 つ目の点）
        return path.getAttribute("data-wire") === "r2"
          ? (numbers[2] ?? 0)
          : (numbers.at(-4) ?? 0);
      }),
    );
  expect(Math.abs((stubs[0] ?? 0) - (stubs[1] ?? 0))).toBeGreaterThanOrEqual(
    12,
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 「注文」の列を閉じると、テーブル名と山形だけの開閉のボタンの 1 行になり、関連はノードの辺の中ほどにつながる（正常系（ColumnsCollapsed））
test("test_columns_collapsed", async () => {
  // 準備・実行
  const page = await openEr({ id: "columns-collapsed" });
  // 検証
  const order = page.locator('.mdmark-diagram-node[data-node="注文"]');
  await expect(order.locator(".map-er-column").count()).resolves.toBe(0);
  const toggle = order.locator("button.map-er-toggle");
  await expect(toggle.innerText()).resolves.toBe("");
  await expect(toggle.locator("svg").count()).resolves.toBe(1);
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe(
    "注文の列を開く",
  );
  const [box] = await boxesOf({
    page,
    selector: '.mdmark-diagram-node[data-node="注文"]',
    attribute: "data-node",
  });
  const { end } = await wireEnds({ page, wire: "r1" });
  expect(
    Math.abs(end.y - ((box?.top ?? 0) + (box?.bottom ?? 0)) / 2),
  ).toBeLessThanOrEqual(1);
  await expect(
    page
      .locator('.mdmark-diagram-node[data-node="明細"] button.map-er-toggle')
      .getAttribute("aria-label"),
  ).resolves.toBe("明細の列を閉じる");
});

// 分類「記録」を閉じると、名前の行の下に「テーブル 3 件」の行を持つ 1 つのノードになり、中への関連が相手ごとに 1 本にまとまる（正常系（GroupCollapsed））
test("test_group_collapsed", async () => {
  // 準備・実行
  const page = await openEr({ id: "group-collapsed" });
  // 検証
  await expectCountBelowTitle({
    page,
    selector: '.map-closed-group[data-group="記録"]',
    text: "テーブル 3 件",
  });
  const wires = await page
    .locator("path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) =>
      paths.map((path) => path.getAttribute("data-wire") ?? ""),
    );
  const into = wires.filter((id) => id.includes("記録"));
  expect(into.sort()).toEqual(["記録->商品", "顧客->記録"].sort());
});

// subgraph「外の枠」を閉じると、入れ子の「中の枠」の中を含む「テーブル 3 件」の行を出し、開いた分類「記録」は変わらない（正常系（SubgraphCollapsed））
test("test_subgraph_collapsed", async () => {
  // 準備・実行
  const page = await openEr({ id: "subgraph-collapsed" });
  // 検証
  await expectCountBelowTitle({
    page,
    selector: '.map-closed-group[data-group="外の枠"]',
    text: "テーブル 3 件",
  });
  const nodes = await page
    .locator(".mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-node")),
    );
  expect(nodes.sort()).toEqual(["入金", "支払い", "設定"].sort());
  await expect(
    page.locator('[data-group-toggle="記録"]').getAttribute("aria-expanded"),
  ).resolves.toBe("true");
});

// 分類「記録」の中へ入ると、外のテーブルが薄い（正常系（Entered））
test("test_entered", async () => {
  // 準備・実行
  const page = await openEr({ id: "entered" });
  // 検証
  const faded = await page
    .locator(".mdmark-diagram-stage > .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id: element.getAttribute("data-node"),
        faded: element.classList.contains("map-faded"),
      })),
    );
  for (const node of faded)
    expect(node.faded, node.id ?? "").toBe(
      !["注文", "明細", "支払い"].includes(node.id ?? ""),
    );
  await expect(
    page.locator(".map-group-title.is-current").innerText(),
  ).resolves.toBe("記録");
});

// 「明細」を選ぶと、その関連と相手のテーブルのほかが薄い（正常系（TableSelected））
test("test_table_selected", async () => {
  // 準備・実行
  const page = await openEr({ id: "table-selected" });
  // 検証
  const marks = await dimsOf(page);
  const kept = new Set(["明細", "注文", "商品", "r2", "r3"]);
  for (const mark of marks) {
    expect(mark.dim, mark.id).toBe(!kept.has(mark.id));
    if (mark.dim)
      expect(mark.opacity, mark.id).toBeCloseTo(
        mark.node || mark.mark ? 1 : 0.25,
        2,
      );
  }
  const texts = await textContrastsOf({
    page,
    selector:
      ".mdmark-diagram-stage :is(.mdmark-diagram-node[data-node], .mdmark-diagram-label, text[data-wire-mark]).map-dim",
  });
  expect(texts.some(({ id }) => id.startsWith("r"))).toBe(true);
  for (const { id, ratio } of texts) {
    expect(ratio, id).toBeGreaterThanOrEqual(4.5);
  }
});

// 「顧客」と「明細」を選ぶと、最短の経路 2 本のテーブルと関連が残り、行が増える関連 3 本にマーカーがある。マーカーはノード・ラベル・多重度と重ならない（正常系（PathSelected））
test("test_path_selected", async () => {
  // 準備・実行
  const page = await openEr({ id: "path-selected" });
  // 検証
  const marks = await dimsOf(page);
  const kept = new Set([
    "顧客",
    "注文",
    "明細",
    "商品",
    "r1",
    "r2",
    "r3",
    "r5",
  ]);
  for (const mark of marks) expect(mark.dim, mark.id).toBe(!kept.has(mark.id));
  const fanouts = await boxesOf({
    page,
    selector: "button.map-er-fanout",
    attribute: "aria-label",
  });
  expect(fanouts.map((fanout) => fanout.id).sort()).toEqual(
    [
      "顧客 から 注文 で行が増える",
      "注文 から 明細 で行が増える",
      "商品 から 明細 で行が増える",
    ].sort(),
  );
  const nodes = await boxesOf({
    page,
    selector: ".mdmark-diagram-stage > .mdmark-diagram-node[data-node]",
    attribute: "data-node",
  });
  const texts = await boxesOf({
    page,
    selector: "[data-wire-mark]",
    attribute: "data-wire-mark",
  });
  for (const fanout of fanouts) {
    for (const node of nodes)
      expect(
        overlaps({ a: fanout, b: node }),
        `${fanout.id} と ${node.id}`,
      ).toBe(false);
    for (const text of texts)
      expect(
        overlaps({ a: fanout, b: text }),
        `${fanout.id} と ${text.id}`,
      ).toBe(false);
  }
  await expect(
    page.locator("button.map-er-fanout").first().innerText(),
  ).resolves.toBe("×n");
});

// 行が増える関連のマーカーにフォーカスすると、図のツールチップに行が増える旨が出る（正常系（FanoutTip））
test("test_fanout_tip", async () => {
  // 準備（ストーリーが図の操作を付ける）
  const page = await openEr({ id: "fanout-tip" });
  const marker = page.locator(
    'button.map-er-fanout[aria-label="顧客 から 注文 で行が増える"]',
  );
  /** マーカーの aria-describedby が指すツールチップの、開いているかと文字 */
  const tipOf = () =>
    marker.evaluate((element) => {
      const tip = document.getElementById(
        element.getAttribute("aria-describedby") ?? "",
      );
      return {
        role: tip?.getAttribute("role"),
        open: tip !== null && !tip.hidden,
        text: tip?.textContent ?? "",
      };
    });
  // 実行（操作を付け終えるまで、フォーカスを外してからフォーカスし直す。既にフォーカスを持つ要素の focus() は focus を発火しない）
  await expect
    .poll(async () => {
      await marker.evaluate((element) => {
        (element as HTMLElement).blur();
      });
      await marker.focus();
      return (await tipOf()).open;
    })
    .toBe(true);
  // 検証
  const tip = await tipOf();
  expect(tip.role).toBe("tooltip");
  expect(tip.text).toContain(
    "顧客 から 注文 へたどると、顧客 の 1 行に 注文 の行が複数つながり",
  );
});

// 幅 390px の置き場所では、倍率 1 のまま表示する枠の中で横にスクロールし、ページははみ出さない（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openEr({
    id: "narrow",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const viewport = await page
    .locator(".mdmark-diagram-viewport")
    .evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
  expect(viewport.scroll).toBeGreaterThan(viewport.client);
  const transform = await page
    .locator(".mdmark-diagram-stage")
    .evaluate((stage) => getComputedStyle(stage).transform);
  expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(transform);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 列の開閉と説明のボタン、テーブルのノードは、スクリーンリーダー向けの名前を持ち、列の名前の文字を選べる（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openEr({ id: "default" });
  // 検証
  const order = page.locator('.mdmark-diagram-node[data-node="注文"]');
  await expect(order.getAttribute("tabindex")).resolves.toBeNull();
  const orderHit = order.locator(":scope > .mdmark-diagram-node-hit");
  await expect(orderHit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(orderHit.getAttribute("aria-label")).resolves.toBe("注文");
  // 列の開閉・列の行・列の説明のボタンは押せる要素の中に無い
  await expect(
    orderHit.locator("button, .map-er-columns").count(),
  ).resolves.toBe(0);
  const toggle = order.locator("button.map-er-toggle");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("true");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe(
    "注文の列を閉じる",
  );
  const note = order.locator('[data-column="状態"] button.map-er-note');
  await expect(note.getAttribute("aria-label")).resolves.toBe("状態の説明");
  await expect(note.getAttribute("aria-describedby")).resolves.toBeTruthy();
  const select = await order
    .locator('[data-column="状態"] .map-er-name')
    .evaluate((name) => getComputedStyle(name).userSelect);
  expect(select).toBe("text");
  // 列の説明のボタンの上のポインターは、ほかのボタンと同じ pointer（help にしない）
  await expect(
    note.evaluate((button) => getComputedStyle(button).cursor),
  ).resolves.toBe("pointer");
});

// 関連の線の押せる範囲は区間ごとの帯で、線から離れたテーブル・ボタンを含まず、axe の target-size の違反が無い（正常系（Default））
test("test_wire_hit_target_size", async () => {
  // 準備・実行
  const page = await openEr({ id: "default" });
  // 検証
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
  const bands = await page
    .locator('.map-wire-hit[data-wire="r2"] .map-wire-hit-segment')
    .count();
  expect(bands).toBeGreaterThan(1);
});

// テーブル名の行が 2 行の高さになり、列の行がその下から始まり、関連の線の端が列の行の中ほどにつながる（正常系（LineBreaks））
test("test_line_breaks", async () => {
  // 準備・実行
  const page = await openEr({ id: "line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "er", reader });
  await expectNoBreakTags({ label: "er", reader });
  await expectFlowApart({ kind: "er", reader });
  await expect(
    page.locator(".mdmark-hint-tip .mdmark-term-tip-meaning").allTextContents(),
  ).resolves.toEqual(["説明の一 説明の二"]);
  // 検証: 改行を持つテーブルの端の高さが、列 id の行の縦の中ほど
  const row = defined(
    (
      await reader.texts({
        selector: '[data-node="orders"] .map-er-column .map-er-name',
        holder: { closest: ".map-er-column" },
      })
    )[0],
  ).holder;
  const wire = defined(
    (await reader.points("path.mdmark-diagram-wire[data-wire]"))[0],
  );
  const end = defined(wire.at(-1));
  expect(Math.abs(end.y - (row.top + row.bottom) / 2)).toBeLessThan(2);
});

// 注文を選ぶと、データの印が多重度の多い側から少ない側へ流れる（正常系（PacketDirection））
test("test_packet_direction", async () => {
  // 準備・実行
  const page = await openEr({ id: "packet-direction" });
  // 検証
  const packets = await page.locator(".map-packet").evaluateAll((elements) =>
    elements.map((element) => ({
      wire: element.getAttribute("data-wire"),
      // 線の終点から始点へ動く
      points: element.querySelector("animateMotion")?.getAttribute("keyPoints"),
    })),
  );
  expect(new Set(packets.map(({ wire }) => wire))).toEqual(
    new Set(["r1", "r2"]),
  );
  expect(new Set(packets.map(({ points }) => points))).toEqual(
    new Set(["1;0"]),
  );
  // 検証: 線は、1 の側のテーブルから多の側のテーブルへ引かれている（印はその逆に動く）
  const ends = await page
    .locator('path.mdmark-diagram-wire:is([data-wire="r1"], [data-wire="r2"])')
    .evaluateAll((paths) =>
      paths.map((path) => {
        if (!(path instanceof SVGPathElement)) throw new Error("線でない");
        const nodes = [
          ...document.querySelectorAll(".mdmark-diagram-node[data-node]"),
        ];
        const matrix = path.getScreenCTM();
        /** 線の `at` の長さの位置に最も近いテーブル */
        const nearest = (at: number): string => {
          const point = path
            .getPointAtLength(at)
            .matrixTransform(matrix ?? undefined);
          const distance = (node: Element): number => {
            const rect = node.getBoundingClientRect();
            return Math.hypot(
              Math.max(rect.left - point.x, 0, point.x - rect.right),
              Math.max(rect.top - point.y, 0, point.y - rect.bottom),
            );
          };
          return (
            nodes
              .sort((...[a, b]) => distance(a) - distance(b))[0]
              ?.getAttribute("data-node") ?? ""
          );
        };
        return {
          wire: path.getAttribute("data-wire"),
          from: nearest(0),
          to: nearest(path.getTotalLength()),
        };
      }),
    );
  expect(ends).toEqual([
    { wire: "r1", from: "顧客", to: "注文" },
    { wire: "r2", from: "注文", to: "明細" },
  ]);
});

// 関連の長いラベルを、テーブル・多重度・ほかのラベルに重ねずに描く（正常系（WireLabelsClear））
test("test_wire_labels_clear", async () => {
  // 準備・実行
  const page = await openEr({ id: "wire-labels-clear" });
  // 検証
  await expect(wireLabelOverlaps({ page })).resolves.toEqual({
    count: 4,
    hits: [],
  });
});

// 置き場所が無い関連のラベルを描かず、ツールチップに出す（正常系（WireLabelInTooltip））
test("test_wire_label_in_tooltip", async () => {
  // 準備・実行
  const page = await openEr({ id: "wire-label-in-tooltip" });
  // 検証
  await expectLabelInTooltip({
    page,
    label: "一人の顧客が期間を決めず何度も注文を行う",
  });
});

// 長いテーブル名を開閉のボタンの左の幅で折り返して全文を描き、列の行がその下から始まり、線の端が列の行の中ほどにつながる（正常系（LongNames））
test("test_long_names", async () => {
  // 準備・実行
  const page = await openEr({ id: "long-names" });
  // 検証
  const reader = figureReaderOf(page);
  const names = await expectWrappedTexts({
    label: "テーブル名",
    reader,
    selector: ".mdmark-diagram-node-name",
    holder: ".mdmark-diagram-node-name",
    contents: [LONG_NAME, LONG_ID, "注文"],
  });
  await expectTextsClear({
    label: "テーブル名",
    reader,
    texts: names,
    others: ".map-er-toggle, .map-er-column",
  });
  const short = defined(names.find((name) => name.content === "注文")).holder;
  expect(short.bottom - short.top).toBe(36);
  const [points = []] = await reader.points(
    'path.mdmark-diagram-wire[data-wire="r1"]',
  );
  for (const [table, end] of [
    ["long_ja", points[0]],
    [LONG_ID, points.at(-1)],
  ] as const) {
    // 相手のテーブルを指す FK が無いため、どちらも主キーの列につなぐ
    const [row] = await boxesIn({
      reader,
      selector: `[data-node="${table}"] .map-er-column[data-column="id"]`,
    });
    const { top, bottom } = defined(row);
    expect(
      Math.abs((top + bottom) / 2 - defined(end).y),
      table,
    ).toBeLessThanOrEqual(1);
  }
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 長い名前のテーブルの列を閉じると、名前の全文を描いたまま、テーブル名の行のみの高さになる（正常系（LongNamesCollapsed））
test("test_long_names_collapsed", async () => {
  // 準備・実行
  const page = await openEr({ id: "long-names-collapsed" });
  // 検証
  const reader = figureReaderOf(page);
  const names = await expectWrappedTexts({
    label: "テーブル名",
    reader,
    selector: ".mdmark-diagram-node-name",
    holder: ".mdmark-diagram-node-name",
    contents: [LONG_NAME, LONG_ID, "注文"],
  });
  for (const id of ["long_ja", LONG_ID]) {
    const node = `.mdmark-diagram-node[data-node="${id}"]`;
    await expect(
      page.locator(`${node} .map-er-column`).count(),
      id,
    ).resolves.toBe(0);
    const [box] = await boxesIn({ reader, selector: node });
    const row = defined(
      names.find((name) => name.content === (id === LONG_ID ? id : LONG_NAME)),
    ).holder;
    // ノードの高さは、名前の行と上下の枠線
    expect(Math.abs(defined(box).bottom - row.bottom), id).toBeLessThanOrEqual(
      2,
    );
  }
});
