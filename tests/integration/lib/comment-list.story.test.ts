import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { textContaining, textMatching } from "../../matchers.ts";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 狭い幅の画面 */
const NARROW = { width: 390, height: 844 };
/** 押せる大きさの最小（px） */
const MIN_TARGET_PX = 24;
/** チェックボックスの label の幅と高さ（px） */
const CHECK_LABEL_PX = 32;

/** コメントの一覧のストーリーを開く */
const open = ({
  id,
  viewport,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-commentlist--${id}`, viewport });
};

/** 選択のバーの件数・すべて選択の状態・操作のボタンの押せるか */
const barState = (
  page: Page,
): Promise<{
  count: string;
  all: { checked: boolean; indeterminate: boolean };
  actions: Array<{ label: string; disabled: boolean }>;
}> => {
  return page.evaluate(() => {
    const all = document.querySelector<HTMLInputElement>(
      "input[data-select-all]",
    );
    return {
      count:
        document
          .querySelector(".mdmark-comment-list-count")
          ?.textContent.trim() ?? "",
      all: {
        checked: all?.checked ?? false,
        indeterminate: all?.indeterminate ?? false,
      },
      actions: [
        ...document.querySelectorAll<HTMLButtonElement>(
          ".mdmark-comment-list-actions button",
        ),
      ].map((button) => ({
        label: button.textContent.trim(),
        disabled: button.disabled,
      })),
    };
  });
};

/** 選んだコメントの ID */
const selectedIds = (page: Page): Promise<string[]> => {
  return page
    .locator(".mdmark-comment-list-items input[type=checkbox]:checked")
    .evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLElement).dataset["id"] ?? ""),
    );
};

// 2 つの文書の 3 件の一覧で開く（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await open({ id: "default" });
  // 検証
  const heads = await page
    .locator(".mdmark-comment-list-doc-head")
    .allInnerTexts();
  expect(heads.map((head) => head.replace(/\s+/g, " ").trim())).toEqual([
    textMatching(/導入の手順.*2 件/),
    textMatching(/設定.*1 件/),
  ]);
  await expect(barState(page)).resolves.toEqual({
    count: textContaining("0 件選択中"),
    all: { checked: false, indeterminate: false },
    actions: [
      { label: "コピー", disabled: true },
      { label: "Issue 起票", disabled: true },
    ],
  });
  await expect(
    page.locator(".mdmark-comment-body").first().innerText(),
  ).resolves.toContain("<b>3</b>");
  await expect(
    page.locator(".mdmark-comment-list-items b").count(),
  ).resolves.toBe(0);
  const checks = await page
    .locator("label.mdmark-comment-list-check")
    .evaluateAll((labels) =>
      labels.map((label) => {
        const input = label.querySelector("input");
        const { width, height } = label.getBoundingClientRect();
        return {
          label: getComputedStyle(label).cursor,
          input: input ? getComputedStyle(input).cursor : "",
          size: [width, height],
        };
      }),
    );
  expect(checks).toHaveLength(4);
  for (const check of checks) {
    expect(check).toEqual({
      label: "pointer",
      input: "pointer",
      size: [CHECK_LABEL_PX, CHECK_LABEL_PX],
    });
  }
});

// 1 件目と 3 件目を選んだ一覧で開く（正常系（Selected））
test("test_selected", async () => {
  // 準備・実行
  const page = await open({ id: "selected" });
  // 検証
  const ids = await selectedIds(page);
  expect(ids).toHaveLength(2);
  await expect(barState(page)).resolves.toEqual({
    count: textContaining("2 件選択中"),
    all: { checked: false, indeterminate: true },
    actions: [
      { label: "コピー", disabled: false },
      { label: "Issue 起票", disabled: false },
    ],
  });
  const backgrounds = await page
    .locator(".mdmark-comment-list-item")
    .evaluateAll((items) =>
      items.map((item) => ({
        selected: item.classList.contains("is-selected"),
        background: getComputedStyle(item).backgroundColor,
      })),
    );
  const selected = backgrounds.filter((item) => item.selected);
  const other = backgrounds.filter((item) => !item.selected);
  expect(selected).toHaveLength(2);
  expect(selected[0]?.background).not.toBe(other[0]?.background);
});

// 2 件目を修正している一覧で開く（正常系（Editing））
test("test_editing", async () => {
  // 準備・実行
  const page = await open({ id: "editing" });
  // 検証
  const editor = page.locator(".mdmark-comment-list-editor");
  await expect(editor.count()).resolves.toBe(1);
  await expect(
    editor.locator("textarea").getAttribute("aria-label"),
  ).resolves.toBe("本文を修正する");
  await expect(editor.locator("textarea").inputValue()).resolves.not.toBe("");
  await expect(
    editor
      .locator(".mdmark-comment-list-editor-actions button")
      .allInnerTexts(),
  ).resolves.toEqual(["キャンセル", "保存"]);
  await expect(
    editor.locator(".mdmark-comment-quote").innerText(),
  ).resolves.not.toBe("");
  const fontSize = await editor
    .locator("textarea")
    .evaluate((textarea) =>
      Number.parseFloat(getComputedStyle(textarea).fontSize),
    );
  expect(fontSize).toBeGreaterThanOrEqual(16);
});

// コメントが 0 件の一覧で開く（正常系（Empty））
test("test_empty", async () => {
  // 準備・実行
  const page = await open({ id: "empty" });
  // 検証
  await expect(
    page.locator("#storybook-root .mdmark").innerText(),
  ).resolves.toBe("コメントはありません。");
  await expect(page.locator(".mdmark-comment-list-bar").count()).resolves.toBe(
    0,
  );
  await expect(page.locator("input[type=checkbox]").count()).resolves.toBe(0);
});

// 長い値の一覧を幅 390px で開く（正常系（LongValues））
test("test_long_values", async () => {
  // 準備・実行
  const page = await open({ id: "long-values", viewport: NARROW });
  // 検証
  await expect(pageOverflows(page)).resolves.toBe(false);
  const outside = await page.evaluate(() => {
    const root = document.querySelector(".mdmark-comment-list");
    const right = root?.getBoundingClientRect().right ?? 0;
    return [
      ...document.querySelectorAll(
        ".mdmark-comment-list-doc-head, .mdmark-comment-quote, .mdmark-comment-body",
      ),
    ].filter((text) => text.getBoundingClientRect().right > right + 1).length;
  });
  expect(outside).toBe(0);
  const { bar, buttons } = await page.evaluate(() => {
    const barBox = document
      .querySelector(".mdmark-comment-list-bar")
      ?.getBoundingClientRect();
    return {
      bar: { left: barBox?.left ?? 0, right: barBox?.right ?? 0 },
      buttons: [
        ...document.querySelectorAll(".mdmark-comment-list-actions button"),
      ].map((button) => {
        const box = button.getBoundingClientRect();
        return {
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height,
        };
      }),
    };
  });
  expect(buttons).toHaveLength(2);
  for (const button of buttons) {
    expect(button.left).toBeGreaterThanOrEqual(bar.left - 1);
    expect(button.right).toBeLessThanOrEqual(bar.right + 1);
    expect(button.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(button.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  }
});

/** 文書に紐付かないまとまり（先頭のまとまり）の状態 */
const unanchoredGroup = (
  page: Page,
): Promise<{
  first: boolean;
  label: string | null;
  head: string | null;
  quotes: number;
  checks: string[];
}> => {
  return page.evaluate(() => {
    const group = document.querySelector(
      ".mdmark-comment-list-doc.is-unanchored",
    );
    if (!group) {
      return { first: false, label: null, head: null, quotes: -1, checks: [] };
    }
    const head = group.querySelector(".mdmark-comment-list-doc-head");
    return {
      first: group === document.querySelector(".mdmark-comment-list-doc"),
      label:
        group.getAttribute("role") === "group"
          ? group.getAttribute("aria-label")
          : null,
      head: head ? head.textContent.replace(/\s+/g, " ").trim() : null,
      quotes: group.querySelectorAll(".mdmark-comment-quote").length,
      checks: [...group.querySelectorAll("input[type=checkbox]")].map(
        (input) => input.getAttribute("aria-label") ?? "",
      ),
    };
  });
};

// docId を持たない 2 件と 2 つの文書の 2 件の一覧で開く（正常系（Unanchored））
test("test_unanchored", async () => {
  // 準備・実行
  const page = await open({ id: "unanchored" });
  // 検証
  await expect(unanchoredGroup(page)).resolves.toEqual({
    first: true,
    label: "その他のコメント",
    head: null,
    quotes: 0,
    checks: [
      "このページの手順を 3 つに分けて、最初… のコメントを選ぶ",
      "用語の表記をそろえる のコメントを選ぶ",
    ],
  });
  await expect(
    page.locator(".mdmark-comment-list-doc:not(.is-unanchored)").count(),
  ).resolves.toBe(2);
});

// docId を持たないまとまりに見出しを指定した一覧で開く（正常系（UnanchoredTitled））
test("test_unanchored_titled", async () => {
  // 準備・実行
  const page = await open({ id: "unanchored-titled" });
  // 検証
  const group = await unanchoredGroup(page);
  expect(group.label).toBe("ページ全体へのコメント");
  expect(group.head).toMatch(/ページ全体へのコメント.*2 件/);
  const level = await page
    .locator(".is-unanchored .mdmark-comment-list-doc-head")
    .evaluate((head) => head.tagName);
  expect(level).toBe("H3");
});

// docId を持たない長い本文の 1 件を幅 390px で開く（正常系（UnanchoredLong））
test("test_unanchored_long", async () => {
  // 準備・実行
  const page = await open({ id: "unanchored-long", viewport: NARROW });
  // 検証
  await expect(pageOverflows(page)).resolves.toBe(false);
  const group = await unanchoredGroup(page);
  expect(group.checks).toEqual(["参考: https://cdn.jsde… のコメントを選ぶ"]);
  const outside = await page.evaluate(() => {
    const root = document.querySelector(".mdmark-comment-list");
    const right = root?.getBoundingClientRect().right ?? 0;
    const body = document.querySelector(".mdmark-comment-body");
    return (body?.getBoundingClientRect().right ?? 0) > right + 1;
  });
  expect(outside).toBe(false);
});

/** 元に戻す行の状態 */
const removedRow = ({
  page,
  id,
}: {
  page: Page;
  id: string;
}): Promise<{
  text: string;
  restore: { label: string | null; height: number } | null;
  checkbox: boolean;
  itemButtons: number;
  slots: number;
}> => {
  return page.evaluate((key) => {
    const row = document.querySelector(
      `li.mdmark-comment-list-item.is-removed[data-id="${key}"]`,
    );
    const restore = row?.querySelector<HTMLButtonElement>(
      "button[data-restore]",
    );
    return {
      text: row?.textContent ?? "",
      restore: restore
        ? {
            label: restore.getAttribute("aria-label"),
            height: restore.getBoundingClientRect().height,
          }
        : null,
      checkbox: row?.querySelector("input[type=checkbox]") !== null,
      itemButtons:
        row?.querySelectorAll("button[data-item-action]").length ?? -1,
      slots:
        row?.querySelectorAll(
          ".mdmark-comment-list-lead, .mdmark-comment-list-body, .mdmark-comment-list-footer",
        ).length ?? -1,
    };
  }, id);
};

/** 押せる高さの最小（px） */
const MIN_RESTORE_PX = 32;

// 1・2 件目を選び、2 件目を元に戻す行にした一覧で開く（正常系（Removed））
test("test_removed", async () => {
  // 準備・実行
  const page = await open({ id: "removed" });
  // 検証
  const row = await removedRow({ page, id: "c-2" });
  expect(row.text).toContain("削除しました");
  expect(row.restore?.label).toBe("配布物を読み込む のコメントを元に戻す");
  expect(row.restore?.height).toBeGreaterThanOrEqual(MIN_RESTORE_PX);
  expect(row.checkbox).toBe(false);
  expect(row.itemButtons).toBe(0);
  await expect(barState(page)).resolves.toMatchObject({
    count: textContaining("1 件選択中"),
    all: { checked: false, indeterminate: true },
  });
});

/** スロットを持つ行の中身の状態 */
const slotRows = (
  page: Page,
): Promise<
  Array<{
    id: string;
    lead: boolean;
    body: string;
    footer: string;
    mainBody: boolean;
    mainQuote: boolean;
  }>
> => {
  return page.evaluate(() => {
    /** 行の中の要素の文字（無ければ空） */
    const textIn = ({
      row,
      selector,
    }: {
      row: Element;
      selector: string;
    }): string => row.querySelector(selector)?.textContent.trim() ?? "";
    /** 行の中に要素があるか */
    const has = ({
      root,
      selector,
    }: {
      root: Element | null;
      selector: string;
    }): boolean => root?.querySelector(selector) != null;
    return [
      ...document.querySelectorAll<HTMLElement>(
        "li.mdmark-comment-list-item:not(.is-removed)",
      ),
    ].map((row) => {
      const main = row.querySelector(".mdmark-comment-list-main");
      return {
        id: row.dataset["id"] ?? "",
        lead: has({ root: row, selector: ".mdmark-comment-list-lead > *" }),
        body: textIn({ row, selector: ".mdmark-comment-list-body" }),
        footer: textIn({ row, selector: ".mdmark-comment-list-footer" }),
        mainBody: has({ root: main, selector: ".mdmark-comment-body" }),
        mainQuote: has({ root: main, selector: ".mdmark-comment-quote" }),
      };
    });
  });
};

// 行の頭・本文・本文の下にアプリの見本の中身を入れた一覧で開く（正常系（RowSlots））
test("test_row_slots", async () => {
  // 準備・実行
  const page = await open({ id: "row-slots" });
  // 検証
  const rows = await slotRows(page);
  expect(rows.map((row) => row.id)).toEqual(["c-1", "c-2"]);
  for (const row of rows) {
    expect(row.lead).toBe(true);
    expect(row.body).not.toBe("");
    expect(row.mainBody).toBe(false);
    expect(row.mainQuote).toBe(true);
  }
  expect(rows.map((row) => row.footer)).toEqual([
    "",
    textContaining("箇所を解除"),
  ]);
});

// RowSlots で 2 件目を元に戻す行にした一覧で開く（正常系（RowSlotsRemoved））
test("test_row_slots_removed", async () => {
  // 準備・実行
  const page = await open({ id: "row-slots-removed" });
  // 検証
  const row = await removedRow({ page, id: "c-2" });
  expect(row.text).toContain("削除しました");
  expect(row.slots).toBe(0);
  expect(row.checkbox).toBe(false);
  const rows = await slotRows(page);
  expect(rows.map((item) => item.id)).toEqual(["c-1"]);
});

// RowSlots を幅 390px で開く（正常系（RowSlotsNarrow））
test("test_row_slots_narrow", async () => {
  // 準備・実行
  const page = await open({ id: "row-slots-narrow", viewport: NARROW });
  // 検証
  await expect(pageOverflows(page)).resolves.toBe(false);
  const boxes = await page.evaluate(() => {
    const root = document.querySelector(".mdmark-comment-list");
    const right = root?.getBoundingClientRect().right ?? 0;
    return [
      ...document.querySelectorAll<HTMLElement>("li.mdmark-comment-list-item"),
    ].map((row) => {
      const check = row
        .querySelector(".mdmark-comment-list-check")
        ?.getBoundingClientRect();
      const lead = row
        .querySelector(".mdmark-comment-list-lead")
        ?.getBoundingClientRect();
      const outside = [
        ...row.querySelectorAll(
          ".mdmark-comment-list-lead, .mdmark-comment-list-body, .mdmark-comment-list-footer",
        ),
      ].filter((slot) => slot.getBoundingClientRect().right > right + 1).length;
      return {
        leadBesideCheck:
          check !== undefined &&
          lead !== undefined &&
          lead.left >= check.right - 1 &&
          lead.top < check.bottom,
        outside,
      };
    });
  });
  expect(boxes).toHaveLength(2);
  for (const box of boxes) {
    expect(box).toEqual({ leadBesideCheck: true, outside: 0 });
  }
});

/** 引用を切る行数 */
const QUOTE_LINES = 2;

/** コメントの場所の文字・場所の次の要素のクラス・引用の高さと行数分の高さ */
const locationState = ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<{
  location: string | null;
  bold: boolean;
  next: string;
  quote: QuoteSize | null;
}> => {
  return page.evaluate((target) => {
    const location = document.querySelector(
      `${target} > .mdmark-comment-list-location:first-child`,
    );
    const quote = document.querySelector<HTMLElement>(
      `${target} .mdmark-comment-quote`,
    );
    const size = (element: HTMLElement) => ({
      height: element.clientHeight,
      scrollHeight: element.scrollHeight,
      lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
    });
    return {
      location: location ? location.textContent : null,
      bold: Boolean(location?.querySelector("b")),
      next: location?.nextElementSibling?.className ?? "",
      quote: quote ? size(quote) : null,
    };
  }, selector);
};

/** 引用の高さ */
type QuoteSize = { height: number; scrollHeight: number; lineHeight: number };

/** 引用が指定した行数で切れているか確かめる */
const expectClamped = (quote: QuoteSize | null): void => {
  expect(quote).not.toBeNull();
  expect(quote?.height ?? 0).toBeLessThanOrEqual(
    (quote?.lineHeight ?? 0) * QUOTE_LINES + 1,
  );
  expect(quote?.scrollHeight ?? 0).toBeGreaterThan((quote?.height ?? 0) + 1);
};

/** 箇所へ移るボタンのセレクタ */
const mainSelector = (id: string): string =>
  `.mdmark-comment-list-main[data-id="${id}"]`;

// 場所を持つコメントと持たないコメントを、引用を 2 行で切った一覧で開く（正常系（LocationQuoteLines））
test("test_location_quote_lines", async () => {
  // 準備・実行
  const page = await open({ id: "location-quote-lines" });
  // 検証: 場所は引用の上（引用を持たないコメントは本文の上）
  const thread = await locationState({ page, selector: mainSelector("u-1") });
  expect(thread.location).toBe("スレッド › 返信");
  expect(thread.next).toContain("mdmark-comment-body");
  const first = await locationState({ page, selector: mainSelector("c-1") });
  expect(first.location).toBe("<b>準備</b>");
  expect(first.bold).toBe(false);
  expect(first.next).toContain("mdmark-comment-quote");
  const second = await locationState({ page, selector: mainSelector("c-2") });
  expect(second.location).toBe("手順 › 2 段目");
  expect(second.next).toContain("mdmark-comment-quote");
  // 検証: 場所を持たないコメントと元に戻す行は場所を描かない
  await expect(
    page
      .locator(`${mainSelector("u-2")} .mdmark-comment-list-location`)
      .count(),
  ).resolves.toBe(0);
  await expect(
    page
      .locator(
        'li.mdmark-comment-list-item.is-removed[data-id="c-3"] .mdmark-comment-list-location',
      )
      .count(),
  ).resolves.toBe(0);
  // 検証: 長い引用は 2 行で切る
  expectClamped(first.quote);
  const clamp = await page
    .locator(`${mainSelector("c-1")} .mdmark-comment-quote`)
    .evaluate((element) => ({
      lines: getComputedStyle(element).webkitLineClamp,
      overflow: getComputedStyle(element).overflow,
    }));
  expect(clamp).toEqual({ lines: String(QUOTE_LINES), overflow: "hidden" });
});

// 場所を持つコメントの修正中の一覧で開く（正常系（LocationEditing））
test("test_location_editing", async () => {
  // 準備・実行
  const page = await open({ id: "location-editing" });
  // 検証: 場所は入力欄の先頭で、引用は切らない
  const editor = await locationState({
    page,
    selector: ".mdmark-comment-list-editor",
  });
  expect(editor.location).toBe("<b>準備</b>");
  expect(editor.next).toContain("mdmark-comment-quote");
  expect(editor.quote).not.toBeNull();
  const quote = editor.quote ?? { height: 0, scrollHeight: 0, lineHeight: 0 };
  expect(quote.scrollHeight).toBeLessThanOrEqual(quote.height + 1);
  expect(quote.height).toBeGreaterThan(quote.lineHeight * QUOTE_LINES + 1);
});

// 長い場所のコメントを幅 390px で開く（正常系（LocationLongNarrow））
test("test_location_long_narrow", async () => {
  // 準備・実行
  const page = await open({ id: "location-long-narrow", viewport: NARROW });
  // 検証: 場所は折り返して全文を描き、引用だけを 2 行で切る
  await expect(pageOverflows(page)).resolves.toBe(false);
  const state = await locationState({ page, selector: mainSelector("c-9") });
  expect(state.location).toContain(
    "WORKSPACE-20261128-mdmark-custom-elements-app-options-0000000001",
  );
  const location = await page
    .locator(`${mainSelector("c-9")} .mdmark-comment-list-location`)
    .evaluate((element) => {
      const box = element.getBoundingClientRect();
      const root = document
        .querySelector(".mdmark-comment-list")
        ?.getBoundingClientRect();
      return {
        lines: Math.round(
          box.height / Number.parseFloat(getComputedStyle(element).lineHeight),
        ),
        clipped: element.scrollHeight > element.clientHeight + 1,
        inside: box.right <= (root?.right ?? 0) + 1,
      };
    });
  expect(location.lines).toBeGreaterThan(1);
  expect(location.clipped).toBe(false);
  expect(location.inside).toBe(true);
  expectClamped(state.quote);
});
