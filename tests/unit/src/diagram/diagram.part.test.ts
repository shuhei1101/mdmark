import { expect, test } from "vitest";
import type {
  MdmarkChartDefinition,
  MdmarkFlowDefinition,
} from "../../../../src/diagram/definition.ts";
import { iconSvg } from "../../../../src/shared/icons.part.ts";
import {
  defined,
  isString,
  objectOf,
  recordOf,
} from "../../../../src/shared/narrow.logic.ts";
import { checked } from "../../../checked.ts";
import { valueAt } from "../../../value-at.ts";
import {
  findTag,
  innerHtml,
  matches,
  outerHtml,
  plainText,
} from "../../helpers/html.ts";
import { CONFIG, DATA, FLOW } from "../../helpers/map.ts";

/** 図の部品を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDiagram = () => import("../../../../src/diagram/diagram.part.ts");

/** 部品設計『mapの構成図』の Default（`FLOW` と補足 `DATA`）の自動配置の結果から作ったノードと線 */
const defaultFlow = async (): Promise<MdmarkFlowDefinition> => {
  const { parseFlowchart } = await import("../../../../src/map/flowchart.ts");
  const { layoutMap, estimateTextWidth } = await import(
    "../../../../src/map/layout.ts"
  );
  const notes = checked({
    value: valueAt({ value: JSON.parse(DATA), path: ["notes"] }),
    is: recordOf(objectOf({ required: { text: isString } })),
  });
  const layout = layoutMap({
    chart: parseFlowchart(FLOW),
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  const kinds: Record<string, { label?: string; icon?: string }> = CONFIG.kinds;
  return {
    width: layout.width,
    height: layout.height,
    nodes: layout.nodes.map((node) => {
      const kind = (node.classes ?? [])
        .map((name) => kinds[name])
        .find(Boolean);
      const note = notes[node.id]?.text;
      return {
        id: node.id,
        x: node.x,
        y: node.y,
        w: node.w,
        h: node.h,
        name: node.label ?? node.lines.join(""),
        style: { label: kind?.label, icon: kind?.icon },
        ...(note === undefined ? {} : { hint: note }),
      };
    }),
    wires: layout.wires.map((wire) => ({
      id: wire.id,
      from: wire.from,
      to: wire.to,
      points: wire.points,
      ...(wire.label === undefined ? {} : { label: wire.label }),
      style: {},
    })),
  };
};

/** 名前・`hint`・`href` を指定した 3 つのノードを横に並べ、線でつないだ定義 */
const threeNodes = (
  nodes: Array<{
    id: string;
    name: string;
    hint?: string;
    href?: string;
    img?: string;
  }>,
): MdmarkFlowDefinition => ({
  width: 720,
  height: 160,
  nodes: nodes.map((...[node, index]) => ({
    ...node,
    x: 24 + index * 240,
    y: 40,
    w: 180,
    h: 72,
    style: { label: "処理", icon: "cog" },
  })),
  wires: nodes.slice(1).map((...[node, index]) => {
    const from = nodes[index]?.id ?? "";
    return {
      id: `${from}->${node.id}`,
      from,
      to: node.id,
      points: [
        [204 + index * 240, 76],
        [264 + index * 240, 76],
      ] satisfies Array<[number, number]>,
      label: `線${String(index + 1)}`,
      style: {},
    };
  }),
});

/** 図の枠を描くときの本体 */
const BODY = {
  html: '<svg class="mdmark-diagram-wires"></svg>',
  width: 1100,
  height: 560,
  tips: "",
};

/** `html` の中で `needles` が記載した順に現れるか */
const inOrder = ({
  html,
  needles,
}: {
  html: string;
  needles: string[];
}): boolean => {
  let from = 0;
  for (const needle of needles) {
    const at = html.indexOf(needle, from);
    if (at < 0) {
      return false;
    }
    from = at + needle.length;
  }
  return true;
};

// タイトル・パネル・凡例をこの順に出す（正常系）
test("test_render_diagram_frame", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "chart" as const,
    title: "問い合わせへの自動返信の構成",
    scope: "メールを受け取ってから返信するまで",
    updated: "2026-10-17",
    legend: [
      { sample: "series-1", label: "自動返信" },
      { sample: "series-2", label: "担当者" },
    ],
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  expect(html).toContain("figure");
  expect(html).toContain("mdmark-diagram");
  expect(
    inOrder({
      html,
      needles: [
        "<figcaption",
        'role="toolbar"',
        'role="group"',
        'aria-label="凡例"',
      ],
    }),
  ).toBe(true);
  const box = outerHtml({ html, needle: 'class="mdmark-diagram-box"' });
  expect(box).toContain('role="toolbar"');
  expect(html).not.toContain('data-group="pan"');
  expect(html).not.toContain('aria-label="左へ動かす"');
  const more = findTag({
    html,
    needle:
      '<button class="mdmark-diagram-tool" type="button" data-tool="more"',
  });
  expect(more).toContain('aria-expanded="false"');
  expect(more).toContain('aria-label="表示の操作を開く"');
  expect(
    findTag({ html, needle: '<div class="mdmark-diagram-tools"' }),
  ).not.toContain("data-open");
  expect(
    findTag({ html, needle: '<div class="mdmark-diagram-viewport"' }),
  ).toContain("data-at-fit");
  expect(html).toContain("問い合わせへの自動返信の構成");
  expect(html).toContain("2026-10-17");
});

// モーダルでは閉じるボタンを配置し、全画面で開くボタンを配置しない（正常系）
test("test_render_diagram_frame_when_modal", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "chart" as const,
    title: "タイトル",
    scope: "範囲",
    updated: "2026-10-17",
    legend: [],
    modal: true,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  expect(html).toContain('aria-label="全画面を閉じる"');
  expect(html).not.toContain('aria-label="全画面で開く"');
});

// ノード・線・ツールチップを出す（正常系）
test("test_render_flow", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition = await defaultFlow();
  const crossing: MdmarkFlowDefinition = {
    width: 200,
    height: 200,
    nodes: ["a", "b", "c", "d"].map((...[id, index]) => ({
      id,
      name: id,
      x: [0, 160, 80, 80][index] ?? 0,
      y: [80, 80, 0, 160][index] ?? 0,
      w: 40,
      h: 40,
      style: {},
    })),
    wires: [
      {
        id: "a->b",
        from: "a",
        to: "b",
        points: [
          [40, 100],
          [160, 100],
        ],
        style: {},
      },
      {
        id: "c->d",
        from: "c",
        to: "d",
        points: [
          [100, 40],
          [100, 160],
        ],
        style: {},
      },
    ],
  };
  // 実行
  const { html, tips } = renderFlow({
    definition,
    id: "d1",
    options: { hints: true },
  });
  const jumped = renderFlow({
    definition: crossing,
    id: "d2",
    options: { hints: true },
  });
  // 検証
  expect(
    matches({ text: html, pattern: /class="mdmark-diagram-node[ "]/g }),
  ).toHaveLength(definition.nodes.length);
  expect(
    matches({ text: html, pattern: /class="mdmark-diagram-wire"/g }),
  ).toHaveLength(definition.wires.length);
  expect(matches({ text: tips, pattern: /role="tooltip"/g })).toHaveLength(
    definition.nodes.filter((node) => node.hint !== undefined).length,
  );
  expect(jumped.html).toMatch(/<path[^>]*data-wire="a-&gt;b"[^>]*d="[^"]* A\d/);
});

// 定義の文字の HTML を文字にする（異常系）
test("test_render_flow_when_text_escaped", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition = threeNodes([
    { id: "a", name: "<img src=x onerror=alert(1)>" },
    { id: "b", name: "b" },
    { id: "c", name: "c" },
  ]);
  // 実行
  const { html } = renderFlow({
    definition,
    id: "d1",
    options: { hints: true },
  });
  // 検証
  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;img");
});

// 線の説明を見出しと文で出す（正常系）
test("test_render_diagram_tip", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  // 実行
  const html = renderDiagramTip({
    id: "t1",
    kind: "wire",
    label: "補足を渡す",
    tip: "検査した補足",
  });
  // 検証
  expect(inOrder({ html, needles: ["補足を渡す", "検査した補足"] })).toBe(true);
  expect(html).toContain('role="tooltip"');
  expect(html).toMatch(/\bhidden\b/);
});

// hint だけを文として出す（正常系）
test("test_render_diagram_tip_when_hint", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  // 実行
  const html = renderDiagramTip({
    id: "t1",
    kind: "hint",
    label: "分類",
    hint: "<b>太字</b>",
  });
  // 検証
  expect(html).not.toContain("mdmark-term-tip-heading");
  expect(html).not.toContain("mdmark-diagram-tip-io");
  expect(html).toContain("&lt;b&gt;太字&lt;/b&gt;");
  expect(html).not.toContain("<b>");
  expect(html).toContain('role="tooltip"');
  expect(html).toMatch(/\bhidden\b/);
});

// 説明の後ろに注記の区分を追加する（正常系）
test("test_render_diagram_tip_when_annotations", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  // 実行
  const html = renderDiagramTip({
    id: "t1",
    kind: "hint",
    label: "判定",
    hint: "入力の値を判定の条件と比べる",
    annotations: [
      { number: 1, html: "条件を満たさないときは<b>次の工程</b>へ進む。" },
    ],
  });
  // 検証
  const sections = html
    .split('<span class="mdmark-term-tip-section">')
    .slice(1);
  expect(sections).toHaveLength(2);
  expect(sections[0]).toContain("入力の値を判定の条件と比べる");
  const heading = findTag({
    html: sections[1] ?? "",
    needle: "mdmark-term-tip-heading",
  });
  expect(heading).toContain("mdmark-note-tip-heading");
  expect(
    plainText(
      innerHtml({ html: sections[1] ?? "", needle: "mdmark-note-tip-heading" }),
    ),
  ).toBe("注記 1");
  expect(sections[1]).toContain("<b>次の工程</b>");
  expect(plainText(sections[1] ?? "")).toContain(
    "条件を満たさないときは次の工程へ進む。",
  );
});

// 戻すのボタンを配置せず、倍率をボタンにする（正常系）
test("test_render_diagram_frame_when_zoom_button", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "chart" as const,
    title: "タイトル",
    scope: "範囲",
    updated: "2026-10-17",
    legend: [],
    zoom: 0.6875,
    fit: 0.55,
    id: "d1",
  };
  const zoomName = "倍率 125%。全体が収まる倍率に戻す";
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  const names = matches({
    text: html,
    pattern:
      /aria-label="(?:縮小|倍率 125%。全体が収まる倍率に戻す|拡大|全画面で開く|表示の操作を開く)"/g,
  }).map((attribute) => attribute.slice('aria-label="'.length, -1));
  expect(names).toEqual([
    "縮小",
    zoomName,
    "拡大",
    "全画面で開く",
    "表示の操作を開く",
  ]);
  const zoomButton = outerHtml({ html, needle: `aria-label="${zoomName}"` });
  expect(zoomButton.startsWith("<button")).toBe(true);
  expect(plainText(zoomButton)).toBe("125%");
  expect(html).not.toContain(iconSvg("rotate-ccw"));
});

// hint を持つノードにマーカーを配置し、hints がオフならマーカーもツールチップも配置しない（正常系）
test("test_render_flow_when_hint", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition = threeNodes([
    { id: "mcp", name: "窓口の MCP", hint: "保存と送信のツールだけを持つ" },
    { id: "send", name: "送信" },
  ]);
  const mark = 'aria-label="「窓口の MCP」の説明"';
  // 実行
  const on = renderFlow({ definition, id: "d1", options: { hints: true } });
  const off = renderFlow({ definition, id: "d1", options: { hints: false } });
  // 検証
  expect(
    matches({ text: on.html, pattern: /class="mdmark-diagram-info"/g }),
  ).toHaveLength(1);
  expect(on.html).toContain(mark);
  expect(on.tips).toContain("保存と送信のツールだけを持つ");
  expect(off.html).not.toContain("mdmark-diagram-info");
  expect(off.tips).not.toContain('role="tooltip"');
  expect(off.html).not.toContain("aria-describedby");
  expect(off.html).toContain("窓口の MCP");
});

// 組み合わせ・バブル・ドーナツの凡例を出す（正常系）
test("test_legend_for_when_chart_types_added", async () => {
  // 準備
  const { legendFor } = await loadDiagram();
  const base = { title: "タイトル", scope: "範囲", updated: "2026-11-03" };
  const combo: MdmarkChartDefinition = {
    ...base,
    type: "combo",
    x: { label: "月", ticks: ["1", "2"] },
    y: { label: "件" },
    y2: { label: "%" },
    series: [
      { name: "件数", points: [1, 2], as: "bar" },
      { name: "割合", points: [3, 4], as: "line", axis: "y2" },
    ],
  };
  const bubble: MdmarkChartDefinition = {
    ...base,
    type: "bubble",
    x: { label: "横" },
    y: { label: "縦" },
    size: { label: "件数" },
    series: [{ name: "問い合わせ", points: [[1, 2, 3]] }],
  };
  const donut: MdmarkChartDefinition = {
    ...base,
    type: "donut",
    unit: " 件",
    items: [
      { name: "回答した", value: 186 },
      { name: "回した", value: 92 },
    ],
  };
  // 実行
  const comboLabels = legendFor(combo).map((item) => item.label);
  const bubbleLabels = legendFor(bubble).map((item) => item.label);
  const donutLabels = legendFor(donut).map((item) => item.label);
  // 検証
  expect(comboLabels).toContain("件数（左の軸）");
  expect(comboLabels).toContain("割合（右の軸）");
  expect(bubbleLabels).toContain("円の面積: 件数");
  expect(donutLabels).toContain("回答した: 186 件");
  expect(donutLabels).toContain("回した: 92 件");
});

// href を持つノードをリンクにし、マーカーをリンクの外に配置する（正常系）
test("test_render_flow_when_node_link", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition = threeNodes([
    {
      id: "recv",
      name: "問い合わせを受け取る",
      hint: "1 通ずつ読む",
      href: "https://example.com/spec",
    },
    { id: "classify", name: "分類する", href: "./other.md" },
    { id: "store", name: "記録する" },
  ]);
  // 実行
  const { html } = renderFlow({
    definition,
    id: "d1",
    options: { hints: true },
  });
  // 検証
  expect(
    matches({
      text: html,
      pattern:
        /<a class="mdmark-diagram-node-link" href="[^"]*" aria-label="[^"]*"><\/a>/g,
    }),
  ).toEqual([
    '<a class="mdmark-diagram-node-link" href="https://example.com/spec" aria-label="問い合わせを受け取る"></a>',
    '<a class="mdmark-diagram-node-link" href="./other.md" aria-label="分類する"></a>',
  ]);
  expect(
    matches({
      text: html,
      pattern: /class="mdmark-diagram-node[^"]*\bhas-link\b[^"]*"/g,
    }),
  ).toHaveLength(2);
  const recv = outerHtml({ html, needle: 'data-node="recv"' });
  expect(recv).toMatch(
    /<a class="mdmark-diagram-node-link"[^>]*><\/a>[\s\S]*<button class="mdmark-diagram-info"/,
  );
  expect(outerHtml({ html, needle: 'data-node="store"' })).not.toContain("<a ");
});

// 画像を持つノードは名前の上に画像を描く（正常系）
test("test_render_flow_when_img", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition = threeNodes([
    {
      id: "recv",
      name: "問い合わせを受け取る",
      img: "data:image/png;base64,iVBORw0KGgo=",
    },
    { id: "classify", name: "分類する", img: "javascript:alert(1)" },
    { id: "store", name: "記録する" },
  ]);
  // 実行
  const { html } = renderFlow({
    definition,
    id: "d1",
    options: { hints: true },
  });
  // 検証
  const recv = outerHtml({ html, needle: 'data-node="recv"' });
  expect(recv).toMatch(
    /<img class="mdmark-diagram-node-img"[^>]*alt=""[^>]*>[\s\S]*<span class="mdmark-diagram-node-name">/,
  );
  expect(outerHtml({ html, needle: 'data-node="classify"' })).not.toContain(
    "<img",
  );
  expect(outerHtml({ html, needle: 'data-node="store"' })).not.toContain(
    "<img",
  );
});

// リサイズハンドルを配置し、モーダルと `resizable: false` では配置しない（正常系）
test("test_render_diagram_frame_when_resizable", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const base = {
    kind: "chart" as const,
    title: "問い合わせの流れ",
    scope: "範囲",
    updated: "2026-11-05",
    legend: [],
    id: "d1",
  };
  // 実行
  const omitted = renderDiagramFrame({ frame: base, body: BODY });
  const off = renderDiagramFrame({
    frame: { ...base, resizable: false },
    body: BODY,
  });
  const modal = renderDiagramFrame({
    frame: { ...base, modal: true },
    body: BODY,
  });
  const low = renderDiagramFrame({
    frame: base,
    body: { ...BODY, height: 80 },
  });
  // 検証
  const handle = findTag({
    html: omitted,
    needle: 'class="mdmark-diagram-resize"',
  });
  expect(handle).toContain('role="separator"');
  expect(handle).toContain('aria-orientation="horizontal"');
  expect(handle).toContain('tabindex="0"');
  expect(handle).toContain('aria-label="「問い合わせの流れ」の表示の高さ"');
  expect(handle).toContain('aria-valuenow="560"');
  expect(handle).toContain('aria-valuemin="120"');
  expect(handle).toContain('aria-valuemax="560"');
  expect(handle).toContain('aria-valuetext="560px"');
  const lowHandle = findTag({
    html: low,
    needle: 'class="mdmark-diagram-resize"',
  });
  expect(lowHandle).toContain('aria-valuenow="120"');
  expect(lowHandle).toContain('aria-valuemax="120"');
  expect(lowHandle).toContain('aria-valuetext="120px"');
  const handleHtml = outerHtml({
    html: omitted,
    needle: 'class="mdmark-diagram-resize"',
  });
  expect(handleHtml.match(/class="mdmark-diagram-resize-bar"/g)).toHaveLength(
    1,
  );
  expect(handleHtml).not.toContain("<svg");
  expect(off).not.toContain("mdmark-diagram-resize");
  expect(modal).not.toContain("mdmark-diagram-resize");
});

// 凡例の項目が空なら凡例を隠す（正常系）
test("test_render_diagram_frame_when_no_legend", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "chart" as const,
    title: "タイトル",
    scope: "範囲",
    updated: "2026-11-05",
    legend: [],
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  expect(findTag({ html, needle: 'aria-label="凡例"' })).toMatch(/\bhidden\b/);
});

// 種類 mermaid は範囲と更新日を出さず、倍率の下限を付ける（正常系）
test("test_render_diagram_frame_when_mermaid", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "mermaid" as const,
    title: "問い合わせの受付",
    legend: [],
    fitMin: 0.75,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  const figure = findTag({ html, needle: "<figure" });
  expect(figure).toContain('data-diagram="mermaid"');
  expect(figure).toContain('data-fit-min="0.75"');
  const caption =
    /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(html)?.[1] ?? "";
  expect(plainText(caption).trim()).toBe("問い合わせの受付");
  expect(caption).not.toContain("<time");
});

// 種類 map の枠（正常系）
test("test_render_diagram_frame_when_map", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const tools = ["back", "expandAll", "collapseAll", "reset"].map((name) => ({
    name,
    label: name,
    disabled: name === "back",
  }));
  const frame = {
    kind: "map" as const,
    title: "全体の構成",
    legend: [],
    wide: true,
    tools,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  const caption =
    /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(html)?.[1] ?? "";
  expect(plainText(caption).trim()).toBe("全体の構成");
  expect(html).not.toContain("<time");
  expect(findTag({ html, needle: "<figure" })).toContain('data-wide="true"');
  const toolbar =
    /<div[^>]*class="mdmark-diagram-tools"[^>]*>([\s\S]*)/.exec(html)?.[1] ??
    "";
  expect(
    toolbar
      .trimStart()
      .startsWith('<div class="mdmark-diagram-tools-group" data-group="map"'),
  ).toBe(true);
  const names = matches({ text: toolbar, pattern: /aria-label="([^"]+)"/g })
    .slice(0, 4)
    .map((item) => item.replace(/^aria-label="|"$/g, ""));
  expect(names).toEqual(["back", "expandAll", "collapseAll", "reset"]);
});

// リサイズハンドルの帯（正常系）
test("test_render_diagram_frame_when_resize_strip", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "chart" as const,
    title: "図",
    legend: [],
    resizable: true,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  const handle =
    /<div[^>]*class="mdmark-diagram-resize"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  expect(handle).not.toBeNull();
  expect(html.indexOf("mdmark-diagram-resize")).toBeGreaterThan(
    html.indexOf("mdmark-diagram-viewport"),
  );
  expect(handle?.[1]).toContain('<span class="mdmark-diagram-resize-bar">');
});

// グラフの項目の名前と値を出す（正常系）
test("test_render_diagram_tip_when_item", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  // 実行
  const html = renderDiagramTip({
    id: "t1",
    kind: "item",
    label: "担当者",
    value: "2月: 38",
  });
  // 検証
  expect(inOrder({ html, needles: ["担当者", "2月: 38"] })).toBe(true);
  expect(html).toContain('role="tooltip"');
  expect(html).toMatch(/\bhidden\b/);
});

// パネルを開いた状態で描く（正常系）
test("test_render_diagram_frame_when_panel_open", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "chart" as const,
    title: "タイトル",
    scope: "範囲",
    updated: "2026-10-17",
    legend: [],
    panelOpen: true,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  expect(
    findTag({ html, needle: '<div class="mdmark-diagram-tools"' }),
  ).toContain("data-open");
  const more = findTag({
    html,
    needle:
      '<button class="mdmark-diagram-tool" type="button" data-tool="more"',
  });
  expect(more).toContain('aria-expanded="true"');
  expect(more).toContain('aria-label="表示の操作を閉じる"');
});

// 下限と上限で端のボタンを押せなくし、全体が収まる倍率より拡大したときだけ data-at-fit を外す（正常系）
test("test_render_diagram_frame_when_bounds", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  /** 倍率 zoom で描いた枠の縮小・拡大の disabled と、表示する枠の data-at-fit */
  const stateAt = (zoom: number) => {
    const html = renderDiagramFrame({
      frame: {
        kind: "chart" as const,
        title: "タイトル",
        legend: [],
        zoom,
        fit: 1,
        id: "d1",
      },
      body: BODY,
    });
    return {
      out: findTag({ html, needle: 'data-tool="out"' }).includes("disabled"),
      in: findTag({ html, needle: 'data-tool="in"' }).includes("disabled"),
      atFit: findTag({
        html,
        needle: '<div class="mdmark-diagram-viewport"',
      }).includes("data-at-fit"),
    };
  };
  // 実行・検証
  expect(stateAt(0.25)).toEqual({ out: true, in: false, atFit: true });
  expect(stateAt(1.25)).toEqual({ out: false, in: false, atFit: false });
  expect(stateAt(5)).toEqual({ out: false, in: true, atFit: false });
});

// 書き出すボタン（正常系）
test("test_render_diagram_frame_when_exportable", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "map" as const,
    title: "全体の構成",
    legend: [],
    wide: true,
    exportable: true,
    exportOpen: false,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  const screen = innerHtml({ html, needle: 'data-group="screen"' });
  const button = findTag({ html: screen, needle: 'data-tool="export"' });
  expect(button).toContain('aria-label="図を書き出す"');
  expect(button).toContain('aria-expanded="false"');
  expect(button).not.toContain("aria-haspopup");
  const panel = findTag({ html, needle: "mdmark-diagram-export" });
  const controls = /aria-controls="([^"]+)"/.exec(button)?.[1];
  expect(controls).toBeDefined();
  expect(panel).toContain(`id="${String(controls)}"`);
  expect(panel).toContain("hidden");
  expect(panel).not.toContain("popover");
  const inside = innerHtml({ html, needle: "mdmark-diagram-export" });
  expect(findTag({ html: inside, needle: 'data-export="svg"' })).toBeTruthy();
  expect(findTag({ html: inside, needle: 'data-export="png"' })).toBeTruthy();
  expect(findTag({ html: inside, needle: 'role="status"' })).toBeTruthy();
  expect(
    renderDiagramFrame({ frame: { ...frame, exportable: false }, body: BODY }),
  ).not.toContain('data-tool="export"');
});

// 一覧の表示のボタン（正常系）
test("test_render_diagram_frame_when_listable", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "map" as const,
    title: "全体の構成",
    legend: [],
    wide: true,
    panelOpen: true,
    tools: [{ name: "back", label: "外へ戻る", disabled: true }],
    listable: true,
    listView: true,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({ frame, body: BODY });
  // 検証
  const group = innerHtml({ html, needle: 'data-group="map"' });
  expect(group.trimStart().startsWith("<button")).toBe(true);
  const button = findTag({ html: group, needle: 'data-tool="list"' });
  expect(group.indexOf('data-tool="list"')).toBeLessThan(
    group.indexOf('data-tool="back"'),
  );
  expect(button).toContain('aria-label="一覧で表示"');
  expect(button).toContain('aria-pressed="true"');
  expect(findTag({ html, needle: "mdmark-diagram-sizer" })).toContain("hidden");
  expect(
    renderDiagramFrame({ frame: { ...frame, listable: false }, body: BODY }),
  ).not.toContain('data-tool="list"');
});

/** 部品設計『図の枠』の状態 MapRaw・MapRawOff の引数 */
const rawFrame = ({
  rawShown,
  rawSource,
}: {
  rawShown: boolean;
  rawSource: string;
}) => ({
  kind: "map" as const,
  title: "全体の構成",
  legend: [],
  wide: true,
  exportable: true,
  rawable: true,
  ...(rawShown ? { rawShown: true } : {}),
  rawSource,
  id: "d1",
});

// Raw のボタンと記法を描く（正常系）
test("test_render_diagram_frame_when_raw", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const source =
    "flowchart LR\n  screen[<b>画面</b>] --> api[API]\n  api --> cache[(キャッシュ)]";
  // 実行
  const shown = renderDiagramFrame({
    frame: rawFrame({ rawShown: true, rawSource: source }) satisfies Parameters<
      typeof renderDiagramFrame
    >[0]["frame"],
    body: BODY,
  });
  const off = renderDiagramFrame({
    frame: rawFrame({
      rawShown: false,
      rawSource: "flowchart LR\n  screen[画面] --> api[API]",
    }) satisfies Parameters<typeof renderDiagramFrame>[0]["frame"],
    body: BODY,
  });
  // 検証
  for (const html of [shown, off]) {
    const tools = outerHtml({ html, needle: 'class="mdmark-diagram-tools"' });
    expect(
      inOrder({
        html: tools,
        needles: ["mdmark-code-raw", "mdmark-diagram-zoom"],
      }),
    ).toBe(true);
  }
  expect(findTag({ html: shown, needle: "mdmark-code-raw" })).toContain(
    'aria-pressed="true"',
  );
  const raw = outerHtml({ html: shown, needle: "mdmark-diagram-raw" });
  expect(plainText(raw)).toBe(source);
  expect(raw).not.toContain("<b>");
  expect(findTag({ html: shown, needle: "mdmark-diagram-sizer" })).toMatch(
    /\shidden\b/,
  );
  expect(off).not.toContain("mdmark-diagram-raw");
});

// 差分の凡例の見本を描く（正常系）
test("test_render_diagram_frame_when_diff_legend", async () => {
  // 準備
  const { renderDiagramFrame } = await loadDiagram();
  const frame = {
    kind: "map" as const,
    title: "全体の構成",
    legend: [
      { sample: "change-added", label: "追加したもの" },
      { sample: "change-removed", label: "削除したもの" },
    ],
    wide: true,
    exportable: true,
    id: "d1",
  };
  // 実行
  const html = renderDiagramFrame({
    frame: frame satisfies Parameters<typeof renderDiagramFrame>[0]["frame"],
    body: BODY,
  });
  // 検証
  const legend = outerHtml({ html, needle: 'class="mdmark-diagram-legend"' });
  expect(
    inOrder({
      html: legend,
      needles: [
        'data-sample="change-added"',
        "追加したもの",
        'data-sample="change-removed"',
        "削除したもの",
      ],
    }),
  ).toBe(true);
});

// 改行を持つ名前の説明のボタンとリンク（正常系）
test("test_render_flow_when_name_line_breaks", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition = threeNodes([
    {
      id: "a",
      name: "名前の一\n名前の二",
      hint: "説明",
      href: "./a.md",
    },
    { id: "b", name: "先" },
  ]);
  // 実行
  const { html, tips } = renderFlow({
    definition: {
      ...definition,
      wires: definition.wires.map((wire) => ({
        ...wire,
        label: "線の一\n線の二",
        tip: "線の説明",
      })),
    },
    id: "flow",
    options: { hints: true },
  });
  // 検証
  expect(innerHtml({ html, needle: "mdmark-diagram-node-name" })).toBe(
    "名前の一\n名前の二",
  );
  const labels = matches({ text: html, pattern: /aria-label="[^"]*"/g });
  expect(labels).toHaveLength(2);
  for (const label of labels) expect(label).toContain("名前の一 名前の二");
  expect(tips).toContain("線の一 線の二");
  expect(tips).not.toContain("\n");
});

// 図に描いていないラベルを、説明と注記の有無によらず見出しに出す（正常系）
test("test_render_diagram_tip_when_unlabeled", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  const tipOf = (options: {
    tip?: string;
    annotations?: Array<{ number: number; html: string }>;
  }) => {
    const html = renderDiagramTip({
      id: "tip-1",
      kind: "wire",
      label: "補足を渡す",
      unlabeled: true,
      ...options,
    });
    return {
      headings: matches({
        text: html,
        pattern: /class="mdmark-term-tip-heading[^>]*>[^<]*/g,
      }).map((text) => text.replace(/^[^>]*>/, "")),
      meanings: matches({
        text: html,
        pattern: /class="mdmark-term-tip-meaning[^>]*>[^<]*/g,
      }).map((text) => text.replace(/^[^>]*>/, "")),
    };
  };
  const annotations = [{ number: 1, html: "確認する" }];
  // 実行・検証
  expect(tipOf({})).toEqual({ headings: ["補足を渡す"], meanings: [] });
  expect(tipOf({ annotations }).headings).toEqual(["補足を渡す", "注記 1"]);
  expect(tipOf({ tip: "説明" })).toEqual({
    headings: ["補足を渡す"],
    meanings: ["説明"],
  });
});

// 意味の HTML をそのまま出し、リンクの有無で役割を変える（正常系）
test("test_render_text_when_term_markdown", async () => {
  // 準備
  const { createTips, renderText } = await loadDiagram();
  const plain = '<span class="mdmark-value"><strong>JSON</strong></span>';
  const linked =
    '<span class="mdmark-value"><a href="https://example.com/">例</a></span>';
  const tips = createTips("t");
  // 実行
  const html = renderText({
    text: "{{補足}}と{{索引}}",
    context: {
      tips,
      lookup: (word) => ({ 補足: plain, 索引: linked })[word],
      found: { terms: false },
    },
  });
  // 検証
  const plainTip = outerHtml({ html: tips.html(), needle: "t-tip-1" });
  const linkedTip = outerHtml({ html: tips.html(), needle: "t-tip-2" });
  expect(plainTip).toContain(plain);
  expect(linkedTip).toContain(linked);
  expect(findTag({ html: plainTip, needle: "t-tip-1" })).toContain(
    'role="tooltip"',
  );
  const linkedTag = findTag({ html: linkedTip, needle: "t-tip-2" });
  expect(linkedTag).toContain('role="group"');
  expect(linkedTag).toContain('aria-label="「索引」の用語"');
  expect(findTag({ html, needle: "term:補足" })).toContain(
    'aria-describedby="t-tip-1"',
  );
  expect(findTag({ html, needle: "term:索引" })).toContain(
    'aria-details="t-tip-2"',
  );
});

// 輪郭を持つノードを SVG の輪郭で描き、文字の余白と外側のマーカーの位置を適用する（正常系）
test("test_render_flow_when_outline", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition: MdmarkFlowDefinition = {
    width: 300,
    height: 100,
    nodes: [
      {
        id: "a",
        x: 0,
        y: 0,
        w: 120,
        h: 72,
        name: "分岐",
        hint: "説明",
        style: { shape: "pill" },
        outline: {
          face: "M60,0 L120,36 L60,72 L0,36 Z",
          back: ["M1,1 Z"],
          lines: ["M2,2"],
          solid: ["M3,3 Z"],
          ring: "M4,4 Z",
          bordered: true,
          clear: false,
          padding: [1, 2, 3, 4],
          centered: true,
          unnamed: false,
          infoAt: [90, -10],
        },
      },
    ],
    wires: [],
  };
  // 実行
  const { html } = renderFlow({
    definition,
    id: "d1",
    options: { hints: true },
  });
  // 検証
  expect(html).toContain('data-shape="outline"');
  expect(html).toContain("padding:1px 2px 3px 4px");
  for (const d of [
    "M60,0 L120,36 L60,72 L0,36 Z",
    "M1,1 Z",
    "M2,2",
    "M3,3 Z",
    "M4,4 Z",
  ])
    expect(html).toContain(`d="${d}"`);
  expect(html).toMatch(
    /class="mdmark-diagram-info"[^>]*style="[^"]*left:90px;top:-10px/,
  );
});

// 往復の線のラベルを、向きのアイコンを付けた行で描く（正常系）
test("test_render_flow_when_label_rows", async () => {
  // 準備
  const { renderFlow } = await loadDiagram();
  const definition: MdmarkFlowDefinition = {
    ...threeNodes([
      { id: "a", name: "a" },
      { id: "b", name: "b" },
      { id: "c", name: "c" },
    ]),
  };
  const [first] = definition.wires;
  definition.wires = [
    {
      ...defined(first),
      labelRows: [
        { text: "<送る>", direction: "right" },
        { text: "ほか 3 件" },
      ],
    },
  ];
  // 実行
  const { html } = renderFlow({
    definition,
    id: "d1",
    options: { hints: true },
  });
  // 検証
  expect(
    matches({ text: html, pattern: /class="mdmark-wire-label-row"/g }),
  ).toHaveLength(2);
  expect(html).toContain("&lt;送る&gt;");
  expect(
    matches({ text: html, pattern: /<svg class="mdmark-diagram-icon"/g }),
  ).toHaveLength(1);
});

// まとめた線のツールチップ: 向きを持つ行はアイコンとラベル、持たない行は元と先と説明を出す（正常系）
test("test_render_diagram_tip_when_merged", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  // 実行
  const round = renderDiagramTip({
    id: "t1",
    kind: "merged",
    label: "線",
    merged: [
      { from: "画面", to: "台帳", label: "<送る>", direction: "right" },
      { from: "台帳", to: "画面", direction: "left", tip: "結果" },
    ],
  });
  const closed = renderDiagramTip({
    id: "t2",
    kind: "merged",
    label: "画面から処理への線",
    merged: [{ from: "画面", to: "確認", label: "送る", tip: "内容を渡す" }],
  });
  // 検証
  expect(round).not.toContain("mdmark-term-tip-heading");
  expect(
    inOrder({
      html: round,
      needles: [
        "画面から台帳へ",
        "&lt;送る&gt;",
        "台帳から画面へ",
        "台帳 → 画面",
        "結果",
      ],
    }),
  ).toBe(true);
  expect(
    matches({ text: round, pattern: /<svg[^>]*aria-hidden="true"/g }),
  ).toHaveLength(2);
  expect(
    inOrder({
      html: closed,
      needles: ["画面から処理への線", "画面 → 確認：内容を渡す"],
    }),
  ).toBe(true);
  expect(closed).not.toContain("<svg");
});

// 名前を描かない形状のツールチップ: 種類・名前・説明・注記の順に出す（正常系）
test("test_render_diagram_tip_when_name", async () => {
  // 準備
  const { renderDiagramTip } = await loadDiagram();
  // 実行
  const html = renderDiagramTip({
    id: "t1",
    kind: "name",
    label: "受付の<開始>",
    nodeKind: { label: "開始", icon: "info" },
    hint: "窓口で受け付ける",
    annotations: [{ number: 2, html: "祝日を除く" }],
  });
  const plain = renderDiagramTip({ id: "t2", kind: "name", label: "並行" });
  // 検証
  expect(
    inOrder({
      html,
      needles: [
        "<svg",
        "開始",
        "受付の&lt;開始&gt;",
        "窓口で受け付ける",
        "注記 2",
        "祝日を除く",
      ],
    }),
  ).toBe(true);
  expect(plain).toContain("並行");
  expect(plain).not.toContain("<svg");
});
