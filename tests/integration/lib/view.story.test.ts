import type { Locator, Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows, resolveColor } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** ビューのストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-view--${id}` });
};

/** ボードの列の見出しの値を、並びの順に返却する */
const columnNames = (page: Page): Promise<string[]> => {
  return page
    .locator(".mdmark-view-column-name")
    .allInnerTexts()
    .then((names) => names.map((name) => name.trim()));
};

/** ボードの列の見出しの項目の数を、並びの順に返却する */
const columnCounts = (page: Page): Promise<string[]> => {
  return page.locator(".mdmark-view-column-count").allInnerTexts();
};

/** 表形式の本文の行のうち、隠れていない行の数 */
const visibleRows = (page: Page): Promise<number> => {
  return page.evaluate(
    () =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "#storybook-root .mdmark-view-table tbody tr:not(.mdmark-table-empty):not(.mdmark-row-detail)",
        ),
      ].filter((row) => !row.hidden).length,
  );
};

/** 切り替えのボタンの `aria-pressed` を返却する */
const pressed = ({
  page,
  mode,
}: {
  page: Page;
  mode: "board" | "table";
}): Promise<string | null> => {
  return page
    .locator(`.mdmark-view-switch-item[data-mode="${mode}"]`)
    .getAttribute("aria-pressed");
};

/** ボードと表形式のうち、隠れているほうを返却する */
const hiddenView = (page: Page): Promise<string[]> => {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "#storybook-root .mdmark-view-board, #storybook-root .mdmark-view-table",
      ),
    ]
      .filter((view) => view.hidden)
      .map((view) => view.className),
  );
};

/** ボードの列の見出しのアイコンの形状を、並びの順に返却する */
const columnIcons = (page: Page): Promise<string[]> => {
  return page.evaluate(() =>
    [...document.querySelectorAll(".mdmark-view-column-head svg")].map(
      (icon) => icon.innerHTML,
    ),
  );
};

// 状態の列の値ごとの列に、タイトルと残りの列を並べたボードで開く（正常系（Board））
test("test_board", async () => {
  // 準備・実行
  const page = await open("board");
  // 検証
  await expect(pressed({ page, mode: "board" })).resolves.toBe("true");
  await expect(pressed({ page, mode: "table" })).resolves.toBe("false");
  await expect(hiddenView(page)).resolves.toEqual(["mdmark-view-table"]);
  await expect(columnNames(page)).resolves.toEqual([
    "進行中",
    "未着手",
    "完了",
  ]);
  await expect(columnCounts(page)).resolves.toEqual(["2", "2", "1"]);
  await expect(
    page.locator(".mdmark-view-card-title").first().innerText(),
  ).resolves.toBe("ビューを描く");
  await expect(
    page.locator(".mdmark-view-board").getAttribute("tabindex"),
  ).resolves.toBe("0");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 表形式で開き、担当の列にだけ絞り込みのボタンを出す（正常系（Table））
test("test_table", async () => {
  // 準備・実行
  const page = await open("table");
  // 検証
  await expect(pressed({ page, mode: "table" })).resolves.toBe("true");
  await expect(hiddenView(page)).resolves.toEqual(["mdmark-view-board"]);
  await expect(visibleRows(page)).resolves.toBe(5);
  const buttons = page.locator("th button.mdmark-filter");
  await expect(buttons.count()).resolves.toBe(1);
  await expect(
    buttons.first().evaluate((button) => button.closest("th")?.cellIndex),
  ).resolves.toBe(2);
});

// 表形式で担当を `佐藤` に絞り込む（正常系（TableFilteredSelect））
test("test_table_filtered_select", async () => {
  // 準備・実行
  const page = await open("table-filtered-select");
  // 検証
  await expect(visibleRows(page)).resolves.toBe(2);
  await expect(
    page.locator("th button.mdmark-filter").getAttribute("class"),
  ).resolves.toContain("is-active");
});

// 絞り込んだままボードに切り替えても、ボードは全ての項目を出す（正常系（BoardAfterFilter））
test("test_board_after_filter", async () => {
  // 準備・実行
  const page = await open("board-after-filter");
  // 検証
  await expect(pressed({ page, mode: "board" })).resolves.toBe("true");
  await expect(page.locator(".mdmark-view-card").count()).resolves.toBe(5);
  await expect(columnCounts(page)).resolves.toEqual(["2", "2", "1"]);
  await expect(
    page
      .locator(".mdmark-view-table")
      .evaluate((view) => (view as HTMLElement).hidden),
  ).resolves.toBe(true);
});

// タイトルを文字 `表` で絞り込み、ドロワーを開く（正常系（TableFilteredText））
test("test_table_filtered_text", async () => {
  // 準備・実行
  const page = await open("table-filtered-text");
  // 検証
  await expect(visibleRows(page)).resolves.toBe(1);
  const button = page.locator("th button.mdmark-filter");
  await expect(button.getAttribute("aria-expanded")).resolves.toBe("true");
  await expect(
    page.locator(".mdmark-filter-drawer input[type='text']").inputValue(),
  ).resolves.toBe("表");
});

// タイトルを文字 `山田` で絞り込み、一致する行が無い（正常系（TableNoMatch））
test("test_table_no_match", async () => {
  // 準備・実行
  const page = await open("table-no-match");
  // 検証
  await expect(visibleRows(page)).resolves.toBe(0);
  await expect(page.locator(".mdmark-table-empty").isVisible()).resolves.toBe(
    true,
  );
});

// 既定のアイコンの 5 つの値の列を、値ごとに別のアイコンで出す（正常系（DefaultIcons））
test("test_default_icons", async () => {
  // 準備・実行
  const page = await open("default-icons");
  // 検証
  await expect(columnNames(page)).resolves.toEqual([
    "未着手",
    "進行中",
    "保留",
    "完了",
    "中止",
  ]);
  const icons = await columnIcons(page);
  expect(icons).toHaveLength(5);
  expect(new Set(icons).size).toBe(5);
  await expect(
    page
      .locator(".mdmark-view-column-head svg")
      .first()
      .getAttribute("aria-hidden"),
  ).resolves.toBe("true");
});

// icons= でアイコンを上書きすると、上書きした値の列だけアイコンが替わる（正常系（OverriddenIcons））
test("test_overridden_icons", async () => {
  // 準備・実行
  const page = await open("overridden-icons");
  const overridden = await columnIcons(page);
  const defaults = await (async () => {
    const reference = await open("board");
    return columnIcons(reference);
  })();
  // 検証
  await expect(columnNames(page)).resolves.toEqual([
    "進行中",
    "未着手",
    "完了",
  ]);
  expect(overridden[0]).toBe(defaults[0]);
  expect(overridden[1]).not.toBe(defaults[1]);
  expect(overridden[2]).not.toBe(defaults[2]);
});

// 列が多いときは、ボードの中で横にスクロールする。既定の対応に無い値は circle（正常系（ManyColumns））
test("test_many_columns", async () => {
  // 準備・実行
  const page = await open("many-columns");
  // 検証
  await expect(page.locator(".mdmark-view-column").count()).resolves.toBe(7);
  await expect(
    page
      .locator(".mdmark-view-board")
      .evaluate((board) => board.scrollWidth > board.clientWidth),
  ).resolves.toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
  const icons = await columnIcons(page);
  expect(new Set(icons).size).toBe(1);
});

// 長いタイトルは折り返し、空の値は項目に出さない（正常系（LongTitleEmptyValue））
test("test_long_title_empty_value", async () => {
  // 準備・実行
  const page = await open("long-title-empty-value");
  // 検証
  await expect(pageOverflows(page)).resolves.toBe(false);
  const fields = await page.evaluate(() =>
    [...document.querySelectorAll(".mdmark-view-card")].map((card) =>
      [...card.querySelectorAll("dt")].map((name) => name.textContent),
    ),
  );
  expect(fields).toEqual([["担当"], ["期限"]]);
});

// group= の列が表に無いときは、ボードのボタンを押せなくして表形式を出す（異常系（BoardDisabled））
test("test_board_disabled", async () => {
  // 準備・実行
  const page = await open("board-disabled");
  // 検証
  const board = page.locator('.mdmark-view-switch-item[data-mode="board"]');
  await expect(board.isDisabled()).resolves.toBe(true);
  await expect(board.getAttribute("aria-describedby")).resolves.toBe(
    "story-warning",
  );
  await expect(pressed({ page, mode: "table" })).resolves.toBe("true");
  await expect(visibleRows(page)).resolves.toBe(2);
});

// group が無いときは、切り替えを配置せずに表形式だけを出す（正常系（TableOnly））
test("test_table_only", async () => {
  // 準備・実行
  const page = await open("table-only");
  // 検証
  await expect(page.locator(".mdmark-view-switch").count()).resolves.toBe(0);
  await expect(page.locator(".mdmark-view-board").count()).resolves.toBe(0);
  await expect(visibleRows(page)).resolves.toBe(2);
});

// カードの中身を差し込む場所に、ストーリーがアプリの見本の中身を入れたボードで開く（正常系（CardSlots））
test("test_card_slots", async () => {
  // 準備・実行
  const page = await open("card-slots");
  // 検証
  const cards = await page
    .locator(".mdmark-view-card[data-key]")
    .evaluateAll((items) =>
      items.map((card) => ({
        body: card.querySelectorAll(":scope > .mdmark-view-card-body").length,
        title: card.querySelector(".mdmark-view-card-title") !== null,
        star: card.querySelector(".story-card-star") !== null,
        tags: card.querySelectorAll(".story-card-tags button").length,
      })),
    );
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    expect(card).toEqual({ body: 1, title: false, star: true, tags: 2 });
  }
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// ボードで T2 の項目が選択中のビューで開く（正常系（BoardSelected））
test("test_board_selected", async () => {
  // 準備・実行
  const page = await open("board-selected");
  // 検証
  await expect(
    page
      .locator('.mdmark-view-card[aria-current="true"]')
      .evaluateAll((cards) =>
        cards.map((card) => (card as HTMLElement).dataset["key"]),
      ),
  ).resolves.toEqual(["T2"]);
  const [selected, other] = await page.evaluate(() =>
    ['[data-key="T2"]', '[data-key="T1"]'].map((key) => {
      const card = document.querySelector(`.mdmark-view-card${key}`);
      return card ? getComputedStyle(card).boxShadow : "";
    }),
  );
  expect(selected).not.toBe("none");
  expect(selected).not.toBe(other);
});

// 表形式で T2 の項目が選択中のビューで開く（正常系（TableSelected））
test("test_table_selected", async () => {
  // 準備・実行
  const page = await open("table-selected");
  // 検証
  await expect(hiddenView(page)).resolves.toEqual(["mdmark-view-board"]);
  await expect(
    page
      .locator('.mdmark-view-table tr[aria-selected="true"]')
      .evaluateAll((rows) =>
        rows.map((row) => (row as HTMLElement).dataset["key"]),
      ),
  ).resolves.toEqual(["T2"]);
  const [selected, other] = await page.evaluate(() =>
    ['tr[data-key="T2"] > td', 'tr[data-key="T1"] > td'].map((selector) => {
      const cell = document.querySelector(`.mdmark-view-table ${selector}`);
      return cell ? getComputedStyle(cell).backgroundColor : "";
    }),
  );
  expect(selected).not.toBe(other);
});

/** 項目の無い列の空の枠の文言（列の並びの順。空の枠の無い列は `null`） */
const emptyTexts = (page: Page): Promise<Array<string | null>> => {
  return page.evaluate(() =>
    [...document.querySelectorAll(".mdmark-view-column")].map((column) => {
      const empty = column.querySelector(".mdmark-view-column-empty");
      return empty ? empty.textContent.trim() : null;
    }),
  );
};

// order と保留の列の空の文言を指定したボードで開く（正常系（OrderedWithEmpty））
test("test_ordered_with_empty", async () => {
  // 準備・実行
  const page = await open("ordered-with-empty");
  // 検証
  await expect(columnNames(page)).resolves.toEqual([
    "未着手",
    "進行中",
    "保留",
    "完了",
  ]);
  const counts = await columnCounts(page);
  expect(counts.map((count) => count.trim())).toEqual(["2", "1", "0", "0"]);
  await expect(emptyTexts(page)).resolves.toEqual([
    null,
    null,
    "保留中の項目はありません",
    "",
  ]);
  const borders = await page
    .locator(".mdmark-view-column-empty")
    .evaluateAll((empties) =>
      empties.map((empty) => getComputedStyle(empty).borderTopStyle),
    );
  expect(borders).toEqual(["dashed", "dashed"]);
});

// order に無い値の項目を持つボードで開く（正常系（OrderedWithExtra））
test("test_ordered_with_extra", async () => {
  // 準備・実行
  const page = await open("ordered-with-extra");
  // 検証
  await expect(columnNames(page)).resolves.toEqual([
    "未着手",
    "進行中",
    "中止",
  ]);
});

// 切り替えと絞り込みのボタンを持たない表形式で開く（正常系（NoControls））
test("test_no_controls", async () => {
  // 準備・実行
  const page = await open("no-controls");
  // 検証
  await expect(page.locator(".mdmark-view-switch").count()).resolves.toBe(0);
  await expect(
    page
      .locator("#storybook-root .mdmark-filter, .mdmark-filter-button")
      .count(),
  ).resolves.toBe(0);
  await expect(visibleRows(page)).resolves.toBe(3);
  await expect(hiddenView(page)).resolves.toEqual([
    expect.stringContaining("mdmark-view-board"),
  ]);
});

/** 狭い幅の画面 */
const NARROW_VIEW = { width: 390, height: 844 };

// stacked のボードを幅 390px で開く（正常系（Stacked））
test("test_stacked", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--stacked",
    viewport: NARROW_VIEW,
  });
  // 検証
  await expect(pageOverflows(page)).resolves.toBe(false);
  const layout = await page.evaluate(() => {
    const board = document.querySelector<HTMLElement>(".mdmark-view-board");
    const boardBox = board?.getBoundingClientRect();
    const columns = [...document.querySelectorAll(".mdmark-view-column")].map(
      (column) => column.getBoundingClientRect(),
    );
    return {
      stacked: board?.classList.contains("is-stacked") ?? false,
      overflows: board ? board.scrollWidth > board.clientWidth : true,
      tops: columns.map((box) => box.top),
      widths: columns.map((box) => Math.round(box.width)),
      boardWidth: Math.round(boardBox?.width ?? 0),
    };
  });
  expect(layout.stacked).toBe(true);
  expect(layout.overflows).toBe(false);
  expect(layout.tops).toHaveLength(4);
  for (let index = 1; index < layout.tops.length; index += 1) {
    expect(layout.tops[index]).toBeGreaterThan(layout.tops[index - 1] ?? 0);
  }
  for (const width of layout.widths) {
    expect(width).toBeGreaterThanOrEqual(layout.boardWidth - 2);
  }
});

// dragScroll の、幅からはみ出す 6 列のボードを幅 800px で開く（正常系（DragScroll））
test("test_drag_scroll", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--drag-scroll",
    viewport: {
      width: 800,
      height: 600,
    },
  });
  // 検証
  const state = await page.evaluate(() => {
    const board = document.querySelector<HTMLElement>(".mdmark-view-board");
    const cursor = (selector: string): string => {
      const target = document.querySelector(selector);
      return target ? getComputedStyle(target).cursor : "";
    };
    return {
      overflows: board ? board.scrollWidth > board.clientWidth : false,
      column: cursor(".mdmark-view-column"),
      head: cursor(".mdmark-view-column-name"),
      card: cursor(".mdmark-view-card"),
    };
  });
  expect(state.overflows).toBe(true);
  expect(state.column).toBe("grab");
  expect(state.head).toBe("grab");
  expect(state.card).not.toBe("grab");
});

/** ストーリーを包む要素と、表示しているボードか表を包む要素の、下端の位置とはみ出した長さ */
const measureFill = (
  page: Page,
): Promise<{
  height: number;
  over: number;
  hiddenHeight: number;
  hiddenWidth: number;
}> =>
  page.evaluate(() => {
    const host = document.querySelector<HTMLElement>("mdmark-view[data-fill]");
    const area = [
      ...document.querySelectorAll<HTMLElement>(
        ".mdmark-view-board, .mdmark-view-table .mdmark-table-scroll",
      ),
    ].find((element) => element.getClientRects().length > 0);
    if (!host || !area) {
      throw new Error("高さに収めたビューが無い");
    }
    return {
      height: host.offsetHeight,
      over:
        area.getBoundingClientRect().bottom -
        host.getBoundingClientRect().bottom,
      hiddenHeight: area.scrollHeight - area.clientHeight,
      hiddenWidth: area.scrollWidth - area.clientWidth,
    };
  });

// 高さに収めたボードを幅 800px で開く（正常系（FillBoard））
test("test_fill_board", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--fill-board",
    viewport: { width: 800, height: 600 },
  });
  // 検証
  const fill = await measureFill(page);
  expect(fill.height).toBe(240);
  expect(fill.over).toBeLessThanOrEqual(1);
  expect(fill.hiddenHeight).toBeGreaterThan(0);
  expect(fill.hiddenWidth).toBeGreaterThan(0);
  await expect(
    page
      .locator(".mdmark-view-column")
      .first()
      .evaluate((column) => getComputedStyle(column).cursor),
  ).resolves.toBe("grab");
});

// 高さに収めた、縦に並べたボードを幅 390px で開く（正常系（FillStacked））
test("test_fill_stacked", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--fill-stacked",
    viewport: NARROW_VIEW,
  });
  // 検証
  await expect(
    page.locator(".mdmark-view-board.is-stacked").count(),
  ).resolves.toBe(1);
  const fill = await measureFill(page);
  expect(fill.height).toBe(240);
  expect(fill.over).toBeLessThanOrEqual(1);
  expect(fill.hiddenHeight).toBeGreaterThan(0);
  expect(fill.hiddenWidth).toBeLessThanOrEqual(0);
});

// 高さに収めた表形式を幅 800px で開く（正常系（FillTable））
test("test_fill_table", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--fill-table",
    viewport: { width: 800, height: 600 },
  });
  // 検証
  await expect(hiddenView(page)).resolves.toEqual(["mdmark-view-board"]);
  const fill = await measureFill(page);
  expect(fill.height).toBe(240);
  expect(fill.over).toBeLessThanOrEqual(1);
  expect(fill.hiddenHeight).toBeGreaterThan(0);
  expect(fill.hiddenWidth).toBeGreaterThan(0);
  // 検証: 表の中をスクロールしても、見出し行が表の上端に留まる
  const headOffset = await page
    .locator(".mdmark-view-table .mdmark-table-scroll")
    .evaluate((scroller) => {
      scroller.scrollTo(100, 100);
      const head = scroller.querySelector("thead");
      return (
        (head?.getBoundingClientRect().top ?? Number.NaN) -
        scroller.getBoundingClientRect().top
      );
    });
  expect(Math.abs(headOffset)).toBeLessThanOrEqual(1);
});

// 表形式の表が、状態の列の位置と値ごとの並べ替えの順を持つ（正常系（TableSortOrder））
test("test_table_sort_order", async () => {
  // 準備・実行
  const page = await open("table-sort-order");
  // 検証
  await expect(hiddenView(page)).resolves.toEqual(["mdmark-view-board"]);
  await expect(
    page
      .locator(".mdmark-view-table .mdmark-table")
      .getAttribute("data-sort-order"),
  ).resolves.toBe('{"1":{"未着手":1,"進行中":2,"完了":3}}');
});

/** 色の変化が終わった後の、要素の面の色 */
const settledBackground = (target: Locator): Promise<string> => {
  return target.evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
    return getComputedStyle(element).backgroundColor;
  });
};

/** Tab キーで `target` へフォーカスを移し、枠線の種類・太さ・色を返却する */
const tabbedOutline = async ({
  page,
  target,
}: {
  page: Page;
  target: Locator;
}): Promise<{ style: string; width: string; color: string }> => {
  const focused = () =>
    target.evaluate((element) => element === document.activeElement);
  for (let count = 0; count < 20 && !(await focused()); count += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(focused()).resolves.toBe(true);
  return target.evaluate((element) => {
    const { outlineStyle, outlineWidth, outlineColor } =
      getComputedStyle(element);
    return { style: outlineStyle, width: outlineWidth, color: outlineColor };
  });
};

// 押せる項目は、ポインターを重ねると面の色を変え、キーボードでフォーカスすると枠線を出す（正常系（BoardPressable））
test("test_board_pressable", async () => {
  // 準備・実行
  const page = await open("board-pressable");
  const card = page.locator('.mdmark-view-card[data-key="T1"]');
  const link = await resolveColor({
    page,
    expression: "var(--mdmark-color-link)",
  });
  const surface = await resolveColor({
    page,
    expression: "var(--mdmark-color-surface)",
  });
  // 検証
  await expect(
    card.evaluate((element) => getComputedStyle(element).cursor),
  ).resolves.toBe("pointer");
  expect(await settledBackground(card)).not.toBe(surface);
  await expect(tabbedOutline({ page, target: card })).resolves.toEqual({
    style: "solid",
    width: "2px",
    color: link,
  });
  await card.hover();
  expect(await settledBackground(card)).toBe(surface);
});

// 表形式の押せる行は、表のカスタム要素の押せる行と同じく、ポインターで面の色を変え、キーボードのフォーカスで内側に枠線を出す（正常系（TablePressable））
test("test_table_pressable", async () => {
  // 準備・実行
  const page = await open("table-pressable");
  const row = page.locator('.mdmark-view-table tr[data-key="T1"]');
  const cell = row.locator("td").first();
  const link = await resolveColor({
    page,
    expression: "var(--mdmark-color-link)",
  });
  const surface = await resolveColor({
    page,
    expression: "var(--mdmark-color-surface)",
  });
  // 検証
  await expect(
    row.evaluate((element) =>
      element.classList.contains("mdmark-row-pressable"),
    ),
  ).resolves.toBe(true);
  expect(await settledBackground(cell)).not.toBe(surface);
  await expect(tabbedOutline({ page, target: row })).resolves.toEqual({
    style: "solid",
    width: "2px",
    color: link,
  });
  await expect(
    row.evaluate((element) => getComputedStyle(element).outlineOffset),
  ).resolves.toBe("-2px");
  await row.hover();
  expect(await settledBackground(cell)).toBe(surface);
});

/** 列ごとの末尾の見本の要素の、前の要素・位置・外観。`cardGap` は、最初の列のカードどうしの間隔 */
const measureColumnFooters = (
  page: Page,
): Promise<{
  cardGap: number;
  footers: Array<{
    text: string;
    after: string;
    gap: number;
    toBottom: number;
    cursor: string;
  }>;
}> =>
  page.evaluate(() => {
    const existing = <T>(value: T | null | undefined): T => {
      if (value === null || value === undefined) {
        throw new Error("列の末尾の見本の要素が無い");
      }
      return value;
    };
    const rectOf = (element: Element | null | undefined): DOMRect =>
      existing(element).getBoundingClientRect();
    const board = existing(document.querySelector(".mdmark-view-board"));
    const innerBottom =
      rectOf(board).bottom -
      Number.parseFloat(getComputedStyle(board).paddingBottom);
    const [first, second] = document.querySelectorAll(".mdmark-view-card");
    return {
      cardGap: rectOf(second).top - rectOf(first).bottom,
      footers: [...document.querySelectorAll(".mdmark-view-column-footer")].map(
        (slot) => {
          const pager = existing(slot.querySelector(".story-pager"));
          const body = existing(slot.previousElementSibling);
          const last = body.matches(".mdmark-view-cards")
            ? body.lastElementChild
            : body;
          return {
            text: pager.textContent,
            after: body.className,
            gap: rectOf(pager).top - rectOf(last).bottom,
            toBottom: innerBottom - rectOf(pager).bottom,
            cursor: getComputedStyle(pager).cursor,
          };
        },
      ),
    };
  });

/** 差が 1px 以内か */
const expectClose = ({
  actual,
  expected,
}: {
  actual: number | undefined;
  expected: number;
}): void => {
  expect(Math.abs((actual ?? Number.NaN) - expected)).toBeLessThanOrEqual(1);
};

// 指定した件数を桁区切りで出し、指定の無い列はカードの数を出す（正常系（BoardColumnCounts））
test("test_board_column_counts", async () => {
  // 準備・実行
  const page = await open("board-column-counts");
  // 検証
  await expect(columnNames(page)).resolves.toEqual([
    "未着手",
    "進行中",
    "保留",
  ]);
  await expect(columnCounts(page)).resolves.toEqual(["1,234", "1", "0"]);
  await expect(
    page.locator(".mdmark-view-column-footer").count(),
  ).resolves.toBe(0);
});

// 末尾の要素を、カードの一覧か 0 件の枠線の後に、カードどうしと同じ間隔で出す（正常系（BoardColumnFooters））
test("test_board_column_footers", async () => {
  // 準備・実行
  const page = await open("board-column-footers");
  // 検証
  const { cardGap, footers } = await measureColumnFooters(page);
  expect(footers.map(({ after }) => after)).toEqual([
    "mdmark-view-cards",
    "mdmark-view-cards",
    "mdmark-view-column-empty",
  ]);
  for (const { text, gap, cursor } of footers) {
    expect(text).toBe("前へ1 / 25 ページ次へ");
    expectClose({ actual: gap, expected: cardGap });
    expect(cursor).not.toBe("grab");
  }
  await expect(
    page
      .locator(".mdmark-view-column")
      .first()
      .evaluate((column) => getComputedStyle(column).cursor),
  ).resolves.toBe("grab");
});

// 高さに収まらない列の末尾の要素をボードの下端に留め、収まる列ではカードか枠線の直後に出す（正常系（FillBoardColumnFooters））
test("test_fill_board_column_footers", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--fill-board-column-footers",
    viewport: { width: 800, height: 600 },
  });
  // 検証
  const fill = await measureFill(page);
  expect(fill.height).toBe(240);
  expect(fill.hiddenHeight).toBeGreaterThan(0);
  const { cardGap, footers } = await measureColumnFooters(page);
  expect(footers).toHaveLength(3);
  expectClose({ actual: footers[0]?.toBottom, expected: 0 });
  for (const { gap } of footers.slice(1)) {
    expectClose({ actual: gap, expected: cardGap });
  }
});

// 高さに収めて縦に並べたボードで、表示している列の末尾の要素をボードの下端に留める（正常系（FillStackedColumnFooters））
test("test_fill_stacked_column_footers", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-view--fill-stacked-column-footers",
    viewport: NARROW_VIEW,
  });
  // 検証
  await expect(
    page.locator(".mdmark-view-board.is-stacked").count(),
  ).resolves.toBe(1);
  const fill = await measureFill(page);
  expect(fill.height).toBe(240);
  expect(fill.hiddenHeight).toBeGreaterThan(0);
  const { footers } = await measureColumnFooters(page);
  expect(footers).toHaveLength(3);
  expectClose({ actual: footers[0]?.toBottom, expected: 0 });
});
