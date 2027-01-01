import { createRequire } from "node:module";
import type { Locator, Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { iconSvg } from "../../../src/shared/icons.part.ts";
import { arrayContaining, textMatching } from "../../matchers.ts";
import {
  contrastRatio,
  countColorPixels,
  createBrowserHolder,
  inlineMarkupLines,
  pageOverflows,
  resolveColor,
  resolveColorIn,
  resolveLightColor,
  toRgb,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 表のストーリーを開く */
const open = ({
  id,
  viewport,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-table--${id}`, viewport });
};

/** 表の本文の行の指定した列の文字を、上から並べて返却する（隠れた行も含む） */
const columnTexts = ({
  page,
  column,
}: {
  page: Page;
  column: number;
}): Promise<string[]> => {
  return page.evaluate((index) => {
    return [
      ...document.querySelectorAll(
        "#storybook-root tbody tr:not(.mdmark-table-empty):not(.mdmark-row-detail)",
      ),
    ].map((row) => row.querySelectorAll("td")[index]?.textContent ?? "");
  }, column);
};

/** 表の本文の最初の行のうち、`position` の計算値が `sticky` のセルの列の位置を返却する */
const pinnedColumns = (page: Page): Promise<number[]> => {
  return page.evaluate(() =>
    [
      ...(document
        .querySelector("#storybook-root tbody tr")
        ?.querySelectorAll("td") ?? []),
    ].flatMap((...[cell, index]) =>
      getComputedStyle(cell).position === "sticky" ? [index] : [],
    ),
  );
};

/** 表の本文の行のうち、隠れていない行の数 */
const visibleRows = (page: Page): Promise<number> => {
  return page.evaluate(
    () =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "#storybook-root tbody tr:not(.mdmark-table-empty):not(.mdmark-row-detail)",
        ),
      ].filter((row) => !row.hidden).length,
  );
};

/** 表の外側の枠の色を返却する */
const frameColor = (page: Page): Promise<string> => {
  return page
    .locator(".mdmark-table table")
    .evaluate((el) => getComputedStyle(el).borderTopColor);
};

/** preview が列の幅を中身から決めて表に入れるまで待つ（決めた後は、表の右端と行の高さが動かない） */
const waitForAutoWidths = (page: Page): Promise<void> => {
  return page
    .locator(".mdmark-table table[data-auto-width]")
    .waitFor({ state: "attached" });
};

/** 表の見えている右端（表と、表を包む要素の右端のうち左のほう）から 10px 内側（右の角の丸みと、右端のセルの文字の間）の x と、表の下端の y を返却する */
const tableBottom = async (page: Page): Promise<{ x: number; y: number }> => {
  await waitForAutoWidths(page);
  return page.locator(".mdmark-table table").evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const scroller = el.parentElement?.getBoundingClientRect();
    const right = Math.min(rect.right, scroller?.right ?? rect.right);
    return {
      x: Math.floor(right + window.scrollX) - 10,
      y: Math.floor(rect.bottom + window.scrollY),
    };
  });
};

/** 表の下端の線の太さ（枠の色の画素の数）を返却する。見えている最後の行の下の線と重なって 2px になっていないかを確認する */
const bottomLineWidth = async (page: Page): Promise<number> => {
  const { x, y } = await tableBottom(page);
  return countColorPixels({
    page,
    clip: { x, y: y - 5, width: 1, height: 7 },
    color: await frameColor(page),
  });
};

/** 集計の行の上の線の太さ（枠の色の画素の数）を返却する */
const footerTopLineWidth = async (page: Page): Promise<number> => {
  const { x } = await tableBottom(page);
  const top = await page
    .locator("#storybook-root tfoot td")
    .first()
    .evaluate((el) =>
      Math.floor(el.getBoundingClientRect().top + window.scrollY),
    );
  return countColorPixels({
    page,
    clip: { x, y: top - 4, width: 1, height: 6 },
    color: await frameColor(page),
  });
};

/** 指定した行（見出し・本文・集計）の高さの真ん中で、表の右端の線の太さ（枠の色の画素の数）を返却する */
const rightEdgeWidth = async ({
  page,
  row,
}: {
  page: Page;
  row: string;
}): Promise<number> => {
  const { right, y } = await page
    .locator(row)
    .first()
    .evaluate((el) => {
      const table = el.closest("table")?.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return {
        right: Math.floor((table?.right ?? 0) + window.scrollX),
        y: Math.floor(rect.top + rect.height / 2 + window.scrollY),
      };
    });
  return countColorPixels({
    page,
    clip: { x: right - 5, y, width: 7, height: 1 },
    color: await frameColor(page),
  });
};

/** 見出し行・本文の行・集計の行の右端の線の太さを、上から並べて返却する */
const rightEdgeWidths = async ({
  page,
  rows,
}: {
  page: Page;
  rows: string[];
}): Promise<number[]> => {
  await waitForAutoWidths(page);
  const widths: number[] = [];
  for (const row of rows) {
    widths.push(await rightEdgeWidth({ page, row }));
  }
  return widths;
};

const BODY_ROW =
  "#storybook-root tbody tr:not([hidden]):not(.mdmark-table-empty)";

// data の種類は、並べ替え・ピン止め・絞り込みの機能を持ち、並べていない（正常系（Data））
test("test_data", async () => {
  // 準備・実行
  const page = await open({ id: "data" });
  // 検証
  const wrapper = page.locator(".mdmark-table");
  await expect(wrapper.getAttribute("data-kind")).resolves.toBe("data");
  await expect(wrapper.getAttribute("data-features")).resolves.toBe(
    "sort pin filter",
  );
  await expect(page.locator("th button.mdmark-sort").count()).resolves.toBe(3);
  await expect(page.locator("th[aria-sort]").count()).resolves.toBe(0);
  await expect(columnTexts({ page, column: 2 })).resolves.toEqual([
    "6.2",
    "1.4",
    "2.1",
  ]);
  // 外側を 1px・角丸（`--mdmark-radius` の 4px の 2 倍）の枠で囲む
  const frame = await page.locator(".mdmark-table table").evaluate((el) => ({
    width: getComputedStyle(el).borderTopWidth,
    radius: getComputedStyle(el).borderTopLeftRadius,
  }));
  expect(frame).toEqual({ width: "1px", radius: "8px" });
  // 本文の行は地の色、見出し行だけ面の色で塗る
  await expect(
    page
      .locator(".mdmark-table table")
      .evaluate((el) => getComputedStyle(el).backgroundColor)
      .then(toRgb),
  ).resolves.toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-bg)" }),
  );
  await expect(
    page
      .locator("#storybook-root tbody td")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).resolves.toBe("rgba(0, 0, 0, 0)");
  await expect(
    page
      .locator("#storybook-root thead th")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).resolves.toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-table-head)" }),
  );
});

// 増分の列で昇順に並べる（正常系（SortedAscending））
test("test_sorted_ascending", async () => {
  // 準備・実行
  const page = await open({ id: "sorted-ascending" });
  // 検証
  await expect(
    page.locator("th[aria-sort='ascending']").innerText(),
  ).resolves.toContain("増分");
  await expect(columnTexts({ page, column: 2 })).resolves.toEqual([
    "1.4",
    "2.1",
    "6.2",
  ]);
});

// 長文の説明の列の見出しは並べ替えのボタンにせず、ほかの列は並べ替えのボタンを持つ（正常系（LongColumnNotSortable））
test("test_long_column_not_sortable", async () => {
  // 準備・実行
  const page = await open({ id: "long-column-not-sortable" });
  // 検証
  await expect(
    page.locator(".mdmark-table").getAttribute("data-no-sort"),
  ).resolves.toBe("2");
  await expect(
    page
      .locator(".mdmark-table thead th")
      .nth(2)
      .locator("button.mdmark-sort")
      .count(),
  ).resolves.toBe(0);
  await expect(
    page
      .locator(".mdmark-table thead th")
      .nth(2)
      .locator(".mdmark-th-label")
      .innerText(),
  ).resolves.toBe("説明");
  await expect(
    page.locator(".mdmark-table button.mdmark-sort").count(),
  ).resolves.toBe(2);
});

// 増分の列で降順に並べる（正常系（SortedDescending））
test("test_sorted_descending", async () => {
  // 準備・実行
  const page = await open({ id: "sorted-descending" });
  // 検証
  await expect(
    page.locator("th[aria-sort='descending']").innerText(),
  ).resolves.toContain("増分");
  await expect(columnTexts({ page, column: 2 })).resolves.toEqual([
    "6.2",
    "2.1",
    "1.4",
  ]);
});

// 状態の列を値ごとの並べ替えの順の降順に並べ、番号の無い 保留 を末尾にする（正常系（SortOrderDescending））
test("test_sort_order_descending", async () => {
  // 準備・実行
  const page = await open({ id: "sort-order-descending" });
  // 検証
  await expect(
    page.locator(".mdmark-table").getAttribute("data-sort-order"),
  ).resolves.toBe('{"1":{"未着手":1,"停止中":2,"進行中":3,"完了":4}}');
  await expect(
    page.locator("th[aria-sort='descending']").innerText(),
  ).resolves.toContain("状態");
  await expect(columnTexts({ page, column: 0 })).resolves.toEqual([
    "R1",
    "R4",
    "R5",
    "R3",
    "R6",
    "R2",
  ]);
});

// 状態の列を値ごとの並べ替えの順の昇順に並べ、番号の無い 保留 を昇順でも末尾にする（正常系（SortOrderAscending））
test("test_sort_order_ascending", async () => {
  // 準備・実行
  const page = await open({ id: "sort-order-ascending" });
  // 検証
  await expect(
    page.locator("th[aria-sort='ascending']").innerText(),
  ).resolves.toContain("状態");
  await expect(columnTexts({ page, column: 0 })).resolves.toEqual([
    "R3",
    "R6",
    "R5",
    "R4",
    "R1",
    "R2",
  ]);
});

/** 要素の中のチェックボックスごとの、囲む label と input のカーソル */
const checkboxCursors = (
  root: Locator,
): Promise<Array<{ label: string; input: string }>> => {
  return root.locator("input[type='checkbox']").evaluateAll((inputs) =>
    inputs.map((input) => {
      const label = input.closest("label");
      return {
        label: label ? getComputedStyle(label).cursor : "",
        input: getComputedStyle(input).cursor,
      };
    }),
  );
};

// 値を選ぶドロワーを開くと、候補の検索欄とチェックボックスが出る（正常系（FilterSelectOpen））
test("test_filter_select_open", async () => {
  // 準備・実行
  const page = await open({ id: "filter-select-open" });
  // 検証
  const drawer = page.locator(".mdmark-filter-drawer:not([hidden])");
  await expect(drawer.count()).resolves.toBe(1);
  await expect(drawer.getAttribute("data-filter-kind")).resolves.toBe("select");
  await expect(drawer.locator(".mdmark-filter-search").count()).resolves.toBe(
    1,
  );
  await expect(drawer.locator("input[type='checkbox']").count()).resolves.toBe(
    3,
  );
  await expect(checkboxCursors(drawer)).resolves.toEqual(
    Array.from({ length: 3 }, () => ({ label: "pointer", input: "pointer" })),
  );
  await expect(
    drawer.locator(".mdmark-filter-clear").innerText(),
  ).resolves.toBe("絞り込みを解除");
  await expect(
    page.locator(".mdmark-filter[aria-expanded='true']").count(),
  ).resolves.toBe(1);
});

// 文字で絞るドロワーを開いて「描画」を入れると、含まない行が隠れる（正常系（FilterTextOpen））
test("test_filter_text_open", async () => {
  // 準備・実行
  const page = await open({ id: "filter-text-open" });
  // 検証
  const drawer = page.locator(".mdmark-filter-drawer:not([hidden])");
  await expect(drawer.getAttribute("data-filter-kind")).resolves.toBe("text");
  await expect(drawer.locator("input").inputValue()).resolves.toBe("描画");
  await expect(visibleRows(page)).resolves.toBe(2);
});

// 日付で絞るドロワーを開くと、開始日と終了日を縦に並べる（正常系（FilterDateOpen））
test("test_filter_date_open", async () => {
  // 準備・実行
  const page = await open({ id: "filter-date-open" });
  // 検証
  const drawer = page.locator(".mdmark-filter-drawer:not([hidden])");
  await expect(drawer.getAttribute("data-filter-kind")).resolves.toBe("date");
  const inputs = drawer.locator("input[type='date']");
  await expect(inputs.count()).resolves.toBe(2);
  await expect(drawer.innerText()).resolves.toContain("開始日");
  await expect(drawer.innerText()).resolves.toContain("終了日");
  const first = await inputs.nth(0).boundingBox();
  const second = await inputs.nth(1).boundingBox();
  expect(second?.y ?? 0).toBeGreaterThan(
    (first?.y ?? 0) + (first?.height ?? 0) - 1,
  );
});

/** ボタンの枠線と背景色が透明で、文字の色が指定した色の変数の色かを返却する */
const toolLook = ({
  button,
  colorVariable,
}: {
  button: Locator;
  colorVariable: "--mdmark-color-link" | "--mdmark-color-muted";
}): Promise<{ border: string; background: string; matches: boolean }> =>
  button.evaluate((...[el, variable]) => {
    const style = getComputedStyle(el);
    const probe = document.createElement("span");
    probe.style.color = `var(${variable})`;
    el.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return {
      border: style.borderTopColor,
      background: style.backgroundColor,
      matches: style.color === expected,
    };
  }, colorVariable);

const TRANSPARENT = "rgba(0, 0, 0, 0)";

// 名前の列を絞り込むと、ボタンが絞り込み中の外観になる（正常系（Filtered））
test("test_filtered", async () => {
  // 準備・実行
  const page = await open({ id: "filtered" });
  // 検証
  const button = page.locator(".mdmark-filter");
  await expect(
    button.evaluate((el) => el.classList.contains("is-active")),
  ).resolves.toBe(true);
  await expect(
    button.locator(".mdmark-visually-hidden").innerText(),
  ).resolves.toBe("（絞り込み中）");
  // 枠線と背景色を付けず、リンクの色で塗った漏斗にする
  await expect(
    toolLook({ button, colorVariable: "--mdmark-color-link" }),
  ).resolves.toEqual({
    border: TRANSPARENT,
    background: TRANSPARENT,
    matches: true,
  });
  await expect(
    page.locator(".mdmark-filter-drawer:not([hidden])").count(),
  ).resolves.toBe(0);
  await expect(visibleRows(page)).resolves.toBe(1);
  // 隠した行が tbody の末尾にあっても、見えている最後の行の下の線と枠が重ならず、下端は 1px
  await expect(
    page
      .locator("tr.mdmark-table-empty")
      .evaluate((el) => el.hasAttribute("hidden")),
  ).resolves.toBe(true);
  await expect(bottomLineWidth(page)).resolves.toBe(1);
});

// 絞り込みに一致する行が無いときは、「一致する行がありません」の行を出す（正常系（NoMatch））
test("test_no_match", async () => {
  // 準備・実行
  const page = await open({ id: "no-match" });
  // 検証
  await expect(visibleRows(page)).resolves.toBe(0);
  const empty = page.locator("tr.mdmark-table-empty");
  await expect(empty.isVisible()).resolves.toBe(true);
  await expect(empty.innerText()).resolves.toBe("一致する行がありません");
});

// 幅からはみ出す既定の種類の表は、各列に並べ替えとピン止めのボタンが出て、表の中で横にスクロールする（正常系（DefaultOverflow））
test("test_default_overflow", async () => {
  // 準備・実行
  const page = await open({ id: "default-overflow" });
  // 検証
  await expect(page.locator("button.mdmark-pin:visible").count()).resolves.toBe(
    10,
  );
  const scrolls = await page
    .locator(".mdmark-table .mdmark-table-scroll")
    .evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(scrolls).toBe(true);
  // 先頭の列を既定で留める
  await expect(
    page.locator("button.mdmark-pin").first().getAttribute("aria-pressed"),
  ).resolves.toBe("true");
  await expect(pinnedColumns(page)).resolves.toEqual([0]);
  await expect(page.locator("thead button.mdmark-sort").count()).resolves.toBe(
    10,
  );
  // 押した先頭の列のピンは、枠線と背景色を付けず、リンクの色で塗る
  await expect(
    toolLook({
      button: page.locator("button.mdmark-pin").first(),
      colorVariable: "--mdmark-color-link",
    }),
  ).resolves.toEqual({
    border: TRANSPARENT,
    background: TRANSPARENT,
    matches: true,
  });
});

// -pin ではみ出す表は、ピン止めのボタンを出さず、どの列も留めない（正常系（NoPin））
test("test_no_pin", async () => {
  // 準備・実行
  const page = await open({ id: "no-pin" });
  // 検証
  await expect(page.locator("button.mdmark-pin").count()).resolves.toBe(0);
  await expect(pinnedColumns(page)).resolves.toEqual([]);
  await expect(
    page
      .locator(".mdmark-table .mdmark-table-scroll")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
  ).resolves.toBe(true);
});

// pin=担当 wide=概要 は、担当の列だけを留め、概要の列を折り返さずに広く取る（正常系（PinAndWide））
test("test_pin_and_wide", async () => {
  // 準備・実行
  const page = await open({ id: "pin-and-wide" });
  // 検証: 留める列
  await expect(
    page.locator(".mdmark-table").getAttribute("data-pin"),
  ).resolves.toBe("1");
  await expect(pinnedColumns(page)).resolves.toEqual([1]);
  // 検証: 概要の列は折り返さず、1 行の高さに収まる
  const summary = page
    .locator("#storybook-root tbody tr")
    .first()
    .locator("td")
    .nth(2);
  await expect(
    summary.evaluate((el) => getComputedStyle(el).whiteSpace),
  ).resolves.toBe("nowrap");
  await expect(
    summary.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).resolves.toBe(true);
});

// check=必須 は、true を ✓、false を空欄で出し、既定の列は文字のまま（正常系（Check））
test("test_check", async () => {
  // 準備・実行
  const page = await open({ id: "check" });
  // 検証: 必須の列の ✓ と空欄
  const cells = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "#storybook-root tbody tr:not(.mdmark-table-empty)",
      ),
    ].map((row) => {
      const cell = row.querySelectorAll("td")[2];
      if (!cell) {
        return {
          value: undefined,
          label: null,
          role: null,
          spoken: null,
          align: "",
        };
      }
      const mark = cell.querySelector(".mdmark-check");
      return {
        value: cell.getAttribute("data-value"),
        label: mark?.getAttribute("aria-label") ?? null,
        role: mark?.getAttribute("role") ?? null,
        spoken:
          cell.querySelector(".mdmark-visually-hidden")?.textContent ?? null,
        align: getComputedStyle(cell).textAlign,
      };
    }),
  );
  expect(cells.map((cell) => cell.value)).toEqual([
    "true",
    "false",
    "false",
    "true",
  ]);
  expect(cells[0]).toMatchObject({
    label: "はい",
    role: "img",
    spoken: null,
    align: "center",
  });
  expect(cells[1]).toMatchObject({
    label: null,
    spoken: "いいえ",
    align: "center",
  });
  // 検証: 空欄のセルは外観に文字が無い（いいえはスクリーンリーダーだけで、大きさを持たない）
  const spokenBox = await page
    .locator("#storybook-root tbody tr")
    .nth(1)
    .locator("td .mdmark-visually-hidden")
    .evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return Math.max(rect.width, rect.height);
    });
  expect(spokenBox).toBeLessThanOrEqual(1);
  // 検証: 既定の列は文字のまま
  await expect(columnTexts({ page, column: 3 })).resolves.toEqual([
    "-",
    "全てオン",
    "jsDelivr",
    "-",
  ]);
});

// pinMode: through で 2 列目までピン止めすると、2 列目のボタンだけが押され、留めた最後の列の右に境目の線がある（正常系（Pinned））
test("test_pinned", async () => {
  // 準備・実行
  const page = await open({ id: "pinned" });
  // 検証
  await expect(
    page.locator("button.mdmark-pin[aria-pressed='true']").count(),
  ).resolves.toBe(1);
  const cells = page.locator("#storybook-root tbody tr").first().locator("td");
  await expect(
    cells.nth(0).evaluate((el) => el.classList.contains("is-pinned-col")),
  ).resolves.toBe(true);
  await expect(
    cells.nth(1).evaluate((el) => el.classList.contains("is-pinned-edge")),
  ).resolves.toBe(true);
  await expect(
    cells.nth(2).evaluate((el) => el.classList.contains("is-pinned-col")),
  ).resolves.toBe(false);
  await expect(
    cells.nth(1).evaluate((el) => getComputedStyle(el).boxShadow),
  ).resolves.not.toBe("none");
  // ピン止めした列の本文のセルは、表と同じ地の色。見出しは見出し行の面の色
  await expect(
    cells
      .nth(0)
      .evaluate((el) => getComputedStyle(el).backgroundColor)
      .then(toRgb),
  ).resolves.toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-bg)" }),
  );
  await expect(
    page
      .locator("#storybook-root thead th.is-pinned-col")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).resolves.toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-table-head)" }),
  );
});

// pinMode: each で 1・3 列目だけを留め、1・3 列目のボタンを押した状態にする（正常系（PinnedEach））
test("test_pinned_each", async () => {
  // 準備・実行
  const page = await open({ id: "pinned-each" });
  // 検証
  await expect(
    page
      .locator("#storybook-root thead button.mdmark-pin")
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute("aria-pressed")),
      ),
  ).resolves.toEqual([
    "true",
    "false",
    "true",
    "false",
    "false",
    "false",
    "false",
    "false",
    "false",
    "false",
  ]);
  await expect(
    page
      .locator("#storybook-root thead button.mdmark-pin")
      .first()
      .getAttribute("aria-label"),
  ).resolves.toBe("「文書」の列をピン止め");
  await expect(pinnedColumns(page)).resolves.toEqual([0, 2]);
});

/** ピン止めのボタンごとの、押した状態・留まっていない状態・名前 */
const pinStates = (
  page: Page,
): Promise<
  Array<{
    pressed: string | null;
    unpinned: boolean;
    label: string | null;
    title: string | null;
  }>
> => {
  return page
    .locator("#storybook-root thead button.mdmark-pin")
    .evaluateAll((buttons) =>
      buttons.map((button) => ({
        pressed: button.getAttribute("aria-pressed"),
        unpinned: button.classList.contains("is-unpinned"),
        label: button.getAttribute("aria-label"),
        title: button.getAttribute("title"),
      })),
    );
};

// pinMode: each で 1・3・9 列目を選び、unpinned の 9 列目を留めず、ボタンを押したまま破線のピンにする（正常系（PinnedOverflowEach））
test("test_pinned_overflow_each", async () => {
  // 準備・実行
  const page = await open({ id: "pinned-overflow-each" });
  // 検証
  await expect(pinnedColumns(page)).resolves.toEqual([0, 2]);
  const states = await pinStates(page);
  expect(states.map((state) => state.pressed)).toEqual([
    "true",
    "false",
    "true",
    "false",
    "false",
    "false",
    "false",
    "false",
    "true",
    "false",
  ]);
  expect(states.map((state) => state.unpinned)).toEqual([
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    true,
    false,
  ]);
  const label =
    "「iOS Safari」の列をピン止め（表の幅に収まらないため留まっていません）";
  expect(states[8]?.label).toBe(label);
  expect(states[8]?.title).toBe(label);
  expect(states[0]?.title).toBeNull();
  // 検証: 枠線と背景色を付けず、薄い色のピンにする
  await expect(
    toolLook({
      button: page.locator(
        "#storybook-root thead button.mdmark-pin.is-unpinned",
      ),
      colorVariable: "--mdmark-color-muted",
    }),
  ).resolves.toEqual({
    border: TRANSPARENT,
    background: TRANSPARENT,
    matches: true,
  });
});

// pinMode: through で 3 列目までを押し、unpinned の 3 列目を留めず、押した 3 列目のボタンだけを破線のピンにする（正常系（PinnedOverflowThrough））
test("test_pinned_overflow_through", async () => {
  // 準備・実行
  const page = await open({ id: "pinned-overflow-through" });
  // 検証
  await expect(pinnedColumns(page)).resolves.toEqual([0, 1]);
  const states = await pinStates(page);
  expect(states.map((state) => state.pressed)).toEqual([
    "false",
    "false",
    "true",
    ...Array.from({ length: 7 }, () => "false"),
  ]);
  expect(states.map((state) => state.unpinned)).toEqual([
    false,
    false,
    true,
    ...Array.from({ length: 7 }, () => false),
  ]);
  expect(states[2]?.label).toBe(
    "「表」の列までピン止め（表の幅に収まらないため留まっていません）",
  );
});

// pinMode: each で結合した見出しの下の既定だけを名前と一緒に留め、結合した設定のセルは留めない（正常系（PinnedUnderMergedHeader））
test("test_pinned_under_merged_header", async () => {
  // 準備・実行
  const page = await open({ id: "pinned-under-merged-header" });
  // 検証
  await expect(pinnedColumns(page)).resolves.toEqual([0, 2]);
  const headPositions = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLTableCellElement>(
        "#storybook-root thead th",
      ),
    ].map((cell) => ({
      text: cell.textContent.trim(),
      sticky: getComputedStyle(cell).position === "sticky",
    })),
  );
  expect(headPositions.find((cell) => cell.text === "設定")?.sticky).toBe(
    false,
  );
  expect(headPositions.find((cell) => cell.text === "既定")?.sticky).toBe(true);
  // ボタンは見出しの行の順に並ぶので、列の名前で引く
  const pressed: unknown = Object.fromEntries(
    await page
      .locator("#storybook-root thead button.mdmark-pin")
      .evaluateAll((buttons) =>
        buttons.map((button) => [
          button.getAttribute("aria-label"),
          button.getAttribute("aria-pressed"),
        ]),
      ),
  );
  expect(pressed).toEqual({
    "「名前」の列をピン止め": "true",
    "「型」の列をピン止め": "false",
    "「既定」の列をピン止め": "true",
    "「必須」の列をピン止め": "false",
    "「備考」の列をピン止め": "false",
  });
});

// 幅に収まる既定の種類の表は、並べ替えのボタンを出し、ピン止めのボタンを出さず、列の幅を中身から決める（正常系（DefaultFits））
test("test_default_fits", async () => {
  // 準備・実行
  const page = await open({ id: "default-fits" });
  // 検証
  await expect(page.locator("button.mdmark-pin:visible").count()).resolves.toBe(
    0,
  );
  await expect(
    page.locator(".mdmark-table").getAttribute("data-features"),
  ).resolves.toBe("sort pin");
  await expect(page.locator("thead button.mdmark-sort").count()).resolves.toBe(
    2,
  );
  // 検証: 幅を指定していない表も、描いた後に列の幅が決まる
  await waitForAutoWidths(page);
});

// plain の種類は、機能を付けず、縦の罫線と面を削除する（正常系（Plain））
test("test_plain", async () => {
  // 準備・実行
  const page = await open({ id: "plain" });
  // 検証
  await expect(
    page.locator(".mdmark-table").getAttribute("data-kind"),
  ).resolves.toBe("plain");
  await expect(page.locator("#storybook-root th button").count()).resolves.toBe(
    0,
  );
  const border = await page
    .locator("td")
    .first()
    .evaluate((el) => getComputedStyle(el).borderLeftWidth);
  expect(border).toBe("0px");
});

// 閉じた表は、本文の行の数の見出し「表（1 行）」だけが見える（正常系（Closed））
test("test_closed", async () => {
  // 準備・実行
  const page = await open({ id: "closed" });
  // 検証
  const details = page.locator("details.mdmark-table-details");
  await expect(
    details.evaluate((el) => (el as HTMLDetailsElement).open),
  ).resolves.toBe(false);
  await expect(page.locator(".mdmark-fold-title").innerText()).resolves.toBe(
    "表（1 行）",
  );
  await expect(details.locator("table").isVisible()).resolves.toBe(false);
});

// 閉じた表に title= を付けると、その文字が見出しになり、表が見えない（正常系（ClosedTitle））
test("test_closed_title", async () => {
  // 準備・実行
  const page = await open({ id: "closed-title" });
  // 検証
  const details = page.locator("details.mdmark-table-details");
  await expect(
    details.evaluate((el) => (el as HTMLDetailsElement).open),
  ).resolves.toBe(false);
  await expect(page.locator(".mdmark-fold-title").innerText()).resolves.toBe(
    "リリースの一覧",
  );
  await expect(details.locator("table").isVisible()).resolves.toBe(false);
});

// 開いた表に title= を付けると、見出しの下に表が見える（正常系（OpenTitle））
test("test_open_title", async () => {
  // 準備・実行
  const page = await open({ id: "open-title" });
  // 検証
  const details = page.locator("details.mdmark-table-details");
  await expect(
    details.evaluate((el) => (el as HTMLDetailsElement).open),
  ).resolves.toBe(true);
  await expect(page.locator(".mdmark-fold-title").innerText()).resolves.toBe(
    "リリースの一覧",
  );
  await expect(details.locator("table").isVisible()).resolves.toBe(true);
  await expect(
    details.locator("tbody tr:not(.mdmark-table-empty)").count(),
  ).resolves.toBe(2);
});

// 長い列名と値は、セルの中で折り返し、見出しのボタンが文字に重ならない（正常系（LongCells））
test("test_long_cells", async () => {
  // 準備・実行
  const page = await open({ id: "long-cells" });
  // 検証
  const overlap = await page
    .locator("#storybook-root thead th")
    .first()
    .evaluate((cell) => {
      const sort = cell.querySelector(".mdmark-sort")?.getBoundingClientRect();
      const tools = cell
        .querySelector(".mdmark-th-tools")
        ?.getBoundingClientRect();
      return sort && tools ? sort.right > tools.left + 1 : true;
    });
  expect(overlap).toBe(false);
  const wraps = await page
    .locator("#storybook-root tbody td")
    .first()
    .evaluate((cell) => cell.getBoundingClientRect().height > 40);
  expect(wraps).toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 表の本文の行の隠れた列を含む、指定した列のセルが `hidden` かを上から並べて返却する */
const hiddenCells = ({
  page,
  column,
}: {
  page: Page;
  column: number;
}): Promise<boolean[]> => {
  return page.evaluate((index) => {
    const cells = [
      document.querySelectorAll("#storybook-root thead th")[index],
      ...[
        ...document.querySelectorAll(
          "#storybook-root tbody tr:not(.mdmark-table-empty)",
        ),
      ].map((row) => row.querySelectorAll("td")[index]),
      document.querySelectorAll("#storybook-root tfoot td")[index],
    ];
    return cells
      .filter((cell): cell is Element => cell !== undefined)
      .map((cell) => cell.hasAttribute("hidden"));
  }, column);
};

/** 集計の行ごとに、セルの文字を空白を除いて左から並べて返却する */
const totalRows = (page: Page): Promise<string[][]> => {
  return page.evaluate(() =>
    [...document.querySelectorAll("#storybook-root tfoot tr")].map((row) =>
      [...row.querySelectorAll("td")].map((cell) =>
        cell.textContent.replace(/\s+/g, ""),
      ),
    ),
  );
};

/** 表のメニューのボタンの `aria-label` の件数（`{表示している行の数} / {全ての行の数} 件`）を返却する */
const countText = async (page: Page): Promise<string> => {
  const label =
    (await page
      .locator("button.mdmark-table-menu")
      .getAttribute("aria-label")) ?? "";
  return /（(\d+ \/ \d+ 件)/.exec(label)?.[1] ?? "";
};

/** lucide のアイコンの path の `d` の値 */
const iconPaths = (name: "check" | "circle-alert" | "ellipsis"): string[] => {
  return [...iconSvg(name).matchAll(/\sd="([^"]*)"/g)].map(
    (match) => match[1] ?? "",
  );
};

/** 表のメニューのボタンのアイコンの path の `d` の値 */
const menuIconPaths = (page: Page): Promise<string[]> => {
  return page
    .locator("button.mdmark-table-menu svg path")
    .evaluateAll((paths) => paths.map((path) => path.getAttribute("d") ?? ""));
};

// 件数を表のメニューのボタンの名前に出し、表の上にバーを配置しない（正常系（Count））
test("test_count", async () => {
  // 準備・実行
  const page = await open({ id: "count" });
  // 検証
  await expect(page.locator(".mdmark-table-bar").count()).resolves.toBe(0);
  await expect(
    page.locator("button.mdmark-table-menu").getAttribute("aria-label"),
  ).resolves.toBe("表のメニュー（3 / 3 件）");
  await expect(countText(page)).resolves.toBe("3 / 3 件");
});

// 絞り込んだ後の件数を表のメニューのボタンの名前に出す（正常系（CountFiltered））
test("test_count_filtered", async () => {
  // 準備・実行
  const page = await open({ id: "count-filtered" });
  // 検証
  await expect(
    page.locator("button.mdmark-table-menu").getAttribute("aria-label"),
  ).resolves.toBe("表のメニュー（2 / 3 件）");
  await expect(visibleRows(page)).resolves.toBe(2);
});

// 説明の列を隠し、表のメニューのボタンに隠した列の数のバッジを出す（正常系（ColumnsHidden））
test("test_columns_hidden", async () => {
  // 準備・実行
  const page = await open({ id: "columns-hidden" });
  // 検証
  const toggle = page.locator("button.mdmark-table-menu");
  await expect(toggle.getAttribute("aria-label")).resolves.toContain(
    "1 列を非表示",
  );
  await expect(
    toggle.locator(".mdmark-table-tool-badge").innerText(),
  ).resolves.toBe("1");
  await expect(toggle.locator("svg").count()).resolves.toBe(1);
  await expect(
    page.locator(".mdmark-table-settings:not([hidden])").count(),
  ).resolves.toBe(0);
  const hidden = await hiddenCells({ page, column: 1 });
  expect(hidden.every(Boolean)).toBe(true);
  expect((await hiddenCells({ page, column: 0 })).some(Boolean)).toBe(false);
});

// テーブル設定のパネルを開くと、各行に目のアイコンがあり、先頭の列は隠せず理由が出る（正常系（ColumnsMenuOpen））
test("test_columns_menu_open", async () => {
  // 準備・実行
  const page = await open({ id: "columns-menu-open" });
  // 検証
  const panel = page.locator(".mdmark-table-settings:not([hidden])");
  await expect(panel.count()).resolves.toBe(1);
  await expect(
    panel.locator(".mdmark-table-settings-title").innerText(),
  ).resolves.toBe("表示と並び順");
  const eyes = panel.locator(".mdmark-table-settings-eye");
  await expect(eyes.count()).resolves.toBe(3);
  await expect(eyes.nth(0).isDisabled()).resolves.toBe(true);
  await expect(eyes.nth(1).getAttribute("aria-pressed")).resolves.toBe("false");
  await expect(eyes.nth(2).getAttribute("aria-pressed")).resolves.toBe("true");
  await expect(panel.innerText()).resolves.toContain("先頭の列は隠せません");
  await expect(
    page.locator("button.mdmark-table-menu").getAttribute("aria-expanded"),
  ).resolves.toBe("false");
  // 最後の列を隠していても、表の右端は外側の枠の 1px だけ（表に重なるパネルは隠して測る）
  await page.addStyleTag({
    content: ".mdmark-table-settings { display: none; }",
  });
  expect((await hiddenCells({ page, column: 2 })).every(Boolean)).toBe(true);
  await expect(
    rightEdgeWidths({ page, rows: ["#storybook-root thead tr", BODY_ROW] }),
  ).resolves.toEqual([1, 1]);
});

// 集計の行を表の末尾に出す（正常系（Totals））
test("test_totals", async () => {
  // 準備・実行: 表が画面に収まる高さにする（集計の行を画面の下端に留めず、元の位置で線を測る）
  const page = await holder.openStory({
    id: "parts-table--totals",
    viewport: {
      width: 480,
      height: 800,
    },
  });
  // 検証
  await expect(totalRows(page)).resolves.toEqual([
    ["合計", "45", ""],
    ["平均", "", "250"],
    ["件数4", "", ""],
  ]);
  // 集計の行の上と、表の下端の線は 1px（下は表の枠でなく集計の行が描く）
  await expect(footerTopLineWidth(page)).resolves.toBe(1);
  await expect(bottomLineWidth(page)).resolves.toBe(1);
  // 見出し行・本文の行・集計の行の右端は、外側の枠の 1px だけ
  await expect(
    rightEdgeWidths({
      page,
      rows: ["#storybook-root thead tr", BODY_ROW, "#storybook-root tfoot tr"],
    }),
  ).resolves.toEqual([1, 1, 1]);
});

// 絞り込んだ行で集計する（正常系（TotalsFiltered））
test("test_totals_filtered", async () => {
  // 準備・実行
  const page = await open({ id: "totals-filtered" });
  // 検証
  await expect(totalRows(page)).resolves.toEqual([
    ["合計", "43", ""],
    ["平均", "", "200"],
    ["件数2", "", ""],
  ]);
});

// 一致する行が無い集計の行を出す（正常系（TotalsEmpty））
test("test_totals_empty", async () => {
  // 準備・実行
  const page = await open({ id: "totals-empty" });
  // 検証
  await expect(totalRows(page)).resolves.toEqual([
    ["合計", "0", ""],
    ["平均", "", "—"],
    ["件数0", "", ""],
  ]);
  await expect(countText(page)).resolves.toBe("0 / 4 件");
});

// コピーしたことを表のメニューのボタンのアイコンと role="status" の要素で伝える（正常系（Copied））
test("test_copied", async () => {
  // 準備・実行
  const page = await open({ id: "copied" });
  // 検証
  const button = page.locator("button.mdmark-table-menu");
  await expect(button.getAttribute("data-state")).resolves.toBe("copied");
  await expect(menuIconPaths(page)).resolves.toEqual(iconPaths("check"));
  await expect(page.locator(".mdmark-table-status").innerText()).resolves.toBe(
    "コピーしました",
  );
});

// コピーできなかったことを表のメニューのボタンのアイコンで伝える（異常系（CopyFailed））
test("test_copy_failed", async () => {
  // 準備・実行
  const page = await open({ id: "copy-failed" });
  // 検証
  const button = page.locator("button.mdmark-table-menu");
  await expect(button.getAttribute("data-state")).resolves.toBe("failed");
  await expect(menuIconPaths(page)).resolves.toEqual(iconPaths("circle-alert"));
});

// 行へのリンクを持ち、指している行を強調する（正常系（RowLinkTarget））
test("test_row_link_target", async () => {
  // 準備・実行
  const page = await open({ id: "row-link-target" });
  // 検証
  const rows = page.locator("#storybook-root tbody tr[id]");
  await expect(rows.count()).resolves.toBe(3);
  await expect(
    page.locator(".mdmark-row-anchor").nth(1).getAttribute("href"),
  ).resolves.toBe("#みかん");
  await expect(
    page.locator("tr[data-target]").getAttribute("id"),
  ).resolves.toBe("みかん");
  await expect(page.locator("tr[data-target]").count()).resolves.toBe(1);
  // 検証: リンクのマーカーは指している行のみに出て、どの行にも通知の枠線が出ない
  await expect(
    page
      .locator(".mdmark-row-anchor")
      .evaluateAll((anchors) =>
        anchors.map((anchor) => getComputedStyle(anchor).opacity),
      ),
  ).resolves.toEqual(["0", "1", "0"]);
  await expect(
    page.locator(".mdmark-row-link-notice").evaluateAll((notices) =>
      notices.map((notice) => {
        const { width, height } = notice.getBoundingClientRect();
        return [width, height];
      }),
    ),
  ).resolves.toEqual([
    [0, 0],
    [0, 0],
    [0, 0],
  ]);
});

// 5 つの機能を全て付けた表を出す（正常系（AllFeatures））
test("test_all_features", async () => {
  // 準備・実行
  const page = await open({ id: "all-features" });
  // 検証
  await expect(countText(page)).resolves.toBe("3 / 3 件");
  await expect(
    page
      .locator('button.mdmark-table-menu-item[data-action="settings"]')
      .count(),
  ).resolves.toBe(1);
  await expect(
    page.locator('button.mdmark-table-menu-item[data-action="copy"]').count(),
  ).resolves.toBe(1);
  await expect(totalRows(page)).resolves.toEqual([["合計", "", "25"]]);
  expect((await hiddenCells({ page, column: 1 })).every(Boolean)).toBe(true);
  await expect(page.locator(".mdmark-row-anchor").count()).resolves.toBe(3);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 数として読み込めないセルを持つ列は、合計の行のセルを空にし、平均の行のセルは読み込めた値で出す（異常系（TotalsUnreadable））
test("test_totals_unreadable", async () => {
  // 準備・実行
  const page = await open({ id: "totals-unreadable" });
  // 検証
  await expect(totalRows(page)).resolves.toEqual([
    ["合計", "", ""],
    ["平均", "", "250"],
  ]);
});

// 表のメニューの中の集計のメニューを開くと、合計・平均・件数のチェックボックスに全てチェックが入っている（正常系（TotalsMenuOpen））
test("test_totals_menu_open", async () => {
  // 準備・実行
  const page = await open({ id: "totals-menu-open" });
  // 検証
  const menu = page.locator(".mdmark-totals-menu:not([hidden])");
  await expect(menu.count()).resolves.toBe(1);
  await expect(menu.getAttribute("aria-label")).resolves.toBe("表示する集計");
  await expect(menu.innerText()).resolves.toContain("表示する集計");
  const boxes = menu.locator("input[type='checkbox']");
  await expect(boxes.count()).resolves.toBe(3);
  await expect(
    boxes.evaluateAll((inputs) =>
      inputs.map((input) => ({
        value: (input as HTMLInputElement).value,
        checked: (input as HTMLInputElement).checked,
        label: input.parentElement?.textContent.trim(),
      })),
    ),
  ).resolves.toEqual([
    { value: "sum", checked: true, label: "合計" },
    { value: "avg", checked: true, label: "平均" },
    { value: "count", checked: true, label: "件数" },
  ]);
  await expect(checkboxCursors(menu)).resolves.toEqual(
    Array.from({ length: 3 }, () => ({ label: "pointer", input: "pointer" })),
  );
  await expect(
    page
      .locator('button.mdmark-table-menu-item[data-action="totals"]')
      .getAttribute("aria-expanded"),
  ).resolves.toBe("true");
  await expect(
    menu.evaluate((element) =>
      Boolean(element.closest(".mdmark-table-menu-panel")),
    ),
  ).resolves.toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 平均と件数のチェックを解除すると、合計の行だけを出し、表のメニューの「集計」の項目が隠していることを示す（正常系（TotalsHidden））
test("test_totals_hidden", async () => {
  // 準備・実行
  const page = await open({ id: "totals-hidden" });
  // 検証
  const rows = page.locator("#storybook-root tfoot tr");
  await expect(
    rows.evaluateAll((elements) =>
      elements.map((element) => ({
        kind: element.getAttribute("data-total-kind"),
        hidden: element.hasAttribute("hidden"),
      })),
    ),
  ).resolves.toEqual([
    { kind: "sum", hidden: false },
    { kind: "avg", hidden: true },
    { kind: "count", hidden: true },
  ]);
  await expect(rows.locator("visible=true").count()).resolves.toBe(1);
  const toggle = page.locator(
    'button.mdmark-table-menu-item[data-action="totals"]',
  );
  await expect(
    toggle.evaluate((el) => el.classList.contains("is-active")),
  ).resolves.toBe(true);
  await expect(
    toggle.locator(".mdmark-visually-hidden").innerText(),
  ).resolves.toBe("（2 件を非表示にしています）");
});

// 表のメニューの中のコピーの形式のメニューを開くと、Markdown の表と TSV の 2 つを用途と並べて出す（正常系（CopyMenuOpen））
test("test_copy_menu_open", async () => {
  // 準備・実行
  const page = await open({ id: "copy-menu-open" });
  // 検証
  const menu = page.locator(".mdmark-copy-menu:not([hidden])");
  await expect(menu.count()).resolves.toBe(1);
  await expect(
    menu.locator(".mdmark-copy-format").evaluateAll((buttons) =>
      buttons.map((button) => ({
        format: button.getAttribute("data-format"),
        name: button.querySelector(".mdmark-copy-format-name")?.textContent,
        note: button.querySelector(".mdmark-copy-format-note")?.textContent,
      })),
    ),
  ).resolves.toEqual([
    {
      format: "markdown",
      name: "Markdown の表",
      note: "文書に貼るとそのまま表になる",
    },
    {
      format: "tsv",
      name: "TSV",
      note: "表計算ソフトに貼るとセルに分かれる",
    },
  ]);
  await expect(
    page
      .locator('button.mdmark-table-menu-item[data-action="copy"]')
      .getAttribute("aria-expanded"),
  ).resolves.toBe("true");
  await expect(
    menu.evaluate((element) =>
      Boolean(element.closest(".mdmark-table-menu-panel")),
    ),
  ).resolves.toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// クリップボードに書き込めないときは、手動でコピーするパネルを表を包む要素の直前に出し、中身を読み取り専用で並べる（異常系（CopyFallback））
test("test_copy_fallback", async () => {
  // 準備・実行
  const page = await open({ id: "copy-fallback" });
  // 検証
  const button = page.locator("button.mdmark-table-menu");
  await expect(button.getAttribute("data-state")).resolves.toBe("failed");
  await expect(menuIconPaths(page)).resolves.toEqual(iconPaths("circle-alert"));
  const panel = page.locator(".mdmark-copy-panel");
  await expect(panel.count()).resolves.toBe(1);
  await expect(panel.getAttribute("role")).resolves.toBe("group");
  await expect(
    panel.evaluate((element) => element.nextElementSibling?.className),
  ).resolves.toBe("mdmark-table-scroll");
  await expect(panel.innerText()).resolves.toContain(
    "クリップボードにコピーできませんでした",
  );
  await expect(
    panel.locator(".mdmark-copy-panel-close").getAttribute("aria-label"),
  ).resolves.toBe("閉じる");
  const textarea = panel.locator("textarea");
  await expect(
    textarea.evaluate((el) => (el as HTMLTextAreaElement).readOnly),
  ).resolves.toBe(true);
  await expect(textarea.inputValue()).resolves.toBe(
    [
      "| 名前 | 説明 | 更新日 |",
      "| --- | --- | --- |",
      "| りんご | 描画を速くする | 2026-10-01 |",
      "| みかん | 印刷を修正する | 2026-10-10 |",
    ].join("\n"),
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 行へのリンクの通知の、行の ID・状態・文字・画面に出ているかを返却する */
const rowLinkNotice = (
  page: Page,
): Promise<{
  row: string | undefined;
  state: string | null;
  text: string;
  visible: boolean;
}> => {
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(
      "#storybook-root tr[data-target]",
    );
    const notice = row?.querySelector<HTMLElement>(".mdmark-row-link-notice");
    return {
      row: row?.id,
      state: notice?.getAttribute("data-state") ?? null,
      text: notice?.textContent ?? "",
      visible: (notice?.getClientRects().length ?? 0) > 0,
    };
  });
};

// 2 行目の行へのリンクの URL をコピーすると、マーカーの横に「リンクをコピーしました」を出す（正常系（RowLinkCopied））
test("test_row_link_copied", async () => {
  // 準備・実行
  const page = await open({ id: "row-link-copied" });
  // 検証
  await expect(rowLinkNotice(page)).resolves.toEqual({
    row: "みかん",
    state: "copied",
    text: "リンクをコピーしました",
    visible: true,
  });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 2 行目の行へのリンクの URL をコピーできないと、マーカーの横に「リンクをコピーできませんでした」を出す（異常系（RowLinkFailed））
test("test_row_link_failed", async () => {
  // 準備・実行
  const page = await open({ id: "row-link-failed" });
  // 検証
  await expect(rowLinkNotice(page)).resolves.toEqual({
    row: "みかん",
    state: "failed",
    text: "リンクをコピーできませんでした",
    visible: true,
  });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 広い画面（自動で決めた幅の合計が 420px を超えるストーリー） */
const WIDE_VIEWPORT = { width: 1280, height: 400 };

/** 最下段の見出しのセルの外側の幅と、表の左右の枠線を除いた幅・表を包む要素のはみ出し、本文の 1 行目のセルの文字の行の数を返却する */
const widthLayout = (
  page: Page,
): Promise<{
  heads: number[];
  table: number;
  autoWidth: boolean;
  scrollWidth: number;
  clientWidth: number;
  lines: number[];
}> => {
  return page.locator(".mdmark-table table").evaluate((table) => {
    const scroller = table.parentElement as HTMLElement;
    const cells = [
      ...(table.querySelector("tbody tr")?.querySelectorAll("td") ?? []),
    ];
    return {
      heads: [...table.querySelectorAll("thead th")].map(
        (th) => th.getBoundingClientRect().width,
      ),
      table:
        table.getBoundingClientRect().width -
        Number.parseFloat(getComputedStyle(table).borderLeftWidth) -
        Number.parseFloat(getComputedStyle(table).borderRightWidth),
      autoWidth: table.hasAttribute("data-auto-width"),
      scrollWidth: scroller.scrollWidth,
      clientWidth: scroller.clientWidth,
      lines: cells.map((cell) => {
        const tops = new Set<number>();
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            tops.add(Math.round(rect.top));
          }
        }
        return tops.size;
      }),
    };
  });
};

/** 幅の並びが、期待した幅の並びと 1px 以内で一致することを確認する */
const expectWidths = ({
  actual,
  expected,
}: {
  actual: number[];
  expected: number[];
}): void => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((...[width, index]) => {
    expect(Math.abs(width - (expected[index] ?? 0))).toBeLessThanOrEqual(1);
  });
};

// 列の少ない表を、本文の幅まで広げず列の幅の合計で描き、横にスクロールしない（正常系（FitsContent））
test("test_fits_content", async () => {
  // 準備・実行
  const page = await open({ id: "fits-content" });
  // 検証
  const layout = await widthLayout(page);
  expect(layout.autoWidth).toBe(true);
  expectWidths({ actual: layout.heads, expected: [80, 72] });
  expect(Math.abs(layout.table - 152)).toBeLessThanOrEqual(1);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  expect(layout.lines).toEqual([1, 1]);
});

// 長文の説明の列だけを折り返し、ほかの列は最も長い行の幅で 1 行に収める（正常系（AutoWidth））
test("test_auto_width", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-table--auto-width",
    viewport: WIDE_VIEWPORT,
  });
  // 検証
  const layout = await widthLayout(page);
  expectWidths({ actual: layout.heads, expected: [60, 90, 112, 78, 92, 713] });
  expect(layout.lines.slice(0, 4)).toEqual([1, 1, 1, 1]);
  expect(layout.lines[4]).toBe(3);
  expect(layout.lines[5]).toBeGreaterThan(1);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  await expect(
    page.locator(".mdmark-table").getAttribute("data-long"),
  ).resolves.toBe("5");
});

// 長文の列が 2 つある表は、1 行で収まる備考の列を 1 行のまま、説明の列を折り返す（正常系（TwoLongColumns））
test("test_two_long_columns", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-table--two-long-columns",
    viewport: WIDE_VIEWPORT,
  });
  // 検証
  const layout = await widthLayout(page);
  expectWidths({ actual: layout.heads, expected: [82, 740, 323] });
  expect(layout.lines[0]).toBe(1);
  expect(layout.lines[1]).toBeGreaterThan(1);
  expect(layout.lines[2]).toBe(1);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
});

// 狭い画面では長文の列を最小の幅（45em）で折り返し、表の中で横にスクロールする（正常系（NarrowScroll））
test("test_narrow_scroll", async () => {
  // 準備・実行
  const page = await open({ id: "narrow-scroll" });
  // 検証
  const layout = await widthLayout(page);
  expectWidths({ actual: layout.heads, expected: [82, 630, 630] });
  expect(layout.lines[1]).toBeGreaterThan(1);
  expect(layout.scrollWidth).toBeGreaterThan(layout.clientWidth);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// width.min・width.max を記載した説明の列を、記載した範囲の幅で折り返す（正常系（WidthRange））
test("test_width_range", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-table--width-range",
    viewport: WIDE_VIEWPORT,
  });
  // 検証
  await expect(
    page.locator(".mdmark-table").getAttribute("data-width"),
  ).resolves.toBe("1:20-30");
  const layout = await widthLayout(page);
  expectWidths({ actual: layout.heads, expected: [82, 420, 72] });
  expect(layout.lines[0]).toBe(1);
  expect(layout.lines[1]).toBeGreaterThan(1);
  expect(layout.lines[2]).toBe(1);
});

// filter.type を省いた長文の説明の列は、文字で絞り込むドロワーを開く（正常系（LongColumnTextFilter））
test("test_long_column_text_filter", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-table--long-column-text-filter",
    viewport: WIDE_VIEWPORT,
  });
  // 検証
  await expect(
    page.locator(".mdmark-table").getAttribute("data-filter"),
  ).resolves.toBe("0:select 1:text");
  const drawer = page.locator(".mdmark-filter-drawer:not([hidden])");
  await expect(drawer.count()).resolves.toBe(1);
  await expect(drawer.getAttribute("data-filter-kind")).resolves.toBe("text");
  await expect(drawer.locator("input[type='checkbox']").count()).resolves.toBe(
    0,
  );
});

// 30 行と集計の行を持つ表は、枠を縦にスクロールすると、表が枠に残っている間、見出し行が上端に、集計の行が下端に留まる（正常系（StickyRows））
test("test_sticky_rows", async () => {
  // 準備
  const page = await open({ id: "sticky-rows" });
  const tableTop = await page
    .locator(".mdmark-table table")
    .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const viewportHeight = page.viewportSize()?.height ?? 0;
  const headTop = (): Promise<number> =>
    page
      .locator("#storybook-root thead th")
      .first()
      .evaluate((el) => el.getBoundingClientRect().top);
  const footBottom = (): Promise<number> =>
    page
      .locator("#storybook-root tfoot td")
      .last()
      .evaluate((el) => el.getBoundingClientRect().bottom);
  // 実行: 表の途中までスクロールする
  await page.evaluate((top) => {
    window.scrollTo(0, top);
  }, tableTop + 300);
  // 検証
  await expect
    .poll(async () => Math.abs((await headTop()) - 0))
    .toBeLessThanOrEqual(1);
  await expect
    .poll(async () => Math.abs((await footBottom()) - viewportHeight))
    .toBeLessThanOrEqual(1);
});

// plain の表も、ストーリーの枠を縦にスクロールすると見出し行が枠の上端に留まる（正常系）
test("test_sticky_rows_plain", async () => {
  // 準備
  const page = await open({ id: "sticky-rows-plain" });
  const tableTop = await page
    .locator(".mdmark-table table")
    .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const headTop = (): Promise<number> =>
    page
      .locator("#storybook-root thead th")
      .first()
      .evaluate((el) => el.getBoundingClientRect().top);
  // 実行: 表の途中までスクロールする
  await page.evaluate((top) => {
    window.scrollTo(0, top);
  }, tableTop + 300);
  // 検証
  await expect
    .poll(async () => Math.abs((await headTop()) - 0))
    .toBeLessThanOrEqual(1);
});

/** 本文の行ごとの色の名前と、各セルの面の色・文字の色・下の罫線の色・上の線（box-shadow） */
const rowColors = (page: Page) => {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "#storybook-root tbody tr:not(.mdmark-table-empty):not(.mdmark-row-detail)",
      ),
    ].map((row) => ({
      name: row.querySelector("td")?.textContent ?? "",
      color: row.getAttribute("data-color"),
      cells: [...row.querySelectorAll("td")].map((cell) => {
        const style = getComputedStyle(cell);
        return {
          background: style.backgroundColor,
          text: style.color,
          bottom: style.borderBottomColor,
          shadow: style.boxShadow,
          highlighted: cell.classList.contains("mdmark-col-highlight"),
        };
      }),
    })),
  );
};

/** 色のプリセットの面の薄い色と文字の色を、表の中で解決した色にする */
const accent = async ({ page, color }: { page: Page; color: string }) => {
  return {
    bg: await resolveColorIn({
      page,
      selector: ".mdmark",
      expression: `var(--mdmark-color-accent-${color}-bg)`,
    }),
    text: await resolveColorIn({
      page,
      selector: ".mdmark",
      expression: `var(--mdmark-color-accent-${color}-text)`,
    }),
  };
};

/** 描いた表の行ごとの色 */
type RowColor = Awaited<ReturnType<typeof rowColors>>[number];

/** 指定した番目の行のセルの色（行が無ければ空） */
const cellsOf = ({ rows, at }: { rows: RowColor[]; at: number }) =>
  rows[at]?.cells ?? [];

/** 3 列目を強調した行で、3 列目だけが強調の面の色を持ち、文字が読める */
const expectThirdHighlighted = ({
  row,
  background,
}: {
  row: RowColor;
  background: string;
}) => {
  expect(row.cells.map((cell) => cell.highlighted)).toEqual([
    false,
    false,
    true,
  ]);
  expect(row.cells[2]?.background).toBe(background);
  expect(row.cells[0]?.background).not.toBe(background);
  expect(
    contrastRatio({
      first: row.cells[2]?.text ?? "",
      second: row.cells[2]?.background ?? "",
    }),
  ).toBeGreaterThanOrEqual(4.5);
};

// highlight= の列は、セルを面の薄い色にし、見出しのセルの下端に線を付ける（正常系（Highlighted））
test("test_highlighted", async () => {
  // 準備・実行
  const page = await open({ id: "highlighted" });
  // 検証
  const blue = await accent({ page, color: "blue" });
  const head = await page.evaluate(() =>
    [...document.querySelectorAll("#storybook-root thead th")].map((th) => ({
      highlighted: th.classList.contains("mdmark-col-highlight"),
      color: th.getAttribute("data-color"),
      background: getComputedStyle(th).backgroundColor,
      shadow: getComputedStyle(th).boxShadow,
    })),
  );
  expect(head.map((th) => th.highlighted)).toEqual([false, false, true]);
  expect(head[2]).toMatchObject({ color: "blue", background: blue.bg });
  // 見出しの下端の線は、色の文字の色の内側の影
  const shadow = head[2]?.shadow ?? "";
  expect(shadow).toContain(blue.text);
  expect(shadow).toContain("inset");
  const rows = await rowColors(page);
  for (const row of rows) {
    expectThirdHighlighted({ row, background: blue.bg });
  }
});

// row-color= の行は、面の薄い色にし、行の上下に線を付ける（正常系（RowColors））
test("test_row_colors", async () => {
  // 準備・実行
  const page = await open({ id: "row-colors" });
  // 検証
  const green = await accent({ page, color: "green" });
  const yellow = await accent({ page, color: "yellow" });
  const rows = await rowColors(page);
  expect(rows.map((row) => row.color)).toEqual([
    "green",
    "yellow",
    null,
    "green",
  ]);
  for (const cell of cellsOf({ rows, at: 0 })) {
    expect(cell.background).toBe(green.bg);
    expect(cell.bottom).toBe(green.text);
    // 先頭の行は上に線を付ける
    expect(cell.shadow).toContain(green.text);
    expect(
      contrastRatio({ first: cell.text, second: cell.background }),
    ).toBeGreaterThanOrEqual(4.5);
  }
  for (const cell of cellsOf({ rows, at: 1 })) {
    expect(cell.background).toBe(yellow.bg);
    expect(cell.bottom).toBe(yellow.text);
    expect(
      contrastRatio({ first: cell.text, second: cell.background }),
    ).toBeGreaterThanOrEqual(4.5);
  }
  // 色の無い行の後ろの色の行は、上に線を付ける
  for (const cell of cellsOf({ rows, at: 3 })) {
    expect(cell.background).toBe(green.bg);
    expect(cell.shadow).toContain(green.text);
  }
  for (const cell of cellsOf({ rows, at: 2 })) {
    expect(cell.background).not.toBe(green.bg);
    expect(cell.background).not.toBe(yellow.bg);
  }
});

// 並べ替えた後も、値で付けた色は行に付いたまま動く（正常系（RowColorsSorted））
test("test_row_colors_sorted", async () => {
  // 準備・実行
  const page = await open({ id: "row-colors-sorted" });
  // 検証
  const rows = await rowColors(page);
  expect(rows.map((row) => [row.name, row.color])).toEqual([
    ["納品の確認", "green"],
    ["請求書の発行", null],
    ["契約書の確認", "yellow"],
    ["見積もりの作成", "green"],
  ]);
  const green = await accent({ page, color: "green" });
  expect(rows[0]?.cells[0]?.background).toBe(green.bg);
});

// 列の強調と行の色が重なるセルは、行の色にする（正常系（HighlightAndRowColors））
test("test_highlight_and_row_colors", async () => {
  // 準備・実行
  const page = await open({ id: "highlight-and-row-colors" });
  // 検証
  const blue = await accent({ page, color: "blue" });
  const red = await accent({ page, color: "red" });
  const rows = await rowColors(page);
  expect(rows.map((row) => row.color)).toEqual([null, "red", null, null]);
  expect(rows[1]?.cells.map((cell) => cell.background)).toEqual([
    red.bg,
    red.bg,
    red.bg,
  ]);
  for (const index of [0, 2, 3]) {
    expect(rows[index]?.cells[2]?.background).toBe(blue.bg);
  }
});

// 暗い配色では、暗い配色の色のプリセットで列と行を描く（正常系（RowColorsDark））
test("test_row_colors_dark", async () => {
  // 準備・実行
  const page = await open({ id: "row-colors-dark" });
  // 検証
  await expect(
    page.locator(".mdmark").getAttribute("class"),
  ).resolves.toContain("mdmark-theme-dark");
  const green = await accent({ page, color: "green" });
  const blue = await accent({ page, color: "blue" });
  const rows = await rowColors(page);
  expect(rows[0]?.cells[0]?.background).toBe(green.bg);
  expect(rows[2]?.cells[2]?.background).toBe(blue.bg);
  for (const row of rows) {
    for (const cell of row.cells) {
      expect(
        contrastRatio({ first: cell.text, second: cell.background }),
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
  // 明るい配色の値と違う
  const light = await resolveLightColor({
    page,
    expression: "var(--mdmark-color-accent-green-bg)",
  });
  expect(green.bg).not.toBe(light);
});

/** 表の本文の行の行見出し（`th`）について、文字・隠れているか・`rowspan` を上から並べて返却する（隠れた行も含む） */
const rowHeaders = (
  page: Page,
): Promise<Array<{ text: string; hidden: boolean; rowSpan: number }>> => {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLTableRowElement>(
        "#storybook-root tbody tr:not(.mdmark-table-empty):not(.mdmark-row-detail)",
      ),
    ].map((row) => {
      const cell = row.querySelector<HTMLTableCellElement>("th[scope=row]");
      return {
        text: cell?.textContent ?? "",
        hidden: cell?.hidden === true,
        rowSpan: cell?.rowSpan ?? 0,
      };
    }),
  );
};

// 多段の見出しと行見出しは、上期・下期を 2 列にまたいで中央に配置し、同じ地域を縦に結合して上に配置する（正常系（Merged））
test("test_merged", async () => {
  // 準備・実行
  const page = await open({ id: "merged" });
  // 検証: 見出しの 2 行と、2 列をまたぐ見出し
  await expect(page.locator("#storybook-root thead tr").count()).resolves.toBe(
    2,
  );
  const groups = page.locator("#storybook-root thead th[scope=colgroup]");
  await expect(groups.allTextContents()).resolves.toEqual(["上期", "下期"]);
  await expect(
    groups.evaluateAll((cells) =>
      cells.map((cell) => [
        (cell as HTMLTableCellElement).colSpan,
        getComputedStyle(cell).textAlign,
      ]),
    ),
  ).resolves.toEqual([
    [2, "center"],
    [2, "center"],
  ]);
  // 検証: 地域の行見出しの縦の結合
  await expect(rowHeaders(page)).resolves.toEqual([
    { text: "東日本", hidden: false, rowSpan: 3 },
    { text: "東日本", hidden: true, rowSpan: 1 },
    { text: "東日本", hidden: true, rowSpan: 1 },
    { text: "西日本", hidden: false, rowSpan: 2 },
    { text: "西日本", hidden: true, rowSpan: 1 },
  ]);
  await expect(
    page
      .locator("#storybook-root tbody th.is-merged")
      .first()
      .evaluate((cell) => getComputedStyle(cell).verticalAlign),
  ).resolves.toBe("top");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 降順に並べ替えた後は、隣り合う同じ地域だけをもう一度結合する（正常系（MergedSorted））
test("test_merged_sorted", async () => {
  // 準備・実行
  const page = await open({ id: "merged-sorted" });
  // 検証
  await expect(page.locator("th[aria-sort=descending]").count()).resolves.toBe(
    1,
  );
  await expect(columnTexts({ page, column: 3 })).resolves.toEqual([
    "342",
    "248",
    "151",
    "135",
    "102",
  ]);
  await expect(rowHeaders(page)).resolves.toEqual([
    { text: "東日本", hidden: false, rowSpan: 1 },
    { text: "西日本", hidden: false, rowSpan: 2 },
    { text: "西日本", hidden: true, rowSpan: 1 },
    { text: "東日本", hidden: false, rowSpan: 2 },
    { text: "東日本", hidden: true, rowSpan: 1 },
  ]);
});

// 東日本で絞り込んだ後は、表示している 3 行の地域をもう一度結合する（正常系（MergedFiltered））
test("test_merged_filtered", async () => {
  // 準備・実行
  const page = await open({ id: "merged-filtered" });
  // 検証
  await expect(visibleRows(page)).resolves.toBe(3);
  await expect(
    page.locator("button.mdmark-filter.is-active").count(),
  ).resolves.toBe(1);
  const headers = await rowHeaders(page);
  expect(headers[0]).toEqual({ text: "東日本", hidden: false, rowSpan: 3 });
  expect(headers.slice(1, 3).every((header) => header.hidden)).toBe(true);
});

// row-header=2 のはみ出す表は、描いた直後に 1・2 列目を留め、1・2 列目のピン止めのボタンが押された状態（正常系（RowHeaderPinned））
test("test_row_header_pinned", async () => {
  // 準備・実行
  const page = await open({ id: "row-header-pinned" });
  // 検証
  await expect(
    page
      .locator("#storybook-root thead button.mdmark-pin")
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute("aria-pressed")),
      ),
  ).resolves.toEqual([
    "true",
    "true",
    "false",
    "false",
    "false",
    "false",
    "false",
    "false",
    "false",
    "false",
  ]);
  const sticky = await page.evaluate(() =>
    [
      ...(document
        .querySelector("#storybook-root tbody tr")
        ?.querySelectorAll("th, td") ?? []),
    ].map((cell) => getComputedStyle(cell).position),
  );
  expect(sticky.slice(0, 2)).toEqual(["sticky", "sticky"]);
  expect(sticky.slice(2).every((position) => position !== "sticky")).toBe(true);
  // 表は枠より広い
  await expect(
    page
      .locator("#storybook-root .mdmark-table .mdmark-table-scroll")
      .evaluate((scroller) => scroller.scrollWidth > scroller.clientWidth),
  ).resolves.toBe(true);
});

// 結合する相手の無い ^^・<< は、表の前に記載の警告を配置し、セルを記載した文字のまま描く（異常系（MergeInvalid））
test("test_merge_invalid", async () => {
  // 準備・実行
  const page = await open({ id: "merge-invalid" });
  // 検証
  const items = page.locator(".mdmark-syntax-warning li");
  await expect(items.count()).resolves.toBe(2);
  await expect(items.nth(0).innerText()).resolves.toContain("^^");
  await expect(items.nth(1).innerText()).resolves.toContain("<<");
  await expect(columnTexts({ page, column: 0 })).resolves.toEqual([
    "^^",
    "<<",
    "東日本",
  ]);
  await expect(
    page.locator("#storybook-root tbody .is-merged").count(),
  ).resolves.toBe(0);
  const order = await page.evaluate(() => {
    const warning = document.querySelector(".mdmark-syntax-warning");
    const table = document.querySelector(".mdmark-table");
    return warning && table
      ? warning.compareDocumentPosition(table) &
          Node.DOCUMENT_POSITION_FOLLOWING
      : 0;
  });
  expect(order).toBeGreaterThan(0);
});

// CSV の表は、表のメニューの最後に「元の CSV を表示」の項目を持ち、元の CSV と「表で表示」のボタンを隠す（正常系（CsvTable））
test("test_csv_table", async () => {
  // 準備・実行
  const page = await open({ id: "csv-table" });
  // 検証
  await expect(page.locator(".mdmark-table-bar").count()).resolves.toBe(0);
  const last = page.locator("button.mdmark-table-menu-item").last();
  await expect(last.getAttribute("data-action")).resolves.toBe("raw");
  await expect(last.innerText()).resolves.toBe("元の CSV を表示");
  await expect(
    page.locator("button.mdmark-raw-toggle").isVisible(),
  ).resolves.toBe(false);
  await expect(
    page
      .locator("pre.mdmark-raw")
      .evaluate((pre) => getComputedStyle(pre).visibility),
  ).resolves.toBe("hidden");
});

// 元の CSV を出した状態は、表と表のメニューのボタンを隠して記載したとおりの CSV を出し、右上に「表で表示」のボタンを重ねる（正常系（CsvRaw））
test("test_csv_raw", async () => {
  // 準備・実行
  const page = await open({ id: "csv-raw" });
  // 検証
  await expect(
    page
      .locator(".mdmark-table table")
      .evaluate((t) => getComputedStyle(t).visibility),
  ).resolves.toBe("hidden");
  await expect(
    page.locator("button.mdmark-table-menu").isVisible(),
  ).resolves.toBe(false);
  const pre = page.locator("pre.mdmark-raw");
  await expect(pre.innerText()).resolves.toContain('北山,"東京, 本社",1200');
  const toggle = page.locator("button.mdmark-raw-toggle");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe("表で表示");
  const box = await boxOf(toggle);
  const preBox = await boxOf(pre);
  expect(box.width).toBeGreaterThanOrEqual(24);
  expect(box.height).toBeGreaterThanOrEqual(24);
  // 「表で表示」のボタンは元の CSV の右上の角に重なる
  expect(box.y - preBox.y).toBeGreaterThanOrEqual(0);
  expect(box.y - preBox.y).toBeLessThan(16);
  const rightGap = preBox.x + preBox.width - (box.x + box.width);
  expect(rightGap).toBeGreaterThanOrEqual(0);
  expect(rightGap).toBeLessThan(16);
});

/** テーブル設定の一覧の項目の列名を、並んだ順に返却する */
const settingsNames = (page: Page): Promise<string[]> => {
  return page
    .locator(".mdmark-table-settings-item")
    .evaluateAll((items) =>
      items.map((item) => (item as HTMLElement).dataset["name"] ?? ""),
    );
};

// `+reorder +columns` の表でパネルを開くと、各行につまみと目のアイコンがある（正常系（SettingsOpenReorder））
test("test_settings_open_reorder", async () => {
  // 準備・実行
  const page = await open({ id: "settings-open-reorder" });
  // 検証
  const panel = page.locator(".mdmark-table-settings:not([hidden])");
  await expect(
    panel.locator(".mdmark-table-settings-title").innerText(),
  ).resolves.toBe("表示と並び順");
  await expect(settingsNames(page)).resolves.toEqual([
    "名前",
    "型",
    "既定",
    "説明",
  ]);
  await expect(
    panel.locator(".mdmark-table-settings-grip").count(),
  ).resolves.toBe(4);
  await expect(
    panel.locator(".mdmark-table-settings-eye").count(),
  ).resolves.toBe(4);
  await expect(
    panel
      .locator(".mdmark-table-settings-grip")
      .nth(0)
      .getAttribute("draggable"),
  ).resolves.toBe("true");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 12 列の表でテーブル設定を開くと、48rem 未満の画面ではパネルが画面の高さの 25% 以下で、列の一覧がパネルの中で縦にスクロールする（正常系（SettingsOpenPhone））
test("test_settings_open_phone", async () => {
  // 準備・実行
  const page = await open({
    id: "settings-open-phone",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const panel = page.locator(".mdmark-table-settings:not([hidden])");
  await expect(settingsNames(page)).resolves.toHaveLength(12);
  const box = await panel.boundingBox();
  expect(box?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(
    Math.floor(844 * 0.25),
  );
  const list = panel.locator(".mdmark-table-settings-list");
  await expect(
    list.evaluate((element) => ({
      scrolls: element.scrollHeight > element.clientHeight,
      overflowY: getComputedStyle(element).overflowY,
    })),
  ).resolves.toEqual({ scrolls: true, overflowY: "auto" });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// テーブル設定のパネルを閉じた 12 列の表は、48rem 未満の画面でもパネルを出さず、見出しと先頭の行がパネルに隠れない（正常系（SettingsClosedPhone））
test("test_settings_closed_phone", async () => {
  // 準備・実行
  const page = await open({
    id: "settings-closed-phone",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const panel = page.locator(".mdmark-table-settings");
  await expect(panel.boundingBox()).resolves.toBeNull();
  for (const selector of ["#storybook-root thead th", `${BODY_ROW} td`]) {
    await expect(
      page
        .locator(selector)
        .first()
        .evaluate((cell) => {
          const rect = cell.getBoundingClientRect();
          const top = document.elementFromPoint(
            rect.left + 4,
            rect.top + rect.height / 2,
          );
          return top !== null && cell.contains(top);
        }),
    ).resolves.toBe(true);
  }
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 候補が 12 件の値を選ぶドロワーは、48rem 未満の画面では高さが画面の高さの 25% 以下で、中で縦にスクロールし、画面の外にはみ出さない（正常系（FilterSelectOpenPhone））
test("test_filter_select_open_phone", async () => {
  // 準備・実行
  const page = await open({
    id: "filter-select-open-phone",
    viewport: {
      width: 390,
      height: 844,
    },
  });
  // 検証
  const drawer = page.locator(".mdmark-filter-drawer:not([hidden])");
  await expect(drawer.locator("input[type='checkbox']").count()).resolves.toBe(
    12,
  );
  const box = await boxOf(drawer);
  expect(box.height).toBeLessThanOrEqual(Math.floor(844 * 0.25));
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await expect(
    drawer.evaluate((element) => ({
      scrolls: element.scrollHeight > element.clientHeight,
      overflowY: getComputedStyle(element).overflowY,
    })),
  ).resolves.toEqual({ scrolls: true, overflowY: "auto" });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 表のメニューのパネルは、48rem 未満の画面では高さが画面の高さの 25% 以下で、中で縦にスクロールし、画面の外にはみ出さない（正常系（TableMenuOpenPhone））
test("test_table_menu_open_phone", async () => {
  // 準備・実行
  const page = await open({
    id: "table-menu-open-phone",
    viewport: { width: 390, height: 844 },
  });
  await waitForMenuPlaced(page);
  // 検証
  const menu = page.locator(".mdmark-table-menu-panel:not([hidden])");
  await expect(
    menu.locator("button.mdmark-table-menu-item").allInnerTexts(),
  ).resolves.toEqual(["テーブル設定", "集計", "表をコピー"]);
  const box = await boxOf(menu);
  expect(box.height).toBeLessThanOrEqual(Math.floor(844 * 0.25));
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await expect(
    menu.evaluate((element) => getComputedStyle(element).overflowY),
  ).resolves.toBe("auto");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// `+reorder` だけの表のパネルはタイトルが `並び順` で、目のアイコンを出さない（正常系（SettingsReorderOnly））
test("test_settings_reorder_only", async () => {
  // 準備・実行
  const page = await open({ id: "settings-reorder-only" });
  // 検証
  const panel = page.locator(".mdmark-table-settings:not([hidden])");
  await expect(
    panel.locator(".mdmark-table-settings-title").innerText(),
  ).resolves.toBe("並び順");
  await expect(
    panel.locator(".mdmark-table-settings-eye").count(),
  ).resolves.toBe(0);
  await expect(
    panel.locator(".mdmark-table-settings-grip").count(),
  ).resolves.toBe(4);
});

// 説明を名前の上へドラッグしている間、説明の行を薄くし、名前の上の境に線を出す（正常系（ReorderDragging））
test("test_reorder_dragging", async () => {
  // 準備・実行
  const page = await open({ id: "reorder-dragging" });
  // 検証
  const item = (column: number) =>
    page.locator(
      `.mdmark-table-settings-item[data-column="${String(column)}"]`,
    );
  await expect(
    item(3).evaluate((el) => el.classList.contains("is-dragging")),
  ).resolves.toBe(true);
  await expect(
    item(0).evaluate((el) => el.classList.contains("is-drop-before")),
  ).resolves.toBe(true);
  const opacity = await item(3).evaluate((el) =>
    Number(getComputedStyle(el).opacity),
  );
  expect(opacity).toBeLessThan(1);
  await expect(
    item(0).evaluate((el) => getComputedStyle(el).boxShadow),
  ).resolves.toContain("inset");
  await expect(
    item(1).evaluate((el) => getComputedStyle(el).boxShadow),
  ).resolves.toBe("none");
});

// 説明・名前・既定・型の順に並べ、説明を隠し、ボタンにバッジ `1` を出す（正常系（Reordered））
test("test_reordered", async () => {
  // 準備・実行
  const page = await open({ id: "reordered" });
  // 検証
  const order = await page
    .locator("#storybook-root tbody tr:first-child td")
    .evaluateAll((cells) =>
      cells.map((cell) => (cell as HTMLElement).dataset["label"]),
    );
  expect(order).toEqual(["説明", "名前", "既定", "型"]);
  await expect(settingsNames(page)).resolves.toEqual([
    "説明",
    "名前",
    "既定",
    "型",
  ]);
  expect((await hiddenCells({ page, column: 0 })).every(Boolean)).toBe(true);
  expect((await hiddenCells({ page, column: 1 })).some(Boolean)).toBe(false);
  await expect(
    page
      .locator("button.mdmark-table-menu .mdmark-table-tool-badge")
      .innerText(),
  ).resolves.toBe("1");
});

// pinMode: through で、2 行の見出しで名前をピン止めした表のパネルを、ピン止めの列・設定の範囲・範囲の外の列に分ける（正常系（ReorderGroups））
test("test_reorder_groups", async () => {
  // 準備・実行
  const page = await open({ id: "reorder-groups" });
  // 検証
  await expect(
    page.locator(".mdmark-table-settings-group").allInnerTexts(),
  ).resolves.toEqual(["ピン止めの列", "設定", "範囲の外の列"]);
  const grip = (column: number) =>
    page.locator(
      `.mdmark-table-settings-item[data-column="${String(column)}"] .mdmark-table-settings-grip`,
    );
  await expect(grip(0).isDisabled()).resolves.toBe(true);
  await expect(grip(4).isDisabled()).resolves.toBe(true);
  await expect(grip(1).isDisabled()).resolves.toBe(false);
  await expect(pinnedColumns(page)).resolves.toEqual([0]);
});

/** 階層の表の行の `data-path` を、表示しているものだけ上から並べて返却する */
const shownTreePaths = (page: Page): Promise<string[]> => {
  return page
    .locator("#storybook-root tr.mdmark-tree-row")
    .evaluateAll((rows) =>
      rows
        .filter((row) => !(row as HTMLElement).hidden)
        .map((row) => (row as HTMLElement).dataset["path"] ?? ""),
    );
};

// 表に無い親を薄い斜体で補い、型のバッジとチップ・必須の *・既定を出す（正常系（Tree））
test("test_tree", async () => {
  // 準備・実行
  const page = await open({ id: "tree" });
  // 検証
  await expect(shownTreePaths(page)).resolves.toEqual([
    "features",
    "features.table",
    "features.html",
    "aliases[]",
    "aliases[].id",
    "aliases[].metadata",
    "aliases[].metadata.alias_type",
    "aliases[].metadata.alias_type.type",
  ]);
  const virtual = page.locator(
    'tr.mdmark-tree-row.is-virtual[data-path="features"] .mdmark-tree-name',
  );
  await expect(
    virtual.evaluate((el) => getComputedStyle(el).fontStyle),
  ).resolves.toBe("italic");
  const real = page.locator(
    'tr.mdmark-tree-row[data-path="features.table"] .mdmark-tree-name',
  );
  await expect(
    real.evaluate((el) => getComputedStyle(el).fontStyle),
  ).resolves.toBe("normal");
  await expect(
    page.locator('.mdmark-type-badge[data-type="bool"]').count(),
  ).resolves.toBe(2);
  await expect(page.locator(".mdmark-type-chip").count()).resolves.toBe(2);
  await expect(page.locator(".mdmark-tree-required").count()).resolves.toBe(1);
  await expect(page.locator(".mdmark-tree-default").innerText()).resolves.toBe(
    "true",
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// aliases[] を畳むと、ボタンが閉じた向きになり子孫を隠す（正常系（TreeFolded））
test("test_tree_folded", async () => {
  // 準備・実行
  const page = await open({ id: "tree-folded" });
  // 検証
  await expect(shownTreePaths(page)).resolves.toEqual([
    "features",
    "features.table",
    "features.html",
    "aliases[]",
  ]);
  await expect(
    page
      .locator('tr[data-path="aliases[]"] button.mdmark-tree-toggle')
      .getAttribute("aria-expanded"),
  ).resolves.toBe("false");
});

// キーの列を id で絞り込むと、aliases[] と aliases[].id だけを出し、id に色を付ける（正常系（TreeFiltered））
test("test_tree_filtered", async () => {
  // 準備・実行
  const page = await open({ id: "tree-filtered" });
  // 検証
  await expect(shownTreePaths(page)).resolves.toEqual([
    "aliases[]",
    "aliases[].id",
  ]);
  const hit = page.locator("mark.mdmark-tree-hit");
  await expect(hit.innerText()).resolves.toBe("id");
  const color = await hit.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  expect(color).not.toBe("rgba(0, 0, 0, 0)");
});

// features.html の行を選ぶと、同じ親の範囲の縦線を濃くする（正常系（TreeSelected））
test("test_tree_selected", async () => {
  // 準備・実行
  const page = await open({ id: "tree-selected" });
  // 検証
  await expect(
    page.locator('tr[data-path="features.html"]').getAttribute("aria-selected"),
  ).resolves.toBe("true");
  const active = await page
    .locator("tr.mdmark-tree-row")
    .evaluateAll((rows) =>
      rows
        .filter((row) =>
          row
            .querySelector(".mdmark-tree-guide")
            ?.classList.contains("is-active"),
        )
        .map((row) => (row as HTMLElement).dataset["path"]),
    );
  expect(active).toEqual(["features.table", "features.html"]);
  const [activeColor, otherColor] = await page.evaluate(() =>
    [
      ".mdmark-tree-guide.is-active",
      'tr[data-path="aliases[].id"] .mdmark-tree-guide',
    ].map((selector) => {
      const guide = document.querySelector(selector);
      return guide ? getComputedStyle(guide).borderLeftColor : "";
    }),
  );
  expect(activeColor).not.toBe("");
  expect(activeColor).not.toBe(otherColor);
});

// 見本を結んだ表で選んだパスの行に、開いているタブの見本で色を付ける（正常系（TreeExample））
test("test_tree_example", async () => {
  // 準備・実行
  const page = await open({ id: "tree-example" });
  // 検証
  const linked = page.locator(
    '.mdmark-tree-example [role="tabpanel"]:not([hidden]) .mdmark-yaml-line.is-linked',
  );
  await expect(linked.count()).resolves.toBe(1);
  await expect(linked.getAttribute("data-path")).resolves.toBe(
    "aliases[].metadata.alias_type.type",
  );
  await expect(
    page
      .locator('.mdmark-tree-example [role="tab"][aria-selected="true"]')
      .innerText(),
  ).resolves.toContain("エイリアス");
});

// 選んだキーが開いているタブの見本に無いときは、見本に色を付けない（正常系（TreeExampleMissing））
test("test_tree_example_missing", async () => {
  // 準備・実行
  const page = await open({ id: "tree-example-missing" });
  // 検証
  await expect(
    page.locator(".mdmark-tree-example .mdmark-yaml-line.is-linked").count(),
  ).resolves.toBe(0);
  await expect(
    page
      .locator('.mdmark-tree-example [role="tab"][aria-selected="true"]')
      .innerText(),
  ).resolves.toContain("最小");
});

// 見本を隠すと、ボタンの文言が `見本を表示` で `aria-expanded="false"`（正常系（TreeExampleHidden））
test("test_tree_example_hidden", async () => {
  // 準備・実行
  const page = await open({ id: "tree-example-hidden" });
  // 検証
  const toggle = page.locator("button.mdmark-tree-example-toggle");
  await expect(toggle.innerText()).resolves.toContain("見本を表示");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(page.locator(".mdmark-tree-example").isVisible()).resolves.toBe(
    false,
  );
});

/** 表のメニューのボタンの見えている文字（スクリーンリーダー向けの文字とバッジを除く）と、幅・高さ */
const toolBoxes = (page: Page) => {
  return page
    .locator("#storybook-root button.mdmark-table-menu")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const copy = button.cloneNode(true) as HTMLElement;
        for (const hidden of copy.querySelectorAll(
          ".mdmark-visually-hidden, .mdmark-table-tool-badge",
        )) {
          hidden.remove();
        }
        const rect = button.getBoundingClientRect();
        return {
          text: copy.textContent.trim(),
          width: rect.width,
          height: rect.height,
          title: button.getAttribute("title"),
          name: button.getAttribute("aria-label") ?? button.textContent,
        };
      }),
    );
};

// 表のメニューのボタンはアイコンだけで、隠した列の数のバッジを持つ（正常系（ColumnsButtonA））
test("test_columns_button_a", async () => {
  // 準備・実行
  const page = await open({ id: "columns-button-a" });
  // 検証
  const tools = await toolBoxes(page);
  expect(tools).toHaveLength(1);
  const [button] = tools;
  expect(button?.text).toBe("");
  expect(
    Math.abs((button?.width ?? 0) - (button?.height ?? 0)),
  ).toBeLessThanOrEqual(1);
  expect(button?.title).toBe("表のメニュー");
  expect(button?.name).toBe("表のメニュー・1 列を非表示（3 / 3 件）");
  await expect(
    page
      .locator("button.mdmark-table-menu .mdmark-table-tool-badge")
      .innerText(),
  ).resolves.toBe("1");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** ページに読み込んだ axe-core の、使用する関数だけの型 */
type Axe = {
  run: (...args: [context: Element, options: object]) => Promise<{
    violations: Array<{
      nodes: Array<{ target: string[]; failureSummary?: string }>;
    }>;
  }>;
};

/** ページに axe-core を読み込み、表（`.mdmark-table`）の中の、指定したルールの違反の要素（`target` のセレクタ）を返却する */
const tableAxeViolations = async ({
  page,
  rule,
}: {
  page: Page;
  rule: string;
}): Promise<string[]> => {
  const path = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  await page.addScriptTag({ path });
  return page.evaluate(async (ruleId) => {
    const axe: unknown = Reflect.get(window, "axe");
    const isAxe = (value: unknown): value is Axe =>
      typeof value === "object" &&
      value !== null &&
      typeof Reflect.get(value, "run") === "function";
    if (!isAxe(axe)) throw new Error("axe-core が読み込まれていない");
    const table = document.querySelector("#storybook-root .mdmark-table");
    if (!table) throw new Error("表が無い");
    const result = await axe.run(table, {
      runOnly: { type: "rule", values: [ruleId] },
    });
    return result.violations.flatMap((violation) =>
      violation.nodes.map((node) => node.target.join(" ")),
    );
  }, rule);
};

/** 表の列ごとの見出しのセルとつまみの状態を返却する */
const resizeHandles = (
  page: Page,
): Promise<
  Array<{
    label: string | null;
    role: string | null;
    values: Record<string, string | null>;
    cursor: string;
    lineOpacity: number;
    dragging: boolean;
    resized: boolean;
    width: number;
  }>
> => {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("#storybook-root thead th")].map(
      (head) => {
        const handle = head.querySelector<HTMLElement>(
          ":scope > .mdmark-col-resize",
        );
        return {
          label: handle?.getAttribute("aria-label") ?? null,
          role: handle?.getAttribute("role") ?? null,
          values: Object.fromEntries(
            [
              "aria-valuenow",
              "aria-valuetext",
              "aria-valuemin",
              "aria-valuemax",
            ].map((name) => [name, handle?.getAttribute(name) ?? null]),
          ),
          cursor: handle ? getComputedStyle(handle).cursor : "",
          lineOpacity: handle
            ? Number(getComputedStyle(handle, "::after").opacity)
            : -1,
          dragging: handle?.classList.contains("is-dragging") ?? false,
          resized: head.classList.contains("is-resized"),
          width: head.getBoundingClientRect().width,
        };
      },
    ),
  );
};

// resize の表の最下段の各列の見出しの右端に、線を出していないつまみがあり、操作を付けない描画でも値の属性を持ち、axe-core の aria-required-attr が出ない（正常系（Resizable））
test("test_resizable", async () => {
  // 準備・実行
  const page = await open({ id: "resizable" });
  // 検証
  const handles = await resizeHandles(page);
  expect(handles.map((handle) => handle.label)).toEqual([
    "「名前」の列の幅",
    "「説明」の列の幅",
    "「更新日」の列の幅",
  ]);
  for (const handle of handles) {
    expect(handle.role).toBe("separator");
    expect(handle.cursor).toBe("col-resize");
    expect(handle.lineOpacity).toBe(0);
    // widths の無い列は、幅が決まる前の値（0 と「自動」）を持つ
    expect(handle.values).toEqual({
      "aria-valuenow": "0",
      "aria-valuetext": "自動",
      "aria-valuemin": "0",
      "aria-valuemax": "0",
    });
  }
  await expect(
    tableAxeViolations({ page, rule: "aria-required-attr" }),
  ).resolves.toEqual([]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// ドラッグしている列のつまみだけが線を出したままにする（正常系（ResizeDragging））
test("test_resize_dragging", async () => {
  // 準備・実行
  const page = await open({ id: "resize-dragging" });
  // 検証
  const handles = await resizeHandles(page);
  expect(handles.map((handle) => handle.dragging)).toEqual([
    true,
    false,
    false,
  ]);
  expect(handles[0]?.lineOpacity).toBe(1);
  expect(handles[1]?.lineOpacity).toBe(0);
});

// 名前の列だけが指定した幅を持つ（正常系（ColumnResized））
test("test_column_resized", async () => {
  // 準備・実行
  const page = await open({ id: "column-resized" });
  // 検証
  const handles = await resizeHandles(page);
  expect(handles.map((handle) => handle.resized)).toEqual([true, false, false]);
  expect(handles[0]?.width).toBeGreaterThanOrEqual(200);
});

// 一番長い行の幅より狭い幅を指定した wide= の列は、一番長い行の幅より狭くならず、折り返さず、隣の列に重ならない（正常系（WideResized））
test("test_wide_resized", async () => {
  // 準備・実行
  const page = await open({ id: "wide-resized" });
  // 検証
  const cells = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "#storybook-root tbody td:nth-child(2)",
      ),
    ].map((cell) => ({
      classes: [...cell.classList],
      whiteSpace: getComputedStyle(cell).whiteSpace,
      lines: Math.round(
        (cell.getBoundingClientRect().height -
          Number.parseFloat(getComputedStyle(cell).paddingTop) -
          Number.parseFloat(getComputedStyle(cell).paddingBottom)) /
          Number.parseFloat(getComputedStyle(cell).lineHeight),
      ),
      overflows: cell.scrollWidth > cell.clientWidth,
      width: cell.offsetWidth,
    })),
  );
  expect(cells[0]?.classes).toEqual(
    arrayContaining(["mdmark-wide", "is-resized"]),
  );
  expect(cells[0]?.whiteSpace).toBe("nowrap");
  expect(cells[0]?.lines).toBe(1);
  expect(cells.some((cell) => cell.overflows)).toBe(false);
  expect(cells[0]?.width).toBeGreaterThan(110);
});

/** preview が表のメニューのボタンの位置（囲む要素の `--mdmark-table-menu-end`）を入れるまで待つ */
const waitForMenuPlaced = async (page: Page): Promise<void> => {
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLElement>(".mdmark-table")].some(
      (wrapper) => wrapper.style.getPropertyValue("--mdmark-table-menu-end"),
    ),
  );
};

/** 要素の矩形（無ければ例外） */
const boxOf = async (
  locator: Locator,
): Promise<{
  x: number;
  y: number;
  width: number;
  height: number;
}> => {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("矩形が無い");
  }
  return box;
};

/** 2 つの矩形が重なるか */
const boxesOverlap = ({
  a,
  b,
}: {
  a: { x: number; y: number; width: number; height: number };
  b: { x: number; y: number; width: number; height: number };
}): boolean => {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
};

// 見出し行の右上の表のメニューを開くと、件数と「テーブル設定」「集計」「表をコピー」の項目を並べ、ボタンは最後の列のつまみの左にある（正常系（TableMenuOpen））
test("test_table_menu_open", async () => {
  // 準備・実行: 表がはみ出さない幅で開く（はみ出す表は TableMenuOverflow）
  const page = await holder.openStory({
    id: "parts-table--table-menu-open",
    viewport: {
      width: 800,
      height: 600,
    },
  });
  await waitForMenuPlaced(page);
  // 検証: メニューの中身
  const menu = page.locator(".mdmark-table-menu-panel:not([hidden])");
  await expect(menu.count()).resolves.toBe(1);
  await expect(menu.locator(".mdmark-table-count").innerText()).resolves.toBe(
    "3 / 3 件を表示",
  );
  await expect(
    menu.locator("button.mdmark-table-menu-item").allInnerTexts(),
  ).resolves.toEqual(["テーブル設定", "集計", "表をコピー"]);
  // 検証: ボタンは最後の列のつまみの左にあり、見出しのボタンとつまみに重ならない
  const button = await boxOf(page.locator("button.mdmark-table-menu"));
  const lastHead = page.locator("#storybook-root thead th").last();
  const grip = await boxOf(lastHead.locator(".mdmark-col-resize"));
  expect(button.x + button.width).toBeLessThanOrEqual(grip.x + 1);
  for (const other of await lastHead
    .locator(".mdmark-sort, .mdmark-filter, .mdmark-pin")
    .all()) {
    if (await other.isVisible()) {
      expect(boxesOverlap({ a: button, b: await boxOf(other) })).toBe(false);
    }
  }
  // 検証: メニューはボタンの下に右端をそろえて開く
  const menuBox = await boxOf(menu);
  expect(
    Math.abs(menuBox.x + menuBox.width - (button.x + button.width)),
  ).toBeLessThanOrEqual(1);
  expect(Math.abs(menuBox.y - (button.y + button.height))).toBeLessThanOrEqual(
    4,
  );
});

// 件数だけの表のメニューは件数の文字だけを持ち、メニューそのものがフォーカスを受ける（正常系（TableMenuCountOnly））
test("test_table_menu_count_only", async () => {
  // 準備・実行
  const page = await open({ id: "table-menu-count-only" });
  // 検証
  const menu = page.locator(".mdmark-table-menu-panel:not([hidden])");
  await expect(menu.innerText()).resolves.toBe("3 / 3 件を表示");
  await expect(menu.getAttribute("tabindex")).resolves.toBe("-1");
  await expect(
    menu.locator("button.mdmark-table-menu-item").count(),
  ).resolves.toBe(0);
});

/** 表の右に幅 32px の場所があり、表のメニューのボタンが見出し行の高さでその中にあって、見えている見出しの中身に重ならないことを確かめる */
const expectMenuBesideTable = async (page: Page): Promise<void> => {
  const button = await boxOf(page.locator("button.mdmark-table-menu"));
  const wrapper = await boxOf(page.locator(".mdmark-table"));
  const scroller = await boxOf(page.locator(".mdmark-table-scroll"));
  const head = await boxOf(page.locator("#storybook-root thead tr"));
  expect(wrapper.width - scroller.width).toBeCloseTo(32, 0);
  expect(
    Math.abs(button.x - (scroller.x + scroller.width)),
  ).toBeLessThanOrEqual(1);
  expect(button.x + button.width).toBeLessThanOrEqual(
    wrapper.x + wrapper.width + 1,
  );
  // 上端は表の上の枠線（1px）から、下端は見出し行の下線まで
  expect(Math.abs(button.y - (head.y - 1))).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(button.y + button.height - (head.y + head.height)),
  ).toBeLessThanOrEqual(0.5);
  for (const part of await page
    .locator(
      "#storybook-root thead :is(.mdmark-sort, .mdmark-filter, .mdmark-pin, .mdmark-col-resize)",
    )
    .all()) {
    const box = await part.boundingBox();
    if (!box) continue;
    const left = Math.max(box.x, scroller.x);
    const right = Math.min(box.x + box.width, scroller.x + scroller.width);
    if (right > left)
      expect(
        boxesOverlap({
          a: button,
          b: { ...box, x: left, width: right - left },
        }),
      ).toBe(false);
  }
};

// はみ出す表のメニューのボタンは、表の右に取った場所にあり、表を横にスクロールしても見出しに重ならずに残る（正常系（TableMenuOverflow））
test("test_table_menu_overflow", async () => {
  // 準備・実行
  const page = await open({ id: "table-menu-overflow" });
  await waitForMenuPlaced(page);
  const button = page.locator("button.mdmark-table-menu");
  const scroller = page.locator(".mdmark-table-scroll");
  // 検証
  await expect(
    button.evaluate((element) =>
      Boolean(element.closest(".mdmark-table-scroll")),
    ),
  ).resolves.toBe(false);
  await expect(
    scroller.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).resolves.toBe(true);
  const before = await boxOf(button);
  await expectMenuBesideTable(page);
  // 実行: 表を右端まで横にスクロールする
  await scroller.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  // 検証: ボタンは、表の右の幅 32px の場所の同じ位置に、見出し行の高さで残って押せる
  const after = await boxOf(button);
  expect(after).toEqual(before);
  await expectMenuBesideTable(page);
  await expect(
    button.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return element.contains(
        document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        ),
      );
    }),
  ).resolves.toBe(true);
});

// 空白を持たない行内のコードの列と区切りの無い英数字の列は、一番長い行の幅以上で描き、セルの中身が隣の列に重ならず、表の中で横にスクロールする（正常系（LongCodeCells））
test("test_long_code_cells", async () => {
  // 準備・実行
  const page = await open({ id: "long-code-cells" });
  // 検証: どのセルも中身がはみ出さず、コード・ID の列は一番長い行の幅以上
  const result = await page.evaluate(() => {
    const cells = [
      ...document.querySelectorAll<HTMLElement>(
        "#storybook-root th, #storybook-root td",
      ),
    ];
    const heads = [
      ...document.querySelectorAll<HTMLElement>("#storybook-root thead th"),
    ];
    const contentWidth = (cell: HTMLElement): number => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const style = getComputedStyle(cell);
      return (
        range.getBoundingClientRect().width +
        Number.parseFloat(style.paddingLeft) +
        Number.parseFloat(style.paddingRight)
      );
    };
    const narrower = [1, 2].flatMap((column) =>
      [
        ...document.querySelectorAll<HTMLElement>(
          `#storybook-root tbody td:nth-child(${String(column + 1)})`,
        ),
      ]
        .filter(
          (cell) =>
            (heads[column]?.offsetWidth ?? 0) < Math.floor(contentWidth(cell)),
        )
        .map((cell) => cell.textContent),
    );
    const scroller = document.querySelector<HTMLElement>(
      "#storybook-root .mdmark-table-scroll",
    );
    return {
      overflowing: cells
        .filter((cell) => cell.scrollWidth > cell.clientWidth)
        .map((cell) => cell.textContent),
      narrower,
      scrolls: (scroller?.scrollWidth ?? 0) > (scroller?.clientWidth ?? 0),
    };
  });
  expect(result).toEqual({ overflowing: [], narrower: [], scrolls: true });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 本文の行（一致なしの行を除く） */
const bodyRowLocator = (page: Page): Locator => {
  return page.locator("#storybook-root tbody tr:not(.mdmark-table-empty)");
};

// 行ごとの指定を持つ表で開く（正常系（RowOptions））
test("test_row_options", async () => {
  // 準備・実行
  const page = await open({ id: "row-options" });
  // 検証
  const rows = await bodyRowLocator(page).evaluateAll((items) =>
    items.map((row) => ({
      classes: [...row.classList].filter((name) => name.startsWith("is-")),
      ownerEditable: row.children[2]?.classList.contains(
        "mdmark-cell-editable",
      ),
      ownerClasses: [...(row.children[2]?.classList ?? [])].filter((name) =>
        name.startsWith("is-"),
      ),
      ownerDecoration: row.children[2]
        ? getComputedStyle(row.children[2]).textDecorationLine
        : "",
    })),
  );
  expect(rows[1]?.ownerEditable).toBe(false);
  expect(rows[1]?.ownerDecoration).toBe("none");
  expect(rows[0]?.ownerEditable).toBe(true);
  expect(rows[2]?.classes).toEqual(["is-withdrawn"]);
  expect(rows[3]?.ownerClasses).toEqual(["is-dirty"]);
  expect(rows.filter((row) => row.classes.length > 0)).toHaveLength(1);
});

// 2 行目が選択中の表で開く（正常系（RowSelected））
test("test_row_selected", async () => {
  // 準備・実行
  const page = await open({ id: "row-selected" });
  // 検証
  const rows = await bodyRowLocator(page).evaluateAll((items) =>
    items.map((row) => ({
      selected: row.getAttribute("aria-selected"),
      background: row.children[1]
        ? getComputedStyle(row.children[1]).backgroundColor
        : "",
    })),
  );
  expect(rows.map((row) => row.selected)).toEqual([null, "true", null]);
  expect(rows[1]?.background).not.toBe(rows[0]?.background);
});

/** 行の追加の入力行の見えるラベルと値 */
const addFields = (
  page: Page,
): Promise<Array<{ label: string; value: string }>> => {
  return page.locator("label.mdmark-table-add-label").evaluateAll((labels) =>
    labels.map((label) => ({
      label: label.childNodes[0]?.textContent?.trim() ?? "",
      value: label.querySelector("input")?.value ?? "",
    })),
  );
};

// 行の追加の入力行を開いた表で開く（正常系（AddInput））
test("test_add_input", async () => {
  // 準備・実行
  const page = await open({ id: "add-input" });
  // 検証
  await expect(addFields(page)).resolves.toEqual([
    { label: "行のキー", value: "t-6" },
    { label: "タイトル", value: "列の幅を見積もる" },
    { label: "状態", value: "未着手" },
    { label: "担当", value: "田中" },
    { label: "更新日", value: "" },
  ]);
  await expect(
    page.locator(".mdmark-table-add-actions button").allInnerTexts(),
  ).resolves.toEqual(["キャンセル", "追加"]);
  await expect(page.locator(".mdmark-table-add-button").count()).resolves.toBe(
    0,
  );
  await expect(page.locator(".mdmark-table-add-error").count()).resolves.toBe(
    0,
  );
});

/** 行のキーの入力欄の `aria-invalid` と、`aria-describedby` が指す誤りの文言 */
const keyError = (
  page: Page,
): Promise<{ invalid: string | null; message: string }> => {
  return page.locator(".mdmark-table-add-key").evaluate((input) => {
    const id = input.getAttribute("aria-describedby") ?? "";
    return {
      invalid: input.getAttribute("aria-invalid"),
      message: (id && document.getElementById(id)?.textContent) || "",
    };
  });
};

// 既にある行のキーで追加を押した表で開く（異常系（AddInputDuplicateKey））
test("test_add_input_duplicate_key", async () => {
  // 準備・実行
  const page = await open({ id: "add-input-duplicate-key" });
  // 検証
  await expect(keyError(page)).resolves.toEqual({
    invalid: "true",
    message:
      "行のキー t-2 は既にあるため追加できませんでした。別のキーを入力してください。",
  });
  await expect(addFields(page)).resolves.toContainEqual({
    label: "タイトル",
    value: "列の幅を見積もる",
  });
  await expect(
    page.locator(".mdmark-table-add-key").inputValue(),
  ).resolves.toBe("t-2");
});

// 行のキーを空のまま追加を押した表で開く（異常系（AddInputEmptyKey））
test("test_add_input_empty_key", async () => {
  // 準備・実行
  const page = await open({ id: "add-input-empty-key" });
  // 検証
  await expect(keyError(page)).resolves.toEqual({
    invalid: "true",
    message:
      "行のキーが空のため追加できませんでした。行のキーを入力してください。",
  });
});

// 値の配列のタグの列を全てを含むで絞った表で開く（正常系（ArrayValues））
test("test_array_values", async () => {
  // 準備・実行
  const page = await open({ id: "array-values" });
  // 検証
  const chips = await bodyRowLocator(page).evaluateAll((rows) =>
    rows.map(
      (row) =>
        row.children[4]?.querySelectorAll("span.mdmark-cell-chip").length,
    ),
  );
  expect(chips).toEqual([2, 1, 1, 0, 3]);
  const shownTitles = await bodyRowLocator(page).evaluateAll((rows) =>
    rows
      .filter((row) => !(row as HTMLElement).hidden)
      .map((row) => row.children[0]?.textContent.trim()),
  );
  expect(shownTitles).toEqual(["設計", "行を押す"]);
  const drawer = page.locator(".mdmark-filter-drawer:not([hidden])");
  await expect(
    drawer
      .locator(".mdmark-filter-options input[type=checkbox]")
      .evaluateAll((inputs) =>
        inputs.map((input) => ({
          value: (input as HTMLInputElement).value,
          checked: (input as HTMLInputElement).checked,
        })),
      ),
  ).resolves.toEqual([
    { value: "設計", checked: true },
    { value: "表", checked: true },
    { value: "図", checked: false },
  ]);
  await expect(
    drawer
      .locator('.mdmark-filter-match-button[data-match="all"]')
      .getAttribute("aria-pressed"),
  ).resolves.toBe("true");
});

// チップの代わりに使用する側の中身を描いたタグの列を、行の値で全てを含むで絞った表で開く（正常系（ArrayValuesRendered））
test("test_array_values_rendered", async () => {
  // 準備・実行
  const page = await open({ id: "array-values-rendered" });
  // 検証
  const cells = await bodyRowLocator(page).evaluateAll((rows) =>
    rows.map((row) => ({
      chips: row.children[4]?.querySelectorAll("span.mdmark-cell-chip").length,
      values: row.children[4]?.getAttribute("data-values") ?? undefined,
    })),
  );
  expect(cells.map((cell) => cell.chips)).toEqual([0, 0, 0, 0, 0]);
  expect(
    cells.map((cell): unknown => JSON.parse(cell.values ?? "null")),
  ).toEqual([["設計", "表"], ["表"], ["設計"], [], ["設計", "表", "図"]]);
  const shownTitles = await bodyRowLocator(page).evaluateAll((rows) =>
    rows
      .filter((row) => !(row as HTMLElement).hidden)
      .map((row) => row.children[0]?.textContent.trim()),
  );
  expect(shownTitles).toEqual(["設計", "行を押す"]);
  await expect(
    page
      .locator(
        ".mdmark-filter-drawer:not([hidden]) .mdmark-filter-options input[type=checkbox]",
      )
      .evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
      ),
  ).resolves.toEqual(["設計", "表", "図"]);
});

// 状態の列に options を持つ表で、状態の絞り込みのドロワーを開く（正常系（FilterOptionsOrder））
test("test_filter_options_order", async () => {
  // 準備・実行
  const page = await open({ id: "filter-options-order" });
  // 検証
  await expect(
    page
      .locator(
        ".mdmark-filter-drawer:not([hidden]) .mdmark-filter-options input[type=checkbox]",
      )
      .evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
      ),
  ).resolves.toEqual(["未着手", "進行中", "完了", "archived", "blocked"]);
});

// セルが入力欄・選択欄の列で、見積もった幅の表で開く（正常系（InputCells））
test("test_input_cells", async () => {
  // 準備・実行
  const page = await open({ id: "input-cells" });
  // 検証
  const controls = await page
    .locator("#storybook-root tbody td :is(input, select)")
    .evaluateAll((items) =>
      items.map((control) => {
        const cell = control.closest("td");
        const box = control.getBoundingClientRect();
        const cellBox = cell?.getBoundingClientRect();
        const padding = cell
          ? Number.parseFloat(getComputedStyle(cell).paddingLeft) +
            Number.parseFloat(getComputedStyle(cell).paddingRight)
          : 0;
        return {
          fits: cellBox ? box.right <= cellBox.right + 1 : false,
          fills: cellBox ? box.width >= cellBox.width - padding - 2 : false,
          clipped:
            control instanceof HTMLSelectElement
              ? control.scrollWidth > control.clientWidth + 1
              : false,
        };
      }),
    );
  expect(controls).toHaveLength(4);
  for (const control of controls) {
    expect(control).toEqual({ fits: true, fills: true, clipped: false });
  }
  await expect(
    page.locator("#storybook-root tbody td input").first().inputValue(),
  ).resolves.toBe("表示");
});

/** 画面に出している最下段の見出しの文字（`hidden` と `display: none` を除く） */
const visibleHeadTexts = (page: Page): Promise<string[]> => {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "#storybook-root thead tr:last-child th",
      ),
    ]
      .filter(
        (head) => !head.hidden && getComputedStyle(head).display !== "none",
      )
      .map((head) => head.textContent.trim()),
  );
};

// 狭い幅で担当と更新日の列を隠し、タイトルと状態の 2 列が幅に収まる（正常系（NarrowHidden））
test("test_narrow_hidden", async () => {
  // 準備・実行
  const page = await open({
    id: "narrow-hidden",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  await expect(visibleHeadTexts(page)).resolves.toEqual(["タイトル", "状態"]);
  const shownCells = await bodyRowLocator(page).evaluateAll((rows) =>
    rows.map(
      (row) =>
        [...row.children].filter(
          (cell) => getComputedStyle(cell).display !== "none",
        ).length,
    ),
  );
  expect(shownCells).toEqual([2, 2]);
  await expect(pageOverflows(page)).resolves.toBe(false);
  await expect(
    page.locator("button.mdmark-table-menu").getAttribute("aria-label"),
  ).resolves.not.toContain("非表示");
  await expect(
    page.locator(".mdmark-table-menu .mdmark-table-tool-badge").isHidden(),
  ).resolves.toBe(true);
});

// テーブル設定のパネルで、狭い幅で隠した列の目のアイコンを押せなくし、案内を別の行に出す（正常系（NarrowHiddenSettingsOpen））
test("test_narrow_hidden_settings_open", async () => {
  // 準備・実行
  const page = await open({ id: "narrow-hidden-settings-open" });
  // 検証
  const items = page.locator(".mdmark-table-settings-item");
  await expect(
    items.evaluateAll((list) =>
      list.map((item) => (item as HTMLElement).dataset["column"]),
    ),
  ).resolves.toEqual(["0", "1", "2", "3"]);
  const eyes = await page
    .locator(".mdmark-table-settings-eye")
    .evaluateAll((list) =>
      list.map((eye) => ({
        disabled: (eye as HTMLButtonElement).disabled,
        label: eye.getAttribute("aria-label"),
      })),
    );
  expect(eyes.slice(2)).toEqual([
    { disabled: true, label: "「担当」は幅が狭いため隠れています" },
    { disabled: true, label: "「更新日」は幅が狭いため隠れています" },
  ]);
  expect(eyes[1]).toEqual({ disabled: false, label: "「状態」を隠す" });
  const note = page.locator(".mdmark-table-settings-note");
  await expect(note.textContent()).resolves.toContain("先頭の列は隠せません");
  const narrowNote = note.locator(".mdmark-table-settings-narrow-note");
  await expect(narrowNote.textContent()).resolves.toBe(
    "幅が狭いため隠れている列は、表示を切り替えられません",
  );
  await expect(
    narrowNote.evaluate((el) => getComputedStyle(el).display),
  ).resolves.toBe("block");
});

// 全ての列を上揃えにし、長いタイトルが折り返しても他の列の中身が行の上端に並ぶ（正常系（CellsTop））
test("test_cells_top", async () => {
  // 準備・実行
  const page = await open({ id: "cells-top" });
  // 検証
  const tops = await bodyRowLocator(page)
    .nth(1)
    .evaluate((row) =>
      [...row.children].map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getBoundingClientRect().top;
      }),
    );
  for (const value of tops.slice(1)) {
    expect(Math.abs(value - (tops[0] ?? 0))).toBeLessThanOrEqual(1);
  }
  await expect(
    page
      .locator("#storybook-root thead th")
      .first()
      .evaluate((el) => el.classList.contains("mdmark-cell-top")),
  ).resolves.toBe(false);
});

/** 要素ごとに、自身から祖先へたどって最初に背景を塗る要素の背景（色と画像）。透明な要素は後ろの塗りを見せるため、見えている塗りを返却する */
const paintedBackgrounds = ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<Array<{ color: string; image: string }>> => {
  return page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      for (
        let node: Element | null = element;
        node;
        node = node.parentElement
      ) {
        const style = getComputedStyle(node);
        const transparent =
          style.backgroundColor === "transparent" ||
          /(rgba\([^)]*,\s*0\)|\/\s*0\))$/.test(style.backgroundColor);
        if (!transparent || style.backgroundImage !== "none") {
          // 相対色で求めた色（`color(srgb r g b)`）は `rgb(R, G, B)` にそろえる
          const srgb =
            /^color\(srgb ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)\)$/.exec(
              style.backgroundColor,
            );
          const color = srgb
            ? `rgb(${srgb
                .slice(1)
                .map((value) => Math.round(Number(value) * 255))
                .join(", ")})`
            : style.backgroundColor;
          return { color, image: style.backgroundImage };
        }
      }
      return { color: "transparent", image: "none" };
    }),
  );
};

/** 本文の行のセル・ピン止めした列・開いた浮く部品に見えている塗りが、縞模様でない不透明な色か */
const expectOpaque = async ({
  page,
  floating,
}: {
  page: Page;
  floating: string;
}): Promise<void> => {
  for (const selector of [
    "#storybook-root tbody td",
    "#storybook-root tbody .is-pinned-col",
    floating,
  ]) {
    const painted = await paintedBackgrounds({ page, selector });
    expect(painted.length, selector).toBeGreaterThan(0);
    for (const paint of painted) {
      expect(paint, selector).toEqual({
        color: textMatching(/^rgb\(/),
        image: "none",
      });
    }
  }
};

// --mdmark-color-bg を透明にした表でテーブル設定を開く（正常系（TransparentPageBg））
test("test_transparent_page_bg", async () => {
  // 準備・実行
  const page = await open({ id: "transparent-page-bg" });
  // 検証
  await expectOpaque({
    page,
    floating: ".mdmark-table-settings:not([hidden])",
  });
});

// --mdmark-color-bg を透明にした表で表のメニューを開く（正常系（TransparentPageBgMenu））
test("test_transparent_page_bg_menu", async () => {
  // 準備・実行
  const page = await open({ id: "transparent-page-bg-menu" });
  // 検証
  await expectOpaque({
    page,
    floating: ".mdmark-table-menu-panel:not([hidden])",
  });
});

// --mdmark-color-bg を透明にした表で絞り込みのドロワーを開く（正常系（TransparentPageBgFilter））
test("test_transparent_page_bg_filter", async () => {
  // 準備・実行
  const page = await open({ id: "transparent-page-bg-filter" });
  // 検証
  await expectOpaque({ page, floating: ".mdmark-filter-drawer:not([hidden])" });
});

// ピン止めした列を持つ表を横にスクロールし、用語の下線をピン止めした列の後ろへ回す（正常系（PinnedOverTerms））
test("test_pinned_over_terms", async () => {
  // 準備・実行
  const page = await open({ id: "pinned-over-terms" });
  await page.waitForFunction(
    () => (document.querySelector(".mdmark-table-scroll")?.scrollLeft ?? 0) > 0,
  );
  // 検証: ピン止めした列の範囲の点は、全てピン止めした列のセルの中を指す
  const result = await page.evaluate(() => {
    const pinned = document.querySelector<HTMLElement>(
      "#storybook-root tbody .is-pinned-col",
    );
    const terms = [...document.querySelectorAll(".mdmark-term-wrap")];
    if (!pinned) {
      return {
        terms: terms.length,
        behind: false,
        covered: [] satisfies boolean[],
      };
    }
    const box = pinned.getBoundingClientRect();
    const behind = terms.some(
      (term) => term.getBoundingClientRect().left < box.right,
    );
    const covered: boolean[] = [];
    for (const ratio of [0.1, 0.5, 0.9]) {
      for (const yRatio of [0.3, 0.9]) {
        const hit = document.elementFromPoint(
          box.left + box.width * ratio,
          box.top + box.height * yRatio,
        );
        covered.push(hit !== null && pinned.contains(hit));
      }
    }
    return { terms: terms.length, behind, covered };
  });
  expect(result.terms).toBeGreaterThan(0);
  expect(result.behind).toBe(true);
  expect(result.covered.every(Boolean)).toBe(true);
  await expect(
    paintedBackgrounds({
      page,
      selector: "#storybook-root tbody .is-pinned-col",
    }),
  ).resolves.toEqual([{ color: textMatching(/^rgb\(/), image: "none" }]);
});

// 32 文字を超える行内のコードは <wbr> の位置だけで折り返し、区切った部分の中では折り返さず、選んだ文字は元の文字列のまま（正常系（LongCodeWrapped））
test("test_long_code_wrapped", async () => {
  // 準備・実行
  const page = await open({
    id: "long-code-wrapped",
    viewport: { width: 1280, height: 800 },
  });
  // 列の幅を中身から決め終えるまで待つ
  await page.waitForFunction(() =>
    [
      ...document.querySelectorAll<HTMLElement>("#storybook-root thead th"),
    ].some((th) => th.style.getPropertyValue("--mdmark-auto-width") !== ""),
  );
  // 検証
  const result = await page.evaluate(() => {
    const code = document.querySelector<HTMLElement>(
      "#storybook-root td code.mdmark-code-wrap",
    );
    const cell = code?.closest("td");
    if (!code || !cell) {
      throw new Error("折り返す行内のコードが無い");
    }
    const parts = [
      ...code.querySelectorAll<HTMLElement>("span.mdmark-code-wrap-part"),
    ];
    const lineTops = new Set(
      [...code.getClientRects()].map((rect) => Math.round(rect.top)),
    );
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return {
      codeWhiteSpace: getComputedStyle(code).whiteSpace,
      partWhiteSpaces: parts.map((part) => getComputedStyle(part).whiteSpace),
      partLines: parts.map((part) => part.getClientRects().length),
      lines: lineTops.size,
      wbr: code.querySelectorAll("wbr").length,
      overflowing: cell.scrollWidth > cell.clientWidth,
      selected: selection?.toString() ?? "",
    };
  });
  expect(result.codeWhiteSpace).toBe("normal");
  expect(result.partWhiteSpaces).toEqual(["nowrap", "nowrap"]);
  expect(result.partLines).toEqual([1, 1]);
  expect(result.wbr).toBe(1);
  expect(result.lines).toBe(2);
  expect(result.overflowing).toBe(false);
  expect(result.selected).toBe("table.long_column_min_width_em_value");
});

/** 上限まで狭めた列を確認する表の、列ごとの幅・class・中身のはみ出しと行の数、表の見える幅 */
const cappedTable = (page: Page) =>
  page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>(
      "#storybook-root .mdmark-table-scroll",
    );
    const cells = [
      ...document.querySelectorAll<HTMLElement>(
        "#storybook-root tbody tr:first-child td",
      ),
    ];
    const heads = [
      ...document.querySelectorAll<HTMLElement>("#storybook-root thead th"),
    ];
    return {
      clientWidth: scroller?.clientWidth ?? 0,
      scrollWidth: scroller?.scrollWidth ?? 0,
      pins: [
        ...document.querySelectorAll<HTMLElement>(
          "#storybook-root thead .mdmark-pin",
        ),
      ].filter((pin) => pin.getClientRects().length > 0).length,
      columns: cells.map((...[cell, column]) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const lines = new Set(
          [...range.getClientRects()].map((rect) => Math.round(rect.top)),
        );
        return {
          width: heads[column]?.offsetWidth ?? 0,
          capped: [heads[column], cell].every((item) =>
            item?.classList.contains("is-capped"),
          ),
          resized: cell.classList.contains("is-resized"),
          overflows: cell.scrollWidth > cell.clientWidth,
          lines: lines.size,
        };
      }),
    };
  });

/** 画面の幅 390px */
const PHONE = { width: 390, height: 844 };

// 説明・参照先・補足の 3 列を上限の幅まで狭めて折り返し、参照先の URL も隣の列へはみ出さず、表は横にスクロールする（正常系（CappedColumns））
test("test_capped_columns", async () => {
  // 準備・実行
  const page = await open({ id: "capped-columns", viewport: PHONE });
  // 検証
  const table = await cappedTable(page);
  expect(table.columns.map((column) => column.capped)).toEqual([
    false,
    true,
    false,
    true,
    true,
  ]);
  for (const column of table.columns) {
    expect(column.overflows).toBe(false);
    if (column.capped) {
      expect(column.width).toBe(280);
      expect(column.lines).toBeGreaterThan(1);
    } else {
      expect(column.lines).toBe(1);
    }
  }
  expect(table.scrollWidth).toBeGreaterThan(table.clientWidth);
});

// 説明の列を狭めると収まる表は、横にスクロールせず、ピン止めのボタンを出さない（正常系（CappedFits））
test("test_capped_fits", async () => {
  // 準備・実行
  const page = await open({
    id: "capped-fits",
    viewport: { width: 1280, height: 800 },
  });
  // 検証
  const table = await cappedTable(page);
  expect(table.columns.map((column) => column.capped)).toEqual([false, true]);
  expect(table.columns.map((column) => column.width)).toEqual([96, 584]);
  expect(table.columns[1]?.lines).toBeGreaterThan(1);
  expect(table.scrollWidth).toBeLessThanOrEqual(table.clientWidth);
  expect(table.pins).toBe(0);
});

// 狭めた説明の列をつまみで見える幅より広い 480px にしても、折り返しと is-capped を保つ（正常系（CappedWidened））
test("test_capped_widened", async () => {
  // 準備・実行
  const page = await open({ id: "capped-widened", viewport: PHONE });
  // 検証
  const table = await cappedTable(page);
  const widened = table.columns[1];
  expect(widened?.capped).toBe(true);
  expect(widened?.resized).toBe(true);
  expect(widened?.width).toBeGreaterThanOrEqual(480);
  expect(widened?.width).toBeGreaterThan(table.clientWidth);
  expect(widened?.lines).toBeGreaterThan(1);
  expect([3, 4].map((column) => table.columns[column]?.width)).toEqual([
    280, 280,
  ]);
  expect(table.columns.some((column) => column.overflows)).toBe(false);
});

/** 紙の幅（A4 の余白を除いた幅の目安） */
const PAPER = { width: 718, height: 800 };

/** 印刷の媒体にした表のストーリーを開く */
const openPrinted = async ({
  id,
  viewport = PAPER,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  const page = await open({ id, viewport });
  await page.emulateMedia({ media: "print" });
  return page;
};

/** 印刷の表の表示。`cells` は表示しているセルの列名（`::before`）・文字・位置 */
const printedTable = (page: Page) =>
  page.evaluate(() => {
    const table = document.querySelector<HTMLElement>("#storybook-root table");
    const parent = table?.parentElement;
    if (!table || !parent) {
      throw new Error("表が無い");
    }
    const isShown = (element: Element): boolean =>
      element.getClientRects().length > 0;
    return {
      display: getComputedStyle(table).display,
      headShown: isShown(table.querySelector("thead") ?? table),
      heads: [...table.querySelectorAll("thead th")]
        .filter(isShown)
        .map((head) => head.textContent.trim()),
      overflow:
        table.getBoundingClientRect().right -
        parent.getBoundingClientRect().right,
      rows: [...table.querySelectorAll(":is(tbody, tfoot) tr")]
        .filter(isShown)
        .map((row) =>
          [...row.querySelectorAll("th, td")].filter(isShown).map((cell) => {
            const rect = cell.getBoundingClientRect();
            const label = getComputedStyle(cell, "::before").content;
            return {
              label: label === "none" ? "" : label.replaceAll('"', ""),
              text: cell.textContent.trim(),
              top: rect.top,
              left: rect.left,
              bottom: rect.bottom,
              width: rect.width,
              overflows: cell.scrollWidth > cell.clientWidth,
            };
          }),
        ),
    };
  });

/** 行ごとの、列名と文字の組 */
const labeledTexts = (
  table: Awaited<ReturnType<typeof printedTable>>,
): string[][][] =>
  table.rows.map((row) => row.map(({ label, text }) => [label, text]));

// 必要な幅より狭い紙では「列名: 値」を段に並べ、広い紙と画面では表の組みのまま出す（正常系（PrintStacked））
test("test_print_stacked", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-stacked" });
  await waitForAutoWidths(page);
  // 検証
  await expect
    .poll(async () => (await printedTable(page)).display)
    .toBe("block");
  const stacked = await printedTable(page);
  const [first, second] = stacked.rows[0] ?? [];
  expect(stacked.headShown).toBe(false);
  expect(stacked.overflow).toBeLessThanOrEqual(1);
  expect(labeledTexts(stacked)[0]?.slice(0, 2)).toEqual([
    ["拠点", "東京"],
    ["1月", "190"],
  ]);
  expect(second?.top).toBe(first?.top);
  expect(second?.left).toBeGreaterThan(first?.left ?? 0);
  // 実行・検証: 広い紙
  await page.setViewportSize({ width: 960, height: 800 });
  await expect
    .poll(async () => (await printedTable(page)).display)
    .toBe("table");
  expect((await printedTable(page)).headShown).toBe(true);
  // 実行・検証: 画面の媒体
  await page.setViewportSize(PAPER);
  await page.emulateMedia({ media: "screen" });
  const screen = await printedTable(page);
  expect(screen.display).toBe("table");
  expect(screen.headShown).toBe(true);
});

// 収まる表は表の組みのまま、折り返す列のみを 10em 以上の幅で折り返し、つまみの幅を適用しない（正常系（PrintFits））
test("test_print_fits", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-fits" });
  // 検証
  const table = await printedTable(page);
  const cells = table.rows[0] ?? [];
  expect(table.display).toBe("table");
  expect(table.headShown).toBe(true);
  expect(table.overflow).toBeLessThanOrEqual(1);
  expect(cells.map(({ overflows }) => overflows)).toEqual([
    false,
    false,
    false,
    false,
  ]);
  expect(cells[0]?.width).toBeLessThan(200);
  const lines = await page.evaluate(() =>
    [...document.querySelectorAll("#storybook-root tbody td")].map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const tops = [...range.getClientRects()].map(({ top }) =>
        Math.round(top),
      );
      return {
        count: new Set(tops).size,
        em: Number.parseFloat(getComputedStyle(cell).fontSize),
      };
    }),
  );
  expect(lines.slice(0, 2).map(({ count }) => count)).toEqual([1, 1]);
  for (const column of [2, 3]) {
    expect(lines[column]?.count).toBeGreaterThan(1);
    expect(cells[column]?.width).toBeGreaterThanOrEqual(
      (lines[column]?.em ?? 0) * 10,
    );
  }
});

// 行見出し・結合・長文・隠した列・集計・絞り込みを持つ表を段に並べる（正常系（PrintStackedMixed））
test("test_print_stacked_mixed", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-stacked-mixed" });
  await waitForAutoWidths(page);
  await expect
    .poll(async () => (await printedTable(page)).display)
    .toBe("block");
  // 検証
  const table = await printedTable(page);
  expect(table.overflow).toBeLessThanOrEqual(1);
  expect(labeledTexts(table).map((row) => row.map((item) => item[0]))).toEqual([
    ["地域", "支店", "件数", "説明"],
    ["地域", "支店", "件数", "説明"],
    ["", "件数"],
  ]);
  expect(
    labeledTexts(table)
      .slice(0, 2)
      .map((row) => row.slice(0, 3).map((item) => item[1])),
  ).toEqual([
    ["東日本", "札幌", "14"],
    ["東日本", "仙台", "11"],
  ]);
  expect(table.rows[2]?.map(({ text }) => text)).toEqual(["合計", "25"]);
  const [region, , , note] = table.rows[0] ?? [];
  expect(note?.top).toBeGreaterThanOrEqual(region?.bottom ?? 0);
  expect(note?.width).toBeGreaterThan((region?.width ?? 0) * 3);
});

// 本文の行が無い表は、列名のみを折り返して並べる（正常系（PrintStackedEmpty））
test("test_print_stacked_empty", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-stacked-empty" });
  await waitForAutoWidths(page);
  await expect
    .poll(async () => (await printedTable(page)).display)
    .toBe("block");
  // 検証
  const table = await printedTable(page);
  expect(table.heads).toEqual([
    "拠点",
    "1月",
    "2月",
    "3月",
    "4月",
    "5月",
    "6月",
    "7月",
  ]);
  expect(table.rows).toEqual([]);
  expect(table.overflow).toBeLessThanOrEqual(1);
});

// 狭い紙では必要な幅によらず縦 1 列に並べ、行見出しの列名と結合したセルの値を出す（正常系（PrintNarrow））
test("test_print_narrow", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-narrow", viewport: PHONE });
  // 検証
  const table = await printedTable(page);
  expect(table.headShown).toBe(false);
  expect(table.overflow).toBeLessThanOrEqual(1);
  expect(labeledTexts(table)).toEqual([
    [
      ["地域", "東日本"],
      ["支店", "札幌"],
      ["件数", "14"],
    ],
    [
      ["地域", "東日本"],
      ["支店", "仙台"],
      ["件数", "11"],
    ],
  ]);
  for (const [first, second] of table.rows) {
    expect(second?.top).toBeGreaterThanOrEqual(first?.bottom ?? 0);
  }
});

// 必要な幅を測っていない表は、表の組みのまま全てのセルを折り返して紙の幅に収める（正常系（PrintUnmeasured））
test("test_print_unmeasured", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-unmeasured" });
  // 検証
  const table = await printedTable(page);
  expect(table.display).toBe("table");
  expect(table.headShown).toBe(true);
  expect(table.overflow).toBeLessThanOrEqual(1);
  expect(table.rows[0]?.some(({ overflows }) => overflows)).toBe(false);
});

// 上期の件数と下期の売上を隠すと、上期・下期の見出しが、表示している 1 列ずつの上にある（正常系（MergedHeaderHidden））
test("test_merged_header_hidden", async () => {
  // 準備・実行
  const page = await open({ id: "merged-header-hidden" });
  // 検証
  const { rows, bodyColumns } = await page.evaluate(() => {
    const isShown = (cell: Element): boolean =>
      cell.getClientRects().length > 0;
    const table = document.querySelector<HTMLTableElement>(
      "#storybook-root .mdmark-table table",
    );
    return {
      rows: [...(table?.tHead?.rows ?? [])].map((row) =>
        [...row.cells].filter(isShown).map((cell) => {
          const { left, right } = cell.getBoundingClientRect();
          return {
            text: cell.textContent.trim(),
            colSpan: cell.colSpan,
            left,
            right,
          };
        }),
      ),
      bodyColumns: [...(table?.tBodies[0]?.rows[0]?.cells ?? [])].filter(
        isShown,
      ).length,
    };
  });
  const [top = [], bottom = []] = rows;
  expect(top.map(({ text, colSpan }) => [text, colSpan])).toEqual([
    ["地域", 1],
    ["支店", 1],
    ["上期", 1],
    ["下期", 1],
  ]);
  expect(bottom.map(({ text }) => text)).toEqual(["売上（万円）", "件数"]);
  expect(bodyColumns).toBe(top.length);
  bottom.forEach((...[head, index]) => {
    const group = top[index + 2];
    expect(Math.abs((group?.left ?? 0) - head.left)).toBeLessThanOrEqual(1);
    expect(Math.abs((group?.right ?? 0) - head.right)).toBeLessThanOrEqual(1);
  });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 表示しているか（配置された矩形を持つか）を、要素ごとに返却する */
const laidOut = ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<boolean[]> =>
  page
    .locator(`#storybook-root ${selector}`)
    .evaluateAll((elements) =>
      elements.map((element) => element.getClientRects().length > 0),
    );

// 印刷の媒体では、表のメニュー・絞り込み・ピン止め・つまみを出さず、件数と集計の行を出す（正常系（PrintControlsHidden））
test("test_print_controls_hidden", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-controls-hidden" });
  for (const width of [718, 600]) {
    await page.setViewportSize({ width, height: 800 });
    // 検証
    for (const selector of [
      "button.mdmark-table-menu",
      ".mdmark-filter",
      ".mdmark-pin",
      ".mdmark-col-resize",
    ]) {
      const states = await laidOut({ page, selector });
      expect(states.length, selector).toBeGreaterThan(0);
      expect(states, `${selector} ${String(width)}px`).not.toContain(true);
    }
    await expect(
      laidOut({ page, selector: ".mdmark-table-count" }),
    ).resolves.toEqual([true]);
    await expect(laidOut({ page, selector: "tfoot tr" })).resolves.toEqual([
      true,
    ]);
  }
});

// 印刷の媒体では、絞り込みに一致した行と祖先の行のみを出し、隠した見本を出さない（正常系（PrintTreeFiltered））
test("test_print_tree_filtered", async () => {
  // 準備・実行
  const page = await openPrinted({ id: "print-tree-filtered" });
  for (const width of [718, 600]) {
    await page.setViewportSize({ width, height: 800 });
    // 検証
    await expect(
      page
        .locator("#storybook-root tbody tr")
        .evaluateAll((rows) =>
          rows
            .filter((row) => getComputedStyle(row).display !== "none")
            .map((row) => (row as HTMLElement).dataset["path"]),
        ),
    ).resolves.toEqual(["aliases[]", "aliases[].id"]);
    await expect(
      laidOut({ page, selector: ".mdmark-tree-example" }),
    ).resolves.toEqual([false]);
  }
});

/** 選べるテーマの名前 */
const COLOR_THEMES = [
  "dev-swiss",
  "theme-paper",
  "theme-slate",
  "theme-contrast",
];

// 4 つの型のバッジの色が互いに違い、選んだ行でも、どのテーマと配色でも文字と面のコントラストが足りる（正常系（TreeTypes））
test("test_tree_types", async () => {
  // 準備・実行
  const page = await open({ id: "tree-types" });
  // 検証
  await expect(
    page.locator('tr[data-path="features.html"]').getAttribute("aria-selected"),
  ).resolves.toBe("true");
  const badges = () =>
    page.locator(".mdmark-type-badge").evaluateAll((elements) =>
      elements.map((element) => {
        const { color, backgroundColor } = getComputedStyle(element);
        return {
          type: element.getAttribute("data-type"),
          text: color,
          surface: backgroundColor,
        };
      }),
    );
  for (const theme of COLOR_THEMES)
    for (const colorScheme of ["light", "dark"] as const) {
      const label = `${theme} ${colorScheme}`;
      await page.emulateMedia({ colorScheme });
      await page
        .locator("#storybook-root .mdmark")
        .evaluate((...[root, name]) => {
          root.setAttribute("data-mdmark-color-theme", name);
        }, theme);
      const drawn = await badges();
      expect(
        drawn.map((badge) => badge.type),
        label,
      ).toEqual(["bool", "string", "array", "object"]);
      expect(new Set(drawn.map((badge) => badge.text)).size, label).toBe(4);
      expect(new Set(drawn.map((badge) => badge.surface)).size, label).toBe(4);
      for (const { type, text, surface } of drawn)
        expect(
          contrastRatio({ first: text, second: surface }),
          `${label} ${String(type)}`,
        ).toBeGreaterThanOrEqual(4.5);
      await expect(
        tableAxeViolations({ page, rule: "color-contrast" }),
      ).resolves.toEqual([]);
    }
});

// 型のバッジを持つほかの状態でも、axe-core の color-contrast の違反が無い（正常系（Tree・TreeFiltered・PrintTreeFiltered））
test.each(["tree", "tree-filtered", "print-tree-filtered"])(
  "test_tree_type_badge_contrast_%s",
  async (id) => {
    // 準備・実行
    const page = id.startsWith("print")
      ? await openPrinted({ id })
      : await open({ id });
    // 検証
    expect(await page.locator(".mdmark-type-badge").count()).toBeGreaterThan(0);
    await expect(
      tableAxeViolations({ page, rule: "color-contrast" }),
    ).resolves.toEqual([]);
  },
);

// 場所を取ると収まる表は、場所を取ったまま、余った幅を説明の列へ戻してスクロールする要素の幅に合わせ、横にスクロールせず、ピン止めのボタンを出さない（正常系（TableMenuSpaceFits））
test("test_table_menu_space_fits", async () => {
  // 準備・実行
  const page = await open({
    id: "table-menu-space-fits",
    viewport: { width: 800, height: 400 },
  });
  await waitForMenuPlaced(page);
  // 検証
  await expectMenuBesideTable(page);
  const layout = await page
    .locator(".mdmark-table-scroll")
    .evaluate((scroller) => ({
      visible: scroller.clientWidth,
      content: scroller.scrollWidth,
      table: scroller.querySelector("table")?.getBoundingClientRect().width,
      capped: scroller
        .querySelector("thead th")
        ?.classList.contains("is-capped"),
    }));
  expect(layout.visible).toBe(528);
  expect(layout.content).toBeLessThanOrEqual(layout.visible);
  expect(layout.table).toBeCloseTo(layout.visible, 0);
  expect(layout.capped).toBe(true);
  for (const pin of await page.locator(".mdmark-pin").all())
    await expect(pin.isVisible()).resolves.toBe(false);
});

// ピン止めを既定にしない表は、どの列も留めず、押していないピン止めのボタンを見出しにポインターがある間のみ見せる（正常系（OverflowUnpinned））
test("test_overflow_unpinned", async () => {
  // 準備・実行
  const page = await open({ id: "overflow-unpinned" });
  const heads = page.locator("#storybook-root thead th");
  // 検証
  const parts = await heads.evaluateAll((cells) =>
    cells.map((cell) => ({
      sorts: cell.querySelectorAll(".mdmark-sort").length,
      pressed: [...cell.querySelectorAll(".mdmark-pin:not([hidden])")].map(
        (pin) => pin.getAttribute("aria-pressed"),
      ),
    })),
  );
  expect(parts).toHaveLength(10);
  for (const part of parts)
    expect(part).toEqual({ sorts: 1, pressed: ["false"] });
  await expect(pinnedColumns(page)).resolves.toEqual([]);
  // 実行・検証: 見出しにポインターを乗せる
  const opacity = () =>
    heads
      .first()
      .locator(".mdmark-pin")
      .evaluate((pin) => getComputedStyle(pin).opacity);
  await expect(opacity()).resolves.toBe("0");
  await heads.first().hover();
  await expect.poll(opacity).toBe("1");
});

// 行を押せる表は、Tab で届く行が 4 行目の 1 つのみで、フォーカスすると内側に枠を出す（正常系（RowPressable））
test("test_row_pressable", async () => {
  // 準備・実行
  const page = await open({ id: "row-pressable" });
  const rows = page.locator("#storybook-root tbody tr.mdmark-row-pressable");
  // 検証
  await expect(
    rows.evaluateAll((items) =>
      items.map((row) => row.getAttribute("tabindex")),
    ),
  ).resolves.toEqual(["-1", "-1", "-1", "0"]);
  // 実行: キーボードで 4 行目へ移る
  const last = rows.last();
  const focused = () => last.evaluate((row) => row === document.activeElement);
  for (let count = 0; count < 20 && !(await focused()); count += 1)
    await page.keyboard.press("Tab");
  // 検証
  await expect(focused()).resolves.toBe(true);
  const outline = await last.evaluate((row) => {
    const { outlineStyle, outlineWidth, outlineOffset, outlineColor } =
      getComputedStyle(row);
    return { outlineStyle, outlineWidth, outlineOffset, outlineColor };
  });
  expect(outline).toEqual({
    outlineStyle: "solid",
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: await resolveColor({
      page,
      expression: "var(--mdmark-color-link)",
    }),
  });
});

// 編集できる担当の列のセルのみに、破線の下線を引く（正常系（CellEditable））
test("test_cell_editable", async () => {
  // 準備・実行
  const page = await open({ id: "cell-editable" });
  // 検証
  const cells = await page
    .locator("#storybook-root tbody tr.mdmark-row-pressable > td")
    .evaluateAll((items) =>
      items.map((cell) => ({
        label: cell.getAttribute("data-label"),
        editable: cell.classList.contains("mdmark-cell-editable"),
        line: getComputedStyle(cell).textDecorationLine,
        style: getComputedStyle(cell).textDecorationStyle,
      })),
    );
  expect(cells).toHaveLength(16);
  for (const cell of cells) {
    const editable = cell.label === "担当";
    expect(cell.editable, String(cell.label)).toBe(editable);
    expect(cell.line).toBe(editable ? "underline" : "none");
    if (editable) expect(cell.style).toBe("dashed");
  }
});

// 行を押せない表は、Tab で届く本文のセルが 2 行目の担当の 1 つのみで、フォーカスすると内側に枠を出し、編集できない行と行自体は押せる見た目を持たない（正常系（CellFocusable））
test("test_cell_focusable", async () => {
  // 準備・実行
  const page = await open({ id: "cell-focusable" });
  const table = page.locator("#storybook-root .mdmark-table table");
  const cells = table.locator("tbody tr[data-key] > td");
  // 検証: 表の役割と、行とセルの属性
  await expect(table.getAttribute("role")).resolves.toBe("grid");
  await expect(
    table.locator("tbody tr:is([tabindex], .mdmark-row-pressable)").count(),
  ).resolves.toBe(0);
  const states = await cells.evaluateAll((items) =>
    items.map((cell) => ({
      place: `${cell.closest("tr")?.getAttribute("data-key") ?? ""} ${cell.getAttribute("data-label") ?? ""}`,
      editable: cell.classList.contains("mdmark-cell-editable"),
      tabindex: cell.getAttribute("tabindex"),
      readonly: cell.getAttribute("aria-readonly"),
      cursor: getComputedStyle(cell).cursor,
    })),
  );
  expect(states).toHaveLength(16);
  for (const { place, editable, tabindex, readonly, cursor } of states) {
    const [row, label] = place.split(" ");
    const expected = row !== "R3" && (label === "状態" || label === "担当");
    expect(editable, place).toBe(expected);
    expect(readonly, place).toBe(expected ? null : "true");
    expect(tabindex, place).toBe(
      expected ? (place === "R2 担当" ? "0" : "-1") : null,
    );
    expect(cursor, place).not.toBe("pointer");
  }
  // 実行: キーボードで 2 行目の担当のセルへ移る
  const cell = table.locator('tbody td[tabindex="0"]');
  const focused = () => cell.evaluate((el) => el === document.activeElement);
  for (let count = 0; count < 20 && !(await focused()); count += 1)
    await page.keyboard.press("Tab");
  // 検証
  await expect(focused()).resolves.toBe(true);
  const outline = await cell.evaluate((el) => {
    const { outlineStyle, outlineWidth, outlineOffset, outlineColor } =
      getComputedStyle(el);
    return { outlineStyle, outlineWidth, outlineOffset, outlineColor };
  });
  expect(outline).toEqual({
    outlineStyle: "solid",
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: await resolveColor({
      page,
      expression: "var(--mdmark-color-link)",
    }),
  });
});

// 編集中の 2 行目の担当のセルのみが、今の値の入力欄と操作の案内になる（正常系（CellEditing））
test("test_cell_editing", async () => {
  // 準備・実行
  const page = await open({ id: "cell-editing" });
  // 検証
  const editing = page.locator("#storybook-root td.mdmark-cell-editing");
  await expect(editing.count()).resolves.toBe(1);
  await expect(
    editing.evaluate((cell) => ({
      row: cell.closest("tr")?.getAttribute("data-key"),
      label: cell.getAttribute("data-label"),
    })),
  ).resolves.toEqual({ row: "R2", label: "担当" });
  const input = editing.locator("input.mdmark-cell-input");
  await expect(input.inputValue()).resolves.toBe("鈴木");
  await expect(input.getAttribute("aria-label")).resolves.toBe(
    "担当（2 行目）を編集する",
  );
  const hint = editing.locator(".mdmark-cell-hint");
  await expect(input.getAttribute("aria-describedby")).resolves.toBe(
    await hint.getAttribute("id"),
  );
  await expect(hint.innerText()).resolves.toContain("Enter で確定");
  await expect(
    input.evaluate((element) => getComputedStyle(element).borderTopColor),
  ).resolves.toBe(
    await resolveColor({ page, expression: "var(--mdmark-color-link)" }),
  );
});

// 行の追加を許可した表の、下の左端に「行追加」のボタンがある（正常系（AddRow））
test("test_add_row", async () => {
  // 準備・実行
  const page = await open({ id: "add-row" });
  // 検証
  const button = page.locator("button.mdmark-table-add-button");
  await expect(button.innerText()).resolves.toBe("行追加");
  const box = await boxOf(button);
  const scroller = await boxOf(page.locator(".mdmark-table-scroll"));
  expect(box.y).toBeGreaterThanOrEqual(scroller.y + scroller.height);
  expect(Math.abs(box.x - scroller.x)).toBeLessThanOrEqual(1);
});

// 操作の列に入力欄を出さない入力行は、表の 5 列のうち操作を除いた 4 列と行のキーの欄のみを並べる（正常系（AddInputSkippedColumn））
test("test_add_input_skipped_column", async () => {
  // 準備・実行
  const page = await open({ id: "add-input-skipped-column" });
  // 検証
  await expect(page.locator("#storybook-root thead th").count()).resolves.toBe(
    5,
  );
  expect((await addFields(page)).map(({ label }) => label)).toEqual([
    "行のキー",
    "タイトル",
    "状態",
    "担当",
    "更新日",
  ]);
});

/** ページの操作の、件数・ページ番号と、前へ・次へのボタンの `aria-disabled` と枠線の種類 */
const pagerOf = (page: Page) => {
  return page.locator(".mdmark-table-pager").evaluate((pager) => ({
    range: pager.querySelector(".mdmark-table-pager-range")?.textContent,
    page: pager.querySelector('.mdmark-table-pager-page > [aria-hidden="true"]')
      ?.textContent,
    buttons: [...pager.querySelectorAll(".mdmark-table-pager-button")].map(
      (button) => ({
        action: button.getAttribute("data-action"),
        disabled: button.getAttribute("aria-disabled"),
        border: getComputedStyle(button).borderTopStyle,
      }),
    ),
  }));
};

// 1 ページ目は、件数と前へ・ページ番号・次へを 1 行に並べ、前へを押せない外観にする（正常系（Paged））
test("test_paged", async () => {
  // 準備・実行
  const page = await open({
    id: "paged",
    viewport: { width: 900, height: 400 },
  });
  // 検証
  await expect(pagerOf(page)).resolves.toEqual({
    range: "5 件中 1〜2 件",
    page: "1 / 3",
    buttons: [
      { action: "prev", disabled: "true", border: "dashed" },
      { action: "next", disabled: "false", border: "solid" },
    ],
  });
  const pager = await boxOf(page.locator(".mdmark-table-pager"));
  const range = await boxOf(page.locator(".mdmark-table-pager-range"));
  const nav = await boxOf(page.locator(".mdmark-table-pager-nav"));
  expect(Math.abs(range.x - pager.x)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(nav.x + nav.width - (pager.x + pager.width)),
  ).toBeLessThanOrEqual(1);
  expect(range.y).toBeLessThan(nav.y + nav.height);
  expect(nav.y).toBeLessThan(range.y + range.height);
});

// 最後のページは、次へのみを押せない外観にする（正常系（PagedLast））
test("test_paged_last", async () => {
  // 準備・実行
  const page = await open({ id: "paged-last" });
  // 検証
  await expect(pagerOf(page)).resolves.toEqual({
    range: "5 件中 5〜5 件",
    page: "3 / 3",
    buttons: [
      { action: "prev", disabled: "false", border: "solid" },
      { action: "next", disabled: "true", border: "dashed" },
    ],
  });
});

// 行が 0 件の表は、空の表と、前へ・次へのどちらも押せないページの操作を出す（正常系（PagedEmpty））
test("test_paged_empty", async () => {
  // 準備・実行
  const page = await open({ id: "paged-empty" });
  // 検証
  await expect(visibleRows(page)).resolves.toBe(0);
  await expect(pagerOf(page)).resolves.toEqual({
    range: "0 件",
    page: "1 / 1",
    buttons: [
      { action: "prev", disabled: "true", border: "dashed" },
      { action: "next", disabled: "true", border: "dashed" },
    ],
  });
});

// 幅 390px では、表が横にスクロールし、アイコンのみの前へ・次へと件数が折り返さずに要素の幅に収まる（正常系（PagedPhone））
test("test_paged_phone", async () => {
  // 準備・実行
  const page = await open({
    id: "paged-phone",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const { range, page: number } = await pagerOf(page);
  expect({ range, number }).toEqual({
    range: "500 件中 1〜50 件",
    number: "1 / 10",
  });
  await expect(
    page
      .locator(".mdmark-table-scroll")
      .evaluate((element) => element.scrollWidth > element.clientWidth),
  ).resolves.toBe(true);
  const pager = await boxOf(page.locator(".mdmark-table-pager"));
  for (const part of await page
    .locator(".mdmark-table-pager-range, .mdmark-table-pager-nav")
    .all()) {
    const box = await boxOf(part);
    expect(box.x).toBeGreaterThanOrEqual(pager.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(pager.x + pager.width + 1);
  }
  // 検証: 前へ・次へのラベルは見た目に出さず、件数とページ番号は 1 行
  const labels = await page
    .locator(".mdmark-table-pager-label")
    .evaluateAll((items) =>
      items.map((label) => label.getBoundingClientRect().width),
    );
  expect(labels.every((width) => width <= 1)).toBe(true);
  for (const part of await page
    .locator(".mdmark-table-pager-range, .mdmark-table-pager-page")
    .all()) {
    const lines = await part.evaluate(
      (element) =>
        element.getBoundingClientRect().height /
        Number.parseFloat(getComputedStyle(element).lineHeight),
    );
    expect(Math.round(lines)).toBe(1);
  }
});

/** 高さに収めた表のストーリーを包む要素の高さ（px） */
const FILL_HEIGHT = 320;

/** 高さに収めた表の、要素・表を包む要素・表の外の操作の位置と、縦と横にはみ出した長さ */
const measureFill = (
  page: Page,
): Promise<{
  height: number;
  outside: number[];
  hiddenHeight: number;
  hiddenWidth: number;
  scrollerBottom: number;
  addTop: number;
}> =>
  page.evaluate(() => {
    const host = document.querySelector<HTMLElement>("mdmark-table[data-fill]");
    const scroller = host?.querySelector<HTMLElement>(".mdmark-table-scroll");
    if (!host || !scroller) {
      throw new Error("高さに収めた表が無い");
    }
    const { bottom } = host.getBoundingClientRect();
    return {
      height: host.offsetHeight,
      outside: [
        scroller,
        ...host.querySelectorAll(
          ".mdmark-table-add-button, .mdmark-table-pager",
        ),
      ].map((part) => part.getBoundingClientRect().bottom - bottom),
      hiddenHeight: scroller.scrollHeight - scroller.clientHeight,
      hiddenWidth: scroller.scrollWidth - scroller.clientWidth,
      scrollerBottom: scroller.getBoundingClientRect().bottom,
      addTop:
        host.querySelector(".mdmark-table-add-button")?.getBoundingClientRect()
          .top ?? Number.NaN,
    };
  });

// 要素の高さに収めた表は、表の中で縦と横にスクロールし、見出し行とピン止めの列が留まり、表の外の操作が要素の中に残る（正常系（Fill））
test("test_fill", async () => {
  // 準備・実行
  const page = await open({
    id: "fill",
    viewport: { width: 800, height: 600 },
  });
  // ピン止めの位置は、ストーリーが描いた後に付くのを待つ
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLElement>("tbody td.is-pinned-col")?.style
        .left === "0px",
  );
  // 検証
  const fill = await measureFill(page);
  expect(fill.height).toBe(FILL_HEIGHT);
  expect(fill.outside).toHaveLength(3);
  expect(Math.max(...fill.outside)).toBeLessThanOrEqual(1);
  expect(fill.hiddenHeight).toBeGreaterThan(0);
  expect(fill.hiddenWidth).toBeGreaterThan(0);
  // 検証: スクロールしても、見出し行が表の上端に、先頭の列が左端に留まる
  const offsets = await page
    .locator(".mdmark-table-scroll")
    .evaluate((scroller) => {
      scroller.scrollTo(100, 100);
      const box = scroller.getBoundingClientRect();
      const rect = (selector: string): DOMRect | undefined =>
        scroller.querySelector(selector)?.getBoundingClientRect();
      return {
        top: (rect("thead")?.top ?? Number.NaN) - box.top,
        left: (rect("tbody td")?.left ?? Number.NaN) - box.left,
      };
    });
  expect(Math.abs(offsets.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(offsets.left)).toBeLessThanOrEqual(1);
});

// 要素の高さより行が少ない表は、縦にスクロールせず、「行追加」のボタンが最後の行のすぐ下に出る（正常系（FillFewRows））
test("test_fill_few_rows", async () => {
  // 準備・実行
  const page = await open({
    id: "fill-few-rows",
    viewport: { width: 800, height: 600 },
  });
  // 検証
  const fill = await measureFill(page);
  expect(fill.height).toBe(FILL_HEIGHT);
  expect(fill.hiddenHeight).toBeLessThanOrEqual(0);
  expect(fill.hiddenWidth).toBeGreaterThan(0);
  expect(fill.addTop).toBeGreaterThanOrEqual(fill.scrollerBottom);
  expect(fill.addTop - fill.scrollerBottom).toBeLessThan(40);
});

// 入力行が要素の高さに収まらない場合は、見出し行と本文の 1 行を残し、表と入力行の全体が要素の中で縦にスクロールする（正常系（FillAddInputPhone））
test("test_fill_add_input_phone", async () => {
  // 準備・実行
  const page = await open({ id: "fill-add-input-phone", viewport: PHONE });
  // 表を縮める下限の高さは、描いた後に計算して入れるため、入るまで待つ
  await page.waitForFunction(() => {
    const scroller = document.querySelector<HTMLElement>(
      ".mdmark-table-scroll",
    );
    return scroller?.style.getPropertyValue("--mdmark-table-fill-min");
  });
  // 検証
  const area = await page
    .locator("mdmark-table[data-fill] > .mdmark")
    .evaluate((root) => {
      const scroller = root.querySelector(".mdmark-table-scroll");
      const row = root.querySelector("tbody tr");
      const input = root.querySelector(".mdmark-table-add-input");
      if (!scroller || !row || !input) {
        throw new Error("入力行を開いた表が無い");
      }
      const visibleBottom =
        scroller.getBoundingClientRect().top +
        scroller.clientTop +
        scroller.clientHeight;
      const rowOver = row.getBoundingClientRect().bottom - visibleBottom;
      const hidden = root.scrollHeight - root.clientHeight;
      root.scrollTop = root.scrollHeight;
      return {
        rowOver,
        hidden,
        inputOver:
          input.getBoundingClientRect().bottom -
          root.getBoundingClientRect().bottom,
      };
    });
  expect(area.rowOver).toBeLessThanOrEqual(1);
  expect(area.hidden).toBeGreaterThan(0);
  expect(area.inputOver).toBeLessThanOrEqual(1);
  const fill = await measureFill(page);
  expect(fill.height).toBe(FILL_HEIGHT);
});

// 列名のマーカーの前後に間隔を空けず、装飾を持つ先頭のセルを装飾の無いセルと同じ行の数で折り返す（正常系（InlineMarkup））
test("test_inline_markup", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-table--inline-markup" });
  // 検証
  const gaps = await page
    .locator("thead .mdmark-th-label")
    .first()
    .evaluate((label) => {
      const boxes = [...label.childNodes].map((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect();
      });
      return boxes
        .slice(1)
        .map((...[box, index]) => box.left - (boxes[index]?.right ?? 0));
    });
  expect(gaps).toHaveLength(2);
  for (const gap of gaps) {
    expect(Math.abs(gap)).toBeLessThan(1);
  }
  await expect(
    page.locator("thead mark.mdmark-comment-mark").count(),
  ).resolves.toBe(1);
  await expect(page.locator("thead button mark").count()).resolves.toBe(0);
  const lines = await inlineMarkupLines(
    page.locator("tbody .mdmark-label-text").first(),
  );
  expect(lines.marked).toBe(lines.plain);
  expect(lines.tallest).toBeLessThanOrEqual(lines.lineHeight + 1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});
