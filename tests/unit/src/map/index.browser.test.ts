import { afterEach, expect, test, vi } from "vitest";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { CONFIG, DATA, FLOW, mapRange, SEQUENCE } from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";

/** dist/map.js の入口を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMap = () => import("../../../../src/map/index.ts");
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
  expect(details?.querySelector("summary")?.textContent?.trim()).toBe("全体");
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
  hooks: Record<string, unknown>;
}) => {
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(renderDoc({ markdown }).html);
  detachers.push(
    attachMap({
      root,
      config: resolveConfig({ config: { map: CONFIG } }),
      hooks: hooks satisfies Parameters<typeof attachMap>[0]["hooks"],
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
