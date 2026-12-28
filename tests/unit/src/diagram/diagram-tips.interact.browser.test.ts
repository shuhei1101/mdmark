import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { MdmarkFlowDefinition } from "../../../../src/diagram/definition.ts";
import {
  renderDiagramFrame,
  renderFlow,
} from "../../../../src/diagram/diagram.part.ts";
import { wrapHtml } from "../../helpers/charts.ts";
import { REPLY_TIME_TEXT, wrapDirective } from "../../helpers/diagrams.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 図のツールチップの操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadTips = () =>
  import("../../../../src/diagram/diagram-tips.interact.ts");

const detachers: Array<() => void> = [];

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.useRealTimers();
});

/** `tip` を持つ線のラベル（ツールチップの持ち主）を返却する */
const tipOwner = (figure: ParentNode): HTMLElement => {
  const owner = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-label.has-tip",
  );
  if (!owner) {
    throw new Error("ツールチップを持つ線のラベルが無い");
  }
  return owner;
};

/** 持ち主が指すツールチップ */
const tipOf = (owner: HTMLElement): HTMLElement => {
  const tip = document.getElementById(
    owner.getAttribute("aria-describedby") ?? "",
  );
  if (!tip) {
    throw new Error("ツールチップが無い");
  }
  return tip;
};

/** 説明を持つノード 1 つ・説明を持たないノード 1 つと、説明を持つラベルの線の map の構成図のノードと線 */
const TIP_FLOW: MdmarkFlowDefinition = {
  width: 520,
  height: 160,
  nodes: [
    {
      id: "recv",
      name: "受け取り",
      hint: "問い合わせのメールを 1 通ずつ読む",
      x: 24,
      y: 40,
      w: 180,
      h: 72,
      style: { label: "処理", icon: "cog" },
    },
    {
      id: "store",
      name: "記録",
      x: 316,
      y: 40,
      w: 180,
      h: 72,
      style: { label: "保存先", icon: "database" },
    },
  ],
  wires: [
    {
      id: "recv->store",
      from: "recv",
      to: "store",
      points: [
        [204, 76],
        [316, 76],
      ],
      label: "保存",
      labelAt: [260, 76],
      tip: "本文と送信者のアドレス",
      style: {},
    },
  ],
};

/** map の構成図のノードと線を図の枠に描いた `figure` */
const createFigure = (): HTMLElement => {
  const root = createRootFromHtml(
    renderDiagramFrame({
      frame: { kind: "map", title: "問い合わせの処理", legend: [], id: "tips" },
      body: renderFlow({
        definition: TIP_FLOW,
        id: "tips",
        options: { hints: true },
      }),
    }),
  );
  const figure = root.querySelector<HTMLElement>("figure.mdmark-diagram");
  if (!figure) {
    throw new Error("図が描かれていない");
  }
  return figure;
};

// フォーカスで開き、Esc で閉じてフォーカスを持ち主に残す（正常系）
test("test_attach_diagram_tips", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const owner = tipOwner(figure);
  // 実行
  owner.focus();
  // 検証
  const tip = tipOf(owner);
  expect(tip.hidden).toBe(false);
  await userEvent.keyboard("{Escape}");
  expect(tip.hidden).toBe(true);
  expect(document.activeElement).toBe(owner);
});

// ツールチップの上では閉じない（正常系）
test("test_attach_diagram_tips_when_hovered", async () => {
  // 準備
  vi.useFakeTimers();
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const owner = tipOwner(figure);
  const tip = tipOf(owner);
  owner.dispatchEvent(new PointerEvent("pointerenter"));
  // 実行
  owner.dispatchEvent(new PointerEvent("pointerleave"));
  tip.dispatchEvent(new PointerEvent("pointerenter"));
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(false);
});

// ノードのマーカーの外では開かない（正常系）
test("test_attach_diagram_tips_when_box_hovered", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const info = figure.querySelector<HTMLElement>(".mdmark-diagram-info");
  const box = info?.closest<HTMLElement>(".mdmark-diagram-node");
  const name = box?.querySelector<HTMLElement>(".mdmark-diagram-node-name");
  if (!info || !box || !name) {
    throw new Error("説明を持つノードが無い");
  }
  const tip = tipOf(info);
  // 実行
  box.dispatchEvent(new PointerEvent("pointerenter"));
  name.dispatchEvent(new PointerEvent("pointerenter"));
  // 検証
  expect(tip.hidden).toBe(true);
  // 実行
  info.dispatchEvent(new PointerEvent("pointerenter"));
  // 検証
  expect(tip.hidden).toBe(false);
});

/** 埋め込んだ HTML のヒント: ブロックの要素 1 つと、行内の要素 1 つ */
const HINT_BODY = [
  '<div data-hint="ブロックの説明" style="width: 20rem; padding: 1rem">ブロックの文字</div>',
  '<p>前の文字 <span data-hint="行内の説明">行内の単語</span> 後ろの文字</p>',
].join("\n");

/** ヒントを持つ埋め込んだ HTML を描いた `div.mdmark-html` */
const createEmbedded = (): HTMLElement => {
  const { root } = createRoot(wrapHtml({ html: HINT_BODY }));
  const embedded = root.querySelector<HTMLElement>("div.mdmark-html");
  if (!embedded) {
    throw new Error("埋め込んだ HTML が描かれていない");
  }
  return embedded;
};

/** 開いている（`hidden` でない）ツールチップの数 */
const openCount = (scope: ParentNode): number => {
  return [...scope.querySelectorAll<HTMLElement>('[role="tooltip"]')].filter(
    (tip) => !tip.hidden,
  ).length;
};

// 埋め込んだ HTML のヒントを開く（正常系）
test("test_attach_diagram_tips_when_embedded_hint", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const embedded = createEmbedded();
  const { detach } = attachDiagramTips({ figure: embedded, placement: "top" });
  detachers.push(detach);
  const block = embedded.querySelector<HTMLElement>(".mdmark-hint-block");
  const mark = embedded.querySelector<HTMLElement>(".mdmark-hint-mark");
  const inline = embedded.querySelector<HTMLElement>(".mdmark-hint-inline");
  if (!block || !mark || !inline) {
    throw new Error("ヒントの要素が描かれていない");
  }
  // 実行: ブロックの要素の文字の上
  block.dispatchEvent(new PointerEvent("pointerenter"));
  // 検証
  expect(openCount(embedded)).toBe(0);
  // 実行: マーカーの上
  mark.dispatchEvent(new PointerEvent("pointerenter"));
  // 検証
  expect(tipOf(mark).hidden).toBe(false);
  expect(tipOf(mark).textContent).toContain("ブロックの説明");
  expect(openCount(embedded)).toBe(1);
  // 実行: 行内の要素の上
  inline.dispatchEvent(new PointerEvent("pointerenter"));
  // 検証
  expect(tipOf(inline).hidden).toBe(false);
  expect(tipOf(inline).textContent).toContain("行内の説明");
  expect(tipOf(mark).hidden).toBe(true);
  expect(openCount(embedded)).toBe(1);
});

// 同じページに 2 回描いてもヒントの id が重ならない（正常系）
test("test_attach_diagram_tips_when_embedded_unique_ids", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const { html } = renderDoc({ markdown: wrapHtml({ html: HINT_BODY }) });
  const roots = [createRootFromHtml(html), createRootFromHtml(html)];
  // 実行
  for (const root of roots) {
    const embedded = root.querySelector<HTMLElement>("div.mdmark-html");
    if (!embedded) {
      throw new Error("埋め込んだ HTML が描かれていない");
    }
    detachers.push(
      attachDiagramTips({ figure: embedded, placement: "top" }).detach,
    );
  }
  // 検証
  const ids = roots.flatMap((root) =>
    [...root.querySelectorAll("[id]")].map((element) => element.id),
  );
  expect(ids.length).toBeGreaterThanOrEqual(4);
  expect(new Set(ids).size).toBe(ids.length);
  for (const root of roots) {
    const owners = root.querySelectorAll<HTMLElement>("[aria-describedby]");
    expect(owners.length).toBe(2);
    for (const owner of owners) {
      expect(root.contains(tipOf(owner))).toBe(true);
    }
  }
});

// 上に収まれば持ち主の上、bottom では下にツールチップを配置する（正常系）
test("test_attach_diagram_tips_when_placed", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const targets = [
    {
      name: "線のラベル",
      create: createFigure,
      owner: tipOwner,
    },
    {
      name: "ブロックのヒントのマーカー",
      create: createEmbedded,
      owner: (embedded: HTMLElement) => {
        const mark = embedded.querySelector<HTMLElement>(".mdmark-hint-mark");
        if (!mark) {
          throw new Error("ヒントのマーカーが描かれていない");
        }
        return mark;
      },
    },
  ];
  for (const target of targets) {
    for (const placement of ["top", "bottom"] as const) {
      const host = target.create();
      // 上にも下にも収まるよう、持ち主を画面の中ほどに配置する
      host
        .closest<HTMLElement>(".mdmark")
        ?.style.setProperty("margin", "100vh 0");
      const { detach } = attachDiagramTips({ figure: host, placement });
      detachers.push(detach);
      const owner = target.owner(host);
      owner.scrollIntoView({ block: "center" });
      // 実行
      owner.focus();
      // 検証
      const tipRect = tipOf(owner).getBoundingClientRect();
      const ownerRect = owner.getBoundingClientRect();
      if (placement === "top") {
        expect(tipRect.bottom, `${target.name} の top`).toBeLessThanOrEqual(
          ownerRect.top,
        );
      } else {
        expect(tipRect.top, `${target.name} の bottom`).toBeGreaterThanOrEqual(
          ownerRect.bottom,
        );
      }
      detach();
      removeRoots();
    }
  }
});

/** 入力・処理・出力を持つノードの右上のマーカー */
const infoMark = (figure: ParentNode): HTMLElement => {
  const info = figure.querySelector<HTMLElement>(".mdmark-diagram-info");
  if (!info) {
    throw new Error("入力・処理・出力を持つノードのマーカーが無い");
  }
  return info;
};

/** ブロックのヒントのマーカー */
const hintMark = (embedded: ParentNode): HTMLElement => {
  const mark = embedded.querySelector<HTMLElement>(".mdmark-hint-mark");
  if (!mark) {
    throw new Error("ヒントのマーカーが描かれていない");
  }
  return mark;
};

/** ポインターの種類を指定したポインターのイベント */
const pointer = ({
  type,
  pointerType,
}: {
  type: string;
  pointerType: string;
}): PointerEvent => {
  return new PointerEvent(type, {
    pointerType,
    bubbles: type === "pointerdown" || type === "pointerup",
  });
};

/**
 * タッチのタップを、実際の順序（`pointerenter`・`pointerdown`・`pointerup`・`pointerleave` の後にフォーカス）で発生させる。
 * `focus()` は既にフォーカスを持つ持ち主では `focus` を発火しない
 */
const tap = (owner: HTMLElement): void => {
  for (const type of [
    "pointerenter",
    "pointerdown",
    "pointerup",
    "pointerleave",
  ]) {
    owner.dispatchEvent(pointer({ type, pointerType: "touch" }));
  }
  owner.focus();
};

// タッチの 1 回のタップで開き、もう一度のタップで閉じる（正常系）
test("test_attach_diagram_tips_when_touch_tapped", async () => {
  // 準備
  vi.useFakeTimers();
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const mark = infoMark(figure);
  const tip = tipOf(mark);
  // 実行
  tap(mark);
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(false);
  // 実行
  tap(mark);
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(true);
});

// タッチで開いた後、外の pointerdown だけで閉じ、ツールチップの中では閉じない（正常系）
test("test_attach_diagram_tips_when_touch_outside", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const mark = infoMark(figure);
  const tip = tipOf(mark);
  const outside = document.createElement("p");
  document.body.append(outside);
  detachers.push(() => {
    outside.remove();
  });
  tap(mark);
  // 実行: ツールチップの中
  tip.dispatchEvent(pointer({ type: "pointerdown", pointerType: "touch" }));
  // 検証
  expect(tip.hidden).toBe(false);
  // 実行: 図の外（pointerleave・blur は送信しない）
  outside.dispatchEvent(pointer({ type: "pointerdown", pointerType: "touch" }));
  // 検証
  expect(tip.hidden).toBe(true);
});

// 埋め込んだ HTML のヒントもタッチで開閉する（正常系）
test("test_attach_diagram_tips_when_touch_embedded_hint", async () => {
  // 準備
  vi.useFakeTimers();
  const { attachDiagramTips } = await loadTips();
  const embedded = createEmbedded();
  const { detach } = attachDiagramTips({ figure: embedded, placement: "top" });
  detachers.push(detach);
  const mark = hintMark(embedded);
  const tip = tipOf(mark);
  const outside = document.createElement("p");
  document.body.append(outside);
  detachers.push(() => {
    outside.remove();
  });
  // 実行
  tap(mark);
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(false);
  // 実行
  tap(mark);
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(true);
  // 実行
  tap(mark);
  outside.dispatchEvent(pointer({ type: "pointerdown", pointerType: "touch" }));
  // 検証
  expect(tip.hidden).toBe(true);
});

// マウスの pointerdown では開閉を切り替えない（正常系）
test("test_attach_diagram_tips_when_mouse_pressed", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const mark = infoMark(figure);
  const tip = tipOf(mark);
  mark.dispatchEvent(pointer({ type: "pointerenter", pointerType: "mouse" }));
  // 実行
  mark.dispatchEvent(pointer({ type: "pointerdown", pointerType: "mouse" }));
  // 検証
  expect(tip.hidden).toBe(false);
});

// タッチで開いた後、ツールチップの中のタップでは閉じない（正常系）
test("test_attach_diagram_tips_when_touch_tip_tapped", async () => {
  // 準備
  vi.useFakeTimers();
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const mark = infoMark(figure);
  const tip = tipOf(mark);
  tap(mark);
  // 実行: ツールチップの中のタップ（フォーカスできない所なので、持ち主のフォーカスが離れる）
  for (const type of ["pointerdown", "pointerup", "pointerleave"]) {
    tip.dispatchEvent(pointer({ type, pointerType: "touch" }));
  }
  mark.blur();
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(false);
});

// グラフの項目と map の構成図のノードの説明のマーカーで開き、bottom で下に配置する（正常系）
test("test_attach_diagram_tips_when_chart_item", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const { root } = createRoot(
    wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT }),
  );
  const chart = root.querySelector<HTMLElement>("figure.mdmark-diagram");
  const map = createFigure();
  if (!chart) {
    throw new Error("図が描かれていない");
  }
  for (const figure of [chart, map]) {
    const { detach } = attachDiagramTips({ figure, placement: "bottom" });
    detachers.push(detach);
  }
  const item = chart.querySelector<HTMLElement>(".mdmark-diagram-item-hit");
  const nodeMark = map.querySelector<HTMLElement>(".mdmark-diagram-info");
  if (!item || !nodeMark) {
    throw new Error("グラフの項目かノードの説明のマーカーが無い");
  }
  // 実行: グラフの項目にフォーカスする
  item.focus();
  // 検証
  const itemTip = tipOf(item);
  expect(itemTip.hidden).toBe(false);
  expect(itemTip.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    item.getBoundingClientRect().bottom,
  );
  // 実行: ノードの説明のマーカーにポインターを乗せる
  nodeMark.dispatchEvent(
    new PointerEvent("pointerenter", { pointerType: "mouse" }),
  );
  // 検証
  const nodeTip = tipOf(nodeMark);
  expect(nodeTip.hidden).toBe(false);
  expect(nodeTip.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    nodeMark.getBoundingClientRect().bottom,
  );
  const open = [
    ...map.querySelectorAll<HTMLElement>('[role="tooltip"]'),
  ].filter((tip) => !tip.hidden);
  expect(open).toHaveLength(1);
});

// map の線の持ち主でない区間の帯に重ねても開き、線ごとの g から離れると閉じる（正常系）
test("test_attach_diagram_tips_when_wire_band_hovered", async () => {
  // 準備（2 つ目の帯だけが持ち主の線）
  vi.useFakeTimers();
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const holder = document.createElement("div");
  holder.innerHTML =
    '<svg><g class="map-wire-hit" data-wire="band"><rect class="map-wire-hit-segment" aria-hidden="true"></rect><rect class="map-wire-hit-segment" data-tip-owner="band" tabindex="0"></rect></g></svg><div class="mdmark-diagram-tip" data-tip-for="band" hidden>線の説明</div>';
  figure.append(...holder.childNodes);
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const group = figure.querySelector("g.map-wire-hit") as Element;
  const first = group.querySelector(".map-wire-hit-segment") as Element;
  const tip = figure.querySelector<HTMLElement>(
    '.mdmark-diagram-tip[data-tip-for="band"]',
  ) as HTMLElement;
  // 実行: 1 つ目の帯に重ねる（g へ伝わる）
  first.dispatchEvent(
    new PointerEvent("pointerenter", { pointerType: "mouse", bubbles: true }),
  );
  // 検証
  expect(tip.hidden).toBe(false);
  // 実行: 線ごとの g から離れる
  group.dispatchEvent(
    new PointerEvent("pointerleave", { pointerType: "mouse" }),
  );
  vi.runAllTimers();
  // 検証
  expect(tip.hidden).toBe(true);
});

/** 全文のツールチップの持ち主にした線のラベルを持つ図に、操作を付ける */
const attachFullText = async () => {
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  figure
    .closest<HTMLElement>(".mdmark")
    ?.style.setProperty("padding", "100vh 0");
  const owner = tipOwner(figure);
  owner.setAttribute("data-tip-full", "");
  const { detach } = attachDiagramTips({ figure, placement: "bottom" });
  detachers.push(detach);
  return { figure, owner, tip: tipOf(owner) };
};

// 全文のツールチップを、指定した側によらず上に配置し、上に収まらなければ下に配置する（正常系）
test("test_attach_diagram_tips_when_full_text_placed", async () => {
  // 準備
  const { owner, tip } = await attachFullText();
  owner.scrollIntoView({ block: "center" });
  // 実行・検証: 画面の中央
  owner.focus({ preventScroll: true });
  expect(tip.hidden).toBe(false);
  expect(tip.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    owner.getBoundingClientRect().top,
  );
  // 実行・検証: 画面の上端の近く
  owner.blur();
  await userEvent.keyboard("{Escape}");
  window.scrollBy(0, owner.getBoundingClientRect().top - 4);
  owner.focus({ preventScroll: true });
  expect(tip.hidden).toBe(false);
  expect(tip.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    owner.getBoundingClientRect().bottom,
  );
});

// 全文のツールチップは、持ち主をもう一度タップしても閉じない（正常系）
test("test_attach_diagram_tips_when_full_text_touched", async () => {
  // 準備
  vi.useFakeTimers();
  const { owner, tip } = await attachFullText();
  // 実行
  tap(owner);
  vi.advanceTimersByTime(1000);
  tap(owner);
  vi.advanceTimersByTime(1000);
  // 検証
  expect(tip.hidden).toBe(false);
  // 実行: 図の外
  document.body.dispatchEvent(
    pointer({ type: "pointerdown", pointerType: "touch" }),
  );
  // 検証
  expect(tip.hidden).toBe(true);
});

// 持ち主が表示する枠の外にある間は、全文のツールチップを見せない（正常系）
test("test_attach_diagram_tips_when_full_text_scrolled_out", async () => {
  // 準備
  const { figure, owner, tip } = await attachFullText();
  const viewport = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-viewport",
  );
  const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-sizer");
  if (!viewport || !stage) {
    throw new Error("表示する枠が無い");
  }
  stage.style.width = "4000px";
  owner.scrollIntoView({ block: "center", inline: "nearest" });
  owner.focus({ preventScroll: true });
  const scrollTo = async (left: number): Promise<void> => {
    viewport.scrollLeft = left;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  // 実行・検証: 枠の外
  await scrollTo(1500);
  expect(viewport.scrollLeft).toBe(1500);
  expect(tip.hidden).toBe(false);
  expect(getComputedStyle(tip).visibility).toBe("hidden");
  // 実行・検証: 枠の中
  await scrollTo(0);
  expect(getComputedStyle(tip).visibility).toBe("visible");
  expect(tip.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    owner.getBoundingClientRect().top,
  );
});

/** リンク 2 つを持つ意味の用語のノードと、後ろのボタンを持つ図に操作を付ける */
const attachTermFigure = async () => {
  const { attachDiagramTips } = await loadTips();
  const root = createRootFromHtml(
    `${renderDiagramFrame({
      frame: { kind: "map", title: "用語", legend: [], id: "terms" },
      body: renderFlow({
        definition: {
          width: 260,
          height: 120,
          nodes: [
            {
              id: "a",
              name: "{{補足}}",
              x: 24,
              y: 24,
              w: 180,
              h: 72,
              style: {},
            },
          ],
          wires: [],
        },
        id: "terms",
        options: {
          hints: true,
          lookup: () =>
            '<span class="mdmark-value"><a href="#x">1</a><a href="#y">2</a></span>',
        },
      }),
    })}<button type="button" data-after>後ろ</button>`,
  );
  const figure = root.querySelector<HTMLElement>("figure.mdmark-diagram");
  const term = root.querySelector<HTMLElement>(".mdmark-term");
  const tip = root.querySelector<HTMLElement>(
    '.mdmark-diagram-tip[data-tip-for^="term:"]',
  );
  if (!figure || !term || !tip) {
    throw new Error("用語のツールチップが無い");
  }
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  return { root, term, tip, links: [...tip.querySelectorAll("a")] };
};

// 用語から意味の中のリンクへ移り、用語の次の移動先へ抜ける（正常系）
test("test_attach_diagram_tips_when_tabbed_into_term", async () => {
  // 準備
  const { term, tip, links } = await attachTermFigure();
  term.focus();
  // 用語の次に Tab で移る要素を、ツールチップの無い順で記録する
  const next = [
    ...document.querySelectorAll<HTMLElement>("button, a[href], [tabindex]"),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      element.checkVisibility() &&
      !tip.contains(element) &&
      (term.compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
  )[0];
  // 実行・検証
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(links[0]);
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(tip.hidden).toBe(false);
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(links[1]);
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(next);
  // 実行・検証: 戻る操作
  term.focus();
  await userEvent.keyboard("{Tab}");
  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  expect(document.activeElement).toBe(term);
  await userEvent.keyboard("{Tab}");
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(term);
  expect(tip.hidden).toBe(true);
});

// 移動先の無いツールチップでは Tab の動きを変えない（正常系）
test("test_attach_diagram_tips_when_tip_without_target", async () => {
  // 準備
  const { attachDiagramTips } = await loadTips();
  const figure = createFigure();
  const { detach } = attachDiagramTips({ figure, placement: "top" });
  detachers.push(detach);
  const owner = tipOwner(figure);
  owner.focus();
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  // 実行
  owner.dispatchEvent(event);
  await userEvent.keyboard("{Tab}");
  // 検証
  expect(event.defaultPrevented).toBe(false);
  expect(document.activeElement).not.toBe(owner);
  expect(tipOf(owner).contains(document.activeElement)).toBe(false);
});
