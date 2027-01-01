import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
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
  return holder.openStory({ id: `parts-maparchitecture--${id}`, viewport });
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

// service のアイコン・group のアイコンつきのタイトル・junction の点を描き、ノードが重ならない（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証
  await expectNoOverlap(page);
  for (const id of ["web", "api", "worker", "db", "files", "cdn"])
    await expect(
      page.locator(`[data-node="${id}"] .mdmark-diagram-node-kind svg`).count(),
      id,
    ).resolves.toBe(1);
  for (const id of ["cloud", "app"])
    await expect(
      page
        .locator(`.map-group[data-group="${id}"] .map-group-icon svg`)
        .count(),
      id,
    ).resolves.toBe(1);
  const hub = await rectOf({ page, selector: '[data-node="hub"]' });
  expect(Math.round(hub.right - hub.left)).toBe(16);
  const api = await rectOf({ page, selector: '[data-node="api"]' });
  const worker = await rectOf({ page, selector: '[data-node="worker"]' });
  expect(worker.top).toBeGreaterThan(api.bottom);
});

// group「アプリ」の中へ入ると、外の service が薄い（正常系（Entered））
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
  expect(shown.sort()).toEqual(["api", "worker"].sort());
});

// group「アプリ」を閉じると、名前の行の下に「service 2 件」の行を持つ 1 つのノードになる（正常系（GroupCollapsed））
test("test_group_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "group-collapsed" });
  // 検証
  await expectCountBelowTitle({
    page,
    selector: '.map-closed-group[data-group="app"]',
    text: "service 2 件",
  });
});

// 「API サーバー」を選ぶと、つながる 3 本の線と相手のほかが薄い（正常系（ServiceSelected））
test("test_service_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "service-selected" });
  // 検証
  const marks = await dimsOf(page);
  for (const id of ["api", "cdn", "worker", "hub", "r2", "r3", "r4"])
    expect(marks.find((mark) => mark.id === id)?.dim, id).toBe(false);
  for (const id of ["web", "db", "files", "r1", "r5", "r6"])
    expect(marks.find((mark) => mark.id === id)?.dim, id).toBe(true);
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

// service はフォーカスを受け、junction は「分岐点」の名前を持ちフォーカスを持たない（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証
  const hit = page.locator(
    '.mdmark-diagram-node[data-node="api"] > .mdmark-diagram-node-hit',
  );
  await expect(hit.getAttribute("tabindex")).resolves.toBe("0");
  const hub = page.locator('.mdmark-diagram-node[data-node="hub"]');
  await expect(hub.getAttribute("aria-label")).resolves.toBe("分岐点");
  await expect(hub.getAttribute("tabindex")).resolves.toBeNull();
  await expect(
    page.locator('[data-node="hub"] .mdmark-diagram-node-hit').count(),
  ).resolves.toBe(0);
});

// 対応表の外部のアイコン集の名前は Lucide のアイコンで、対応の無い名前は既定のアイコンで描き、記載の警告を出す（異常系（ExternalIcon））
test("test_external_icon", async () => {
  // 準備・実行
  const page = await openStory({ id: "external-icon" });
  // 検証
  const icons = await page
    .locator(".mdmark-diagram-stage .mdmark-diagram-node[data-node]")
    .evaluateAll((nodes) =>
      Object.fromEntries(
        nodes.map((node) => [
          node.getAttribute("data-node") ?? "",
          {
            icon:
              node
                .querySelector(".mdmark-map-icon")
                ?.getAttribute("data-icon") ?? null,
            svg: node.querySelector(".mdmark-diagram-node-kind svg") !== null,
          },
        ]),
      ),
    );
  expect(icons["fn"]).toEqual({ icon: "zap", svg: true });
  expect(icons["x"]).toEqual({ icon: "box", svg: true });
  const warning = page.locator(".mdmark-syntax-warning");
  await expect(warning.textContent()).resolves.toContain("logos:no-such-icon");
  await expect(warning.textContent()).resolves.not.toContain(
    "logos:aws-lambda`",
  );
});

// service の名前と group のタイトルが 2 行になり、2 行のタイトルの下に service が重ならずに並ぶ（正常系（LineBreaks））
test("test_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "architecture", reader });
  await expectNoBreakTags({ label: "architecture", reader });
  await expectFlowApart({ kind: "architecture", reader });
});
