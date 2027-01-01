import { afterEach, expect, test, vi } from "vitest";
import type * as InlineIconsModule from "../../../../src/inline-icons.ts";
import type { MdmarkIconNode } from "../../../../src/shared/icon-node.logic.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { countLayouts } from "../../helpers/layout-steps.ts";
import { SHORT_LIMIT } from "../../helpers/limits.ts";
import {
  ARCH,
  BLOCK,
  C4,
  C4_COMPONENT,
  C4_CONTAINER,
  C4_DEPLOYMENT,
  C4_DYNAMIC,
  CLASS,
  CONFIG,
  DATA,
  ER,
  FLOW,
  GANTT,
  GIT_GRAPH,
  JOURNEY,
  MINDMAP,
  mapRange,
  SEQUENCE,
  STATE,
  TIMELINE,
} from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";

// アイコンの読み込み先を差し替えられるようにする（既定は実際の処理を呼ぶ）
vi.mock("../../../../src/inline-icons.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof InlineIconsModule>();
  return { ...actual, findIconNode: vi.fn(actual.findIconNode) };
});

/** dist/map.js の入口を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMap = () => import("../../../../src/map/index.ts");
/** `attachMap` の型 */
type AttachMap = Awaited<ReturnType<typeof loadMap>>["attachMap"];

const loadConfig = () => import("../../../../src/config.ts");

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) detach();
  vi.useRealTimers();
  vi.restoreAllMocks();
  removeRoots();
  sessionStorage.clear();
});

/** map の範囲を描いた文書に attachMap を付ける */
const attach = async (markdown: string) => {
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(renderDoc({ markdown }).html);
  const detach = attachMap({
    root,
    config: resolveConfig({ config: { map: CONFIG } }),
  });
  detachers.push(detach);
  return { root, detach };
};

// 構成図とシーケンス図（正常系）
test("test_attach_map", async () => {
  // 準備・実行
  const { root, detach } = await attach(
    `${mapRange({ mermaid: FLOW, data: DATA })}\n${mapRange({ mermaid: SEQUENCE })}`,
  );
  // 検証
  expect(
    root.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
  ).toHaveLength(2);
  detach();
  detachers.pop();
  const node = root.querySelector<HTMLElement>("[data-node]");
  node?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  expect(node?.hasAttribute("data-selected")).toBe(false);
});

// 折りたたみ（正常系）
test("test_attach_map_when_collapse", async () => {
  // 準備・実行
  const { root } = await attach(
    mapRange({
      args: '{"title": "全体", "collapse": {"open": false}}',
      mermaid: FLOW,
    }),
  );
  // 検証
  const details = root.querySelector("details");
  expect(details?.hasAttribute("open")).toBe(false);
  expect(details?.querySelector("summary")?.textContent.trim()).toBe("全体");
  expect(details?.querySelector('figure[data-diagram="map"]')).not.toBeNull();
});

// 書き方の誤り（異常系）
test("test_attach_map_when_problems", async () => {
  // 準備・実行
  const { root } = await attach(
    mapRange({
      mermaid: "flowchart LR\n  A --> B\n  A -> B\n",
      data: '{"version": 1, "layuot": {}}',
    }),
  );
  // 検証
  const warnings = root.querySelectorAll(".mdmark-syntax-warning");
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.textContent).toContain("A -> B");
  expect(warnings[0]?.textContent).toContain("layuot");
  expect(
    warnings[0]?.nextElementSibling?.matches(".mdmark-map, figure, details"),
  ).toBe(true);
});

// 補足の定義の無い注記の参照（異常系）
test("test_attach_map_when_annotation_undefined", async () => {
  // 準備
  const markdown = `${mapRange({
    mermaid: FLOW,
    data: '{"version": 1, "notes": {"mount": {"annotations": ["cond", "gone"]}}}',
  })}\n※[cond]: 条件の補足\n`;
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const config = resolveConfig({ config: { map: CONFIG } });
  // 実行
  const { root } = await attach(markdown);
  const off = createRootFromHtml(
    renderDoc({ markdown, features: { annotations: false } }).html,
  );
  detachers.push(attachMap({ root: off, config }));
  // 検証
  const warnings = root.querySelectorAll(".mdmark-syntax-warning");
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.textContent).toContain("gone");
  expect(warnings[0]?.textContent).not.toContain("※[cond]");
  expect(off.querySelectorAll(".mdmark-syntax-warning")).toHaveLength(0);
});

// 構成図に無い再生の相手（正常系）
test("test_attach_map_when_missing_participant", async () => {
  // 準備・実行
  const sequence = `${SEQUENCE}  ghost->>mount: 外からの呼び出し\n`;
  const { root } = await attach(
    `${mapRange({ mermaid: FLOW, data: DATA })}\n${mapRange({ mermaid: sequence, data: '{"version": 1, "plays_over": 1}' })}`,
  );
  // 検証
  const figures = root.querySelectorAll("figure.mdmark-diagram");
  expect(figures).toHaveLength(2);
  const warnings = [...root.querySelectorAll(".mdmark-syntax-warning")];
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.textContent).toContain("ghost");
  expect(
    (warnings[0] as Element).compareDocumentPosition(figures[1] as Element) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

// 再生で構成図を移す（正常系）
test("test_attach_map_when_played_follow", async () => {
  // 準備
  const { zoomControlOf } = await import(
    "../../../../src/shared/zoom.interact.ts"
  );
  const { root } = await attach(
    `${mapRange({ mermaid: FLOW, data: DATA })}\n${mapRange({ mermaid: SEQUENCE, data: '{"version": 1, "plays_over": 1}' })}`,
  );
  const [flow, seq] = [...root.querySelectorAll("figure.mdmark-diagram")];
  const viewport = flow?.querySelector(
    ".mdmark-diagram-viewport",
  ) as HTMLElement;
  const zoom = zoomControlOf(viewport);
  if (!zoom) {
    throw new Error("拡大・縮小が付いていない");
  }
  const centerRect = vi.spyOn(zoom, "centerRect").mockImplementation(() => {});
  /** 帯を描き直した後の区切りを引く */
  const segment = (index: number) =>
    seq?.closest(".mdmark-map")?.querySelectorAll<HTMLElement>(".map-band-seg")[
      index
    ];
  // 実行
  segment(0)?.click();
  // 検証
  expect(centerRect).toHaveBeenCalledTimes(1);
  // 実行
  viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  segment(1)?.click();
  // 検証
  expect(centerRect).toHaveBeenCalledTimes(2);
});

// 範囲の外の map の図は警告を出さない（正常系）
test("test_attach_map_when_plain", async () => {
  // 準備・実行
  const { root } = await attach(
    '```mermaid\nflowchart LR\n  A[仕様] --> B[実装]\n  click A "javascript:alert(1)"\n```\n',
  );
  // 検証
  expect(
    root.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
  ).toHaveLength(1);
  expect(root.querySelector(".mdmark-syntax-warning")).toBeNull();
  expect(
    root.querySelector('[data-node="A"] a.mdmark-diagram-node-link'),
  ).toBeNull();
  expect(root.querySelector("a.mdmark-diagram-node-link")).toBeNull();
});

// 見た目の指定を持つ図を mermaid のコードブロックに戻す（正常系）
test("test_attach_map_when_plain_styled", async () => {
  // 準備
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown:
        '```mermaid\n%%{init: {"theme": "forest"}}%%\nflowchart LR\n  A --> B\n  style A fill:#f9f\n```\n\n```mermaid\nflowchart LR\n  C[受付]:::warn --> D\n  C -> ->\n```\n',
    }).html,
  );
  // 実行
  detachers.push(
    attachMap({ root, config: resolveConfig({ config: { map: CONFIG } }) }),
  );
  // 検証
  expect(root.querySelectorAll("[data-mdmark-mermaid]")).toHaveLength(0);
  const ranges = [...root.querySelectorAll<HTMLElement>("div.mdmark-map")];
  expect(ranges).toHaveLength(2);
  for (const range of ranges) {
    expect(
      range.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
    ).toHaveLength(1);
  }
  const nodeA = ranges[0]?.querySelector<HTMLElement>('[data-node="A"]');
  expect(nodeA?.style.getPropertyValue("--map-node-fill").trim()).toBe("#f9f");
  expect(ranges[0]?.querySelector(".mdmark-syntax-warning")).toBeNull();
  const warning = ranges[1]?.querySelector(".mdmark-syntax-warning");
  expect(warning?.textContent).toContain("C -> ->");
  expect(warning?.textContent).not.toContain("warn");
});

// マインドマップ（正常系）
test("test_attach_map_when_mindmap", async () => {
  // 準備
  const { MINDMAP_PLAIN } = await import("../../helpers/map.ts");
  const withIcon = "mindmap\n  root\n    A\n      ::icon(fa fa-book)\n";
  // 実行
  const { root } = await attach(
    `${mapRange({ mermaid: MINDMAP_PLAIN })}\n\`\`\`mermaid\n${withIcon}\`\`\`\n`,
  );
  // 検証
  const figures = root.querySelectorAll("figure.mdmark-diagram");
  expect(figures).toHaveLength(2);
  for (const figure of figures) {
    expect(figure.querySelectorAll(".map-mindmap-item").length).toBeGreaterThan(
      0,
    );
  }
  expect(figures[1]?.textContent).not.toContain("::icon");
  expect(root.querySelectorAll("[data-mdmark-mermaid]")).toHaveLength(0);
  expect(root.querySelector(".mdmark-syntax-warning")).toBeNull();
});

// 軸と格子の配置の図（正常系）
test("test_attach_map_when_axis_grid", async () => {
  // 準備
  const samples = await import("../../helpers/map.ts");
  const sources = [
    samples.GANTT,
    samples.TIMELINE,
    samples.GIT_GRAPH,
    samples.JOURNEY,
    samples.BLOCK,
  ];
  const ranges = sources.map((mermaid) => mapRange({ mermaid })).join("\n");
  // 実行
  const { root } = await attach(
    `${ranges}\n\`\`\`mermaid\n${samples.GANTT_UNREADABLE}\`\`\`\n`,
  );
  // 検証
  const figures = [
    ...root.querySelectorAll<HTMLElement>(
      'figure.mdmark-diagram[data-diagram="map"]',
    ),
  ];
  expect(figures).toHaveLength(6);
  expect(
    figures.map(
      (figure) =>
        figure.closest<HTMLElement>(".mdmark-map")?.dataset["mapKind"] ??
        figure.dataset["mapKind"],
    ),
  ).toEqual(["gantt", "timeline", "gitGraph", "journey", "block", "gantt"]);
  expect(root.querySelectorAll("[data-mdmark-mermaid]")).toHaveLength(0);
  const plain = figures[5]?.closest<HTMLElement>(".mdmark-map");
  const warning = plain?.querySelector(".mdmark-syntax-warning");
  expect(warning?.textContent).toContain("四日");
});

// id: のノードのリンク先（正常系）
test("test_attach_map_when_id_link", async () => {
  // 準備
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({
        mermaid:
          'flowchart LR\n  A --> B\n  click A "id:SC-1"\n  click B "id:unknown"\n',
      }),
    }).html,
  );
  // 実行
  detachers.push(
    attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks: {
        resolveIdLink: (href) =>
          href.startsWith("id:SC-")
            ? `https://docs.example.com/${href.slice("id:".length)}`
            : undefined,
      },
    }),
  );
  // 検証
  expect(
    root
      .querySelector('[data-node="A"] a.mdmark-diagram-node-link')
      ?.getAttribute("href"),
  ).toBe("https://docs.example.com/SC-1");
  expect(
    root.querySelector('[data-node="B"] a.mdmark-diagram-node-link'),
  ).toBeNull();
  const warning = root.querySelector(".mdmark-syntax-warning");
  expect(warning?.textContent).toContain("B");
  expect(warning?.textContent).toContain("id:unknown");
});

// クラス図の id: のリンクは、解決できた場合のみ URL のリンクにし、解決できない場合は記載の警告を出す（正常系）
test("test_attach_map_when_class_id_link", async () => {
  // 準備
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({
        mermaid:
          'classDiagram\n  class A\n  class B\n  click A href "id:SC-1"\n  click B href "id:unknown"\n',
      }),
    }).html,
  );
  // 実行
  detachers.push(
    attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks: {
        resolveIdLink: (href) =>
          href.startsWith("id:SC-")
            ? `https://docs.example.com/${href.slice("id:".length)}`
            : undefined,
      },
    }),
  );
  // 検証
  expect(
    root
      .querySelector('[data-node="A"] a.mdmark-diagram-node-link')
      ?.getAttribute("href"),
  ).toBe("https://docs.example.com/SC-1");
  expect(
    root.querySelector('[data-node="B"] a.mdmark-diagram-node-link'),
  ).toBeNull();
  const warning = root.querySelector(".mdmark-syntax-warning");
  expect(warning?.textContent).toContain("B");
  expect(warning?.textContent).toContain("id:unknown");
});

// 全ての種類に書き出すボタン（正常系）
test("test_attach_map_when_export", async () => {
  // 準備
  const gantt =
    "gantt\n  dateFormat YYYY-MM-DD\n  section 設計\n    シナリオ :a1, 2026-11-20, 2d\n";
  // 実行
  const { root, detach } = await attach(
    `${mapRange({ mermaid: FLOW, data: DATA })}\n${mapRange({ mermaid: SEQUENCE })}\n${mapRange({ mermaid: gantt })}`,
  );
  // 検証
  const ranges = [...root.querySelectorAll<HTMLElement>(".mdmark-map")];
  expect(ranges).toHaveLength(3);
  for (const range of ranges)
    expect(range.querySelector('[data-tool="export"]')).not.toBeNull();
  expect(
    ranges.map((range) => range.querySelector('[data-tool="list"]') !== null),
  ).toEqual([true, true, false]);
  detach();
  detachers.pop();
  const button = ranges[0]?.querySelector<HTMLButtonElement>(
    '[data-tool="export"]',
  );
  button?.click();
  expect(button?.getAttribute("aria-expanded")).toBe("false");
});

// onNodeClick を指定するとノードの押下で呼ぶ（正常系）
test("test_attach_map_when_node_clicked", async () => {
  // 準備
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({ mermaid: "flowchart LR\n  api --> db\n" }),
    }).html,
  );
  const onNodeClick = vi.fn();
  detachers.push(
    attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks: {
        onNodeClick,
      },
    }),
  );
  /** 要素の中央をポインターで押す */
  const press = (target: Element) => {
    const box = target.getBoundingClientRect();
    const point = {
      bubbles: true,
      pointerId: 1,
      button: 0,
      clientX: box.x + box.width / 2,
      clientY: box.y + box.height / 2,
    };
    target.dispatchEvent(new PointerEvent("pointerdown", point));
    window.dispatchEvent(new PointerEvent("pointerup", point));
    target.dispatchEvent(new MouseEvent("click", point));
  };
  // 実行
  const node = root.querySelector('.mdmark-diagram-node[data-node="api"]');
  const wire = root.querySelector('.map-wire-hit[data-wire="api->db"]');
  if (node) press(node);
  if (wire) press(wire);
  // 検証
  expect(onNodeClick).toHaveBeenCalledTimes(1);
  expect(onNodeClick).toHaveBeenCalledWith("api");
});

/** test_diff_map_sources の今の Mermaid */
const DIFF_SOURCE =
  "flowchart LR\n  screen[画面] --> api[API]\n  api --> cache[(キャッシュ)]\n";
/** test_diff_map_sources の変更前の Mermaid */
const DIFF_BEFORE =
  "flowchart LR\n  screen[画面] --> api[API]\n  api --> db[(DB)]\n";

/** 指定と hooks を付けて map の範囲を描く */
const attachWithHooks = async ({
  markdown,
  hooks,
}: {
  markdown: string;
  hooks: NonNullable<Parameters<AttachMap>[0]["hooks"]>;
}) => {
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(renderDoc({ markdown }).html);
  detachers.push(
    attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks,
    }),
  );
  return root;
};

// 差分を計画した変更の外観と凡例で描き、補足の changes を優先する（正常系）
test("test_attach_map_when_before_given", async () => {
  // 準備・実行
  const root = await attachWithHooks({
    markdown: mapRange({
      mermaid: DIFF_SOURCE,
      data: '{"version": 1, "changes": {"cache": {"type": "changed"}}}',
    }),
    hooks: { before: DIFF_BEFORE },
  });
  // 検証
  expect(
    root.querySelector('[data-node="db"]')?.getAttribute("data-change"),
  ).toBe("removed");
  expect(
    root.querySelector('[data-wire="api->db"]')?.getAttribute("data-change"),
  ).toBe("removed");
  expect(
    root.querySelector('[data-node="cache"]')?.getAttribute("data-change"),
  ).toBe("changed");
  const legend = root.querySelector(".mdmark-diagram-legend");
  expect(legend?.querySelector('[data-sample="change-added"]')).not.toBeNull();
  expect(
    legend?.querySelector('[data-sample="change-removed"]'),
  ).not.toBeNull();
});

// 差分を出せないときは図の枠の上に記載の警告を出し、今の図を描く（異常系）
test("test_attach_map_when_before_unavailable", async () => {
  // 準備・実行
  const root = await attachWithHooks({
    markdown: mapRange({ mermaid: DIFF_SOURCE }),
    hooks: {
      before: "sequenceDiagram\n  A->>B: 呼ぶ\n",
    },
  });
  // 検証
  const figure = root.querySelector(
    'figure.mdmark-diagram[data-diagram="map"]',
  );
  const warning = root.querySelector(".mdmark-syntax-warning");
  expect(figure).not.toBeNull();
  expect(warning).not.toBeNull();
  expect(
    warning && figure
      ? warning.compareDocumentPosition(figure) &
          Node.DOCUMENT_POSITION_FOLLOWING
      : 0,
  ).toBeTruthy();
  expect(root.querySelector("[data-change]")).toBeNull();
  expect(root.querySelector('[data-sample="change-added"]')).toBeNull();
  expect(root.querySelector('[data-node="cache"]')).not.toBeNull();
});

// raw と wheelZoom を図の枠に指定する（正常系）
test("test_attach_map_when_raw_and_wheel", async () => {
  // 準備・実行
  const root = await attachWithHooks({
    markdown: mapRange({ mermaid: DIFF_SOURCE }),
    hooks: {
      raw: true,
      wheelZoom: true,
    },
  });
  // 検証
  const figure = root.querySelector(
    'figure.mdmark-diagram[data-diagram="map"]',
  );
  expect(
    figure?.querySelector(".mdmark-diagram-tools .mdmark-code-raw"),
  ).not.toBeNull();
  expect(figure?.hasAttribute("data-wheel-zoom")).toBe(true);
});

// 追加・削除したノードと線を返却する（正常系）
test("test_diff_map_sources", async () => {
  // 準備
  const { diffMapSources } = await loadMap();
  // 実行
  const result = diffMapSources({ before: DIFF_BEFORE, source: DIFF_SOURCE });
  // 検証
  expect(result.kind).toBe("diff");
  if (result.kind !== "diff") {
    return;
  }
  expect(result.changes).toEqual({
    cache: "added",
    "api->cache": "added",
    db: "removed",
    "api->db": "removed",
  });
  expect(result.removedSource).toMatch(/api --> db/);
});

// 種類が違う・読み込めない before は差分を出さない（異常系）
test("test_diff_map_sources_when_kind_differs", async () => {
  // 準備
  const { diffMapSources } = await loadMap();
  // 実行
  const results = [
    diffMapSources({
      before: "sequenceDiagram\n  A->>B: 呼ぶ\n",
      source: DIFF_SOURCE,
    }),
    diffMapSources({
      before: "flowchart LR\n  a[開いた --> b\n",
      source: DIFF_SOURCE,
    }),
  ];
  // 検証
  expect(results.map((result) => result.kind)).toEqual([
    "unavailable",
    "unavailable",
  ]);
  const reasons = results.map((result) =>
    result.kind === "unavailable" ? result.reason : "",
  );
  expect(reasons[0]).not.toBe("");
  expect(reasons[1]).toBe(
    "変更前の Mermaid を読み込めないため、差分を表示できません。",
  );
  expect(reasons[0]).not.toBe(reasons[1]);
});

// シーケンス図にも、読み取れない行の記載の警告・差分の凡例・Raw のボタン・ホイールの指定が付く（正常系）
test("test_attach_map_when_sequence_decorated", async () => {
  // 準備・実行
  const { root: plain } = await attach(
    "```mermaid\nsequenceDiagram\n  A->>B: 呼ぶ\n  A -> ->\n```\n",
  );
  const before = "sequenceDiagram\n  A->>B: 呼ぶ\n";
  const decorated = await attachWithHooks({
    markdown: mapRange({ mermaid: `${before}  B-->>A: 返す\n` }),
    hooks: { before, raw: true, wheelZoom: true },
  });
  // 検証
  const warnings = plain.querySelectorAll(".mdmark-map .mdmark-syntax-warning");
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.textContent).toContain("A -> ->");
  const figure = decorated.querySelector("figure.mdmark-diagram");
  expect(
    figure?.querySelector(
      '.mdmark-diagram-legend [data-sample="change-added"]',
    ),
  ).not.toBeNull();
  expect(
    figure?.querySelector(".mdmark-diagram-tools .mdmark-code-raw"),
  ).not.toBeNull();
  expect(figure?.hasAttribute("data-wheel-zoom")).toBe(true);
});

// 構成図がシーケンス図より後ろにある再生（正常系）
test("test_attach_map_when_plays_over_later", async () => {
  // 準備
  const { root } = await attach(
    `${mapRange({ mermaid: SEQUENCE, data: '{"version": 1, "plays_over": 2}' })}\n${mapRange({ mermaid: FLOW, data: DATA })}`,
  );
  const flow = root.querySelectorAll("figure.mdmark-diagram")[1];
  const dimmed = (id: string) =>
    flow?.querySelector(`[data-node="${id}"]`)?.classList.contains("map-dim");
  // 実行
  root.querySelector<HTMLElement>(".map-band-seg")?.click();
  // 検証
  expect([dimmed("user"), dimmed("mount")]).toEqual([false, false]);
  expect([dimmed("marker"), dimmed("route")]).toEqual([true, true]);
});

/** 図の範囲ごとの、図の枠と元のコードブロックがあるか */
const rangeStates = (root: HTMLElement) =>
  [...root.querySelectorAll(".mdmark-map")].map((range) => ({
    figure: range.querySelector("figure.mdmark-diagram") !== null,
    code: range.querySelector("pre code") !== null,
  }));

/** 拡大のボタンで倍率の文字が変わるか */
const zooms = (range: Element | undefined): boolean => {
  const text = () => range?.querySelector('[data-tool="fit"]')?.textContent;
  const before = text();
  range?.querySelector<HTMLButtonElement>('[data-tool="in"]')?.click();
  return text() !== before;
};

/** 図の番号 `number` の状態を読み込むと例外を投げる記録 */
const failingStates = ({
  number,
  error,
}: {
  number: number;
  error: Error;
}): NonNullable<NonNullable<Parameters<AttachMap>[0]["hooks"]>["states"]> => {
  const states: NonNullable<
    NonNullable<Parameters<AttachMap>[0]["hooks"]>["states"]
  > = new Map();
  vi.spyOn(states, "get").mockImplementation((key) => {
    if (key === String(number)) throw error;
    return undefined;
  });
  return states;
};

// 1 件の図を描く処理が失敗しても、ほかの図は描き終える（異常系）
test.each([{ number: 2 }, { number: 3 }])(
  "test_attach_map_when_one_fails",
  async ({ number }) => {
    // 準備
    const { attachMap } = await loadMap();
    const { resolveConfig } = await loadConfig();
    const root = createRootFromHtml(
      renderDoc({
        markdown: [FLOW, MINDMAP, SEQUENCE, FLOW]
          .map((mermaid) => mapRange({ mermaid }))
          .join("\n"),
      }).html,
    );
    const error = new Error("描けない図");
    const calls: Array<{ error: unknown; figures: number }> = [];
    // 実行
    const detach = attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks: {
        states: failingStates({ number, error }),
        onError: (received) => {
          calls.push({
            error: received,
            figures: root.querySelectorAll("figure.mdmark-diagram").length,
          });
        },
      },
    });
    // 検証
    const ranges = [...root.querySelectorAll(".mdmark-map")];
    expect(rangeStates(root)).toEqual(
      ranges.map((...[, index]) =>
        index === number - 1
          ? { figure: false, code: true }
          : { figure: true, code: false },
      ),
    );
    expect(calls).toEqual([{ error, figures: 3 }]);
    const drawn = ranges.filter((...[, index]) => index !== number - 1);
    expect(drawn.map(zooms)).toEqual([true, true, true]);
    // 実行
    detach();
    // 検証
    expect(drawn.map(zooms)).toEqual([false, false, false]);
  },
);

// 図の枠を書き込んだ後に失敗した範囲も、元のコードブロックに戻す（異常系）
test("test_attach_map_when_fails_after_frame", async () => {
  // 準備
  const error = new Error("測れない枠");
  const original = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "clientWidth",
  );
  let failed = 0;
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(
    function (this: Element) {
      if (
        this.matches(".mdmark-diagram-viewport") &&
        this.closest(".mdmark-map") === document.querySelector(".mdmark-map")
      ) {
        failed += 1;
        throw error;
      }
      return Number(original?.get?.call(this));
    },
  );
  const errors: unknown[] = [];
  // 実行
  const root = await attachWithHooks({
    markdown: `${mapRange({ mermaid: FLOW })}\n${mapRange({ mermaid: FLOW })}`,
    hooks: {
      onError: (received) => {
        errors.push(received);
      },
    },
  });
  // 検証
  expect(failed).toBeGreaterThan(0);
  expect(errors).toEqual([error]);
  expect(rangeStates(root)).toEqual([
    { figure: false, code: true },
    { figure: true, code: false },
  ]);
  expect(zooms(root.querySelectorAll(".mdmark-map")[1])).toBe(true);
});

// onError を省くと、例外を投げ直す（異常系）
test("test_attach_map_when_fails_without_on_error", async () => {
  // 準備
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: `${mapRange({ mermaid: FLOW })}\n${mapRange({ mermaid: FLOW })}`,
    }).html,
  );
  const error = new Error("描けない図");
  // 実行・検証
  expect(() =>
    attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks: { states: failingStates({ number: 1, error }) },
    }),
  ).toThrow(error);
  const second = root.querySelectorAll(".mdmark-map")[1];
  expect(second?.querySelector("figure.mdmark-diagram")).not.toBeNull();
  expect(zooms(second)).toBe(false);
});

/** `<br>` を持つグループのタイトルとノードの名前を持つ構成図 */
const BREAK_FLOW = `flowchart LR
  subgraph g ["受付<br>窓口"]
    a["問い合わせ<br>の<br>受け取り"]
  end
  a --> b["記録"]
`;

// どの種類の図も、図の数が増えてもレイアウトの計算の回数が比例して増えない（正常系）
test.each([
  { kind: "flowchart", mermaid: BREAK_FLOW },
  { kind: "sequenceDiagram", mermaid: SEQUENCE },
  { kind: "erDiagram", mermaid: ER },
  { kind: "stateDiagram-v2", mermaid: STATE },
  { kind: "classDiagram", mermaid: CLASS },
  { kind: "architecture-beta", mermaid: ARCH },
  { kind: "C4Context", mermaid: C4 },
  { kind: "C4Container", mermaid: C4_CONTAINER },
  { kind: "C4Component", mermaid: C4_COMPONENT },
  { kind: "C4Dynamic", mermaid: C4_DYNAMIC },
  { kind: "C4Deployment", mermaid: C4_DEPLOYMENT },
  { kind: "mindmap", mermaid: MINDMAP },
  { kind: "gantt", mermaid: GANTT },
  { kind: "timeline", mermaid: TIMELINE },
  { kind: "gitGraph", mermaid: GIT_GRAPH },
  { kind: "journey", mermaid: JOURNEY },
  { kind: "block-beta", mermaid: BLOCK },
])("test_attach_map_when_many", async ({ kind, mermaid }) => {
  // 準備
  addStyles();
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const attachAll = async (count: number) => {
    const root = createRootFromHtml(
      renderDoc({ markdown: `${mapRange({ mermaid })}\n`.repeat(count) }).html,
    );
    const { result, layouts } = await countLayouts(() =>
      attachMap({ root, config: resolveConfig({ config: { map: CONFIG } }) }),
    );
    detachers.push(result);
    expect(root.querySelectorAll("figure.mdmark-diagram")).toHaveLength(count);
    return layouts;
  };
  // 実行
  const two = await attachAll(2);
  const eight = await attachAll(8);
  // 検証
  expect(eight - two, kind).toBeLessThan(6);
});

/** まとめていない名前のアイコンのノードを持つ構成図を付け、hooks.onIcons で受け取った関数を返却する */
const attachUnbundledIcons = async (hooks: {
  icons?: Record<string, MdmarkIconNode>;
  moduleLimit?: typeof SHORT_LIMIT;
}) => {
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({ mermaid: "flowchart LR\n  a[A]:::boat\n" }),
    }).html,
  );
  const onIcons = vi.fn<(whenIconsReady: () => Promise<void>) => void>();
  detachers.push(
    attachMap({
      root,
      config: resolveConfig({
        config: {
          map: {
            ...CONFIG,
            kinds: { boat: { label: "船", icon: "sailboat", shape: "rect" } },
          },
        },
      }),
      hooks: { ...hooks, onIcons },
    }),
  );
  return { root, onIcons };
};

/** 図のまとめていない名前のアイコンの場所 */
const boatIcon = (root: HTMLElement): HTMLElement =>
  root.querySelector<HTMLElement>(
    '.mdmark-diagram-stage .mdmark-map-icon[data-icon="sailboat"]',
  ) as HTMLElement;

// 空のアイコンに形状を入れ終えるまで待つ関数を指定して呼ぶ（正常系）
test("test_attach_map_when_icons_awaited", async () => {
  // 準備
  const { root, onIcons } = await attachUnbundledIcons({
    icons: { sailboat: [["path", { d: "M0 0h1" }]] },
  });
  expect(onIcons).toHaveBeenCalledTimes(1);
  const whenIconsReady = onIcons.mock.calls[0]?.[0];
  // 実行・検証
  await whenIconsReady?.();
  expect(boatIcon(root).querySelector("svg")).not.toBeNull();
  // 実行・検証: 空に戻した場所も対象にする
  boatIcon(root).replaceChildren();
  await whenIconsReady?.();
  expect(boatIcon(root).querySelector("svg")).not.toBeNull();
});

// 読み込めないアイコンがあっても待ちが解決する（異常系）
test("test_attach_map_when_icons_awaited_unreachable", async () => {
  // 準備
  vi.spyOn(console, "error").mockImplementation(() => {});
  const inlineIcons = await import("../../../../src/inline-icons.ts");
  const actual = await vi.importActual<typeof InlineIconsModule>(
    "../../../../src/inline-icons.ts",
  );
  vi.mocked(inlineIcons.findIconNode).mockImplementationOnce((args) =>
    actual.findIconNode({ ...args, importModule: () => new Promise(() => {}) }),
  );
  const { root, onIcons } = await attachUnbundledIcons({
    moduleLimit: SHORT_LIMIT,
  });
  expect(onIcons).toHaveBeenCalledTimes(1);
  // 実行・検証
  await expect(onIcons.mock.calls[0]?.[0]()).resolves.toBeUndefined();
  expect(boatIcon(root).childElementCount).toBe(0);
});

// 構成図の上に描く種類でのみ、ノードの場所を返却する関数を指定して呼ぶ（正常系）
test("test_attach_map_when_on_locate", async () => {
  // 準備
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const results = [FLOW, MINDMAP].map((mermaid) => {
    const root = createRootFromHtml(
      renderDoc({ markdown: mapRange({ mermaid }) }).html,
    );
    const onLocate =
      vi.fn<(locate: (id: string) => { kind: string }) => void>();
    // 実行
    detachers.push(
      attachMap({
        root,
        config: resolveConfig({ config: { map: CONFIG } }),
        hooks: { onLocate },
      }),
    );
    return onLocate.mock.calls.map(([locate]) => locate("mount"));
  });
  // 検証
  expect(results).toEqual([[{ kind: "shown" }], []]);
});
