import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { LONG_BLOCK_NAME, LONG_NAME } from "../../unit/helpers/map.ts";
import {
  boxesMeet,
  LONG_NEST_ID,
  pathBoxes,
} from "../../unit/helpers/map-block-labels.ts";
import { LONG_ID, OTHER_LONG_ID } from "../../unit/helpers/map-long-labels.ts";
import {
  AXIS_ITEM_TEXTS,
  boxesIn,
  expectPathsClear,
  expectTextsClear,
  expectWrappedTexts,
} from "../long-labels.ts";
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
  return holder.openStory({ id: `parts-mapaxisgrid--${id}`, viewport });
};

/** 描いた項目の data-node・形状・矩形・薄くしたか・中の文字 */
const itemsOf = (page: Page) => {
  return page.locator(".map-axis-item").evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return {
        id: element.getAttribute("data-node") ?? "",
        shape: element.getAttribute("data-shape") ?? "",
        dim: element.classList.contains("map-dim"),
        text: element.textContent,
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
      };
    }),
  );
};

/** data-node の項目 */
const itemOf = async ({ page, id }: { page: Page; id: string }) => {
  const item = (await itemsOf(page)).find((entry) => entry.id === id);
  if (!item) throw new Error(`項目 ${id} が無い`);
  return item;
};

/** 薄くしていない項目の data-node（並べ替えた） */
const keptOf = async (page: Page): Promise<string[]> => {
  return (await itemsOf(page))
    .filter((item) => !item.dim)
    .map((item) => item.id)
    .sort();
};

/** 項目が互いに重ならないことを確かめる */
const expectNoOverlap = async (page: Page) => {
  const items = (await itemsOf(page)).filter((item) => item.shape !== "space");
  for (const [i, a] of items.entries())
    for (const b of items.slice(i + 1))
      expect(overlaps({ a, b }), `${a.id} と ${b.id}`).toBe(false);
};

/** 見出し・ブランチ名・タグ・閉じた項目の名前の、矩形・省略したか・行の高さと、文字の全体を収めるのに要る大きさ */
const axisTexts = (page: Page) => {
  return page.locator("[data-axis-text]").evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        kind: element.getAttribute("data-axis-text") ?? "",
        key: element.getAttribute("data-axis-key") ?? "",
        truncated: element.classList.contains("is-truncated"),
        ellipsis: style.textOverflow === "ellipsis",
        clamp: style.webkitLineClamp,
        hidden:
          element.scrollWidth > element.clientWidth + 1 ||
          element.scrollHeight > element.clientHeight + 1,
        focusable: element.matches('button, [tabindex="0"]'),
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
      };
    }),
  );
};

/** 種類とキーの文字 */
const axisTextOf = async ({
  page,
  kind,
  key,
}: {
  page: Page;
  kind: string;
  key: string;
}) => {
  const found = (await axisTexts(page)).find(
    (text) => text.kind === kind && text.key === key,
  );
  if (!found) throw new Error(`文字 ${kind}:${key} が無い`);
  return found;
};

/** 開閉と中へ入るボタンの矩形 */
const sectionButtons = (page: Page) => {
  return page
    .locator("[data-map-section-toggle], [data-map-section-enter]")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left, top, right, bottom };
      }),
    );
};

/** 省略記号で省略した文字が、フォーカスできる 24px 以上の高さの要素で、項目に重ならないことを確かめる */
const expectTruncated = async ({
  page,
  kind,
  key,
  lines = 1,
}: {
  page: Page;
  kind: string;
  key: string;
  lines?: 1 | 2;
}) => {
  const text = await axisTextOf({ page, kind, key });
  expect(text).toMatchObject({
    truncated: true,
    ellipsis: true,
    hidden: true,
    focusable: true,
    clamp: lines === 2 ? "2" : "none",
  });
  expect(text.bottom - text.top).toBeGreaterThanOrEqual(24);
  for (const item of await itemsOf(page))
    expect(overlaps({ a: text, b: item }), item.id).toBe(false);
  return text;
};

/** 収まる文字を省略していないことを確かめる */
const expectWhole = async ({
  page,
  kind,
  key,
}: {
  page: Page;
  kind: string;
  key: string;
}) => {
  const text = await axisTextOf({ page, kind, key });
  expect(text, key).toMatchObject({ truncated: false, hidden: false });
  return text;
};

/** 見出しが、開閉と中へ入るボタンの下にあるか */
const isBelowButtons = async ({
  page,
  key,
}: {
  page: Page;
  key: string;
}): Promise<boolean> => {
  const text = await axisTextOf({ page, kind: "frame", key });
  const toggle = await page
    .locator(`[data-map-section-toggle="${key}"]`)
    .evaluate((element) => element.getBoundingClientRect().bottom);
  return text.top >= toggle - 0.5;
};

// section 4 つ・タスク 8 つのガントチャートで、今日の線と説明のマーカーを描く（正常系（Gantt））
test("test_gantt", async () => {
  // 準備・実行
  const page = await openStory({ id: "gantt" });
  // 検証
  const items = await itemsOf(page);
  expect(items).toHaveLength(8);
  await expect(page.locator(".map-axis-frame").count()).resolves.toBe(4);
  await expect(page.locator(".map-axis-today").count()).resolves.toBe(1);
  await expect(
    page.locator(".map-axis-item .mdmark-diagram-info").count(),
  ).resolves.toBe(2);
  const req = await itemOf({ page, id: "req" });
  const des = await itemOf({ page, id: "des" });
  expect(Math.abs(des.left - req.right)).toBeLessThan(1);
  await expectNoOverlap(page);
});

// 期間 6 つ・出来事 9 つのタイムラインで、section の枠を 2 つ描く（正常系（Timeline））
test("test_timeline", async () => {
  // 準備・実行
  const page = await openStory({ id: "timeline" });
  // 検証
  const items = await itemsOf(page);
  expect(items.filter((item) => item.shape === "period")).toHaveLength(6);
  expect(items.filter((item) => item.shape === "event")).toHaveLength(9);
  await expect(page.locator(".map-axis-frame").count()).resolves.toBe(2);
  await expectNoOverlap(page);
});

/** ブランチ名ごとの、説明のマーカーの数 */
const branchInfos = (page: Page): Promise<Record<string, number>> => {
  return page
    .locator(".map-axis-branch-head")
    .evaluateAll((heads) =>
      Object.fromEntries(
        heads.map((head) => [
          head
            .querySelector("[data-map-branch]")
            ?.getAttribute("data-map-branch") ?? "",
          head.querySelectorAll(".mdmark-diagram-info").length,
        ]),
      ),
    );
};

/** ブランチの説明のマーカーが、24px 四方以上で、ブランチ名のボタンの右の外側にあり、項目に重ならないことを確かめ、ボタンの矩形を返却する */
const expectBranchInfoBeside = async ({
  page,
  branch,
}: {
  page: Page;
  branch: string;
}) => {
  const [button, info] = await page
    .locator(`.map-axis-branch-head:has([data-map-branch="${branch}"])`)
    .evaluate((head) =>
      ["[data-map-branch]", ".mdmark-diagram-info"].map((selector) => {
        const { left, top, right, bottom } =
          head.querySelector(selector)?.getBoundingClientRect() ??
          new DOMRect();
        return { left, top, right, bottom };
      }),
    );
  if (!button || !info) throw new Error("ブランチ名かマーカーが無い");
  expect(info.left).toBeGreaterThanOrEqual(button.right - 0.5);
  expect(info.right - info.left).toBeGreaterThanOrEqual(24);
  expect(info.bottom - info.top).toBeGreaterThanOrEqual(24);
  for (const item of await itemsOf(page))
    expect(overlaps({ a: info, b: item }), item.id).toBe(false);
  return button;
};

// ブランチ 3 つ・commit 10 個の Git グラフで、6 個目の commit の下に文字が無く、説明を持つブランチのみに説明のマーカーがある（正常系（GitGraph））
test("test_git_graph", async () => {
  // 準備・実行
  const page = await openStory({ id: "git-graph" });
  // 検証
  expect(await itemsOf(page)).toHaveLength(10);
  await expect(page.locator("button[data-map-branch]").count()).resolves.toBe(
    3,
  );
  const captions = await page
    .locator(".map-axis-caption")
    .evaluateAll((elements) => elements.map((element) => element.textContent));
  expect(captions).not.toContain("c6");
  expect(captions).toContain("map");
  await expectNoOverlap(page);
  // 検証: 説明を持つ feat のみ、ブランチ名のボタンの右の外側に説明のマーカーがある
  await expect(branchInfos(page)).resolves.toEqual({
    main: 0,
    develop: 0,
    feat: 1,
  });
  await expectBranchInfoBeside({ page, branch: "feat" });
});

// section 3 つ・タスク 7 つのジャーニーで、図の下に人の凡例がある（正常系（Journey））
test("test_journey", async () => {
  // 準備・実行
  const page = await openStory({ id: "journey" });
  // 検証
  const items = await itemsOf(page);
  expect(items).toHaveLength(7);
  const open = await itemOf({ page, id: "文書を開く" });
  const fix = await itemOf({ page, id: "ずれを直す" });
  expect(open.top).toBeLessThan(fix.top);
  await expect(page.locator("button[data-map-actor]").count()).resolves.toBe(3);
  await expectNoOverlap(page);
});

// columns 3 の格子のブロック図で、入れ子 core の枠と 3 本の線を描く（正常系（Block））
test("test_block", async () => {
  // 準備・実行
  const page = await openStory({ id: "block" });
  // 検証
  expect(await itemsOf(page)).toHaveLength(7);
  await expect(
    page.locator('.map-axis-frame[data-section="core"]').count(),
  ).resolves.toBe(1);
  await expect(page.locator('path[data-wire="arrow"]').count()).resolves.toBe(
    3,
  );
  const pageItem = await itemOf({ page, id: "page" });
  const cdn = await itemOf({ page, id: "cdn" });
  expect(pageItem.right - pageItem.left).toBeGreaterThan(
    (cdn.right - cdn.left) * 2,
  );
  await expectNoOverlap(page);
});

// 開発を閉じると、見出しの行に名前と件数を出し、文字を持たない 1 本の棒になり、日付の軸は変わらない（正常系（GanttCollapsed））
test("test_gantt_collapsed", async () => {
  // 準備・実行
  const open = await openStory({ id: "gantt" });
  const ticks = await open.locator(".map-axis-tick").count();
  const page = await openStory({ id: "gantt-collapsed" });
  // 検証
  const dev = await itemOf({ page, id: "開発" });
  expect(dev.shape).toBe("collapsed");
  expect(dev.text.trim()).toBe("");
  await expect(
    page.locator('.map-axis-frame[data-section="開発"]').textContent(),
  ).resolves.toBe("開発（タスク 2 件）");
  await expect(page.locator(".map-axis-tick").count()).resolves.toBe(ticks);
  await expect(
    page
      .locator('[data-map-section-toggle="開発"]')
      .getAttribute("aria-expanded"),
  ).resolves.toBe("false");
});

// 記法を作るを閉じると期間 1 つ分の幅になり、後ろの期間が詰まる（正常系（TimelineCollapsed））
test("test_timeline_collapsed", async () => {
  // 準備・実行
  const open = await openStory({ id: "timeline" });
  const before = (await itemOf({ page: open, id: "2026-08" })).left;
  const page = await openStory({ id: "timeline-collapsed" });
  // 検証
  const closed = await itemOf({ page, id: "記法を作る" });
  expect(closed.text).toContain("（期間 2 件）");
  expect((await itemOf({ page, id: "2026-08" })).left).toBeLessThan(before);
  await expectNoOverlap(page);
});

// 点検するを閉じると、点数の平均の高さの破線のマーカー 1 つになり、タスク名の場所に名前と件数を出す（正常系（JourneyCollapsed））
test("test_journey_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "journey-collapsed" });
  // 検証
  const closed = await itemOf({ page, id: "点検する" });
  const two = await itemOf({ page, id: "記法を調べる" });
  expect(closed.shape).toBe("collapsed");
  expect(Math.abs(closed.top - two.top)).toBeLessThan(1);
  const style = await page
    .locator('.map-axis-item[data-node="点検する"]')
    .evaluate((element) => getComputedStyle(element).borderTopStyle);
  expect(style).toBe("dashed");
  await expect(
    page.locator(".map-axis-closed-task").textContent(),
  ).resolves.toBe("点検する（タスク 2 件）");
});

// core を閉じると、記載した幅のまま 1 行の高さになり、ほかのブロックの列は変わらない（正常系（BlockCollapsed））
test("test_block_collapsed", async () => {
  // 準備・実行
  const open = await openStory({ id: "block" });
  const doc = (await itemOf({ page: open, id: "doc" })).left;
  const page = await openStory({ id: "block-collapsed" });
  // 検証
  const core = await itemOf({ page, id: "core" });
  expect(core.text.replace(/\s+/g, "")).toContain("core（ブロック2件）");
  const mdmark = await itemOf({ page, id: "mdmark" });
  expect(
    Math.abs(core.bottom - core.top - (mdmark.bottom - mdmark.top)),
  ).toBeLessThan(1);
  expect((await itemOf({ page, id: "doc" })).left).toBe(doc);
});

// 2 つ目の準備の中へ入ると、その section の 2 つのタスクと道筋を描き、日付の軸が縮む（正常系（GanttEntered））
test("test_gantt_entered", async () => {
  // 準備・実行
  const page = await openStory({ id: "gantt-entered" });
  // 検証
  expect((await itemsOf(page)).map((item) => item.id).sort()).toEqual(
    ["env", "手順書を書く"].sort(),
  );
  await expect(
    page.locator(".map-axis-trail").getAttribute("aria-label"),
  ).resolves.toBe("全体からの道筋");
  const trail = await page.locator(".map-axis-trail").innerText();
  expect(trail.replace(/\s+/g, " ")).toContain("全体 › 準備");
  await expect(
    page.locator(".map-axis-tick").first().innerText(),
  ).resolves.toBe("9");
});

// core の中へ入ると、読み取りと配置だけを columns 2 の格子で描く（正常系（BlockEntered））
test("test_block_entered", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-entered" });
  // 検証
  const items = await itemsOf(page);
  expect(items.map((item) => item.id).sort()).toEqual(["layout", "parse"]);
  expect(Math.abs((items[0]?.top ?? 0) - (items[1]?.top ?? 1))).toBeLessThan(1);
  const trail = await page.locator(".map-axis-trail").innerText();
  expect(trail.replace(/\s+/g, " ")).toContain("全体 › core");
});

// 設計するを選ぶと、after の前後のタスクとつながりの線のほかが薄い（正常系（GanttSelected））
test("test_gantt_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "gantt-selected" });
  // 検証
  expect(await keptOf(page)).toEqual(["des", "imp", "req"]);
  await expect(page.locator('path[data-wire="after"]').count()).resolves.toBe(
    2,
  );
  await expect(
    page
      .locator('.map-axis-item[data-node="des"] .mdmark-diagram-node-hit')
      .getAttribute("aria-label"),
  ).resolves.toBe("設計する（選択中）");
});

// feat を選ぶと、feat の commit のほかが薄く、ブランチ名のボタンが押した状態（正常系（GitBranchSelected））
test("test_git_branch_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "git-branch-selected" });
  // 検証
  expect(await keptOf(page)).toHaveLength(2);
  expect(await keptOf(page)).toContain("axis");
  await expect(
    page.locator('button[data-map-branch="feat"]').getAttribute("aria-pressed"),
  ).resolves.toBe("true");
});

// AI を選ぶと、AI のタスクのほかが薄く、AI のタスクだけが線でつながる（正常系（JourneyActorSelected））
test("test_journey_actor_selected", async () => {
  // 準備・実行
  const page = await openStory({ id: "journey-actor-selected" });
  // 検証
  expect(await keptOf(page)).toEqual(
    ["mdmark check を流す", "図を書く", "図を辿る"].sort(),
  );
  await expect(page.locator('path[data-lane="actor"]').count()).resolves.toBe(
    1,
  );
  await expect(
    page.locator('button[data-map-actor="AI"]').getAttribute("aria-pressed"),
  ).resolves.toBe("true");
});

// 再生の手順 6 では、6 個目の commit のほかが薄い（正常系（Played））
test("test_played", async () => {
  // 準備・実行
  const page = await openStory({ id: "played" });
  // 検証
  expect(await keptOf(page)).toEqual(["c6"]);
});

// 補足の layout で、リリース判定が purple で、公開が閉じて描かれる（正常系（Colored））
test("test_colored", async () => {
  // 準備・実行
  const page = await openStory({ id: "colored" });
  // 検証
  const closed = await itemOf({ page, id: "公開" });
  expect(closed.shape).toBe("collapsed");
  expect((await itemsOf(page)).map((item) => item.id)).not.toContain("rel");
});

// ヒントをオフにすると、説明のマーカーが無い（正常系（HintsOff））
test("test_hints_off", async () => {
  // 準備・実行
  const page = await openStory({ id: "hints-off" });
  // 検証
  await expect(page.locator(".mdmark-diagram-info").count()).resolves.toBe(0);
});

// 幅 390px の置き場所では、等倍のまま図の枠の中を横にスクロールでき、ページははみ出さない（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openStory({
    id: "narrow",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const scroll = await page
    .locator(".mdmark-diagram-viewport")
    .evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(scroll).toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// タスク名と section の見出しを、改行の位置を空白にした 1 行で出す（正常系（GanttLineBreaks））
test("test_gantt_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "gantt-line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "gantt", reader, titled: false });
  await expectNoBreakTags({ label: "gantt", reader });
  // 検証: 行の高さが、改行を持たない図と同じ
  const plain = await openStory({ id: "gantt" });
  const heightOf = (target: Page) =>
    target
      .locator(".map-axis-name")
      .first()
      .evaluate((name) => name.getBoundingClientRect().height);
  expect(await heightOf(page)).toBe(await heightOf(plain));
});

// 期間と出来事が 2 行になり、下の出来事に重ならず、section の見出しは空白にした 1 行で出す（正常系（TimelineLineBreaks））
test("test_timeline_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "timeline-line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "timeline", reader, titled: false });
  await expectNoBreakTags({ label: "timeline", reader });
  await expectAxisApart({ kind: "timeline", reader });
  // 検証: 期間の行は、最も行数の多い期間の高さにそろう
  const periods = await page
    .locator(".mdmark-diagram-node")
    .evaluateAll((nodes) => {
      const boxes = nodes.map((node) => node.getBoundingClientRect());
      const top = Math.min(...boxes.map((box) => box.top));
      return boxes.filter((box) => box.top === top).map((box) => box.height);
    });
  expect(periods).toHaveLength(2);
  expect(periods[0]).toBe(periods[1]);
});

// commit の下の文字が 2 行になり、ブランチの線に重ならず、タグとブランチの名前は空白にして出す（正常系（GitGraphLineBreaks））
test("test_git_graph_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "git-graph-line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "gitGraph", reader, titled: false });
  await expectNoBreakTags({ label: "gitGraph", reader });
  await expectAxisApart({ kind: "gitGraph", reader });
});

// タスク名が 2 行になり、人の丸に重ならず、見出しと人の名前は空白にした 1 行で出す（正常系（JourneyLineBreaks））
test("test_journey_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "journey-line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "journey", reader, titled: false });
  await expectNoBreakTags({ label: "journey", reader });
  await expectAxisApart({ kind: "journey", reader });
});

// ブロックの名前と線のラベルが 2 行になり、同じ行のブロックの高さがそろい、下の行に重ならない（正常系（BlockLineBreaks））
test("test_block_line_breaks", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "block", reader, titled: false });
  await expectNoBreakTags({ label: "block", reader });
  await expectAxisApart({ kind: "block", reader });
  const heights = await page
    .locator(".mdmark-diagram-node")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().height),
    );
  expect(heights).toHaveLength(4);
  expect(heights[0]).toBe(heights[1]);
});

// 長いブランチ名とタグを 1 行で省略し、タグの札が commit の丸に重ならない（正常系（GitGraphLongText））
test("test_git_graph_long_text", async () => {
  // 準備・実行
  const page = await openStory({ id: "git-graph-long-text" });
  // 検証
  const branch = await expectTruncated({
    page,
    kind: "branch",
    key: LONG_NAME,
  });
  const tag = await expectTruncated({ page, kind: "tag", key: "c2" });
  expect(overlaps({ a: branch, b: tag })).toBe(false);
  await expectWhole({ page, kind: "branch", key: "main" });
  await expectWhole({ page, kind: "tag", key: "c4" });
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
  // 検証: 長いブランチ名は説明のマーカーを持ち、見える幅がマーカーを除いた場合と同じ
  await expect(branchInfos(page)).resolves.toEqual({ main: 0, [LONG_NAME]: 1 });
  const noted = await expectBranchInfoBeside({ page, branch: LONG_NAME });
  await page
    .locator(".map-axis-branch-head .mdmark-diagram-info")
    .evaluate((info) => {
      info.remove();
    });
  const plain = await axisTextOf({ page, kind: "branch", key: LONG_NAME });
  expect(noted.right - noted.left).toBeCloseTo(plain.right - plain.left, 1);
});

// 長い見出しをボタンの下の 2 行で省略し、ほかの見出しはボタンの右の 1 行のまま、目盛りと顔のマーカーが下がる（正常系（JourneyLongText））
test("test_journey_long_text", async () => {
  // 準備・実行
  const page = await openStory({ id: "journey-long-text" });
  // 検証
  const title = await expectTruncated({
    page,
    kind: "frame",
    key: LONG_NAME,
    lines: 2,
  });
  await expect(isBelowButtons({ page, key: LONG_NAME })).resolves.toBe(true);
  await expectWhole({ page, kind: "frame", key: "請求" });
  await expect(isBelowButtons({ page, key: "請求" })).resolves.toBe(false);
  for (const item of await itemsOf(page))
    expect(item.top, item.id).toBeGreaterThanOrEqual(title.bottom);
  const scores = await page
    .locator(".map-axis-score")
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().top),
    );
  expect(scores).toHaveLength(5);
  for (const top of scores) expect(top).toBeGreaterThanOrEqual(title.bottom);
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 長い見出しを図の幅の 1 行で省略し、行の高さは変わらない（正常系（GanttLongText））
test("test_gantt_long_text", async () => {
  // 準備・実行
  const page = await openStory({ id: "gantt-long-text" });
  // 検証
  const title = await expectTruncated({ page, kind: "frame", key: LONG_NAME });
  await expect(isBelowButtons({ page, key: LONG_NAME })).resolves.toBe(false);
  await expectWhole({ page, kind: "frame", key: "請求" });
  const rows = await page.locator(".map-axis-frame").evaluateAll((frames) =>
    frames.map((frame) => {
      const { height, right } = frame.getBoundingClientRect();
      return { height, right };
    }),
  );
  expect(rows).toHaveLength(2);
  expect(rows[0]?.height).toBe(rows[1]?.height);
  expect(title.right).toBeLessThanOrEqual(rows[0]?.right ?? 0);
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 1 行に収まらない見出しをボタンの下に配置し、40 文字の見出しのみを 2 行で省略し、期間と出来事が下がる（正常系（TimelineLongText））
test("test_timeline_long_text", async () => {
  // 準備・実行
  const page = await openStory({ id: "timeline-long-text" });
  // 検証
  const title = await expectTruncated({
    page,
    kind: "frame",
    key: LONG_NAME,
    lines: 2,
  });
  await expect(isBelowButtons({ page, key: LONG_NAME })).resolves.toBe(true);
  for (const key of ["準備中", "要件定義", "初回の請求"]) {
    await expectWhole({ page, kind: "frame", key });
    await expect(isBelowButtons({ page, key }), key).resolves.toBe(true);
  }
  await expectWhole({ page, kind: "frame", key: "請求" });
  await expect(isBelowButtons({ page, key: "請求" })).resolves.toBe(false);
  const items = await itemsOf(page);
  for (const item of items)
    expect(item.top, item.id).toBeGreaterThanOrEqual(title.bottom);
  const periods = items.filter((item) => item.shape === "period");
  expect(new Set(periods.map((item) => item.top)).size).toBe(1);
  await expectNoOverlap(page);
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 入れ子のブロックの長い見出しを、枠の幅の 2 行で単語の途中でも折り返して省略する（正常系（BlockLongText））
test("test_block_long_text", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-long-text" });
  // 検証
  const title = await expectTruncated({
    page,
    kind: "frame",
    key: LONG_BLOCK_NAME,
    lines: 2,
  });
  await expect(isBelowButtons({ page, key: LONG_BLOCK_NAME })).resolves.toBe(
    true,
  );
  const frame = await page
    .locator(`.map-axis-frame[data-section="${LONG_BLOCK_NAME}"]`)
    .evaluate((element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right };
    });
  expect(title.left).toBeGreaterThanOrEqual(frame.left);
  expect(title.right).toBeLessThanOrEqual(frame.right);
  await expect(
    page
      .locator('[data-axis-text="frame"]')
      .evaluate((element) => getComputedStyle(element).overflowWrap),
  ).resolves.toBe("anywhere");
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 長い名前の section と入れ子のブロックを閉じた 4 つの図で、名前を 1 行で省略し、件数を全て出し、ボタンと棒に重ならない（正常系（LongTextCollapsed））
test("test_long_text_collapsed", async () => {
  // 準備・実行
  const page = await openStory({ id: "long-text-collapsed" });
  // 検証: タイムライン・ブロック図・ジャーニーは項目の名前、ガントチャートは見出しの行の名前
  const texts = await axisTexts(page);
  const buttons = await sectionButtons(page);
  const names = [
    ...texts.filter((text) => text.kind === "collapsed"),
    ...texts
      .filter((text) => text.kind === "frame" && text.key === LONG_NAME)
      .slice(-1),
  ];
  expect(names).toHaveLength(4);
  for (const name of names) {
    expect(name, name.key).toMatchObject({
      truncated: true,
      ellipsis: true,
      hidden: true,
      focusable: true,
      clamp: "none",
    });
    expect(buttons.some((button) => overlaps({ a: name, b: button }))).toBe(
      false,
    );
  }
  // 検証: 件数
  const counts = await page.locator(".map-axis-count").evaluateAll((elements) =>
    elements.map((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return {
        text: element.textContent,
        whole: element.scrollWidth <= element.clientWidth + 1,
        left,
        top,
        right,
        bottom,
      };
    }),
  );
  expect(counts.map((count) => count.text)).toEqual([
    "（期間 1 件）",
    "（ブロック 2 件）",
    "（タスク 2 件）",
    "（タスク 1 件）",
  ]);
  for (const count of counts) {
    expect(count.whole, count.text).toBe(true);
    expect(buttons.some((button) => overlaps({ a: count, b: button }))).toBe(
      false,
    );
  }
  // 検証: ガントチャートの名前と件数が、1 日の棒に重ならない
  const bar = (await itemsOf(page))
    .filter((item) => item.shape === "collapsed")
    .at(-1);
  expect(bar?.text.trim()).toBe("");
  expect(counts.at(-1)?.right).toBeLessThanOrEqual(bar?.left ?? 0);
  // 検証: 項目の大きさが、短い名前を閉じた図と同じ
  const sizeOf = (item: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  }) => [
    Math.round(item.right - item.left),
    Math.round(item.bottom - item.top),
  ];
  const [timeline, , journey] = (await itemsOf(page)).filter(
    (item) => item.shape === "collapsed",
  );
  const shortTimeline = await openStory({ id: "timeline-collapsed" });
  expect(timeline && sizeOf(timeline)).toEqual(
    sizeOf(await itemOf({ page: shortTimeline, id: "記法を作る" })),
  );
  const shortJourney = await openStory({ id: "journey-collapsed" });
  expect(journey && sizeOf(journey)).toEqual(
    sizeOf(await itemOf({ page: shortJourney, id: "点検する" })),
  );
});

// 省略したブランチ名を押した状態で、ブランチを選んだまま全文のツールチップが文字の上に出る（正常系（TruncatedTip））
test("test_truncated_tip", async () => {
  // 準備・実行
  const page = await openStory({ id: "truncated-tip" });
  // 検証
  const branch = page.locator(".map-axis-branch.is-truncated");
  await expect(branch.getAttribute("aria-pressed")).resolves.toBe("true");
  const tip = page.locator('[role="tooltip"]:not([hidden])');
  await tip.waitFor();
  await expect(tip.count()).resolves.toBe(1);
  await expect(tip.textContent()).resolves.toBe(LONG_NAME);
  await expect(tip.getAttribute("id")).resolves.toBe(
    await branch.getAttribute("aria-describedby"),
  );
  const [tipBox, branchBox] = await Promise.all([
    tip.boundingBox(),
    branch.boundingBox(),
  ]);
  if (!tipBox || !branchBox) throw new Error("ツールチップか文字が見えない");
  expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(branchBox.y);
});

// `---` の線は矢じりを持たず、`-->` の線は終点に矢じりを持つ（正常系（BlockHeadlessLink））
test("test_block_headless_link", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-headless-link" });
  // 検証
  const ends = await page
    .locator('path[data-wire="arrow"]')
    .evaluateAll((paths) =>
      paths.map((path) => [
        path.hasAttribute("marker-start"),
        path.hasAttribute("marker-end"),
      ]),
    );
  expect(ends).toEqual([
    [false, false],
    [false, true],
  ]);
});

// ブランチの説明のマーカーを開くと、マーカーの近くに説明のツールチップが 1 つ出て、ブランチは選ばれない（正常系（GitBranchTip））
test("test_git_branch_tip", async () => {
  // 準備・実行
  const page = await openStory({ id: "git-branch-tip" });
  // 検証
  const tip = page.locator('[role="tooltip"]:not([hidden])');
  await tip.waitFor();
  await expect(tip.count()).resolves.toBe(1);
  await expect(tip.textContent()).resolves.toBe("機能を足すブランチ");
  const info = page.locator(".map-axis-branch-head .mdmark-diagram-info");
  await expect(info.getAttribute("aria-describedby")).resolves.toBe(
    await tip.getAttribute("id"),
  );
  const [tipBox, infoBox] = await Promise.all([
    tip.boundingBox(),
    info.boundingBox(),
  ]);
  if (!tipBox || !infoBox) throw new Error("ツールチップかマーカーが見えない");
  const gap = Math.max(
    tipBox.y - (infoBox.y + infoBox.height),
    infoBox.y - (tipBox.y + tipBox.height),
  );
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(12);
  await expect(
    page.locator('button[data-map-branch="feat"]').getAttribute("aria-pressed"),
  ).resolves.toBe("false");
});

/** Git グラフの、ブランチ名・線・commit の丸・合流などの線の色 */
const gitColors = (page: Page) => {
  return page.locator(".mdmark-diagram-stage").evaluate((stage) => {
    const colorsOf = ({
      selector,
      property,
      key,
    }: {
      selector: string;
      property: "color" | "stroke" | "borderTopColor";
      key: string;
    }) =>
      [...stage.querySelectorAll(selector)].map((element) => ({
        key: element.getAttribute(key) ?? "",
        color: getComputedStyle(element)[property],
      }));
    return {
      branches: colorsOf({
        selector: "[data-map-branch]",
        property: "color",
        key: "data-map-branch",
      }),
      lanes: colorsOf({
        selector: 'path[data-lane="branch"]',
        property: "stroke",
        key: "data-lane",
      }),
      commits: colorsOf({
        selector: ".map-axis-item",
        property: "borderTopColor",
        key: "data-node",
      }),
      wires: colorsOf({
        selector: "path.map-axis-wire",
        property: "stroke",
        key: "data-wire",
      }),
    };
  });
};

// 補足の layout で feat を red、commit の axis を green にすると、feat の線・名前・commit・合流の線と axis のみの色が変わる（正常系（GitBranchColored））
test("test_git_branch_colored", async () => {
  // 準備・実行
  const plain = await gitColors(await openStory({ id: "git-graph" }));
  const page = await openStory({ id: "git-branch-colored" });
  const colors = await gitColors(page);
  const [red, green] = await Promise.all(
    ["red", "green"].map((name) =>
      resolveColorIn({
        page,
        selector: ".mdmark",
        expression: `var(--mdmark-color-accent-${name}-text)`,
      }),
    ),
  );
  // 検証: ブランチ名と線は、3 つ目の feat のみ red
  const third = (list: Array<{ key: string; color: string }>) =>
    list.map((...[item, index]) =>
      index === 2 ? { ...item, color: red } : item,
    );
  expect(colors.branches).toEqual(third(plain.branches));
  expect(colors.lanes).toEqual(third(plain.lanes));
  // 検証: commit は、feat の「gantt を足す」が red、axis が green
  expect(colors.commits).toEqual(
    plain.commits.map((commit) => {
      if (commit.key === "gantt を足す") return { ...commit, color: red };
      return commit.key === "axis" ? { ...commit, color: green } : commit;
    }),
  );
  // 検証: develop への合流の線（1 本目）が red
  expect(colors.wires).toEqual(
    plain.wires.map((...[wire, index]) =>
      index === 0 ? { ...wire, color: red } : wire,
    ),
  );
});

// 案内で feat を強調すると、薄くなる範囲が feat を選んだときと同じで、ブランチは選ばれない（正常系（GitBranchWalked））
test("test_git_branch_walked", async () => {
  // 準備・実行
  const dimmed = (page: Page) =>
    page.locator(".mdmark-diagram-stage .map-dim").evaluateAll((elements) =>
      elements.map((element) => ({
        tag: element.tagName,
        name:
          element.getAttribute("data-node") ??
          element.getAttribute("d") ??
          element.textContent,
      })),
    );
  const page = await openStory({ id: "git-branch-walked" });
  const selected = await openStory({ id: "git-branch-selected" });
  // 検証
  const expected = await dimmed(selected);
  expect(expected.length).toBeGreaterThan(0);
  await expect(dimmed(page)).resolves.toEqual(expected);
  expect(await keptOf(page)).toEqual(["axis", "gantt を足す"].sort());
  await expect(
    page.locator('button[data-map-branch="feat"]').getAttribute("aria-pressed"),
  ).resolves.toBe("false");
});

/** 長い項目の文字を、項目の枠か図の表示の範囲の中に折り返して全文を描き、ほかの要素に重ねないことを確かめ、描いた文字を返却する */
const expectLongItems = async ({
  page,
  kind,
  contents,
}: {
  page: Page;
  kind: keyof typeof AXIS_ITEM_TEXTS;
  contents: string[];
}) => {
  const reader = figureReaderOf(page);
  const { selector, holder: outer, others } = AXIS_ITEM_TEXTS[kind];
  const texts = await expectWrappedTexts({
    label: kind,
    reader,
    selector,
    holder: outer,
    contents,
  });
  await expectTextsClear({ label: kind, reader, texts, others });
  await expectNoOverlap(page);
  return { reader, texts };
};

// 長い期間と出来事を項目の幅で折り返し、期間の行の高さを最も行の多い期間にそろえる（正常系（TimelineLongItems））
test("test_timeline_long_items", async () => {
  // 準備・実行
  const page = await openStory({ id: "timeline-long-items" });
  // 検証
  await expectLongItems({
    page,
    kind: "timeline",
    contents: [
      LONG_NAME,
      LONG_NAME,
      "終了",
      "準備",
      LONG_ID,
      "完了",
      OTHER_LONG_ID,
      "開始",
    ],
  });
  const periods = (await itemsOf(page)).filter(
    (item) => item.shape === "period",
  );
  expect(periods).toHaveLength(3);
  expect(
    new Set(periods.map((item) => Math.round(item.bottom - item.top))).size,
  ).toBe(1);
});

// commit の下の長い文字を隣の commit との間に収まる幅で折り返し、下のブランチの線を下げる（正常系（GitGraphLongItems））
test("test_git_graph_long_items", async () => {
  // 準備・実行
  const page = await openStory({ id: "git-graph-long-items" });
  // 検証
  const { reader, texts } = await expectLongItems({
    page,
    kind: "gitGraph",
    contents: [LONG_NAME, LONG_ID, "追加"],
  });
  await expectPathsClear({
    label: "gitGraph",
    reader,
    texts,
    paths: ".map-axis-lane",
  });
});

// 長いタスク名を隣のタスクとの間に収まる幅で折り返し、人の丸をその下に並べる（正常系（JourneyLongItems））
test("test_journey_long_items", async () => {
  // 準備・実行
  const page = await openStory({ id: "journey-long-items" });
  // 検証
  const { reader, texts } = await expectLongItems({
    page,
    kind: "journey",
    contents: [LONG_NAME, LONG_ID, "完了"],
  });
  const dots = await boxesIn({ reader, selector: ".map-axis-actors" });
  expect(dots).toHaveLength(texts.length);
  for (const [index, { content, text }] of texts.entries())
    expect(dots[index]?.top, content).toBeGreaterThanOrEqual(text.bottom - 1);
});

// 長い名前をブロックの幅で折り返し、同じ行のブロックの高さをそろえる（正常系（BlockLongItems））
test("test_block_long_items", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-long-items" });
  // 検証
  await expectLongItems({
    page,
    kind: "block",
    contents: [LONG_NAME, "処理", LONG_ID, "保存"],
  });
  const [a, b, c, d] = (await itemsOf(page)).map(({ top, bottom }) => ({
    top,
    bottom,
  }));
  expect(b).toEqual(a);
  expect(d).toEqual(c);
});

/** 図の中身の左上を原点とした、要素の矩形と文字 */
const stageBoxes = ({ page, selector }: { page: Page; selector: string }) =>
  page.locator(".mdmark-diagram-stage").evaluate((...[stage, target]) => {
    const base = stage.getBoundingClientRect();
    return [...stage.querySelectorAll(target)].map((element) => {
      const box = element.getBoundingClientRect();
      return {
        text: element.textContent,
        x: box.left - base.left,
        y: box.top - base.top,
        w: box.width,
        h: box.height,
      };
    });
  }, selector);

/** 線のラベルが、ブロック・見出し・ボタン・パンくず・線・ほかのラベルに重ならず、横の線の上か、縦の線の右にあることを確かめ、ラベルを返却する */
const expectWireLabelsClear = async (page: Page) => {
  const labels = await stageBoxes({ page, selector: ".map-axis-wire-label" });
  const paths = await page
    .locator("path.map-axis-wire")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("d") ?? ""),
    );
  // 見本の線は、全てラベルを持つ
  expect(labels).toHaveLength(paths.length);
  expect(labels.length).toBeGreaterThan(0);
  const wires = paths.map(pathBoxes);
  const others = [
    ...(await stageBoxes({
      page,
      selector:
        ".map-axis-item, .map-axis-frame-head, .map-axis-grip, .map-axis-trail",
    })),
    // 幅の無い区間は、線の太さの分を広げて比べる
    ...wires.flat().map(({ x, y, w, h }) => ({
      x: x - 0.5,
      y: y - 0.5,
      w: w + 1,
      h: h + 1,
    })),
  ];
  for (const [index, label] of labels.entries()) {
    const wire = wires[index] ?? [];
    expect(
      [...others, ...labels.slice(index + 1)].filter((other) =>
        boxesMeet({ a: label, b: other }),
      ),
      label.text,
    ).toEqual([]);
    if (wire[0]?.h === 0)
      expect(label.y + label.h, label.text).toBeLessThanOrEqual(
        Math.min(...wire.map(({ y }) => y)),
      );
    else
      expect(label.x, label.text).toBeGreaterThanOrEqual(
        Math.max(...wire.map(({ x, w }) => x + w)),
      );
  }
  return labels;
};

// 同じ行に続く 2 本の線の長いラベルを、どちらも折り返して線の上に出し、列の間をラベルの幅まで広げる（正常系（BlockLongWireLabels））
test("test_block_long_wire_labels", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-long-wire-labels" });
  // 検証
  const labels = await expectWireLabelsClear(page);
  expect(labels).toHaveLength(2);
  const [a, b, c] = await itemsOf(page);
  if (!a || !b || !c) throw new Error("ブロックが無い");
  const gaps = [b.left - a.right, c.left - b.right];
  for (const [index, { text, w }] of labels.entries()) {
    expect(text.split("\n").length).toBeGreaterThanOrEqual(2);
    expect(w).toBeLessThanOrEqual(260);
    expect(gaps[index]).toBeGreaterThanOrEqual(w);
  }
});

// 隣り合う列の線・縦の線・改行を持つラベルを、横の線は上、縦の線は右に出す（正常系（BlockWireLabelPlaces））
test("test_block_wire_label_places", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-wire-label-places" });
  // 検証
  const labels = await expectWireLabelsClear(page);
  expect(labels.map(({ text }) => text)).toEqual([
    "申込書類",
    "申し込みの\n内容を確認",
    "控えを保存する",
    "申し込みの内容と本人の確認の書類を照合",
  ]);
});

// 入れ子の中の線と、内外をつなぐ線のラベルに合わせて、入れ子の枠と外側の列を広げる（正常系（BlockNestedWireLabels））
test("test_block_nested_wire_labels", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-nested-wire-labels" });
  // 検証
  expect(await expectWireLabelsClear(page)).toHaveLength(4);
  const [frame] = await stageBoxes({ page, selector: ".map-axis-frame" });
  if (!frame) throw new Error("入れ子の枠が無い");
  // 広げる前の、2 列分の幅より広い
  expect(frame.w).toBeGreaterThan(156 * 2 + 16);
  const items = await stageBoxes({ page, selector: ".map-axis-item" });
  for (const { x, w } of items.filter(({ text }) => /乙|丙/.test(text))) {
    expect(x).toBeGreaterThan(frame.x);
    expect(x + w).toBeLessThan(frame.x + frame.w);
  }
});

// 入れ子を閉じても、ほかのブロックの列の位置が変わらず、ラベルがボタンに重ならない（正常系（BlockNestedWireLabelsCollapsed））
test("test_block_nested_wire_labels_collapsed", async () => {
  // 準備・実行
  const open = await openStory({ id: "block-nested-wire-labels" });
  const lefts = async (page: Page) =>
    Promise.all(
      ["a", "d", "e"].map(async (id) => (await itemOf({ page, id })).left),
    );
  const before = await lefts(open);
  const page = await openStory({ id: "block-nested-wire-labels-collapsed" });
  // 検証
  await expect(page.locator(".map-axis-grip").count()).resolves.toBe(1);
  await expectWireLabelsClear(page);
  expect(await lefts(page)).toEqual(before);
});

// 入れ子の中へ入ると、ラベルを上端の長いパンくずに重ねない（正常系（BlockNestedWireLabelsEntered））
test("test_block_nested_wire_labels_entered", async () => {
  // 準備・実行
  const page = await openStory({ id: "block-nested-wire-labels-entered" });
  // 検証
  const trail = await page.locator(".map-axis-trail").innerText();
  expect(trail).toContain(LONG_NEST_ID);
  const labels = await expectWireLabelsClear(page);
  expect(labels.map(({ text }) => text)).toEqual(["照合の結果"]);
});
