import { expect, test } from "vitest";
import type { FlowEdge } from "../../../../src/map/flowchart.ts";
import type { FlowchartRules } from "../../../../src/map/layout.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { itemsOf } from "../../../checked.ts";
import {
  findTag,
  findTags,
  innerHtml,
  matches,
  outerHtml,
  plainText,
} from "../../helpers/html.ts";
import { CONFIG, FLOW, SEQUENCE } from "../../helpers/map.ts";
import { labeledFlow } from "../../helpers/map-wire-labels.ts";

/** map の部品の HTML を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadParts = () => import("../../../../src/map/map.part.ts");
const loadLayout = () => import("../../../../src/map/layout.ts");
const loadFlowchart = () => import("../../../../src/map/flowchart.ts");
const loadSequence = () => import("../../../../src/map/sequence.ts");
const loadRows = () => import("../../../../src/map/sequence-rows.ts");

/** 部品『mapの構成図』の Default の引数 */
const flowArgs = async (entered?: string) => {
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const chart = parseFlowchart(FLOW);
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  return {
    layout,
    kinds: CONFIG.kinds,
    lines: CONFIG.lines,
    collapsed: [],
    entered,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
  };
};

// グループとノード（正常系）
test("test_render_map_flow", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html } = renderMapFlow(await flowArgs());
  // 検証
  expect(matches({ text: html, pattern: /data-group="[^"]+"/g })).toHaveLength(
    4,
  );
  expect(
    new Set(matches({ text: html, pattern: /data-node="[^"]+"/g })).size,
  ).toBe(10);
  expect(html).not.toContain("mdmark-diagram-legend");
});

// キーで操作する場所（正常系）
test("test_render_map_flow_when_keyboard", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const args = await flowArgs("read");
  const { html } = renderMapFlow(args);
  // 検証
  const nodes = matches({
    text: html,
    pattern: /<div class="[^"]*map-kinded[^"]*"[^>]*>/g,
  });
  expect(nodes).toHaveLength(args.layout.nodes.length);
  for (const node of nodes) {
    expect(node).not.toContain("tabindex");
    expect(node).not.toContain("role=");
  }
  const nodeHits = matches({
    text: html,
    pattern:
      /<div class="[^"]*map-kinded[^"]*"[^>]*><span class="mdmark-diagram-node-hit"[^>]*>/g,
  });
  expect(nodeHits).toHaveLength(args.layout.nodes.length);
  for (const hit of nodeHits) {
    expect(hit).toContain('tabindex="0"');
    expect(hit).toContain('role="button"');
  }
  const groups = matches({
    text: html,
    pattern: /<g class="map-wire-hit"[\s\S]*?<\/g>/g,
  });
  expect(groups.length).toBeGreaterThan(0);
  for (const group of groups) {
    const bands = matches({
      text: group,
      pattern: /<rect class="map-wire-hit-segment"[^>]*>/g,
    });
    const lengths = bands.map((band) => {
      const w = Number(band.match(/ width="([\d.]+)"/)?.[1]);
      const h = Number(band.match(/ height="([\d.]+)"/)?.[1]);
      return Math.max(w, h);
    });
    const focused = bands.filter((band) => band.includes('tabindex="0"'));
    expect(focused).toHaveLength(1);
    expect(focused[0]).toContain('role="button"');
    // 最も長い区間（長さが同じときは先の区間）の帯
    expect(bands.indexOf(defined(focused[0]) satisfies string)).toBe(
      lengths.indexOf(Math.max(...lengths)),
    );
  }
  expect(html).not.toMatch(/data-group="read"[^>]*><div class="map-group-bar"/);
  expect(renderMapFlow(await flowArgs()).html).toMatch(
    /data-group="read"[^>]*><div class="map-group-bar"/,
  );
});

/** 帯の矩形の値（x・y・width・height） */
const bandBox = (band: string) =>
  ["x", "y", "width", "height"].map((name) =>
    Number(band.match(new RegExp(` ${name}="(-?[\\d.]+)"`))?.[1]),
  );

// 線の押せる範囲を区間ごとの帯にする（正常系）
test("test_render_map_flow_when_wire_hit_segments", async () => {
  // 準備（区間の長さが 40・100・20 の線 1 本）
  const { renderMapFlow } = await loadParts();
  const args = await flowArgs();
  const first: (typeof args.layout.wires)[number] = defined(
    args.layout.wires[0],
  );
  const layout = {
    ...args.layout,
    wires: [
      {
        ...first,
        merged: undefined,
        points: [
          [0, 0],
          [0, 40],
          [100, 40],
          [100, 60],
        ] satisfies Array<[number, number]>,
      },
    ],
  };
  // 実行
  const { html } = renderMapFlow({ ...args, layout });
  // 検証
  const groups = matches({
    text: html,
    pattern: /<g class="map-wire-hit" data-wire="[^"]+"[\s\S]*?<\/g>/g,
  });
  expect(groups).toHaveLength(1);
  const bands = matches({
    text: groups[0] ?? "",
    pattern: /<rect class="map-wire-hit-segment"[^>]*>/g,
  });
  expect(bands).toHaveLength(3);
  expect(bands.map(bandBox)).toEqual([
    [-7, -7, 14, 54],
    [-7, 33, 114, 14],
    [93, 33, 14, 34],
  ]);
  expect(bands.map((band) => band.match(/data-segment="(\d+)"/)?.[1])).toEqual([
    "0",
    "1",
    "2",
  ]);
  expect(bands.map((band) => band.match(/data-axis="([xy])"/)?.[1])).toEqual([
    "y",
    "x",
    "y",
  ]);
  const [one, two, three] = itemsOf({ list: bands, count: 3 });
  expect(two).toContain('tabindex="0"');
  expect(two).toContain('role="button"');
  expect(two).toMatch(/aria-label="[^"]+"/);
  for (const other of [one, three]) {
    expect(other).toContain('aria-hidden="true"');
    expect(other).not.toContain("tabindex");
    expect(other).not.toContain("role=");
  }
});

// メッセージの線を区間ごとの帯にする（正常系）
test("test_render_map_sequence_when_wire_hit_segments", async () => {
  // 準備（自分へのメッセージ（折り返しの 3 区間）が補足の notes の説明を持つ）
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(`sequenceDiagram
  participant node as 動画作成ノード
  participant am as aituber の MCP
  node->>am: request_job
  node->>node: 完了ファイルを待つ
  node->>am: get（ジョブ）`);
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    notes: { "2": "待つ上限の時間は、進め方の文書で決定する" },
  });
  // 検証
  const group =
    html.match(/<g class="map-wire-hit" data-message="1"[\s\S]*?<\/g>/)?.[0] ??
    "";
  const bands = matches({
    text: group,
    pattern: /<rect class="map-wire-hit-segment"[^>]*>/g,
  });
  expect(bands).toHaveLength(3);
  for (const band of bands) {
    expect(band).not.toContain("tabindex");
    expect(band).not.toContain("role=");
    expect(band).not.toContain("aria-label");
  }
  const lengths = bands.map((band) => {
    const [, , w, h] = bandBox(band);
    return Math.max(w ?? 0, h ?? 0);
  });
  const owners = bands.filter((band) => band.includes("data-tip-owner"));
  expect(owners).toHaveLength(1);
  expect(bands.indexOf(defined(owners[0]) satisfies string)).toBe(
    lengths.indexOf(Math.max(...lengths)),
  );
});

// 説明と用語を持つノードの中に、フォーカスできる要素を入れ子にしない（正常系）
test("test_render_map_flow_when_note_node", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const layout = layoutMap({
    chart: parseFlowchart(FLOW),
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  // 実行
  const { html } = renderMapFlow({
    ...(await flowArgs()),
    layout,
    notes: { data: "検査した補足" },
    terms: { 補足: "意味" },
  });
  // 検証
  const node = outerHtml({ html, needle: 'data-node="data"' });
  const div = findTag({ html: node, needle: 'data-node="data"' });
  expect(div).not.toContain("tabindex");
  expect(div).not.toContain("role=");
  expect(node).toMatch(
    /^<div[^>]*data-node="data"[^>]*><span class="mdmark-diagram-node-hit"[^>]*><\/span>/,
  );
  const hit = findTag({ html: node, needle: "mdmark-diagram-node-hit" });
  expect(hit).toContain('role="button"');
  expect(hit).toContain('tabindex="0"');
  expect(hit).toContain('aria-roledescription="ノード"');
  expect(hit).toMatch(/aria-label="[^"]+"/);
  expect(node).toContain('<button class="mdmark-diagram-info');
  expect(node).toMatch(/<span class="mdmark-term"[^>]*>補足<\/span>/);
  // 押せる要素は空で、中にボタン・リンク・フォーカスできる要素を持たない
  for (const each of matches({
    text: html,
    pattern: /<span class="mdmark-diagram-node-hit"[^>]*>[\s\S]*?<\/span>/g,
  }))
    expect(each).toMatch(
      /^<span class="mdmark-diagram-node-hit"[^>]*><\/span>$/,
    );
});

// 中へ入った（正常系）
test("test_render_map_flow_when_entered", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html } = renderMapFlow(await flowArgs("read"));
  // 検証
  expect(html).toMatch(
    /data-node="mount"[^>]*class="[^"]*map-faded|class="[^"]*map-faded[^"]*"[^>]*data-node="mount"/,
  );
  expect(html).not.toMatch(/<button[^>]*data-group-enter="read"/);
});

// 全ての記法（正常系）
test("test_render_map_sequence", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(SEQUENCE);
  const view = {
    order: sequence.participants.map((item) => item.id),
    collapsed: [],
    entered: undefined,
  };
  const rows = sequenceRows({ sequence, view });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
  });
  // 検証
  expect(
    matches({ text: html, pattern: /class="map-seq-fragment-tab"/g }),
  ).toHaveLength(3);
  expect(
    matches({ text: html, pattern: /aria-expanded="true"/g }).length,
  ).toBeGreaterThanOrEqual(3);
});

// ライフラインの判定の線（正常系）
test("test_render_map_sequence_when_lifeline_hits", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(SEQUENCE);
  const view = {
    order: sequence.participants.map((item) => item.id),
    collapsed: [],
    entered: undefined,
  };
  const rows = sequenceRows({ sequence, view });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
  });
  // 検証
  const attribute = ({ tag, name }: { tag: string; name: string }) =>
    new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  const coordinates = (tag: string) =>
    ["x1", "y1", "x2", "y2"].map((name) => attribute({ tag, name }));
  const lifelines = findTags({
    html,
    needle: 'class="mdmark-diagram-lifeline',
  });
  const hits = findTags({ html, needle: 'class="map-lifeline-hit"' });
  expect(hits).toHaveLength(sequence.participants.length);
  for (const lifeline of lifelines) {
    const name = attribute({ tag: lifeline, name: "data-lifeline" });
    const hit = hits.find(
      (tag) => attribute({ tag, name: "data-lifeline" }) === name,
    );
    expect(hit?.startsWith("<line")).toBe(true);
    expect(coordinates(hit ?? "")).toEqual(coordinates(lifeline));
  }
  const firstMessageHit = html.search(/class="map-wire-hit" data-message=/);
  const lastLifelineHit = html.lastIndexOf('class="map-lifeline-hit"');
  expect(firstMessageHit).toBeGreaterThan(-1);
  expect(lastLifelineHit).toBeLessThan(firstMessageHit);
});

// 始める前（正常系）
test("test_render_map_band", async () => {
  // 準備
  const { renderMapBand } = await loadParts();
  // 実行
  const html = renderMapBand({
    mode: "walkthrough",
    total: 4,
    index: undefined,
    titles: [],
    title: "",
    text: "",
    playing: false,
    label: "全体の構成の案内",
  });
  // 検証
  expect(html).toMatch(/class="map-band[^"]*\bis-idle\b/);
  expect(
    matches({ text: html, pattern: /class="map-band-seg[^"]*"/g }),
  ).toHaveLength(4);
  expect(html).toMatch(/role="slider"[^>]*aria-valuenow="0"/);
  expect(html).toMatch(/aria-valuetext="始める前"/);
  expect(html).toMatch(/<button[^>]*data-dir="-1"[^>]*aria-label="前の手順"/);
  expect(html).toMatch(/<button[^>]*data-dir="1"[^>]*aria-label="次の手順"/);
  expect(html).toMatch(/class="map-band-title"[^>]*hidden/);
  expect(html).toMatch(/class="map-band-text"[^>]*hidden/);
});

// 繰り返している途中（正常系）
test("test_render_map_band_when_playing", async () => {
  // 準備
  const { renderMapBand } = await loadParts();
  // 実行
  const html = renderMapBand({
    mode: "walkthrough",
    total: 4,
    index: 1,
    titles: ["全体を見る", "記法を読む", "配置する", "描く"],
    title: "記法を読む",
    text: "",
    playing: true,
    label: "全体の構成の案内",
  });
  // 検証
  const segments = matches({
    text: html,
    pattern: /class="map-band-seg[^"]*"/g,
  });
  expect(segments[0]).toContain("is-done");
  expect(segments[1]).toContain("is-current");
  expect(segments[1]).toContain("is-playing");
  expect(html).toMatch(/class="map-band-fill" style="width: ?100%/);
  expect(html).toContain('aria-valuetext="手順 2/4 記法を読む"');
  expect(html).not.toMatch(/class="map-band[^"-]*\bis-idle\b/);
});

// 再生（正常系）
test("test_render_map_band_when_playback", async () => {
  // 準備
  const { renderMapBand } = await loadParts();
  // 実行
  const html = renderMapBand({
    mode: "playback",
    total: 7,
    index: 2,
    titles: [],
    title: "mount を呼ぶ",
    text: "",
    playing: true,
    label: "文書を描くまでの再生",
  });
  // 検証
  expect(html).toMatch(/role="slider"[^>]*aria-label="メッセージ"/);
  const labels = matches({ text: html, pattern: /aria-label="([^"]+)"/g }).map(
    (item) => item.replace(/^aria-label="|"$/g, ""),
  );
  expect(labels).toEqual(
    expect.arrayContaining(["前のメッセージ", "次のメッセージ"]),
  );
});

/** 描いた HTML の、data-wire が wire（属性の中は > をエスケープする）の印の要素の開始タグと中身 */
const packetsOf = ({ html, wire }: { html: string; wire: string }): string[] =>
  matches({
    text: html,
    pattern: new RegExp(
      `<g [^>]*class="map-packet"[^>]*data-wire="${wire.replace(/>/g, "&gt;")}"[^>]*>[\\s\\S]*?</g>`,
      "g",
    ),
  });

// データの印（正常系）
test("test_render_map_flow_when_packets", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await flowArgs();
  // 実行
  const { html } = renderMapFlow({
    ...args,
    packets: [
      {
        wire: "mount->marker",
        direction: "both",
        color: "orange",
        shape: "square",
      },
      {
        wire: "marker->data",
        direction: "forward",
        color: undefined,
        shape: undefined,
      },
    ],
  });
  // 検証: 指定した色と形状はそのまま、省いた色は色を持たないノードから出るため灰色
  const both = packetsOf({ html, wire: "mount->marker" });
  expect(both.length).toBeGreaterThanOrEqual(2);
  for (const item of both) {
    expect(item).toContain('data-shape="square"');
    expect(item).toContain("var(--mdmark-color-accent-orange-text)");
    expect(item).toContain('repeatCount="indefinite"');
  }
  expect(both.some((item) => item.includes('keyPoints="1;0"'))).toBe(true);
  expect(both.some((item) => !item.includes('keyPoints="1;0"'))).toBe(true);
  const forward = packetsOf({ html, wire: "marker->data" });
  expect(forward.length).toBeGreaterThanOrEqual(1);
  for (const item of forward) {
    expect(item).toContain(
      "var(--mdmark-map-packet-gray, var(--mdmark-color-accent-gray-text))",
    );
    expect(item).toContain('data-fill="tinted"');
    expect(item).not.toContain('keyPoints="1;0"');
  }
});

// 逆向きのデータの印（正常系）
test("test_render_map_flow_when_packets_backward", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await flowArgs();
  // 実行
  const { html } = renderMapFlow({
    ...args,
    packets: [
      {
        wire: "marker->data",
        direction: "backward",
        color: undefined,
        shape: "circle",
      },
    ],
  });
  // 検証
  const backward = packetsOf({ html, wire: "marker->data" });
  expect(backward.length).toBeGreaterThanOrEqual(1);
  for (const item of backward) expect(item).toContain('keyPoints="1;0"');
});

// グループの角のボタンと縁の帯（正常系）
test("test_render_map_flow_when_group_resize", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html } = renderMapFlow(await flowArgs());
  // 検証
  const group = outerHtml({ html, needle: 'data-group="store"' });
  expect(findTag({ html: group, needle: "map-group-resize" })).toContain(
    'aria-label="データの大きさを変える"',
  );
  for (const side of ["is-left", "is-right", "is-bottom"])
    expect(findTags({ html: group, needle: "map-group-bar" })).toEqual(
      expect.arrayContaining([expect.stringContaining(side)]),
    );
});

// 知らない色の名前（異常系）
test("test_render_map_flow_when_unknown_color", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await flowArgs();
  // 実行
  const { html } = renderMapFlow({
    ...args,
    colors: { read: "blue;x" },
    packets: [
      {
        wire: "mount->marker",
        direction: "forward",
        color: "red;x:y",
        shape: "circle",
      },
    ],
  });
  // 検証
  const items = packetsOf({ html, wire: "mount->marker" });
  expect(items.length).toBeGreaterThanOrEqual(1);
  // 知らない色は省いたときと同じ（色を持つ種類のある図で、色を持たない mount から出るため灰色）
  expect(items[0]).toContain(
    "var(--mdmark-map-packet-gray, var(--mdmark-color-accent-gray-text))",
  );
  expect(html).not.toContain(";x:y");
  expect(html).not.toContain(";x");
});

// 用語の下線（正常系）
test("test_render_map_flow_when_terms", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const chart = parseFlowchart(
    FLOW.replace('data["補足の検査"]', 'data["<b>補足</b>の検査"]'),
  );
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  // 実行
  const { html, tips } = renderMapFlow({
    ...(await flowArgs()),
    layout,
    notes: { layout: "内側から配置する" },
    terms: { 補足: "map の範囲の上書きと説明" },
  });
  // 検証
  const name =
    html.match(
      /data-node="data"[^>]*>[\s\S]*?<span class="mdmark-diagram-node-name">([\s\S]*?)<\/span><\/div>/,
    )?.[1] ?? "";
  expect(
    matches({
      text: name,
      pattern: /<span class="mdmark-term"[^>]*>補足<\/span>/g,
    }),
  ).toHaveLength(1);
  expect(name).toContain("&lt;b&gt;");
  expect(name).not.toContain("<b>");
  expect(tips).toContain("map の範囲の上書きと説明");
  expect(tips).toContain("内側から配置する");
  const titles = matches({
    text: html,
    pattern: /<button class="map-group-title"[^>]*>[^<]*<\/button>/g,
  });
  expect(titles.length).toBeGreaterThan(0);
  for (const title of titles) expect(title).not.toContain("mdmark-term");
});

// 用語の下線（正常系）
test("test_render_map_sequence_when_terms", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(
    SEQUENCE.replace(
      "mount->>marker: map の範囲",
      "mount->>marker: 補足を読む",
    ),
  );
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html, tips } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    terms: { 補足: "map の範囲の上書きと説明" },
  });
  // 検証
  const label =
    html.match(
      /<span class="mdmark-diagram-label[^"]*" data-message="1"[^>]*>([\s\S]*?)<\/span><span/,
    )?.[1] ?? "";
  expect(label).toContain('<span class="mdmark-term"');
  expect(label).toContain(">補足</span>を読む");
  expect(tips).toContain("map の範囲の上書きと説明");
});

// 自分へのメッセージのラベル（正常系）
test("test_render_map_sequence_when_self_message", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(`sequenceDiagram
  participant node as 動画作成ノード
  participant am as aituber の MCP
  node->>am: request_job
  node->>node: 完了ファイルを待つ
  node->>am: get（ジョブ）`);
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    notes: { "2": "待つ上限の時間は、進め方の文書で決定する" },
  });
  // 検証
  /** メッセージの線の d と、ラベルの札の中心の left・top */
  const wireOf = (message: number) =>
    html.match(
      new RegExp(
        `<path class="mdmark-diagram-wire[^"]*"[^>]* data-message="${String(message)}" d="([^"]+)"`,
      ),
    )?.[1] ?? "";
  const labelOf = (message: number) => {
    const style =
      html.match(
        new RegExp(
          `<span class="mdmark-diagram-label[^"]*" data-message="${String(message)}" style="left:([-\\d.]+)px;top:([-\\d.]+)px"`,
        ),
      ) ?? [];
    return { left: Number(style[1]), top: Number(style[2]) };
  };
  const self = wireOf(1).match(
    /^M([\d.]+) ([\d.]+)H([\d.]+)V([\d.]+)H([\d.]+)$/,
  );
  expect(self).not.toBeNull();
  const [, startX, loopTop, rightX] = (self ?? []).map(Number);
  const selfLabel = labelOf(1);
  // 札の中心の左右は折り返しの左右の中央
  expect(selfLabel.left).toBe(((startX ?? 0) + (rightX ?? 0)) / 2);
  // 札（線のラベルの文字 11px で高さ 18.5px、中心で配置）の下端は折り返しの上の辺の 6px 上
  expect(selfLabel.top + 9.25).toBe((loopTop ?? 0) - 6);
  // ほかの参加者へのメッセージのラベルは線の中点の 14px 上のまま
  const other = wireOf(0).match(/^M([\d.]+) ([\d.]+)H([\d.]+)$/);
  const [, fromX, lineY, toX] = (other ?? []).map(Number);
  const otherLabel = labelOf(0);
  expect(otherLabel.top).toBe((lineY ?? 0) - 14);
  expect(
    Math.abs(otherLabel.left - ((fromX ?? 0) + (toX ?? 0)) / 2),
  ).toBeLessThanOrEqual(1);
  // 説明を持つ自分へのメッセージの線の押せる帯は、ツールチップの持ち主になる
  expect(html).toMatch(
    /<g class="map-wire-hit" data-message="1"[^>]*>(?:(?!<\/g>)[\s\S])*data-tip-owner="message:1"/,
  );
});

// 説明の中の用語（正常系）
test("test_render_map_flow_when_note_terms", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { tips } = renderMapFlow({
    ...(await flowArgs()),
    notes: { layout: "補足を当てる", "mount->marker": "補足を当てる" },
    terms: { 補足: "意味" },
  });
  // 検証
  const noteTips = matches({
    text: tips,
    pattern:
      /<(?:span|div) class="mdmark-diagram-tip[^"]*"[^>]*data-tip-for="(?:node:layout|mount-&gt;marker)"[^>]*>[\s\S]*?<\/(?:span|div)><\/(?:span|div)>(?=<|$)/g,
  });
  expect(noteTips).toHaveLength(2);
  for (const tip of noteTips) {
    expect(tip).toContain('<span class="mdmark-term">補足</span>を当てる');
    expect(tip).toContain("補足</span>：意味");
    expect(tip).not.toMatch(/mdmark-term"[^>]*tabindex/);
  }
});

// メッセージの説明（正常系）
test("test_render_map_sequence_when_notes", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(SEQUENCE);
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html, tips } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    notes: { "2": "補足を渡す" },
    terms: { 補足: "意味" },
  });
  // 検証
  const owners = matches({
    text: html,
    pattern: /<g class="map-wire-hit"[\s\S]*?<\/g>/g,
  }).filter((hit) => hit.includes("data-tip-owner"));
  expect(owners).toHaveLength(1);
  expect(owners[0]).toContain('data-message="1"');
  const owner = owners[0]?.match(/data-tip-owner="([^"]+)"/)?.[1] ?? "";
  const tip =
    tips.match(
      new RegExp(
        `<div class="mdmark-diagram-tip"[^>]*data-tip-for="${owner}"[\\s\\S]*?</div>`,
      ),
    )?.[0] ?? "";
  expect(tip).toContain('<span class="mdmark-term">補足</span>を渡す');
  expect(tip).toContain("補足</span>：意味");
  expect(tip).not.toMatch(/mdmark-term"[^>]*tabindex/);
});

// 参加者の箱の名前の用語を、押せる要素の中に入れない（正常系）
test("test_render_map_sequence_when_participant_hit", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(SEQUENCE);
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: ["mount"],
    focus: undefined,
    terms: { mount: "意味" },
  });
  // 検証
  const needle = 'data-node="mount" data-participant="mount"';
  const head = outerHtml({ html, needle });
  const div = findTag({ html: head, needle });
  expect(div).toContain("map-participant");
  expect(div).not.toContain("tabindex");
  expect(div).not.toContain("role=");
  expect(div).not.toContain("aria-keyshortcuts");
  expect(div).not.toContain("aria-label");
  expect(div).toContain("data-selected");
  expect(head).toMatch(
    /^<div[^>]*><span class="mdmark-diagram-node-hit"[^>]*><\/span>/,
  );
  const hit = findTag({ html: head, needle: "mdmark-diagram-node-hit" });
  expect(hit).toContain('role="button"');
  expect(hit).toContain('tabindex="0"');
  expect(hit).toContain(
    'aria-keyshortcuts="Enter Space Alt+ArrowLeft Alt+ArrowRight"',
  );
  expect(hit).toContain('aria-label="mount（選択中）"');
  expect(head).toMatch(/<span class="mdmark-term"[^>]*>mount<\/span>/);
  // 押せる要素は空で、中に用語を持たない
  const hits = matches({
    text: head,
    pattern: /<span class="mdmark-diagram-node-hit"[^>]*>[\s\S]*?<\/span>/g,
  });
  expect(hits).toHaveLength(1);
  expect(hits[0]).toMatch(
    /^<span class="mdmark-diagram-node-hit"[^>]*><\/span>$/,
  );
});

// ヒントがオフならメッセージの説明と注記のツールチップを作らず、注記の持ち主の id だけを残す（正常系）
test("test_render_map_sequence_when_hints_off", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(SEQUENCE);
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html, tips } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    id: "map-1",
    notes: { "2": "補足を渡す" },
    annotations: { "3": [{ number: 1, html: "注記の本文" }] },
    hints: false,
  });
  // 検証
  for (const hit of matches({
    text: html,
    pattern: /<rect class="map-wire-hit-segment"[^>]*>/g,
  })) {
    expect(hit).not.toContain("data-tip-owner");
  }
  expect(tips).not.toContain('role="tooltip"');
  const owner = findTag({ html, needle: 'id="mdmark-note-owner-1-3"' });
  expect(owner).toContain("map-wire-hit");
  expect(owner).toContain('tabindex="0"');
});

// 閉じたグループのノードの数（正常系）
test("test_render_map_flow_when_collapsed_count", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const layout = layoutMap({
    chart: parseFlowchart(FLOW),
    view: { collapsed: ["read"], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  // 実行
  const { html } = renderMapFlow({
    ...(await flowArgs()),
    layout,
    collapsed: ["read"],
  });
  // 検証
  const closed =
    html.match(
      /<div class="mdmark-diagram-node map-closed-group[^"]*" data-group="read"[\s\S]*?<span class="map-closed-count">[^<]*<\/span>/,
    )?.[0] ?? "";
  expect(closed).toContain("ノード 3 件");
});

// 注記だけを持つ線と、説明と注記を持つノードに持ち主とツールチップの注記の区分を付ける（正常系）
test("test_render_map_flow_when_annotations", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const annotation = {
    number: 1,
    html: "条件を満たさないときは次の工程へ進む。",
  };
  // 実行
  const { html, tips } = renderMapFlow({
    ...(await flowArgs()),
    id: "map-1",
    notes: { mount: "文書を描く公開関数" },
    annotations: { mount: [annotation], "mount->marker": [annotation] },
  });
  // 検証
  const nodeMark = findTag({ html, needle: 'id="mdmark-note-owner-1-mount"' });
  expect(nodeMark).toContain("mdmark-diagram-info");
  expect(nodeMark).toContain('aria-label="「mount」の説明と注記"');
  const wireHit = findTag({
    html,
    needle: 'id="mdmark-note-owner-1-mount-&gt;marker"',
  });
  expect(wireHit).toContain("map-wire-hit");
  expect(wireHit).toContain("data-tip-owner");
  for (const owner of ["node:mount", "mount-&gt;marker"]) {
    const tip =
      tips
        .split('<span class="mdmark-diagram-tip')
        .find((part) => part.includes(`data-tip-for="${owner}"`)) ?? "";
    expect(tip).toContain("mdmark-note-tip-heading");
    expect(plainText(tip)).toContain("注記 1");
    expect(plainText(tip)).toContain("条件を満たさないときは次の工程へ進む。");
  }
});

// ラベルと説明を持つ線は、ラベルだけをツールチップの持ち主にする（正常系）
test("test_render_map_flow_when_labeled_wire_tip", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html } = renderMapFlow({
    ...(await flowArgs()),
    notes: {
      "marker->data": "補足の JSON を渡す",
      "mount->marker": "Markdown を渡す",
    },
  });
  // 検証
  const label =
    findTags({ html, needle: 'data-wire="marker-&gt;data"' }).find((tag) =>
      tag.includes("mdmark-diagram-label"),
    ) ?? "";
  expect(label).toContain('data-tip-owner="marker-&gt;data"');
  expect(label).toContain("aria-describedby=");
  const labeledHit =
    html.match(
      /<g class="map-wire-hit" data-wire="marker-&gt;data"[\s\S]*?<\/g>/,
    )?.[0] ?? "";
  expect(labeledHit).toContain("map-wire-hit-segment");
  expect(labeledHit).not.toContain("data-tip-owner");
  const unlabeledHit =
    html.match(
      /<g class="map-wire-hit" data-wire="mount-&gt;marker"[\s\S]*?<\/g>/,
    )?.[0] ?? "";
  const owners = matches({
    text: unlabeledHit,
    pattern:
      /<rect class="map-wire-hit-segment"[^>]*data-tip-owner="mount-&gt;marker"[^>]*>/g,
  });
  expect(owners).toHaveLength(1);
});

// まとめた線の説明（正常系）
test("test_render_map_flow_when_merged_notes", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const layout = layoutMap({
    chart: parseFlowchart(FLOW),
    view: { collapsed: ["read"], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  const args = { ...(await flowArgs()), layout, collapsed: ["read"] };
  // 実行
  const noted = renderMapFlow({
    ...args,
    notes: { "data->layout": "上書きを当てる" },
  });
  const plain = renderMapFlow(args);
  // 検証
  const tip =
    noted.tips.match(
      /<div class="mdmark-diagram-tip"[^>]*data-tip-for="read-&gt;layout"[\s\S]*?<\/div>/,
    )?.[0] ?? "";
  expect(tip).toContain(
    "補足の検査 → 入れ子のグループの自動配置：上書きを当てる",
  );
  expect(tip).not.toContain("Mermaid の記法の読み取り");
  expect(plain.html).not.toMatch(
    /<g class="map-wire-hit" data-wire="read-&gt;layout"[^>]*>(?:(?!<\/g>)[\s\S])*data-tip-owner/,
  );
});

// 状態遷移図の再生（正常系）
test("test_render_map_band_when_transition", async () => {
  // 準備
  const { renderMapBand } = await loadParts();
  // 実行
  const html = renderMapBand({
    mode: "playback",
    unit: "transition",
    total: 13,
    index: 5,
    titles: [],
    title: "判定 → 差し戻しの理由を確認する：差し戻し",
    text: "",
    playing: true,
    label: "作業の状態の再生",
  });
  // 検証
  const labels = matches({ text: html, pattern: /aria-label="([^"]+)"/g }).map(
    (item) => item.replace(/^aria-label="|"$/g, ""),
  );
  expect(labels).toEqual(expect.arrayContaining(["前の遷移", "次の遷移"]));
  expect(labels).not.toContain("前のメッセージ");
});

// C4Dynamic の関係の再生（正常系）
test("test_render_map_band_when_relation", async () => {
  // 準備
  const { renderMapBand } = await loadParts();
  // 実行
  const html = renderMapBand({
    mode: "playback",
    unit: "relation",
    total: 5,
    index: 1,
    titles: [],
    title: "2: 注文の画面 → 注文の API：注文を送る",
    text: "画面の入力を JSON にして API へ送る",
    playing: true,
    label: "注文の流れの再生",
  });
  // 検証
  const labels = matches({ text: html, pattern: /aria-label="([^"]+)"/g }).map(
    (item) => item.replace(/^aria-label="|"$/g, ""),
  );
  expect(labels).toEqual(
    expect.arrayContaining(["関係", "前の関係", "次の関係"]),
  );
  expect(labels).not.toContain("前のメッセージ");
});

/** 部品『mapのER図』の Default の「注文」 */
const orderTable = async (collapsed: boolean) => {
  const { parseErDiagram } = await import("../../../../src/map/er.ts");
  const { ER } = await import("../../helpers/map.ts");
  const table = parseErDiagram(ER).tables[1];
  if (!table) throw new Error("テーブルが読めない");
  return {
    name: table.name,
    columns: table.columns,
    notes: { 状態: "下書き・確定・発送済み・取り消し" },
    collapsed,
  };
};

// 列の行（正常系）
test("test_render_map_er", async () => {
  // 準備
  const { renderMapEr } = await loadParts();
  // 実行
  const result = renderMapEr(await orderTable(false));
  // 検証
  expect(
    matches({ text: result.columns, pattern: /class="map-er-column"/g }),
  ).toHaveLength(8);
  expect(result.columns).toMatch(
    /data-column="状態"[\s\S]*?<button[^>]*map-er-note/,
  );
  expect(result.toggle).toContain('aria-expanded="true"');
});

// 説明を持たず注記だけを持つ列に、ボタンと注記の区分を出す（正常系）
test("test_render_map_er_when_annotations", async () => {
  // 準備
  const { renderMapEr } = await loadParts();
  // 実行
  const result = renderMapEr({
    ...(await orderTable(false)),
    annotations: { 注文日: [{ number: 1, html: "注文を確定した日" }] },
    ownerPrefix: "mdmark-note-owner-1-",
  });
  // 検証
  const button = findTag({
    html: result.columns,
    needle: 'id="mdmark-note-owner-1-注文.注文日"',
  });
  expect(button).toContain("map-er-note");
  expect(button).toContain('aria-label="注文日の注記"');
  const tipId = /aria-describedby="([^"]+)"/.exec(button)?.[1] ?? "";
  const tip = outerHtml({ html: result.tips, needle: `id="${tipId}"` });
  expect(tip).toContain("mdmark-note-tip-heading");
  expect(plainText(tip)).toContain("注記 1");
  expect(plainText(tip)).toContain("注文を確定した日");
});

// ヒントがオフなら説明のボタンとツールチップを作らず、注記の持ち主の id を列の行に付ける（正常系）
test("test_render_map_er_when_hints_off", async () => {
  // 準備
  const { renderMapEr } = await loadParts();
  // 実行
  const result = renderMapEr({
    ...(await orderTable(false)),
    annotations: { 注文日: [{ number: 1, html: "注文を確定した日" }] },
    ownerPrefix: "mdmark-note-owner-1-",
    hints: false,
  });
  // 検証
  expect(result.columns).not.toContain('class="map-er-note"');
  expect(result.tips).toBe("");
  const row = findTag({
    html: result.columns,
    needle: 'id="mdmark-note-owner-1-注文.注文日"',
  });
  expect(row).toContain("map-er-column");
  expect(row).toContain('tabindex="-1"');
});

// 列を閉じた（正常系）
test("test_render_map_er_when_collapsed", async () => {
  // 準備
  const { renderMapEr } = await loadParts();
  // 実行
  const result = renderMapEr(await orderTable(true));
  // 検証
  expect(result.columns).not.toContain("map-er-column");
  expect(plainText(result.toggle)).toBe("");
  expect(result.toggle).toContain("<svg");
  expect(result.toggle).toContain('aria-expanded="false"');
});

// 同じ状態への遷移（正常系）
test("test_render_map_state", async () => {
  // 準備
  const { renderMapState } = await loadParts();
  // 実行
  const html = renderMapState({
    wire: "t2",
    x: 100,
    y: 50,
    width: 120,
    label: "保存する",
    labelAt: [168, 24],
    tipId: undefined,
    active: false,
    dim: false,
  });
  // 検証
  const d =
    /<path[^>]*class="map-state-loop"[^>]*d="([^"]+)"/.exec(html)?.[1] ?? "";
  expect(d.startsWith("M220 64")).toBe(true);
  expect(d.endsWith("L160 50")).toBe(true);
  expect(html).toContain("保存する");
  expect(html).toMatch(/class="map-wire-hit"[^>]*aria-label="[^"]+"/);
});

/** ER 図の見本を配置し、関連の線を付け替えた引数 */
const erArgs = async (collapsed: string[]) => {
  const { parseErDiagram, erToFlowchart, erOverrides, erPartRelations } =
    await import("../../../../src/map/er.ts");
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { rewireMapEr } = await loadParts();
  const { ER } = await import("../../helpers/map.ts");
  const er = parseErDiagram(ER);
  const relations = erPartRelations(er);
  const tables = er.tables.map((table) => ({
    name: table.name,
    columns: table.columns,
    notes: {},
  }));
  const placed = layoutMap({
    chart: erToFlowchart({ er, groups: {} }),
    view: { collapsed },
    options: {
      overrides: erOverrides({
        er,
        collapsed: new Set(collapsed),
        measureText: estimateTextWidth,
      }).overrides,
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  const layout = {
    ...placed,
    wires: rewireMapEr({ layout: placed, tables, relations, collapsed }),
  };
  return { er, relations, tables, layout };
};

// 関連の端を列の行へ付け替える（正常系）
test("test_rewire_map_er", async () => {
  // 準備・実行
  const { MAP_ER } = await loadParts();
  const { er, layout } = await erArgs([]);
  // 検証
  const order = layout.nodes.find((node) => node.id === "注文");
  const index =
    er.tables
      .find((table) => table.name === "注文")
      ?.columns.findIndex((column) => column.name === "顧客ID") ?? -1;
  const last = layout.wires.find((item) => item.id === "r1")?.points.at(-1);
  if (!order || !last) throw new Error("注文の表と r1 の線がありません");
  expect(index).toBeGreaterThanOrEqual(0);
  expect(last[1]).toBe(
    order.y + MAP_ER.head + index * MAP_ER.row + MAP_ER.row / 2,
  );
  expect([order.x, order.x + order.w]).toContain(last[0]);
});

// ER 図の部品（正常系）
test("test_render_map_er_diagram", async () => {
  // 準備
  const { renderMapErDiagram } = await loadParts();
  const { relations, tables, layout } = await erArgs([]);
  // 実行
  const part = renderMapErDiagram({
    layout,
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    id: "er",
    tables: tables.map((table) =>
      table.name === "注文"
        ? { ...table, notes: { 状態: "下書き・確定・発送済み・取り消し" } }
        : table,
    ),
    relations,
    fanouts: [
      { wire: "r1", from: "顧客", to: "注文" },
      { wire: "r2", from: "注文", to: "明細" },
      { wire: "r3", from: "商品", to: "明細" },
    ],
  });
  // 検証
  expect(part.html).toMatch(
    /data-node="注文"[\s\S]*?map-er-toggle[\s\S]*?map-er-columns/,
  );
  expect(
    matches({ text: part.html, pattern: /class="map-er-cardinality"/g }),
  ).toHaveLength(relations.length * 2);
  expect(
    matches({ text: part.html, pattern: /class="map-er-label"/g }),
  ).toHaveLength(relations.filter((item) => item.label !== undefined).length);
  const { MAP_ER } = await loadParts();
  const half = MAP_ER.fanoutSize / 2;
  const marks = [
    ...part.html.matchAll(
      /class="map-er-fanout"[^>]*style="left:([-\d.]+)px;top:([-\d.]+)px"/g,
    ),
  ].map((match) => ({ x: Number(match[1]), y: Number(match[2]) }));
  expect(marks).toHaveLength(3);
  // マーカーの矩形は、どのノードの矩形（左右に空ける幅を含む）とも重ならない
  for (const mark of marks)
    for (const node of layout.nodes)
      expect(
        mark.x + half <= node.x - MAP_ER.aside ||
          node.x + node.w + MAP_ER.aside <= mark.x - half ||
          mark.y + half <= node.y ||
          node.y + node.h <= mark.y - half,
      ).toBe(true);
  expect(part.tips).toContain("下書き・確定・発送済み・取り消し");
  expect(part.tips).toContain("行が増える関連");
});

/** 矩形（左・右・上・下） */
type Box = { left: number; right: number; top: number; bottom: number };

/** 2 つの矩形が重ならないか（辺が接するだけは重ならない） */
const apart = ({ a, b }: { a: Box; b: Box }): boolean =>
  a.right <= b.left ||
  b.right <= a.left ||
  a.bottom <= b.top ||
  b.bottom <= a.top;

/** ER 図の単体テストのテーブルのノード（100×40） */
const erNode = ({ id, x, y }: { id: string; x: number; y: number }) => ({
  id,
  x,
  y,
  w: 100,
  h: 40,
  lines: [id],
  faded: false,
  ancestors: [],
});

/** ER 図の単体テストの関連の線 */
const erWire = (wire: {
  id: string;
  from: string;
  to: string;
  points: Array<[number, number]>;
}) => ({ ...wire, label: undefined, merged: undefined });

/** ER 図の単体テストの関連（多重度 `1`・`0..n`、ラベル「テスト」） */
const erRelation = ({
  id,
  from,
  to,
}: {
  id: string;
  from: string;
  to: string;
}) => ({
  id,
  from,
  to,
  fromCardinality: "1",
  toCardinality: "0..n",
  label: "テスト",
  fromColumn: undefined,
  toColumn: undefined,
});

/** `renderMapErMarks` の文字の矩形（文字の幅と高さの見積もり） */
const erTextBoxes = async (
  svg: string,
): Promise<Array<Box & { name: string }>> => {
  const { MAP_ER } = await loadParts();
  return [
    ...svg.matchAll(
      /<text class="(map-er-label|map-er-cardinality)"[^>]*x="([-\d.]+)" y="([-\d.]+)" text-anchor="(\w+)">([^<]*)<\/text>/g,
    ),
  ].map(([, className, x, y, anchor, value]) => {
    const label = className === "map-er-label";
    const width =
      (value ?? "").length *
      (label ? MAP_ER.labelChar : MAP_ER.cardinalityChar);
    const shift = { middle: width / 2, end: width }[anchor ?? ""] ?? 0;
    const left = Number(x) - shift;
    return {
      name: `${String(className)} ${String(value)} (${String(x)}, ${String(y)})`,
      left,
      right: left + width,
      top: Number(y) - (label ? MAP_ER.labelLine : MAP_ER.cardinalityLine),
      bottom: Number(y),
    };
  });
};

// 行が増える関連のマーカーを、ほかの関連のラベルの文字と重ならない場所に置く（正常系）
test("test_render_map_er_fanouts_when_label_nearby", async () => {
  // 準備: r1 のラベルの反対側の中ほど（マーカーの最初の候補）に、r2 のラベルの文字が来る配置
  const { MAP_ER, renderMapErFanouts, renderMapErMarks } = await loadParts();
  const layout = {
    width: 600,
    height: 240,
    nodes: [
      erNode({ id: "A", x: 0, y: 0 }),
      erNode({ id: "B", x: 500, y: 0 }),
      erNode({ id: "C", x: 0, y: 200 }),
      erNode({ id: "D", x: 500, y: 200 }),
    ],
    groups: [],
    wires: [
      erWire({
        id: "r1",
        from: "A",
        to: "B",
        points: [
          [100, 20],
          [130, 20],
          [130, 100],
          [470, 100],
          [470, 20],
          [500, 20],
        ],
      }),
      erWire({
        id: "r2",
        from: "C",
        to: "D",
        points: [
          [100, 220],
          [130, 220],
          [130, 140],
          [470, 140],
          [470, 220],
          [500, 220],
        ],
      }),
    ],
  };
  const relations = [
    erRelation({ id: "r1", from: "A", to: "B" }),
    erRelation({ id: "r2", from: "C", to: "D" }),
  ];
  // 実行
  const part = renderMapErFanouts({
    layout,
    relations,
    fanouts: [{ wire: "r1", from: "A", to: "B" }],
    id: "er",
  });
  // 検証: マーカーの矩形が、ノードの矩形とも、多重度・ラベルの文字の矩形とも重ならない
  const match = part.html.match(
    /class="map-er-fanout"[^>]*style="left:([-\d.]+)px;top:([-\d.]+)px"/,
  );
  expect(match).not.toBeNull();
  const half = MAP_ER.fanoutSize / 2;
  const [x, y] = [Number(match?.[1]), Number(match?.[2])];
  const box = {
    left: x - half,
    right: x + half,
    top: y - half,
    bottom: y + half,
  };
  for (const node of layout.nodes)
    expect(
      apart({
        a: box,
        b: {
          left: node.x - MAP_ER.aside,
          right: node.x + node.w + MAP_ER.aside,
          top: node.y,
          bottom: node.y + node.h,
        },
      }),
      node.id,
    ).toBe(true);
  const texts = await erTextBoxes(
    renderMapErMarks({ layout, relations, dim: new Set() }),
  );
  expect(texts).toHaveLength(6);
  for (const text of texts)
    expect(apart({ a: box, b: text }), text.name).toBe(true);
});

// テーブルのノードの列の行とボタンを、押せる要素の中に入れない（正常系）
test("test_render_map_er_diagram_when_node_hit", async () => {
  // 準備
  const { renderMapErDiagram } = await loadParts();
  const { relations, tables, layout } = await erArgs([]);
  // 実行
  const part = renderMapErDiagram({
    layout,
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    id: "er",
    tables: tables.map((table) =>
      table.name === "注文"
        ? { ...table, notes: { 状態: "下書き・確定・発送済み・取り消し" } }
        : table,
    ),
    relations,
    fanouts: [],
  });
  // 検証
  const node = outerHtml({ html: part.html, needle: 'data-node="注文"' });
  const div = findTag({ html: node, needle: 'data-node="注文"' });
  expect(div).not.toContain("tabindex");
  expect(div).not.toContain("role=");
  const hit = findTag({ html: node, needle: "mdmark-diagram-node-hit" });
  expect(hit).toContain('role="button"');
  expect(hit).toContain('tabindex="0"');
  expect(node).toMatch(/<span class="mdmark-diagram-node-hit"[^>]*><\/span>/);
  expect(node).toContain("map-er-toggle");
  expect(node).toContain("map-er-columns");
  expect(node).toContain('class="map-er-note"');
});

// ヒントがオフなら、各テーブルの列の説明のボタンとツールチップを作らない（正常系）
test("test_render_map_er_diagram_when_hints_off", async () => {
  // 準備
  const { renderMapErDiagram } = await loadParts();
  const { relations, tables, layout } = await erArgs([]);
  // 実行
  const part = renderMapErDiagram({
    layout,
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    id: "er",
    hints: false,
    tables: tables.map((table) =>
      table.name === "注文"
        ? { ...table, notes: { 状態: "下書き・確定・発送済み・取り消し" } }
        : table,
    ),
    relations,
    fanouts: [],
  });
  // 検証
  const node = outerHtml({ html: part.html, needle: 'data-node="注文"' });
  expect(node).not.toContain('class="map-er-note"');
  expect(node).toContain("map-er-column");
  expect(part.tips).not.toContain("下書き・確定・発送済み・取り消し");
});

// 状態遷移図の部品（正常系）
test("test_render_map_state_diagram", async () => {
  // 準備
  const { parseStateDiagram, stateToFlowchart, statePartInputs } = await import(
    "../../../../src/map/state-diagram.ts"
  );
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { renderMapStateDiagram } = await loadParts();
  const { STATE } = await import("../../helpers/map.ts");
  const { chart, loops: selfLoops } = stateToFlowchart(
    parseStateDiagram(STATE),
  );
  const { shapes, loops, overrides } = statePartInputs({
    chart,
    loops: selfLoops,
  });
  const layout = layoutMap({
    chart,
    view: { collapsed: [] },
    options: { overrides, nodeFit: "height", measureText: estimateTextWidth },
  });
  // 実行
  const part = renderMapStateDiagram({
    layout,
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    shapes,
    loops,
  });
  // 検証
  const start = /<div[^>]*data-node="start_root"[^>]*>/.exec(part.html)?.[0];
  expect(start).toContain('data-shape="start"');
  expect(start).toContain('aria-label="開始"');
  expect(start).not.toContain("tabindex");
  expect(part.html).toMatch(/<div[^>]*data-shape="choice"[^>]*>/);
  expect(part.html).toMatch(
    /data-node="n1"[\s\S]*?mdmark-diagram-node-kind[^>]*>[\s\S]*?ノート/,
  );
  expect(matches({ text: part.html, pattern: /<g data-loop=/g })).toHaveLength(
    loops.length,
  );
});

// リンク先を持つノードをリンクにし、説明のマーカーをリンクの外に配置する（正常系）
test("test_render_map_flow_when_links", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html } = renderMapFlow({
    ...(await flowArgs()),
    links: { mount: "https://example.com/spec" },
    notes: { mount: "文書を描く公開関数" },
  });
  // 検証
  const node = outerHtml({ html, needle: 'data-node="mount"' });
  expect(findTag({ html: node, needle: 'data-node="mount"' })).toContain(
    "has-link",
  );
  expect(findTag({ html: node, needle: 'data-node="mount"' })).not.toContain(
    "tabindex",
  );
  const link = findTag({ html: node, needle: "mdmark-diagram-node-link" });
  expect(link).toContain('aria-roledescription="ノード"');
  expect(link).toContain('aria-label="mount"');
  expect(node).toMatch(
    /<a class="mdmark-diagram-node-link" href="https:\/\/example\.com\/spec"[^>]*><\/a>[\s\S]*<button class="mdmark-diagram-info/,
  );
  expect(
    matches({ text: html, pattern: /class="mdmark-diagram-node-link"/g }),
  ).toHaveLength(1);
});

// 説明を持つグループのタイトルの右にマーカーを配置する（正常系）
test("test_render_map_flow_when_group_note", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const notes = { read: "記法を読み取る部分" };
  const opened = { ...(await flowArgs()), notes };
  const closed = {
    ...opened,
    layout: layoutMap({
      chart: parseFlowchart(FLOW),
      view: { collapsed: ["read"], entered: undefined },
      options: {
        overrides: {},
        nodeFit: "height",
        measureText: estimateTextWidth,
      },
    }),
    collapsed: ["read"],
  };
  // 実行
  const results = [renderMapFlow(opened), renderMapFlow(closed)];
  // 検証
  for (const { html, tips } of results) {
    const markers = matches({
      text: html,
      pattern:
        /<button class="mdmark-diagram-info mdmark-diagram-group-info"[^>]*>/g,
    });
    expect(markers).toHaveLength(1);
    const [marker = ""] = markers;
    expect(marker).toContain('aria-label="「記法の読み取り」の説明"');
    const id = /aria-describedby="([^"]+)"/.exec(marker)?.[1] ?? "";
    expect(
      plainText(outerHtml({ html: tips, needle: `id="${id}"` })),
    ).toContain("記法を読み取る部分");
    const head = outerHtml({
      html: outerHtml({ html, needle: 'data-group="read"' }),
      needle: 'class="map-group-head"',
    });
    expect(head).toContain("mdmark-diagram-group-info");
    expect(head).not.toMatch(
      /<button class="map-group-title"[^>]*>[^<]*<button/,
    );
  }
});

// ヒントがオフなら説明と注記のマーカーとツールチップを作らず、注記の持ち主の id を要素そのものに付ける（正常系）
test("test_render_map_flow_when_hints_off", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const annotation = {
    number: 1,
    html: "条件を満たさないときは次の工程へ進む。",
  };
  // 実行
  const { html, tips } = renderMapFlow({
    ...(await flowArgs()),
    id: "map-1",
    notes: { lib: "記法を読み取る部分", mount: "文書を描く入口" },
    annotations: {
      marker: [annotation],
      lib: [annotation],
      "mount->marker": [annotation],
    },
    hints: false,
  });
  // 検証
  expect(html).not.toContain("mdmark-diagram-info");
  expect(html).not.toContain("mdmark-diagram-group-info");
  for (const hit of matches({
    text: html,
    pattern: /<rect class="map-wire-hit-segment"[^>]*>/g,
  })) {
    expect(hit).not.toContain("data-tip-owner");
  }
  expect(tips).not.toContain('role="tooltip"');
  const node = findTag({ html, needle: 'id="mdmark-note-owner-1-marker"' });
  expect(node).toContain("mdmark-diagram-node-hit");
  const group = findTag({ html, needle: 'id="mdmark-note-owner-1-lib"' });
  expect(group).toContain("map-group-title");
  const wire = findTag({
    html,
    needle: 'id="mdmark-note-owner-1-mount-&gt;marker"',
  });
  expect(wire).toContain("map-wire-hit");
  expect(plainText(html)).toContain("map のマーカーの読み取り");
  expect(plainText(html)).toContain("mdmark");
  expect(plainText(html)).toContain("設定と Markdown");
});

/** クラス図を配置した部品の引数（`hints` だけ変えられる） */
const classArgs = async (hints?: boolean) => {
  const { parseClassDiagram, classToFlowchart, classPartInputs } = await import(
    "../../../../src/map/class-diagram.ts"
  );
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { spreadWireEnds } = await loadLayout();
  const { CLASS } = await import("../../helpers/map.ts");
  const diagram = parseClassDiagram(CLASS);
  const chart = classToFlowchart(diagram);
  const { classes, ends, overrides } = classPartInputs({
    diagram,
    view: {
      collapsed: new Set(),
      widths: {},
      maxWidth: 220,
      measureText: estimateTextWidth,
      measureLabel: estimateTextWidth,
    },
  });
  const layout = layoutMap({
    chart,
    view: { collapsed: [] },
    options: { overrides, nodeFit: "height", measureText: estimateTextWidth },
  });
  return {
    layout: { ...layout, wires: spreadWireEnds(layout) },
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    notes: { "基本図形.描く": "子のクラスで描き方を決める" },
    hints,
    classes,
    ends,
  };
};

// クラス図の部品（正常系）
test("test_render_map_class_diagram", async () => {
  // 準備
  const { renderMapClassDiagram } = await loadParts();
  const args = await classArgs();
  // 実行
  const part = renderMapClassDiagram(args);
  // 検証
  expect(part.html).toMatch(
    /data-node="図形"[\s\S]*?mdmark-diagram-node-kind[^>]*>[\s\S]*?«interface»/,
  );
  const base = outerHtml({ html: part.html, needle: 'data-node="基本図形"' });
  expect(base).toContain("map-class-toggle");
  expect(
    matches({ text: base, pattern: /class="map-class-members"/g }),
  ).toHaveLength(2);
  expect(base).toMatch(/描く[\s\S]*?map-class-note/);
  expect(
    matches({ text: part.html, pattern: /data-end-shape="/g }),
  ).toHaveLength(6);
  expect(
    matches({ text: part.html, pattern: /class="map-class-card"/g }),
  ).toHaveLength(2);
  expect(
    matches({
      text: part.html,
      pattern: /class="map-class-label"[^>]*>描く</g,
    }),
  ).toHaveLength(1);
  expect(part.html).toMatch(
    /data-node="note_1"[\s\S]*?mdmark-diagram-node-kind[^>]*>[\s\S]*?ノート/,
  );
  expect(part.tips).toContain("子のクラスで描き方を決める");
});

// ヒントがオフなら、メンバーの説明のボタンとツールチップを作らない（正常系）
test("test_render_map_class_diagram_when_hints_off", async () => {
  // 準備
  const { renderMapClassDiagram } = await loadParts();
  const args = await classArgs(false);
  // 実行
  const part = renderMapClassDiagram(args);
  // 検証
  expect(part.html).not.toContain("map-class-note");
  expect(part.tips).not.toContain("子のクラスで描き方を決める");
  expect(part.html).toMatch(/class="map-class-member[^"]*"[^>]*>[\s\S]*?描く/);
});

// リンク先を持つクラス（正常系）
test("test_render_map_class_diagram_when_linked", async () => {
  // 準備
  const { renderMapClassDiagram } = await loadParts();
  const args = { ...(await classArgs()), links: { 円: "./circle.md" } };
  // 実行
  const part = renderMapClassDiagram(args);
  // 検証
  const circle = outerHtml({ html: part.html, needle: 'data-node="円"' });
  expect(circle).toContain("has-link");
  expect(circle).toMatch(
    /<a class="mdmark-diagram-node-link" href="\.\/circle\.md"/,
  );
  expect(circle).toContain('class="map-class-members"');
  expect(
    matches({
      text: part.html,
      pattern: /<a class="mdmark-diagram-node-link"/g,
    }),
  ).toHaveLength(1);
});

// 省略した種類のラベル（正常系）
test("test_render_map_class_diagram_when_label_truncated", async () => {
  // 準備
  const { renderMapClassDiagram } = await loadParts();
  const args = {
    ...(await classArgs(false)),
    links: { 図形: "./shape.md" },
    truncated: ["図形"],
  };
  // 実行
  const { html, tips } = renderMapClassDiagram(args);
  // 検証
  const labels = findTags({ html, needle: 'class="map-class-annotation' });
  expect(labels.length).toBeGreaterThan(0);
  const truncated = labels.filter((tag) => tag.includes("is-truncated"));
  expect(truncated).toHaveLength(1);
  expect(labels.filter((tag) => tag.includes('tabindex="0"'))).toEqual(
    truncated,
  );
  const id = /aria-describedby="([^"]+)"/.exec(truncated[0] ?? "")?.[1] ?? "";
  expect(plainText(outerHtml({ html: tips, needle: `id="${id}"` }))).toContain(
    "«interface»",
  );
  const node = outerHtml({ html, needle: 'data-node="図形"' });
  const link = /<a class="mdmark-diagram-node-link"[^>]*>([\s\S]*?)<\/a>/.exec(
    node,
  )?.[1];
  expect(link).toBeDefined();
  expect(link).not.toContain("map-class-annotation");
});

/** モックの「基本図形」 */
const BASE_SHAPE = {
  id: "基本図形",
  annotation: undefined,
  head: 36,
  nameWidth: 128,
  nameLines: 1,
  members: [
    {
      visibility: "#",
      name: "色",
      text: "色 string",
      method: false,
      isStatic: false,
      isAbstract: false,
      lines: 1,
    },
    {
      visibility: "+",
      name: "描く",
      text: "描く()",
      method: true,
      isStatic: false,
      isAbstract: true,
      lines: 1,
    },
    {
      visibility: "+",
      name: "数",
      text: "数 int",
      method: false,
      isStatic: true,
      isAbstract: false,
      lines: 1,
    },
  ],
};

// メンバーの区画（正常系）
test("test_render_map_class_members", async () => {
  // 準備
  const { renderMapClassMembers } = await loadParts();
  // 実行
  const part = renderMapClassMembers({
    node: BASE_SHAPE,
    notes: {},
    collapsed: false,
  });
  // 検証
  const lists = part.members.split('role="list"').slice(1);
  expect(lists).toHaveLength(2);
  expect(
    matches({ text: lists[0] ?? "", pattern: /role="listitem"/g }),
  ).toHaveLength(2);
  expect(
    matches({ text: lists[1] ?? "", pattern: /role="listitem"/g }),
  ).toHaveLength(1);
  expect(part.members).toMatch(
    /class="map-class-member[^"]*is-static[^"]*"[^>]*>[\s\S]*?数/,
  );
  expect(part.members).toMatch(
    /class="map-class-member[^"]*is-abstract[^"]*"[^>]*>[\s\S]*?描く/,
  );
  const toggle = findTag({ html: part.toggle, needle: "<button" });
  expect(toggle).toContain('aria-expanded="true"');
  expect(toggle).toContain('aria-label="基本図形のメンバーを閉じる"');
});

// メンバーを閉じた（正常系）
test("test_render_map_class_members_when_collapsed", async () => {
  // 準備
  const { renderMapClassMembers } = await loadParts();
  // 実行
  const part = renderMapClassMembers({
    node: BASE_SHAPE,
    notes: {},
    collapsed: true,
  });
  // 検証
  expect(part.members).not.toContain('role="list"');
  expect(plainText(part.toggle)).toBe("");
  expect(part.toggle).toContain("<svg");
  expect(part.toggle).toContain('aria-expanded="false"');
});

/** アーキテクチャ図を配置して引き直した結果 */
const archLayout = async () => {
  const { parseArchitecture, architectureToFlowchart } = await import(
    "../../../../src/map/architecture.ts"
  );
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { rewireMapArchitecture } = await loadParts();
  const { ARCH } = await import("../../helpers/map.ts");
  const diagram = parseArchitecture(ARCH);
  const { chart, overrides } = architectureToFlowchart(diagram);
  const layout = layoutMap({
    chart,
    view: { collapsed: [] },
    options: { overrides, nodeFit: "height", measureText: estimateTextWidth },
  });
  const wires = rewireMapArchitecture({
    layout,
    edges: diagram.edges,
    collapsed: [],
    ends: { r2: { to: "top" } },
  });
  return { diagram, layout: { ...layout, wires } };
};

/** 点が矩形の辺の中ほどにあるか */
const atSide = ({
  point,
  rect,
  side,
}: {
  point: [number, number] | undefined;
  rect: { x: number; y: number; w: number; h: number } | undefined;
  side: "top" | "right" | "bottom" | "left";
}) => {
  if (!point || !rect) return false;
  const expected = itemsOf({
    list: {
      top: [rect.x + rect.w / 2, rect.y],
      right: [rect.x + rect.w, rect.y + rect.h / 2],
      bottom: [rect.x + rect.w / 2, rect.y + rect.h],
      left: [rect.x, rect.y + rect.h / 2],
    }[side],
    count: 2,
  });
  return (
    Math.abs(point[0] - expected[0]) < 1 && Math.abs(point[1] - expected[1]) < 1
  );
};

/** 線分（前の点から次の点まで）が矩形の中を通るか */
const crossesRect = ({
  segment: [point, previous],
  rect,
}: {
  segment: [[number, number], [number, number]];
  rect: { x: number; y: number; w: number; h: number };
}) => {
  const [left, right] = [
    Math.min(point[0], previous[0]),
    Math.max(point[0], previous[0]),
  ];
  const [top, bottom] = [
    Math.min(point[1], previous[1]),
    Math.max(point[1], previous[1]),
  ];
  return (
    left < rect.x + rect.w &&
    right > rect.x &&
    top < rect.y + rect.h &&
    bottom > rect.y
  );
};

// 辺の指定と group の端（正常系）
test("test_rewire_map_architecture", async () => {
  // 準備・実行
  const { layout } = await archLayout();
  // 検証
  const node = (id: string) => layout.nodes.find((item) => item.id === id);
  const wire = (id: string) => layout.wires.find((item) => item.id === id);
  const r3 = wire("r3")?.points ?? [];
  expect(atSide({ point: r3[0], rect: node("api"), side: "bottom" })).toBe(
    true,
  );
  expect(atSide({ point: r3.at(-1), rect: node("worker"), side: "top" })).toBe(
    true,
  );
  for (const item of layout.wires) {
    for (const [index, point] of item.points.slice(1).entries()) {
      const previous: [number, number] = defined(item.points[index]);
      expect(point[0] === previous[0] || point[1] === previous[1]).toBe(true);
    }
  }
  const app = layout.groups.find((item) => item.id === "app");
  expect(
    atSide({ point: wire("r4")?.points[0], rect: app, side: "right" }),
  ).toBe(true);
  // 補足の ends で上の辺へ入る r2 は、どの区間も「API サーバー」の矩形の中を通らない
  const r2 = wire("r2")?.points ?? [];
  const api = defined(node("api"));
  expect(atSide({ point: r2.at(-1), rect: api, side: "top" })).toBe(true);
  for (const [index, point] of r2.slice(1).entries()) {
    const previous: [number, number] = defined(r2[index]);
    expect(
      crossesRect({ segment: [point, previous], rect: api }),
      `r2 の ${String(index + 1)} 本目の区間`,
    ).toBe(false);
  }
});

// アーキテクチャ図の部品（正常系）
test("test_render_map_architecture", async () => {
  // 準備
  const { renderMapArchitecture } = await loadParts();
  const { diagram, layout } = await archLayout();
  // 実行
  const part = renderMapArchitecture({
    layout,
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    groupIcons: Object.fromEntries(
      diagram.groups.map((group) => [group.id, group.icon ?? ""]),
    ),
    junctions: ["hub"],
    heads: Object.fromEntries(
      diagram.edges.map((edge) => [edge.id, edge.head]),
    ),
  });
  // 検証
  for (const id of ["cloud", "app"]) {
    // 開閉の山形のほかに、タイトルのアイコンの svg を持つ
    const head = innerHtml({
      html: outerHtml({ html: part.html, needle: `data-group="${id}"` }),
      needle: 'class="map-group-head"',
    });
    expect(
      matches({ text: head, pattern: /<svg/g }).length,
    ).toBeGreaterThanOrEqual(2);
  }
  const hub = /<div[^>]*data-node="hub"[^>]*>/.exec(part.html)?.[0] ?? "";
  expect(hub).toContain('data-shape="junction"');
  expect(hub).toContain('aria-label="分岐点"');
  expect(hub).not.toContain("tabindex");
  expect(part.html).not.toMatch(/data-wire="r3"[^>]*marker-end/);
  expect(part.html).toMatch(
    /data-wire="r1"[^>]*marker-end|marker-end[^>]*data-wire="r1"/,
  );
});

// 2 行以上のタイトルの group のアイコン（正常系）
test("test_render_map_architecture_when_tall_title", async () => {
  // 準備
  const { renderMapArchitecture } = await loadParts();
  const { layout } = await archLayout();
  // 実行
  const { html } = renderMapArchitecture({
    layout: {
      ...layout,
      groups: layout.groups.map((group) => ({ ...group, titleHeight: 48 })),
    },
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    groupIcons: { cloud: "cloud", app: "server" },
    junctions: ["hub"],
    heads: {},
  });
  // 検証
  for (const id of ["cloud", "app"]) {
    const group = outerHtml({ html, needle: `data-group="${id}"` });
    const head = outerHtml({ html: group, needle: 'class="map-group-head' });
    expect(findTag({ html: group, needle: `data-group="${id}"` })).toContain(
      "--map-group-title-height:48px",
    );
    expect(
      matches({ text: head, pattern: /class="map-group-icon"/g }),
    ).toHaveLength(1);
  }
});

// C4 図の部品（正常系）
test("test_render_map_c4_diagram", async () => {
  // 準備
  const { parseC4, c4ToFlowchart } = await import("../../../../src/map/c4.ts");
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { renderMapC4Diagram } = await loadParts();
  const { spreadWireEnds } = await loadLayout();
  const { C4 } = await import("../../helpers/map.ts");
  const { MAP_C4_KINDS } = await import("../../../../src/map/c4.ts");
  const diagram = parseC4(C4);
  const { chart, overrides, reversed } = c4ToFlowchart(diagram);
  const layout = layoutMap({
    chart,
    view: { collapsed: [] },
    options: { overrides, nodeFit: "height", measureText: estimateTextWidth },
  });
  // 実行
  const part = renderMapC4Diagram({
    terms: { 支払い: "注文の代金の受け取り" },
    externals: diagram.elements
      .filter((item) => item.external)
      .map((item) => item.id),
    reversed,
    layout: { ...layout, wires: spreadWireEnds(layout) },
    kinds: MAP_C4_KINDS,
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    descriptions: Object.fromEntries(
      diagram.elements.map((item) => [item.id, item.description ?? ""]),
    ),
    boundaries: Object.fromEntries(
      diagram.boundaries.map((item) => [item.id, item.kind]),
    ),
  });
  // 検証
  const store = outerHtml({ html: part.html, needle: 'data-node="store"' });
  expect(
    plainText(innerHtml({ html: store, needle: 'class="map-c4-description"' })),
  ).toContain("注文と支払いを受け付ける");
  // 説明の中の用語に下線を付ける
  expect(store).toMatch(
    /class="map-c4-description"[^>]*>[\s\S]*?<span class="mdmark-term[^"]*"[^>]*>支払い</,
  );
  const pay = outerHtml({ html: part.html, needle: 'data-node="pay"' });
  expect(plainText(pay)).toContain("[External Software System]");
  // 外部の要素は灰色の面で描く class を持つ
  expect(findTag({ html: part.html, needle: 'data-node="pay"' })).toContain(
    "map-c4-external",
  );
  expect(
    findTag({ html: part.html, needle: 'data-node="store"' }),
  ).not.toContain("map-c4-external");
  for (const [id, title] of [
    ["company", "自社［Enterprise］"],
    ["shop", "通販［Software System］"],
  ]) {
    const group = outerHtml({
      html: part.html,
      needle: `data-group="${String(id)}"`,
    });
    expect(group).toMatch(/class="map-group[^"]*map-c4-boundary/);
    expect(plainText(group)).toContain(title);
  }
});

// 種類を持たないノードは種類の行を空にする（正常系）
test("test_render_map_flow_when_no_kind", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const chart = parseFlowchart("flowchart LR\n  A[受付]:::step --> B[回答]\n");
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  // 実行
  const { html } = renderMapFlow({
    ...(await flowArgs()),
    layout,
  });
  // 検証
  const kindOf = (id: string): string => {
    const start = html.indexOf(`data-node="${id}"`);
    const rest = html.slice(start);
    return rest.match(/class="mdmark-diagram-node-kind[^"]*"/)?.[0] ?? "";
  };
  expect(kindOf("B")).toContain("is-empty");
  expect(kindOf("A")).not.toContain("is-empty");
});

/** 部品『mapのマインドマップ』の Default の引数（全ての項目の大きさ 100 × 40） */
const mindmapArgs = async ({
  collapsed: collapsedOption,
  selected,
  annotations,
  hints,
  terms,
}: {
  collapsed?: string[];
  selected?: string;
  hints?: boolean;
  annotations?: Record<string, Array<{ number: number; html: string }>>;
  terms?: Record<string, string>;
} = {}) => {
  const { MINDMAP } = await import("../../helpers/map.ts");
  const { parseMindmap } = await import("../../../../src/map/mindmap.ts");
  const { layoutMindmap } = await import(
    "../../../../src/map/mindmap-layout.ts"
  );
  const mindmap = parseMindmap(MINDMAP);
  const collapsed = collapsedOption ?? [];
  const tree = layoutMindmap({
    mindmap,
    arrange: "tidy",
    collapsed: new Set(collapsed),
    sizes: new Map(
      mindmap.items.map((item) => [item.stateKey, { width: 100, height: 40 }]),
    ),
  });
  return {
    mindmap,
    tree,
    filled: new Set<string>(),
    collapsed,
    selected,
    focus: undefined,
    notes: {
      a1: "利用者の数と、続けて使う割合の 2 つで測る",
      人手が足りない: "開発 2 名・デザイン 0 名",
    },
    annotations: annotations ?? {},
    hints,
    id: "map-1",
    terms,
    arrange: "tidy" as const,
  };
};

// 項目・開閉のボタン・曲線（正常系）
test("test_render_map_mindmap", async () => {
  // 準備
  const { renderMapMindmap } = await loadParts();
  const args = await mindmapArgs();
  // 実行
  const part = renderMapMindmap(args);
  // 検証
  const items = matches({
    text: part.html,
    pattern: /<div class="[^"]*map-mindmap-item[^"]*"[^>]*>/g,
  });
  expect(items).toHaveLength(14);
  for (const tag of items) expect(tag).not.toContain("tabindex");
  expect(
    matches({
      text: part.html,
      pattern:
        /<div class="[^"]*map-mindmap-item[^"]*"[^>]*><span class="mdmark-diagram-node-hit" role="button" tabindex="0" aria-roledescription="項目"/g,
    }),
  ).toHaveLength(14);
  expect(
    matches({ text: part.html, pattern: /class="mdmark-diagram-info/g }),
  ).toHaveLength(2);
  expect(part.html).not.toMatch(
    /<span class="mdmark-diagram-node-hit"[^>]*>(?:(?!<\/span>)[\s\S])*mdmark-diagram-info/,
  );
  const hasToggle = items.filter((tag) =>
    tag.includes("map-mindmap-has-toggle"),
  );
  expect(hasToggle).toHaveLength(6);
  expect(
    findTag({ html: part.html, needle: 'data-node="root"' }),
  ).not.toContain("map-mindmap-has-toggle");
  const toggles = matches({
    text: part.html,
    pattern:
      /<span class="mdmark-diagram-node-hit"[^>]*><\/span><button class="map-mindmap-toggle"[^>]*data-mindmap-toggle=/g,
  });
  expect(toggles).toHaveLength(6);
  const team = innerHtml({ html: part.html, needle: 'data-node="体制"' });
  expect(team.indexOf("map-mindmap-toggle")).toBeLessThan(
    team.indexOf("mdmark-diagram-node-name"),
  );
  const toggle = findTag({
    html: part.html,
    needle: 'data-mindmap-toggle="体制"',
  });
  expect(toggle).toContain('aria-expanded="true"');
  expect(toggle).toContain('aria-label="体制の子孫を閉じる"');
  expect(part.html).not.toContain("map-mindmap-grip");
  expect(part.html).not.toContain("data-mindmap-enter");
  expect(part.html).not.toContain("map-mindmap-trail");
  const branches = matches({
    text: part.html,
    pattern: /<path class="map-mindmap-branch[^>]*>/g,
  });
  expect(branches).toHaveLength(13);
  for (const tag of branches) expect(tag).toContain('aria-hidden="true"');
  expect(part.html).toContain('data-arrange="tidy"');
});

// 閉じた項目（正常系）
test("test_render_map_mindmap_when_collapsed", async () => {
  // 準備
  const { renderMapMindmap } = await loadParts();
  const args = await mindmapArgs({ collapsed: ["体制"] });
  // 実行
  const part = renderMapMindmap(args);
  // 検証
  const toggle = outerHtml({
    html: part.html,
    needle: 'data-mindmap-toggle="体制"',
  });
  expect(toggle).toContain('aria-expanded="false"');
  expect(toggle).toContain('aria-label="体制の子孫 3 件を開く"');
  const count = outerHtml({
    html: innerHtml({ html: part.html, needle: 'data-node="体制"' }),
    needle: 'class="map-mindmap-count"',
  });
  expect(count).toContain('aria-hidden="true"');
  expect(plainText(count)).toBe("3");
  expect(part.html).not.toContain('data-node="人手が足りない"');
});

// 選んだ項目の道筋と子孫を残す（正常系）
test("test_render_map_mindmap_when_selected", async () => {
  // 準備
  const { renderMapMindmap } = await loadParts();
  const args = await mindmapArgs({ selected: "体制" });
  // 実行
  const part = renderMapMindmap(args);
  // 検証
  const item = (key: string) =>
    findTag({ html: part.html, needle: `data-node="${key}"` });
  expect(item("体制")).toContain("data-selected");
  expect(innerHtml({ html: part.html, needle: 'data-node="体制"' })).toContain(
    'aria-label="体制（選択中）"',
  );
  expect(item("root")).not.toContain("map-dim");
  expect(item("人手が足りない")).not.toContain("map-dim");
  expect(item("a1")).toContain("map-dim");
  expect(
    findTag({ html: part.html, needle: 'data-branch="root-&gt;a1"' }),
  ).toContain("map-dim");
});

// ヒントがオフなら説明のマーカーを作らず、注記の持ち主の id だけを残す（正常系）
test("test_render_map_mindmap_when_hints_off", async () => {
  // 準備
  const { renderMapMindmap } = await loadParts();
  const args = await mindmapArgs({
    hints: false,
    annotations: { a1: [{ number: 1, html: "注記の本文" }] },
  });
  // 実行
  const part = renderMapMindmap(args);
  // 検証
  expect(part.html).not.toContain("mdmark-diagram-info");
  expect(part.tips).not.toContain('role="tooltip"');
  expect(innerHtml({ html: part.html, needle: 'data-node="a1"' })).toMatch(
    /<span class="mdmark-diagram-node-hit"[^>]*id="mdmark-note-owner-1-a1"/,
  );
});

// 名前の用語を押せる要素の中に入れない（正常系）
test("test_render_map_mindmap_when_terms", async () => {
  // 準備
  const { renderMapMindmap } = await loadParts();
  const args = await mindmapArgs({ terms: { 体制: "意味" } });
  // 実行
  const part = renderMapMindmap(args);
  // 検証
  const inner = innerHtml({ html: part.html, needle: 'data-node="体制"' });
  expect(inner).toMatch(
    /class="mdmark-diagram-node-name"[^>]*>[\s\S]*?class="mdmark-term"/,
  );
  expect(inner).not.toMatch(
    /<span class="mdmark-diagram-node-hit"[^>]*>[^<]*<span class="mdmark-term"/,
  );
});

/** 部品『mapの軸と格子の配置の図』の引数 */
const axisGridArgs = async ({
  kind: kindOption,
  collapsed: collapsedOption,
  entered,
  selected,
  source,
  titleLines,
}: {
  kind?: "gantt" | "timeline" | "gitGraph" | "journey" | "block";
  collapsed?: string[];
  entered?: string;
  selected?: { kind: "item" | "branch" | "actor"; key: string };
  source?: string;
  titleLines?: Record<string, 1 | 2>;
} = {}) => {
  const samples = await import("../../helpers/map.ts");
  const { parseAxisGrid } = await import("../../../../src/map/axis-grid.ts");
  const { layoutAxisGrid } = await import(
    "../../../../src/map/axis-grid-layout.ts"
  );
  const kind = kindOption ?? "gantt";
  const sources = {
    gantt: samples.GANTT,
    timeline: samples.TIMELINE,
    gitGraph: samples.GIT_GRAPH,
    journey: samples.JOURNEY,
    block: samples.BLOCK,
  };
  const grid = parseAxisGrid({ kind, source: source ?? sources[kind] });
  const collapsed = collapsedOption ?? [];
  const layout = layoutAxisGrid({
    grid,
    entered,
    collapsed: new Set(collapsed),
    today: "2026-11-12",
    selected,
    ...(titleLines === undefined ? {} : { titleLines }),
  });
  return {
    grid,
    layout,
    filled: new Set<string>(),
    colors: {},
    collapsed,
    entered,
    selected,
    focus: undefined,
    notes: {},
    annotations: {},
    hints: undefined,
    id: "map-1",
    terms: undefined,
  };
};

/** 項目の開始タグ */
const axisItems = (html: string) =>
  matches({
    text: html,
    pattern: /<div class="[^"]*map-axis-item[^"]*"[^>]*>/g,
  });

// 5 種類の項目と押せる要素（正常系）
test("test_render_map_axis_grid", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const kinds = ["gantt", "timeline", "gitGraph", "journey", "block"] as const;
  // 実行
  const parts = await Promise.all(
    kinds.map(async (kind) => renderMapAxisGrid(await axisGridArgs({ kind }))),
  );
  // 検証
  expect(parts.map((part) => axisItems(part.html).length)).toEqual([
    8, 15, 10, 7, 7,
  ]);
  for (const part of parts) {
    expect(part.html).toMatch(
      /<div class="[^"]*map-axis-item[^"]*"[^>]*><span class="mdmark-diagram-node-hit" role="button" tabindex="0"/,
    );
  }
  const git = parts[2]?.html ?? "";
  const branches = matches({
    text: git,
    pattern: /<button[^>]*data-map-branch="[^"]*"[^>]*>/g,
  });
  expect(branches).toHaveLength(3);
  for (const tag of branches) expect(tag).toContain('aria-pressed="false"');
  expect(
    findTag({ html: parts[0]?.html ?? "", needle: 'class="map-axis-today"' }),
  ).toContain('aria-hidden="true"');
});

// 閉じた section（正常系）
test("test_render_map_axis_grid_when_collapsed", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  // 実行
  const gantt = renderMapAxisGrid(await axisGridArgs({ collapsed: ["開発"] }));
  const block = renderMapAxisGrid(
    await axisGridArgs({ kind: "block", collapsed: ["core"] }),
  );
  // 検証
  const head = outerHtml({ html: gantt.html, needle: 'data-section="開発"' });
  expect(plainText(head)).toBe("開発（タスク 2 件）");
  const bar = outerHtml({ html: gantt.html, needle: 'data-node="開発"' });
  expect(bar).toContain('aria-label="開発（タスク 2 件）"');
  expect(plainText(bar)).toBe("");
  expect(plainText(block.html).replace(/\s+/g, "")).toContain(
    "core（ブロック2件）",
  );
  expect(
    findTag({ html: gantt.html, needle: 'data-map-section-toggle="開発"' }),
  ).toContain('aria-expanded="false"');
  expect(
    findTag({ html: block.html, needle: 'data-map-section-toggle="core"' }),
  ).toContain('aria-expanded="false"');
});

// 中へ入ったときの道筋（正常系）
test("test_render_map_axis_grid_when_entered", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  // 実行
  const part = renderMapAxisGrid(await axisGridArgs({ entered: "s3" }));
  // 検証
  const trail = outerHtml({
    html: part.html,
    needle: 'class="map-axis-trail"',
  });
  expect(trail).toContain('aria-label="全体からの道筋"');
  expect(plainText(trail).replace(/\s+/g, " ")).toContain("全体 › 準備");
});

// 選んだもののつながりを残す（正常系）
test("test_render_map_axis_grid_when_selected", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const kept = (html: string) =>
    axisItems(html).filter((tag) => !tag.includes("map-dim")).length;
  // 実行
  const gantt = renderMapAxisGrid(
    await axisGridArgs({ selected: { kind: "item", key: "des" } }),
  );
  const git = renderMapAxisGrid(
    await axisGridArgs({
      kind: "gitGraph",
      selected: { kind: "branch", key: "feat" },
    }),
  );
  const journey = renderMapAxisGrid(
    await axisGridArgs({
      kind: "journey",
      selected: { kind: "actor", key: "AI" },
    }),
  );
  // 検証
  expect(kept(gantt.html)).toBe(3);
  for (const key of ["req", "des", "imp"]) {
    expect(
      findTag({ html: gantt.html, needle: `data-node="${key}"` }),
    ).not.toContain("map-dim");
  }
  expect(kept(git.html)).toBe(2);
  expect(kept(journey.html)).toBe(3);
  expect(innerHtml({ html: gantt.html, needle: 'data-node="des"' })).toContain(
    'aria-label="設計する（選択中）"',
  );
});

// 全角と半角（正常系）
test("test_map_class_text_width", async () => {
  // 準備
  const { mapClassTextWidth, MAP_CLASS } = await loadParts();
  // 実行
  const width = mapClassTextWidth("検索(a)");
  // 検証
  expect(width).toBeCloseTo(MAP_CLASS.charWide * 2 + MAP_CLASS.charNarrow * 3);
});

// 収まる行と折り返す行（正常系）
test("test_map_class_member_lines", async () => {
  // 準備
  const { mapClassMemberLines } = await loadParts();
  // 実行
  const short = mapClassMemberLines({ text: "数: int", width: 220 });
  const long = mapClassMemberLines({
    text: "検索(絞り込み条件, 期間, 件数, 詳細度, 件数のみ) dict",
    width: 220,
  });
  // 検証
  expect(short).toBe(1);
  expect(long).toBeGreaterThanOrEqual(2);
});

// 折り返した行の高さ（正常系）
test("test_map_class_node_size", async () => {
  // 準備
  const { mapClassNodeSize, MAP_CLASS } = await loadParts();
  // 実行
  const wrapped = mapClassNodeSize({
    width: 220,
    lines: [1, 3],
    collapsed: false,
  });
  const plain = mapClassNodeSize({
    width: 220,
    lines: [1, 1],
    collapsed: false,
  });
  const closed = mapClassNodeSize({
    width: 220,
    lines: [1, 3],
    collapsed: true,
  });
  // 検証
  expect(plain.h).toBe(
    MAP_CLASS.head + MAP_CLASS.row * 2 + MAP_CLASS.divider * 2 + MAP_CLASS.foot,
  );
  expect(wrapped.h - plain.h).toBe(MAP_CLASS.line * 2);
  expect(wrapped.w).toBe(220);
  expect(plain.w).toBe(220);
  expect(closed.h).toBe(MAP_CLASS.head);
});

/** 矩形どうしが重なるか */
const overlapsRect = ({
  a,
  b,
}: {
  a: { x: number; y: number; w: number; h: number };
  b: { x: number; y: number; w: number; h: number };
}): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// ラベルがノードとタイトルを避ける（正常系）
test("test_render_map_class_ends_when_label_near_nodes", async () => {
  // 準備
  const { renderMapClassEnds, MAP_ER } = await loadParts();
  const { MAP_LAYOUT } = await loadLayout();
  const node = ({
    id,
    rect,
  }: {
    id: string;
    rect: { x: number; y: number; w: number; h: number };
  }) => ({
    id,
    ...rect,
    lines: [id],
    faded: false,
    ancestors: [],
  });
  // 縦の区間（x=132、y=100〜300）の左にクラス、右上にノート、中ほどの高さにグループのタイトルの行
  const nodes = [
    node({ id: "左", rect: { x: 0, y: 0, w: 128, h: 400 } }),
    node({ id: "note_1", rect: { x: 136, y: 60, w: 200, h: 120 } }),
    node({ id: "右", rect: { x: 164, y: 280, w: 120, h: 60 } }),
  ];
  const groups = [
    {
      id: "変換",
      title: "変換",
      ancestors: [],
      collapsed: false,
      faded: false,
      titleHeight: MAP_LAYOUT.groupTitle,
      x: 136,
      y: 196,
      w: 300,
      h: 200,
    },
  ];
  const layout = {
    width: 500,
    height: 420,
    nodes,
    groups,
    wires: [
      {
        id: "r1",
        from: "左",
        to: "右",
        label: "応答の変換",
        merged: undefined,
        points: [
          [128, 100],
          [132, 100],
          [132, 300],
          [164, 300],
        ] satisfies Array<[number, number]>,
      },
    ],
  };
  // 実行
  const svg = renderMapClassEnds({
    layout,
    ends: [],
    labels: { r1: "応答の変換" },
    dim: new Set(),
  });
  // 検証
  const text =
    /<text class="map-class-label"[^>]*x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)"/.exec(
      svg,
    );
  expect(text).not.toBeNull();
  const x = Number(text?.[1]);
  const y = Number(text?.[2]);
  const anchor = text?.[3];
  const w = "応答の変換".length * MAP_ER.labelChar;
  const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const rect = { x: left, y: y - MAP_ER.labelLine + 4, w, h: MAP_ER.labelLine };
  for (const item of nodes)
    expect(overlapsRect({ a: rect, b: item })).toBe(false);
  const title = { x: 136, y: 196, w: 300, h: MAP_LAYOUT.groupTitle };
  expect(overlapsRect({ a: rect, b: title })).toBe(false);
  // 線のいずれかの区間の周り（区間から 1 文字の幅と 1 行の高さの内側）にある
  const near = Math.abs(left - 132) <= w + MAP_ER.labelChar;
  expect(near).toBe(true);
});

/** 縦横の折れ線のどれかの区間が、矩形の内側（辺を除く）を通るか（区間を 20 等分した点で確かめる） */
const polylineEntersRect = ({
  points,
  rect,
}: {
  points: Array<[number, number]>;
  rect: { x: number; y: number; w: number; h: number };
}): boolean => {
  const inside = ({ x, y }: { x: number; y: number }) =>
    x > rect.x && x < rect.x + rect.w && y > rect.y && y < rect.y + rect.h;
  return points.slice(1).some((...[point, k]) => {
    const previous: [number, number] = defined(points[k]);
    for (let step = 0; step <= 20; step += 1) {
      const x = previous[0] + ((point[0] - previous[0]) * step) / 20;
      const y = previous[1] + ((point[1] - previous[1]) * step) / 20;
      if (inside({ x, y })) return true;
    }
    return false;
  });
};

// 経路の辺のまま付け替え、ほかのテーブルを横切らない（正常系）
test("test_rewire_map_er_when_near_side", async () => {
  // 準備
  const { parseErDiagram, erToFlowchart, erOverrides, erPartRelations } =
    await import("../../../../src/map/er.ts");
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { rewireMapEr } = await loadParts();
  const { ER, ER_DATA } = await import("../../helpers/map.ts");
  const er = parseErDiagram(ER);
  const { parseMapData } = await import("../../../../src/map/data.ts");
  const { groups } = parseMapData(ER_DATA).data;
  const tables = er.tables.map((table) => ({
    name: table.name,
    columns: table.columns,
  }));
  // 実行
  const placed = layoutMap({
    chart: erToFlowchart({ er, groups }),
    view: { collapsed: [] },
    options: {
      overrides: erOverrides({
        er,
        collapsed: new Set(),
        measureText: estimateTextWidth,
      }).overrides,
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  const wires = rewireMapEr({
    layout: placed,
    tables,
    relations: erPartRelations(er),
    collapsed: [],
  });
  // 検証（「注文」→「明細」の端の辺）
  const nodeOf = (id: string) => {
    const node = placed.nodes.find((item) => item.id === id);
    if (!node) throw new Error(`${id} の表がありません`);
    return node;
  };
  const order = nodeOf("注文");
  const detail = nodeOf("明細");
  const wire = wires.find((item) => item.from === "注文" && item.to === "明細");
  const first = wire?.points[0];
  const last = wire?.points.at(-1);
  expect(first?.[0]).toBe(order.x);
  expect(last?.[0]).toBe(detail.x + detail.w);
  // 検証（どの線の区間も両端以外のテーブルの矩形に入らない）
  for (const item of wires) {
    for (const node of placed.nodes) {
      if (node.id === item.from || node.id === item.to) continue;
      expect(
        polylineEntersRect({ points: item.points, rect: node }),
        `${item.id} が ${node.id} を横切る`,
      ).toBe(false);
    }
  }
});

// 計画した変更（正常系）
test("test_render_map_flow_when_changes", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html } = renderMapFlow({
    ...(await flowArgs()),
    changes: {
      user: "added",
      "user->mount": "added",
      mount: "changed",
      frame: "removed",
      "mount->marker": "removed",
    },
  });
  // 検証
  const user = outerHtml({ html, needle: 'data-node="user"' });
  expect(findTag({ html: user, needle: 'data-node="user"' })).toContain(
    "map-change-added",
  );
  const badge = findTag({ html: user, needle: "mdmark-map-change" });
  expect(badge).toContain('data-change="added"');
  expect(badge).toContain('aria-hidden="true"');
  expect(
    plainText(innerHtml({ html: user, needle: "mdmark-map-change" })),
  ).toBe("追加");
  expect(findTag({ html: user, needle: "mdmark-diagram-node-hit" })).toMatch(
    /aria-label="利用側のページ、追加"/,
  );
  expect(
    findTag({
      html: outerHtml({ html, needle: 'data-node="mount"' }),
      needle: 'data-node="mount"',
    }),
  ).toContain("map-change-changed");
  expect(
    findTag({
      html: outerHtml({ html, needle: 'data-node="frame"' }),
      needle: 'data-node="frame"',
    }),
  ).toContain("map-change-removed");
  const wires = findTags({ html, needle: 'class="mdmark-diagram-wire' }).filter(
    (tag) => tag.includes('data-wire="mount-&gt;marker"'),
  );
  expect(wires.length).toBeGreaterThan(0);
  for (const wire of wires) expect(wire).toContain("map-change-removed");
  expect(outerHtml({ html, needle: 'data-node="data"' })).not.toContain(
    "mdmark-map-change",
  );
});

/** Mermaid から部品『mapの構成図』の引数を作る（`styles` を持つ） */
const mermaidFlowArgs = async (source: string) => {
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const chart = parseFlowchart(source);
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  const wireIds = chart.edges.map((edge) => edge.id);
  const wires = Object.fromEntries(
    Object.entries(chart.styles.wires).map(([index, style]) => [
      wireIds[Number(index)] ?? "",
      style,
    ]),
  );
  return {
    layout,
    kinds: CONFIG.kinds,
    lines: CONFIG.lines,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    styles: { ...chart.styles, wires },
  };
};

/** 部品設計『mapの構成図』の状態 Styled の Mermaid */
const STYLED = [
  "flowchart LR",
  "  A[要望を受ける] --> B{対応するか}",
  "  B -->|する| C[計画へ記載する]",
  "  B -->|しない| D[理由を返却する]",
  "  B -->|保留| E[後で決める]",
  "  style A fill:#f9f,stroke:#c3c",
  "  classDef warn fill:#ffe08a,stroke:#b8860b",
  "  class D warn",
  "  E:::warn",
  "  linkStyle 1 stroke:#d33",
].join("\n");

/** ノードの開きのタグ */
const nodeTag = ({ html, id }: { html: string; id: string }) =>
  matches({
    text: html,
    pattern: new RegExp(`<div class="[^"]*"[^>]*data-node="${id}"[^>]*>`),
  })[0] ?? "";

// style・classDef・linkStyle の色をノードと線に適用し、文字の色をコントラストで決める（正常系）
test("test_render_map_flow_when_styles", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await mermaidFlowArgs(STYLED);
  // 実行
  const { html } = renderMapFlow(args);
  const changed = renderMapFlow({
    ...args,
    changes: { D: "changed" },
  }).html;
  // 検証
  expect(nodeTag({ html, id: "A" })).toContain("--map-node-fill: #f9f");
  expect(nodeTag({ html, id: "A" })).toContain("--map-node-stroke: #c3c");
  expect(nodeTag({ html, id: "A" })).toContain("--map-node-text: #000000");
  for (const id of ["D", "E"]) {
    expect(nodeTag({ html, id })).toContain("--map-node-fill: #ffe08a");
    expect(nodeTag({ html, id })).toContain("--map-node-text: #000000");
  }
  expect(html).toMatch(
    /data-wire="B-&gt;C"[^>]*stroke: #d33|stroke: #d33[^>]*data-wire="B-&gt;C"/,
  );
  const changedD = nodeTag({ html: changed, id: "D" });
  expect(changedD).toContain("--map-node-fill: #ffe08a");
  expect(changedD).not.toContain("--map-node-stroke");
});

// 線の端の丸・×と、見えない線を描く（正常系）
test("test_render_map_flow_when_wire_ends", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const source = ["flowchart LR", "  A --o B", "  A --x C", "  H ~~~ I"].join(
    "\n",
  );
  const args = await mermaidFlowArgs(source);
  // 実行
  const { html } = renderMapFlow(args);
  // 検証
  expect(html).toMatch(/data-wire="A-&gt;B"[^>]*marker-end="url\([^)]*circle/);
  expect(html).toMatch(/data-wire="A-&gt;C"[^>]*marker-end="url\([^)]*cross/);
  expect(html).not.toContain('data-wire="H-&gt;I"');
});

/** Mermaid の flowchart から、部品『mapの構成図』の引数を作る（色を指定したノードを持たない） */
const plainFlowArgs = async (source: string) => {
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const chart = parseFlowchart(source);
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  return {
    layout,
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
  };
};

/** 1 つのノードから同じ長さの 3 本の線が出る図（部品設計の状態 PacketVariety） */
const VARIETY = `flowchart LR
  hub[hub] --> a[A]
  hub --> b[B]
  hub --> c[C]`;

// 印を線のラベルとノードの下に描く（正常系）
test("test_render_map_flow_when_packet_layer", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await plainFlowArgs(VARIETY);
  // 実行
  const { html } = renderMapFlow({
    ...args,
    selected: ["hub"],
    packets: ["hub->a", "hub->b", "hub->c"].map((wire) => ({
      wire,
      direction: "forward" as const,
      color: undefined,
      shape: undefined,
    })),
  });
  // 検証: 重なりは線 → 印 → ノード → 線のラベル
  const wiresAt = html.indexOf("mdmark-diagram-wire");
  const packetsAt = html.indexOf('class="map-packets"');
  const nodeAt = html.indexOf('class="mdmark-diagram-node');
  expect(wiresAt).toBeGreaterThanOrEqual(0);
  expect(packetsAt).toBeGreaterThan(wiresAt);
  expect(nodeAt).toBeGreaterThan(packetsAt);
  const shapes = ["hub->a", "hub->b", "hub->c"].map(
    (wire) =>
      /data-shape="([^"]+)"/.exec(packetsOf({ html, wire })[0] ?? "")?.[1],
  );
  expect(shapes).toEqual(["circle", "square", "diamond"]);
  for (const wire of ["hub->a", "hub->b", "hub->c"]) {
    expect(packetsOf({ html, wire })[0]).toContain('data-fill="tinted"');
  }
  expect(html).toContain('data-packet-palette="accent"');
});

// 線より長いラベルを線の横に置く（正常系）
test("test_render_map_flow_when_long_label", async () => {
  // 準備: 横の線と縦の線に線より長いラベル、短いラベルの線も 1 本
  const { renderMapFlow } = await loadParts();
  const horizontal = await plainFlowArgs(`flowchart LR
  a[入力] -->|設定ファイルと索引を読み込んで検査する| b[点検]
  b -->|結果| c[出力]`);
  const vertical = await plainFlowArgs(`flowchart TB
  a[文書] -->|Markdown の本文と補足を読み取る| b[配置]`);
  // 実行
  const across = renderMapFlow(horizontal).html;
  const down = renderMapFlow(vertical).html;
  // 検証
  const labelOf = ({ html, wire }: { html: string; wire: string }) =>
    findTags({ html, needle: "mdmark-diagram-label" }).find((tag) =>
      tag.includes(`data-wire="${wire.replace(/>/g, "&gt;")}"`),
    ) ?? "";
  // 左右に並べる図は、段の間がラベルの幅まで広がるため、線の上に重ねる
  const wide = labelOf({ html: across, wire: "a->b" });
  expect(wide).not.toBe("");
  expect(wide).not.toContain("data-beside");
  expect(labelOf({ html: across, wire: "b->c" })).not.toContain("data-beside");
  expect(labelOf({ html: down, wire: "a->b" })).toContain("data-beside");
});

// ドラッグを受け持つ要素（正常系）
test("test_render_map_flow_when_drag_owner", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await flowArgs();
  // 実行
  const { html } = renderMapFlow({
    ...args,
    links: { mount: "https://example.com/spec" },
  });
  // 検証
  for (const name of [
    "mdmark-diagram-node-hit",
    "mdmark-diagram-node-link",
    "map-group-head",
    "map-group-bar",
    "map-group-resize",
    "map-wire-hit",
  ]) {
    const tags = findTags({ html, needle: name }).filter(
      (tag) => name !== "map-wire-hit" || tag.startsWith("<g "),
    );
    expect(tags.length, name).toBeGreaterThan(0);
    for (const tag of tags) expect(tag, name).toContain("data-drag-owner");
  }
  for (const tag of matches({
    text: html,
    pattern: /<div class="map-group[ "][^>]*>/g,
  })) {
    expect(tag).not.toContain("data-drag-owner");
  }
});

// 配置が決めた位置に線のラベルを描く（軸と格子の配置の図）（正常系）
test("test_render_map_axis_grid_when_wire_label", async () => {
  // 準備: ブロック図の、折り返したラベルを持つ線
  const { renderMapAxisGrid } = await loadParts();
  const { parseAxisGrid } = await import("../../../../src/map/axis-grid.ts");
  const { layoutAxisGrid } = await import(
    "../../../../src/map/axis-grid-layout.ts"
  );
  const base = await axisGridArgs({ kind: "block" });
  const grid = parseAxisGrid({
    kind: "block",
    source: `block-beta
  columns 3
  a["入力"] space b["点検"]
  a -- "読み込む" --> b`,
  });
  const placed = layoutAxisGrid({
    grid,
    entered: undefined,
    collapsed: new Set(),
    today: "2026-11-12",
    selected: undefined,
  });
  const label = { text: "設定ファイルと\n索引を読み込む", x: 274, y: 18 };
  const layout = {
    ...placed,
    links: placed.links.map((wire) => ({ ...wire, label })),
  };
  // 実行
  const { html } = renderMapAxisGrid({ ...base, grid, layout });
  // 検証
  const [tag = "", ...others] = findTags({
    html,
    needle: "map-axis-wire-label",
  });
  expect(others).toEqual([]);
  expect(tag).toContain("left:274px;top:18px");
  expect(innerHtml({ html, needle: "map-axis-wire-label" })).toBe(label.text);
});

// メッセージの印の見た目（正常系）
test("test_render_map_sequence_when_packet_style", async () => {
  // 準備: node が送るメッセージ 3 通、node を選ぶ
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(`sequenceDiagram
  participant node as 送り手
  participant am as 受け手
  node->>am: 1 通目
  node->>am: 2 通目
  node->>am: 3 通目`);
  const rows = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
  });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    collapsed: [],
    entered: undefined,
    selected: ["node"],
    focus: undefined,
    packetStyle: { fill: "ring", palette: "cool" },
  });
  // 検証
  const groups = matches({
    text: html,
    pattern: /<g [^>]*class="map-packet"[^>]*>/g,
  });
  const shapes = ["0", "1", "2"].map(
    (message) =>
      /data-shape="([^"]+)"/.exec(
        groups.find((tag) => tag.includes(`data-message="${message}"`)) ?? "",
      )?.[1],
  );
  expect(shapes).toEqual(["circle", "square", "diamond"]);
  for (const group of groups) expect(group).toContain('data-fill="ring"');
  expect(html).toContain('data-packet-palette="cool"');
});

/** スクリーンリーダー向けの名前と title 属性の値 */
const accessibleTexts = (html: string): string[] =>
  matches({ text: html, pattern: / (?:aria-label|title)="[^"]*"/g });

/** SVG の文字の行ごとの文字と、縦の位置（`tspan` を持たない文字は 1 行） */
const textLines = ({
  html,
  className,
}: {
  html: string;
  className: string;
}): Array<{ lines: string[]; bottom: number; x: number; anchor: string }> =>
  [
    ...html.matchAll(
      new RegExp(
        `<text class="${className}[^"]*"([^>]*)>([\\s\\S]*?)</text>`,
        "g",
      ),
    ),
  ].map(([, attributes = "", body = ""]) => {
    const value = (name: string) =>
      new RegExp(` ${name}="([^"]*)"`).exec(attributes)?.[1] ?? "";
    const spans = [
      ...body.matchAll(/<tspan[^>]* dy="([^"]*)"[^>]*>([^<]*)<\/tspan>/g),
    ];
    return {
      lines: spans.length === 0 ? [body] : spans.map((span) => span[2] ?? ""),
      bottom:
        Number(value("y")) +
        spans.reduce((...[sum, span]) => sum + Number(span[1]), 0),
      x: Number(value("x")),
      anchor: value("text-anchor"),
    };
  });

/** 行に分けた文字の矩形（最も長い行の幅と、行の数の高さ） */
const linesBox = ({
  text,
  lineTop,
}: {
  text: ReturnType<typeof textLines>[number];
  /** 最後の行の位置から、その行の下端までの距離 */
  lineTop: number;
}): Box => {
  const width = Math.max(...text.lines.map((line) => line.length)) * 12;
  const shift = { middle: width / 2, end: width }[text.anchor] ?? 0;
  const bottom = text.bottom + lineTop;
  return {
    left: text.x - shift,
    right: text.x - shift + width,
    top: bottom - text.lines.length * 16,
    bottom,
  };
};

// 改行を持つ名前・線のラベル・グループのタイトル（正常系）
test("test_render_map_flow_when_line_breaks", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const chart = parseFlowchart(
    [
      "flowchart LR",
      '  subgraph g["枠の一<br>枠の二"]',
      '    a["名前の一<br>名前の二"] -->|線の一<br>線の二| b[B]',
      "  end",
      '  subgraph h["閉の一<br>閉の二"]',
      "    c[C]",
      "  end",
      "  b --> c",
    ].join("\n"),
  );
  const layout = layoutMap({
    chart,
    view: { collapsed: ["h"] },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  // 実行
  const { html, tips } = renderMapFlow({
    layout,
    kinds: {},
    lines: {},
    notes: { a: "説明", g: "枠の説明", "a->b": "線の説明" },
    collapsed: ["h"],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
  });
  // 検証: 表示する文字
  const node = outerHtml({ html, needle: 'data-node="a"' });
  expect(innerHtml({ html: node, needle: "mdmark-diagram-node-name" })).toBe(
    "名前の一\n名前の二",
  );
  expect(innerHtml({ html, needle: "mdmark-diagram-label" })).toBe(
    "線の一\n線の二",
  );
  const group = outerHtml({ html, needle: 'data-group="g"' });
  expect(findTag({ html: group, needle: 'data-group="g"' })).toContain(
    "--map-group-title-height:48px",
  );
  expect(innerHtml({ html: group, needle: 'class="map-group-title' })).toBe(
    "枠の一\n枠の二",
  );
  const closed = outerHtml({ html, needle: 'data-group="h"' });
  expect(innerHtml({ html: closed, needle: 'class="map-group-title' })).toBe(
    "閉の一 閉の二",
  );
  // 検証: 1 行にする文字
  for (const text of accessibleTexts(html)) expect(text).not.toContain("\n");
  expect(tips).toContain("線の一 線の二");
  expect(tips).not.toContain("\n");
});

// 線の横に置く、改行を持つラベル（正常系）
test("test_render_map_flow_when_beside_label_lines", async () => {
  // 準備: 60px の横の線のラベルと、100px の横の線のラベル
  const { renderMapFlow } = await loadParts();
  const wire = ({
    id,
    label,
    right,
    y,
  }: {
    id: string;
    label: string;
    right: number;
    y: number;
  }) => ({
    id,
    from: "A",
    to: "B",
    label,
    merged: undefined,
    points: [
      [100, y],
      [right, y],
    ] satisfies Array<[number, number]>,
  });
  // 実行
  const { html } = renderMapFlow({
    layout: {
      width: 600,
      height: 240,
      nodes: [],
      groups: [],
      wires: [
        wire({ id: "long", label: "線より長い行\n短い行", right: 160, y: 100 }),
        wire({ id: "short", label: "短い一行\n短い二行", right: 200, y: 200 }),
      ],
    },
    kinds: {},
    lines: {},
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
  });
  // 検証
  const labels = findTags({ html, needle: "mdmark-diagram-label" });
  const long = labels.find((tag) => tag.includes('data-wire="long"')) ?? "";
  const short = labels.find((tag) => tag.includes('data-wire="short"')) ?? "";
  expect(long).toContain("data-beside");
  expect(long).toMatch(/top:\s*75\.75px/);
  expect(short).not.toBe("");
  expect(short).not.toContain("data-beside");
});

// 改行を持つ参加者・メッセージ・ノート・ブロック・区切り（正常系）
test("test_render_map_sequence_when_line_breaks", async () => {
  // 準備
  const { renderMapSequence, MAP_SEQ } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows, sequenceRowTops } = await loadRows();
  const sequence = parseSequence(
    [
      "sequenceDiagram",
      "  participant a as 名前の一<br>名前の二",
      "  participant b as API",
      "  a->>+b: 送る",
      "  a->>b: 文の一<br>文の二",
      "  Note over a,b: 注の一<br>注の二",
      "  alt 条件の一<br>条件の二",
      "    b-->>-a: 返却する",
      "  else 別の一<br>別の二",
      "    b->>a: 断る",
      "  end",
    ].join("\n"),
  );
  const { rows, participants, headRows } = sequenceRows({
    sequence,
    view: { order: ["a", "b"], collapsed: [], entered: undefined },
  });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows,
    participants,
    headRows,
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
  });
  // 検証: 表示する文字
  expect(headRows).toBe(1);
  const textOf = (needle: string) => plainText(innerHtml({ html, needle }));
  expect(textOf("mdmark-diagram-node-name")).toBe("名前の一\n名前の二");
  expect(html).toContain("文の一\n文の二");
  expect(textOf('class="map-seq-note')).toBe("注の一\n注の二");
  expect(textOf('class="map-seq-fragment-title')).toContain(
    "条件の一\n条件の二",
  );
  expect(textOf('class="map-seq-section-label')).toBe("[別の一\n別の二]");
  for (const name of [
    "map-seq-note",
    "map-seq-fragment-tab",
    "map-seq-section-label",
  ])
    expect(findTag({ html, needle: `class="${name}` })).toContain(
      "is-multiline",
    );
  for (const text of accessibleTexts(html)) expect(text).not.toContain("\n");
  // 検証: 行の位置
  const tops = sequenceRowTops({
    sequence,
    rows,
    firstY: MAP_SEQ.firstY + 18,
    rowH: MAP_SEQ.rowH,
    noteLinesOf: () => 2,
  });
  const topOf = (kind: string) =>
    tops.filter((...[, index]) => rows[index]?.kind === kind);
  const wires = findTags({ html, needle: "mdmark-diagram-wire" }).flatMap(
    (tag) => {
      const y = / d="M[-\d.]+ ([-\d.]+)H/.exec(tag)?.[1];
      return y === undefined ? [] : [Number(y)];
    },
  );
  expect(topOf("message")[0]).toBe(134);
  expect(wires).toEqual(topOf("message"));
  const numberOf = ({ tag, name }: { tag: string; name: string }) =>
    Number(new RegExp(` ${name}="([-\\d.]+)"`).exec(tag)?.[1]);
  const frame = findTag({ html, needle: 'class="map-seq-fragment' });
  expect(numberOf({ tag: frame, name: "y" })).toBe(
    (topOf("fragment")[0] ?? Number.NaN) - 30,
  );
  const activation = findTag({ html, needle: "map-seq-activation" });
  expect(numberOf({ tag: activation, name: "y" })).toBe(topOf("message")[0]);
  expect(numberOf({ tag: activation, name: "height" })).toBe(
    (topOf("message")[2] ?? Number.NaN) - (topOf("message")[0] ?? Number.NaN),
  );
});

// 測った行の数（正常系）
test("test_render_map_sequence_when_text_lines", async () => {
  // 準備
  const { renderMapSequence } = await loadParts();
  const { parseSequence } = await loadSequence();
  const { sequenceRows } = await loadRows();
  const sequence = parseSequence(
    "sequenceDiagram\n  a->>b: 送る\n  Note over a,b: 短い注\n  a->>b: 返す\n  Note over a,b: 注の一<br>注の二\n",
  );
  const { rows, participants, headRows } = sequenceRows({
    sequence,
    view: { order: ["a", "b"], collapsed: [], entered: undefined },
  });
  // 実行
  const { html } = renderMapSequence({
    sequence,
    rows,
    participants,
    headRows,
    textLines: { participants: {}, notes: { 0: 3 } },
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
  });
  // 検証
  const [first = "", second = ""] = findTags({
    html,
    needle: 'class="map-seq-note',
  });
  expect(first).toContain("is-multiline");
  expect(first).toContain('data-wrap-key="note:0"');
  expect(first).toContain('data-wrap-lines="3"');
  expect(second).toContain("is-multiline");
  expect(second).not.toContain("data-wrap-key");
});

// 名前の行が 2 行のテーブル（正常系）
test("test_rewire_map_er_when_heads", async () => {
  // 準備
  const { rewireMapEr } = await loadParts();
  const table = (id: string) => ({ name: id, columns: [{ name: "id" }] });
  // 実行
  const wires = rewireMapEr({
    layout: {
      width: 600,
      height: 240,
      nodes: [
        { ...erNode({ id: "A", x: 0, y: 40 }), h: 88 },
        { ...erNode({ id: "B", x: 400, y: 40 }), h: 88 },
      ],
      groups: [],
      wires: [
        erWire({
          id: "r1",
          from: "A",
          to: "B",
          points: [
            [100, 84],
            [400, 84],
          ],
        }),
      ],
    },
    tables: [table("A"), table("B")],
    relations: [
      {
        ...erRelation({ id: "r1", from: "A", to: "B" }),
        fromColumn: "id",
        toColumn: "id",
      },
    ],
    collapsed: [],
    heads: { A: 54 },
  });
  // 検証: heads を持たない B は 1 行の名前の高さ
  expect(wires[0]?.points[0]?.[1]).toBe(40 + 54 + 14);
  expect(wires[0]?.points.at(-1)?.[1]).toBe(40 + 36 + 14);
});

// 改行を持つ関連のラベル（正常系）
test("test_render_map_er_marks_when_label_lines", async () => {
  // 準備: 同じ横の区間に重なる 2 本の関連
  const { renderMapErMarks } = await loadParts();
  const wire = (id: string) =>
    erWire({
      id,
      from: "A",
      to: "B",
      points: [
        [100, 20],
        [120, 20],
        [120, 120],
        [480, 120],
        [480, 20],
        [500, 20],
      ],
    });
  const relation = (id: string) => ({
    ...erRelation({ id, from: "A", to: "B" }),
    label: "関連の一\n関連の二",
  });
  // 実行
  const svg = renderMapErMarks({
    layout: {
      width: 600,
      height: 240,
      nodes: [],
      groups: [],
      wires: [wire("r1"), wire("r2")],
    },
    relations: [relation("r1"), relation("r2")],
    dim: new Set(),
  });
  // 検証
  const texts = textLines({ html: svg, className: "map-er-label" });
  expect(texts.map((text) => text.lines)).toEqual([
    ["関連の一", "関連の二"],
    ["関連の一", "関連の二"],
  ]);
  const boxes = texts.map((text) => linesBox({ text, lineTop: 0 }));
  expect(
    apart({
      a: defined(boxes[0]) satisfies Box,
      b: defined(boxes[1]) satisfies Box,
    }),
  ).toBe(true);
});

// 名前に改行を持つテーブル（正常系）
test("test_render_map_er_when_name_line_breaks", async () => {
  // 準備
  const { renderMapEr } = await loadParts();
  // 実行
  const part = renderMapEr({
    ...(await orderTable(false)),
    name: "表の一<br>表の二",
    head: 54,
  });
  // 検証
  expect(findTag({ html: part.columns, needle: "map-er-columns" })).toContain(
    "top:54px",
  );
  expect(part.toggle).toContain('aria-label="表の一 表の二の列を閉じる"');
  expect(part.toggle).toContain('data-node-toggle="表の一&lt;br&gt;表の二"');
});

// 用語と改行を持つテーブルの名前（正常系）
test("test_render_map_er_diagram_when_name_has_term_and_line_break", async () => {
  // 準備: 用語の後ろで改行する名前と、改行を持たない名前
  const { renderMapErDiagram } = await loadParts();
  const { relations, tables, layout } = await erArgs([]);
  const nodes = layout.nodes.map((node) =>
    node.id === "注文" ? { ...node, label: "注文の一\n注文の二" } : node,
  );
  // 実行
  const part = renderMapErDiagram({
    layout: { ...layout, nodes },
    kinds: {},
    lines: {},
    terms: { 注文: "意味" },
    collapsed: [],
    entered: undefined,
    selected: [],
    focus: undefined,
    packets: [],
    dragging: undefined,
    id: "er",
    tables,
    heads: { 注文: 54 },
    nameLines: { 注文: 2 },
    relations,
    fanouts: [],
  });
  // 検証
  const order = findTag({ html: part.html, needle: 'data-node="注文"' });
  expect(order).toContain("map-multiline-name");
  expect(order).toContain("--map-name-row:54px");
  expect(part.html).toContain('class="mdmark-term"');
  expect(
    findTag({ html: part.html, needle: 'data-node="顧客"' }),
  ).not.toContain("map-multiline-name");
});

// 改行を持つ名前とメンバー（正常系）
test("test_render_map_class_members_when_line_breaks", async () => {
  // 準備
  const { renderMapClassMembers } = await loadParts();
  const name = "属性の一<br>属性の二";
  // 実行
  const part = renderMapClassMembers({
    node: {
      id: "名前の一<br>名前の二",
      annotation: undefined,
      head: 54,
      nameWidth: 128,
      nameLines: 2,
      members: [
        {
          visibility: "+",
          name,
          text: "属性の一\n属性の二",
          method: false,
          isStatic: false,
          isAbstract: false,
          lines: 2,
        },
      ],
    },
    notes: { [name]: "説明" },
    collapsed: false,
  });
  // 検証
  expect(
    findTag({ html: part.members, needle: "map-class-members" }),
  ).toContain("top:54px");
  expect(innerHtml({ html: part.members, needle: "map-class-text" })).toBe(
    "属性の一\n属性の二",
  );
  expect(part.members).toContain('data-member="属性の一&lt;br&gt;属性の二"');
  const names = accessibleTexts(`${part.toggle}${part.members}`);
  expect(names).toEqual(
    expect.arrayContaining([
      ' aria-label="名前の一 名前の二のメンバーを閉じる"',
      ' aria-label="属性の一 属性の二の説明"',
    ]),
  );
});

// 改行を持つ関係のラベル（正常系）
test("test_render_map_class_ends_when_label_lines", async () => {
  // 準備: 横の区間の上のノードとの間が、1 行のラベルは入り 2 行のラベルは入らない高さ
  const { renderMapClassEnds } = await loadParts();
  const nodes = [
    { ...erNode({ id: "A", x: 0, y: 100 }) },
    { ...erNode({ id: "B", x: 500, y: 100 }) },
    { ...erNode({ id: "C", x: 120, y: 60 }), w: 360, h: 38 },
  ];
  // 実行
  const svg = renderMapClassEnds({
    layout: {
      width: 600,
      height: 240,
      nodes,
      groups: [],
      wires: [
        erWire({
          id: "r1",
          from: "A",
          to: "B",
          points: [
            [100, 120],
            [500, 120],
          ],
        }),
      ],
    },
    ends: [],
    labels: { r1: "関係の一\n関係の二" },
    dim: new Set(),
  });
  // 検証
  const texts = textLines({ html: svg, className: "map-class-label" });
  expect(texts.map((text) => text.lines)).toEqual([["関係の一", "関係の二"]]);
  const label = linesBox({
    text: defined(texts[0]) satisfies (typeof texts)[number],
    lineTop: 4,
  });
  for (const { x, y, w, h } of nodes)
    expect(
      apart({
        a: label,
        b: { left: x, right: x + w, top: y, bottom: y + h },
      }),
    ).toBe(true);
});

// 改行を持つ手順のタイトル（正常系）
test("test_render_map_band_when_title_line_breaks", async () => {
  // 準備
  const { renderMapBand } = await loadParts();
  // 実行
  const html = renderMapBand({
    mode: "walkthrough",
    total: 1,
    index: 0,
    titles: ["手順の一\n手順の二"],
    title: "手順の一\n手順の二",
    text: "説明の一\n説明の二",
    playing: false,
    label: "案内",
  });
  // 検証
  expect(innerHtml({ html, needle: "map-band-title" })).toBe(
    "手順の一 手順の二",
  );
  expect(findTag({ html, needle: "map-band-seg" })).toContain(
    'title="1. 手順の一 手順の二"',
  );
  expect(findTag({ html, needle: "aria-valuetext" })).toContain(
    'aria-valuetext="手順 1/1 手順の一 手順の二"',
  );
  expect(innerHtml({ html, needle: "map-band-text" })).toBe(
    "説明の一\n説明の二",
  );
});

// 改行を持つ項目（正常系）
test("test_render_map_mindmap_when_line_breaks", async () => {
  // 準備
  const { renderMapMindmap } = await loadParts();
  const { parseMindmap } = await import("../../../../src/map/mindmap.ts");
  const { layoutMindmap } = await import(
    "../../../../src/map/mindmap-layout.ts"
  );
  const mindmap = parseMindmap(
    "mindmap\n  根((企画))\n    a[項目の一<br>項目の二]\n      子\n",
  );
  const tree = layoutMindmap({
    mindmap,
    arrange: "tidy",
    collapsed: new Set(),
    sizes: new Map(
      mindmap.items.map((item) => [item.stateKey, { width: 100, height: 40 }]),
    ),
  });
  // 実行
  const { html, tips } = renderMapMindmap({
    ...(await mindmapArgs()),
    mindmap,
    tree,
    notes: { a: "説明" },
  });
  // 検証
  const item = outerHtml({ html, needle: 'data-node="a"' });
  expect(innerHtml({ html: item, needle: "mdmark-diagram-node-name" })).toBe(
    "項目の一\n項目の二",
  );
  const names = accessibleTexts(item);
  expect(names).toHaveLength(3);
  for (const name of names) expect(name).toContain("項目の一 項目の二");
  expect(tips).not.toContain("\n");
});

// 改行を持つ 5 種類の図（正常系）
test("test_render_map_axis_grid_when_line_breaks", async () => {
  // 準備
  const { renderMapAxisGrid, renderMapAxisGridLegend } = await loadParts();
  const { parseAxisGrid } = await import("../../../../src/map/axis-grid.ts");
  const { layoutAxisGrid } = await import(
    "../../../../src/map/axis-grid-layout.ts"
  );
  const { AXIS_GRID_LINE_BREAKS } = await import("../../helpers/map.ts");
  const base = await axisGridArgs();
  const render = (kind: keyof typeof AXIS_GRID_LINE_BREAKS) => {
    const grid = parseAxisGrid({ kind, source: AXIS_GRID_LINE_BREAKS[kind] });
    const layout = layoutAxisGrid({
      grid,
      entered: undefined,
      collapsed: new Set(),
      today: "2026-11-12",
      selected: undefined,
    });
    return {
      grid,
      html: renderMapAxisGrid({ ...base, grid, layout }).html,
    };
  };
  // 実行
  const gantt = render("gantt");
  const timeline = render("timeline");
  const git = render("gitGraph");
  const journey = render("journey");
  const block = render("block");
  const legend = renderMapAxisGridLegend({
    grid: journey.grid,
    selected: undefined,
  });
  // 検証: 改行する文字
  expect(
    matches({
      text: timeline.html,
      pattern: /(?<=mdmark-diagram-node-name">)[^<]*/g,
    }),
  ).toEqual(["期間の一\n期間の二", "出来事の一\n出来事の二"]);
  expect(innerHtml({ html: git.html, needle: "map-axis-caption" })).toBe(
    "印の一\n印の二",
  );
  expect(journey.html).toContain("<span>仕事の一\n仕事の二</span>");
  expect(
    innerHtml({ html: block.html, needle: "mdmark-diagram-node-name" }),
  ).toBe("箱の一\n箱の二");
  expect(innerHtml({ html: block.html, needle: "map-axis-wire-label" })).toBe(
    "線の一\n線の二",
  );
  // 検証: 空白にする文字と、記載した文字のまま残す属性
  expect(gantt.html).toContain("作業の一 作業の二");
  expect(gantt.html).not.toContain("\n");
  const branch = outerHtml({
    html: git.html,
    needle: 'data-map-branch="枝の一&lt;br&gt;枝の二"',
  });
  expect(plainText(branch)).toBe("枝の一 枝の二");
  expect(legend).toContain('data-map-actor="人の一&lt;br&gt;人の二"');
  expect(plainText(legend)).toBe("人の一 人の二");
  for (const { html } of [gantt, timeline, git, journey, block])
    for (const text of accessibleTexts(html)) {
      expect(text).not.toContain("\n");
      expect(text).not.toContain("&lt;br");
    }
});

// 改行を持つメンバーの行の数（正常系）
test("test_map_class_member_lines_when_line_breaks", async () => {
  // 準備
  const { mapClassMemberLines } = await loadParts();
  // 実行
  const lines = ["短い\n短い", `短い\n${"長".repeat(14)}`].map((text) =>
    mapClassMemberLines({ text, width: 220 }),
  );
  // 検証
  expect(lines).toEqual([2, 3]);
});

// 1 行と 3 行の名前の行の高さ（正常系）
test("test_map_name_row_height", async () => {
  // 準備
  const { mapNameRowHeight } = await loadParts();
  // 実行・検証
  expect([1, 3].map(mapNameRowHeight)).toEqual([36, 72]);
});

// 改行を持つ同じ状態への遷移のラベル（正常系）
test("test_render_map_state_when_label_lines", async () => {
  // 準備
  const { renderMapState } = await loadParts();
  const render = (label: string) =>
    renderMapState({
      wire: "t1",
      x: 100,
      y: 80,
      width: 120,
      label,
      labelAt: [168, 54],
      tipId: undefined,
      active: false,
      dim: false,
    });
  const className = "map-state-loop-label";
  // 実行
  const one = render("保存する");
  const two = render("遷移の一\n遷移の二");
  // 検証
  expect(one).not.toContain("<tspan");
  const [single] = textLines({ html: one, className });
  const [double] = textLines({ html: two, className });
  expect(double?.lines).toEqual(["遷移の一", "遷移の二"]);
  expect(double?.bottom).toBe(single?.bottom);
  expect(two).toContain('aria-label="遷移の一 遷移の二（同じ状態への遷移）"');
});

/** 線の記号ごとの線を描いた HTML から、線の `path` の開始タグを取り出す関数を作る */
const drawnWires = async (lines: Record<string, object>) => {
  const { renderMapFlow } = await loadParts();
  const args = await plainFlowArgs(
    [
      "flowchart LR",
      "  A --- B",
      "  A -.- C",
      "  A === D",
      "  A --> E",
      "  A --o F",
    ].join("\n"),
  );
  const { html } = renderMapFlow({ ...args, lines });
  return (id: string): string =>
    findTags({ html, needle: 'class="mdmark-diagram-wire"' }).find((tag) =>
      tag.includes(`data-wire="A-&gt;${id}"`),
    ) ?? "";
};

// 矢じりの無い線の種類（正常系）
test("test_render_map_flow_when_headless_wires", async () => {
  // 準備
  const paired = {
    "-->": { width: "thick", color: "blue" },
    "-.->": { dash: "dotted", color: "red" },
    "==>": { dash: "long-dash", color: "green" },
  };
  /** 線の模様・太さ・色 */
  const looks = (tag: string) => ({
    dash: / stroke-dasharray="([^"]*)"/.exec(tag)?.[1],
    width: / stroke-width="([^"]*)"/.exec(tag)?.[1],
    style: / style="([^"]*)"/.exec(tag)?.[1],
  });
  // 実行
  const pairs = await drawnWires(paired);
  const dashed = await drawnWires({ ...paired, "---": { dash: "dashed" } });
  const headed = await drawnWires({ ...paired, "---": { head: "open" } });
  const empty = await drawnWires({});
  // 検証: 対になるキーの外観
  expect(looks(pairs("B"))).toEqual(looks(pairs("E")));
  expect(looks(pairs("B")).style).toContain("blue");
  expect(looks(pairs("C")).dash).toBeDefined();
  expect(looks(pairs("C")).style).toContain("red");
  expect(looks(pairs("D")).dash).toBeDefined();
  expect(looks(pairs("D")).style).toContain("green");
  // 検証: 矢じり
  for (const wires of [pairs, dashed, empty]) {
    for (const id of ["B", "C", "D"]) {
      expect(wires(id)).not.toBe("");
      expect(wires(id)).not.toContain("marker-end");
    }
    expect(wires("E")).toContain("marker-end");
  }
  expect(looks(dashed("B")).dash).toBeDefined();
  expect(headed("B")).toContain("marker-end");
  // 検証: 端に丸を付ける線は、対になるキーを使用しない
  expect(looks(pairs("F"))).toEqual(looks(empty("F")));
});

// タイトルの行に重なる線のラベル（正常系）
test("test_render_map_flow_when_label_on_title", async () => {
  // 準備: 上端が 90px のグループへ、中央が 100px の縦の線が入る
  const { renderMapFlow } = await loadParts();
  const args = await plainFlowArgs("flowchart TB\n  a[A]\n");
  const topOf = (titleHeight: number): number => {
    const { html } = renderMapFlow({
      ...args,
      layout: {
        width: 400,
        height: 300,
        nodes: [],
        groups: [
          {
            id: "g",
            title: titleHeight > 36 ? "枠の一\n枠の二" : "枠",
            x: 100,
            y: 90,
            w: 200,
            h: 200,
            titleHeight,
            collapsed: false,
            faded: false,
            ancestors: [],
          },
        ],
        wires: [
          {
            id: "a->b",
            from: "a",
            to: "b",
            label: "線",
            merged: undefined,
            points: [
              [200, 0],
              [200, 200],
            ] satisfies Array<[number, number]>,
          },
        ],
      },
    });
    const label = findTag({ html, needle: "mdmark-diagram-label" });
    expect(label).toMatch(/left:\s*200px/);
    return Number(/top:\s*([\d.]+)px/.exec(label)?.[1]);
  };
  // 実行
  const two = topOf(48);
  const one = topOf(36);
  // 検証: 高さ 20px のラベルが、タイトルの行（2 行は 90〜138px、1 行は 90〜126px）を避けて線の上にある
  for (const [top, bottom] of [
    [two, 138],
    [one, 126],
  ] as const) {
    expect(top + 10 <= 90 || top - 10 >= bottom).toBe(true);
    expect(top - 10).toBeGreaterThanOrEqual(0);
    expect(top + 10).toBeLessThanOrEqual(200);
  }
});

/** `aria-describedby` が指すツールチップの要素 */
const describedTip = ({ tag, tips }: { tag: string; tips: string }): string => {
  const id = defined(/ aria-describedby="([^"]+)"/.exec(tag)?.[1]);
  return outerHtml({ html: tips, needle: `id="${id}"` });
};

// 省略した文字の全文（正常系）
test("test_render_map_axis_grid_when_truncated", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const git = await axisGridArgs({
    kind: "gitGraph",
    source: [
      "gitGraph",
      '  commit id: "a" tag: "長い札"',
      '  commit id: "b" tag: "短い札"',
      "  branch 長い枝",
      "  commit",
    ].join("\n"),
  });
  const timeline = await axisGridArgs({
    kind: "timeline",
    source:
      "timeline\n  section 長い節\n    期間 1 : 一\n  section 短い節\n    期間 2 : 二\n",
  });
  for (const hints of [true, false]) {
    // 実行
    const branch = renderMapAxisGrid({
      ...git,
      hints,
      truncated: [
        { kind: "branch", key: "長い枝" },
        { kind: "tag", key: "a" },
      ],
    });
    const title = renderMapAxisGrid({
      ...timeline,
      hints,
      truncated: [{ kind: "frame", key: "長い節" }],
    });
    // 検証: 省略した文字
    const button = findTag({
      html: branch.html,
      needle: 'data-map-branch="長い枝"',
    });
    const [longTag = "", shortTag = ""] = findTags({
      html: branch.html,
      needle: 'class="map-axis-tag',
    });
    const [longTitle = "", shortTitle = ""] = findTags({
      html: title.html,
      needle: 'class="map-axis-frame-title',
    });
    for (const { tag, tips, text } of [
      { tag: button, tips: branch.tips, text: "長い枝" },
      { tag: longTag, tips: branch.tips, text: "長い札" },
      { tag: longTitle, tips: title.tips, text: "長い節" },
    ]) {
      expect(tag).toContain("is-truncated");
      expect(tag).toContain("data-tip-full");
      expect(tag).not.toContain("aria-hidden");
      expect(plainText(describedTip({ tag, tips }))).toContain(text);
    }
    expect(button).toMatch(/^<button /);
    expect(button).not.toContain("tabindex");
    for (const tag of [longTag, longTitle])
      expect(tag).toContain('tabindex="0"');
    // 検証: 収まる文字
    const main = findTag({
      html: branch.html,
      needle: 'data-map-branch="main"',
    });
    for (const tag of [main, shortTag, shortTitle]) {
      expect(tag).not.toBe("");
      expect(tag).not.toContain("tabindex");
      expect(tag).not.toContain("aria-describedby");
    }
  }
});

// ボタンの下に配置する見出し（正常系）
test("test_render_map_axis_grid_when_title_below", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const args = await axisGridArgs({
    kind: "timeline",
    source:
      "timeline\n  section 長い節\n    期間 1 : 一\n  section 短い節\n    期間 2 : 二\n",
    titleLines: { 長い節: 2 },
  });
  // 実行
  const { html } = renderMapAxisGrid(args);
  // 検証
  const below = findTags({ html, needle: 'class="map-axis-frame-head' }).map(
    (tag) => tag.includes("is-below"),
  );
  expect(below).toEqual([true, false]);
});

// ブロック図の矢じりの無い線（正常系）
test("test_render_map_axis_grid_when_headless_link", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const args = await axisGridArgs({
    kind: "block",
    source: "block-beta\n  columns 3\n  a b c\n  a --- b\n  b --> c\n",
  });
  // 実行
  const { html } = renderMapAxisGrid(args);
  // 検証
  const headed = findTags({ html, needle: 'data-wire="arrow"' }).map((tag) =>
    tag.includes("marker-end"),
  );
  expect(headed).toEqual([false, true]);
});

// 閉じたジャーニーの section の名前と件数（正常系）
test("test_render_map_axis_grid_when_journey_collapsed_name", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const args = await axisGridArgs({ kind: "journey", collapsed: ["点検する"] });
  const placed = defined(
    args.layout.items.find((item) => item.stateKey === "点検する"),
  );
  // 実行
  const { html } = renderMapAxisGrid(args);
  // 検証: タスク名の行の、マーカーの中央に合わせた場所
  const names = matches({
    text: html,
    pattern: /<(?:span|div) class="map-axis-task[^"]*"[^>]*>/g,
  }).filter((tag) =>
    plainText(outerHtml({ html, needle: tag })).includes("点検する"),
  );
  expect(names).toHaveLength(1);
  const [name = ""] = names;
  expect(name).toContain(`top:${String(args.layout.baseline)}px`);
  expect(name).toContain(`left:${String(placed.x + placed.width / 2 - 52)}px`);
  const label = outerHtml({ html, needle: name });
  expect(
    plainText(outerHtml({ html: label, needle: "mdmark-diagram-node-name" })),
  ).toBe("点検する");
  expect(
    plainText(outerHtml({ html: label, needle: "map-axis-count" })),
  ).toMatch(/^（タスク \d+ 件）$/);
});

// 説明か注記を持つブランチのマーカー（正常系）
test("test_render_map_axis_grid_when_branch_info", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const args = {
    ...(await axisGridArgs({ kind: "gitGraph" })),
    branches: {
      main: { note: "公開する枝", annotations: [] },
      feat: {
        note: undefined,
        annotations: [{ number: 1, html: "後で消す枝" }],
      },
    },
  };
  const branchButton = ({ html, name }: { html: string; name: string }) =>
    findTag({ html, needle: `data-map-branch="${name}"` });
  /** ブランチ名のボタンの直後にある開始タグ */
  const afterButton = ({ html, name }: { html: string; name: string }) => {
    const [, rest = ""] = html.split(branchButton({ html, name }));
    return /^[^<]*<\/button>(<[^>]+>)/.exec(rest)?.[1] ?? "";
  };
  // 実行
  const shown = renderMapAxisGrid(args);
  const off = renderMapAxisGrid({ ...args, hints: false });
  // 検証
  const main = afterButton({ html: shown.html, name: "main" });
  const feat = afterButton({ html: shown.html, name: "feat" });
  for (const tag of [main, feat]) {
    expect(tag).toMatch(/^<button class="mdmark-diagram-info/);
    expect(tag).not.toContain("data-map-branch");
  }
  expect(main).toContain('aria-label="「main」の説明"');
  expect(main).not.toContain(" id=");
  expect(feat).toContain('aria-label="「feat」の注記"');
  expect(feat).toMatch(/ id="[^"]*feat"/);
  expect(plainText(describedTip({ tag: main, tips: shown.tips }))).toContain(
    "公開する枝",
  );
  expect(plainText(describedTip({ tag: feat, tips: shown.tips }))).toContain(
    "後で消す枝",
  );
  expect(afterButton({ html: shown.html, name: "develop" })).not.toContain(
    "mdmark-diagram-info",
  );
  expect(off.html).not.toContain("mdmark-diagram-info");
  expect(off.tips).not.toContain("公開する枝");
  expect(branchButton({ html: off.html, name: "feat" })).toMatch(
    / id="[^"]*feat"/,
  );
});

// 案内で強調するブランチ（正常系）
test("test_render_map_axis_grid_when_branch_focused", async () => {
  // 準備
  const { renderMapAxisGrid } = await loadParts();
  const args = await axisGridArgs({ kind: "gitGraph" });
  /** 薄くした要素の目印（項目の `data-node`・ブランチ名・線の経路） */
  const dimmed = (html: string) =>
    matches({ text: html, pattern: /<[a-z]+ class="[^"]*map-dim[^"]*"[^>]*>/g })
      .map(
        (tag) =>
          / (?:data-node|data-map-branch|d)="([^"]*)"/.exec(tag)?.[1] ?? "",
      )
      .sort();
  // 実行
  const focused = renderMapAxisGrid({
    ...args,
    focus: { nodes: [], branches: ["feat"] },
  });
  const selected = renderMapAxisGrid({
    ...args,
    selected: { kind: "branch", key: "feat" },
  });
  // 検証
  expect(dimmed(focused.html)).toEqual(dimmed(selected.html));
  expect(dimmed(focused.html)).toContain("main");
  expect(dimmed(focused.html)).not.toContain("feat");
  expect(focused.html).not.toContain('aria-pressed="true"');
});

/** 矩形（左上の位置と大きさ） */
type Area = { x: number; y: number; w: number; h: number };

/** 2 つの矩形が重なるか（辺が接するだけは重ならない） */
const areasOverlap = ({ a, b }: { a: Area; b: Area }): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 全角の文字を `count` 個並べたラベル */
const wideLabel = (count: number): string => "線".repeat(count);

/** ラベルの配置を確認するノード */
const plainNode = ({ id, ...area }: Area & { id: string }) => ({
  id,
  ...area,
  lines: [id],
  faded: false,
  ancestors: [],
});

/** ラベルの配置を確認する線 */
const plainWire = ({
  id,
  points,
  label,
  from = "a",
  to = "b",
}: {
  id: string;
  points: Array<[number, number]>;
  label: string | undefined;
  from?: string;
  to?: string;
}) => ({ id, from, to, label, merged: undefined, points });

/** 16px の間隔で並ぶ 2 つのノードの間に、`label` の線 `w` を持つ配置 */
const tightLayout = (label: string) => ({
  width: 400,
  height: 200,
  nodes: [
    plainNode({ id: "a", x: 0, y: 0, w: 192, h: 200 }),
    plainNode({ id: "b", x: 208, y: 0, w: 192, h: 200 }),
  ],
  groups: [],
  wires: [
    plainWire({
      id: "w",
      points: [
        [192, 100],
        [208, 100],
      ],
      label,
    }),
  ],
});

/** 図の部品に共通の、選択などの無い引数 */
const BARE_ARGS = {
  kinds: {},
  lines: {},
  collapsed: [],
  entered: undefined,
  selected: [],
  focus: undefined,
  packets: [],
  dragging: undefined,
};

/** 線の持ち主のツールチップ（無ければ空） */
const tipFor = ({ tips, owner }: { tips: string; owner: string }): string =>
  tips
    .split('<div class="mdmark-diagram-tip"')
    .find((tip) => tip.includes(`data-tip-for="${owner}"`)) ?? "";

/** ツールチップの見出しと、注記のほかの本文 */
const tipTexts = (tip: string) => ({
  headings: [
    ...tip.matchAll(/class="mdmark-term-tip-heading[^>]*>([^<]*)</g),
  ].map((match) => match[1]),
  meanings: [
    ...tip.matchAll(/<span class="mdmark-term-tip-meaning">([^<]*)</g),
  ].map((match) => match[1]),
});

// 最も長い区間が塞がっていれば、次に長い区間へ配置する（正常系）
test("test_place_wire_labels", async () => {
  // 準備（長さ 300・200・100 の区間。1 番目に長い区間はノードの中を通る）
  const { placeWireLabels } = await loadParts();
  const label = wideLabel(5);
  // 実行
  const placed = placeWireLabels({
    layout: {
      width: 600,
      height: 600,
      nodes: [plainNode({ id: "c", x: 0, y: 150, w: 400, h: 100 })],
      groups: [],
      wires: [
        plainWire({
          id: "w",
          points: [
            [50, 0],
            [50, 200],
            [350, 200],
            [350, 300],
          ],
          label,
        }),
      ],
    },
  });
  // 検証（縦の区間の中ほど (50, 100) が、ノードにもほかのラベルにも重ならない）
  expect(placed.get("w")).toMatchObject({ at: [50, 100], beside: false });
});

// 先の線のラベルを動かさず、後の線のラベルをずらす（正常系）
test("test_place_wire_labels_when_same_segment", async () => {
  // 準備
  const { placeWireLabels } = await loadParts();
  const wire = ({ id, y }: { id: string; y: number }) =>
    plainWire({
      id,
      points: [
        [0, y],
        [600, y],
      ],
      label: wideLabel(10),
    });
  const layoutOf = (wires: Array<ReturnType<typeof plainWire>>) => ({
    width: 600,
    height: 200,
    nodes: [],
    groups: [],
    wires,
  });
  // 実行
  const alone = placeWireLabels({
    layout: layoutOf([wire({ id: "w1", y: 100 })]),
  });
  const both = placeWireLabels({
    layout: layoutOf([wire({ id: "w1", y: 100 }), wire({ id: "w2", y: 116 })]),
  });
  // 検証
  const first = defined(both.get("w1"));
  const second = defined(both.get("w2"));
  expect(first).toEqual(alone.get("w1"));
  expect(areasOverlap({ a: first.rect, b: second.rect })).toBe(false);
  expect(second.at[1]).toBe(116);
});

// 往復の線のラベルを、ほかの線と矢じりにも重ならない位置へ優先して配置する（正常系）
test("test_place_wire_labels_when_round_trip_near_wire", async () => {
  // 準備（往復の線の中ほどを、別の縦の線が横切る。`narrow` は、避けられる長さが無い）
  const { placeWireLabels } = await loadParts();
  const labelRows = [
    { direction: "right" as const, text: "依頼する" },
    { direction: "left" as const, text: "回答する" },
  ];
  const placeOn = ({ width, trip }: { width: number; trip: boolean }) => {
    const base = plainWire({
      id: "a->b",
      points: [
        [0, 60],
        [width, 60],
      ],
      label: "依頼する",
    });
    const crossing = plainWire({
      id: "c->d",
      points: [
        [width / 2, 0],
        [width / 2, 120],
      ],
      label: undefined,
    });
    const wire = trip
      ? { ...base, roundTrip: { members: [], labelRows, truncated: false } }
      : base;
    return defined(
      placeWireLabels({
        layout: {
          width,
          height: 120,
          nodes: [],
          groups: [],
          wires: [wire, crossing],
        },
      }).get("a->b"),
    );
  };
  // 実行
  const merged = placeOn({ width: 600, trip: true });
  const narrow = placeOn({ width: 120, trip: true });
  const single = placeOn({ width: 600, trip: false });
  // 検証（1 行のラベルは今の位置のまま。避けられない場合は、線に重ねて配置する）
  const crossingLine = { x: 298, y: 0, w: 4, h: 120 };
  expect(areasOverlap({ a: merged.rect, b: crossingLine })).toBe(false);
  expect(merged.at[1]).toBe(60);
  expect(narrow.at[0]).toBe(60);
  expect(single.at).toEqual([300, 60]);
});

// 線の右に別の線がある往復の線のラベルを、線の左に配置する（正常系）
test("test_place_wire_labels_when_round_trip_beside_wire", async () => {
  // 準備（縦の往復の線の右 30px に、別の縦の線がある）
  const { placeWireLabels } = await loadParts();
  const labelRows = [{ direction: "down" as const, text: "依頼する" }];
  const lineAt = ({ id, x }: { id: string; x: number }) =>
    plainWire({
      id,
      points: [
        [x, 0],
        [x, 200],
      ],
      label: undefined,
    });
  // 実行
  const placed = placeWireLabels({
    layout: {
      width: 400,
      height: 200,
      nodes: [],
      groups: [],
      wires: [
        {
          ...lineAt({ id: "a->b", x: 200 }),
          roundTrip: { members: [], labelRows, truncated: false },
        },
        lineAt({ id: "c->d", x: 230 }),
      ],
    },
  });
  // 検証
  const { rect } = defined(placed.get("a->b"));
  expect(rect.x + rect.w).toBeLessThan(200);
});

// 線の上に配置できない往復の線のラベルを、線の反対側に配置する（正常系）
test("test_place_wire_labels_when_opposite_side", async () => {
  // 準備（ラベルの幅とほぼ同じ長さの、16px の間隔の往復の線）
  const { placeWireLabels } = await loadParts();
  const wire = ({ id, y }: { id: string; y: number }) =>
    plainWire({
      id,
      points: [
        [120, y],
        [190, y],
        [260, y],
      ],
      label: wideLabel(8),
    });
  const layoutOf = (height: number) => ({
    width: 380,
    height,
    nodes: [
      plainNode({ id: "a", x: 0, y: 24, w: 120, h: 62 }),
      plainNode({ id: "b", x: 260, y: 24, w: 120, h: 62 }),
    ],
    groups: [],
    wires: [wire({ id: "w1", y: 47 }), wire({ id: "w2", y: 63 })],
  });
  // 実行
  const placed = placeWireLabels({ layout: layoutOf(110) });
  const low = placeWireLabels({ layout: layoutOf(86) });
  // 検証（1 本目は線の上に重ね、2 本目は線の 6px 下に離す。図の外へ出る場合は配置しない）
  expect(placed.get("w1")).toMatchObject({ at: [190, 47], beside: false });
  expect(placed.get("w2")).toMatchObject({ at: [190, 79], beside: true });
  expect(low.has("w2")).toBe(false);
});

// 図の外へはみ出す側より、図の中に収まる反対側を先に使用する（正常系）
test.each([
  { name: "左が空いている", left: false },
  { name: "左が塞がっている", left: true },
])("test_place_wire_labels_when_outside_layout ($name)", async ({ left }) => {
  // 準備（図の右端の近くの縦の線と、線より長い幅 122px のラベル）
  const { placeWireLabels } = await loadParts();
  const label = wideLabel(9);
  // 実行
  const placed = placeWireLabels({
    layout: {
      width: 300,
      height: 200,
      nodes: left ? [plainNode({ id: "c", x: 0, y: 40, w: 240, h: 120 })] : [],
      groups: [],
      wires: [
        plainWire({
          id: "w",
          points: [
            [251, 50],
            [251, 150],
          ],
          label,
        }),
      ],
    },
  });
  // 検証（左が塞がっていれば、図の外へはみ出す右に配置する）
  const place = defined(placed.get("w"));
  expect(place.beside).toBe(true);
  expect(place.at[0]).toBeCloseTo(left ? 251 + 6 + 61 : 251 - 6 - 61);
  expect(place.at[1]).toBe(100);
});

// 図の端を越えるラベルを、反対側へ移さずに、区間に沿って図の中へずらす（正常系）
test("test_place_wire_labels_when_slid_inside_layout", async () => {
  // 準備（左端の近くの横の線と、線より長い幅 122px のラベル）
  const { placeWireLabels } = await loadParts();
  // 実行
  const placed = placeWireLabels({
    layout: {
      width: 300,
      height: 200,
      nodes: [],
      groups: [],
      wires: [
        plainWire({
          id: "w",
          points: [
            [4, 100],
            [104, 100],
          ],
          label: wideLabel(9),
        }),
      ],
    },
  });
  // 検証（左端が図の端に接し、いつもの側の線の上にある）
  const place = defined(placed.get("w"));
  expect(place.beside).toBe(true);
  expect(place.rect.x).toBe(0);
  expect(place.at[1]).toBeLessThan(100);
});

// 置き場所が無い線を入れない（正常系）
test("test_place_wire_labels_when_unplaced", async () => {
  // 準備
  const { placeWireLabels } = await loadParts();
  // 実行
  const placed = placeWireLabels({ layout: tightLayout(wideLabel(20)) });
  // 検証
  expect(placed.has("w")).toBe(false);
});

// 置き場所が無いラベルを描かず、線の押せる帯のツールチップに出す（正常系）
test.each([
  {
    name: "説明",
    extra: { notes: { w: "補足の説明" } },
    headings: [wideLabel(20)],
    meanings: ["補足の説明"],
  },
  {
    name: "注記のみ",
    extra: { annotations: { w: [{ number: 1, html: "確認する" }] } },
    headings: [wideLabel(20), "注記 1"],
    meanings: undefined,
  },
  { name: "どちらも無い", extra: {}, headings: [wideLabel(20)], meanings: [] },
  {
    name: "ヒントがオフ",
    extra: { notes: { w: "補足の説明" }, hints: false },
    headings: [wideLabel(20)],
    meanings: [],
  },
])(
  "test_render_map_flow_when_label_unplaced ($name)",
  async ({ extra, headings, meanings }) => {
    // 準備
    const { renderMapFlow } = await loadParts();
    // 実行
    const part = renderMapFlow({
      ...BARE_ARGS,
      layout: tightLayout(wideLabel(20)),
      ...extra,
    });
    // 検証
    expect(part.html).not.toContain("mdmark-diagram-label");
    expect(
      matches({
        text: part.html,
        pattern: /<rect class="map-wire-hit-segment"[^>]*data-tip-owner="w"/g,
      }),
    ).toHaveLength(1);
    const texts = tipTexts(tipFor({ tips: part.tips, owner: "w" }));
    expect(texts.headings).toEqual(headings);
    if (meanings !== undefined) expect(texts.meanings).toEqual(meanings);
  },
);

// ラベルをノードとほかのラベルに重ねない（正常系）
test.each(["LR", "TB"] as const)(
  "test_render_map_flow_when_labels_clear (%s)",
  async (direction) => {
    // 準備
    const { renderMapFlow } = await loadParts();
    const {
      estimateTextWidth,
      layoutMap,
      separateWires,
      spreadWireEnds,
      wireLabelHeight,
      wireLabelWidth,
    } = await loadLayout();
    const { parseFlowchart } = await loadFlowchart();
    const placed = layoutMap({
      chart: parseFlowchart(labeledFlow(direction)),
      view: { collapsed: [] },
      options: {
        overrides: {},
        nodeFit: "height",
        measureText: estimateTextWidth,
      },
    });
    // 画面と同じく、同じ辺の線の端と、同じ区間の線を並べる
    const ported = { ...placed, wires: spreadWireEnds(placed) };
    const layout = { ...ported, wires: separateWires(ported).wires };
    // 実行
    const { html } = renderMapFlow({ ...BARE_ARGS, layout });
    // 検証
    const labels = layout.wires.map((wire): Area & { id: string } => {
      const tag =
        findTags({ html, needle: "mdmark-diagram-label" }).find((item) =>
          item.includes(`data-wire="${wire.id.replaceAll(">", "&gt;")}"`),
        ) ?? "";
      const at = /left:([-\d.]+)px;top:([-\d.]+)px/.exec(tag);
      expect(at, wire.id).not.toBeNull();
      const text = wire.label ?? "";
      const [w, h] = [wireLabelWidth(text), wireLabelHeight(text)];
      // 線の横に離したラベルも、中心の位置で描く
      return {
        id: wire.id,
        x: Number(at?.[1]) - w / 2,
        y: Number(at?.[2]) - h / 2,
        w,
        h,
      };
    });
    expect(labels).toHaveLength(8);
    for (const [index, label] of labels.entries())
      for (const other of [...layout.nodes, ...labels.slice(index + 1)])
        expect(
          areasOverlap({ a: label, b: other }),
          `${label.id} と ${other.id}`,
        ).toBe(false);
  },
);

/** `erDiagram` の本文を、画面と同じ手順で配置した引数 */
const erArgsOf = async (source: string) => {
  const { erOverrides, erPartRelations, erToFlowchart, parseErDiagram } =
    await import("../../../../src/map/er.ts");
  const { estimateTextWidth, layoutMap } = await loadLayout();
  const { rewireMapEr } = await loadParts();
  const er = parseErDiagram(source);
  const relations = erPartRelations(er);
  const tables = er.tables.map((table) => ({
    name: table.name,
    columns: table.columns,
    notes: {},
  }));
  const placed = layoutMap({
    chart: erToFlowchart({ er, groups: {} }),
    view: { collapsed: [] },
    options: {
      overrides: erOverrides({
        er,
        collapsed: new Set(),
        measureText: estimateTextWidth,
      }).overrides,
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  return {
    relations,
    tables,
    layout: {
      ...placed,
      wires: rewireMapEr({ layout: placed, tables, relations, collapsed: [] }),
    },
  };
};

/** 16px の間隔で並ぶ 2 つのテーブルの間に、`label` の関連 `r1` を持つ配置 */
const tightEr = (label: string) => {
  const { width, height, nodes, groups } = tightLayout(label);
  return {
    tables: [
      { name: "a", columns: [], notes: {} },
      { name: "b", columns: [], notes: {} },
    ],
    relations: [{ ...erRelation({ id: "r1", from: "a", to: "b" }), label }],
    layout: {
      width,
      height,
      nodes,
      groups,
      wires: [
        plainWire({
          id: "r1",
          points: [
            [192, 100],
            [208, 100],
          ],
          label,
        }),
      ],
    },
  };
};

// 関連のラベルを、テーブル・多重度・ほかのラベルに重ねず、置き場所が無ければツールチップに出す（正常系）
test("test_render_map_er_diagram_when_labels_clear", async () => {
  // 準備
  const { renderMapErDiagram, renderMapErMarks } = await loadParts();
  const clear = await erArgsOf(
    [
      "erDiagram",
      "  direction LR",
      `  顧客 ||--o{ 注文 : "一人の顧客が何度も注文を行う"`,
      `  注文 ||--|{ 明細 : "注文は一つ以上の明細の行を必ず持つ"`,
      `  商品 ||--o{ 明細 : "明細の行が商品を参照する"`,
      `  注文 ||--o| 支払い : "注文の支払いは一度だけ行う"`,
    ].join("\n"),
  );
  const label = wideLabel(20);
  // 実行
  const part = renderMapErDiagram({
    ...BARE_ARGS,
    ...clear,
    id: "er",
    fanouts: [],
  });
  const tight = renderMapErDiagram({
    ...BARE_ARGS,
    ...tightEr(label),
    id: "er",
    fanouts: [],
  });
  // 検証
  expect(
    matches({ text: part.html, pattern: /class="map-er-label"/g }),
  ).toHaveLength(4);
  const boxes = await erTextBoxes(
    renderMapErMarks({
      layout: clear.layout,
      relations: clear.relations,
      dim: new Set(),
    }),
  );
  const tables = clear.layout.nodes.map((node) => ({
    name: node.id,
    left: node.x,
    right: node.x + node.w,
    top: node.y,
    bottom: node.y + node.h,
  }));
  for (const box of boxes.filter((item) =>
    item.name.startsWith("map-er-label"),
  ))
    for (const other of [...tables, ...boxes].filter((item) => item !== box))
      expect(apart({ a: box, b: other }), `${box.name} と ${other.name}`).toBe(
        true,
      );
  expect(tight.html).not.toContain('class="map-er-label"');
  expect(tight.html).toMatch(
    /<rect class="map-wire-hit-segment"[^>]*data-tip-owner="r1"/,
  );
  expect(tipTexts(tipFor({ tips: tight.tips, owner: "r1" })).headings).toEqual([
    label,
  ]);
});

// ラベルを描いた関連の説明と注記を、押せる帯のツールチップに出す（正常系）
test("test_render_map_er_diagram_when_labeled_relation_has_note", async () => {
  // 準備
  const { renderMapErDiagram } = await loadParts();
  const args = await erArgsOf('erDiagram\n  顧客 ||--o{ 注文 : "注文する"\n');
  const annotations = { r1: [{ number: 1, html: "確認する" }] };
  const notes = { r1: "関連の説明" };
  const drawn = (extra: object) => {
    const part = renderMapErDiagram({
      ...BARE_ARGS,
      ...args,
      id: "er",
      fanouts: [],
      ...extra,
    });
    return {
      label: part.html.includes('class="map-er-label"'),
      owner: part.html.includes('data-tip-owner="r1"'),
      tip: tipFor({ tips: part.tips, owner: "r1" }),
    };
  };
  // 実行・検証
  const noted = drawn({ notes });
  expect([noted.label, noted.owner]).toEqual([true, true]);
  expect(tipTexts(noted.tip).meanings).toEqual(["関連の説明"]);
  const annotated = drawn({ annotations });
  expect([annotated.label, annotated.owner]).toEqual([true, true]);
  expect(annotated.tip).toContain("確認する");
  const both = drawn({ notes, annotations });
  expect(both.tip).toContain("関連の説明");
  expect(both.tip).toContain("確認する");
  const off = drawn({ notes, hints: false });
  expect([off.label, off.owner, off.tip]).toEqual([true, false, ""]);
});

// 両端の区間は、中の区間に置き場所が無い場合のみ使用する（正常系）
test.each([
  { name: "空いている", blocked: false },
  { name: "塞がっている", blocked: true },
])("test_place_er_marks_when_end_segment ($name)", async ({ blocked }) => {
  // 準備（両端の区間が 400・300、中の区間が 120）
  const { renderMapErMarks } = await loadParts();
  const relation = {
    ...erRelation({ id: "r1", from: "A", to: "B" }),
    label: "関連の名前",
  };
  // 実行
  const svg = renderMapErMarks({
    layout: {
      width: 1000,
      height: 400,
      nodes: [
        erNode({ id: "A", x: 0, y: 80 }),
        erNode({ id: "B", x: 800, y: 200 }),
        // 中の区間の右を、端から端まで塞ぐ
        ...(blocked
          ? [{ ...erNode({ id: "C", x: 501, y: 102 }), w: 200, h: 116 }]
          : []),
      ],
      groups: [],
      wires: [
        erWire({
          id: "r1",
          from: "A",
          to: "B",
          points: [
            [100, 100],
            [500, 100],
            [500, 220],
            [800, 220],
          ],
        }),
      ],
    },
    relations: [relation],
    dim: new Set(),
  });
  // 検証
  const boxes = await erTextBoxes(svg);
  const label = defined(
    boxes.find((box) => box.name.startsWith("map-er-label")),
  );
  if (blocked) expect(label.bottom).toBeLessThanOrEqual(100);
  else {
    expect(label.left).toBeGreaterThan(500);
    expect(label.top).toBeGreaterThanOrEqual(100);
    expect(label.bottom).toBeLessThanOrEqual(220);
  }
  for (const other of boxes.filter((box) => box !== label))
    expect(apart({ a: label, b: other })).toBe(true);
});

// 図の外へはみ出す右より、図の中に収まる左を先に使用する（正常系）
test("test_place_er_marks_when_outside_layout", async () => {
  // 準備（中の区間が、図の右端から 20px の縦の線）
  const { renderMapErMarks } = await loadParts();
  // 実行
  const svg = renderMapErMarks({
    layout: {
      width: 420,
      height: 400,
      nodes: [
        erNode({ id: "A", x: 280, y: 80 }),
        erNode({ id: "B", x: 280, y: 300 }),
      ],
      groups: [],
      wires: [
        erWire({
          id: "r1",
          from: "A",
          to: "B",
          points: [
            [380, 100],
            [400, 100],
            [400, 320],
            [380, 320],
          ],
        }),
      ],
    },
    relations: [
      { ...erRelation({ id: "r1", from: "A", to: "B" }), label: "関連の名前" },
    ],
    dim: new Set(),
  });
  // 検証
  const label = defined(
    (await erTextBoxes(svg)).find((box) => box.name.startsWith("map-er-label")),
  );
  expect(svg).toMatch(/class="map-er-label"[^>]*x="392"[^>]*text-anchor="end"/);
  expect(label.top).toBeGreaterThan(100);
  expect(label.bottom).toBeLessThan(320);
});

/** 同じ状態への遷移を 1 つ持つ配置（状態 `s` は (200, 100) の 120×40） */
const loopArgs = ({
  nodes = [],
  groups = [],
  wires = [],
  label = "もう一度試す",
}: {
  nodes?: Array<ReturnType<typeof plainNode>>;
  groups?: Array<Area & { id: string; title: string; titleHeight: number }>;
  wires?: Array<ReturnType<typeof plainWire>>;
  label?: string;
}) => ({
  ...BARE_ARGS,
  id: "map-1",
  layout: {
    width: 600,
    height: 400,
    nodes: [plainNode({ id: "s", x: 200, y: 100, w: 120, h: 40 }), ...nodes],
    groups: groups.map((group) => ({
      ...group,
      ancestors: [],
      collapsed: false,
      faded: false,
    })),
    wires,
  },
  shapes: {},
  loops: [{ wire: "t1", node: "s", label }],
});

/** 描いた同じ状態への遷移のラベルの矩形（文字の幅と高さの見積もり） */
const loopLabelArea = async (html: string): Promise<Area | undefined> => {
  const { MAP_ER } = await loadParts();
  const match =
    /<text class="map-state-loop-label[^>]*x="([-\d.]+)" y="([-\d.]+)">([^<]*)</.exec(
      html,
    );
  if (!match) return undefined;
  return {
    x: Number(match[1]),
    y: Number(match[2]) - MAP_ER.labelLine,
    w: (match[3] ?? "").length * MAP_ER.labelChar,
    h: MAP_ER.labelLine,
  };
};

// 同じ状態への遷移のラベルを先に配置し、ほかのラベルを重ねない（正常系）
test("test_render_map_state_diagram_when_loop_label", async () => {
  // 準備
  const { renderMapStateDiagram } = await loadParts();
  const { wireLabelHeight, wireLabelWidth } = await loadLayout();
  const crossing = wideLabel(8);
  // 実行・検証（ラベルのすぐ上を通る線がラベルを持つ）
  const near = renderMapStateDiagram(
    loopArgs({
      wires: [
        plainWire({
          id: "t2",
          points: [
            [0, 62],
            [600, 62],
          ],
          label: crossing,
        }),
      ],
    }),
  );
  const loop = defined(await loopLabelArea(near.html));
  const tag = findTag({ html: near.html, needle: "mdmark-diagram-label" });
  const at = /left:([-\d.]+)px;top:([-\d.]+)px/.exec(tag);
  const [w, h] = [wireLabelWidth(crossing), wireLabelHeight(crossing)];
  expect(
    areasOverlap({
      a: loop,
      b: { x: Number(at?.[1]) - w / 2, y: Number(at?.[2]) - h / 2, w, h },
    }),
  ).toBe(false);
  // 実行・検証（2 行のタイトルのすぐ下の状態。左側は空いている）
  const title = { x: 262, y: 40, w: 300, h: 300 };
  const titled = renderMapStateDiagram(
    loopArgs({
      groups: [{ id: "g", title: "一行目\n二行目", titleHeight: 48, ...title }],
    }),
  );
  expect(
    areasOverlap({
      a: defined(await loopLabelArea(titled.html)),
      b: { ...title, h: 48 },
    }),
  ).toBe(false);
});

// 同じ状態への遷移のラベルの置き場所が無ければ、ツールチップに出す（正常系）
test.each([
  { name: "説明なし", extra: {}, meanings: [], annotated: false },
  {
    name: "説明と注記",
    extra: {
      notes: { t1: "三回まで試す" },
      annotations: { t1: [{ number: 1, html: "確認する" }] },
    },
    meanings: ["三回まで試す"],
    annotated: true,
  },
  {
    name: "ヒントがオフ",
    extra: {
      notes: { t1: "三回まで試す" },
      annotations: { t1: [{ number: 1, html: "確認する" }] },
      hints: false,
    },
    meanings: [],
    annotated: false,
  },
])(
  "test_render_map_state_diagram_when_loop_label_unplaced ($name)",
  async ({ extra, meanings, annotated }) => {
    // 準備（状態の上を、左右の端まで塞ぐ）
    const { renderMapStateDiagram } = await loadParts();
    const args = loopArgs({
      nodes: [plainNode({ id: "wall", x: 0, y: 40, w: 600, h: 40 })],
    });
    // 実行
    const part = renderMapStateDiagram({ ...args, ...extra });
    // 検証
    expect(part.html).not.toContain("map-state-loop-label");
    const loop = /<g data-loop="t1">[\s\S]*?<\/g>/.exec(part.html)?.[0] ?? "";
    const id = /class="map-wire-hit"[^>]*aria-describedby="([^"]+)"/.exec(
      loop,
    )?.[1];
    expect(id).toBeDefined();
    expect(loop).toContain('data-tip-owner="t1"');
    const tip = tipFor({ tips: part.tips, owner: "t1" });
    expect(tip).toContain(`id="${String(id)}"`);
    const texts = tipTexts(tip);
    expect(texts.headings[0]).toBe("もう一度試す");
    expect(tip.includes("確認する")).toBe(annotated);
    if (!annotated) expect(texts.meanings).toEqual(meanings);
    else expect(texts.meanings).toContain("三回まで試す");
  },
);

// 描いていないラベルを線の中ほどに出し、重なるラベルを隠す対象にする（正常系）
test("test_render_map_c4_playing_label", async () => {
  // 準備
  const { renderMapC4PlayingLabel } = await loadParts();
  const tight = tightLayout(wideLabel(20));
  const merged = {
    ...plainWire({
      id: "m",
      points: [
        [0, 300],
        [100, 300],
        [100, 400],
      ],
      label: undefined,
    }),
    merged: [
      { from: "a", to: "b", label: "一", fromLabel: "a", toLabel: "b" },
      { from: "a", to: "c", label: "二", fromLabel: "a", toLabel: "c" },
    ],
  };
  // 別の線のラベルは、置き場所が無い線の中ほど (200, 100) の下に重なる
  const other = plainWire({
    id: "other",
    points: [
      [200, 205],
      [200, 245],
    ],
    label: "二字",
  });
  const layout = {
    ...tight,
    height: 420,
    wires: [...tight.wires, merged, other],
  };
  const tall = `${wideLabel(20)}${"\n行".repeat(16)}`;
  // 実行
  const closed = renderMapC4PlayingLabel({
    layout,
    wire: "m",
    label: "まとめた関係",
  });
  const unplaced = renderMapC4PlayingLabel({ layout, wire: "w", label: tall });
  const placed = renderMapC4PlayingLabel({
    layout,
    wire: "other",
    label: "二字",
  });
  // 検証
  expect(closed?.html).toContain("map-c4-playing-label");
  expect(closed?.html).toContain('data-wire="m"');
  expect(closed?.html).toContain("left:100px;top:300px");
  expect(closed?.hidden).toEqual([]);
  expect(unplaced?.html).toContain("left:200px;top:100px");
  expect(unplaced?.hidden).toEqual(["other"]);
  expect(placed).toBeUndefined();
});

// 1 行のタイトルの行にも重ねない（正常系）
test("test_place_wire_labels_when_single_line_title", async () => {
  // 準備（上端が 80px、タイトルの行の高さが 36px のグループを通る縦の線）
  const { placeWireLabels } = await loadParts();
  // 実行
  const placed = placeWireLabels({
    layout: {
      width: 400,
      height: 300,
      nodes: [],
      groups: [
        {
          id: "g",
          title: "枠",
          x: 100,
          y: 80,
          w: 200,
          h: 200,
          titleHeight: 36,
          collapsed: false,
          faded: false,
          ancestors: [],
        },
      ],
      wires: [
        plainWire({
          id: "w",
          points: [
            [200, 0],
            [200, 200],
          ],
          label: "線",
        }),
      ],
    },
  });
  // 検証
  const { rect } = defined(placed.get("w"));
  expect(rect.y + rect.h <= 80 || rect.y >= 116).toBe(true);
});

// 用語の意味の HTML を、ツールチップにはそのまま、説明の末尾の行にはリンクを除いて出す（正常系）
test("test_render_map_flow_when_term_markdown", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const { renderMarkdownValue } = await import(
    "../../../../src/markdown-value/markdown-value.part.ts"
  );
  const meaning = renderMarkdownValue({
    markdown: "**JSON** の値。[例](https://example.com/)\n\n- 1 件目\n- 2 件目",
  });
  const args = await plainFlowArgs("flowchart LR\n  a[補足の検査]\n");
  // 実行
  const { tips } = renderMapFlow({
    ...args,
    notes: { a: "補足を参照する" },
    terms: { 補足: meaning },
  });
  // 検証: 用語のツールチップ
  const tip = outerHtml({ html: tips, needle: 'data-tip-for="term:補足"' });
  expect(tip).toContain(meaning);
  // 検証: 説明の末尾の行
  const line = outerHtml({ html: tips, needle: "map-tip-term" });
  expect(line).toContain("：");
  expect(line).toContain("<strong>JSON</strong>");
  expect(line).not.toContain("<a ");
  expect(line).not.toContain("tabindex");
  expect(matches({ text: tips, pattern: /<span\b/g })).toHaveLength(
    matches({ text: tips, pattern: /<\/span>/g }).length,
  );
});

/** 構成図の決まり（形状と往復の線）を指定した、部品『mapの構成図』の引数 */
const ruledFlowArgs = async ({
  source,
  collapsed = [],
  marks = {},
}: {
  source: string;
  collapsed?: string[];
  marks?: FlowchartRules["marks"];
}) => {
  const { wireLookOf } = await loadParts();
  const { parseFlowchart } = await loadFlowchart();
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const layout = layoutMap({
    chart: parseFlowchart(source),
    view: { collapsed, entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
      flowchart: {
        contents: {},
        marks,
        lookOf: wireLookOf({ lines: {} }),
        apart: new Set(),
      },
    },
  });
  return { ...(await plainFlowArgs(source)), layout, collapsed };
};

// 形状の輪郭を SVG で描き、四角は種類の形状の枠線で描く（正常系）
test("test_render_map_flow_when_shapes", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await ruledFlowArgs({
    source: `flowchart LR
  a[四角]:::step --> b{分岐}:::step
  b --> c[(台帳)]`,
  });
  // 実行
  const { html } = renderMapFlow({
    ...args,
    kinds: { step: { label: "処理", icon: "cog", shape: "pill" } },
    colors: { b: "blue" },
  });
  // 検証
  const nodeOf = (id: string) =>
    outerHtml({ html, needle: `data-node="${id}"` });
  expect(nodeTag({ html, id: "a" })).toContain('data-shape="pill"');
  expect(nodeTag({ html, id: "a" })).toContain('data-mermaid-shape="rect"');
  expect(nodeOf("a")).not.toContain("mdmark-node-outline");
  expect(nodeTag({ html, id: "b" })).toContain('data-shape="outline"');
  expect(nodeTag({ html, id: "b" })).toContain('data-mermaid-shape="diam"');
  expect(nodeTag({ html, id: "b" })).toContain('data-color="blue"');
  expect(
    findTag({ html: nodeOf("b"), needle: "mdmark-node-outline" }),
  ).toContain('aria-hidden="true"');
  // 種類の行を持ち、分岐のアイコンを持たない。読み上げでは分岐と伝える
  expect(plainText(nodeOf("b"))).toContain("処理");
  expect(nodeOf("b")).toContain('aria-label="分岐、分岐"');
  expect(nodeOf("c")).toContain("mdmark-node-outline-line");
});

// 輪郭の外側に、変更のバッジと説明のマーカーを配置する（正常系）
test("test_render_map_flow_when_marks_outside", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const both = { info: true, badge: true };
  const args = await ruledFlowArgs({
    source: "flowchart LR\n  a[四角] --> b{分岐}",
    marks: { a: both, b: both },
  });
  // 実行
  const { html } = renderMapFlow({
    ...args,
    notes: { a: "四角の説明", b: "分岐の説明" },
    changes: { a: "added", b: "removed" },
  });
  // 検証
  const nodeOf = (id: string) =>
    outerHtml({ html, needle: `data-node="${id}"` });
  for (const name of ["mdmark-diagram-info", "mdmark-map-change"]) {
    expect(findTag({ html: nodeOf("a"), needle: name })).not.toContain(
      "style=",
    );
    expect(findTag({ html: nodeOf("b"), needle: name })).toMatch(
      /style="[^"]*left:\s*[\d.]+px;\s*top:\s*-?[\d.]+px/,
    );
  }
});

// 名前を描かない形状は、押せる要素が名前と説明のツールチップを指し、マーカーを持たない（正常系）
test("test_render_map_flow_when_unnamed_shape", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = {
    ...(await ruledFlowArgs({
      source: `flowchart LR
  a@{ shape: sm-circ, label: "受付の開始" }:::step --> b[次]
  c@{ shape: fork, label: "並行" } --> b`,
    })),
    kinds: { step: { label: "開始", icon: "cog" } },
    notes: { a: "窓口で受け付ける" },
  };
  // 実行
  const shown = renderMapFlow(args);
  const hintless = renderMapFlow({ ...args, hints: false });
  const linked = renderMapFlow({ ...args, links: { a: "./start.md" } });
  // 検証
  const tipOf = (...[tips, owner]: [string, string]) =>
    outerHtml({ html: tips, needle: `data-tip-for="node:${owner}"` });
  const text = plainText(tipOf(shown.tips, "a"));
  expect(text.indexOf("開始")).toBeLessThan(text.indexOf("受付の開始"));
  expect(text).toContain("窓口で受け付ける");
  expect(plainText(tipOf(shown.tips, "c"))).toBe("並行");
  const node = outerHtml({ html: shown.html, needle: 'data-node="a"' });
  expect(node).not.toContain("mdmark-diagram-info");
  const hit = findTag({ html: node, needle: "mdmark-diagram-node-hit" });
  expect(hit).toContain('data-tip-owner="node:a"');
  expect(hit).toContain("aria-describedby=");
  expect(hit).toContain('aria-label="受付の開始"');
  // hints がオフでは名前のみを出す
  const plain = plainText(tipOf(hintless.tips, "a"));
  expect(plain).toContain("受付の開始");
  expect(plain).not.toContain("窓口");
  // リンク先を持つ形状は、リンクが持ち主になる
  expect(
    findTag({
      html: outerHtml({ html: linked.html, needle: 'data-node="a"' }),
      needle: "mdmark-diagram-node-link",
    }),
  ).toContain('data-tip-owner="node:a"');
});

const ROUND_TRIP = `flowchart LR
  a[画面] -->|送る| b[サーバー]
  b -->|返す| a`;

// 往復の線は 1 本の線で、行ごとに向きのアイコンを持つラベルを描く（正常系）
test("test_render_map_flow_when_round_trip", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  // 実行
  const { html, tips } = renderMapFlow(
    await ruledFlowArgs({ source: ROUND_TRIP }),
  );
  // 検証
  const wires = findTags({ html, needle: 'class="mdmark-diagram-wire"' });
  expect(wires).toHaveLength(1);
  expect(wires[0]).toContain("marker-start");
  expect(wires[0]).toContain("marker-end");
  const label = outerHtml({ html, needle: 'class="mdmark-diagram-label' });
  const rows = matches({
    text: label,
    pattern: /class="mdmark-wire-label-row"/g,
  });
  expect(rows).toHaveLength(2);
  const icons = findTags({ html: label, needle: "<svg" });
  expect(icons).toHaveLength(2);
  for (const icon of icons) expect(icon).toContain('aria-hidden="true"');
  expect(plainText(label)).toBe("送る返す");
  expect(html).toContain(
    'aria-label="画面からサーバーへの線「送る」、サーバーから画面への線「返す」"',
  );
  // 省略も説明も無い線は、ツールチップを持たない
  expect(tips).not.toContain('data-tip-for="a-&gt;b"');
});

// 往復の線の説明は、記載した順に向き・ラベル・説明を並べる（正常系）
test("test_render_map_flow_when_round_trip_notes", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = {
    ...(await ruledFlowArgs({ source: ROUND_TRIP })),
    notes: { "b->a": "結果を返す" },
    annotations: { "b->a": [{ number: 1, html: "失敗した場合を除く" }] },
  };
  // 実行
  const shown = renderMapFlow(args);
  const hintless = renderMapFlow({ ...args, hints: false });
  // 検証
  const tip = outerHtml({ html: shown.tips, needle: 'data-tip-for="a-&gt;b"' });
  const text = plainText(tip);
  const at = [
    "画面からサーバーへ",
    "送る",
    "サーバーから画面へ",
    "返す",
    "結果を返す",
    "注記 1",
    "失敗した場合を除く",
  ].map((part) => text.indexOf(part));
  expect(at).not.toContain(-1);
  expect([...at].sort((...[x, y]) => x - y)).toEqual(at);
  expect(tip).not.toContain('class="mdmark-term-tip-heading">');
  const label = findTag({ html: shown.html, needle: "mdmark-diagram-label" });
  expect(label).toContain('data-tip-owner="a-&gt;b"');
  expect(label).not.toContain("tabindex");
  // 注記の持ち主は、まとめた線の帯 1 つにする
  const owners = findTags({ html: shown.html, needle: "mdmark-note-owner-" });
  expect(owners).toHaveLength(1);
  expect(owners[0]).toContain("map-wire-hit-segment");
  // hints がオフでは、全文がラベルに出ているためツールチップを持たない
  expect(hintless.tips).not.toContain('data-tip-for="a-&gt;b"');
});

// 省略した行を持つ往復の線は、hints がオフでも全文をツールチップに出す（正常系）
test("test_render_map_flow_when_round_trip_truncated", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const long = "利用者が入力した内容を確認して検査へ渡し、結果を記録する処理";
  const args = await ruledFlowArgs({
    source: `flowchart LR\n  a -->|${long}| b\n  b --> a`,
  });
  // 実行
  const { html, tips } = renderMapFlow({ ...args, hints: false });
  // 検証
  const label = plainText(outerHtml({ html, needle: "mdmark-diagram-label" }));
  expect(label).toMatch(/…$/);
  const tip = plainText(
    outerHtml({ html: tips, needle: 'data-tip-for="a-&gt;b"' }),
  );
  expect(tip).toContain(long);
  // ラベルを持たない線は、元と先の名前を出す
  expect(tip).toContain("b → a");
});

// 閉じたグループへまとめた往復の線は、ラベルを出さず、説明を持つ元の線のみを出す（正常系）
test("test_render_map_flow_when_round_trip_collapsed", async () => {
  // 準備
  const { renderMapFlow } = await loadParts();
  const args = await ruledFlowArgs({
    source: `flowchart LR
  subgraph g[処理]
    b[確認]
  end
  a[画面] -->|送る| b
  b -->|返す| a`,
    collapsed: ["g"],
  });
  // 実行
  const { html, tips } = renderMapFlow({
    ...args,
    notes: { "b->a": "結果を返す" },
  });
  // 検証
  expect(
    findTags({ html, needle: 'class="mdmark-diagram-wire"' }),
  ).toHaveLength(1);
  expect(html).not.toContain('class="mdmark-diagram-label');
  const tip = plainText(
    outerHtml({ html: tips, needle: 'data-tip-for="a-&gt;g"' }),
  );
  expect(tip).toContain("確認 → 画面：結果を返す");
  expect(tip).not.toContain("送る");
  expect(html).toContain('aria-label="画面から処理への線、処理から画面への線"');
});

// 線の外観: 設定・補足・linkStyle・変更を適用した後の外観で比べる（正常系）
test("test_wire_look_of", async () => {
  // 準備
  const { wireLookOf } = await loadParts();
  const edge = (...[id, extra = {}]: [string, Partial<FlowEdge>?]) => ({
    id,
    from: "a",
    to: "b",
    arrow: "-->" as const,
    both: false,
    label: undefined,
    ...extra,
  });
  const looks = wireLookOf({
    lines: {
      "-.->": { dash: "dashed" },
      back: { dash: "dashed" },
      "==>": { width: "thick" },
    },
    wireLines: { named: "back" },
    colors: { colored: "blue" },
    changes: { changed: "added" },
    styles: { nodes: {}, wires: { styled: { stroke: "#d33" } } },
  });
  const plain = looks(edge("plain"));
  // 実行・検証
  expect(plain).toBeDefined();
  expect(looks(edge("other", { both: true }))).toBe(plain);
  expect(looks(edge("named"))).toBe(looks(edge("dotted", { arrow: "-.->" })));
  for (const other of [
    edge("dotted", { arrow: "-.->" }),
    edge("thick", { arrow: "==>" }),
    edge("colored"),
    edge("changed"),
    edge("styled"),
    edge("circle", { ends: { to: "circle" } }),
  ])
    expect(looks(other), other.id).not.toBe(plain);
  expect(looks(edge("x", { ends: { to: "circle" } }))).toBe(
    looks(edge("y", { ends: { from: "circle", to: "circle" } })),
  );
  // 向きを持たない線と見えない線は、まとめる対象にしない
  expect(looks(edge("headless", { arrow: "---" }))).toBeUndefined();
  expect(looks(edge("hidden", { invisible: true }))).toBeUndefined();
});
