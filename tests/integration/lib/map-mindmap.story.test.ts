import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import {
  expectAxisApart,
  expectLineTexts,
  expectNoBreakTags,
  figureReaderOf,
} from "../map-lines.ts";
import {
  createBrowserHolder,
  overlaps,
  pageOverflows,
  resolveColorIn,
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
  return holder.openStory({ id: `parts-mapmindmap--${id}`, viewport });
};

/** 描いた項目の data-node と矩形と薄くしたか */
const itemsOf = (page: Page) => {
  return page.locator(".map-mindmap-item").evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return {
        id: element.getAttribute("data-node") ?? "",
        dim: element.classList.contains("map-dim"),
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
      };
    }),
  );
};

/** 「課題」のうち記載順の番号が num の項目の data-node */
const issue = (num: number) => `n${String(num)}`;

// 根を左端に置き、子を右へ並べ、形状と枝の色で描き、項目が重ならない（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証
  const items = await itemsOf(page);
  expect(items).toHaveLength(14);
  for (const [i, a] of items.entries())
    for (const b of items.slice(i + 1))
      expect(overlaps({ a, b }), `${a.id} と ${b.id}`).toBe(false);
  const root = defined(items.find((item) => item.id === "root"));
  for (const item of items.filter((item) => item.id !== "root"))
    expect(item.left, item.id).toBeGreaterThan(root.left);
  await expect(
    page.locator(".map-mindmap-branches").getAttribute("data-arrange"),
  ).resolves.toBe("tidy");
  await expect(page.locator(".map-mindmap-toggle").count()).resolves.toBe(6);
  await expect(page.locator("[data-mindmap-enter]").count()).resolves.toBe(0);
  await expect(page.locator("path.map-mindmap-branch").count()).resolves.toBe(
    13,
  );
  await expect(
    page.locator('[data-node="利用者を増やす"]').getAttribute("data-shape"),
  ).resolves.toBe("plain");
  await expect(
    page.locator(".map-mindmap-item .mdmark-diagram-info").count(),
  ).resolves.toBe(2);
});

// 根を中央に置き、1 レイヤー目の枝を左右に分けて外へ広げる（正常系（Radial））
test("test_radial", async () => {
  // 準備・実行
  const page = await openStory({ id: "radial" });
  // 検証
  const items = await itemsOf(page);
  expect(items).toHaveLength(14);
  const root = defined(items.find((item) => item.id === "root"));
  const center = (root.left + root.right) / 2;
  const right = ["a1", "体制", "予算", "スケジュール"].filter((id) => {
    const box = defined(items.find((item) => item.id === id));
    return box.left > center;
  });
  expect(right).toHaveLength(2);
  await expect(
    page.locator(".map-mindmap-branches").getAttribute("data-arrange"),
  ).resolves.toBe("radial");
  await expect(page.locator(".map-mindmap-toggle").count()).resolves.toBe(6);
  // 開閉のボタンは項目の枠線の内側にある
  const inside = await page
    .locator('[data-node="体制"]')
    .evaluate((element) => {
      const item = element.getBoundingClientRect();
      const toggle = element
        .querySelector(".map-mindmap-toggle")
        ?.getBoundingClientRect();
      return (
        toggle !== undefined &&
        toggle.left >= item.left &&
        toggle.right <= item.right &&
        toggle.top >= item.top &&
        toggle.bottom <= item.bottom
      );
    });
  expect(inside).toBe(true);
});

// 「体制」を閉じると、項目の右上に子孫の数のバッジが出て、子孫が無い（正常系（Collapsed））
test("test_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "collapsed" });
  // 検証
  const toggle = page.locator('[data-mindmap-toggle="体制"]');
  await expect(
    page.locator('[data-node="体制"] .map-mindmap-count').innerText(),
  ).resolves.toBe("3");
  await expect(
    page
      .locator('[data-node="体制"] .map-mindmap-count')
      .getAttribute("aria-hidden"),
  ).resolves.toBe("true");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe(
    "体制の子孫 3 件を開く",
  );
  const ids = (await itemsOf(page)).map((item) => item.id);
  expect(ids).toHaveLength(11);
  expect(ids).not.toContain("人手が足りない");
});

// 「体制」を選ぶと、根からの道筋と子孫のほかが薄い（正常系（Selected））
test("test_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "selected" });
  // 検証
  const items = await itemsOf(page);
  const kept = items.filter((item) => !item.dim).map((item) => item.id);
  expect(kept.sort()).toEqual(
    ["root", "体制", issue(5), "人手が足りない", "担当の割り当て"].sort(),
  );
  await expect(
    page
      .locator('[data-node="体制"] > .mdmark-diagram-node-hit')
      .getAttribute("aria-label"),
  ).resolves.toBe("体制（選択中）");
});

// 形状の指定の無い「利用者を増やす」を選ぶと、根と「目的」と自身だけが残る（正常系（PlainSelected））
test("test_plain_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "plain-selected" });
  // 検証
  const kept = (await itemsOf(page))
    .filter((item) => !item.dim)
    .map((item) => item.id);
  expect(kept.sort()).toEqual(["root", "a1", "利用者を増やす"].sort());
});

// 補足の layout の色の面と閉じた状態（正常系（Colored））
test("test_colored", async () => {
  // 準備・実行
  const page = await openStory({ id: "colored" });
  // 検証
  const purpose = page.locator('[data-node="a1"]');
  await expect(purpose.getAttribute("class")).resolves.toContain(
    "map-mindmap-filled",
  );
  await expect(purpose.getAttribute("style")).resolves.toContain("purple");
  // 検証: 色を指定した 3 つの面と、四角と形状の指定の無い項目の縁が、指定した色で描かれる
  const colorsOf = async (id: string) =>
    page.locator(`[data-node="${id}"]`).evaluate((element) => {
      const style = getComputedStyle(element);
      return { face: style.backgroundColor, edge: style.borderTopColor };
    });
  const expected = async (name: string) => {
    const [face, edge] = await Promise.all(
      ["bg", "text"].map((part) =>
        resolveColorIn({
          page,
          selector: ".mdmark-diagram-stage",
          expression: `var(--mdmark-color-accent-${name}-${part})`,
        }),
      ),
    );
    return { face, edge };
  };
  expect(await colorsOf("a1")).toEqual(await expected("purple"));
  expect(await colorsOf("利用者を増やす")).toEqual(await expected("green"));
  expect((await colorsOf("スケジュール")).face).toBe(
    (await expected("red")).face,
  );
  await expect(
    page.locator('[data-mindmap-toggle="予算"]').getAttribute("aria-expanded"),
  ).resolves.toBe("false");
});

// 案内の手順 2: 全体の図のまま「人手が足りない」と根からそこまでの道筋のほかが薄い（正常系（Walked））
test("test_walked", async () => {
  // 準備・実行
  const page = await openStory({ id: "walked" });
  // 検証
  const items = await itemsOf(page);
  expect(items).toHaveLength(14);
  const kept = items.filter((item) => !item.dim).map((item) => item.id);
  expect(kept.sort()).toEqual(
    ["root", "体制", issue(5), "人手が足りない"].sort(),
  );
});

// ヒントをオフにすると、説明のマーカーが無い（正常系（HintsOff））
test("test_hints_off", async () => {
  // 準備・実行
  const page = await openStory({ id: "hints-off" });
  // 検証
  await expect(
    page.locator(".mdmark-diagram-stage .mdmark-diagram-info").count(),
  ).resolves.toBe(0);
  await expect(page.locator(".map-mindmap-item").count()).resolves.toBe(14);
});

// 幅 390px の置き場所では、等倍のまま表示する枠の中で横にスクロールし、ページははみ出さない（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openStory({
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
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 項目の押せる要素は名前と役割を持ち、項目の中にフォーカスできる要素を入れ子にしない（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証
  const hit = page.locator('[data-node="体制"] > .mdmark-diagram-node-hit');
  await expect(hit.getAttribute("role")).resolves.toBe("button");
  await expect(hit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(hit.getAttribute("aria-roledescription")).resolves.toBe("項目");
  await expect(hit.getAttribute("aria-label")).resolves.toBe("体制");
  await expect(
    page.locator(".mdmark-diagram-node-hit :is(button, [tabindex])").count(),
  ).resolves.toBe(0);
  const toggle = page.locator('[data-mindmap-toggle="体制"]');
  await expect(toggle.getAttribute("aria-label")).resolves.toBe(
    "体制の子孫を閉じる",
  );
  const size = await toggle.boundingBox();
  expect(size?.width).toBeGreaterThanOrEqual(24);
  expect(size?.height).toBeGreaterThanOrEqual(24);
  await expect(
    page.locator("path.map-mindmap-branch").first().getAttribute("aria-hidden"),
  ).resolves.toBe("true");
});

// 項目の文字と形状の指定の無い項目の枠線、ポインターを重ねた項目と選んだ項目の面（正常系（Default・Selected））
test("test_item_appearance", async () => {
  // 準備・実行
  const page = await openStory({ id: "default" });
  // 検証: 名前は 13px・400、根の名前は 15px・600、名前の文字の上のポインターは pointer
  const fontOf = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        size: style.fontSize,
        weight: style.fontWeight,
        cursor: style.cursor,
      };
    });
  await expect(
    fontOf('[data-node="体制"] .mdmark-diagram-node-name'),
  ).resolves.toEqual({ size: "13px", weight: "400", cursor: "pointer" });
  const root = await fontOf(".map-mindmap-root .mdmark-diagram-node-name");
  expect(root.size).toBe("15px");
  expect(root.weight).toBe("600");
  // 検証: 形状の指定の無い項目は枝の色の 1px の枠線を持つ角の丸い四角
  const plain = await page
    .locator('.map-mindmap-item[data-node="利用者を増やす"]')
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        top: style.borderTopStyle,
        width: style.borderTopWidth,
        radius: style.borderTopLeftRadius,
      };
    });
  expect(plain).toEqual({ top: "solid", width: "1px", radius: "6px" });
  // 検証: ポインターを重ねた項目は面の色が変わる
  const item = page.locator('.map-mindmap-item[data-node="予算"]');
  const backgroundOf = (target: typeof item) =>
    target.evaluate((element) => getComputedStyle(element).backgroundColor);
  const before = await backgroundOf(item);
  await item.hover();
  const hovered = await backgroundOf(item);
  expect(hovered).not.toBe(before);
  // 検証: 選んだ項目は、選んでいない同じ枝の項目と面の色が違う
  const selected = await openStory({ id: "selected" });
  const chosen = await selected
    .locator('.map-mindmap-item[data-node="体制"]')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  const unselected = await selected
    .locator('.map-mindmap-item[data-node="人手が足りない"]')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(chosen).not.toBe(unselected);
});

// 根・子を持つ項目・末端の項目の名前が 2 行になり、兄弟に重ならず、開閉のボタンが名前の縦の中央にある（正常系（LineBreaks））
test("test_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "mindmap", reader });
  await expectNoBreakTags({ label: "mindmap", reader });
  await expectAxisApart({ kind: "mindmap", reader });
  const items = await itemsOf(page);
  expect(items).toHaveLength(5);
  for (const [i, a] of items.entries())
    for (const b of items.slice(i + 1))
      expect(overlaps({ a, b }), `${a.id} と ${b.id}`).toBe(false);
  const [name] = await reader.texts({
    selector: '[data-node="a"] .mdmark-diagram-node-name',
  });
  const [toggle] = await reader.texts({
    selector: '[data-node="a"] .map-mindmap-toggle',
    holder: { closest: ".map-mindmap-toggle" },
  });
  const middle = ({ top, bottom }: { top: number; bottom: number }) =>
    (top + bottom) / 2;
  expect(
    Math.abs(middle(defined(name).text) - middle(defined(toggle).holder)),
  ).toBeLessThan(3);
});
