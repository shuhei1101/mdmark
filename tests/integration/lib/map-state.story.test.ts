import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { textContaining } from "../../matchers.ts";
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
  expectTargetSize,
  overlaps,
  pageOverflows,
  textContrastsOf,
  wireLabelOverlaps,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 状態遷移図を開く画面の大きさ（図の全体を表示する）
const WIDE = { width: 1920, height: 900 };

/** map の状態遷移図のストーリーを開く */
const openState = ({
  id,
  viewport = WIDE,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-mapstate--${id}`, viewport });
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

/** 状態のノードと遷移の線の、薄くしたか */
const dimsOf = (page: Page) => {
  return page
    .locator(
      ".mdmark-diagram-stage :is(.mdmark-diagram-node[data-node], path.mdmark-diagram-wire[data-wire], path.map-state-loop[data-wire])",
    )
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id:
          element.getAttribute("data-node") ??
          element.getAttribute("data-wire") ??
          "",
        node: element.hasAttribute("data-node"),
        dim: element.classList.contains("map-dim"),
        opacity: Number(getComputedStyle(element).opacity),
      })),
    );
};

/** 線の端の点（ページの座標） */
const wireEnd = ({ page, wire }: { page: Page; wire: string }) => {
  return page
    .locator(`path.mdmark-diagram-wire[data-wire="${wire}"]`)
    .evaluate((element) => {
      const path = element as SVGPathElement;
      const svg = path.ownerSVGElement;
      const box = svg?.getBoundingClientRect();
      const scale = box && svg ? box.width / svg.width.baseVal.value : 1;
      const point = path.getPointAtLength(path.getTotalLength());
      return {
        x: (box?.left ?? 0) + point.x * scale,
        y: (box?.top ?? 0) + point.y * scale,
      };
    });
};

// 開始（黒丸）・終了（二重丸）・分岐（ひし形）の形状・入れ子の状態・同じ状態への遷移・注記を描き、ノードとラベルが重ならない（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openState({ id: "default" });
  // 検証: 開始・終了・分岐の形状。名前と種類の行を出さず、フォーカスを持たない
  const shapes = await page
    .locator(".mdmark-diagram-node[data-shape]")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          id: element.getAttribute("data-node"),
          shape: element.getAttribute("data-shape"),
          label: element.getAttribute("aria-label"),
          tabindex: element.getAttribute("tabindex"),
          width: box.width,
          height: box.height,
          radius: style.borderTopLeftRadius,
          clip: style.clipPath,
          name: getComputedStyle(
            element.querySelector(".mdmark-diagram-node-name") ?? element,
          ).display,
        };
      }),
    );
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  for (const id of ["start_root", "start_実行中", "start_保留"]) {
    expect(byId.get(id), id).toMatchObject({
      shape: "start",
      label: "開始",
      tabindex: null,
      name: "none",
    });
  }
  for (const id of ["end_root", "end_実行中", "end_保留"])
    expect(byId.get(id), id).toMatchObject({ shape: "end", label: "終了" });
  const start = byId.get("start_root");
  const end = byId.get("end_root");
  if (!start || !end) throw new Error("開始か終了のノードが無い");
  expect(start.width).toBeCloseTo(start.height, 0);
  expect(start.radius).toBe("50%");
  expect(end.width).toBeCloseTo(end.height, 0);
  expect(byId.get("判定")).toMatchObject({
    shape: "choice",
    label: "分岐",
    clip: textContaining("polygon"),
  });
  // 検証: as で付けた名前と、注記の種類の行
  await expect(
    page
      .locator('.mdmark-diagram-node[data-node="s1"] .mdmark-diagram-node-name')
      .innerText(),
  ).resolves.toBe("差し戻しの理由を確認する");
  await expect(
    page
      .locator('.mdmark-diagram-node[data-node="n1"] .mdmark-diagram-node-kind')
      .innerText(),
  ).resolves.toBe("ノート");
  await expect(
    page
      .locator('path.mdmark-diagram-wire[data-wire="n1"]')
      .getAttribute("stroke-dasharray"),
  ).resolves.toBeTruthy();
  const note = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="n1"]',
  });
  const waiting = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="確認待ち"]',
  });
  expect(note.left).toBeGreaterThanOrEqual(waiting.right);
  // 検証: 「判定」→「実行中」の線（t5）の先が、「実行中」の中の開始のノード
  const inner = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="start_実行中"]',
  });
  const t5 = await wireEnd({ page, wire: "t5" });
  expect(t5.x).toBeGreaterThanOrEqual(inner.left - 1);
  expect(t5.x).toBeLessThanOrEqual(inner.right + 1);
  expect(t5.y).toBeGreaterThanOrEqual(inner.top - 1);
  expect(t5.y).toBeLessThanOrEqual(inner.bottom + 1);
  // 検証: 同じ状態への遷移の線とラベル。ほかのラベル・ノードと重ならない
  await expect(
    page.locator('[data-loop="t2"] .map-state-loop-label').textContent(),
  ).resolves.toBe("保存する");
  const loopLabel = await rectOf({
    page,
    selector: '[data-loop="t2"] .map-state-loop-label',
  });
  const labels = await page
    .locator(".mdmark-diagram-label")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect();
        return {
          id: element.textContent,
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
        };
      }),
    );
  for (const label of labels)
    expect(overlaps({ a: loopLabel, b: label }), label.id).toBe(false);
  const nodes = await page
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
  for (const node of nodes)
    expect(overlaps({ a: loopLabel, b: node }), node.id).toBe(false);
  for (const [i, a] of nodes.entries())
    for (const b of nodes.slice(i + 1))
      expect(overlaps({ a, b }), `${a.id} と ${b.id}`).toBe(false);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 再生の 6 本目。その遷移と両端の状態のほかが薄く、その線の上をデータのマーカーが流れる（正常系（Playing））
test("test_playing", async () => {
  // 準備・実行
  const page = await openState({ id: "playing" });
  // 検証
  const kept = new Set(["判定", "s1", "t6"]);
  for (const mark of await dimsOf(page)) {
    expect(mark.dim, mark.id).toBe(!kept.has(mark.id));
    if (mark.dim)
      expect(mark.opacity, mark.id).toBeCloseTo(mark.node ? 1 : 0.25, 2);
  }
  for (const { id, ratio } of await textContrastsOf({
    page,
    selector:
      ".mdmark-diagram-stage :is(.mdmark-diagram-node[data-node], .mdmark-diagram-label).map-dim",
  })) {
    expect(ratio, id).toBeGreaterThanOrEqual(4.5);
  }
});

// 再生の 2 本目（同じ状態への遷移）。状態から出て戻る線が太く強調される（正常系（SelfTransitionPlaying））
test("test_self_transition_playing", async () => {
  // 準備・実行
  const page = await openState({ id: "self-transition-playing" });
  // 検証
  const loop = page.locator('[data-loop="t2"] path.map-state-loop');
  await expect(loop.getAttribute("class")).resolves.toContain("is-active");
  const width = await loop.evaluate(
    (element) => getComputedStyle(element).strokeWidth,
  );
  expect(Number.parseFloat(width)).toBeGreaterThan(2);
  const marks = await dimsOf(page);
  expect(marks.find((mark) => mark.id === "下書き")?.dim).toBe(false);
  expect(marks.find((mark) => mark.id === "確認待ち")?.dim).toBe(true);
});

// 「確認待ち」を選ぶと、入る遷移 2 本・出る遷移 2 本と相手の状態のほかが薄い（正常系（StateSelected））
test("test_state_selected", async () => {
  // 準備・実行
  const page = await openState({ id: "state-selected" });
  // 検証
  const marks = await dimsOf(page);
  for (const id of ["確認待ち", "t3", "t4", "t12", "t13"])
    expect(marks.find((mark) => mark.id === id)?.dim, id).toBe(false);
  for (const id of ["完了", "処理", "t9"])
    expect(marks.find((mark) => mark.id === id)?.dim, id).toBe(true);
  await expect(
    page
      .locator(
        '.mdmark-diagram-node[data-node="確認待ち"] > .mdmark-diagram-node-hit',
      )
      .getAttribute("aria-label"),
  ).resolves.toBe("確認待ち（選択中）");
});

// 「実行中」の中へ入ると、外の状態が薄い（正常系（Entered））
test("test_entered", async () => {
  // 準備・実行
  const page = await openState({ id: "entered" });
  // 検証
  const faded = await page
    .locator(".mdmark-diagram-stage > .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      elements
        .filter((element) => !element.classList.contains("map-faded"))
        .map((element) => element.getAttribute("data-node")),
    );
  expect(faded.sort()).toEqual(
    ["start_実行中", "準備", "処理", "end_実行中"].sort(),
  );
  await expect(
    page.locator(".map-group-title.is-current").innerText(),
  ).resolves.toBe("実行中");
});

// 「実行中」を閉じると、名前の行の下に「状態 2 件」の行を持つ 1 つのノードになる（正常系（Collapsed））
test("test_collapsed", async () => {
  // 準備・実行
  const page = await openState({ id: "collapsed" });
  // 検証
  await expectCountBelowTitle({
    page,
    selector: '.map-closed-group[data-group="実行中"]',
    text: "状態 2 件",
  });
});

// ノードの説明のマーカーは、押せる大きさ 24px 四方以上で描く（正常系（Collapsed））
test("test_collapsed_info_marker_size", async () => {
  // 準備・実行
  const page = await openState({ id: "collapsed" });
  // 検証
  await expectTargetSize({
    page,
    selector: ".mdmark-diagram-stage button.mdmark-diagram-info",
  });
});

// 幅 390px の置き場所では、倍率 1 のまま表示する枠の中で横にスクロールし、ページははみ出さない（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openState({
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

// 状態のノードと同じ状態への遷移の押せる帯は、スクリーンリーダー向けの名前を持つ（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openState({ id: "default" });
  // 検証
  const node = page.locator(
    '.mdmark-diagram-node[data-node="確認待ち"] > .mdmark-diagram-node-hit',
  );
  await expect(node.getAttribute("tabindex")).resolves.toBe("0");
  await expect(node.getAttribute("aria-label")).resolves.toBe("確認待ち");
  const hit = page.locator('[data-loop="t2"] .map-wire-hit');
  await expect(hit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(hit.getAttribute("aria-label")).resolves.toContain("保存する");
  await expect(
    page
      .locator('.mdmark-diagram-node[data-node="n1"]')
      .getAttribute("aria-hidden"),
  ).resolves.toBeNull();
});

/** ノードの名前の行の数と、名前の最後の行の下端がノードの下の余白より上にあるか */
const nameFitOf = ({ page, node }: { page: Page; node: string }) => {
  return page
    .locator(`.mdmark-diagram-node[data-node="${node}"]`)
    .evaluate((element) => {
      const name = element.querySelector(".mdmark-diagram-node-name");
      const range = document.createRange();
      if (name) range.selectNodeContents(name);
      const rects = [...range.getClientRects()];
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const limit =
        box.bottom -
        Number.parseFloat(style.borderBottomWidth) -
        Number.parseFloat(style.paddingBottom);
      return {
        width: box.width,
        lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
        fits: Math.max(...rects.map((rect) => rect.bottom)) <= limit + 0.5,
        kind:
          element.querySelector(".mdmark-diagram-node-kind")?.textContent ?? "",
      };
    });
};

// 種類の行を持ち名前が折り返すノードは、名前の行が全て入り、最後の行が下の余白より上にある（正常系（WrappedName））
test("test_wrapped_name", async () => {
  // 準備・実行
  const page = await openState({ id: "wrapped-name" });
  // 検証
  const first = await nameFitOf({ page, node: "支払い待ち" });
  expect(first.kind).toContain("状態");
  expect(first.width).toBeLessThanOrEqual(220.5);
  expect(first.lines).toBeGreaterThanOrEqual(2);
  expect(first.fits).toBe(true);
});

// 状態の名前と説明・遷移のラベル・ノート・入れ子の状態のタイトルを改行し、ラベルが状態に重ならない（正常系（LineBreaks））
test("test_line_breaks", async () => {
  // 準備・実行
  const page = await openState({ id: "line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "state", reader });
  await expectNoBreakTags({ label: "state", reader });
  await expectFlowApart({ kind: "state", reader });
});

// 同じ状態への遷移を含む長いラベルを、状態にもほかのラベルにも重ねずに描く（正常系（WireLabelsClear））
test("test_wire_labels_clear", async () => {
  // 準備・実行
  const page = await openState({ id: "wire-labels-clear" });
  // 検証
  await expect(wireLabelOverlaps({ page })).resolves.toEqual({
    count: 5,
    hits: [],
  });
});
