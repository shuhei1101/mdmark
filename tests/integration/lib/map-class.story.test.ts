import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { LONG_NAME } from "../../unit/helpers/map.ts";
import { LONG_ID, LONG_KIND } from "../../unit/helpers/map-long-labels.ts";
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
  overlaps,
  pageOverflows,
  targetSizeViolations,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 図を開く画面の大きさ（図の全体を表示する）
const WIDE = { width: 1920, height: 1000 };

/** ストーリーを開く */
const openStory = ({
  id,
  viewport = WIDE,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-mapclass--${id}`, viewport });
};

/** 要素の矩形（ページの座標） */
const rectOf = ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<Box> => {
  return page.locator(selector).evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
    };
  });
};

/** ノードと線の、薄くしたか */
const dimsOf = (page: Page) => {
  return page
    .locator(
      ".mdmark-diagram-stage :is(.mdmark-diagram-node[data-node], path.mdmark-diagram-wire[data-wire])",
    )
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id:
          element.getAttribute("data-node") ??
          element.getAttribute("data-wire") ??
          "",
        dim: element.classList.contains("map-dim"),
      })),
    );
};

/** 表示しているノードのうち、どの 2 つも重ならないことを確かめる */
const expectNoOverlap = async (page: Page): Promise<void> => {
  const boxes = await page
    .locator(".mdmark-diagram-stage > .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect();
        return {
          id: element.getAttribute("data-node") ?? "",
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
        };
      }),
    );
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(overlaps({ a, b }), `${a.id} と ${b.id}`).toBe(false);
};

/** 幅 390px の置き場所では、表示する枠の中で横にスクロールし、ページははみ出さない */
const expectNarrow = async (page: Page): Promise<void> => {
  const viewport = await page
    .locator(".mdmark-diagram-viewport")
    .evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
  expect(viewport.scroll).toBeGreaterThan(viewport.client);
  await expect(pageOverflows(page)).resolves.toBe(false);
};

// クラスのメンバーの区画・注釈・関係の端の形と多重度・namespace・ノートを描き、ノードが重ならない（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証
  await expectNoOverlap(page);
  await expect(
    page.locator('[data-node="図形"] .map-class-annotation').innerText(),
  ).resolves.toBe("«interface»");
  await expect(
    page
      .locator('[data-node="基本図形"] .map-class-members[role="list"]')
      .count(),
  ).resolves.toBe(2);
  await expect(
    page.locator(".map-class-ends [data-end-shape]").count(),
  ).resolves.toBe(6);
  await expect(page.locator(".map-class-card").count()).resolves.toBe(2);
  await expect(
    page.locator('[data-node="note_1"] .mdmark-diagram-node-kind').innerText(),
  ).resolves.toContain("ノート");
  const group = await rectOf({
    page,
    selector: '.map-group[data-group="形状"]',
  });
  for (const id of ["図形", "基本図形", "円"]) {
    const box = await rectOf({ page, selector: `[data-node="${id}"]` });
    expect(box.left >= group.left && box.right <= group.right, id).toBe(true);
  }
});

// 「基本図形」のメンバーを閉じると、名前と山形だけの開閉のボタンの 1 行になる（正常系（MembersCollapsed））
test("test_members_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "members-collapsed" });
  // 検証
  const toggle = page.locator('[data-node="基本図形"] button.map-class-toggle');
  await expect(toggle.innerText()).resolves.toBe("");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(
    page.locator('[data-node="基本図形"] .map-class-member').count(),
  ).resolves.toBe(0);
});

// namespace「形状」の中へ入ると、外のクラスが薄い（正常系（Entered））
test("test_entered", async () => {
  // 準備・実行
  const page = await openStory({ id: "entered" });
  // 検証
  const shown = await page
    .locator(".mdmark-diagram-stage > .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      elements
        .filter((element) => !element.classList.contains("map-faded"))
        .map((element) => element.getAttribute("data-node")),
    );
  expect(shown.sort()).toEqual(["図形", "基本図形", "円"].sort());
});

// namespace「形状」を閉じると、名前の行の下に「クラス 3 件」の行を持つ 1 つのノードになる（正常系（NamespaceCollapsed））
test("test_namespace_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "namespace-collapsed" });
  // 検証
  await expectCountBelowTitle({
    page,
    selector: '.map-closed-group[data-group="形状"]',
    text: "クラス 3 件",
  });
});

// 「図面」と「円」を選ぶと、2 本の最短の経路のクラスと関係のほかが薄い（正常系（PathSelected））
test("test_path_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "path-selected" });
  // 検証
  const marks = await dimsOf(page);
  for (const id of ["図面", "円", "基本図形", "一覧", "r2", "r3", "r4", "r7"])
    expect(marks.find((mark) => mark.id === id)?.dim, id).toBe(false);
  for (const id of ["描画器", "図形", "r1", "r5", "r6"])
    expect(marks.find((mark) => mark.id === id)?.dim, id).toBe(true);
});

// ヒントをオフにすると、説明のマーカーとメンバーの説明のボタンが無い（正常系（HintsOff））
test("test_hints_off", async () => {
  // 準備・実行
  const page = await openStory({ id: "hints-off" });
  // 検証
  await expect(page.locator("button.map-class-note").count()).resolves.toBe(0);
  await expect(
    page.locator(".mdmark-diagram-stage .mdmark-diagram-info").count(),
  ).resolves.toBe(0);
  await expect(
    page.locator('[data-node="基本図形"] .map-class-member').count(),
  ).resolves.toBe(3);
});

// 幅 390px の置き場所（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openStory({
    id: "narrow",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  await expectNarrow(page);
});

// クラスのノード・メンバーの区画・開閉のボタンは、スクリーンリーダー向けの名前と役割を持つ（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証
  const hit = page.locator(
    '.mdmark-diagram-node[data-node="基本図形"] > .mdmark-diagram-node-hit',
  );
  await expect(hit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(hit.getAttribute("aria-label")).resolves.toBe("基本図形");
  await expect(
    page
      .locator('[data-node="基本図形"] .map-class-member[role="listitem"]')
      .count(),
  ).resolves.toBe(3);
  await expect(
    page
      .locator('[data-node="基本図形"] button.map-class-toggle')
      .getAttribute("aria-label"),
  ).resolves.toBe("基本図形のメンバーを閉じる");
  await expect(
    page
      .locator('[data-node="基本図形"] button.map-class-note')
      .getAttribute("aria-label"),
  ).resolves.toBe("描くの説明");
  // メンバーの説明のボタンの上のポインターは、ほかのボタンと同じ pointer（help にしない）
  await expect(
    page
      .locator('[data-node="基本図形"] button.map-class-note')
      .evaluate((button) => getComputedStyle(button).cursor),
  ).resolves.toBe("pointer");
  await expect(
    page.locator(".map-class-ends").getAttribute("aria-hidden"),
  ).resolves.toBe("true");
});

// click・link の行のクラスは、クラスの全体が本文のリンクになる（正常系（LinkedClass））
test("test_linked_class", async () => {
  // 準備・実行
  const page = await openStory({ id: "linked-class" });
  // 検証
  await expect(
    page
      .locator('[data-node="図面"] a.mdmark-diagram-node-link')
      .getAttribute("href"),
  ).resolves.toBe("https://example.com/drawing");
  await expect(
    page.locator("a.mdmark-diagram-node-link").count(),
  ).resolves.toBe(1);
});

/** セレクタに当たる全ての要素の矩形（ページの座標） */
const rectsOf = ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<Box[]> => {
  return page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return {
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
      };
    }),
  );
};

/** クラスのメンバーの文字が、行とクラスのノードの中に収まる */
const expectMembersInside = async ({
  page,
  id,
}: {
  page: Page;
  id: string;
}): Promise<void> => {
  const node = await rectOf({
    page,
    selector: `.mdmark-diagram-node[data-node="${id}"]`,
  });
  const rows = await page
    .locator(`[data-node="${id}"] .map-class-member`)
    .evaluateAll((elements) =>
      elements.map((element) => {
        const row = element.getBoundingClientRect();
        const text = (
          element.querySelector(".map-class-text") as HTMLElement
        ).getBoundingClientRect();
        return { row: row.bottom, text: text.bottom, right: text.right };
      }),
    );
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.text).toBeLessThanOrEqual(row.row + 0.5);
    expect(row.text).toBeLessThanOrEqual(node.bottom + 0.5);
    expect(row.right).toBeLessThanOrEqual(node.right + 0.5);
  }
};

// 長いメンバー・型の引数・補足の幅・長いラベルを、クラス・ノート・namespace のタイトルと重ねずに描く（正常系（LongMembers））
test("test_long_members", async () => {
  // 準備・実行
  const page = await openStory({ id: "long-members" });
  // 検証
  await expectNoOverlap(page);
  for (const id of ["検索", "時間範囲", "設定"])
    await expectMembersInside({ page, id });
  const texts = await page.locator(".map-class-text").allTextContents();
  expect(texts).toContain("時間範囲(期間) tuple<int, int>");
  expect(texts).toContain("対応: dict<str, list<int>>");
  const setting = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="設定"]',
  });
  expect(setting.right - setting.left).toBeCloseTo(320, 0);
  const avoid = [
    ...(await rectsOf({ page, selector: ".mdmark-diagram-node[data-node]" })),
    ...(await rectsOf({
      page,
      selector: '[data-group="変換"] .map-group-head',
    })),
  ];
  const labels = await rectsOf({ page, selector: "text.map-class-label" });
  expect(labels).toHaveLength(3);
  for (const [i, label] of labels.entries()) {
    for (const other of avoid)
      expect(overlaps({ a: label, b: other })).toBe(false);
    for (const other of labels.slice(i + 1))
      expect(overlaps({ a: label, b: other })).toBe(false);
  }
});

// クラスの名前・メンバー・関係のラベル・ノート・namespace のタイトルを改行し、多重度は空白にした 1 行で出す（正常系（LineBreaks））
test("test_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "class", reader });
  await expectNoBreakTags({ label: "class", reader });
  await expectFlowApart({ kind: "class", reader });
  // 検証: 改行を持つメンバーの行の間隔が、折り返した行と同じ
  const members = (await reader.texts({ selector: ".map-class-text" })).filter(
    ({ tops }) => tops.length > 1,
  );
  const lineHeight = await page
    .locator(".map-class-text")
    .first()
    .evaluate((text) => Number.parseFloat(getComputedStyle(text).lineHeight));
  expect(members).toHaveLength(2);
  for (const { tops, content } of members)
    expect(Number(tops[1]) - Number(tops[0]), content).toBeCloseTo(
      lineHeight,
      1,
    );
});

/** 長い名前の見本の、クラスの名前 */
const LONG_CLASS_NAMES = [
  LONG_NAME,
  LONG_ID,
  LONG_NAME,
  LONG_NAME,
  "注文",
  "在庫",
  "状態",
  "請求",
];

// 長い名前を種類のラベルの左の幅で折り返して全文を描き、区画がその下から始まり、長い種類のラベルのみを 1 行で省略する（正常系（LongNames））
test("test_long_names", async () => {
  // 準備・実行
  const page = await openStory({ id: "long-names" });
  // 検証
  const reader = figureReaderOf(page);
  const names = await expectWrappedTexts({
    label: "クラスの名前",
    reader,
    selector: ".mdmark-diagram-node-name",
    holder: ".mdmark-diagram-node-name",
    contents: LONG_CLASS_NAMES,
  });
  await expectTextsClear({
    label: "クラスの名前",
    reader,
    texts: names,
    others: ".mdmark-diagram-node-kind, .map-class-member",
  });
  for (const { content, holder: row } of names)
    if (content.length === 2) expect(row.bottom - row.top, content).toBe(36);
  // 検証: 種類のラベル
  const labels = await page
    .locator(".map-class-annotation")
    .evaluateAll((elements) =>
      elements.map((element) => ({
        text: element.textContent,
        clipped: element.scrollWidth > element.clientWidth,
        ellipsis: getComputedStyle(element).textOverflow === "ellipsis",
        width: element.getBoundingClientRect().width,
        focusable: element.hasAttribute("tabindex"),
      })),
    );
  expect(labels).toHaveLength(6);
  for (const { text, clipped, ellipsis, width, focusable } of labels) {
    const long = text === `«${LONG_KIND}»`;
    expect(clipped, text).toBe(long);
    expect(focusable, text).toBe(long);
    expect(ellipsis, text).toBe(true);
    expect(width, text).toBeLessThanOrEqual(88);
  }
  await expectNoOverlap(page);
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 長い名前のクラスのメンバーを閉じると、名前の全文を描いたまま、名前の行のみの高さになる（正常系（LongNamesCollapsed））
test("test_long_names_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "long-names-collapsed" });
  // 検証
  const reader = figureReaderOf(page);
  await expectWrappedTexts({
    label: "クラスの名前",
    reader,
    selector: ".mdmark-diagram-node-name",
    holder: ".mdmark-diagram-node-name",
    contents: LONG_CLASS_NAMES,
  });
  for (const id of ["LongJa", LONG_ID, "LongEnum", "LongKind"]) {
    const node = `.mdmark-diagram-node[data-node="${id}"]`;
    await expect(
      page.locator(`${node} .map-class-member`).count(),
      id,
    ).resolves.toBe(0);
    const [box] = await boxesIn({ reader, selector: node });
    const [row] = await boxesIn({
      reader,
      selector: `${node} > .mdmark-diagram-node-name`,
    });
    // ノードの高さは、名前の行と上下の枠線
    expect(
      Math.abs(defined(box).bottom - defined(row).bottom),
      id,
    ).toBeLessThanOrEqual(2);
  }
});

// 省略した種類のラベルにフォーカスすると、ラベルの上に全文のツールチップが出る（正常系（AnnotationTip））
test("test_annotation_tip", async () => {
  // 準備・実行
  const page = await openStory({ id: "annotation-tip" });
  // 検証
  const label = page.locator(".map-class-annotation.is-truncated").first();
  const tip = page.locator('[role="tooltip"]:not([hidden])');
  await tip.waitFor();
  await expect(tip.count()).resolves.toBe(1);
  await expect(tip.textContent()).resolves.toBe(`«${LONG_KIND}»`);
  await expect(tip.getAttribute("id")).resolves.toBe(
    await label.getAttribute("aria-describedby"),
  );
  await expect(
    label.evaluate((element) => element === document.activeElement),
  ).resolves.toBe(true);
  const [tipBox, labelBox] = await Promise.all([
    tip.boundingBox(),
    label.boundingBox(),
  ]);
  if (!tipBox || !labelBox) throw new Error("ツールチップかラベルが見えない");
  expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(labelBox.y);
  expect(labelBox.height).toBeGreaterThanOrEqual(24);
});
