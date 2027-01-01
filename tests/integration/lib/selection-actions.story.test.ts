import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createBrowserHolder,
  pageOverflows,
  resolveColorIn,
  type Viewport,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** コメントのボタンと選んだ箇所のボタンの間・ボタンどうしの間（px） */
const GAP_PX = 4;

/** 選んだ箇所のボタンの 1 辺（2rem） */
const BUTTON_SIZE_PX = 32;

/** 選んだ箇所のボタンのストーリーを開く */
const open = ({
  id,
  viewport,
}: {
  id: string;
  viewport?: Viewport;
}): Promise<Page> =>
  holder.openStory({ id: `parts-selectionactions--${id}`, viewport });

/** コメントのボタンと選んだ箇所のボタンの位置・名前・中身・外観 */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element) => {
      const rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const add = document.querySelector(".mdmark-comment-add");
    const row = document.querySelector(".mdmark-selection-actions");
    if (!add || !row) {
      throw new Error("コメントのボタンか選んだ箇所のボタンの並びが無い");
    }
    const actions = [
      ...row.querySelectorAll<HTMLButtonElement>(
        "button.mdmark-selection-action",
      ),
    ].map((button) => {
      const style = getComputedStyle(button);
      return {
        ...box(button),
        type: button.getAttribute("type"),
        id: button.dataset["actionId"],
        label: button.getAttribute("aria-label"),
        title: button.getAttribute("title"),
        text: button.textContent,
        svgHidden:
          button.querySelector("svg")?.getAttribute("aria-hidden") ?? null,
        borderColor: style.borderTopColor,
        borderWidth: style.borderTopWidth,
        background: style.backgroundColor,
      };
    });
    const addStyle = getComputedStyle(add);
    return {
      add: {
        ...box(add),
        borderColor: addStyle.borderTopColor,
        borderWidth: addStyle.borderTopWidth,
        background: addStyle.backgroundColor,
      },
      wrapped: row.hasAttribute("data-wrapped"),
      actions,
    };
  });

/** 2 件のボタンを並びの順に取り出す（無ければ失敗する） */
const twoActions = <T>(actions: T[]): [T, T] => {
  const [first, second] = actions;
  if (!first || !second || actions.length !== 2) {
    throw new Error("選んだ箇所のボタンが 2 つ無い");
  }
  return [first, second];
};

// コメントのボタンの右に 4px 空けて、2rem 四方のアイコンだけのボタンを指定の順に並べ、名前を aria-label と title に入れる（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await open({ id: "default" });
  // 検証
  const layout = await measure(page);
  expect(layout.wrapped).toBe(false);
  expect(layout.actions.map((action) => action.id)).toEqual([
    "ask",
    "translate",
  ]);
  const [ask, translate] = twoActions(layout.actions);
  expect(ask.left - layout.add.right).toBeCloseTo(GAP_PX, 0);
  expect(translate.left - ask.right).toBeCloseTo(GAP_PX, 0);
  expect(Math.abs(ask.top - layout.add.top)).toBeLessThanOrEqual(1);
  for (const [action, label] of [
    [ask, "AI に質問"],
    [translate, "翻訳"],
  ] as const) {
    expect(action.type).toBe("button");
    expect(action.label).toBe(label);
    expect(action.title).toBe(label);
    expect(action.text).toBe("");
    expect(action.svgHidden).toBe("true");
    expect(action.width).toBeCloseTo(BUTTON_SIZE_PX, 0);
    expect(action.height).toBeCloseTo(BUTTON_SIZE_PX, 0);
    // コメントのボタンと同じ枠線と背景
    expect(action.borderColor).toBe(layout.add.borderColor);
    expect(action.borderWidth).toBe(layout.add.borderWidth);
    expect(action.background).toBe(layout.add.background);
  }
  await expect(
    resolveColorIn({
      page,
      selector: ".mdmark",
      expression: "var(--mdmark-color-border)",
    }),
  ).resolves.toBe(ask.borderColor);
});

// Tab の順はコメントのボタンの直後で、キーボードのフォーカスに --mdmark-color-link の 2px の輪郭を 2px 離して出す（正常系（Default））
test("test_default_focus", async () => {
  // 準備
  const page = await open({ id: "default" });
  await page.locator(".mdmark-comment-add").focus();
  // 実行
  await page.keyboard.press("Tab");
  // 検証
  const focused = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    const style = active ? getComputedStyle(active) : null;
    return {
      id: active?.dataset["actionId"],
      outlineStyle: style?.outlineStyle,
      outlineWidth: style?.outlineWidth,
      outlineOffset: style?.outlineOffset,
      outlineColor: style?.outlineColor,
    };
  });
  expect(focused.id).toBe("ask");
  expect(focused.outlineStyle).toBe("solid");
  expect(focused.outlineWidth).toBe("2px");
  expect(focused.outlineOffset).toBe("2px");
  await expect(
    resolveColorIn({
      page,
      selector: ".mdmark",
      expression: "var(--mdmark-color-link)",
    }),
  ).resolves.toBe(focused.outlineColor);
  // 実行
  await page.keyboard.press("Tab");
  // 検証
  await expect(
    page.evaluate(
      () => (document.activeElement as HTMLElement | null)?.dataset["actionId"],
    ),
  ).resolves.toBe("translate");
});

// 1 行に収まらないときは data-wrapped を持ち、コメントのボタンの下に 4px 空けて並べる（正常系（Wrapped））
test("test_wrapped", async () => {
  // 準備・実行
  const page = await open({
    id: "wrapped",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const layout = await measure(page);
  expect(layout.wrapped).toBe(true);
  const [ask, translate] = twoActions(layout.actions);
  expect(ask.top - layout.add.bottom).toBeCloseTo(GAP_PX, 0);
  expect(Math.abs(translate.top - ask.top)).toBeLessThanOrEqual(1);
  expect(translate.left - ask.right).toBeCloseTo(GAP_PX, 0);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// アイコンが見つからないときは、アイコンの代わりに label の先頭の 1 文字を出す（異常系（IconMissing））
test("test_icon_missing", async () => {
  // 準備・実行
  const page = await open({ id: "icon-missing" });
  // 検証
  const layout = await measure(page);
  expect(layout.actions).toHaveLength(1);
  const [ask] = layout.actions;
  expect(ask?.text).toBe("A");
  expect(ask?.svgHidden).toBeNull();
  expect(ask?.label).toBe("AI に質問");
  expect(ask?.width).toBeCloseTo(BUTTON_SIZE_PX, 0);
});
