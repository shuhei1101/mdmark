import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 開いたときは既定の値 5 で、今の値と既定の値の 2 つの系列を描き、グラフの表示するノードは部品の枠の中で線を持たない（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-paramcontrol--default" });
  // 検証
  await expect(
    page.locator(".mdmark-param-knob output").innerText(),
  ).resolves.toBe("5");
  await expect(
    page.locator("svg[role=img]").getAttribute("aria-label"),
  ).resolves.toContain("今の値（5）");
  await expect(pageOverflows(page)).resolves.toBe(false);
  // 部品の枠の中のグラフの表示するノードは線を持たず、部品の枠（border）は残る
  await expect(
    page
      .locator(".mdmark-param .mdmark-diagram-box")
      .evaluate((box) => getComputedStyle(box).boxShadow),
  ).resolves.toBe("none");
  const border = await page.locator(".mdmark-param").evaluate((param) => {
    const style = getComputedStyle(param);
    return { width: style.borderTopWidth, style: style.borderTopStyle };
  });
  expect(border).toEqual({ width: "1px", style: "solid" });
});

// 値を 8 に変えると、グラフの今の値の系列が追従する（正常系（Changed））
test("test_changed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-paramcontrol--changed" });
  // 検証
  await expect(
    page.locator(".mdmark-param-knob output").innerText(),
  ).resolves.toBe("8");
  await expect(
    page.locator("svg[role=img]").getAttribute("aria-label"),
  ).resolves.toContain("今の値（8）: 0・55・80・91・96・98");
});

// コピーした状態は、ボタンのそばにコピーしたことを出す（正常系（Copied））
test("test_copied", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-paramcontrol--copied" });
  // 検証
  await expect(page.locator('[role="status"]').innerText()).resolves.toContain(
    "クリップボードにコピーしました",
  );
  await expect(
    page.locator("pre.mdmark-param-fallback").isVisible(),
  ).resolves.toBe(false);
});

// 写せなかった状態は、記載できなかったことと、選んで写せる JSON を出す（異常系（Failed））
test("test_failed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-paramcontrol--failed" });
  // 検証
  await expect(page.locator('[role="status"]').innerText()).resolves.toContain(
    "クリップボードへ書き込めませんでした",
  );
  const fallback = page.locator("pre.mdmark-param-fallback");
  await expect(fallback.isVisible()).resolves.toBe(true);
  await expect(fallback.getAttribute("tabindex")).resolves.toBe("0");
  await expect(fallback.innerText()).resolves.toContain('"value": 8');
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 写すボタンの文言を替えると、アイコンの後ろの文字とスクリーンリーダー向けの名前が替えた文言になる（正常系（CustomCopyLabel））
test("test_custom_copy_label", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-paramcontrol--custom-copy-label",
  });
  // 検証
  await expect(
    page.locator("button.mdmark-param-copy").innerText(),
  ).resolves.toBe("コピー");
  await expect(
    page.getByRole("button", { name: "コピー", exact: true }).count(),
  ).resolves.toBe(1);
});
