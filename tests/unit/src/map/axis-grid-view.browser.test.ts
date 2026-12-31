import { afterEach, expect, test, vi } from "vitest";
import type * as AxisGridViewModule from "../../../../src/map/axis-grid-view.ts";
import type { MapState } from "../../../../src/map/state.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { runSteps } from "../../helpers/layout-steps.ts";
import {
  AXIS_GRID_LINE_BREAKS,
  BLOCK,
  BLOCK_DATA,
  BLOCK_LAYOUT_DATA,
  enlargeMap,
  GANTT,
  GANTT_DATA,
  GANTT_LAYOUT_DATA,
  GIT_GRAPH,
  GIT_GRAPH_DATA,
  JOURNEY,
  JOURNEY_DATA,
  mapRange,
  mapViewportOf,
  TIMELINE,
  TIMELINE_DATA,
} from "../../helpers/map.ts";
import {
  BLOCK_WIRE_LABELS,
  LONG_NEST_ID,
} from "../../helpers/map-block-labels.ts";
import { renderDoc } from "../../helpers/render.ts";
import {
  expectLinesPlaced,
  expectTextInside,
  rectsOverlap,
  textRectOf,
} from "../../helpers/wrapped-text.ts";

/** 軸と格子の配置の図を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const AXIS_GRID_VIEW = "../../../../src/map/axis-grid-view.ts";
const loadAxisGridView = (): Promise<typeof AxisGridViewModule> =>
  import(/* @vite-ignore */ AXIS_GRID_VIEW);
const loadSpec = () => import("../../../../src/map/spec.ts");
const loadConfig = () => import("../../../../src/config.ts");

const handles: Array<{ destroy: () => void }> = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  removeRoots();
  states.clear();
  history.replaceState(null, "", location.pathname);
  vi.restoreAllMocks();
});

/** 図の状態の記録（`attachMap` の `hooks.states` の代わり。鍵は図の番号の文字） */
const states = new Map<string, Partial<MapState>>();

/** 保った図の状態（`order` は 1 から数えた図の番号） */
const saved = (order = 1) => states.get(String(order)) ?? {};

/** 範囲を並べて描き、全ての図を付ける */
const setUp = async (
  ranges: Array<{ mermaid: string; data?: string; args?: string }>,
) => {
  const { attachMapAxisGrid } = await loadAxisGridView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: ranges.map((range) => mapRange(range)).join("\n") })
      .html,
  );
  for (const [index, range] of [
    ...root.querySelectorAll<HTMLElement>(".mdmark-map"),
  ].entries()) {
    handles.push(
      runSteps(
        attachMapAxisGrid({
          range,
          config: resolveConfig({}),
          options: {
            args: parseMapArgs(ranges[index]?.args ?? "").args,
            states,
            today: () => "2026-11-12",
          },
        }),
      ),
    );
  }
  return root;
};

/** 範囲の中の図の枠（`order` は 1 から数えた図の番号） */
const figureOf = ({ root, order = 1 }: { root: HTMLElement; order?: number }) =>
  root.querySelectorAll<HTMLElement>(
    'figure.mdmark-diagram[data-diagram="map"]',
  )[order - 1] as HTMLElement;

/** 項目の要素 */
const itemOf = ({ scope, key }: { scope: HTMLElement; key: string }) =>
  scope.querySelector<HTMLElement>(
    `.map-axis-item[data-node="${CSS.escape(key)}"]`,
  );

/** 項目の押せる要素 */
const hitOf = ({ scope, key }: { scope: HTMLElement; key: string }) =>
  itemOf({ scope, key })?.querySelector<HTMLElement>(
    ".mdmark-diagram-node-hit",
  ) ?? null;

/** 図の枠の中のキー操作 */
const pressKey = ({ target, key }: { target: Element | null; key: string }) =>
  target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

/** 帯の手順のバーの `ordinal` つ目（1 から）の区切りを押す */
const pressSegment = ({
  figure,
  ordinal,
}: {
  figure: HTMLElement;
  ordinal: number;
}) => {
  figure
    .closest(".mdmark-map")
    ?.querySelectorAll<HTMLElement>(".map-band .map-band-seg")
    [ordinal - 1]?.click();
};

// 5 種類を描く（正常系）
test("test_attach_map_axis_grid", async () => {
  // 準備・実行
  const root = await setUp([
    { mermaid: GANTT, data: GANTT_DATA },
    { mermaid: TIMELINE, data: TIMELINE_DATA },
    { mermaid: GIT_GRAPH, data: GIT_GRAPH_DATA },
    { mermaid: JOURNEY, data: JOURNEY_DATA },
    { mermaid: BLOCK, data: BLOCK_DATA },
  ]);
  // 検証
  const figures = root.querySelectorAll<HTMLElement>(
    'figure.mdmark-diagram[data-diagram="map"]',
  );
  expect(figures).toHaveLength(5);
  const kinds = [...root.querySelectorAll<HTMLElement>(".mdmark-map")].map(
    (range) => range.dataset["mapKind"],
  );
  expect(kinds).toEqual(["gantt", "timeline", "gitGraph", "journey", "block"]);
  expect(
    itemOf({ scope: figureOf({ root, order: 1 }), key: "imp" })?.querySelector(
      ".mdmark-diagram-info",
    ),
  ).not.toBeNull();
  expect(
    itemOf({ scope: figureOf({ root, order: 3 }), key: "axis" })?.querySelector(
      ".mdmark-diagram-info",
    ),
  ).not.toBeNull();
  const bands = [...root.querySelectorAll<HTMLElement>(".mdmark-map")].map(
    (range) => range.querySelector(".map-band") !== null,
  );
  expect(bands).toEqual([true, true, true, true, false]);
  expect(
    figureOf({ root, order: 3 }).querySelector(".mdmark-diagram-title")
      ?.textContent,
  ).toBe("Git グラフ");
  expect(
    figureOf({ root, order: 5 }).querySelector(".mdmark-diagram-title")
      ?.textContent,
  ).toBe("ブロック図");
});

// section を閉じて中へ入る（正常系）
test("test_attach_map_axis_grid_when_section_toggled", async () => {
  // 準備
  const root = await setUp([{ mermaid: GANTT, data: GANTT_DATA }]);
  const toggle = () =>
    root.querySelector<HTMLButtonElement>('[data-map-section-toggle="開発"]');
  // 実行
  toggle()?.click();
  // 検証
  expect(saved().collapsed).toEqual(["開発"]);
  expect(
    root.querySelector('.map-axis-frame[data-section="開発"]')?.textContent,
  ).toContain("開発（タスク 2 件）");
  expect(itemOf({ scope: root, key: "開発" })?.textContent).toBe("");
  expect(document.activeElement).toBe(toggle());
  // 実行・検証: 2 つ目の「準備」の中へ入る
  root
    .querySelector<HTMLButtonElement>('[data-map-section-enter="s3"]')
    ?.click();
  expect(saved().entered).toBe("s3");
  expect(
    root.querySelector(".map-axis-trail")?.textContent.replace(/\s+/g, " "),
  ).toContain("全体 › 準備");
  // 実行・検証: Esc で外へ戻る
  pressKey({ target: root.querySelector("figure"), key: "Escape" });
  expect(saved().entered).toBeUndefined();
});

// 項目・ブランチ・人を選ぶ（正常系）
test("test_attach_map_axis_grid_when_selected", async () => {
  // 準備
  const root = await setUp([
    { mermaid: GANTT, data: GANTT_DATA },
    { mermaid: GIT_GRAPH, data: GIT_GRAPH_DATA },
    { mermaid: JOURNEY, data: JOURNEY_DATA },
  ]);
  const branch = () =>
    figureOf({ root, order: 2 }).querySelector<HTMLButtonElement>(
      'button[data-map-branch="feat"]',
    );
  const actor = () =>
    figureOf({ root, order: 3 }).querySelector<HTMLButtonElement>(
      'button[data-map-actor="AI"]',
    );
  // 実行
  hitOf({ scope: figureOf({ root, order: 1 }), key: "des" })?.click();
  branch()?.click();
  actor()?.click();
  // 検証
  expect(saved(1).selected).toEqual(["item:des"]);
  expect(saved(2).selected).toEqual(["branch:feat"]);
  expect(saved(3).selected).toEqual(["actor:AI"]);
  expect(branch()?.getAttribute("aria-pressed")).toBe("true");
  expect(actor()?.getAttribute("aria-pressed")).toBe("true");
  // 実行・検証: Esc で選択を解除する
  pressKey({
    target: hitOf({ scope: figureOf({ root, order: 1 }), key: "des" }),
    key: "Escape",
  });
  expect(saved(1).selected).toEqual([]);
});

// 補足の layout（正常系）
test("test_attach_map_axis_grid_when_layout", async () => {
  // 準備
  const plain = await setUp([
    { mermaid: GANTT, data: GANTT_DATA },
    { mermaid: BLOCK, data: BLOCK_DATA },
  ]);
  const positionOf = ({ scope, key }: { scope: HTMLElement; key: string }) => {
    const style = itemOf({ scope, key })?.style;
    return { left: style?.left, top: style?.top };
  };
  const tst = positionOf({
    scope: figureOf({ root: plain, order: 1 }),
    key: "tst",
  });
  const doc = positionOf({
    scope: figureOf({ root: plain, order: 2 }),
    key: "doc",
  });
  removeRoots();
  states.clear();
  // 実行
  const root = await setUp([
    { mermaid: GANTT, data: GANTT_LAYOUT_DATA },
    { mermaid: BLOCK, data: BLOCK_LAYOUT_DATA },
  ]);
  // 検証
  expect(
    figureOf({ root, order: 1 })
      .querySelector('[data-map-section-toggle="公開"]')
      ?.getAttribute("aria-expanded"),
  ).toBe("false");
  expect(
    figureOf({ root, order: 2 })
      .querySelector('[data-map-section-toggle="core"]')
      ?.getAttribute("aria-expanded"),
  ).toBe("false");
  const mdmark = itemOf({ scope: figureOf({ root, order: 2 }), key: "mdmark" });
  expect(mdmark?.style.cssText).toContain("green");
  expect(
    positionOf({ scope: figureOf({ root, order: 1 }), key: "tst" }),
  ).toEqual(tst);
  // 閉じた core の行は低くなるため、doc は列の位置（x 座標）だけを比べる
  expect(
    positionOf({ scope: figureOf({ root, order: 2 }), key: "doc" }).left,
  ).toBe(doc.left);
});

// 再生（正常系）
test("test_attach_map_axis_grid_when_played", async () => {
  // 準備
  const root = await setUp([
    { mermaid: GIT_GRAPH, data: GIT_GRAPH_DATA },
    { mermaid: GANTT, data: GANTT_DATA },
  ]);
  // 実行
  pressSegment({ figure: figureOf({ root, order: 1 }), ordinal: 6 });
  // 検証
  const git = figureOf({ root, order: 1 });
  expect(
    git.closest(".mdmark-map")?.querySelector(".map-band-title")?.textContent,
  ).toBe("develop · c6");
  for (const item of git.querySelectorAll<HTMLElement>(".map-axis-item")) {
    expect(item.classList.contains("map-dim")).toBe(
      item.dataset["node"] !== "c6",
    );
  }
  // 実行・検証: 閉じた「公開」の中のタスクは「公開」を強調する
  figureOf({ root, order: 2 })
    .querySelector<HTMLButtonElement>('[data-map-section-toggle="公開"]')
    ?.click();
  pressSegment({ figure: figureOf({ root, order: 2 }), ordinal: 7 });
  const gantt = figureOf({ root, order: 2 });
  for (const item of gantt.querySelectorAll<HTMLElement>(".map-axis-item")) {
    expect(item.classList.contains("map-dim")).toBe(
      item.dataset["node"] !== "公開",
    );
  }
});

// 改行を持つ図の再生と、補足のキー（正常系）
test("test_attach_map_axis_grid_when_line_breaks", async () => {
  // 準備
  const key = "期間の一<br>期間の二";
  const root = await setUp([
    {
      mermaid: `${AXIS_GRID_LINE_BREAKS.timeline}\n`,
      data: JSON.stringify({
        version: 1,
        layout: { [key]: { color: "purple" } },
      }),
    },
  ]);
  // 実行
  pressSegment({ figure: figureOf({ root }), ordinal: 1 });
  // 検証
  const band = ["title", "text"]
    .map((name) => root.querySelector(`.map-band-${name}`)?.textContent ?? "")
    .join(" ");
  expect(band).toContain("期間の一 期間の二");
  expect(band).toContain("出来事の一 出来事の二");
  expect(itemOf({ scope: figureOf({ root }), key })?.style.cssText).toContain(
    "purple",
  );
});

/** 全角 40 文字の名前 */
const LONG_NAME = "長い名前の節".repeat(7).slice(0, 40);

/** 描いた文書の CSS を適用し、機能 `hints` の設定を指定して範囲を描き、図を付ける */
const setUpStyled = async ({
  mermaid,
  data,
  hints = true,
  hidden = false,
}: {
  mermaid: string;
  data?: string;
  hints?: boolean;
  /** `display: none` の要素の中で描くか */
  hidden?: boolean;
}) => {
  addStyles();
  const { attachMapAxisGrid } = await loadAxisGridView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid, data }) }).html,
  );
  root.style.width = "1000px";
  if (hidden) root.style.display = "none";
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  const handle = runSteps(
    attachMapAxisGrid({
      range,
      config: resolveConfig({ config: { features: { hints } } }),
      options: {
        args: parseMapArgs("").args,
        states,
        today: () => "2026-11-12",
      },
    }),
  );
  handles.push(handle);
  return { root, handle };
};

/** 要素の中の、省略した文字の持ち主 */
const truncatedIn = (scope: ParentNode | null | undefined): HTMLElement[] => [
  ...(scope?.querySelectorAll<HTMLElement>("[data-tip-full]") ?? []),
];

/** 省略した文字が指す全文のツールチップ */
const fullTipOf = (owner: Element | null | undefined): HTMLElement | null =>
  document.getElementById(owner?.getAttribute("aria-describedby") ?? "");

/** section の開閉のボタンを押す */
const toggleSection = ({ root, key }: { root: HTMLElement; key: string }) => {
  root
    .querySelector<HTMLElement>(
      `[data-map-section-toggle="${CSS.escape(key)}"]`,
    )
    ?.click();
};

/** ブランチ名のボタン */
const branchOf = ({ root, name }: { root: HTMLElement; name: string }) =>
  root.querySelector<HTMLElement>(`[data-map-branch="${CSS.escape(name)}"]`);

/** 長さの違うブランチ名を 1 つ持つ Git グラフ */
const gitGraphOf = (branch: string): string =>
  `gitGraph\n  commit id: "a"\n  branch ${branch}\n  commit id: "b"\n`;

/** 要素の中の件数の文字が、表示する幅に収まるか */
const countFits = (scope: Element | null): boolean => {
  const count = scope?.querySelector<HTMLElement>(".map-axis-count");
  return (
    count !== null &&
    count !== undefined &&
    count.clientWidth > 0 &&
    count.scrollWidth <= count.clientWidth
  );
};

/** 次の描画が終わるまで待つ */
const settle = async (): Promise<void> => {
  for (let frame = 0; frame < 3; frame += 1)
    await new Promise((resolve) => requestAnimationFrame(resolve));
};

// 長さの違う見出し（正常系）
test("test_attach_map_axis_grid_when_long_titles", async () => {
  // 準備・実行
  const names = [LONG_NAME, "二つ目の節名", "節"];
  const { root } = await setUpStyled({
    mermaid: [
      "timeline",
      ...names.flatMap((...[name, at]) => [
        `  section ${name}`,
        `    期間 ${String(at)} : 出来事 ${String(at)}`,
      ]),
      "",
    ].join("\n"),
  });
  // 検証
  const heads = names.map(
    (name) =>
      root.querySelector(
        `.map-axis-frame[data-section="${name}"] .map-axis-frame-head`,
      ) as HTMLElement,
  );
  const lines = heads.map((head) => {
    if (!head.classList.contains("is-below")) return 0;
    const title = head.querySelector(".map-axis-frame-title") as HTMLElement;
    return Math.round(title.clientHeight / 18);
  });
  expect(lines).toEqual([2, 1, 0]);
  expect(heads.map((head) => truncatedIn(head).length)).toEqual([1, 0, 0]);
  const bottom = Math.max(
    ...heads.map(
      (head) =>
        head.querySelector(".map-axis-frame-title")?.getBoundingClientRect()
          .bottom ?? 0,
    ),
  );
  for (const period of root.querySelectorAll('[data-shape="period"]'))
    expect(period.getBoundingClientRect().top).toBeGreaterThan(bottom);
});

// 省略したブランチ名の押下（正常系）
test("test_attach_map_axis_grid_when_truncated_branch_pressed", async () => {
  for (const hints of [true, false]) {
    // 準備
    const { root, handle } = await setUpStyled({
      mermaid: gitGraphOf(LONG_NAME),
      hints,
    });
    const button = () => branchOf({ root, name: LONG_NAME });
    // 実行
    button()?.focus();
    button()?.click();
    // 検証
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(button());
    const tip = fullTipOf(button());
    expect(tip?.textContent).toContain(LONG_NAME);
    expect(tip?.hidden).toBe(false);
    handle.destroy();
    removeRoots();
    states.clear();
  }
});

// 全文を出している間の Esc（正常系）
test("test_attach_map_axis_grid_when_escape_with_full_text", async () => {
  // 準備
  const { root } = await setUpStyled({ mermaid: gitGraphOf(LONG_NAME) });
  const button = () => branchOf({ root, name: LONG_NAME });
  button()?.focus();
  button()?.click();
  expect(fullTipOf(button())?.hidden).toBe(false);
  // 実行・検証: 1 回目は全文だけを閉じる
  pressKey({ target: button(), key: "Escape" });
  expect(fullTipOf(button())?.hidden).toBe(true);
  expect(button()?.getAttribute("aria-pressed")).toBe("true");
  // 実行・検証: 2 回目は選択を解除する
  pressKey({ target: button(), key: "Escape" });
  expect(button()?.getAttribute("aria-pressed")).toBe("false");
  expect(fullTipOf(button())?.hidden).toBe(true);
});

// 名前の長さの違う section を閉じる（正常系）
test("test_attach_map_axis_grid_when_long_name_collapsed", async () => {
  // 準備
  const { root } = await setUpStyled({
    mermaid: `timeline\n  section ${LONG_NAME}\n    期間 1 : 一\n  section 短節\n    期間 2 : 二\n`,
  });
  // 実行
  for (const key of [LONG_NAME, "短節"]) toggleSection({ root, key });
  // 検証
  const long = itemOf({ scope: root, key: LONG_NAME });
  const short = itemOf({ scope: root, key: "短節" });
  const sizeOf = (item: HTMLElement | null) => {
    const box = item?.getBoundingClientRect();
    return [box?.width, box?.height];
  };
  expect(sizeOf(long)).toEqual(sizeOf(short));
  expect(truncatedIn(long)).toHaveLength(1);
  expect(truncatedIn(short)).toHaveLength(0);
  expect(countFits(long)).toBe(true);
  expect(countFits(short)).toBe(true);
});

// 隠れた要素の中で描いてから見せる（正常系）
test("test_attach_map_axis_grid_when_shown_later", async () => {
  // 準備
  const { root } = await setUpStyled({
    mermaid: gitGraphOf(LONG_NAME),
    hidden: true,
  });
  expect(truncatedIn(root)).toHaveLength(0);
  // 実行
  root.style.display = "";
  // 検証
  await vi.waitFor(() => {
    expect(
      fullTipOf(branchOf({ root, name: LONG_NAME }))?.textContent,
    ).toContain(LONG_NAME);
  });
});

// 軸の先頭の短い section を閉じたガントチャート（正常系）
test("test_attach_map_axis_grid_when_short_gantt_collapsed", async () => {
  // 準備
  const { root } = await setUpStyled({
    mermaid: [
      "gantt",
      "  dateFormat YYYY-MM-DD",
      `  section ${LONG_NAME}`,
      ...Array.from(
        { length: 12 },
        (...[, at]) => `    作業 ${String(at)} :t${String(at)}, 2026-11-01, 1d`,
      ),
      "  section 短節",
      "    検証 :u1, 2026-11-05, 20d",
      "",
    ].join("\n"),
    data: JSON.stringify({
      version: 1,
      notes: { [LONG_NAME]: "節の説明" },
    }),
  });
  // 実行
  for (const key of [LONG_NAME, "短節"]) toggleSection({ root, key });
  // 検証
  const headOf = (name: string) =>
    root.querySelector(
      `.map-axis-frame[data-section="${name}"] .map-axis-frame-head`,
    ) as HTMLElement;
  const head = headOf(LONG_NAME);
  const [title, ...others] = truncatedIn(head);
  expect(others).toEqual([]);
  expect(fullTipOf(title)?.textContent).toContain(LONG_NAME);
  expect(title?.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);
  expect(truncatedIn(headOf("短節"))).toHaveLength(0);
  expect(head.textContent).toContain("（タスク 12 件）");
  expect(countFits(head)).toBe(true);
  const bar = itemOf({ scope: root, key: LONG_NAME })?.getBoundingClientRect();
  expect(bar?.width).toBeCloseTo(28, 0);
  for (const element of [
    head,
    ...head.querySelectorAll("button, .mdmark-diagram-info"),
  ])
    expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(
      (bar?.left ?? 0) + 0.5,
    );
});

// 書体の読み込みが終わった後の再計測（正常系）
test("test_attach_map_axis_grid_when_fonts_ready", async () => {
  // 準備
  let resolveReady: (fonts: FontFaceSet) => void = () => undefined;
  const ready = new Promise<FontFaceSet>((resolve) => {
    resolveReady = resolve;
  });
  vi.spyOn(document.fonts, "ready", "get").mockReturnValue(ready);
  const name = "iiiiiiiiiiiiii";
  const changed = await setUpStyled({ mermaid: gitGraphOf(name) });
  const kept = await setUpStyled({ mermaid: gitGraphOf(name) });
  const destroyed = await setUpStyled({ mermaid: gitGraphOf(name) });
  const button = (root: HTMLElement) => branchOf({ root, name });
  expect(truncatedIn(changed.root)).toHaveLength(0);
  for (const { root } of [changed, destroyed]) {
    const figure = figureOf({ root });
    figure.style.setProperty("font-family", "monospace");
    figure.style.setProperty("letter-spacing", "8px");
  }
  destroyed.handle.destroy();
  const before = [kept, destroyed].map(({ root }) => button(root));
  // 実行
  resolveReady(document.fonts);
  await ready;
  await settle();
  // 検証
  expect(fullTipOf(button(changed.root))?.textContent).toContain(name);
  expect([kept, destroyed].map(({ root }) => button(root))).toEqual(before);
  for (const [at, { root }] of [kept, destroyed].entries())
    expect(button(root)).toBe(before[at]);
});

/** `main` と `feat` のブランチを持ち、`feat` を `main` へ取り込む Git グラフ */
const GIT_FEAT = [
  "gitGraph",
  '  commit id: "a"',
  "  branch feat",
  '  commit id: "b"',
  "  checkout main",
  "  merge feat",
  "",
].join("\n");

/** 図の中の、薄くした要素の目印（項目の `data-node`・ブランチ名・線の経路） */
const dimmedIn = (root: HTMLElement): string[] =>
  [...figureOf({ root }).querySelectorAll<HTMLElement | SVGElement>(".map-dim")]
    .map(
      (element) =>
        element.dataset["node"] ??
        element.dataset["mapBranch"] ??
        element.getAttribute("d") ??
        "",
    )
    .sort();

/** 説明のマーカー（`owner` は `data-tip-owner`） */
const infoOf = ({ root, owner }: { root: HTMLElement; owner: string }) =>
  root.querySelector<HTMLButtonElement>(
    `.mdmark-diagram-info[data-tip-owner="${CSS.escape(owner)}"]`,
  );

/** 押した状態のブランチ名 */
const pressedBranches = (root: HTMLElement): string[] =>
  [
    ...root.querySelectorAll<HTMLElement>(
      '[data-map-branch][aria-pressed="true"]',
    ),
  ].map((button) => button.dataset["mapBranch"] ?? "");

// ブランチの説明と色（正常系）
test("test_attach_map_axis_grid_when_branch_notes", async () => {
  // 準備
  const { root } = await setUpStyled({
    mermaid: GIT_FEAT,
    data: JSON.stringify({
      version: 1,
      notes: { feat: { text: "機能を追加する枝" } },
      layout: { feat: { color: "purple" } },
    }),
  });
  const info = infoOf({ root, owner: "branch:feat" });
  // 実行: 押す（マウスで押すと、フォーカスを受けてから click が起きる）
  info?.focus();
  info?.click();
  // 検証
  expect(branchOf({ root, name: "feat" })?.nextElementSibling).toBe(info);
  const tip = fullTipOf(info);
  expect(tip?.hidden).toBe(false);
  expect(tip?.textContent).toContain("機能を追加する枝");
  expect(infoOf({ root, owner: "branch:main" })).toBeNull();
  const lanes = [
    ...root.querySelectorAll<SVGElement>('.map-axis-lane[data-lane="branch"]'),
  ].map((lane) => lane.getAttribute("style"));
  expect(lanes[0]).not.toContain("purple");
  expect(lanes[1]).toContain("purple");
  expect(itemOf({ scope: root, key: "b" })?.style.cssText).toContain("purple");
  expect(itemOf({ scope: root, key: "a" })?.style.cssText).not.toContain(
    "purple",
  );
  expect(pressedBranches(root)).toEqual([]);
});

// ブランチ名を指す案内（正常系）
test("test_attach_map_axis_grid_when_branch_walked", async () => {
  // 準備
  const root = await setUp([
    {
      mermaid: GIT_FEAT,
      data: JSON.stringify({
        version: 1,
        walkthroughs: [
          { text: "枝を案内する", nodes: ["feat"] },
          { text: "commit を案内する", nodes: ["a"] },
        ],
      }),
    },
  ]);
  const branch = () => branchOf({ root, name: "feat" });
  branch()?.click();
  const selected = dimmedIn(root);
  branch()?.click();
  expect(selected).not.toEqual([]);
  // 実行・検証: ブランチ名を指す手順
  pressSegment({ figure: figureOf({ root }), ordinal: 1 });
  expect(dimmedIn(root)).toEqual(selected);
  expect(pressedBranches(root)).toEqual([]);
  // 実行・検証: commit を指す手順
  pressSegment({ figure: figureOf({ root }), ordinal: 2 });
  for (const item of root.querySelectorAll<HTMLElement>(".map-axis-item"))
    expect(item.classList.contains("map-dim")).toBe(
      item.dataset["node"] !== "a",
    );
  // 実行・検証: 停止する
  root.querySelector<HTMLElement>(".map-band-title")?.click();
  expect(dimmedIn(root)).toEqual([]);
});

// Git グラフに適用しない指定（正常系）
test("test_attach_map_axis_grid_when_git_graph_unsupported_options", async () => {
  // 準備
  for (const key of ["feat", "a"]) {
    const root = await setUp([
      {
        mermaid: GIT_FEAT,
        args: JSON.stringify({ focus: key }),
        data: JSON.stringify({
          version: 1,
          layout: { [key]: { collapsed: true } },
          walkthroughs: [{ text: "案内", nodes: ["b"], enter: key }],
        }),
      },
    ]);
    expect(dimmedIn(root)).toEqual([]);
    // 実行
    pressSegment({ figure: figureOf({ root }), ordinal: 1 });
    // 検証
    const items = [...root.querySelectorAll<HTMLElement>(".map-axis-item")];
    expect(items).toHaveLength(3);
    expect(root.querySelectorAll("[data-map-branch]")).toHaveLength(2);
    expect(root.querySelector("[data-selected]")).toBeNull();
    expect(pressedBranches(root)).toEqual([]);
    expect(root.querySelector(".map-axis-trail")).toBeNull();
    for (const item of items)
      expect(item.classList.contains("map-dim")).toBe(
        item.dataset["node"] !== "b",
      );
    removeRoots();
    states.clear();
  }
});

// 図に描かないブランチを指す指定（正常系）
test("test_attach_map_axis_grid_when_branch_without_commits", async () => {
  // 準備
  const root = await setUp([
    {
      mermaid: `${GIT_FEAT}  branch empty\n`,
      data: JSON.stringify({
        version: 1,
        notes: { empty: { text: "まだ無い枝" } },
        layout: { empty: { color: "purple" } },
        walkthroughs: [{ text: "枝を案内する", nodes: ["empty"] }],
      }),
    },
  ]);
  // 実行
  pressSegment({ figure: figureOf({ root }), ordinal: 1 });
  // 検証
  expect(branchOf({ root, name: "empty" })).toBeNull();
  expect(root.querySelector(".mdmark-diagram-info")).toBeNull();
  expect(dimmedIn(root)).toEqual([]);
});

// マーカーにフォーカスしたまま再描画する（正常系）
test("test_attach_map_axis_grid_when_info_focused_redrawn", async () => {
  // 準備
  const { root } = await setUpStyled({
    mermaid: GIT_FEAT,
    data: JSON.stringify({
      version: 1,
      notes: { feat: { text: "機能を追加する枝" }, b: { text: "最初の版" } },
    }),
  });
  for (const owner of ["branch:feat", "node:b"]) {
    branchOf({ root, name: "feat" })?.click();
    const before = infoOf({ root, owner });
    before?.focus();
    expect(pressedBranches(root)).toEqual(["feat"]);
    // 実行
    pressKey({ target: before, key: "Escape" });
    // 検証
    expect(pressedBranches(root)).toEqual([]);
    const after = infoOf({ root, owner });
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    expect(document.activeElement).toBe(after);
  }
});

// 変えた高さを、開閉の後にもう一度付けても保つ（正常系）
test("test_attach_map_axis_grid_when_height_restored", async () => {
  // 準備
  addStyles();
  /** 付けた図を片付け、同じ範囲をもう一度付ける */
  const attachAgain = async () => {
    for (const handle of handles.splice(0)) handle.destroy();
    removeRoots();
    return setUp([{ mermaid: GANTT, data: GANTT_DATA }]);
  };
  const first = await attachAgain();
  const initial = mapViewportOf(first).clientHeight;
  // 実行
  const changed = enlargeMap(first);
  first
    .querySelector<HTMLButtonElement>('[data-map-section-toggle="開発"]')
    ?.click();
  const again = await attachAgain();
  // 検証
  expect(Number.parseFloat(changed)).toBeGreaterThan(initial);
  expect(mapViewportOf(again).style.height).toBe(changed);
  expect(
    again.querySelector<HTMLButtonElement>('[data-map-section-toggle="開発"]')
      ?.ariaExpanded,
  ).toBe("false");
  // 実行: 新規の記録で付ける
  states.clear();
  const plain = await attachAgain();
  // 検証
  expect(mapViewportOf(plain).clientHeight).toBe(initial);
});

// 改行を持たない長い項目の文字（正常系）
test("test_attach_map_axis_grid_when_long_items", async () => {
  // 準備・実行
  const setUpAll = (mermaid: string) => setUpStyled({ mermaid });
  const timeline = await setUpAll(`timeline\n  期間 : ${LONG_NAME} : 次\n`);
  const block = await setUpAll(
    `block-beta\n  columns 1\n  a["${LONG_NAME}"]\n  b["次"]\n`,
  );
  const git = await setUpAll(
    `gitGraph\n  commit id: "${LONG_NAME}"\n  branch feat\n  commit id: "次"\n`,
  );
  const journey = await setUpAll(`journey\n  ${LONG_NAME}: 3: 人\n`);
  // 検証
  for (const { root } of [timeline, block, git, journey])
    expectLinesPlaced(root);
  for (const { root } of [timeline, block])
    for (const item of root.querySelectorAll(".map-axis-item"))
      expectTextInside({
        text: item.querySelector(".mdmark-diagram-node-name") as Element,
        box: item,
      });
  const caption = git.root.querySelector(".map-axis-caption") as Element;
  for (const other of git.root.querySelectorAll(
    '.map-axis-branch-head, .map-axis-item:not([data-node="1"])',
  ))
    expect(
      rectsOverlap({
        a: textRectOf(caption),
        b: other.getBoundingClientRect(),
      }),
    ).toBe(false);
  const task = journey.root.querySelector(
    ".map-axis-task [data-wrap-key]",
  ) as Element;
  const dots = journey.root.querySelector(".map-axis-actors") as Element;
  expect(
    rectsOverlap({ a: textRectOf(task), b: dots.getBoundingClientRect() }),
  ).toBe(false);
  expectTextInside({
    text: task,
    box: journey.root.querySelector(".mdmark-diagram-stage") as Element,
  });
});

// 書体を読み込み終えた後に行の数が変わる（正常系）
test("test_attach_map_axis_grid_when_fonts_ready_rewraps_item", async () => {
  // 準備
  let resolveReady: (fonts: FontFaceSet) => void = () => undefined;
  const ready = new Promise<FontFaceSet>((resolve) => {
    resolveReady = resolve;
  });
  vi.spyOn(document.fonts, "ready", "get").mockReturnValue(ready);
  const { root } = await setUpStyled({
    mermaid: "timeline\n  期間 : 出来事の長い名前を記載する\n",
  });
  const event = () =>
    root.querySelector<HTMLElement>('[data-shape="event"]') as HTMLElement;
  const before = event().offsetHeight;
  figureOf({ root }).style.setProperty("letter-spacing", "12px");
  // 実行
  resolveReady(document.fonts);
  await ready;
  await settle();
  // 検証
  const lines = Number(
    event().querySelector<HTMLElement>("[data-wrap-key]")?.dataset["wrapLines"],
  );
  expectLinesPlaced(root);
  expect(event().offsetHeight).toBeGreaterThan(before);
  expect(event().offsetHeight).toBe(17 * lines + 14);
});

/** 線のラベルと、重ねない要素（ブロック・見出し・ボタン・パンくず・ほかのラベル）が重ならないことを確認する */
const expectLabelsClear = (root: HTMLElement): void => {
  const labels = [
    ...root.querySelectorAll<HTMLElement>(".map-axis-wire-label"),
  ];
  expect(labels.length).toBeGreaterThan(0);
  const others = [
    ...root.querySelectorAll<HTMLElement>(
      ".map-axis-item, .map-axis-frame-head, .map-axis-grip, .map-axis-trail",
    ),
  ];
  for (const [index, label] of labels.entries()) {
    expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    for (const other of [...others, ...labels.slice(index + 1)])
      expect(
        rectsOverlap({
          a: label.getBoundingClientRect(),
          b: other.getBoundingClientRect(),
        }),
        `${label.textContent} と ${other.textContent}`,
      ).toBe(false);
  }
};

// 描いた線のラベルを重ねない（正常系）
test("test_attach_map_axis_grid_when_block_wire_labels", async () => {
  for (const mermaid of Object.values(BLOCK_WIRE_LABELS)) {
    // 準備・実行
    const { root } = await setUpStyled({ mermaid });
    // 検証
    expectLabelsClear(root);
    removeRoots();
  }
});

// 入れ子を閉じる・中へ入る（正常系）
test("test_attach_map_axis_grid_when_block_wire_labels_nested", async () => {
  // 準備
  const { root } = await setUpStyled({ mermaid: BLOCK_WIRE_LABELS.nested });
  const press = (name: string) => {
    root
      .querySelector<HTMLButtonElement>(`[${name}="${LONG_NEST_ID}"]`)
      ?.click();
  };
  // 実行・検証: 閉じる・開く・中へ入る
  press("data-map-section-toggle");
  expect(root.querySelector(".map-axis-grip")).not.toBeNull();
  expectLabelsClear(root);
  press("data-map-section-toggle");
  expectLabelsClear(root);
  press("data-map-section-enter");
  expect(root.querySelector(".map-axis-trail")).not.toBeNull();
  expectLabelsClear(root);
});

// 書体を読み込み終えた後にラベルの幅が変わる（正常系）
test("test_attach_map_axis_grid_when_fonts_ready_widens_label", async () => {
  // 準備
  let resolveReady: (fonts: FontFaceSet) => void = () => undefined;
  const ready = new Promise<FontFaceSet>((resolve) => {
    resolveReady = resolve;
  });
  vi.spyOn(document.fonts, "ready", "get").mockReturnValue(ready);
  const { root } = await setUpStyled({
    mermaid: 'block-beta\n  columns 2\n  a b\n  a -- "iiiiiiiiiiii" --> b\n',
  });
  const leftOf = () =>
    root.querySelector<HTMLElement>('[data-node="b"]')?.offsetLeft ?? 0;
  const before = leftOf();
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  range.style.setProperty("--mdmark-font-body", "monospace");
  range.style.fontFamily = "monospace";
  // 実行
  resolveReady(document.fonts);
  await ready;
  await settle();
  // 検証
  expect(leftOf()).toBeGreaterThan(before);
});
