import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows, resolveColor } from "../story.ts";

const holder = createBrowserHolder();

/** 幅 1280px の状態を開く画面の大きさ */
const WIDE = { width: 1400, height: 900 };

/** 幅 390px の状態（`viewport: mobile`）を開く画面の大きさ */
const MOBILE = { width: 390, height: 844 };

beforeAll(holder.launch);
afterAll(holder.close);

/** 状態の名前（ケバブケース）のストーリーを開く */
const openCompare = ({
  name,
  viewport = WIDE,
}: {
  name: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-compare--${name}`, viewport });
};

/** 表示している見せ方のボタンの文言と `aria-pressed` */
const modeButtons = (page: Page) => {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".mdmark-compare-mode")]
      .filter((button) => getComputedStyle(button).display !== "none")
      .map((button) => [
        button.textContent,
        button.getAttribute("aria-pressed"),
      ]),
  );
};

/** タブ名と `aria-selected`、中身の `hidden` */
const tabState = (page: Page) => {
  return page.evaluate(() => ({
    tabs: [...document.querySelectorAll('[role="tab"]')].map((tab) => [
      tab.textContent,
      tab.getAttribute("aria-selected"),
    ]),
    hidden: [...document.querySelectorAll('[role="tabpanel"]')].map((panel) =>
      panel.hasAttribute("hidden"),
    ),
  }));
};

/** 横並びの列ごとの、見出しの文字とセルの中身の種類（変えていない・削除の色・追加の色・空き）と上端 */
const pairColumns = (page: Page) => {
  return page.evaluate(() =>
    [...document.querySelectorAll(".mdmark-diff-pair-col")].map((column) => ({
      head:
        document.getElementById(column.getAttribute("aria-labelledby") ?? "")
          ?.textContent ?? "",
      cells: [...column.querySelectorAll(".mdmark-diff-pair-cell")].map(
        (cell) => ({
          kind: cell.querySelector(".mdmark-diff-pair-gap")
            ? "gap"
            : (cell
                .querySelector(".mdmark-diff-block")
                ?.getAttribute("data-kind") ?? "same"),
          top: cell.getBoundingClientRect().top,
        }),
      ),
    })),
  );
};

/** 横並びの 2 列が、名前の見出しと SideBySide の組の並びで向かい合い、左右の色の面が離れていることを確認する */
const expectSideBySide = async (page: Page): Promise<void> => {
  const [before, after] = await pairColumns(page);
  if (!before || !after) throw new Error("列が 2 つ無い");
  expect([before.head, after.head]).toEqual(["変更前", "変更後"]);
  expect(before.cells.map((cell) => cell.kind)).toEqual([
    "same",
    "del",
    "del",
    "gap",
  ]);
  expect(after.cells.map((cell) => cell.kind)).toEqual([
    "same",
    "add",
    "gap",
    "add",
  ]);
  expect(
    before.cells.map(
      (...[cell, index]) =>
        Math.abs(cell.top - (after.cells[index]?.top ?? 0)) < 1,
    ),
  ).toEqual([true, true, true, true]);
  const faces = await page.evaluate(() =>
    [...document.querySelectorAll(".mdmark-diff-pair-col")].map((column) =>
      [...column.querySelectorAll(".mdmark-diff-block")].map((block) => {
        const rect = block.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }),
    ),
  );
  const leftRight = Math.max(...(faces[0] ?? []).map((face) => face.right));
  const rightLeft = Math.min(...(faces[1] ?? []).map((face) => face.left));
  expect(rightLeft - leftRight).toBeGreaterThan(0);
};

/** 本体の差分のブロックの `data-kind` を文書の順に返却する */
const blockKinds = (page: Page) => {
  return page
    .locator(".mdmark-compare-body .mdmark-diff-block")
    .evaluateAll((blocks) =>
      blocks.map((block) => block.getAttribute("data-kind")),
    );
};

/** 行（コードブロックの行・表の行）の要素の、色の種類か空き（`blank`）と上端 */
type LineState = { kind: string | null; top: number };

/** 横並びの列ごとの、コードブロックの行と表の行の状態 */
const pairLines = (page: Page) => {
  return page.evaluate(() => {
    const state = (line: Element) => ({
      kind:
        line.getAttribute("aria-hidden") === "true"
          ? "blank"
          : line.getAttribute("data-kind"),
      top: line.getBoundingClientRect().top,
    });
    return [...document.querySelectorAll(".mdmark-diff-pair-col")].map(
      (column) => ({
        lines: [...column.querySelectorAll(".mdmark-code-line")].map(state),
        rows: [...column.querySelectorAll("tbody tr")].map(state),
      }),
    );
  });
};

/** 2 つの列の同じ位置の行の上端の差が 1px 未満か */
const aligned = ({
  before,
  after,
}: {
  before: LineState[];
  after: LineState[];
}): boolean[] => {
  return before.map(
    (...[line, index]) => Math.abs(line.top - (after[index]?.top ?? 0)) < 1,
  );
};

// render が出した状態: 2 つの文が名前をタイトルにして縦に並び、見せ方のボタンと差分の色が無い（正常系（Unmounted））
test("test_unmounted", async () => {
  // 準備・実行
  const page = await openCompare({ name: "unmounted" });
  // 検証
  const texts = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".mdmark-compare-text")].map(
      (text) => ({
        name: text.querySelector(".mdmark-compare-name")?.textContent,
        top: text.getBoundingClientRect().top,
        visible: text.checkVisibility(),
      }),
    ),
  );
  expect(texts.map((text) => [text.name, text.visible])).toEqual([
    ["変更前", true],
    ["変更後", true],
  ]);
  expect((texts[0]?.top ?? 0) < (texts[1]?.top ?? 0)).toBe(true);
  await expect(page.locator(".mdmark-compare-bar").count()).resolves.toBe(0);
  await expect(page.locator("[data-kind]").count()).resolves.toBe(0);
});

// タブの見せ方で 1 つ目の文を選んだ: バーの左にタブの並び、右に見せ方のボタンがあり、タブが押した状態（正常系（Tabs））
test("test_tabs", async () => {
  // 準備・実行
  const page = await openCompare({ name: "tabs" });
  // 検証
  await expect(tabState(page)).resolves.toEqual({
    tabs: [
      ["変更前", "true"],
      ["変更後", "false"],
    ],
    hidden: [false, true],
  });
  await expect(modeButtons(page)).resolves.toEqual([
    ["タブ", "true"],
    ["横並び", "false"],
    ["インライン", "false"],
  ]);
  const boxes = await page.evaluate(() => ({
    inLead:
      document.querySelector(".mdmark-compare-lead [role=tablist]") !== null,
    tablistRight:
      document.querySelector("[role=tablist]")?.getBoundingClientRect().right ??
      0,
    modesLeft:
      document.querySelector(".mdmark-compare-modes")?.getBoundingClientRect()
        .left ?? 0,
  }));
  expect(boxes.inLead).toBe(true);
  expect(boxes.tablistRight).toBeLessThanOrEqual(boxes.modesLeft);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// タブの見せ方で 2 つ目の文を選んだ（正常系（TabsSecond））
test("test_tabs_second", async () => {
  // 準備・実行
  const page = await openCompare({ name: "tabs-second" });
  // 検証
  await expect(tabState(page)).resolves.toEqual({
    tabs: [
      ["変更前", "false"],
      ["変更後", "true"],
    ],
    hidden: [true, false],
  });
});

// 横並び: 左の列の見出しが変更前、右が変更後で、書き換えた項目は向かい合い、削除・追加した項目の反対の列は斜線の空き。左右の色の面の間が空いている（正常系（SideBySide））
test("test_side_by_side", async () => {
  // 準備・実行
  const page = await openCompare({ name: "side-by-side" });
  // 検証
  await expect(modeButtons(page)).resolves.toEqual([
    ["タブ", "false"],
    ["横並び", "true"],
    ["インライン", "false"],
  ]);
  await expectSideBySide(page);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// インライン: バーの左に凡例、1 つの並びの中で削除したブロックが削除の色、追加したブロックが追加の色（正常系（Inline））
test("test_inline", async () => {
  // 準備・実行
  const page = await openCompare({ name: "inline" });
  // 検証
  const legend = await page
    .locator(".mdmark-compare-lead .mdmark-compare-legend")
    .evaluateAll((items) =>
      items.map((item) => ({
        kind: item.getAttribute("data-kind"),
        text: item.textContent,
        signHidden: item
          .querySelector(".mdmark-compare-legend-sign")
          ?.getAttribute("aria-hidden"),
      })),
    );
  expect(legend).toEqual([
    { kind: "del", text: "−変更前", signHidden: "true" },
    { kind: "add", text: "+変更後", signHidden: "true" },
  ]);
  await expect(modeButtons(page)).resolves.toEqual([
    ["タブ", "false"],
    ["横並び", "false"],
    ["インライン", "true"],
  ]);
  await expect(blockKinds(page)).resolves.toEqual(["del", "add", "del", "add"]);
  await expect(
    page
      .locator(
        ".mdmark-compare-body .mdmark-diff-block > .mdmark-visually-hidden",
      )
      .allTextContents(),
  ).resolves.toEqual(["削除:", "追加:", "削除:", "追加:"]);
});

// インラインでコードブロックと表を行の単位で比べた: 1 つにまとまり、変えた行だけが追加・削除の色を持つ（正常系（CodeAndTable））
test("test_code_and_table", async () => {
  // 準備・実行
  const page = await openCompare({ name: "code-and-table" });
  // 検証
  await expect(page.locator(".mdmark-compare-body pre").count()).resolves.toBe(
    1,
  );
  await expect(
    page.locator(".mdmark-compare-body table").count(),
  ).resolves.toBe(1);
  await expect(
    page
      .locator(".mdmark-compare-body .mdmark-code-line")
      .evaluateAll((lines) =>
        lines.map((line) => line.getAttribute("data-kind")),
      ),
  ).resolves.toEqual([null, null, "del", "add", null, null]);
  await expect(
    page
      .locator(".mdmark-compare-body tbody tr")
      .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-kind"))),
  ).resolves.toEqual([null, "del", "add", null]);
  const backgrounds = await page
    .locator(".mdmark-compare-body tbody tr > td:first-child")
    .evaluateAll((cells) =>
      cells.map((cell) => getComputedStyle(cell).backgroundColor),
    );
  expect(backgrounds[1]).toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-diff-del-bg)" }),
  );
  expect(backgrounds[2]).toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-diff-add-bg)" }),
  );
  expect(backgrounds[0]).not.toBe(backgrounds[1]);
});

// 横並びでコードブロックと表を比べた: 変えた行だけに色を持ち、反対の列の同じ高さに行の空きを持つ（正常系（CodeAndTableSideBySide））
test("test_code_and_table_side_by_side", async () => {
  // 準備・実行
  const page = await openCompare({ name: "code-and-table-side-by-side" });
  // 検証
  const [before, after] = await pairLines(page);
  if (!before || !after) throw new Error("列が 2 つ無い");
  const kinds = (lines: LineState[]) => lines.map((line) => line.kind);
  expect(kinds(before.lines)).toEqual([null, null, "del", "blank", null, null]);
  expect(kinds(after.lines)).toEqual([null, null, "blank", "add", null, null]);
  expect(kinds(before.rows)).toEqual([null, "del", "blank", null]);
  expect(kinds(after.rows)).toEqual([null, "blank", "add", null]);
  expect(aligned({ before: before.lines, after: after.lines })).toEqual(
    before.lines.map(() => true),
  );
  expect(aligned({ before: before.rows, after: after.rows })).toEqual(
    before.rows.map(() => true),
  );
});

// 2 つの文が同じ: インラインで差分なしの文と色を持たない段落を 1 つだけ出す（正常系（Identical））
test("test_identical", async () => {
  // 準備・実行
  const page = await openCompare({ name: "identical" });
  // 検証
  await expect(
    page.locator(".mdmark-compare-body .mdmark-diff-empty").allTextContents(),
  ).resolves.toEqual(["差分なし"]);
  await expect(
    page
      .locator(".mdmark-compare-body > p:not(.mdmark-diff-empty)")
      .allTextContents(),
  ).resolves.toEqual(["同じ段落"]);
  await expect(
    page.locator(".mdmark-compare-body [data-kind]").count(),
  ).resolves.toBe(0);
  await expect(
    page.locator(".mdmark-diff-empty").getAttribute("role"),
  ).resolves.toBeNull();
});

// 描く先の幅が 48rem 未満で横並びを選んでいた範囲: 見せ方のボタンはタブ・インラインの 2 つで、インラインが押した状態（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openCompare({ name: "narrow", viewport: MOBILE });
  // 検証
  await expect(modeButtons(page)).resolves.toEqual([
    ["タブ", "false"],
    ["インライン", "true"],
  ]);
  await expect(blockKinds(page)).resolves.toEqual(["del", "add", "del", "add"]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 狭い幅で名前が長いタブ: 見せ方のボタンをタブの並びの上の行に配置し、2 つのタブが並びの幅を分け合って、長い名前はタブの中で折り返す（正常系（NarrowLongNames））
test("test_narrow_long_names", async () => {
  // 準備・実行
  const page = await openCompare({
    name: "narrow-long-names",
    viewport: MOBILE,
  });
  // 検証
  const boxes = await page.evaluate(() => {
    const rect = (element: Element | null) => {
      const { left, right, top, bottom, height } =
        element?.getBoundingClientRect() ?? new DOMRect();
      return { left, right, top, bottom, height };
    };
    const tab = document.querySelector('[role="tab"]');
    return {
      frame: rect(document.querySelector(".mdmark-compare")),
      modes: rect(document.querySelector(".mdmark-compare-modes")),
      tablist: rect(document.querySelector('[role="tablist"]')),
      tabs: [...document.querySelectorAll('[role="tab"]')].map(rect),
      lineHeight: tab ? Number.parseFloat(getComputedStyle(tab).lineHeight) : 0,
    };
  });
  expect(boxes.modes.bottom).toBeLessThanOrEqual(boxes.tablist.top);
  const [first, second] = boxes.tabs;
  if (!first || !second) throw new Error("タブが 2 つ無い");
  expect(Math.abs(first.top - second.top)).toBeLessThan(1);
  expect(first.left).toBeGreaterThanOrEqual(boxes.frame.left - 1);
  expect(second.right).toBeLessThanOrEqual(boxes.frame.right + 1);
  expect(first.height).toBeGreaterThan(boxes.lineHeight * 1.5);
  await expect(modeButtons(page)).resolves.toEqual([
    ["タブ", "true"],
    ["インライン", "false"],
  ]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 閉じた折り畳み: 見出し 比較（変更前・変更後） だけが見える（正常系（Closed））
test("test_closed", async () => {
  // 準備・実行
  const page = await openCompare({ name: "closed" });
  // 検証
  const state = await page.evaluate(() => {
    const details = document.querySelector("details.mdmark-collapsible");
    return {
      open: details?.hasAttribute("open"),
      title: document.querySelector(".mdmark-fold-title")?.textContent,
      barVisible:
        document.querySelector(".mdmark-compare-bar")?.checkVisibility() ??
        false,
    };
  });
  expect(state).toEqual({
    open: false,
    title: "比較（変更前・変更後）",
    barVisible: false,
  });
});

// 開いた折り畳みと collapse.title: 見出し 設定の読み込み の下に見せ方のボタンとタブの見せ方が見える（正常系（OpenTitle））
test("test_open_title", async () => {
  // 準備・実行
  const page = await openCompare({ name: "open-title" });
  // 検証
  const state = await page.evaluate(() => {
    const details = document.querySelector("details.mdmark-collapsible");
    const title = document.querySelector(".mdmark-fold-title");
    const modes = document.querySelector(".mdmark-compare-modes");
    const box = (element: Element | null | undefined) =>
      element?.getBoundingClientRect() ?? new DOMRect();
    const visible = (element: Element | null) =>
      element?.checkVisibility() === true;
    return {
      open: details?.hasAttribute("open"),
      title: title?.textContent,
      below: box(title).bottom <= box(modes).top,
      modesVisible: visible(modes),
      tablistVisible: visible(document.querySelector('[role="tablist"]')),
    };
  });
  expect(state).toEqual({
    open: true,
    title: "設定の読み込み",
    below: true,
    modesVisible: true,
    tablistVisible: true,
  });
});

// ダークの配色で SideBySide と同じ範囲（正常系（Dark））
test("test_dark", async () => {
  // 準備・実行
  const page = await openCompare({ name: "dark" });
  // 検証
  await expectSideBySide(page);
  const actual = await page
    .locator('.mdmark-diff-pair .mdmark-diff-block[data-kind="add"]')
    .first()
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(actual).toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-diff-add-bg)" }),
  );
});

// 幅 390px で横並びを選んだ範囲を印刷の媒体で出した: 見せ方のボタンが無く、左の列が変更前、右の列が変更後の 2 列のまま（正常系（SideBySidePrintNarrow））
test("test_side_by_side_print_narrow", async () => {
  // 準備
  const page = await openCompare({
    name: "side-by-side-print-narrow",
    viewport: MOBILE,
  });
  // 実行
  await page.emulateMedia({ media: "print" });
  // 検証
  const state = await page.evaluate(() => {
    const display = (selector: string) => {
      const element = document.querySelector(selector);
      return element ? getComputedStyle(element).display : null;
    };
    return {
      modes: display(".mdmark-compare-modes"),
      pair: display(".mdmark-diff-pair"),
      stacked: display(".mdmark-diff-pair-stacked"),
    };
  });
  expect(state).toEqual({ modes: "none", pair: "grid", stacked: "none" });
  const [before, after] = await pairColumns(page);
  if (!before || !after) throw new Error("列が 2 つ無い");
  expect([before.head, after.head]).toEqual(["変更前", "変更後"]);
  const lefts = await page
    .locator(".mdmark-diff-pair-col")
    .evaluateAll((columns) =>
      columns.map((column) => column.getBoundingClientRect().left),
    );
  expect((lefts[0] ?? 0) < (lefts[1] ?? 0)).toBe(true);
});
