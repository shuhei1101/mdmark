import { afterAll, beforeAll, expect, test } from "vitest";
import { LONG_NAME } from "../../unit/helpers/map.ts";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 閉じているツールチップは見えず、持ち主だけが見える（正常系（Closed））
test("test_closed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-diagramtooltip--closed" });
  // 検証
  await expect(page.locator('[role="tooltip"]').isVisible()).resolves.toBe(
    false,
  );
  await expect(
    page.locator(".mdmark-diagram-label.has-tip").isVisible(),
  ).resolves.toBe(true);
});

// 線の入力の詳細を開いた状態は、タイトルと詳細を出し、横にはみ出さない（正常系（Wire））
test("test_wire", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-diagramtooltip--wire" });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  await expect(tip.innerText()).resolves.toContain("件名を除いた本文");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 用語を開いた状態は、本文の用語と同じ破線の下線で意味を出し、横にはみ出さない（正常系（Term））
test("test_term", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-diagramtooltip--term" });
  // 検証
  await expect(page.locator('[role="tooltip"]').innerText()).resolves.toContain(
    "選択肢から選ぶ",
  );
  const style = await page
    .locator(".mdmark-term")
    .evaluate((element) => getComputedStyle(element).textDecorationStyle);
  expect(style).toBe("dashed");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// ノードの hint を開いた状態は、見出しを持たず文だけを出し、横にはみ出さない（正常系（Hint））
test("test_hint", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-diagramtooltip--hint" });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  await expect(tip.innerText()).resolves.toContain(
    "保存と送信のツールだけを持つ MCP サーバー",
  );
  await expect(tip.locator(".mdmark-term-tip-heading").count()).resolves.toBe(
    0,
  );
  await expect(tip.locator("dt").count()).resolves.toBe(0);
  // ノードのマーカーの上に出る
  const rects = await page.evaluate(() => {
    const owner = document.querySelector(".mdmark-diagram-info");
    const tooltip = document.querySelector('[role="tooltip"]');
    if (!owner || !tooltip) {
      throw new Error("マーカーかツールチップが無い");
    }
    return {
      ownerTop: owner.getBoundingClientRect().top,
      tipBottom: tooltip.getBoundingClientRect().bottom,
    };
  });
  expect(rects.tipBottom).toBeLessThanOrEqual(rects.ownerTop);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 折れ線の点のツールチップを開いた状態は、点の下に系列の名前と `{横の目盛り}: {値}` を出す（正常系（Item））
test("test_item", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-diagramtooltip--item" });
  // 検証
  const tip = page.locator('[role="tooltip"]:not([hidden])');
  await expect(tip.count()).resolves.toBe(1);
  const text = await tip.innerText();
  expect(text).toMatch(/.+\n?.*: \d/);
  const id = await tip.getAttribute("id");
  const owner = page.locator(`[aria-describedby="${String(id)}"]`);
  const [tipBox, ownerBox] = await Promise.all([
    tip.boundingBox(),
    owner.boundingBox(),
  ]);
  expect(tipBox?.y ?? 0).toBeGreaterThanOrEqual(
    (ownerBox?.y ?? 0) + (ownerBox?.height ?? 0) - 1,
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// システムの枠のタイトルのマーカーで hint を開いた状態は、マーカーの下に文だけを出す（正常系（GroupHint））
test("test_group_hint", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--group-hint",
  });
  // 検証
  const tip = page.locator('[role="tooltip"]:not([hidden])');
  await expect(tip.count()).resolves.toBe(1);
  await expect(tip.locator(".mdmark-term-tip-heading").count()).resolves.toBe(
    0,
  );
  await expect(tip.innerText()).resolves.not.toBe("");
  const id = await tip.getAttribute("id");
  const owner = page.locator(
    `button.mdmark-diagram-group-info[aria-describedby="${String(id)}"]`,
  );
  await expect(owner.count()).resolves.toBe(1);
  const [tipBox, ownerBox] = await Promise.all([
    tip.boundingBox(),
    owner.boundingBox(),
  ]);
  expect(tipBox?.y ?? 0).toBeGreaterThanOrEqual(
    (ownerBox?.y ?? 0) + (ownerBox?.height ?? 0) - 1,
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// ノードの説明の下に、線で分けた注記の区分（見出し `注記 1` と本文）を出す（正常系（Annotation））
test("test_annotation", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--annotation",
  });
  // 検証
  const sections = page.locator('[role="tooltip"] .mdmark-term-tip-section');
  await expect(sections.count()).resolves.toBe(2);
  await expect(sections.nth(0).innerText()).resolves.toContain(
    "入力の値を判定の条件と比べる",
  );
  await expect(
    sections.nth(1).locator(".mdmark-note-tip-heading").innerText(),
  ).resolves.toBe("注記 1");
  await expect(
    sections
      .nth(1)
      .evaluate((element) => getComputedStyle(element).borderTopStyle),
  ).resolves.toBe("solid");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 説明を持たず注記だけを持つ線は、注記の区分だけを出す（正常系（AnnotationOnlyWire））
test("test_annotation_only_wire", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--annotation-only-wire",
  });
  // 検証
  const sections = page.locator('[role="tooltip"] .mdmark-term-tip-section');
  await expect(sections.count()).resolves.toBe(1);
  await expect(sections.first().innerText()).resolves.toContain("注記 1");
  await expect(sections.first().innerText()).resolves.toContain(
    "条件を満たさないときは次の工程へ進む。",
  );
});

// 省略した文字の全文を開いた状態は、文字の上に全文だけを出し、横にはみ出さない（正常系（FullText））
test("test_full_text", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--full-text",
  });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  await expect(tip.textContent()).resolves.toBe(LONG_NAME);
  const owner = page.locator(".map-axis-branch.is-truncated");
  await expect(owner.getAttribute("aria-describedby")).resolves.toBe(
    await tip.getAttribute("id"),
  );
  const [tipBox, ownerBox] = await Promise.all([
    tip.boundingBox(),
    owner.boundingBox(),
  ]);
  if (!tipBox || !ownerBox) throw new Error("ツールチップか文字が見えない");
  expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(ownerBox.y);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// まとめた線を開いた状態は、元の線を 1 行ずつ並べ、横にはみ出さない（正常系（Merged））
test("test_merged", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-diagramtooltip--merged" });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  const lines = await tip.locator(".mdmark-term-tip-meaning").allInnerTexts();
  expect(lines).toEqual([
    "Mermaid の記法の読み取り → 入れ子のグループの自動配置：ノードと線",
    "補足の検査 → 入れ子のグループの自動配置：layout の上書き",
  ]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 往復の線を開いた状態は、見出しを出さず、元の線の向きのアイコン・ラベルの全文・説明を記載した順に並べる（正常系（RoundTrip））
test("test_round_trip", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--round-trip",
  });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  await expect(tip.locator(".mdmark-term-tip-heading").count()).resolves.toBe(
    0,
  );
  const rows = await tip
    .locator(".mdmark-wire-tip-row")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const icon = element.querySelector("svg")?.getBoundingClientRect();
        const text = element.lastElementChild?.getBoundingClientRect();
        return {
          text: element.textContent,
          note: element.querySelector(".mdmark-wire-tip-note")?.textContent,
          // アイコンが、文字の左に離れてある
          isApart: icon && text ? icon.right < text.left : false,
        };
      }),
    );
  expect(rows).toEqual([
    {
      text: "画面からサーバーへ注文の内容と届け先と支払いの方法を JSON にまとめて送信する送信の前に入力を検査する",
      note: "送信の前に入力を検査する",
      isApart: true,
    },
    {
      text: "サーバーから画面へ受付番号を返却する",
      note: undefined,
      isApart: true,
    },
  ]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 名前を図に描かない形状を開いた状態は、種類の名前とアイコン・名前・説明・注記の順に出す（正常系（NodeName））
test("test_node_name", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--node-name",
  });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  await expect(tip.locator(".mdmark-node-tip-kind svg").count()).resolves.toBe(
    1,
  );
  await expect(
    tip.locator(".mdmark-term-tip-section").allTextContents(),
  ).resolves.toEqual([
    "処理受付の開始窓口が開いた時点",
    "注記 1条件を満たさないときは次の工程へ進む。",
  ]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 図に描かない線のラベルを開いた状態は、見出しのラベルのみを出す（正常系（WireLabelOnly））
test("test_wire_label_only", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--wire-label-only",
  });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  const heading = tip.locator(".mdmark-term-tip-heading");
  await expect(heading.count()).resolves.toBe(1);
  await expect(tip.textContent()).resolves.toBe(await heading.textContent());
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 図に描かない線のラベルを注記のみの線で開いた状態は、見出しのラベルの後ろに注記を並べる（正常系（WireLabelWithAnnotation））
test("test_wire_label_with_annotation", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--wire-label-with-annotation",
  });
  // 検証
  const tip = page.locator('[role="tooltip"]');
  await expect(tip.isVisible()).resolves.toBe(true);
  const headings = await tip
    .locator(".mdmark-term-tip-heading")
    .allTextContents();
  expect(headings).toHaveLength(2);
  expect(headings[0]).not.toContain("注記");
  expect(headings[1]).toBe("注記 1");
  await expect(tip.innerText()).resolves.toContain(
    "条件を満たさないときは次の工程へ進む。",
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// リンクを持つ意味の用語は role="group" のツールチップを開き、次の Tab で中のリンクへ移る（正常系（TermMarkdown））
test("test_term_markdown", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--term-markdown",
    viewport: { width: 1200, height: 600 },
  });
  // 検証
  const tip = page.locator('.mdmark-diagram-tip[role="group"]:not([hidden])');
  await tip.waitFor();
  await expect(tip.getAttribute("aria-label")).resolves.toBe("「補足」の用語");
  await expect(tip.locator("strong").innerText()).resolves.toBe("JSON");
  const term = page.locator(".mdmark-term[tabindex]");
  await expect(term.getAttribute("aria-details")).resolves.toBe(
    await tip.getAttribute("id"),
  );
  await term.focus();
  await page.keyboard.press("Tab");
  await expect(
    page.evaluate(() => document.activeElement?.getAttribute("href")),
  ).resolves.toBe("https://example.com/");
  await expect(tip.isVisible()).resolves.toBe(true);
});

// 説明の末尾の「{用語}：{意味}」の行に太字を出し、リンクを文字のみにする（正常系（HintWithTermMarkdown））
test("test_hint_with_term_markdown", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-diagramtooltip--hint-with-term-markdown",
    viewport: { width: 1200, height: 600 },
  });
  // 検証
  const line = page.locator('[role="tooltip"]:not([hidden]) .map-tip-term');
  await line.waitFor();
  await expect(line.innerText()).resolves.toBe("補足：JSON の値。例");
  await expect(line.locator("strong").innerText()).resolves.toBe("JSON");
  await expect(line.locator("a, [tabindex]").count()).resolves.toBe(0);
});
