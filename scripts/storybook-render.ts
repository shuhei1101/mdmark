import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import type { LanguageFn } from "highlight.js";
import hljsCore from "highlight.js/lib/core";
import bashLanguage from "highlight.js/lib/languages/bash";
import cssLanguage from "highlight.js/lib/languages/css";
import diffLanguage from "highlight.js/lib/languages/diff";
import dockerfileLanguage from "highlight.js/lib/languages/dockerfile";
import javascriptLanguage from "highlight.js/lib/languages/javascript";
import jsonLanguage from "highlight.js/lib/languages/json";
import markdownLanguage from "highlight.js/lib/languages/markdown";
import pythonLanguage from "highlight.js/lib/languages/python";
import sqlLanguage from "highlight.js/lib/languages/sql";
import typescriptLanguage from "highlight.js/lib/languages/typescript";
import xmlLanguage from "highlight.js/lib/languages/xml";
import yamlLanguage from "highlight.js/lib/languages/yaml";
import { icons as lucideIcons } from "lucide";
import { CALLOUT_KINDS, renderCallout } from "../src/callout/callout.part.ts";
import { renderCard } from "../src/card/card.part.ts";
import { ATTACHMENT_KINDS } from "../src/card/card.syntax.ts";
import { renderCardGrid } from "../src/card/card-grid.part.ts";
import {
  type CodeLine,
  renderCodeBlock,
  renderCodeWrapToggle,
} from "../src/code-block/code-block.part.ts";
import { syntaxLanguageOf } from "../src/code-block/code-block.syntax.ts";
import {
  CLOSED_LABELS,
  type CommentClosedKind,
  renderCommentBubble,
  renderCommentButton,
  renderCommentForm,
  renderCommentMark,
  renderCommentMarker,
  renderCommentOrphans,
  renderSelectionActions,
} from "../src/comments/comment.part.ts";
import { createCommentBodyDrawer } from "../src/comments/comment-body.ts";
import {
  type CommentListEntry,
  renderCommentList,
} from "../src/comments/comment-list.part.ts";
import { COMPARE_MODES, renderCompare } from "../src/compare/compare.part.ts";
import { SIDE_TOC_MODES } from "../src/config.ts";
import {
  checkDefinitionValue,
  type DiagramDirective,
  definitionWarning,
  isParamDefinition,
  type MdmarkChartDefinition,
  type MdmarkParamDefinition,
  readDefinition,
} from "../src/diagram/definition.ts";
import {
  renderDiagram,
  renderDiagramFrame,
  renderDiagramTip,
} from "../src/diagram/diagram.part.ts";
import { type HintPlacement, renderHint } from "../src/diagram/hint.part.ts";
import { renderMermaidDiagram } from "../src/diagram/mermaid.part.ts";
import { renderParam } from "../src/diagram/param.part.ts";
import { computeDiff } from "../src/diff/compute.ts";
import { renderDiffBlock } from "../src/diff/diff-blocks.part.ts";
import { renderDiffHtml } from "../src/diff/diff-html.part.ts";
import { renderDiffLines } from "../src/diff/diff-lines.part.ts";
import { renderDiffMessage } from "../src/diff/diff-message.part.ts";
import { renderDiffMinimap } from "../src/diff/diff-minimap.part.ts";
import { renderDiffSideBySide } from "../src/diff/diff-side-by-side.part.ts";
import { renderDiffToggle } from "../src/diff/diff-toggle.part.ts";
import { renderRevisionPicker } from "../src/diff/revision-picker.part.ts";
import { renderEmbeddedHtml } from "../src/embedded-html/embedded-html.part.ts";
import { scopeCss } from "../src/embedded-html/scope-css.logic.ts";
import { renderFigure } from "../src/figure/figure.part.ts";
import {
  renderFootnoteRef,
  renderFootnotes,
} from "../src/footnote/footnote.part.ts";
import { renderFrontmatter } from "../src/frontmatter/frontmatter.part.ts";
import { highlightLines } from "../src/highlight-lines.ts";
import { renderBadge } from "../src/inline/badge.part.ts";
import { renderHighlight } from "../src/inline/highlight.part.ts";
import { renderInlineIcon } from "../src/inline/inline-icon.part.ts";
import { renderKbd } from "../src/inline/kbd.part.ts";
import { renderTextColor } from "../src/inline/text-color.part.ts";
import { ALIAS_TYPES } from "../src/knowledge/aliases.ts";
import { renderBacklinks } from "../src/knowledge/backlinks.part.ts";
import { renderTermTip } from "../src/knowledge/term-tip.part.ts";
import { renderLayoutColumns } from "../src/layout/layout-columns.part.ts";
import { renderWide } from "../src/layout/wide.part.ts";
import {
  architectureToFlowchart,
  parseArchitecture,
} from "../src/map/architecture.ts";
import {
  AXIS_GRID_KIND_NAMES,
  type AxisGrid,
  type AxisGridKind,
  axisGridItemOf,
  gitBranchCommits,
  parseAxisGrid,
} from "../src/map/axis-grid.ts";
import { layoutAxisGrid } from "../src/map/axis-grid-layout.ts";
import { c4ToFlowchart, MAP_C4_KINDS, parseC4 } from "../src/map/c4.ts";
import { collectPlainMapProblems } from "../src/map/check.ts";
import {
  classPartInputs,
  classToFlowchart,
  MAP_CLASS_KINDS,
  parseClassDiagram,
} from "../src/map/class-diagram.ts";
import {
  type MapChange,
  type MapData,
  noteTexts,
  parseMapData,
} from "../src/map/data.ts";
import { applyWireShifts } from "../src/map/drag.ts";
import {
  erColumnNotes,
  erFanouts,
  erOverrides,
  erPartRelations,
  erToFlowchart,
  parseErDiagram,
} from "../src/map/er.ts";
import {
  attachedWires,
  neighborKept,
  nodeMarksOf,
  roundTripPackets,
  shortestPathKept,
} from "../src/map/flow-view.ts";
import { type Flowchart, parseFlowchart } from "../src/map/flowchart.ts";
import { lucideIconOf } from "../src/map/icon-names.ts";
import {
  estimateTextWidth,
  type FlowchartRules,
  LABEL_METRICS,
  layoutMap,
  MAP_LAYOUT,
  type MapLayout,
  type MapOverride,
  separateWires,
  splitLines,
  spreadWireEnds,
  textWidth,
} from "../src/map/layout.ts";
import { type MapListItem, renderMapList } from "../src/map/list.part.ts";
import { flowListItems, sequenceListItems } from "../src/map/list.ts";
import {
  type MapBandUnit,
  renderMapArchitecture,
  renderMapAxisGrid,
  renderMapAxisGridLegend,
  renderMapBand,
  renderMapC4Diagram,
  renderMapC4PlayingLabel,
  renderMapClassDiagram,
  renderMapErDiagram,
  renderMapFlow,
  renderMapMindmap,
  renderMapSequence,
  renderMapStateDiagram,
  rewireMapArchitecture,
  rewireMapEr,
  wireLookOf,
} from "../src/map/map.part.ts";
import { mindmapItemOf, parseMindmap } from "../src/map/mindmap.ts";
import { layoutMindmap } from "../src/map/mindmap-layout.ts";
import {
  isUnnamedShape,
  MERMAID_SHAPES,
  type MermaidShape,
} from "../src/map/node-outline.ts";
import {
  DEFAULT_PACKET_STYLE,
  PACKET_FILLS,
  PACKET_PALETTES,
} from "../src/map/packet.ts";
import { parseSequence } from "../src/map/sequence.ts";
import { sequenceRows } from "../src/map/sequence-rows.ts";
import {
  parseStateDiagram,
  statePartInputs,
  stateToFlowchart,
} from "../src/map/state-diagram.ts";
import { renderMarkdownValue } from "../src/markdown-value/markdown-value.part.ts";
import { renderGallery } from "../src/media/gallery.part.ts";
import { renderGif } from "../src/media/gif.part.ts";
import { renderImageFigure } from "../src/media/image.part.ts";
import { renderLightbox } from "../src/media/lightbox.part.ts";
import { renderMedia, renderMediaOpener } from "../src/media/media.part.ts";
import { renderMediaModal } from "../src/media/media-modal.part.ts";
import { render } from "../src/render/index.ts";
import { sanitizeEmbedded } from "../src/render/sanitize.ts";
import { renderBackToTop } from "../src/section/back-to-top.part.ts";
import { renderSection } from "../src/section/section.part.ts";
import { renderSideToc } from "../src/section/side-toc.part.ts";
import { renderToc } from "../src/section/toc.part.ts";
import { renderCollapsible } from "../src/shared/collapsible.part.ts";
import { COLOR_NAMES, type ColorName } from "../src/shared/colors.logic.ts";
import { renderEmbed } from "../src/shared/embed.part.ts";
import { escapeHtml } from "../src/shared/escape.logic.ts";
import {
  iconNodeSvg,
  type MdmarkIconNode,
} from "../src/shared/icon-node.logic.ts";
import { bundledIconNode } from "../src/shared/icons.part.ts";
import {
  arrayOf,
  defined,
  entryOf,
  isBoolean,
  isNumber,
  isRecord,
  isString,
  objectOf,
  oneOf,
  orUndefined,
  recordOf,
} from "../src/shared/narrow.logic.ts";
import { renderNotice } from "../src/shared/notice.part.ts";
import { renderSyntaxWarning } from "../src/shared/syntax-warning.part.ts";
import { renderSteps } from "../src/steps/steps.part.ts";
import { renderRowDetail } from "../src/table/row-detail.part.ts";
import { FILTER_KINDS, TOTAL_CALCS } from "../src/table/table.logic.ts";
import { renderTable } from "../src/table/table.part.ts";
import { warningsOf } from "../src/table/table.syntax.ts";
import { planCellMerges } from "../src/table/table-cells.logic.ts";
import { renderTabs } from "../src/tabs/tabs.part.ts";
import { renderTree, type TreeNode } from "../src/tree/tree.part.ts";
import { renderDocList } from "../src/viewer/doc-list.part.ts";
import { renderView } from "../src/views/view.part.ts";
import {
  LONG_BLOCK_NAME,
  LONG_NAME,
  LONG_TEXT_MAPS,
  ARCH as MAP_ARCH,
  ARCH_DATA as MAP_ARCH_DATA,
  BLOCK as MAP_BLOCK,
  BLOCK_DATA as MAP_BLOCK_DATA,
  C4 as MAP_C4,
  C4_COMPONENT as MAP_C4_COMPONENT,
  C4_CONTAINER as MAP_C4_CONTAINER,
  C4_CONTAINER_DATA as MAP_C4_CONTAINER_DATA,
  C4_DATA as MAP_C4_DATA,
  C4_DEPLOYMENT as MAP_C4_DEPLOYMENT,
  C4_DEPLOYMENT_DATA as MAP_C4_DEPLOYMENT_DATA,
  C4_DYNAMIC as MAP_C4_DYNAMIC,
  C4_DYNAMIC_PLAY as MAP_C4_DYNAMIC_PLAY,
  C4_DYNAMIC_PLAY_DATA as MAP_C4_DYNAMIC_PLAY_DATA,
  CLASS as MAP_CLASS,
  CLASS_DATA as MAP_CLASS_DATA,
  CONFIG as MAP_CONFIG,
  DATA as MAP_DATA,
  ER as MAP_ER,
  ER_DATA as MAP_ER_DATA,
  ER_SUBGRAPH as MAP_ER_SUBGRAPH,
  ER_SUBGRAPH_DATA as MAP_ER_SUBGRAPH_DATA,
  FLOW as MAP_FLOW,
  GANTT as MAP_GANTT,
  GANTT_DATA as MAP_GANTT_DATA,
  GANTT_LAYOUT_DATA as MAP_GANTT_LAYOUT_DATA,
  GIT_GRAPH as MAP_GIT_GRAPH,
  GIT_GRAPH_DATA as MAP_GIT_GRAPH_DATA,
  HEADLESS_BLOCK as MAP_HEADLESS_BLOCK,
  HEADLESS_FLOW as MAP_HEADLESS_FLOW,
  JOURNEY as MAP_JOURNEY,
  JOURNEY_DATA as MAP_JOURNEY_DATA,
  LONG_CLASS as MAP_LONG_CLASS,
  LONG_CLASS_DATA as MAP_LONG_CLASS_DATA,
  MINDMAP as MAP_MINDMAP,
  MINDMAP_DATA as MAP_MINDMAP_DATA,
  MINDMAP_LAYOUT_DATA as MAP_MINDMAP_LAYOUT_DATA,
  SEQUENCE as MAP_SEQUENCE,
  STATE as MAP_STATE,
  STATE_DATA as MAP_STATE_DATA,
  TIMELINE as MAP_TIMELINE,
  TIMELINE_DATA as MAP_TIMELINE_DATA,
} from "../tests/unit/helpers/map.ts";
import { BLOCK_WIRE_LABELS } from "../tests/unit/helpers/map-block-labels.ts";
import {
  FLOW_LABEL_LINE_BREAKS,
  MAP_LINE_BREAKS,
} from "../tests/unit/helpers/map-line-breaks.ts";
import { MAP_LONG_LABELS } from "../tests/unit/helpers/map-long-labels.ts";
import { MAP_OVERFLOW_LABELS } from "../tests/unit/helpers/map-overflow-labels.ts";
import {
  LABELED_C4,
  LABELED_ER,
  LABELED_STATE,
  labeledFlow,
  UNPLACED_C4,
  UNPLACED_ER,
  UNPLACED_FLOW,
} from "../tests/unit/helpers/map-wire-labels.ts";
import { renderMediaError } from "../vscode/src/webview/shared/lib/media-error.ts";

// 描画のインターフェースを外へ出さないための待受アドレス
const RENDER_HOST = "127.0.0.1";
// 待ち受けるポートの範囲
const MIN_PORT = 1;
const MAX_PORT = 65535;
// リポジトリの直下
const REPO_ROOT = resolve(import.meta.dirname, "..");
// 描画のインターフェースの経路: 本文の CSS と、部品の HTML の前置き
const CSS_PATH = "/render/index.css";
const PART_PATH_PATTERN = /^\/render\/([^/]+)$/;
// ストーリーが読み込む、操作を付ける処理の経路と、その元のソース（図の拡大・縮小、表の見出し行と集計の行を留める処理、表のメニューのボタンの位置を合わせる処理、表の列の幅を中身から決める処理、工程に区切った処理を最後まで進める処理、ファイルツリーの注釈の列を統一する処理、動画のリサイズハンドル、タブ名の並びの端のボタン）
const SCRIPT_SOURCES: Record<string, string> = {
  "/render/diagram.js": "src/diagram/diagram.interact.ts",
  "/render/sticky.js": "src/table/table-sticky.interact.ts",
  "/render/tables.js": "src/table/table.interact.ts",
  "/render/table-width.js": "src/table/table-width.interact.ts",
  "/render/layout-steps.js": "src/shared/layout-steps.logic.ts",
  "/render/table-print.js": "src/table/table-print.interact.ts",
  "/render/trees.js": "src/tree/tree.interact.ts",
  "/render/media-resize.js": "src/media/media-resize.interact.ts",
  "/render/tabs.js": "src/tabs/tabs.interact.ts",
};

/** mermaid の図の見本の SVG のフォルダ（`npm run fixtures:mermaid` が記載する） */
const MERMAID_FIXTURES_DIR = join(
  REPO_ROOT,
  "tests",
  "fixtures",
  "mermaid-svg",
);

/** mermaid の図の見本の名前の書式 */
const MERMAID_FIXTURE_NAME = /^[a-z0-9-]+$/;

/** mermaid の図を開いたときの倍率の下限（`src/mermaid.ts` の `MERMAID_MIN_FIT` と同じ値） */
const MERMAID_STORY_MIN_FIT = 0.75;

/** mermaid の図の見本の SVG を読み込む。書式に合わない名前と無い名前は `undefined` */
const readMermaidFixture = (name: string): string | undefined => {
  if (!MERMAID_FIXTURE_NAME.test(name)) {
    return undefined;
  }
  const file = join(MERMAID_FIXTURES_DIR, `${name}.svg`);
  return existsSync(file) ? readFileSync(file, "utf8").trim() : undefined;
};

/** 見本の SVG を種類 `mermaid` の図の枠に入れた HTML を返却する。見本が無ければ `undefined` */
const renderMermaidStory = ({
  svg: svgOption,
  printSvg: printSvgOption,
  title,
}: {
  svg: string;
  printSvg?: string | undefined;
  title: string;
}): string | undefined => {
  const svg = readMermaidFixture(svgOption);
  if (svg === undefined) {
    return undefined;
  }
  const printSvg =
    printSvgOption === undefined
      ? undefined
      : readMermaidFixture(printSvgOption);
  const box = /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  const part = renderMermaidDiagram({
    svg,
    printSvg,
    width: Number(box?.[1] ?? 0),
    height: Number(box?.[2] ?? 0),
  });
  return renderDiagramFrame({
    frame: {
      kind: "mermaid",
      title,
      legend: [],
      fitMin: MERMAID_STORY_MIN_FIT,
      id: "story-mermaid",
    },
    body: part,
  });
};

// 図のストーリーに追加するマーカー: Storybook の `preview.js` が見つけ、描いた直後の倍率（全体が収まる倍率）にする操作を付ける
const DIAGRAM_FIT_MARKER = "<span hidden data-story-fit></span>";

/** 利用側の枠を持つ面（線と影で本文から浮かせる）。図の枠の線を削除する値を指定する */
const FRAMED_SURFACE_STYLE =
  "padding:1rem;border:1px solid var(--mdmark-color-border);border-radius:0.5rem;box-shadow:0 1px 3px rgb(0 0 0 / 0.08);--mdmark-diagram-box-shadow:none";

// 中身を持つ部品に指定する、部品ごとの見本の HTML
const SAMPLE_BODY =
  "<p>中身の見本です。段落が続くときの間隔も確認できます。</p>";
const SAMPLE_IMAGE =
  "<img alt=\"見本の図\" width=\"320\" height=\"120\" src=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='120'%3E%3Crect width='320' height='120' fill='%23d1d9e0'/%3E%3C/svg%3E\">";
const SAMPLE_TABLE =
  "<table><thead><tr><th>列A</th><th>列B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>";

// 図の見本の定義を記載した文書と、見本の名前ごとの `json` のコードブロックが持つキー
const SAMPLE_DOCUMENT = join(
  REPO_ROOT,
  "docs",
  "guide",
  "図を描く",
  "見本.mark.md",
);
const SAMPLE_KEYS: Record<string, string> = {
  "reply-time": '"series"',
  strength: '"knob"',
};

// グラフの種類ごとの見本の定義（棒・円・散布図）。`bar` の 4 系列は、色と塗りの模様の組を全て見せる
const BAR_SAMPLE: MdmarkChartDefinition = {
  type: "bar",
  title: "窓口ごとの問い合わせの件数",
  scope: "10 月の第 2 週",
  updated: "2026-10-17",
  x: { label: "窓口", ticks: ["メール", "フォーム", "チャット", "電話"] },
  y: { label: "件" },
  series: [
    { name: "自動返信", points: [124, 86, 57, 12] },
    { name: "担当者", points: [38, 41, 63, 95] },
  ],
};
const BAR_FOUR_SAMPLE: MdmarkChartDefinition = {
  ...BAR_SAMPLE,
  title: "窓口ごとの問い合わせの件数（週ごと）",
  scope: "10 月",
  updated: "2026-10-31",
  series: [
    { name: "第 1 週", points: [118, 80, 49, 15] },
    { name: "第 2 週", points: [124, 86, 57, 12] },
    { name: "第 3 週", points: [131, 92, 61, 18] },
    { name: "第 4 週", points: [109, 77, 70, 9] },
  ],
};
const PIE_SAMPLE: MdmarkChartDefinition = {
  type: "pie",
  title: "返信の種類の割合",
  scope: "10 月の第 2 週",
  updated: "2026-10-17",
  unit: " 件",
  items: [
    { name: "よくある質問で回答した", value: 186 },
    { name: "担当者へ回した", value: 92 },
    { name: "返信しなかった", value: 22 },
  ],
};
const SCATTER_SAMPLE: MdmarkChartDefinition = {
  type: "scatter",
  title: "本文の長さと返信までの時間",
  scope: "10 月の第 2 週",
  updated: "2026-10-17",
  x: { label: "本文の長さ（字）" },
  y: { label: "分" },
  series: [
    {
      name: "自動返信",
      points: [
        [120, 6],
        [260, 9],
        [410, 11],
        [580, 14],
        [730, 13],
        [900, 18],
      ],
    },
    {
      name: "担当者",
      points: [
        [150, 28],
        [300, 35],
        [450, 41],
        [620, 39],
        [800, 52],
        [960, 58],
      ],
    },
  ],
};

// ヒントのストーリーに出す文
const HINT_TEXT = "返信の種類を 1 つ選ぶ。選べないときは担当者へ回す";

// ノードの `hint` のストーリーに出す文
const NODE_HINT_TEXT =
  "保存と送信のツールだけを持つ MCP サーバー。メールの本文は読み込まず、下書きの ID で頼まれた操作をする";

// ノードの中の `{{単語}}` に出す意味（見本の文書の用語集の表と同じ）
const SAMPLE_TERMS: Record<string, string> = {
  意思決定モデル:
    "選択肢から選ぶ・当てはまるかに回答するだけの、速く安い判断用の AI",
  よくある質問: "問い合わせの多い質問と、その回答をまとめた表",
};

/** 見本の文書から、見本の定義の JSON の文字を取り出す */
const sampleText = (name: string): string => {
  const blocks = [
    ...readFileSync(SAMPLE_DOCUMENT, "utf8").matchAll(
      /```json\n([\s\S]*?)\n```/g,
    ),
  ];
  const key = SAMPLE_KEYS[name];
  const text =
    key === undefined
      ? undefined
      : blocks.map((block) => block[1]).find((block) => block?.includes(key));
  if (text === undefined) {
    throw new Error(`見本の定義が無い: ${name}`);
  }
  return text;
};

// #275 で追加したグラフの種類の見本（モックと同じ定義）
const CHART_SAMPLES_FILE = join(
  REPO_ROOT,
  "docs",
  "mock",
  "refs",
  "275",
  "assets",
  "samples.js",
);

/** モックの見本のスクリプトから、名前 `name` のグラフの定義を取り出す（モックの表の `kind` は定義に含めない） */
const mockChart = (name: string): MdmarkChartDefinition => {
  const window: { mdmarkMockDiagrams: Record<string, unknown> } = {
    mdmarkMockDiagrams: {},
  };
  runInNewContext(readFileSync(CHART_SAMPLES_FILE, "utf8"), { window });
  const found = window.mdmarkMockDiagrams[name];
  if (!isRecord(found)) {
    throw new Error(`モックの見本の定義が無い: ${name}`);
  }
  const { kind: _kind, ...definition } = found;
  return storyValue({
    value: JSON.parse(JSON.stringify(definition)),
    is: isChartDefinitionValue,
  });
};

/** 図のストーリーの操作の指定: 保った高さ（`height`）と、付けた後にフォーカスする要素（`focus`）をマーカーに持たせる */
const storyMarker = ({
  args,
  focus,
}: {
  args: PartArgs;
  focus?: string | undefined;
}): string => {
  const height =
    typeof args["height"] === "number"
      ? ` data-story-height="${textArg(args["height"])}"`
      : "";
  const target = focus === undefined ? "" : ` data-story-focus="${focus}"`;
  return `<span hidden data-story-fit${height}${target}></span>`;
};

/** 系列が上限より多いストーリーの記載の警告: 見本の 6 つの系列に 1 つ追加して読み込ませる */
const tooManySeriesDefinition = (): string => {
  const definition = mockChart("reply-time-6");
  definition.series?.push({ name: "代理店", points: [33, 30, 28, 27, 25] });
  const { message, items } = definitionWarning({
    directive: "chart",
    problems: readDefinition({
      directive: "chart",
      blocks: [JSON.stringify(definition)],
    }).problems,
  });
  return renderSyntaxWarning({ message, items });
};

/** 見本の定義を読み込み、`is` で確認した値 */
const sampleDefinition = <T>({
  name,
  is,
}: {
  name: string;
  is: (value: unknown) => value is T;
}): T => storyValue({ value: JSON.parse(sampleText(name)), is });

/** 定義を読み込めないストーリーの記載の警告: 見本の閉じの `}` を落として読み込ませる */
const invalidDefinition = ({
  directive,
  name,
}: {
  directive: DiagramDirective;
  name: string;
}): string => {
  const text = sampleText(name);
  const broken = text.slice(0, text.lastIndexOf("}"));
  const { message, items } = definitionWarning({
    directive,
    problems: readDefinition({ directive, blocks: [broken] }).problems,
  });
  return renderSyntaxWarning({ message, items });
};

/** `zoom` を指定しないストーリーは、描いた直後に全体が収まる倍率にするマーカーを追加する */
const fitted = ({ html, args }: { html: string; args: PartArgs }): string => {
  return typeof args["zoom"] === "number" ? html : html + DIAGRAM_FIT_MARKER;
};

/** 表示する枠を、今の倍率の図の全体が収まる高さ（図を入れる要素の高さ）にする */
const withFitHeight = (html: string): string => {
  const height =
    /class="mdmark-diagram-sizer" style="width:[^;]+;(height:[^"]+)"/.exec(
      html,
    )?.[1];
  return height === undefined
    ? html
    : html.replace(
        'class="mdmark-diagram-viewport"',
        `class="mdmark-diagram-viewport" style="${height}"`,
      );
};

/** 種類 `mermaid` の図の枠のストーリー。`svg` は見本の名前、`maxHeight` は表示する枠の高さの上限（`--mdmark-diagram-max-height`）を縮め、縦に長い図を枠で切る。`fill` は `data-fill` を持つ `mdmark-map` の要素（高さは `fillHeight`）で包む */
const mermaidFrameStory = (args: PartArgs): string => {
  const frame = fitted({
    html:
      renderMermaidStory({
        svg: typeof args["svg"] === "string" ? args["svg"] : "flowchart",
        title: typeof args["title"] === "string" ? args["title"] : "",
      }) ?? "",
    args,
  });
  const placed =
    args["fill"] === true
      ? fillHost({ html: `<div class="mdmark">${frame}</div>`, args })
      : frame;
  return typeof args["maxHeight"] === "number"
    ? `<div style="--mdmark-diagram-max-height: ${textArg(args["maxHeight"])}px">${placed}</div>`
    : placed;
};

/** `data-fill` を持つ `mdmark-map` の要素（カスタム要素は登録しない）で包む。`fillHeight` が数なら要素の高さにする */
const fillHost = ({ html, args }: { html: string; args: PartArgs }): string => {
  const height =
    typeof args["fillHeight"] === "number"
      ? ` style="height: ${textArg(args["fillHeight"])}px"`
      : "";
  return `<mdmark-map data-fill${height}>${html}</mdmark-map>`;
};

/** 高さに収めたビューのストーリーの要素の高さ（px） */
const VIEW_FILL_HEIGHT = 240;

/** 高さに収めた表のストーリーの要素の高さ（px） */
const TABLE_FILL_HEIGHT = 320;

/** 部品の HTML を class `mdmark` の `div` に入れ、`data-fill` を持つ高さ `height`（px）の `tag` の要素（カスタム要素は登録しない）で包む */
const fillElementHost = ({
  tag,
  height,
  html,
}: {
  tag: "mdmark-table" | "mdmark-view";
  height: number;
  html: string;
}): string =>
  `<${tag} data-fill style="height: ${String(height)}px"><div class="mdmark">${html}</div></${tag}>`;

/** 図の部品のストーリーの引数: 見本・状態 */
const diagramArgs = (
  args: PartArgs,
): {
  zoom?: number;
  fit?: number;
  modal?: boolean;
  resizable?: boolean;
  panelOpen?: boolean;
} => {
  return {
    ...(args["resizable"] === false ? { resizable: false } : {}),
    ...(args["panelOpen"] === true ? { panelOpen: true } : {}),
    ...(typeof args["zoom"] === "number" ? { zoom: args["zoom"] } : {}),
    ...(typeof args["fit"] === "number" ? { fit: args["fit"] } : {}),
    ...(args["modal"] === true ? { modal: true } : {}),
  };
};

/** カードの格子のストーリーで使用する、配布物に入れない Lucide のアイコン */
const CARD_GRID_ICONS: Record<string, MdmarkIconNode> = {
  book: [
    [
      "path",
      {
        d: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",
      },
    ],
  ],
  rocket: [
    ["path", { d: "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" }],
    [
      "path",
      {
        d: "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09",
      },
    ],
    [
      "path",
      {
        d: "M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z",
      },
    ],
    ["path", { d: "M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05" }],
  ],
  clock: [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["path", { d: "M12 6v6l4 2" }],
  ],
};

/** 問い合わせの引数の値を戻す: JSON として読み込める値（配列・オブジェクト・数・真偽値）は JSON として読み込み、読み込めなければ文字列のまま */
const decodeValue = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** 部品の関数に指定する引数 */
type PartArgs = Record<string, unknown>;

// `is` は型の全てのキーを確認し、`isRecord` のみで型を断定しない。`src/` に同じ型の判定の関数があれば、それを使用する
/** ストーリーの args の値を、`is` で確認してから部品の引数の型 `T` として受ける */
const storyValue = <T>({
  value,
  is,
}: {
  value: unknown;
  is: (value: unknown) => value is T;
}): T => {
  if (!is(value)) {
    throw new TypeError("ストーリーの値を読み込めない");
  }
  return value;
};

/** 省略できる表・節の開閉の状態 */
const isCollapseMode = oneOf(["none", "closed", "open"] as const);

/** 閉じた要素の種類（`CLOSED_LABELS` のキー）か */
const isClosedKind = (value: string): value is CommentClosedKind =>
  Object.hasOwn(CLOSED_LABELS, value);

/** `AxisGridSelection` か */
const isAxisGridSelection = objectOf({
  required: {
    kind: oneOf(["item", "branch", "actor"] as const),
    key: isString,
  },
});

/** `CardGridItem` か */
const isCardGridItem = objectOf({
  required: { title: isString },
  optional: {
    href: orUndefined(isString),
    icon: orUndefined(isString),
    description: orUndefined(isString),
  },
});

/** `CodeLine` か */
const isCodeLine = objectOf({
  required: { text: isString },
  optional: {
    kind: orUndefined(
      oneOf(["add", "del", "highlight", "focus", "error", "warning"] as const),
    ),
    indent: orUndefined(isNumber),
    foldLines: orUndefined(isNumber),
    folded: orUndefined(isBoolean),
  },
});

/** `CommentListEntry` か */
const isCommentListEntry = objectOf({
  required: {
    id: isString,
    body: isString,
    createdAt: isString,
    createdAtText: isString,
  },
  optional: {
    docId: orUndefined(isString),
    docTitle: orUndefined(isString),
    quote: orUndefined(isString),
    location: orUndefined(isString),
  },
});

/** `DiffMinimapMark` か */
const isDiffMinimapMark = objectOf({
  required: {
    kind: oneOf(["del", "add"] as const),
    top: isNumber,
    height: isNumber,
  },
});

/** `DiffRevision` か */
const isDiffRevision = objectOf({
  required: { id: isString, at: isString },
  optional: { label: orUndefined(isString), author: orUndefined(isString) },
});

/** `DocListItem` か */
const isDocListItem = objectOf({
  required: { path: isString, title: isString },
});

/** `MapErFanout` か */
const isMapErFanout = objectOf({
  required: { wire: isString, from: isString, to: isString },
});

/** 線の端をつなぐ辺 */
const isMapSide = oneOf(["top", "right", "bottom", "left"] as const);

/** `MapOverride["ends"]` か */
const isMapEnds = orUndefined(
  objectOf({ required: {}, optional: { from: isMapSide, to: isMapSide } }),
);

/** `MdmarkIconNode` か */
const isMdmarkIconNode = arrayOf(
  (
    value: unknown,
  ): value is [string, Record<string, string | number | undefined>] =>
    Array.isArray(value) &&
    value.length === 2 &&
    isString(value[0]) &&
    recordOf(orUndefined((item: unknown) => isString(item) || isNumber(item)))(
      value[1],
    ),
);

/** `MdmarkAlias` か */
const isMdmarkAliasValue = objectOf({
  required: {
    alias_type: oneOf(ALIAS_TYPES.filter((type) => type !== "env")),
    id: isString,
    name: isString,
    aliases: arrayOf(isString),
  },
  optional: {
    description: isString,
    related: arrayOf(isString),
    command: isString,
    cwd: isString,
    url: isString,
    skill: isString,
    tool: isString,
    path: isString,
    avoid: arrayOf(isString),
    replacement: isString,
    row: isString,
    details: arrayOf(
      objectOf({ required: { title: isString, href: isString } }),
    ),
  },
});

/** `SideTocHeading` か */
const isSideTocHeading = objectOf({
  required: { level: oneOf([1, 2, 3] as const), id: isString, text: isString },
  optional: { changed: isBoolean },
});

/** `TermTipDoc` か */
const isTermTipDoc = objectOf({
  required: { title: isString, href: isString },
  optional: { description: isString },
});

/** `TocHeading` か */
const isTocHeading = objectOf({
  required: { level: oneOf([2, 3] as const), id: isString, text: isString },
});

/** `TreeNode` か（`children` は入れ子まで確認する） */
const isTreeNode = (value: unknown): value is TreeNode =>
  objectOf({
    required: { name: isString },
    optional: {
      note: orUndefined(isString),
      children: orUndefined(arrayOf(isTreeNode)),
    },
  })(value);

/** `WarningItem` か */
const isWarningItem = objectOf({
  required: { label: isString, message: isString },
});

/** 脚注の一覧の項目か */
const isFootnoteItem = objectOf({
  required: { number: isNumber, html: isString, refCount: isNumber },
  optional: {
    refs: arrayOf(
      objectOf({ required: { href: isString }, optional: { owner: isString } }),
    ),
  },
});

/** 絞り込みを付ける列か */
const isTableFilter = objectOf({
  required: { column: isNumber, kind: oneOf(FILTER_KINDS) },
  optional: {
    match: oneOf(["any", "all"] as const),
    options: arrayOf(isString),
  },
});

/** 絞り込みの値か */
const isFilterValue = objectOf({
  required: { column: isNumber },
  optional: {
    values: orUndefined(arrayOf(isString)),
    text: orUndefined(isString),
    from: orUndefined(isString),
    to: orUndefined(isString),
  },
});

/** 列と幅の組の並びか */
const isColumnWidths = arrayOf(
  objectOf({ required: { column: isNumber, width: isNumber } }),
);

/** 数の並びか */
const isNumbers = arrayOf(isNumber);

/** 差分の 2 列の行（`SideBySideRow`）か */
const isSideBySideRow = objectOf({
  required: { kind: oneOf(["same", "change", "add", "del"] as const) },
  optional: { before: isString, after: isString },
});

/** 比べた行（`CompareRow`）か */
const isCompareRow = objectOf({
  required: {
    kind: oneOf(["same", "change", "add", "del"] as const),
    unit: oneOf(["block", "line", "row"] as const),
  },
  optional: { before: isString, after: isString, merged: isString },
});

/** `TableOptions` か */
const isTableOptions = objectOf({
  required: { features: arrayOf(isString) },
  optional: {
    kind: orUndefined(oneOf(["default", "data", "plain"] as const)),
    columns: orUndefined(arrayOf(isString)),
    rows: orUndefined(arrayOf(arrayOf(isString))),
    filters: orUndefined(arrayOf(isTableFilter)),
    collapse: orUndefined(isCollapseMode),
    title: orUndefined(isString),
    rowCount: orUndefined(isNumber),
    sort: orUndefined(
      objectOf({
        required: {
          column: isNumber,
          direction: oneOf(["ascending", "descending"] as const),
        },
      }),
    ),
    overflow: orUndefined(isBoolean),
    menuSpace: orUndefined(isBoolean),
    pinned: orUndefined(isNumbers),
    unpinned: orUndefined(isNumbers),
    pinMode: orUndefined(oneOf(["each", "through"] as const)),
    openFilter: orUndefined(isNumber),
    filterValues: orUndefined(arrayOf(isFilterValue)),
    hide: orUndefined(isNumbers),
    hiddenColumns: orUndefined(isNumbers),
    openColumns: orUndefined(isBoolean),
    openMenu: orUndefined(isBoolean),
    totals: orUndefined(
      arrayOf(
        objectOf({ required: { column: isNumber, calc: oneOf(TOTAL_CALCS) } }),
      ),
    ),
    copyState: orUndefined(oneOf(["idle", "copied", "failed"] as const)),
    rowIds: orUndefined(arrayOf(isString)),
    targetRow: orUndefined(isNumber),
    shownTotals: orUndefined(arrayOf(oneOf(TOTAL_CALCS))),
    openTotals: orUndefined(isBoolean),
    openCopy: orUndefined(isBoolean),
    copyFallback: orUndefined(
      objectOf({
        required: {
          format: oneOf(["markdown", "tsv"] as const),
          text: isString,
        },
      }),
    ),
    rowLinkNotice: orUndefined(oneOf(["copied", "failed"] as const)),
    long: orUndefined(isNumbers),
    noSort: orUndefined(isNumbers),
    sortOrder: orUndefined(recordOf(recordOf(isNumber))),
    narrowHide: orUndefined(
      arrayOf(objectOf({ required: { column: isNumber, maxWidth: isNumber } })),
    ),
    narrowHidden: orUndefined(isNumbers),
    valignTop: orUndefined(isNumbers),
    widthRanges: orUndefined(
      arrayOf(
        objectOf({
          required: { column: isNumber },
          optional: { min: isNumber, max: isNumber },
        }),
      ),
    ),
    autoWidths: orUndefined(isColumnWidths),
    printWidth: orUndefined(isNumber),
    printBreak: orUndefined(isNumbers),
    body: orUndefined(isString),
    id: orUndefined(isString),
    highlight: orUndefined(
      arrayOf(
        objectOf({ required: { column: isNumber, color: oneOf(COLOR_NAMES) } }),
      ),
    ),
    rowColors: orUndefined(
      arrayOf(
        (value: unknown): value is ColorName | null =>
          value === null || oneOf(COLOR_NAMES)(value),
      ),
    ),
    pin: orUndefined(isNumbers),
    unpin: orUndefined(isNumbers),
    widths: orUndefined(isColumnWidths),
    resizing: orUndefined(isNumber),
    wide: orUndefined(isNumbers),
    check: orUndefined(isNumbers),
    tree: orUndefined(isNumber),
    order: orUndefined(isNumbers),
    dragging: orUndefined(
      objectOf({
        required: {
          column: isNumber,
          target: isNumber,
          side: oneOf(["before", "after"] as const),
        },
      }),
    ),
    treeType: orUndefined(isNumber),
    treeRequired: orUndefined(isNumber),
    treeDefault: orUndefined(isNumber),
    collapsedPaths: orUndefined(arrayOf(isString)),
    treeFilter: orUndefined(isString),
    selectedPath: orUndefined(isString),
    example: orUndefined(
      objectOf({
        required: {
          heading: isString,
          tabs: arrayOf(
            objectOf({
              required: { name: isString },
              optional: {
                lines: arrayOf(
                  objectOf({
                    required: { text: isString },
                    optional: { path: isString },
                  }),
                ),
              },
            }),
          ),
        },
        optional: { active: isNumber, hidden: isBoolean },
      }),
    ),
    headRows: orUndefined(
      arrayOf(
        arrayOf(
          objectOf({
            required: { html: isString, column: isNumber },
            optional: { rowspan: isNumber, colspan: isNumber },
          }),
        ),
      ),
    ),
    rowHeader: orUndefined(isNumber),
    mergeColumns: orUndefined(isNumbers),
    rawCsv: orUndefined(isString),
    rawShown: orUndefined(isBoolean),
    columnKeys: orUndefined(arrayOf(isString)),
    rowKeys: orUndefined(arrayOf(isString)),
    pressable: orUndefined(isBoolean),
    focusRow: orUndefined(isNumber),
    focusCell: orUndefined(
      objectOf({ required: { row: isNumber, column: isNumber } }),
    ),
    editable: orUndefined(isNumbers),
    editing: orUndefined(
      objectOf({
        required: { row: isNumber, column: isNumber, value: isString },
      }),
    ),
    addRow: orUndefined(isBoolean),
    rowClasses: orUndefined(arrayOf(isString)),
    cellClasses: orUndefined(
      arrayOf(
        objectOf({
          required: { row: isNumber, column: isNumber, className: isString },
        }),
      ),
    ),
    lockedRows: orUndefined(isNumbers),
    selectedRow: orUndefined(isNumber),
    addInput: orUndefined(
      objectOf({
        required: {
          id: isString,
          keyTitle: isString,
          key: isString,
          fields: arrayOf(
            objectOf({ required: { label: isString, value: isString } }),
          ),
          error: isString,
        },
      }),
    ),
    pager: orUndefined(
      objectOf({
        required: { page: isNumber, pageSize: isNumber, total: isNumber },
      }),
    ),
    arrayColumns: orUndefined(isNumbers),
    arrayValues: orUndefined(arrayOf(recordOf(arrayOf(isString)))),
  },
});

/** `renderView` の引数か */
const isViewArgs = objectOf({
  required: {
    columns: arrayOf(isString),
    items: arrayOf(arrayOf(isString)),
    id: isString,
  },
  optional: {
    group: orUndefined(isString),
    mode: orUndefined(oneOf(["board", "table"] as const)),
    filters: orUndefined(arrayOf(isTableFilter)),
    filterValues: orUndefined(arrayOf(isFilterValue)),
    openFilter: orUndefined(isNumber),
    icons: orUndefined(recordOf(isString)),
    boardDisabled: orUndefined(isString),
    keys: orUndefined(arrayOf(isString)),
    cardSlots: orUndefined(isBoolean),
    selected: orUndefined(isString),
    order: orUndefined(arrayOf(isString)),
    columnEmptyText: orUndefined(recordOf(isString)),
    boardColumns: orUndefined(
      recordOf(
        objectOf({
          required: {},
          optional: {
            count: orUndefined(isNumber),
            footer: orUndefined(isBoolean),
          },
        }),
      ),
    ),
    viewSwitch: orUndefined(isBoolean),
    filterDrawer: orUndefined(isBoolean),
    stacked: orUndefined(isBoolean),
    dragScroll: orUndefined(isBoolean),
    sortOrder: orUndefined(recordOf(recordOf(isNumber))),
  },
});

/** `chart` のマーカーと同じ確認を通る、グラフの定義か */
const isChartDefinitionValue = (
  value: unknown,
): value is MdmarkChartDefinition => {
  const { ok, definition } = checkDefinitionValue({
    directive: "chart",
    value,
  });
  return ok && definition !== undefined && !isParamDefinition(definition);
};

/** `param` のマーカーと同じ確認を通る、操作できる部品の定義か */
const isParamDefinitionValue = (
  value: unknown,
): value is MdmarkParamDefinition => {
  const { ok, definition } = checkDefinitionValue({
    directive: "param",
    value,
  });
  return ok && definition !== undefined && isParamDefinition(definition);
};

/** ストーリーの値を文字にする。問い合わせの値は JSON として読み込める値が数・真偽値になるため、文字・数・真偽値は文字に戻し、ほかは空にする */
const textArg = (value: unknown): string =>
  typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : "";

/** 文字ならその文字、ほかは `undefined` */
const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** 真偽値ならその値、ほかは `undefined` */
const optionalFlag = (value: unknown): boolean | undefined =>
  typeof value === "boolean" ? value : undefined;

/** 数ならその値、ほかは `undefined` */
const optionalNumber = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

// 画像・動画・音声のストーリーが `src` に記載するファイルの配置場所（モックと同じ見本）
const SAMPLE_MEDIA_DIR = join(
  REPO_ROOT,
  "docs",
  "mock",
  "refs",
  "263",
  "assets",
  "media",
);

// 見本のファイルの拡張子ごとの MIME タイプ
const SAMPLE_MEDIA_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  gif: "image/gif",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
};

/** リサイズハンドルを持つ動画のストーリーに、ハンドルの状態のマーカーを付ける（preview がハンドルを付けて状態にする） */
const mediaResizeMarker = (args: Record<string, unknown>): string => {
  if (args["resizable"] !== true) {
    return "";
  }
  const state =
    typeof args["resizeState"] === "string" ? args["resizeState"] : "idle";
  return `<span data-story-media-resize="${escapeHtml(state)}" hidden></span>`;
};

/** ストーリーの `src` に記載した見本のファイルを data: URL にする（`#` の後ろは除く）。見本に無い名前はそのまま返却する */
const sampleMedia = (src: unknown): string => {
  const name = textArg(src).split("#", 1)[0] ?? "";
  const type = SAMPLE_MEDIA_TYPES[name.slice(name.lastIndexOf(".") + 1)];
  if (type === undefined || name.includes("/")) {
    return textArg(src);
  }
  try {
    const data = readFileSync(join(SAMPLE_MEDIA_DIR, name)).toString("base64");
    return `data:${type};base64,${data}`;
  } catch {
    return name;
  }
};

// 回り込みを見せるストーリーで図の後ろに配置する段落
const WRAP_PARAGRAPH =
  "<p>図の横に回り込む本文の見本です。段落が図の高さを超えて続くときは、図の下から本文の幅いっぱいに戻ります。回り込みの幅と余白を確認するため、何行かに折り返す長さの文を配置しています。</p>";

// ギャラリーの見本の列の数（部品の既定と同じ）
const GALLERY_DEFAULT_COLS = 2;

// 見本の SVG から大きさを読み込めないときの画像の大きさ
const DEFAULT_SAMPLE_SIZE = { width: 320, height: 180 };

// ギャラリーのストーリーに並べる画像
const GALLERY_SAMPLES = [
  "step-1.svg",
  "step-2.svg",
  "step-3.svg",
  "step-4.svg",
];

// 番号を付けたギャラリーのストーリーに並べる画像と、その小さな番号の文字
const NUMBERED_GALLERY_SAMPLES = [
  { src: "screen-light.svg", caption: "明るい配色", letter: "a" },
  { src: "screen-dark.svg", caption: "暗い配色", letter: "b" },
];

/** 画像の図のストーリーの引数のうち、キャプション・幅・高さの上限 */
const storyImageSize = (
  args: PartArgs,
): { caption?: string; width?: string; maxHeight?: string } => ({
  ...(args["caption"] === undefined
    ? {}
    : { caption: textArg(args["caption"]) }),
  ...(args["width"] === undefined ? {} : { width: textArg(args["width"]) }),
  ...(args["maxHeight"] === undefined
    ? {}
    : { maxHeight: textArg(args["maxHeight"]) }),
});

/** 画像の図のストーリーの引数から、見本の画像を適用した画像の図を描く */
const storyImageFigure = (args: PartArgs): string => {
  const align = storyValue({
    value: args["align"],
    is: orUndefined(oneOf(["left", "center", "right"] as const)),
  });
  const html = renderImageFigure({
    src: sampleMedia(args["src"]),
    alt: textArg(args["alt"] ?? ""),
    ...storyImageSize(args),
    ...(align === undefined ? {} : { align }),
    lightbox: args["lightbox"] !== false,
    ...(args["only"] === undefined
      ? {}
      : {
          only: storyValue({
            value: args["only"],
            is: oneOf(["light", "dark"] as const),
          }),
        }),
    ...(args["id"] === undefined ? {} : { id: textArg(args["id"]) }),
    ...(args["label"] === undefined ? {} : { label: textArg(args["label"]) }),
  });
  return align === "left" || align === "right"
    ? `${html}${WRAP_PARAGRAPH}`
    : html;
};

/** ギャラリーのストーリーの HTML（`numbered` のときは 2 枚に番号を付ける） */
const storyGallery = ({
  cols,
  numbered,
}: {
  cols: number;
  numbered: boolean;
}): string => {
  const body = numbered
    ? NUMBERED_GALLERY_SAMPLES.map(({ src, caption, letter }) =>
        renderImageFigure({
          src: sampleMedia(src),
          alt: caption,
          caption,
          id: `fig-schemes-${letter}`,
          label: `図 2${letter}`,
        }),
      ).join("")
    : GALLERY_SAMPLES.map((...[src, index]) =>
        renderImageFigure({
          src: sampleMedia(src),
          alt: `手順 ${String(index + 1)} の画面`,
          caption: `手順 ${String(index + 1)}`,
        }),
      ).join("");
  return renderGallery({ cols, body });
};

/** ライトボックスのストーリー: 閉じた `dialog` を開いた状態で文書の中に配置し、倍率を掛けた大きさで画像を描く */
const storyLightbox = (args: PartArgs): string => {
  const zoom = typeof args["zoom"] === "number" ? args["zoom"] : undefined;
  const html = renderLightbox({
    src: sampleMedia(args["src"]),
    alt: textArg(args["alt"] ?? ""),
    ...(args["caption"] === undefined
      ? {}
      : { caption: textArg(args["caption"]) }),
    index: Number(args["index"]),
    total: Number(args["total"]),
    ...(zoom === undefined ? {} : { zoom }),
  });
  const scale = zoom ?? 1;
  const size = sampleImageSize(args["src"]);
  return html
    .replace(
      '<dialog class="mdmark-lightbox"',
      '<dialog open class="mdmark-lightbox" style="position: static; width: 100%; height: 26rem"',
    )
    .replace(
      'class="mdmark-lightbox-stage"',
      `class="mdmark-lightbox-stage${scale > 1 ? " is-zoomed" : ""}"`,
    )
    .replace(
      '<div class="mdmark-lightbox-sizer">',
      `<div class="mdmark-lightbox-sizer" style="width: ${String(size.width * scale)}px; height: ${String(size.height * scale)}px">`,
    )
    .replace(
      /(<div class="mdmark-lightbox-sizer"[^>]*><img )/,
      `$1style="width: ${String(size.width)}px; height: ${String(size.height)}px; transform: scale(${String(scale)})" `,
    );
};

/** 見本の SVG の `width`・`height` を読み込む（読み込めなければ `DEFAULT_SAMPLE_SIZE`） */
const sampleImageSize = (src: unknown): { width: number; height: number } => {
  const name = textArg(src).split("#", 1)[0] ?? "";
  try {
    const svg = readFileSync(join(SAMPLE_MEDIA_DIR, name), "utf8");
    const width = Number(/\bwidth="(\d+)"/.exec(svg)?.[1]);
    const height = Number(/\bheight="(\d+)"/.exec(svg)?.[1]);
    if (width > 0 && height > 0) {
      return { width, height };
    }
  } catch {
    // 見本に無い名前は既定の大きさにする
  }
  return DEFAULT_SAMPLE_SIZE;
};

/** 本文の文字の色のストーリー: 文字の中の `[文字](URL)` をリンクにする */
const storyTextColor = (args: PartArgs): string => {
  const text = textArg(args["text"] ?? "").replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2">$1</a>',
  );
  return `<p>${renderTextColor({ color: storyValue({ value: args["color"], is: oneOf(COLOR_NAMES) }), text })}</p>`;
};

/** 中身を持つ部品の中身: ストーリーの引数 `body` があればそれ、無ければ見本 */
const bodyOf = ({
  args,
  sample,
}: {
  args: PartArgs;
  sample: string;
}): string => {
  return typeof args["body"] === "string" ? args["body"] : sample;
};

// 差分のストーリーの見本: 行の差分に使用する前と後の Markdown
const DIFF_TEXT_BEFORE =
  "# 問い合わせ窓口の週の報告\n\nよくある質問の差分は、担当者が週に 1 回確かめます。\n削除する行\n終わり\n";
const DIFF_TEXT_AFTER =
  "# 問い合わせ窓口の週の報告\n\nよくある質問の変更は、担当者が週に 1 回確かめます。\n終わり\n追加する行\n";
const DIFF_LONG_BEFORE =
  "返信の下書きは https://example.com/inquiry/workspace/drafts/2026/10/second-week/answers-from-faq-table に配置します。\n";
const DIFF_LONG_AFTER =
  "返信の下書きは https://example.com/inquiry/workspace/drafts/2026/10/second-week/answers-from-frequently-asked-questions-table に配置します。\n";

/** 埋め込んだ HTML の範囲を 1 つ持つ Markdown。表のメール欄の件数を引数で変える */
const diffTable = ({
  mail,
  extra = "",
}: {
  mail: number;
  extra?: string;
}): string => {
  return `<!-- html -->\n\`\`\`html\n<table><tr><th>窓口</th><th>件数</th></tr><tr><td>メール</td><td>${String(mail)}</td></tr>${extra}</table>\n\`\`\`\n<!-- /html -->\n`;
};

// 埋め込んだ HTML の差分の見本: 前と後の Markdown
const DIFF_HTML_SAMPLES: Record<string, { before: string; after: string }> = {
  table: { before: diffTable({ mail: 120 }), after: diffTable({ mail: 150 }) },
  added: {
    before: "# タイトル\n",
    after: `# タイトル\n${diffTable({ mail: 150 })}`,
  },
  unchanged: {
    before: `${diffTable({ mail: 120 })}前の段落\n`,
    after: `${diffTable({ mail: 120 })}後の段落\n`,
  },
  script: {
    before: diffTable({
      mail: 120,
      extra:
        '<tr><td><button onclick="alert(1)">数える</button><script>alert(1)</script></td></tr>',
    }),
    after: diffTable({
      mail: 150,
      extra:
        '<tr><td><button onclick="alert(1)">数える</button><script>alert(1)</script></td></tr>',
    }),
  },
};

// 差分のストーリーで前と後に出すリビジョンの説明
const DIFF_STORY_LABELS = {
  before: "2026/10/18 09:12 初版（佐藤）",
  after: "2026/10/19 16:40 件数を修正する（鈴木）",
};

/** 差分の見本を比べる。単語の区切りは `Intl.Segmenter`（`ja`・`word`）で、`char` の見本だけ持たないことにして 1 文字ずつ比べる */
const storyDiff = ({
  before,
  after,
  segmented,
}: {
  before: string;
  after: string;
  segmented: boolean;
}) => {
  return computeDiff({
    before,
    after,
    segmenter: segmented
      ? new Intl.Segmenter("ja", { granularity: "word" })
      : undefined,
  });
};

/** 差分の行のストーリー */
const storyDiffLines = (args: PartArgs): string => {
  const sample = textArg(args["sample"]);
  const [before, after] =
    sample === "long"
      ? [DIFF_LONG_BEFORE, DIFF_LONG_AFTER]
      : sample === "html"
        ? [
            `${DIFF_TEXT_BEFORE}${diffTable({ mail: 120 })}`,
            `${DIFF_TEXT_AFTER}${diffTable({ mail: 150 })}`,
          ]
        : [DIFF_TEXT_BEFORE, DIFF_TEXT_AFTER];
  const result = storyDiff({ before, after, segmented: sample !== "char" });
  return renderDiffLines({
    blocks: result.blocks.map((block) =>
      block.type === "html"
        ? {
            ...block,
            before:
              block.before &&
              sanitizeEmbedded({ html: block.before, onText: (t) => t }),
            after:
              block.after &&
              sanitizeEmbedded({ html: block.after, onText: (t) => t }),
          }
        : block,
    ),
    sides: "side",
    labels: DIFF_STORY_LABELS,
  });
};

/** 埋め込んだ HTML の差分のストーリー */
const storyDiffHtml = (args: PartArgs): string => {
  const sample =
    DIFF_HTML_SAMPLES[textArg(args["sample"])] ?? DIFF_HTML_SAMPLES["table"];
  const result = storyDiff({
    before: sample?.before ?? "",
    after: sample?.after ?? "",
    segmented: true,
  });
  const block = result.blocks.find((candidate) => candidate.type === "html");
  if (block?.type !== "html") {
    throw new Error("埋め込んだ HTML の範囲が無い見本");
  }
  const safe = ({ html, label }: { html: string | null; label: string }) =>
    html === null
      ? null
      : { label, html: sanitizeEmbedded({ html, onText: (text) => text }) };
  return renderDiffHtml({
    changed: block.changed,
    view: args["view"] === "rendered" ? "rendered" : "source",
    sides: args["sides"] === "stack" ? "stack" : "side",
    lines: renderDiffLines({
      blocks: [{ type: "lines", lines: block.lines }],
      sides: "side",
    }),
    before: safe({ html: block.before, label: DIFF_STORY_LABELS.before }),
    after: safe({ html: block.after, label: DIFF_STORY_LABELS.after }),
  });
};

// コメントのボタン・入力欄・吹き出しのストーリーに追加する規則: 本物は `document.body` の直下で `position: fixed` だが、ストーリーではその場に配置する
/** 選んだ箇所のボタンのストーリーのアイコン: 配布物にまとめたアイコン → lucide のパッケージの順に探す（ストーリーは Lucide のモジュールを読み込まない） */
const storyIconSvg = (name: string): string | undefined => {
  const pascal = name.replace(
    /(^|-)([a-z0-9])/g,
    (...[, , c]: [_: string, __: string, c: string]) => c.toUpperCase(),
  );
  const node =
    bundledIconNode(name) ?? entryOf({ table: lucideIcons, key: pascal });
  return node === undefined ? undefined : iconNodeSvg(node);
};

/** ストーリーで余白のマーカーを重ねる本文の段落 */
const OVERLAID_PARAGRAPH =
  "テーマの変数は描く先の要素ごとに上書きでき、利用側が層の外で記載した値が mdmark の既定より優先されます。狭い幅では余白のマーカーが本文の右端に重なります。";

const STATIC_POPOVER_STYLE =
  "<style>.mdmark-comment-add,.mdmark-comment-popover{position:static;max-width:100%}</style>";

// 部品の id から、部品の関数を呼ぶ表
/** 範囲のスクリプトと CSS のストーリー: 通し番号 `scope` の範囲に、根の要素の中に限った `css` の `style` と、実行しない `script` の `template` を配置し、範囲の外に同じ class のノードを持つ範囲を続ける。`opened` のときは根の要素に class `is-open` を付ける */
const rangeScopeStory = (args: PartArgs): string => {
  const scope = Number(args["scope"]);
  const css = typeof args["css"] === "string" ? args["css"] : "";
  // 問い合わせの値は JSON として読み込んだ後に届く
  const script =
    typeof args["script"] === "object" && args["script"] !== null
      ? storyValue({
          value: args["script"],
          is: objectOf({ required: { lang: isString, code: isString } }),
        })
      : undefined;
  const opened = args["opened"] === true ? " is-open" : "";
  const style =
    css === ""
      ? ""
      : `<style class="mdmark-html-style">${scopeCss({ css, scope })}</style>`;
  const template = script
    ? `<template class="mdmark-html-script" data-lang="${escapeHtml(script.lang)}">${escapeHtml(script.code)}</template>`
    : "";
  return `<div class="mdmark-html${opened}" data-html-scope="${String(scope)}">${style}<div class="box">範囲のノード</div>${template}</div>${renderEmbeddedHtml({ html: '<div class="box">範囲の外のノード</div>' })}`;
};

/** map のシーケンス図の全ての矢印の種類と autonumber の見本 */
const MAP_SEQUENCE_ARROWS = `sequenceDiagram
  autonumber
  participant A as 送り手
  participant B as 受け手
  A->B: 実線
  A-->B: 点線
  A->>B: 塗った矢じり
  A-->>B: 点線と塗った矢じり
  A-xB: 失敗
  A--xB: 点線の失敗
  A-)B: 非同期
  A--)B: 点線の非同期
  A<<->>B: 両向き
  A<<-->>B: 点線の両向き
`;

/** map のシーケンス図の名前が 2 行の参加者の見本 */
const MAP_SEQUENCE_TALL = `sequenceDiagram
  participant A as 利用側のページの描画の処理
  participant B as mount
  A->>B: 設定と Markdown
  B-->>A: 描いた文書
`;

/** map のシーケンス図の、自分へのメッセージを持つ見本 */
const MAP_SEQUENCE_SELF = `sequenceDiagram
  participant node as 動画作成ノード
  participant am as aituber の MCP
  node->>am: request_job
  am-->>node: ジョブ ID
  node->>node: 完了ファイルを上限の時間まで待つ
  node->>am: get（ジョブ）
`;

/** map のシーケンス図の、`actor` の参加者を持つ見本 */
const MAP_SEQUENCE_ACTOR = `sequenceDiagram
  actor U as 読者
  participant P as 利用側のページ
  U->>P: 文書を開く
  P-->>U: 描いた文書
`;

/** 範囲の外の純粋な Mermaid の、種類を持たないノードだけの構成図の見本 */
const MAP_FLOW_PLAIN = `flowchart LR
  A[問い合わせを受ける] --> B{担当がいるか}
  B -->|いる| C[担当へ回す]
  B -->|いない| D[一次回答を返却する]
`;

/** 同じグループの同じ列に並ぶ 3 つのノードから、別のグループのノードへ 1 本ずつ線を引く構成図の見本 */
/** 部品設計『mapの構成図』の状態 Styled の Mermaid（モック plain-mermaid-style の「style と classDef を持つ flowchart」） */
const MAP_FLOW_STYLED = `flowchart LR
  A[要望を受ける] --> B{対応するか}
  B -->|する| C[計画へ記載する]
  B -->|しない| D[理由を返却する]
  B -->|保留| E[後で決める]
  style A fill:#f9f,stroke:#c3c
  classDef warn fill:#ffe08a,stroke:#b8860b
  class D warn
  E:::warn
  linkStyle 1 stroke:#d33`;

/** 部品設計『mapの構成図』の状態 WireEndsAndShapes の Mermaid */
/** 1 つのノードから同じ長さの 3 本の線が出る図（データの印の見た目のストーリー） */
const MAP_FLOW_PACKET_VARIETY = `flowchart LR
  hub[hub] --> a[A]
  hub --> b[B]
  hub --> c[C]`;

/** ノード 1 つに色を指定し、線のラベルを持つ図（出発点のノードの色の印のストーリー） */
const MAP_FLOW_PACKET_SOURCE = `flowchart LR
  hub[hub] -->|設定を読む| a[A]
  hub --> b[B]
  a --> c[C]
  style hub fill:#dbeafe,stroke:#1d4ed8`;

/** 横の線と縦の線に、線より長いラベルを持つ図 */
const MAP_FLOW_LONG_LABEL = `flowchart LR
  a[入力] -->|設定ファイルと索引を読み込んで検査してから渡す| b[点検]
  a -->|結果| c[出力]
  subgraph g[配置]
    direction TB
    d[本文] -->|補足を読み取る| e[図]
  end
  a --> d`;

/** 左下のノードの右の辺から右上のノードの下の辺へ入る L 字の線と、つながらないノードの図 */
const MAP_FLOW_ROUTE = `flowchart LR
  a[左下] --> c[右上]
  x[つながらない]`;

/** L 字の線の図のノードの位置と線の端 */
const MAP_FLOW_ROUTE_OVERRIDES = {
  a: { pos: { x: 0, y: 200 } },
  c: { pos: { x: 280, y: 0 } },
  x: { pos: { x: 520, y: 100 } },
  "a->c": { ends: { from: "right" as const, to: "bottom" as const } },
};

/** 矢じりの無い線の見本の、設定の `map.lines`（矢じりの無い線は、対になる矢印の外観で描く） */
const MAP_FLOW_HEADLESS_LINES = {
  "-->": { color: "blue" },
  "-.->": { dash: "dotted", head: "open" },
  "==>": { width: "thick" },
} satisfies Parameters<typeof renderMapFlow>[0]["lines"];

const MAP_FLOW_WIRE_ENDS = `flowchart LR
  A[受付] --o B[確認]
  A --x C[却下]
  B ~~~ C
  A ---->|長い線| G[保管]
  L[/入力/] --> M[\\出力\\]
  N[/台形\\] --> O(((終了)))
  P@{ shape: doc, label: "文書" } --> L`;

/** アーキテクチャ図の ExternalIcon: 対応表にある外部のアイコン集の名前と、対応の無い名前の service */
const MAP_ARCH_EXTERNAL = `architecture-beta
  group app(cloud)[アプリ]
  service fn(logos:aws-lambda)[関数] in app
  service x(logos:no-such-icon)[外部] in app
  fn:R --> L:x`;

/** 構成図の IconsAndShapes のノードの画像（`data:` の SVG） */
const STORY_NODE_IMAGE = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="28" viewBox="0 0 56 28"><rect width="56" height="28" rx="6" fill="#0f766e"/><text x="28" y="19" font-size="13" text-anchor="middle" fill="#ffffff">LOGO</text></svg>',
).toString("base64")}`;

/** 構成図の IconsAndShapes の読み込めない画像のパス */
const STORY_BROKEN_NODE_IMAGE = "missing-node-image.png";

/** 構成図の IconsAndShapes: アイコン・画像・円柱・対応の無いアイコンの名前・読み込めない画像のノード（モック `docs/mock/components/map-node-shapes/` の「アイコン・画像・円柱のノード（#911）」） */
const MAP_FLOW_ICONS_SHAPES = `flowchart LR
  A@{ icon: "fa:database", label: "顧客" }
  B@{ img: "${STORY_NODE_IMAGE}", label: "ロゴ" }
  C[(保存先)]
  D@{ shape: cyl, label: "控え" }
  E@{ icon: "mdi:queue-unknown", label: "待ち行列" }
  F@{ img: "${STORY_BROKEN_NODE_IMAGE}", label: "読めない画像" }
  A --> B
  B --> C
  C --> D
  A --> E
  E --> F`;

/** 構成図の DecisionNode: 分岐のノードと、30 文字を超える名前の分岐のノードを通常のノードと並べた */
const MAP_FLOW_DECISION = `flowchart LR
  a[問い合わせを受け取る] --> b{保存先を持つか}
  b -->|持つ| c[保存する]
  b -->|持たない| d{問い合わせの内容が既存の手順書と保存先のどちらにも当てはまらないか}
  d --> e[担当へ回す]`;

/** 構成図の SharedSide: 1 つのノードの下の辺から 4 本、上の辺に 2 本の線が出入りする（モック `docs/mock/components/map-wire-ports/` の `FAN`） */
const MAP_FLOW_SHARED_SIDE = `flowchart TB
  hub[mount] --> a[表]
  hub --> b[図]
  hub --> c[注意書き]
  hub --> d[コードブロック]
  x[設定] --> hub
  y[索引] --> hub
`;

const MAP_FLOW_PARALLEL = `flowchart LR
  subgraph A [A]
    a1
    a2
    a3
  end
  subgraph B [B]
    b1
    b2
    b3
  end
  a1 --> b3
  a2 --> b1
  a3 --> b2
`;

/** ストーリーの args の配列（JSON の文字でも、Storybook が配列にした値でもよい。無ければ空） */
const jsonList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === "string" && value !== ""
      ? storyValue({ value: JSON.parse(value), is: arrayOf(isString) })
      : [];

/** ストーリーの引数 `hints`（問い合わせの値は文字か真偽値で届く）。`false` のときだけオフ */
const hintsOf = (value: unknown): boolean =>
  value !== false && value !== "false";

/** ストーリーの args のオブジェクト（JSON の文字でも、Storybook がオブジェクトにした値でもよい）を `is` で確認した値 */
const jsonObject = <T>({
  value,
  is,
}: {
  value: unknown;
  is: (value: unknown) => value is T;
}): T | undefined =>
  typeof value === "object" && value !== null
    ? storyValue({ value, is })
    : typeof value === "string" && value !== ""
      ? storyValue({ value: JSON.parse(value), is })
      : undefined;

/** map の構成図の、名前の長いノードを持つ見本 */
const MAP_FLOW_LONG = MAP_FLOW.replace(
  'layout["入れ子のグループの自動配置"]',
  'layout["入れ子のグループを内側から順に自動配置して、グループの大きさを決める"]',
);

/** map の構成図の、種類の行を持ち名前がノードの幅で 2 行に折り返すノードの見本 */
const MAP_FLOW_WRAPPED = `flowchart LR
  total["注文の明細を月ごとに集計する"]:::step --> save["集計を保存する"]:::step
`;

/** map の構成図の、`<br>` を持つラベルと長い半角の単語を並べたラベルの見本（部品設計の状態 NameLineBreaks。ストーリーは見積もりの高さで配置する） */
const MAP_FLOW_LINE_BREAKS = `flowchart LR
  short["短い<br>名前"] --> list["配信元の一覧<br>再読み込みする(端末の設定) list<br>行ごとに読み込む(端末の設定) None"]
  list --> words["設定<br>loadSettingsValue readSettingsValue saveSettingsValue findSettingsValue copySettingsValue"]
  words --> total["注文の明細を月ごとに集計する"]
`;

/** map の構成図の、グループの中にグループを持つ見本（部品設計の状態 GroupResized。モック `docs/mock/components/map-group-resize/` と同じ図） */
const MAP_FLOW_NESTED = `flowchart LR
  subgraph app[利用側のアプリ]
    direction LR
    subgraph page[ページ]
      direction TB
      md[Markdown] --> mount[mount]
      config[設定] --> mount
    end
    store[(保存先)]
  end
  mount --> store
  mount --> cdn[配布物の CDN]
`;

/** map の状態遷移図の、名前がノードの幅で 2 行に折り返す状態の見本（`map.kinds` の `state` で種類の行を持たせて描く） */
const MAP_STATE_WRAPPED = `stateDiagram-v2
  [*] --> 支払い待ち
  state "支払いの確認を待っている状態" as 支払い待ち
  支払い待ち --> [*]
`;

/** Git グラフの、ブランチ feat と commit axis に色を指定した補足 */
const GIT_COLORED_DATA = MAP_GIT_GRAPH_DATA.replace(
  "{",
  '{\n  "layout": {"feat": {"color": "red"}, "axis": {"color": "green"}},',
);

/** マインドマップの、形状の指定の無い項目と六角形の項目にも色を指定した補足 */
const MINDMAP_COLORED_DATA = MAP_MINDMAP_LAYOUT_DATA.replace(
  '"layout": {',
  '"layout": {\n    "利用者を増やす": {"color": "green"},\n    "スケジュール": {"color": "red"},',
);

/** マインドマップの項目の大きさの見積もり（全角 14px・半角 8px の文字幅で、改行の文字と幅 200px で折り返す） */
const mindmapStorySize = ({
  label,
  shape,
}: {
  label: string;
  shape: string;
}) => {
  const texts = label
    .split("\n")
    .map((line) =>
      Array.from(line).reduce(
        (...[sum, char]) => sum + (/[\x20-\x7e]/.test(char) ? 8 : 14),
        0,
      ),
    );
  const pad = { bang: 48, hexagon: 40, cloud: 32 }[shape] ?? 0;
  const limit = 200 - 48 - pad;
  const inner = Math.min(Math.max(...texts), limit);
  const rows = texts.reduce(
    (...[sum, text]) => sum + Math.max(1, Math.ceil(text / limit)),
    0,
  );
  const width = Math.max(72, inner + 60 + pad);
  const height = rows * 20 + 16 + (shape === "bang" ? 24 : 0);
  return shape === "circle"
    ? { width: Math.max(width, height), height: Math.max(width, height) }
    : { width, height };
};

/** マインドマップの補足のキーを `stateKey` にする（同じ文字の項目と無い項目は捨てる） */
const mindmapKeyed = <T>({
  mindmap,
  values,
}: {
  mindmap: ReturnType<typeof parseMindmap>;
  values: Record<string, T>;
}): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const found = mindmapItemOf({ mindmap, key });
      return found.kind === "found" ? [[found.item.stateKey, value]] : [];
    }),
  );

/** 部品『mapの軸と格子の配置の図』のストーリーの見本（Mermaid・補足・図の枠のタイトル） */
const AXIS_GRID_SAMPLES: Record<
  AxisGridKind,
  { source: string; data: string; title: string }
> = {
  gantt: { source: MAP_GANTT, data: MAP_GANTT_DATA, title: "リリースの計画" },
  timeline: {
    source: MAP_TIMELINE,
    data: MAP_TIMELINE_DATA,
    title: "mdmark の歩み",
  },
  gitGraph: {
    source: MAP_GIT_GRAPH,
    data: MAP_GIT_GRAPH_DATA,
    title: "Git グラフ",
  },
  journey: {
    source: MAP_JOURNEY,
    data: MAP_JOURNEY_DATA,
    title: "文書を書いて読む",
  },
  block: { source: MAP_BLOCK, data: MAP_BLOCK_DATA, title: "ブロック図" },
};

/** 描いて測った、長い文字の収め方 */
type AxisGridStoryFit = Pick<
  Parameters<typeof layoutAxisGrid>[0],
  "titleLines"
> &
  Pick<Parameters<typeof renderMapAxisGrid>[0], "truncated">;

/** 長い文字の見本（`mount` が描いて測った収め方を持つ） */
const AXIS_GRID_LONG: Record<
  AxisGridKind,
  {
    source: string;
    name: string;
    /** 補足（省くと補足を持たない） */
    data?: string;
  } & AxisGridStoryFit
> = {
  gantt: {
    source: LONG_TEXT_MAPS.gantt(LONG_NAME),
    name: LONG_NAME,
    truncated: [{ kind: "frame", key: LONG_NAME }],
  },
  timeline: {
    source: LONG_TEXT_MAPS.timeline(LONG_NAME),
    name: LONG_NAME,
    titleLines: { [LONG_NAME]: 2, 準備中: 1, 要件定義: 1, 初回の請求: 1 },
    truncated: [{ kind: "frame", key: LONG_NAME }],
  },
  gitGraph: {
    source: LONG_TEXT_MAPS.gitGraph(LONG_NAME),
    name: LONG_NAME,
    data: JSON.stringify({
      version: 1,
      notes: { [LONG_NAME]: { text: "契約の手続きを変更するブランチ" } },
    }),
    truncated: [
      { kind: "branch", key: LONG_NAME },
      { kind: "tag", key: "c2" },
    ],
  },
  journey: {
    source: LONG_TEXT_MAPS.journey(LONG_NAME),
    name: LONG_NAME,
    titleLines: { [LONG_NAME]: 2 },
    truncated: [{ kind: "frame", key: LONG_NAME }],
  },
  block: {
    source: LONG_TEXT_MAPS.block(LONG_BLOCK_NAME),
    name: LONG_BLOCK_NAME,
    titleLines: { [LONG_BLOCK_NAME]: 2 },
    truncated: [{ kind: "frame", key: LONG_BLOCK_NAME }],
  },
};

/** 長い文字の見本の収め方。長い名前の section か入れ子のブロックを閉じた図は、閉じた項目の名前も省略する（ほかの見本は、全ての文字が収まる） */
const axisGridStoryFit = ({
  kind,
  sample,
  collapsed,
}: {
  kind: AxisGridKind;
  sample: unknown;
  collapsed: string[];
}): AxisGridStoryFit => {
  if (sample !== "long") return {};
  const { name, titleLines, truncated = [] } = AXIS_GRID_LONG[kind];
  const closed = collapsed.includes(name) && kind !== "gantt";
  return {
    titleLines,
    truncated: closed
      ? [...truncated, { kind: "collapsed", key: name }]
      : truncated,
  };
};

/** 線のラベルを持つブロック図の見本の名前と図 */
const BLOCK_WIRE_SAMPLES: Record<string, string> = {
  "wire-long": BLOCK_WIRE_LABELS.long,
  "wire-places": BLOCK_WIRE_LABELS.places,
  "wire-nested": BLOCK_WIRE_LABELS.nested,
};

/** 軸と格子の配置の図のストーリーの Mermaid（引数 `sample` で選ぶ） */
const axisGridStorySource = ({
  kind,
  sample,
}: {
  kind: AxisGridKind;
  sample: unknown;
}): string => {
  const wired =
    typeof sample === "string" ? BLOCK_WIRE_SAMPLES[sample] : undefined;
  if (wired !== undefined) return wired;
  if (sample === "line-breaks") return MAP_LINE_BREAKS[kind];
  if (sample === "long-items" && kind !== "gantt") return MAP_LONG_LABELS[kind];
  if (sample === "long") return AXIS_GRID_LONG[kind].source;
  return sample === "headless"
    ? MAP_HEADLESS_BLOCK
    : AXIS_GRID_SAMPLES[kind].source;
};

/** 長い名前の section と入れ子のブロックを閉じた 4 種類の図を並べる */
const axisGridClosedStories = (args: PartArgs): string =>
  (["timeline", "block", "journey", "gantt"] as const)
    .map((kind) =>
      mapAxisGridStory({
        ...args,
        kind,
        sample: "long",
        collapsed: [AXIS_GRID_LONG[kind].name],
      }),
    )
    .join("");

/** 補足のキーを、軸と格子の配置の図の項目か section の `stateKey` にする（同じ文字の項目と無い項目は捨てる） */
const axisGridKeyed = <T>({
  grid,
  values,
}: {
  grid: AxisGrid;
  values: Record<string, T>;
}): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const found = axisGridItemOf({ grid, key });
      if (found.kind === "item") return [[found.item.stateKey, value]];
      if (found.kind === "section") return [[found.section.stateKey, value]];
      return [];
    }),
  );

/** 境界か配置先のノード `at` が `boundary` か、その中にあるか */
const c4Under = ({
  diagram,
  at,
  boundary,
}: {
  diagram: ReturnType<typeof parseC4>;
  at: string | undefined;
  boundary: string;
}): boolean => {
  for (
    let id = at;
    id !== undefined;
    id = diagram.boundaries.find((item) => item.id === id)?.parent
  )
    if (id === boundary) return true;
  return false;
};

/** mapのC4図のストーリーの見本（引数 `kind` で選ぶ） */
const C4_SAMPLES: Record<string, { mermaid: string; data: string }> = {
  context: { mermaid: MAP_C4, data: MAP_C4_DATA },
  container: { mermaid: MAP_C4_CONTAINER, data: MAP_C4_CONTAINER_DATA },
  component: { mermaid: MAP_C4_COMPONENT, data: '{"version": 1}' },
  dynamic: { mermaid: MAP_C4_DYNAMIC, data: '{"version": 1}' },
  "dynamic-play": {
    mermaid: MAP_C4_DYNAMIC_PLAY,
    data: MAP_C4_DYNAMIC_PLAY_DATA,
  },
  deployment: { mermaid: MAP_C4_DEPLOYMENT, data: MAP_C4_DEPLOYMENT_DATA },
  "line-breaks": { mermaid: MAP_LINE_BREAKS["c4-container"], data: "{}" },
  "wire-labels": { mermaid: LABELED_C4, data: "{}" },
  "unplaced-label": UNPLACED_C4,
  "deployment-line-breaks": {
    mermaid: MAP_LINE_BREAKS["c4-deployment"],
    data: "{}",
  },
};

/** C4Dynamic の関係を 1 本再生しているときの、その関係の線 */
const playedC4Edge = ({
  diagram,
  chart,
  wires = [],
}: {
  diagram: ReturnType<typeof parseC4>;
  chart: ReturnType<typeof c4ToFlowchart>["chart"];
  wires: string[] | undefined;
}) =>
  diagram.kind === "C4Dynamic" && wires.length === 1
    ? chart.edges.find((edge) => edge.id === wires[0])
    : undefined;

/** 図の中身の末尾に再生中のラベルを加え、重なる線のラベルに `hidden` 属性を付ける */
const withPlayingLabel = ({
  part,
  playing,
}: {
  part: { html: string; tips: string };
  /** 再生中のラベル（ラベルを描いた線では undefined） */
  playing: { html: string; hidden: string[] } | undefined;
}): { html: string; tips: string } => ({
  ...part,
  html:
    (playing?.hidden ?? []).reduce(
      (...[html, wire]) =>
        html.replace(
          new RegExp(
            `(<span class="mdmark-diagram-label[^>]*data-wire="${escapeHtml(wire).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}")`,
          ),
          "$1 hidden",
        ),
      part.html,
    ) + (playing?.html ?? ""),
});

/** 案内の帯のストーリーの再生の単位（引数に無いか知らない値なら message） */
const bandUnitOf = (args: PartArgs): MapBandUnit => {
  return args["unit"] === "transition" ||
    args["unit"] === "task" ||
    args["unit"] === "period" ||
    args["unit"] === "commit" ||
    args["unit"] === "relation"
    ? args["unit"]
    : "message";
};

/** 案内の帯のストーリーの手順ごとのタイトル（引数に無ければ「手順 {番号}」を手順の数だけ並べる） */
const bandTitlesOf = (args: PartArgs): string[] => {
  if (Array.isArray(args["titles"])) return args["titles"].map(String);
  const total = typeof args["total"] === "number" ? args["total"] : 4;
  return Array.from({ length: total }, (...[, i]) => `手順 ${String(i + 1)}`);
};

/** 軸と格子の配置の図のストーリーの補足（引数 `sample` で選ぶ見本は、長い文字の見本の一部のみ補足を持つ） */
const axisGridStoryData = ({
  kind,
  layout,
  sample,
}: {
  kind: AxisGridKind;
  layout: unknown;
  sample: unknown;
}): string => {
  if (layout === "colored" && kind === "gantt") return MAP_GANTT_LAYOUT_DATA;
  if (layout === "colored" && kind === "gitGraph") return GIT_COLORED_DATA;
  if (sample === undefined) return AXIS_GRID_SAMPLES[kind].data;
  return (sample === "long" ? AXIS_GRID_LONG[kind].data : undefined) ?? "{}";
};

/** Git グラフの、図に描くブランチの名前（ほかの種類の図は空） */
const gitStoryBranches = (grid: AxisGrid): string[] =>
  grid.branches.filter(
    (branch) =>
      axisGridItemOf({ grid, key: branch }).kind === "branch" &&
      gitBranchCommits({ grid, branch }).length > 0,
  );

/** 部品『mapの軸と格子の配置の図』のストーリー（`kind` で種類、`layout: colored` でガントチャートと Git グラフの補足の layout を選ぶ） */
const mapAxisGridStory = (args: PartArgs): string => {
  const kind = oneOf(AXIS_GRID_KIND_NAMES)(args["kind"])
    ? args["kind"]
    : "gantt";
  const sample = AXIS_GRID_SAMPLES[kind];
  const grid = parseAxisGrid({
    kind,
    source: axisGridStorySource({ kind, sample: args["sample"] }),
  });
  const { data } = parseMapData(
    axisGridStoryData({ kind, layout: args["layout"], sample: args["sample"] }),
  );
  const branches = gitStoryBranches(grid);
  const layout = axisGridKeyed({ grid, values: data.layout });
  const colors = Object.fromEntries(
    Object.entries(layout).flatMap(([key, entry]) =>
      entry.color === undefined ? [] : [[key, entry.color]],
    ),
  );
  const collapsed = [
    ...Object.entries(layout).flatMap(([key, entry]) =>
      entry.collapsed === true ? [key] : [],
    ),
    ...jsonList(args["collapsed"]),
  ];
  const entered =
    typeof args["entered"] === "string" && args["entered"] !== ""
      ? args["entered"]
      : undefined;
  const selected = jsonObject({
    value: args["selected"],
    is: isAxisGridSelection,
  });
  const fit = {
    // 長い文字の見本でない図で、ボタンの下に配置する見出し（`mount` が描いて測った行の数）
    titleLines: jsonObject({
      value: args["titleLines"],
      is: recordOf(oneOf([1, 2] as const)),
    }),
    ...axisGridStoryFit({ kind, sample: args["sample"], collapsed }),
  };
  const placed = layoutAxisGrid({
    grid,
    entered,
    collapsed: new Set(collapsed),
    today: "2026-11-12",
    selected,
    titleLines: fit.titleLines,
    itemLines: jsonObject({
      value: args["itemLines"],
      is: recordOf(isNumber),
    }),
    branchColors: Object.fromEntries(
      branches.flatMap((branch) => {
        const color = data.layout[branch]?.color;
        return color === undefined ? [] : [[branch, color]];
      }),
    ),
    // 中へ入った図の、パンくずの右端と下端（`mount` が描いて測った範囲）
    trail: jsonObject({
      value: args["trail"],
      is: objectOf({ required: { right: isNumber, bottom: isNumber } }),
    }),
  });
  const part = renderMapAxisGrid({
    grid,
    layout: placed,
    filled: new Set(Object.keys(colors)),
    colors,
    collapsed,
    entered,
    selected,
    focus: jsonObject({
      value: args["focus"],
      is: objectOf({
        required: { nodes: arrayOf(isString) },
        optional: { branches: arrayOf(isString) },
      }),
    }),
    notes: noteTexts(axisGridKeyed({ grid, values: data.notes })),
    annotations: {},
    branches: Object.fromEntries(
      branches.flatMap((branch) => {
        const note = noteTexts(data.notes)[branch];
        return note === undefined ? [] : [[branch, { note, annotations: [] }]];
      }),
    ),
    hints: hintsOf(args["hints"]),
    id: `story-map-axis-grid-${kind}`,
    terms: undefined,
    truncated: fit.truncated,
  });
  const html = mapFrame({
    title: sample.title,
    part,
    frame: {
      width: placed.width,
      height: placed.height,
      ...mapStoryPanel({ args, entered: false }),
    },
  });
  // 省略した文字の全文を出したストーリーは、図の操作を付けてから文字にフォーカスする
  if (typeof args["focusText"] === "string")
    return html + storyMarker({ args, focus: args["focusText"] });
  return kind === "journey"
    ? html.replace(
        /<ul class="mdmark-diagram-legend" aria-label="凡例" hidden="hidden"><\/ul>/,
        `<ul class="mdmark-diagram-legend" aria-label="凡例">${renderMapAxisGridLegend({ grid, selected })}</ul>`,
      )
    : html;
};

/** 計画した変更のストーリーの構成図（見本の構成図に、削除する予定の「旧版の読み取り」とそこへの線を足す） */
const MAP_FLOW_CHANGES = MAP_FLOW.replace(
  '      data["補足の検査"]:::step\n',
  '      data["補足の検査"]:::step\n      legacy["旧版の読み取り"]:::step\n',
).replace("  mount --> marker\n", "  mount --> marker\n  mount --> legacy\n");

/** 計画した変更のストーリーの補足の changes */
const MAP_STORY_CHANGES: Record<string, MapChange> = {
  user: "added",
  "user->mount": "added",
  mount: "changed",
  legacy: "removed",
  "mount->legacy": "removed",
};

/** 構成図のノードの種類の名前（見本の設定の map.kinds） */
const storyKindLabel = ({
  chart,
  id,
}: {
  chart: Flowchart;
  id: string;
}): string | undefined => {
  const name = chart.nodes.find((node) => node.id === id)?.classes[0];
  return name === undefined
    ? undefined
    : entryOf({ table: MAP_CONFIG.kinds, key: name })?.label;
};

/** ストーリーの引数 `list` から部品『mapの一覧』の項目を作る（`changes` は計画した変更を持つ構成図、`sequence` はシーケンス図、それ以外は構成図） */
const mapStoryListItems = (list: unknown): MapListItem[] => {
  if (list === "sequence")
    return sequenceListItems(parseSequence(MAP_SEQUENCE));
  const withChanges = list === "changes";
  const samples: Record<string, string> = {
    changes: MAP_FLOW_CHANGES,
    "line-breaks": FLOW_LABEL_LINE_BREAKS,
  };
  const chart = parseFlowchart(
    (typeof list === "string" ? samples[list] : undefined) ?? MAP_FLOW,
  );
  return flowListItems({
    chart,
    notes: noteTexts(parseMapData(MAP_DATA).data.notes),
    changes: withChanges ? MAP_STORY_CHANGES : {},
    kindLabel: (id) => storyKindLabel({ chart, id }),
  });
};

/** 線がグループのタイトルの行を通る構成図（シナリオ『図のグループの中へ入る・開閉する』の図のソース） */
const MAP_FLOW_WIRE_CROSSES_TITLE = `flowchart LR
  start[受付] --> check[検査]
  start --> reject[差し戻し]
  start --> urgent[至急]
  subgraph inner[内側]
    store[(保存)] --> done[完了]
    done --> store
  end
  check --> store
  urgent --> done
  done --> notice[通知先]
`;

/** 1 文字のタイトルのグループと、グループを動かす範囲に重なる長さのタイトルのグループ */
const MAP_FLOW_TITLE_WIDTHS = `flowchart LR
  subgraph short[短]
    a[最初の処理]
  end
  subgraph long[受付の窓口の各工程]
    b[次の処理]
  end
`;

/** 形状の名前と、その形状のノードの記載 */
const shapeNode = ({
  shape,
  label,
}: {
  shape: MermaidShape;
  label: string;
}): string =>
  `${shape.replaceAll("-", "_")}@{ shape: ${shape}, label: "${label}" }`;

/** 形状を 7 つずつ線でつないだ構成図 */
const shapeRows = ({
  shapes,
  labelOf,
}: {
  shapes: readonly MermaidShape[];
  labelOf: (shape: MermaidShape) => string;
}): string =>
  [
    "flowchart LR",
    ...Array.from({ length: Math.ceil(shapes.length / 7) }, (...[, row]) =>
      shapes
        .slice(row * 7, row * 7 + 7)
        .map((shape) => shapeNode({ shape, label: labelOf(shape) }))
        .join(" --> "),
    ).map((line) => `  ${line}`),
  ].join("\n");

/** ノードの形状のストーリーの見本 */
const MAP_FLOW_SHAPE_SOURCES: Record<string, string> = {
  shapes: shapeRows({ shapes: MERMAID_SHAPES, labelOf: (shape) => shape }),
  "shapes-long": shapeRows({
    shapes: MERMAID_SHAPES.filter((shape) => !isUnnamedShape(shape)),
    labelOf: () => "申し込みの内容と本人の確認書類を照合する担当者",
  }),
  "decision-kind": `flowchart TD
  start([判定を始める]) --> stock{在庫はあるか}:::step
  stock -->|ある| member{過去 1 年以内に購入した会員か}:::step
  stock -->|無い| wait[入荷を待つ]`,
  person: `flowchart LR
  buyer@{ shape: person, label: "購入者" }:::step -->|注文| shop[注文の画面]
  shop -->|通知| staff@{ shape: person, label: "配送と請求の両方を受け持つ担当者" }`,
  unnamed: `flowchart LR
  ${MERMAID_SHAPES.filter(isUnnamedShape)
    .map((shape) => shapeNode({ shape, label: `${shape} の名前` }))
    .join(" --> ")}`,
  "shape-marks": `flowchart LR
  begin@{ shape: sm-circ, label: "受付の開始" } --> check{承認}
  check --> done((完了))
  done --> buyer@{ shape: person, label: "購入者" }
  buyer --> save[保存]`,
  cyclic: `flowchart LR
  s[開始] --> a[受付]
  subgraph g[処理]
    b[確認]
    c[修正]
  end
  a --> b
  b --> c
  c --> a
  b --> e[完了]`,
};

/** 往復の線のストーリーの見本 */
const MAP_FLOW_ROUND_TRIPS: Record<string, string> = {
  "round-trip": `flowchart LR
  app[画面] -->|注文を送信する| api[サーバー]
  api -->|受付番号を返却する| app
  api -->|保存する| db[(台帳)]
  db -->|結果| api`,
  "round-trip-vertical": `flowchart TD
  app[画面] -->|注文を送信する| api[サーバー]
  api -->|受付番号を返却する| app`,
  "round-trip-labels": `flowchart LR
  app[画面] -->|注文の内容と届け先と支払いの方法を JSON にまとめて送信する| api[サーバー]
  api -->|受付番号を返却する| app
  app -->|取り消しを依頼する| api
  api -->|取り消しの結果を返却する| app
  app -->|配送の状況を問い合わせる| api
  api -->|配送の状況を返却する| app`,
  "round-trip-separate": `flowchart LR
  a[画面] -->|依頼| b[サーバー]
  b -.->|通知| a
  c[窓口] -->|申し込み| d[審査]
  d -->|差し戻し| c`,
  "round-trip-collapsed": `flowchart LR
  app[画面] -->|注文を送信する| api
  api -->|受付番号を返却する| app
  subgraph back[サーバー側]
    api[受付] --> db[(台帳)]
  end`,
  "round-trip-unplaced": `flowchart LR
  p[読み取る部分] -->|読み取った記法の結果を渡す処理| q[配置する部分]
  q -->|配置した座標を戻す処理| p`,
};

/** 構成図のストーリーの見本（`changes` があれば計画した変更の見本、無ければ引数 `source` で選ぶ） */
const mapFlowStorySource = ({
  source,
  changes,
}: {
  source: unknown;
  changes: Record<string, MapChange> | undefined;
}): string => {
  if (changes !== undefined && source === undefined) return MAP_FLOW_CHANGES;
  const sources: Record<string, string> = {
    long: MAP_FLOW_LONG,
    plain: MAP_FLOW_PLAIN,
    wrapped: MAP_FLOW_WRAPPED,
    nested: MAP_FLOW_NESTED,
    "line-breaks": MAP_FLOW_LINE_BREAKS,
    "label-line-breaks": FLOW_LABEL_LINE_BREAKS,
    "label-overflow": MAP_OVERFLOW_LABELS.branch,
    parallel: MAP_FLOW_PARALLEL,
    "shared-side": MAP_FLOW_SHARED_SIDE,
    styled: MAP_FLOW_STYLED,
    "wire-ends": MAP_FLOW_WIRE_ENDS,
    "icons-shapes": MAP_FLOW_ICONS_SHAPES,
    decision: MAP_FLOW_DECISION,
    "packet-variety": MAP_FLOW_PACKET_VARIETY,
    "packet-source": MAP_FLOW_PACKET_SOURCE,
    "long-label": MAP_FLOW_LONG_LABEL,
    "wire-labels": labeledFlow("LR"),
    "unplaced-label": UNPLACED_FLOW.mermaid,
    route: MAP_FLOW_ROUTE,
    headless: MAP_HEADLESS_FLOW,
    "long-title": LONG_TEXT_MAPS.flowchart(LONG_NAME),
    "wire-crosses-title": MAP_FLOW_WIRE_CROSSES_TITLE,
    "group-title-widths": MAP_FLOW_TITLE_WIDTHS,
    ...MAP_FLOW_SHAPE_SOURCES,
    ...MAP_FLOW_ROUND_TRIPS,
  };
  return sources[String(source)] ?? MAP_FLOW;
};

/** 構成図のストーリーの Mermaid の色（線の番号を記載順の線の ID に置き換える） */
const mapFlowStoryStyles = (chart: ReturnType<typeof parseFlowchart>) => {
  const ids = chart.edges.map((edge) => edge.id);
  return {
    nodes: chart.styles.nodes,
    wires: Object.fromEntries(
      Object.entries(chart.styles.wires).map(([index, style]) => [
        ids[Number(index)] ?? index,
        style,
      ]),
    ),
    defaultWire: chart.styles.defaultWire,
  };
};

/** 構成図のストーリーの補足の layout の color（計画した変更の見本では、変更の色が優先されることを見せるため mount に blue を足す） */
const mapFlowStoryColors = ({
  data,
  changes,
}: {
  data: MapData;
  changes: Record<string, MapChange> | undefined;
}): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(data.layout).flatMap(([id, entry]) =>
      entry.color === undefined ? [] : [[id, entry.color]],
    ),
  ),
  ...(changes === undefined ? {} : { mount: "blue" }),
});

/** 図の枠のストーリーの種類 `map` の中の図（引数 `source` が `flow` は構成図、`gantt` はガントチャート、それ以外はシーケンス図） */
const mapFrameStory = (args: PartArgs): string => {
  if (args["source"] === "flow")
    return defined(PART_RENDERERS["map-flow"])({
      ...args,
      source: undefined,
    });
  // はみ出すラベルは、図の操作が測って図の大きさに含める
  if (args["source"] === "label-overflow")
    return (
      defined(PART_RENDERERS["map-flow"])({ ...args }) + storyMarker({ args })
    );
  if (args["source"] === "gantt")
    return mapAxisGridStory({ ...args, kind: "gantt" });
  return mapSequenceStory(args);
};

/** ストーリーの引数 `narrow` があれば、幅 390px の置き場所に入れる */
const narrowed = ({ html, args }: { html: string; args: PartArgs }): string =>
  args["narrow"] === true
    ? `<div style="inline-size:390px">${html}</div>`
    : html;

/** map の部品を図の枠に入れる（`frame` は部品の大きさと、パネルのツール・開いているか） */
/** コードブロックのストーリーのコピーのボタンの状態（折り返しのボタンのストーリーは、ボタンを入れる帯の右の塊を出すため `idle`） */
const storyCopyState = (
  args: PartArgs,
): { copyState?: "idle" | "copied" | "failed" } => {
  if (typeof args["copyState"] === "string")
    return {
      copyState: storyValue({
        value: args["copyState"],
        is: oneOf(["idle", "copied", "failed"] as const),
      }),
    };
  return args["wrapToggle"] === true || args["wrapHovered"] === true
    ? { copyState: "idle" }
    : {};
};

/** 折り返しのボタンのストーリーは、`mount` が付けるボタンをコピーのボタンの前に配置した状態で出す（`wrapHovered` はポインターが乗った外観） */
const withStoryWrapToggle = ({
  html,
  args,
}: {
  html: string;
  args: PartArgs;
}): string => {
  if (args["wrapToggle"] !== true && args["wrapHovered"] !== true) return html;
  const toggle = renderCodeWrapToggle({ pressed: args["wrap"] === true });
  const styled =
    args["wrapHovered"] === true
      ? toggle.replace(
          'class="mdmark-code-wrap-toggle"',
          'class="mdmark-code-wrap-toggle" style="border-color:var(--mdmark-color-border)"',
        )
      : toggle;
  return html.replace(
    '<span class="mdmark-code-meta">',
    `<span class="mdmark-code-meta">${styled}`,
  );
};

const mapFrame = ({
  title,
  part,
  frame,
}: {
  title: string;
  part: { html: string; tips: string };
  frame: {
    width: number;
    height: number;
    tools?: Array<{ name: string; label: string; disabled?: boolean }>;
    panelOpen?: boolean;
    /** 全体が収まる倍率の下限（省くと枠に収まるまで縮める） */
    fitMin?: number;
  } & MapStoryExtras;
}): string => {
  const html = renderDiagramFrame({
    frame: {
      kind: "map",
      title,
      legend: [],
      wide: true,
      tools: frame.tools ?? [],
      ...(frame.panelOpen === true ? { panelOpen: true } : {}),
      ...(frame.fitMin === undefined ? {} : { fitMin: frame.fitMin }),
      ...(frame.exportable === true ? { exportable: true } : {}),
      ...(frame.exportOpen === true ? { exportOpen: true } : {}),
      ...(frame.listable === true ? { listable: true } : {}),
      ...(frame.listView === true ? { listView: true } : {}),
      ...mapFrameRaw(frame),
      id: "story-map",
    },
    body: { ...part, width: frame.width, height: frame.height },
  });
  const withStatus =
    frame.exportStatus === undefined
      ? html
      : html.replace(
          '<p class="mdmark-diagram-export-status" role="status"></p>',
          `<p class="mdmark-diagram-export-status" role="status">${frame.exportStatus}</p>`,
        );
  // 一覧の表示は、表示する枠の中の隠した図の前に一覧を入れる
  return frame.list === undefined
    ? withStatus
    : withStatus.replace(
        /(<div class="mdmark-diagram-sizer"[^>]*\shidden>)/,
        `${frame.list}$1`,
      );
};

/** 図の枠のストーリーの、書き出すボタン・一覧の表示のボタンと一覧 */
type MapStoryExtras = {
  exportable?: boolean;
  exportOpen?: boolean;
  /** 書き出せなかったときに「SVG」「PNG」の要素に出す文 */
  exportStatus?: string;
  listable?: boolean;
  listView?: boolean;
  /** 一覧の表示で表示する枠に入れる部品『mapの一覧』の HTML */
  list?: string;
  /** 凡例の項目（変更前との差分の凡例） */
  legend?: Array<{ sample: string; label: string }>;
  /** Raw のボタンを出すか・押した状態か・元の記法 */
  rawable?: boolean;
  rawShown?: boolean;
  rawSource?: string;
};

/** 図の枠のストーリーの、凡例と Raw の指定 */
type MapStoryRaw = Pick<
  MapStoryExtras,
  "legend" | "rawable" | "rawShown" | "rawSource"
>;

/** ストーリーの引数 `legend`・`rawable`・`rawShown`・`rawSource` から、図の枠の凡例と Raw を決める */
const mapStoryRaw = (args: PartArgs): MapStoryRaw => ({
  ...(Array.isArray(args["legend"]) && args["legend"].length > 0
    ? {
        legend: storyValue({
          value: args["legend"],
          is: arrayOf(
            objectOf({ required: { sample: isString, label: isString } }),
          ),
        }),
      }
    : {}),
  ...(args["rawable"] === true ? { rawable: true } : {}),
  ...(args["rawShown"] === true ? { rawShown: true } : {}),
  ...(typeof args["rawSource"] === "string"
    ? { rawSource: args["rawSource"] }
    : {}),
});

/** 図の枠に指定する凡例と Raw（指定の無いキーは持たない） */
const mapFrameRaw = (frame: MapStoryRaw): MapStoryRaw => ({
  ...(frame.legend === undefined ? {} : { legend: frame.legend }),
  ...(frame.rawable === true ? { rawable: true } : {}),
  ...(frame.rawShown === true ? { rawShown: true } : {}),
  ...(frame.rawSource === undefined ? {} : { rawSource: frame.rawSource }),
});

/** ストーリーの引数 `exportable`・`exportOpen`・`exportFailed`・`listable`・`listView`・`list` から、図の枠の書き出しと一覧の表示を決める */
const mapStoryExtras = (args: PartArgs): MapStoryExtras => ({
  ...(args["exportable"] === true ? { exportable: true } : {}),
  ...(args["exportOpen"] === true ? { exportOpen: true } : {}),
  ...(args["exportFailed"] === true
    ? {
        exportStatus:
          "この大きさの図は PNG にできません。SVG で書き出してください。",
      }
    : {}),
  ...(args["listable"] === true ? { listable: true } : {}),
  ...mapStoryRaw(args),
  ...(args["listView"] === true
    ? {
        listView: true,
        list: renderMapList({
          label: "全体の構成の一覧",
          items: mapStoryListItems(args["list"]),
        }),
      }
    : {}),
});

/** 図の枠のストーリーの map の図のツール（`entered` のときは外へ戻るを押せる） */
const mapStoryTools = (
  entered: boolean,
): Array<{ name: string; label: string; disabled?: boolean }> => [
  { name: "back", label: "外へ戻る", disabled: !entered },
  { name: "expandAll", label: "全て開く" },
  { name: "collapseAll", label: "全て閉じる" },
  { name: "reset", label: "配置と選択を元に戻す", disabled: true },
];

/** ストーリーの引数 `source` の、シーケンス図の見本の Mermaid */
const SEQUENCE_SOURCES: Record<string, string> = {
  arrows: MAP_SEQUENCE_ARROWS,
  tall: MAP_SEQUENCE_TALL,
  actor: MAP_SEQUENCE_ACTOR,
  self: MAP_SEQUENCE_SELF,
  "line-breaks": MAP_LINE_BREAKS.sequence,
  "long-notes": MAP_LONG_LABELS.sequenceNotes,
  "long-participants": MAP_LONG_LABELS.sequenceParticipants,
  "label-overflow": MAP_OVERFLOW_LABELS.sequence,
};

/** ストーリーの引数 `source` からシーケンス図の見本を選ぶ（知らない値と無いときは既定の見本） */
const sequenceSourceOf = (source: unknown): string =>
  (typeof source === "string" ? SEQUENCE_SOURCES[source] : undefined) ??
  MAP_SEQUENCE;

/** ストーリーの引数 `textLines`（描いて測った参加者の名前とノートの行の数。無い文字は見積もる） */
const sequenceTextLines = (
  args: PartArgs,
): { participants: Record<string, number>; notes: Record<string, number> } =>
  jsonObject({
    value: args["textLines"],
    is: objectOf({
      required: { participants: recordOf(isNumber), notes: recordOf(isNumber) },
    }),
  }) ?? { participants: {}, notes: {} };

/** 部品『mapのシーケンス図』のストーリー（`source` で見本、`title` で図の枠のタイトルを選ぶ） */
const mapSequenceStory = (args: PartArgs): string => {
  const sequence = parseSequence(sequenceSourceOf(args["source"]));
  const collapsed = jsonList(args["collapsed"]).map(Number);
  // 問い合わせの値は数に読み替わって届く
  const entered =
    args["entered"] === undefined || args["entered"] === ""
      ? undefined
      : Number(args["entered"]);
  const textLines = sequenceTextLines(args);
  const rows = sequenceRows({
    sequence,
    participantLines: textLines.participants,
    view: {
      order:
        jsonList(args["order"]).length > 0
          ? jsonList(args["order"])
          : sequence.participants.map((item) => item.id),
      collapsed,
      entered,
    },
  });
  const part = renderMapSequence({
    sequence,
    rows: rows.rows,
    participants: rows.participants,
    headRows: rows.headRows,
    textLines,
    collapsed,
    entered,
    selected: jsonList(args["selected"]),
    focus: jsonObject({
      value: args["focus"],
      is: objectOf({ required: { message: isNumber } }),
    }),
    id: "story-map-seq",
    notes: jsonObject({ value: args["notes"], is: recordOf(isString) }),
    terms: jsonObject({ value: args["terms"], is: recordOf(isString) }),
    hints: hintsOf(args["hints"]),
    // actor の参加者は、設定の map.kinds.actor が無いときの既定の種類（mount の attachMapSequence と同じ）
    kinds: Object.fromEntries(
      sequence.participants
        .filter((item) => item.actor)
        .map((item) => [item.id, { icon: "user" }]),
    ),
  });
  const width = Number(/<svg[^>]*\swidth="([\d.]+)"/.exec(part.html)?.[1] ?? 0);
  const height = Number(
    /<svg[^>]*\sheight="([\d.]+)"/.exec(part.html)?.[1] ?? 0,
  );
  const framed = mapFrame({
    title: typeof args["title"] === "string" ? args["title"] : "文書を描くまで",
    part,
    frame: {
      width,
      height,
      ...mapStoryPanel({ args, entered: entered !== undefined }),
    },
  });
  // 参加者の行を留めるストーリーは、図の操作を付ける
  return args["attach"] === true ? framed + storyMarker({ args }) : framed;
};

/** ストーリーの引数 `mapTools`・`panelOpen`・`fitMin` から、map の図のパネルのツールと開いているかと、全体が収まる倍率の下限を決める */
const mapStoryPanel = ({
  args,
  entered,
}: {
  args: PartArgs;
  entered: boolean;
}): {
  tools?: Array<{ name: string; label: string; disabled?: boolean }>;
  panelOpen?: boolean;
  fitMin?: number;
} & MapStoryExtras => ({
  ...(typeof args["fitMin"] === "number" ? { fitMin: args["fitMin"] } : {}),
  ...(args["mapTools"] === true ? { tools: mapStoryTools(entered) } : {}),
  ...(args["panelOpen"] === true ? { panelOpen: true } : {}),
  ...mapStoryExtras(args),
});

/** 見本のグラフの部品の定義を、引数の見本・種類・系列の数から選ぶ */
const chartStoryDefinition = (args: PartArgs): MdmarkChartDefinition => {
  if (typeof args["sample"] === "string") {
    return mockChart(args["sample"]);
  }
  if (args["type"] === "bar") {
    return args["series"] === 4 ? BAR_FOUR_SAMPLE : BAR_SAMPLE;
  }
  if (args["type"] === "pie") {
    return PIE_SAMPLE;
  }
  if (args["type"] === "scatter") {
    return SCATTER_SAMPLE;
  }
  const definition = sampleDefinition({
    name: "reply-time",
    is: isChartDefinitionValue,
  });
  if (args["series"] === 4) {
    // 色と模様の組の全てを見せるため、見本の 2 つの系列に 2 つ追加する
    definition.series?.push(
      { name: "夜間", points: [20, 18, 25, 16, 22] },
      { name: "休日", points: [30, 28, 35, 26, 32] },
    );
  }
  return definition;
};

/** 線のツールチップのストーリーの持ち主の線 */
const TIP_STORY_WIRE =
  '<svg width="160" height="40" aria-hidden="true"><path class="mdmark-diagram-wire" d="M0 20 L160 20" stroke-width="1.5" style="stroke:var(--mdmark-color-diagram-line)"></path></svg>';

/** 置き場所が無く図に描かない線のラベル */
const UNLABELED_TIP_TEXT = "読み取った記法の結果を配置の計算へ渡す処理";

/** 注記を持つツールチップのストーリーの見出し */
const annotatedTipLabel = ({
  hint,
  unlabeled,
}: {
  hint: boolean;
  unlabeled: boolean;
}): string => {
  if (unlabeled) return UNLABELED_TIP_TEXT;
  return hint ? "判定" : "判定 → 次の工程";
};

/** 注記の区分を持つツールチップのストーリー */
const annotatedTipStory = ({
  args,
  open,
}: {
  args: PartArgs;
  open: boolean;
}): string => {
  // 注記の区分を持つツールチップ: ノードのマーカーか、注記だけを持つ線の押せる帯の上に出す
  const hint = args["kind"] === "hint";
  const unlabeled = args["unlabeled"] === true;
  const tip = renderDiagramTip({
    id: "story-tip",
    kind: hint ? "hint" : "wire",
    label: annotatedTipLabel({ hint, unlabeled }),
    ...(unlabeled ? { unlabeled } : {}),
    ...(typeof args["hint"] === "string" ? { hint: args["hint"] } : {}),
    annotations: storyValue({
      value: args["annotations"],
      is: arrayOf(objectOf({ required: { number: isNumber, html: isString } })),
    }),
    open,
  }).replace(
    'role="tooltip"',
    'role="tooltip" style="position:absolute;inset-block:auto 100%;inset-inline-start:0.5rem"',
  );
  const owner = hint
    ? '<button class="mdmark-diagram-info" type="button" aria-label="「判定」の説明と注記" aria-describedby="story-tip">i</button>'
    : TIP_STORY_WIRE;
  return `<div style="padding-block-start:${open ? "11rem" : "0"}"><div class="mdmark-diagram-box" style="min-height:11rem;padding:1rem">${owner}${tip}</div></div>`;
};

/** 折れ線の点・map の構成図のグループのタイトルのマーカーのツールチップのストーリー */
const itemOrGroupTipStory = ({
  args,
  open,
}: {
  args: PartArgs;
  open: boolean;
}): string => {
  // 折れ線の点・map の構成図のグループのタイトルのマーカーで開いた状態: 持ち主の下に出す
  const tip = (
    args["kind"] === "item"
      ? renderDiagramTip({
          id: "story-tip",
          kind: "item",
          label: "一次回答",
          value: "水: 18 分",
          open,
        })
      : renderDiagramTip({
          id: "story-tip",
          kind: "hint",
          label: "記法の読み取り",
          hint: "記法を読み取る部分",
          open,
        })
  ).replace(
    'role="tooltip"',
    'role="tooltip" style="position:absolute;inset-block-start:3rem;inset-inline-start:0.5rem"',
  );
  const owner =
    args["kind"] === "item"
      ? '<svg width="40" height="40" aria-hidden="true"><circle class="mdmark-diagram-item-hit" cx="20" cy="20" r="12" tabindex="0" aria-describedby="story-tip"></circle></svg>'
      : '<div class="map-group-head"><button class="map-group-title" type="button">記法の読み取り</button><button class="mdmark-diagram-info mdmark-diagram-group-info" type="button" aria-label="「記法の読み取り」の説明" aria-describedby="story-tip">i</button></div>';
  return `<div style="padding-block-end:${open ? "8rem" : "0"}"><div class="mdmark-diagram-box" style="min-height:11rem;padding:1rem">${owner}${tip}</div></div>`;
};

/** 構成図のストーリーの設定の `map.lines` */
const mapFlowStoryLines = (
  args: PartArgs,
): Parameters<typeof renderMapFlow>[0]["lines"] =>
  args["source"] === "headless" ? MAP_FLOW_HEADLESS_LINES : MAP_CONFIG.lines;

/** 補足の `layout` の座標を、画面で描くときと同じく、位置の上書きにする */
const storyPositions = (data: MapData): Record<string, MapOverride> =>
  Object.fromEntries(
    Object.entries(data.layout).flatMap(([id, { pos }]) =>
      pos === undefined ? [] : [[id, { pos }]],
    ),
  );

/** 要素の大きさなどの上書きに、補足の座標を重ねる */
const withStoryPositions = ({
  overrides,
  data,
}: {
  overrides: Record<string, MapOverride>;
  data: MapData;
}): Record<string, MapOverride> => ({
  ...overrides,
  ...Object.fromEntries(
    Object.entries(storyPositions(data)).map(([id, position]) => [
      id,
      { ...overrides[id], ...position },
    ]),
  ),
});

/** 構成図のストーリーの補足（入れ子の見本と線のラベルの見本は、見本の構成図の補足を使用しない） */
const mapFlowStoryData = (args: PartArgs): string => {
  if (args["source"] === "unplaced-label") return UNPLACED_FLOW.data;
  return args["source"] === "nested" || args["source"] === "wire-labels"
    ? "{}"
    : MAP_DATA;
};

/** 列名の一部のコメントのマーカーを、並べ替えできる列名の文字に付ける。表の部品は列名を文字のみで描き、マーカーは描いた後にコメントの処理が付けるため */
const markStoryColumns = ({
  html,
  columns,
}: {
  html: string;
  columns: readonly string[];
}): string =>
  columns
    .filter((column) => column.includes("<mark"))
    .reduce(
      (...[drawn, column]) =>
        drawn.replace(
          `<span class="mdmark-th-label is-sortable">${column.replace(/<[^>]*>/g, "")}</span>`,
          `<span class="mdmark-th-label is-sortable">${column}</span>`,
        ),
      html,
    );

/** 補足を持たない構成図のストーリーの見本（範囲の外の純粋な Mermaid と同じ） */
const PLAIN_FLOW_SOURCES = [
  "plain",
  "styled",
  "wire-ends",
  "icons-shapes",
  "decision",
  "headless",
  "long-title",
  "wire-crosses-title",
  "group-title-widths",
  ...Object.keys(MAP_FLOW_SHAPE_SOURCES),
  ...Object.keys(MAP_FLOW_ROUND_TRIPS),
];

/** 構成図のストーリーの説明（見本の補足の説明に、引数の説明を重ねる） */
const mapFlowStoryNotes = ({
  args,
  data,
}: {
  args: PartArgs;
  data: ReturnType<typeof parseMapData>["data"];
}): Record<string, string> => ({
  ...(PLAIN_FLOW_SOURCES.includes(textArg(args["source"]))
    ? {}
    : noteTexts(data.notes)),
  ...jsonObject({ value: args["notes"], is: recordOf(isString) }),
});

/** 種類の行の高さ（px。文字の大きさ 11px × 行の高さ 1.35） */
const STORY_KIND_ROW = 15;

/** 構成図のストーリーの、形状と往復の線の決まり。画面では描いて測る文字の範囲を、種類の行を含めて見積もる */
const mapFlowStoryRules = ({
  chart,
  args,
  overrides,
  shown,
}: {
  chart: Flowchart;
  args: PartArgs;
  overrides: Record<string, MapOverride>;
  shown: Pick<
    Parameters<typeof renderMapFlow>[0],
    "lines" | "colors" | "styles" | "changes" | "notes" | "hints"
  >;
}): FlowchartRules => {
  const { padX, padRight, border, nameSize } = LABEL_METRICS;
  const maxWidth =
    args["node_fit"] === "width"
      ? MAP_LAYOUT.maxWidthWide
      : MAP_LAYOUT.maxWidth;
  const contents = Object.fromEntries(
    chart.nodes.map((node) => {
      const lines = splitLines({
        text: node.label,
        width: maxWidth - padX - padRight - border * 2,
        measure: estimateTextWidth,
      });
      const hasKind = storyKindLabel({ chart, id: node.id }) !== undefined;
      return [
        node.id,
        {
          w: Math.ceil(
            textWidth({ text: lines.join("\n"), measure: estimateTextWidth }),
          ),
          h:
            Math.ceil(lines.length * nameSize * 1.35) +
            (hasKind ? STORY_KIND_ROW : 0),
        },
      ];
    }),
  );
  return {
    contents,
    marks: nodeMarksOf({
      chart,
      changes: shown.changes ?? {},
      notes: shown.notes ?? {},
      annotations: {},
      hints: shown.hints !== false,
    }),
    lookOf: wireLookOf(shown),
    apart: new Set(
      Object.entries(overrides)
        .filter(([, { ends, via }]) => ends !== undefined || via !== undefined)
        .map(([id]) => id),
    ),
  };
};

/** 部品『mapの構成図』の 1 つの図の枠 */
const mapFlowStory = (args: PartArgs): string => {
  const entered =
    typeof args["entered"] === "string" ? args["entered"] : undefined;
  const collapsed = jsonList(args["collapsed"]);
  const { data } = parseMapData(mapFlowStoryData(args));
  const changes = jsonObject({
    value: args["changes"],
    is: recordOf(oneOf(["added", "changed", "removed"] as const)),
  });
  const chart = parseFlowchart(
    mapFlowStorySource({ source: args["source"], changes }),
  );
  const overrides = mapFlowStoryOverrides(args);
  const shown = {
    lines: mapFlowStoryLines(args),
    notes: mapFlowStoryNotes({ args, data }),
    colors: mapFlowStoryColors({ data, changes }),
    changes,
    styles: mapFlowStoryStyles(chart),
    hints: hintsOf(args["hints"]),
  };
  const placed = layoutMap({
    chart,
    view: { collapsed, entered },
    options: {
      overrides,
      nodeFit: args["node_fit"] === "width" ? "width" : "height",
      flowchart: mapFlowStoryRules({ chart, args, overrides, shown }),
      measureText: estimateTextWidth,
    },
  });
  // 図に描くときと同じく、同じ辺の線の端を並べてから、同じ区間を通る線を並べる
  const separated = {
    ...placed,
    wires: separateWires({ ...placed, wires: spreadWireEnds(placed) }).wires,
  };
  const layout = {
    ...separated,
    wires: attachedWires({
      layout: separated,
      wires:
        args["source"] === "route" && args["moved"] === true
          ? routeAfterDrag(separated)
          : separated.wires,
    }),
  };
  const focus = jsonObject({
    value: args["focus"],
    is: objectOf({
      required: { nodes: arrayOf(isString), wires: arrayOf(isString) },
    }),
  });
  const selected = jsonList(args["selected"]);
  const html = mapFrame({
    title: typeof args["title"] === "string" ? args["title"] : "全体の構成",
    part: renderMapFlow({
      layout,
      kinds: MAP_CONFIG.kinds,
      ...shown,
      terms: jsonObject({ value: args["terms"], is: recordOf(isString) }),
      links: jsonObject({ value: args["links"], is: recordOf(isString) }),
      collapsed,
      entered,
      selected,
      focus,
      // 選んだノードの線か、強調する線にデータの印を流す（mount の attachMapFlow と同じ）
      packets: (selected.length > 0
        ? layout.wires
            .filter((wire) =>
              selected.length === 1
                ? selected.includes(wire.from) || selected.includes(wire.to)
                : selected.includes(wire.from) && selected.includes(wire.to),
            )
            .map((wire) => wire.id)
        : (focus?.wires ?? [])
      ).flatMap((id) => {
        const wire = layout.wires.find((item) => item.id === id);
        if (wire?.roundTrip !== undefined)
          return roundTripPackets({ wire, flow: "both", layout: data.layout });
        const packet = data.layout[id]?.packet;
        return [
          {
            wire: id,
            direction: "forward" as const,
            color: packet?.color,
            shape: packet?.shape,
            fill: packet?.fill,
          },
        ];
      }),
      packetStyle: mapFlowStoryPacketStyle(args),
      dragging: undefined,
      id: "story-map",
    }),
    frame: {
      width: layout.width,
      height: layout.height,
      ...mapStoryPanel({ args, entered: entered !== undefined }),
    },
  });
  return finishFlowStory({ args, html });
};

/** アイコンの見本は、開いたときの見え方にする（アイコンの形状・記載の警告。読み込めない画像は、図の操作が削除した後の名前だけ） */
const finishFlowStory = ({
  args,
  html,
}: {
  args: PartArgs;
  html: string;
}): string => {
  if (args["source"] !== "icons-shapes") return html;
  const broken = new RegExp(
    `<img class="mdmark-diagram-node-img" src="${STORY_BROKEN_NODE_IMAGE}"[^>]*>`,
  );
  return `${mapIconWarning(chartSource(args))}${fillStoryMapIcons(html).replace(broken, "")}`;
};

/** 構成図のストーリーの見本の Mermaid（計画した変更は持たない見本だけ） */
const chartSource = (args: PartArgs): string =>
  mapFlowStorySource({ source: args["source"], changes: undefined });

/** 図の枠の中が空のアイコンの場所に形状を入れる（`attachMap` が開いたときに入れる形状。ストーリーは配布物にまとめたアイコンと lucide のパッケージから入れる） */
const fillStoryMapIcons = (html: string): string =>
  html.replace(
    /<span class="mdmark-map-icon" data-icon="([^"]+)" aria-hidden="true"><\/span>/g,
    (...[whole, name]: [whole: string, name: string]) => {
      const svg = storyIconSvg(name);
      return svg === undefined
        ? whole
        : `<span class="mdmark-map-icon" data-icon="${name}" aria-hidden="true">${svg}</span>`;
    },
  );

/** Lucide のアイコンに対応付けられないアイコンの名前の、map の範囲の前の記載の警告（`attachMap` が出す警告と同じ） */
const mapIconWarning = (mermaid: string): string => {
  const items = collectPlainMapProblems({
    kind: "flowchart",
    mermaid,
    line: undefined,
  })
    .filter((item) => item.kind === "map_unknown_icon")
    .map((item) => ({ label: "", message: item.message }));
  return items.length === 0
    ? ""
    : renderSyntaxWarning({
        mark: "map",
        message: "の範囲の書き方に誤りがあります。読めた分で描いています。",
        items,
      });
};

/** ER 図のグループの中のテーブルの数（入れ子のグループの中を含む。mount の attachMapEr と同じ） */
const tablesUnder = ({
  chart,
  group,
}: {
  chart: Flowchart;
  group: string;
}): number =>
  chart.nodes.filter((node) => {
    let at = node.parent;
    while (at !== undefined && at !== group)
      at = chart.groups.find(({ id }) => id === at)?.parent;
    return at === group;
  }).length;

/** ストーリーの引数 `packet_fills`・`packet_palettes` が `all` なら塗り方・色合いごとの図を並べ、それ以外は 1 つの図 */
const mapFlowStories = (args: PartArgs): string => {
  if (args["packet_fills"] === "all")
    return PACKET_FILLS.map((fill) =>
      mapFlowStory({ ...args, packet_fill: fill, title: `塗り方 ${fill}` }),
    ).join("");
  if (args["packet_palettes"] === "all")
    return PACKET_PALETTES.map((palette) =>
      mapFlowStory({
        ...args,
        packet_palette: palette,
        title: `色合い ${palette}`,
      }),
    ).join("");
  return mapFlowStory(args);
};

/** ストーリーの引数 `packet_fill`・`packet_palette` の塗り方と色合い（一覧に無い値は既定） */
const mapFlowStoryPacketStyle = (args: PartArgs) => ({
  fill: oneOf(PACKET_FILLS)(args["packet_fill"])
    ? args["packet_fill"]
    : DEFAULT_PACKET_STYLE.fill,
  palette: oneOf(PACKET_PALETTES)(args["packet_palette"])
    ? args["packet_palette"]
    : DEFAULT_PACKET_STYLE.palette,
});

/** 構成図のストーリーの配置の上書き（`route` は L 字の線の図の位置と端、`ends` は mount->marker の端、`groupSizes` は角で変えたグループの大きさ） */
const mapFlowStoryOverrides = (args: PartArgs): Record<string, MapOverride> => {
  if (args["source"] === "route") return MAP_FLOW_ROUTE_OVERRIDES;
  if (
    args["source"] === "unplaced-label" ||
    args["source"] === "round-trip-unplaced"
  )
    return storyPositions(parseMapData(UNPLACED_FLOW.data).data);
  if (args["source"] === "round-trip-separate")
    return { "d->c": { ends: { from: "bottom", to: "bottom" } } };
  const ends = jsonObject({ value: args["ends"], is: isMapEnds });
  const sizes =
    jsonObject({
      value: args["groupSizes"],
      is: recordOf(objectOf({ required: { w: isNumber, h: isNumber } })),
    }) ?? {};
  return {
    ...(ends === undefined ? {} : { "mount->marker": { ends } }),
    ...Object.fromEntries(
      Object.entries(sizes).map(([group, minSize]) => [group, { minSize }]),
    ),
  };
};

/** L 字の線の縦の区間を、右上のノードの右端より 30px 右へ動かした線 */
const routeAfterDrag = (layout: MapLayout): MapLayout["wires"] => {
  const wire = layout.wires.find((item) => item.id === "a->c");
  const target = layout.nodes.find((node) => node.id === "c");
  if (!wire || !target) return layout.wires;
  const segment = wire.points.findIndex(
    (...[point, index]) => point[0] === wire.points[index + 1]?.[0],
  );
  const x = wire.points[segment]?.[0] ?? 0;
  return applyWireShifts({
    layout,
    state: {
      wireShifts: {
        [wire.id]: [
          {
            segment,
            offset: target.x + target.w + 30 - x,
            count: wire.points.length,
          },
        ],
      },
    },
  }).wires;
};

/** 用語の意味の Markdown の見本 */
const MAP_TERM_MARKDOWN = "**JSON** の値。[例](https://example.com/)";

/** Markdown の意味を持つ用語のツールチップのストーリー: 構成図のノードの名前の用語（`term`）か、用語を含む説明のマーカー（`hint`）にフォーカスして開く */
const termMarkdownTipStory = (target: unknown): string =>
  mapFlowStory({
    terms: { 補足: renderMarkdownValue({ markdown: MAP_TERM_MARKDOWN }) },
    ...(target === "hint" ? { notes: { data: "補足のキーを検査する" } } : {}),
  }) +
  storyMarker({
    args: {},
    focus:
      target === "hint"
        ? "[data-node=data] .mdmark-diagram-info"
        : ".mdmark-term",
  });

/** ノードのマーカー・線のラベル・用語のツールチップのストーリー */
const plainTipStory = ({
  args,
  open,
}: {
  args: PartArgs;
  open: boolean;
}): string => {
  const kind = args["kind"] === "hint" ? "hint" : "wire";
  // 置き場所が無く図に描かない線のラベル: 線の押せる帯の上に、見出しだけを出す
  if (args["unlabeled"] === true)
    return tipStoryBox({
      owner: TIP_STORY_WIRE,
      tip: renderDiagramTip({
        id: "story-tip",
        kind: "wire",
        label: UNLABELED_TIP_TEXT,
        unlabeled: true,
        open,
      }),
      open,
    });
  const tip =
    args["term"] === true
      ? renderDiagramTip({
          id: "story-tip",
          kind: "term",
          label: "意思決定モデル",
          meaning: renderMarkdownValue({
            markdown: SAMPLE_TERMS["意思決定モデル"] ?? "",
          }),
          open,
        })
      : renderDiagramTip({
          id: "story-tip",
          kind,
          label: "本文",
          tip: "件名を除いた本文。署名と引用は落とす",
          ...(kind === "hint" ? { hint: NODE_HINT_TEXT } : {}),
          open,
        });
  const owner =
    args["term"] === true
      ? '<span class="mdmark-term" tabindex="0" aria-describedby="story-tip">意思決定モデル</span>'
      : kind === "hint"
        ? '<button class="mdmark-diagram-info" type="button" aria-label="「窓口の MCP」の説明" aria-describedby="story-tip">i</button>'
        : '<span class="mdmark-diagram-label has-tip" tabindex="0" aria-describedby="story-tip">本文</span>';
  return tipStoryBox({ owner, tip, open });
};

/** map の図の中に、ツールチップと持ち主を並べる（往復の線と形状の名前のツールチップの外観は、map の図の中でのみ適用される） */
const mapTipStoryBox = (args: Parameters<typeof tipStoryBox>[0]): string =>
  `<div class="mdmark-diagram" data-diagram="map">${tipStoryBox(args)}</div>`;

/** 1 本にまとめた線のツールチップのストーリー。`roundTrip` は往復の線、無ければ閉じたグループへの線 */
const mergedTipStory = ({
  roundTrip,
  open,
}: {
  roundTrip: boolean;
  open: boolean;
}): string =>
  mapTipStoryBox({
    owner: TIP_STORY_WIRE,
    tip: renderDiagramTip({
      id: "story-tip",
      kind: "merged",
      label: roundTrip
        ? "画面からサーバーへの線"
        : "記法の読み取りから配置への線",
      merged: roundTrip
        ? [
            {
              from: "画面",
              to: "サーバー",
              label:
                "注文の内容と届け先と支払いの方法を JSON にまとめて送信する",
              direction: "right",
              tip: "送信の前に入力を検査する",
            },
            {
              from: "サーバー",
              to: "画面",
              label: "受付番号を返却する",
              direction: "left",
            },
          ]
        : [
            {
              from: "Mermaid の記法の読み取り",
              to: "入れ子のグループの自動配置",
              tip: "ノードと線",
            },
            {
              from: "補足の検査",
              to: "入れ子のグループの自動配置",
              tip: "layout の上書き",
            },
          ],
      open,
    }),
    open,
  });

/** 名前を図に描かない形状のツールチップのストーリー */
const nodeNameTipStory = (open: boolean): string =>
  fillStoryMapIcons(
    mapTipStoryBox({
      owner: TIP_STORY_WIRE,
      tip: renderDiagramTip({
        id: "story-tip",
        kind: "name",
        label: "受付の開始",
        nodeKind: { label: "処理", icon: "cog" },
        hint: "窓口が開いた時点",
        annotations: [
          { number: 1, html: "条件を満たさないときは次の工程へ進む。" },
        ],
        open,
      }),
      open,
    }),
  );

/** 省略した文字の全文のストーリー */
const fullTextTipStory = (open: boolean): string =>
  tipStoryBox({
    owner: `<button class="map-axis-branch is-truncated" type="button" data-axis-text="branch" style="position:static" aria-describedby="story-tip">${LONG_NAME}</button>`,
    tip: renderDiagramTip({
      id: "story-tip",
      kind: "hint",
      label: LONG_NAME,
      hint: LONG_NAME,
      open,
    }),
    open,
  });

/** ツールチップと持ち主を図の枠に並べる。開いた状態は、持ち主を含む枠の上端の上に出す（画面に対する位置は操作が決める）ため、上に余白を取る */
const tipStoryBox = ({
  owner,
  tip,
  open,
}: {
  owner: string;
  tip: string;
  open: boolean;
}): string => {
  const placedTip = open
    ? tip.replace(
        'role="tooltip"',
        'role="tooltip" style="position:absolute;inset-block:auto 100%;inset-inline-start:0.5rem"',
      )
    : tip;
  return `<div style="padding-block-start:${open ? "11rem" : "0"}"><div class="mdmark-diagram-box" style="min-height:11rem;padding:1rem">${owner}${placedTip}</div></div>`;
};

/** 表の行ごとの指定のストーリーが持つ、利用側の見本の CSS（モック `docs/mock/refs/839/assets/mock.css` と同じ規則） */
const STORY_ROW_CLASS_STYLE =
  "<style>tr.is-withdrawn > td { color: var(--mdmark-color-muted); text-decoration: line-through; } td.is-dirty { background: color-mix(in srgb, #e5a50a 22%, transparent); }</style>";

/** ビューのカードの中身のストーリーで、アプリが `div.mdmark-view-card-body` に入れる見本の中身（モック `docs/mock/components/mdmark-view/` の関数と同じ中身） */
const STORY_CARD_STYLE =
  "<style>.story-card { display: flex; flex-direction: column; gap: 4px; } .story-card-head { display: flex; gap: 4px; align-items: start; justify-content: space-between; } .story-card-id { margin-right: 4px; padding: 0 4px; border-radius: 4px; background: var(--mdmark-color-current-bg); font-family: var(--mdmark-font-mono); font-size: 12px; } .story-card-star { display: inline-grid; place-items: center; min-width: 32px; min-height: 32px; border: 0; background: transparent; color: var(--mdmark-color-muted); } .story-card-star svg { width: 16px; height: 16px; } .story-card-tags { display: flex; flex-wrap: wrap; gap: 4px; } .story-card-tags button { min-height: 24px; padding: 0 8px; border: 1px solid var(--mdmark-color-border); border-radius: 999px; background: transparent; color: var(--mdmark-color-text); font: inherit; font-size: 12px; }</style>";

/** 見本の中身の星のボタンのアイコン（Lucide の star） */
const STORY_STAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/></svg>';

/** ビューのカードの中身のストーリーで、空の `div.mdmark-view-card-body` にアプリの見本の中身を入れる */
const fillStoryCards = ({
  html,
  items,
}: {
  html: string;
  items: string[][];
}): string => {
  const titles = new Map(
    items.map((...[values, index]) => [
      `T${String(index + 1)}`,
      values[0] ?? "",
    ]),
  );
  return (
    STORY_CARD_STYLE +
    html.replace(
      /<div class="mdmark-view-card-body" data-key="([^"]*)"><\/div>/g,
      (...[, key]: [_: string, key: string]) =>
        `<div class="mdmark-view-card-body" data-key="${key}"><div class="story-card"><div class="story-card-head"><span><span class="story-card-id">${escapeHtml(key)}</span>${escapeHtml(titles.get(key) ?? "")}</span><button type="button" class="story-card-star" aria-pressed="false" aria-label="お気に入り" title="お気に入り">${STORY_STAR_SVG}</button></div><div class="story-card-tags"><button type="button">設計</button><button type="button">表</button></div></div></div>`,
    )
  );
};

/** ビューの列の末尾の要素のストーリーの、アプリの見本の要素の外観 */
const STORY_COLUMN_FOOTER_STYLE =
  "<style>.story-pager { display: flex; gap: 4px; align-items: center; justify-content: space-between; box-sizing: border-box; min-height: 40px; background: var(--mdmark-color-bg-opaque); font-size: 12px; } .story-pager button { min-height: 32px; padding: 0 8px; border: 1px solid var(--mdmark-color-border); border-radius: 4px; background: transparent; color: var(--mdmark-color-text); font: inherit; }</style>";

/** 高さに収めたボードのストーリーで、見本の要素をボードの下端に留めるアプリの CSS */
const STORY_COLUMN_FOOTER_STICKY_STYLE =
  "<style>@media not print { .story-pager { position: sticky; bottom: 0; } }</style>";

/** ビューの列の末尾の要素のストーリーで、空の `div.mdmark-view-column-footer` にアプリの見本の要素を入れる（無ければ何もしない） */
const fillStoryColumnFooters = ({
  html,
  sticky,
}: {
  html: string;
  sticky: boolean;
}): string => {
  const filled = html.replace(
    /(<div class="mdmark-view-column-footer" data-column="[^"]*">)(<\/div>)/g,
    '$1<div class="story-pager"><button type="button">前へ</button><span>1 / 25 ページ</span><button type="button">次へ</button></div>$2',
  );
  const style =
    STORY_COLUMN_FOOTER_STYLE +
    (sticky ? STORY_COLUMN_FOOTER_STICKY_STYLE : "");
  // ビューの前に配置すると、ビューが最初の子でなくなって上の余白が付くため、最初の見本の要素の前に配置する
  return filled.replace(
    '<div class="story-pager">',
    `${style}<div class="story-pager">`,
  );
};

/** ストーリーの引数から、コメントの一覧の部品の引数を作る */
const commentListProps = (
  args: PartArgs,
): Parameters<typeof renderCommentList>[0] => ({
  comments: storyValue({
    value: args["comments"],
    is: arrayOf(isCommentListEntry),
  }),
  selected: jsonList(args["selected"]),
  ...(Array.isArray(args["actions"])
    ? {
        actions: storyValue({
          value: args["actions"],
          is: arrayOf(
            objectOf({ required: { key: isString, label: isString } }),
          ),
        }),
      }
    : {}),
  ...(typeof args["editing"] === "object" && args["editing"] !== null
    ? {
        editing: storyValue({
          value: args["editing"],
          is: objectOf({ required: { id: isString, value: isString } }),
        }),
      }
    : {}),
  ...(typeof args["unanchoredTitle"] === "string"
    ? { unanchoredTitle: args["unanchoredTitle"] }
    : {}),
  removed: jsonList(args["removed"]),
  leadSlots: args["leadSlots"] === true,
  bodySlots: args["bodySlots"] === true,
  footerSlots: args["footerSlots"] === true,
  ...(typeof args["quoteLines"] === "number"
    ? { quoteLines: args["quoteLines"] }
    : {}),
  id: textArg(args["id"] ?? ""),
});

/** コメントの一覧の行の差し込みのストーリーのアプリの外観（モック `docs/mock/refs/866/` の場面 `app-rows`） */
const STORY_COMMENT_ROW_STYLE =
  "<style>.story-badge { max-width: 100%; padding: 0 6px; border-radius: 8px; overflow-wrap: anywhere; background: var(--mdmark-color-current-bg); color: var(--mdmark-color-muted); font-size: 12px; } .story-comment-body { overflow-wrap: anywhere; white-space: pre-line; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 5; } .story-more { align-self: flex-start; padding: 0; border: 0; background: none; color: var(--mdmark-color-link); font: inherit; font-size: 13px; } .story-warn { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; color: var(--mdmark-color-muted); font-size: 12px; } .story-warn button { min-height: 32px; padding: 0 10px; border: 1px solid var(--mdmark-color-border); border-radius: 6px; background: var(--mdmark-color-bg-opaque); color: var(--mdmark-color-text); font: inherit; font-size: 13px; }</style>";

/** 2 つの文を比べる部品の見本の文: 変更前は 3 項目、変更後は 2 項目めを書き換え、3 項目めを削除し、末尾に 1 項目を追加した箇条書き */
const COMPARE_SAMPLE_TEXTS = [
  "<ul><li>読み込みは 1 回</li><li>書き込みは 2 回</li><li>保存は手動</li></ul>",
  "<ul><li>読み込みは 1 回</li><li>書き込みは 1 回</li><li>通知を出す</li></ul>",
];

/** 色分けした 2 行のコードの全体を、単語ごとのマーカーで包んだコードブロック（`focusComment` で移った後の構造と同じ） */
const focusedCodeBlock = (): string => {
  const lines = [{ text: "const a = 1;" }, { text: "const b = 2;" }];
  const html = highlightCodeBlock({
    html: renderCodeBlock({
      language: "ts",
      title: "",
      lineNumbers: false,
      lines,
    }),
    language: "ts",
    lines,
  });
  let interactive = true;
  /** 1 行の中の文字ごとにマーカーで包む */
  const markLine = (line: string): string => {
    const parts = line.split(/(<[^>]*>)/).filter((part) => part !== "");
    const isText = (part: string): boolean => !part.startsWith("<");
    const first = parts.findIndex(isText);
    const last = parts.map(isText).lastIndexOf(true);
    return parts
      .map((...[part, index]) => {
        if (!isText(part)) {
          return part;
        }
        const mark = renderCommentMark({
          text: part,
          focused: true,
          interactive,
          joinStart: index !== first,
          joinEnd: index !== last,
        });
        interactive = false;
        return mark;
      })
      .join("");
  };
  return html.replace(
    /(<code[^>]*>)([\s\S]*?)(<\/code>)/,
    (...[, open = "", body = "", close = ""]: string[]) =>
      `${open}${body.split("\n").map(markLine).join("\n")}${close}`,
  );
};

/** コメントの一覧の差し込みのストーリーで、空の行の頭・本文・本文の下にアプリの見本の中身を入れる */
const fillStoryCommentRows = ({
  html,
  comments,
}: {
  html: string;
  comments: CommentListEntry[];
}): string => {
  const bodies = new Map(comments.map((entry) => [entry.id, entry.body]));
  return (
    STORY_COMMENT_ROW_STYLE +
    html.replace(
      /<div class="mdmark-comment-list-(lead|body|footer)" data-id="([^"]*)"><\/div>/g,
      (...[, name, id]: [_: string, name: string, id: string]) => {
        const open = `<div class="mdmark-comment-list-${name}" data-id="${id}">`;
        if (name === "lead") {
          return `${open}<span class="story-badge">${id === "c-1" ? "反映済み" : "未反映"}</span></div>`;
        }
        if (name === "body") {
          return `${open}<span class="story-comment-body">${escapeHtml(bodies.get(id) ?? "")}</span></div>`;
        }
        return id === "c-2"
          ? `${open}<button type="button" class="story-more">続きを表示</button><div class="story-warn">箇所が本文に合いません<button type="button">箇所を解除</button></div></div>`
          : `${open}</div>`;
      },
    )
  );
};

/** ストーリーの引数 `nameLines`（描いて測った名前の行の数。省くと見積もる） */
const nameLinesArg = (
  args: PartArgs,
): { nameLines?: Record<string, number> } => {
  const nameLines = jsonObject({
    value: args["nameLines"],
    is: recordOf(isNumber),
  });
  return nameLines === undefined ? {} : { nameLines };
};

const PART_RENDERERS: Record<string, (args: PartArgs) => string> = {
  "map-flow": mapFlowStories,
  "map-er": (args) => {
    const samples: Record<string, { mermaid: string; data: string }> = {
      "line-breaks": { mermaid: MAP_LINE_BREAKS.er, data: "{}" },
      "long-names": { mermaid: MAP_LONG_LABELS.er, data: "{}" },
      subgraph: { mermaid: MAP_ER_SUBGRAPH, data: MAP_ER_SUBGRAPH_DATA },
      "wire-labels": { mermaid: LABELED_ER, data: "{}" },
      "unplaced-label": UNPLACED_ER,
    };
    const sample = samples[textArg(args["sample"])] ?? {
      mermaid: MAP_ER,
      data: MAP_ER_DATA,
    };
    const er = parseErDiagram(sample.mermaid);
    const { data } = parseMapData(sample.data);
    const collapsed = jsonList(args["collapsed"]);
    const entered =
      typeof args["entered"] === "string" ? args["entered"] : undefined;
    const selected = jsonList(args["selected"]);
    const fanouts =
      jsonObject({ value: args["fanouts"], is: arrayOf(isMapErFanout) }) ?? [];
    const relations = erPartRelations(er);
    const tables = er.tables.map((table) => ({
      name: table.name,
      columns: table.columns,
      notes: erColumnNotes({ table, notes: data.notes }),
    }));
    const { overrides, heads, nameLines } = erOverrides({
      ...nameLinesArg(args),
      er,
      collapsed: new Set(collapsed),
      measureText: estimateTextWidth,
    });
    const chart = erToFlowchart({ er, groups: data.groups });
    const placed = layoutMap({
      chart,
      view: { collapsed, entered },
      options: {
        overrides: withStoryPositions({ overrides, data }),
        nodeFit: "height",
        measureText: estimateTextWidth,
      },
    });
    const layout = {
      ...placed,
      wires: rewireMapEr({
        layout: placed,
        tables,
        relations,
        collapsed,
        heads,
      }),
    };
    // 2 つのテーブルを選んだときは、経路のテーブルと関連を強調する（mount の attachMapEr の選び方）
    const path =
      selected.length === 2
        ? erFanouts({
            relations: er.relations,
            a: defined(selected[0]),
            b: defined(selected[1]),
          })
        : undefined;
    const part = renderMapErDiagram({
      layout,
      heads,
      nameLines,
      kinds: {},
      lines: {
        "-.->": { dash: "dashed", head: "none" },
        "---": { head: "none" },
      },
      notes: noteTexts(data.notes),
      collapsed,
      entered,
      selected: path === undefined ? selected : [],
      focus:
        path === undefined
          ? undefined
          : { nodes: path.tables, wires: path.relations },
      packets: (
        jsonObject({
          value: args["packets"],
          is: arrayOf(
            objectOf({
              required: {
                wire: isString,
                direction: oneOf(["forward", "backward", "both"] as const),
              },
            }),
          ),
        }) ?? []
      ).map((packet) => ({ ...packet, color: undefined, shape: undefined })),
      dragging: undefined,
      id: "story-map-er",
      collapsedTag: (group) =>
        `テーブル ${String(tablesUnder({ chart, group }))} 件`,
      tables,
      relations,
      fanouts,
    });
    const frame = mapFrame({ title: "記録の構造", part, frame: layout });
    // 行が増える関連のマーカーにフォーカスしたストーリーは、図の操作を付けてから最初のマーカーにフォーカスする
    return args["focusFanout"] === true
      ? frame + storyMarker({ args, focus: "button.map-er-fanout" })
      : frame;
  },
  "map-state": (args) => {
    // `sample` が `wrapped` なら種類の行を持ち名前が折り返す状態の見本
    const samples: Record<string, string> = {
      wrapped: MAP_STATE_WRAPPED,
      "line-breaks": MAP_LINE_BREAKS.state,
      "wire-labels": LABELED_STATE,
    };
    const sample = samples[textArg(args["sample"])];
    const wrapped = sample !== undefined;
    const diagram = parseStateDiagram(sample ?? MAP_STATE);
    const { data } = parseMapData(wrapped ? "{}" : MAP_STATE_DATA);
    const { chart, loops: selfLoops } = stateToFlowchart(diagram);
    const { shapes, loops, overrides } = statePartInputs({
      chart,
      loops: selfLoops,
    });
    const collapsed = jsonList(args["collapsed"]);
    const entered =
      typeof args["entered"] === "string" ? args["entered"] : undefined;
    const layout = layoutMap({
      chart,
      view: { collapsed, entered },
      options: { overrides, nodeFit: "height", measureText: estimateTextWidth },
    });
    const part = renderMapStateDiagram({
      layout,
      kinds: wrapped ? { state: { label: "状態" } } : {},
      lines: { "-.->": { dash: "dashed", head: "none" } },
      notes: noteTexts(data.notes),
      collapsed,
      entered,
      selected: jsonList(args["selected"]),
      focus: jsonObject({
        value: args["focus"],
        is: objectOf({
          required: { nodes: arrayOf(isString), wires: arrayOf(isString) },
        }),
      }),
      packets: [],
      dragging: undefined,
      id: "story-map-state",
      collapsedTag: (group) =>
        `状態 ${String(diagram.states.filter((state) => state.parent === group && state.kind === "state").length)} 件`,
      shapes,
      loops,
    });
    return mapFrame({ title: "作業の状態", part, frame: layout });
  },
  "map-class": (args) => {
    // `sample` が `long` なら長いメンバーとラベルのクラス図、`line-breaks` なら改行を持つクラス図
    const samples: Record<string, { mermaid: string; data: string }> = {
      long: { mermaid: MAP_LONG_CLASS, data: MAP_LONG_CLASS_DATA },
      "line-breaks": { mermaid: MAP_LINE_BREAKS.class, data: "{}" },
      "long-names": { mermaid: MAP_LONG_LABELS.class, data: "{}" },
    };
    const sample = samples[textArg(args["sample"])] ?? {
      mermaid: MAP_CLASS,
      data: MAP_CLASS_DATA,
    };
    const diagram = parseClassDiagram(sample.mermaid);
    const { data } = parseMapData(sample.data);
    const collapsed = jsonList(args["collapsed"]);
    const entered =
      typeof args["entered"] === "string" ? args["entered"] : undefined;
    const widths = Object.fromEntries(
      Object.entries(data.layout).flatMap(([id, entry]) =>
        entry.width === undefined ? [] : [[id, entry.width]],
      ),
    );
    const inputs = classPartInputs({
      diagram,
      view: {
        ...nameLinesArg(args),
        collapsed: new Set(collapsed),
        widths,
        maxWidth: MAP_LAYOUT.maxWidth,
        measureText: estimateTextWidth,
        measureLabel: (text) =>
          (estimateTextWidth(text) * 11) / LABEL_METRICS.nameSize,
      },
    });
    const chart = classToFlowchart(diagram);
    const selected = jsonList(args["selected"]);
    // 2 つのクラスを選んだときは、つなぐ最短の経路を残す（mount の attachMapClass の選び方）
    const path =
      selected.length === 2
        ? shortestPathKept({
            edges: chart.edges.filter((edge) => !edge.to.startsWith("note_")),
            ends: [defined(selected[0]), defined(selected[1])],
          })
        : undefined;
    const placed = layoutMap({
      chart,
      view: { collapsed, entered },
      options: {
        overrides: inputs.overrides,
        nodeFit: "height",
        // attachMapClass と同じく、段の間を線のラベルの幅で広げない
        labelGap: false,
        measureText: estimateTextWidth,
      },
    });
    const layout = { ...placed, wires: spreadWireEnds(placed) };
    const part = renderMapClassDiagram({
      layout,
      kinds: MAP_CLASS_KINDS,
      lines: {},
      notes: noteTexts(data.notes),
      links: jsonObject({ value: args["links"], is: recordOf(isString) }),
      hints: args["hints"] !== false,
      collapsed,
      entered,
      selected,
      focus: undefined,
      packets: [],
      dragging: undefined,
      id: "story-map-class",
      keep:
        path === undefined
          ? undefined
          : { nodes: [...path.nodes], wires: [...path.wires] },
      collapsedTag: (space) =>
        `クラス ${String(diagram.classes.filter((item) => item.namespace === space).length)} 件`,
      classes: inputs.classes,
      ends: inputs.ends,
      truncated: jsonList(args["truncated"]),
    });
    // mount と同じく、等倍より縮めない
    const html = mapFrame({
      title: "型の構成",
      part,
      frame: { ...layout, fitMin: 1 },
    });
    // 省略した種類のラベルの全文を出したストーリーは、図の操作を付けてからラベルにフォーカスする
    return typeof args["focusText"] === "string"
      ? html + storyMarker({ args, focus: args["focusText"] })
      : html;
  },
  "map-architecture": (args) => {
    const external = args["source"] === "external-icon";
    const broken = args["source"] === "line-breaks";
    const diagram = parseArchitecture(
      broken
        ? MAP_LINE_BREAKS.architecture
        : external
          ? MAP_ARCH_EXTERNAL
          : MAP_ARCH,
    );
    const { data } = parseMapData(broken ? "{}" : MAP_ARCH_DATA);
    const collapsed = jsonList(args["collapsed"]);
    const entered =
      typeof args["entered"] === "string" ? args["entered"] : undefined;
    const { chart, overrides, kinds } = architectureToFlowchart(diagram);
    const placed = layoutMap({
      chart,
      view: { collapsed, entered },
      options: { overrides, nodeFit: "height", measureText: estimateTextWidth },
    });
    const ends = Object.fromEntries(
      Object.entries(data.layout).flatMap(([id, entry]) =>
        entry.ends === undefined ? [] : [[id, entry.ends]],
      ),
    );
    const selected = jsonList(args["selected"]);
    // 1 つの service を選んだときは、線と相手を残す（mount の attachMapArchitecture の選び方）
    const near =
      selected.length === 1
        ? neighborKept({ edges: chart.edges, id: defined(selected[0]) })
        : undefined;
    const layout = {
      ...placed,
      wires: rewireMapArchitecture({
        layout: placed,
        edges: diagram.edges,
        collapsed,
        ends,
      }),
    };
    const part = renderMapArchitecture({
      layout,
      kinds,
      lines: {},
      notes: noteTexts(data.notes),
      collapsed,
      entered,
      selected,
      focus: undefined,
      packets: [],
      dragging: undefined,
      id: "story-map-architecture",
      keep:
        near === undefined
          ? undefined
          : { nodes: [...near.nodes], wires: [...near.wires] },
      collapsedTag: (group) =>
        `service ${String(diagram.services.filter((item) => item.parent === group && !item.junction).length)} 件`,
      groupIcons: Object.fromEntries(
        diagram.groups.flatMap((group) =>
          group.icon === undefined
            ? []
            : [[group.id, lucideIconOf({ name: group.icon }).icon]],
        ),
      ),
      junctions: diagram.services
        .filter((item) => item.junction)
        .map((item) => item.id),
      heads: Object.fromEntries(
        diagram.edges.map((edge) => [edge.id, edge.head]),
      ),
    });
    if (!external)
      return mapFrame({ title: "配置の構成", part, frame: layout });
    // 対応表に無い外部のアイコン集の名前は、既定のアイコンで描き、範囲の前に記載の警告を出す（`attachMap` と同じ）
    const items = diagram.problems
      .filter((item) => item.kind === "map_unknown_icon")
      .map((item) => ({ label: "", message: item.message }));
    return `${renderSyntaxWarning({
      mark: "map",
      message: "の範囲の書き方に誤りがあります。読めた分で描いています。",
      items,
    })}${fillStoryMapIcons(mapFrame({ title: "配置の構成", part, frame: layout }))}`;
  },
  "map-c4": (args) => {
    const sample =
      C4_SAMPLES[textArg(args["kind"] ?? "")] ?? C4_SAMPLES["context"];
    const diagram = parseC4(defined(sample).mermaid);
    const { data } = parseMapData(defined(sample).data);
    const collapsed = jsonList(args["collapsed"]);
    const entered =
      typeof args["entered"] === "string" ? args["entered"] : undefined;
    const { chart, overrides, reversed, kinds } = c4ToFlowchart(diagram);
    const placed = layoutMap({
      chart,
      view: { collapsed, entered },
      options: {
        overrides: withStoryPositions({ overrides, data }),
        nodeFit: "height",
        measureText: estimateTextWidth,
      },
    });
    const layout = { ...placed, wires: spreadWireEnds(placed) };
    // 閉じた境界の中の要素への関係は、境界へまとめた線に付け替える（mount の attachMapFlow と同じ）
    const drawnWire = (id: string): string => {
      if (layout.wires.some((wire) => wire.id === id)) return id;
      const edge = chart.edges.find((item) => item.id === id);
      return (
        layout.wires.find((wire) =>
          wire.merged?.some(
            (item) => item.from === edge?.from && item.to === edge.to,
          ),
        )?.id ?? id
      );
    };
    const focus = jsonObject({
      value: args["focus"],
      is: objectOf({
        required: { nodes: arrayOf(isString), wires: arrayOf(isString) },
      }),
    });
    const packets =
      jsonObject({
        value: args["packets"],
        is: arrayOf(
          objectOf({
            required: {
              wire: isString,
              direction: oneOf(["forward", "both"] as const),
            },
          }),
        ),
      }) ?? [];
    const part = renderMapC4Diagram({
      layout,
      kinds: { ...MAP_C4_KINDS, ...kinds },
      lines: {},
      notes: noteTexts(data.notes),
      collapsed,
      entered,
      selected: jsonList(args["selected"]),
      focus:
        focus === undefined
          ? undefined
          : { nodes: focus.nodes, wires: focus.wires.map(drawnWire) },
      packets: packets.map((packet) => ({
        wire: drawnWire(packet.wire),
        direction: packet.direction,
        color: undefined,
        shape: "circle" as const,
      })),
      dragging: undefined,
      id: "story-map-c4",
      collapsedTag: (boundary) =>
        `要素 ${String(diagram.elements.filter((item) => c4Under({ diagram, at: item.parent, boundary })).length)} 件`,
      descriptions: Object.fromEntries(
        diagram.elements.map((item) => [item.id, item.description ?? ""]),
      ),
      boundaries: Object.fromEntries(
        diagram.boundaries.map((item) => [item.id, item.kind]),
      ),
      externals: diagram.elements
        .filter((item) => item.external)
        .map((item) => item.id),
      reversed,
    });
    // C4Dynamic の関係を 1 本再生しているときは、描いていないラベルを線の中ほどに出す（mount の attachMapC4 と同じ）
    const played = playedC4Edge({ diagram, chart, wires: focus?.wires });
    return mapFrame({
      title: diagram.title ?? "",
      part: withPlayingLabel({
        part,
        playing:
          played &&
          renderMapC4PlayingLabel({
            layout,
            wire: drawnWire(played.id),
            label: played.label ?? "",
          }),
      }),
      frame: layout,
    });
  },
  "map-sequence": (args) => mapSequenceStory(args),
  "map-list": (args) =>
    narrowed({
      html: renderMapList({
        label: "全体の構成の一覧",
        items: mapStoryListItems(args["list"]),
        collapsed: jsonList(args["collapsed"]),
        focused:
          typeof args["focused"] === "string" ? args["focused"] : undefined,
      }),
      args,
    }),
  "map-mindmap": (args) => {
    const mindmap = parseMindmap(
      args["sample"] === "line-breaks" ? MAP_LINE_BREAKS.mindmap : MAP_MINDMAP,
    );
    const { data } = parseMapData(
      args["layout"] === "colored" ? MINDMAP_COLORED_DATA : MAP_MINDMAP_DATA,
    );
    const layout = mindmapKeyed({ mindmap, values: data.layout });
    const colors = Object.fromEntries(
      Object.entries(layout).flatMap(([key, entry]) =>
        entry.color === undefined ? [] : [[key, entry.color]],
      ),
    );
    const collapsed = [
      ...jsonList(args["collapsed"]),
      ...Object.entries(layout).flatMap(([key, entry]) =>
        entry.collapsed === true ? [key] : [],
      ),
    ];
    const arrange = args["arrange"] === "radial" ? "radial" : "tidy";
    const tree = layoutMindmap({
      mindmap,
      arrange,
      collapsed: new Set(collapsed),
      sizes: new Map(
        mindmap.items.map((item) => [
          item.stateKey,
          mindmapStorySize({ label: item.label, shape: item.shape }),
        ]),
      ),
    });
    for (const item of tree.items)
      item.color = colors[item.stateKey] ?? item.color;
    const part = renderMapMindmap({
      mindmap,
      tree,
      filled: new Set(Object.keys(colors)),
      collapsed,
      selected:
        typeof args["selected"] === "string" ? args["selected"] : undefined,
      focus: jsonObject({
        value: args["focus"],
        is: objectOf({ required: { nodes: arrayOf(isString) } }),
      }),
      notes: noteTexts(mindmapKeyed({ mindmap, values: data.notes })),
      annotations: {},
      hints: hintsOf(args["hints"]),
      id: "story-map-mindmap",
      terms: undefined,
      arrange,
    });
    return mapFrame({ title: "企画の論点", part, frame: tree });
  },
  "map-axis-grid": (args) =>
    args["kind"] === "closed"
      ? axisGridClosedStories(args)
      : mapAxisGridStory(args),
  "map-band": (args) =>
    renderMapBand({
      mode: args["mode"] === "playback" ? "playback" : "walkthrough",
      unit: bandUnitOf(args),
      total: typeof args["total"] === "number" ? args["total"] : 4,
      index: typeof args["index"] === "number" ? args["index"] : undefined,
      titles: bandTitlesOf(args),
      title: typeof args["title"] === "string" ? args["title"] : "",
      text: typeof args["text"] === "string" ? args["text"] : "",
      playing: args["playing"] === true,
      label: "全体の構成の案内",
    }),
  "diff-toggle": (args) =>
    renderDiffToggle({
      controls: textArg(args["controls"] ?? ""),
      expanded: args["expanded"] === true,
    }),
  "revision-picker": (args) =>
    renderRevisionPicker({
      revisions: storyValue({
        value: args["revisions"],
        is: arrayOf(isDiffRevision),
      }),
      before: textArg(args["before"]),
      after: textArg(args["after"]),
      ...(args["counts"] === undefined
        ? {}
        : {
            counts: storyValue({
              value: args["counts"],
              is: objectOf({ required: { del: isNumber, add: isNumber } }),
            }),
          }),
      idPrefix: "story-picker",
    }),
  "diff-lines": storyDiffLines,
  "diff-html": storyDiffHtml,
  "diff-minimap": (args) =>
    renderDiffMinimap({
      marks: storyValue({
        value: args["marks"],
        is: arrayOf(isDiffMinimapMark),
      }),
      view: storyValue({
        value: args["view"],
        is: objectOf({ required: { top: isNumber, height: isNumber } }),
      }),
    }),
  // 描く先の要素のコンテナクエリ（48rem）で広い幅と狭い幅を切り替えるため、`frameWidth` の幅の要素をコンテナにする
  "diff-side-by-side": (args) =>
    `<div style="container: mdmark / inline-size">${renderDiffSideBySide({
      before: {
        label: textArg(
          args["beforeLabel"] ?? "2026/10/19 16:40 件数を修正する",
        ),
        ...(typeof args["beforeHeading"] === "string"
          ? { heading: args["beforeHeading"] }
          : {}),
      },
      after: {
        label: textArg(args["afterLabel"] ?? "2026/10/20 11:05 追加する"),
        ...(typeof args["afterHeading"] === "string"
          ? { heading: args["afterHeading"] }
          : {}),
      },
      rows: Array.isArray(args["rows"])
        ? storyValue({ value: args["rows"], is: arrayOf(isSideBySideRow) })
        : [],
      idPrefix: "story-diff-pair",
      printPair: args["printPair"] === true,
    })}</div>`,
  // 描く先の要素のコンテナクエリ（48rem）で広い幅と狭い幅を切り替えるため、`frameWidth` の幅の要素をコンテナにする
  compare: (args) =>
    `<div style="container: mdmark / inline-size">${renderCompare({
      names: storyValue({ value: args["names"], is: arrayOf(isString) }),
      texts: Array.isArray(args["texts"])
        ? storyValue({ value: args["texts"], is: arrayOf(isString) })
        : COMPARE_SAMPLE_TEXTS,
      ...(args["mode"] === undefined
        ? {}
        : {
            mode: storyValue({ value: args["mode"], is: oneOf(COMPARE_MODES) }),
          }),
      ...(args["shown"] === undefined
        ? {}
        : {
            shown: storyValue({
              value: args["shown"],
              is: oneOf(COMPARE_MODES),
            }),
          }),
      ...(typeof args["selected"] === "number"
        ? { selected: args["selected"] }
        : {}),
      rows: Array.isArray(args["rows"])
        ? storyValue({ value: args["rows"], is: arrayOf(isCompareRow) })
        : [],
      idPrefix: "story-compare",
      collapse: storyValue({
        value: args["collapse"],
        is: orUndefined(isCollapseMode),
      }),
      ...(typeof args["title"] === "string" ? { title: args["title"] } : {}),
      narrow: args["narrow"] === true,
    })}</div>`,
  "diff-blocks": (args) => {
    const unit = storyValue({
      value: args["unit"],
      is: oneOf(["block", "item", "row"] as const),
    });
    const html = renderDiffBlock({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["add", "del"] as const),
      }),
      unit,
      html: textArg(args["html"] ?? ""),
    });
    // 項目と行はリスト・表の中に、ブロックは前後の段落の間に配置し、変えていないブロックと文字の位置が一致することを見せる
    if (unit === "item") {
      return `<ol><li>前の項目</li>${html}<li>後ろの項目</li></ol>`;
    }
    if (unit === "row") {
      return `<table><thead><tr><th>項目</th><th>内容</th><th>担当</th></tr></thead><tbody><tr><td>前の行</td><td>前の内容</td><td>開発者</td></tr>${html}<tr><td>後ろの行</td><td>後ろの内容</td><td>開発者</td></tr></tbody></table>`;
    }
    return `<p>前の段落</p>${html}<p>後ろの段落</p>`;
  },
  "diff-message": (args) =>
    renderDiffMessage({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["same", "single", "loading", "identical"] as const),
      }),
      spinner: args["spinner"] === true,
    }),
  "syntax-warning": (args) =>
    renderSyntaxWarning({
      mark: optionalText(args["mark"]),
      message: textArg(args["message"] ?? ""),
      items: storyValue({
        value: args["items"],
        is: orUndefined(arrayOf(isWarningItem)),
      }),
    }),
  "term-tip": (args) => {
    const html = renderTermTip({
      text: textArg(args["text"] ?? ""),
      id: textArg(args["id"] ?? ""),
      meaning: optionalText(args["meaning"]),
      docs: storyValue({
        value: args["docs"],
        is: orUndefined(arrayOf(isTermTipDoc)),
      }),
      replacement: storyValue({
        value: args["replacement"],
        is: orUndefined(
          objectOf({
            required: { term: isString },
            optional: { meaning: isString },
          }),
        ),
      }),
      alias: storyValue({
        value: args["alias"],
        is: orUndefined(isMdmarkAliasValue),
      }),
      copy: storyValue({
        value: args["copy"],
        is: orUndefined(oneOf(["idle", "copied", "failed"] as const)),
      }),
      below: args["below"] === true,
    });
    // 開いた状態を見せるストーリーは、単語の枠に `is-open` を付け、ツールチップの上と下に余白を取る
    const open = args["open"] === true;
    const wrap = open
      ? html.replace(
          'class="mdmark-term-wrap',
          'class="mdmark-term-wrap is-open',
        )
      : html;
    const space = open ? "22rem" : "0";
    return `<p style="padding-block:${space}">本文の${wrap}を読み込む。</p>`;
  },
  backlinks: (args) =>
    renderBacklinks({
      id: textArg(args["id"] ?? ""),
      docs: storyValue({
        value: args["docs"],
        is: arrayOf(
          objectOf({ required: { title: isString, href: isString } }),
        ),
      }),
    }),
  table: (args) => {
    // 結合する相手の無い `^^`・`<<` は、記法と同じ記載の警告を表の前に配置する
    const options = storyValue({ value: args, is: isTableOptions });
    const plan = planCellMerges({
      cells: [options.columns ?? [], ...(options.rows ?? [])],
      headRows: 1,
    });
    const warnings = warningsOf({
      mark: "<!-- table: data -->",
      warnings: plan.warnings,
    }).map((warning) => renderSyntaxWarning(warning));
    const style =
      options.rowClasses !== undefined || options.cellClasses !== undefined
        ? STORY_ROW_CLASS_STYLE
        : "";
    const html =
      style +
      warnings.join("") +
      markStoryColumns({
        html: renderTable(options),
        columns: options.columns ?? [],
      });
    return args["fill"] === true
      ? fillElementHost({
          tag: "mdmark-table",
          height: TABLE_FILL_HEIGHT,
          html,
        })
      : html;
  },
  view: (args) => {
    const view = fillStoryColumnFooters({
      html: renderView(storyValue({ value: args, is: isViewArgs })),
      sticky: args["fill"] === true,
    });
    const html =
      args["cardSlots"] === true
        ? fillStoryCards({
            html: view,
            items: storyValue({
              value: args["items"],
              is: arrayOf(arrayOf(isString)),
            }),
          })
        : view;
    return args["fill"] === true
      ? fillElementHost({ tag: "mdmark-view", height: VIEW_FILL_HEIGHT, html })
      : html;
  },
  "comment-list": (args) => {
    const html = renderCommentList(commentListProps(args));
    return args["leadSlots"] === true ||
      args["bodySlots"] === true ||
      args["footerSlots"] === true
      ? fillStoryCommentRows({
          html,
          comments: storyValue({
            value: args["comments"],
            is: arrayOf(isCommentListEntry),
          }),
        })
      : html;
  },
  "comment-button": () => STATIC_POPOVER_STYLE + renderCommentButton(),
  // 画面に留めず、コメントのボタンと並びを 4px 空けて並べる（折り返すときはボタンの下に並べる）
  "selection-actions": (args) => {
    const actions = storyValue({
      value: args["actions"] ?? [],
      is: arrayOf(
        objectOf({
          required: { id: isString, label: isString, icon: isString },
        }),
      ),
    }).map((action) => {
      const svg = storyIconSvg(action.icon);
      return svg === undefined ? action : { ...action, svg };
    });
    const wrapped = args["wrapped"] === true;
    return `<style>.mdmark-comment-add,.mdmark-selection-actions{position:static}</style><div style="display:flex;flex-direction:${wrapped ? "column" : "row"};align-items:flex-start;gap:4px">${renderCommentButton()}${renderSelectionActions({ actions, wrapped })}</div>`;
  },
  "comment-form": (args) =>
    STATIC_POPOVER_STYLE +
    renderCommentForm({
      quote: textArg(args["quote"] ?? ""),
      body: optionalText(args["body"]),
      state: storyValue({
        value: args["state"],
        is: orUndefined(oneOf(["idle", "saving", "empty", "failed"] as const)),
      }),
      id: textArg(args["id"] ?? ""),
    }),
  "comment-mark": (args) => {
    const mark = renderCommentMark({
      text: textArg(args["text"] ?? ""),
      expanded: args["expanded"] === true,
      focused: args["focused"] === true,
      overlap: args["overlap"] === true,
      interactive: args["interactive"] !== false,
      joinStart: args["joinStart"] === true,
      joinEnd: args["joinEnd"] === true,
    });
    if (args["placement"] === "strong") {
      const next = renderCommentMark({
        text: "変数",
        interactive: false,
        expanded: true,
        joinStart: true,
      });
      return `<p>本文の${mark}<strong>${next}</strong>を読み込む。</p>`;
    }
    if (args["placement"] === "code") {
      return focusedCodeBlock();
    }
    // 注意書きのストーリーは、種類の色の文字を持つタイトルの途中に配置する
    return args["callout"] === undefined
      ? `<p>本文の<span>${mark}</span>を読み込む。</p>`
      : renderCallout({
          kind: storyValue({
            value: args["callout"],
            is: oneOf(CALLOUT_KINDS),
          }),
          title: `更新の前に${mark}を確認する`,
          body: SAMPLE_BODY,
        });
  },
  "comment-bubble": (args) =>
    STATIC_POPOVER_STYLE +
    renderCommentBubble({
      quote: textArg(args["quote"] ?? ""),
      bodies: storyValue({ value: args["bodies"], is: arrayOf(isString) }),
      groups: storyValue({
        value: args["groups"],
        is: orUndefined(
          arrayOf(objectOf({ required: { quote: isString, count: isNumber } })),
        ),
      }),
      drawBody: createCommentBodyDrawer(),
      canEdit: args["canEdit"] === true,
      canRemove: args["canRemove"] === true,
      editIndex:
        typeof args["editIndex"] === "number" ? args["editIndex"] : undefined,
      draft: typeof args["draft"] === "string" ? args["draft"] : undefined,
      editState: storyValue({
        value: args["editState"],
        is: orUndefined(oneOf(["idle", "saving", "empty", "failed"] as const)),
      }),
      confirmIndex:
        typeof args["confirmIndex"] === "number"
          ? args["confirmIndex"]
          : undefined,
      removeState: storyValue({
        value: args["removeState"],
        is: orUndefined(oneOf(["idle", "removing", "failed"] as const)),
      }),
    }),
  // 余白のマーカーは余白の列に重ねて配置するため、余白の列の縦の中ほどに配置する
  "comment-marker": (args) =>
    `<div class="mdmark-comment-margin" style="block-size: 3rem">${renderCommentMarker(
      {
        quote: textArg(args["quote"] ?? ""),
        count: args["count"] === undefined ? 1 : Number(args["count"]),
        current: args["current"] === true,
        ...(args["closed"] === undefined
          ? {}
          : {
              closed: storyValue({
                value: args["closed"],
                is: oneOf(Object.keys(CLOSED_LABELS).filter(isClosedKind)),
              }),
            }),
      },
    ).replace("<button ", '<button style="top: 50%" ')}</div>`,
  // 狭い幅で本文の列の右端に重ねた余白のマーカー: 本文の 1 行目の高さに配置する
  "comment-marker-overlaid": (args) =>
    `<div class="mdmark" data-comment-margin="overlay"><div class="mdmark-content"><p>${OVERLAID_PARAGRAPH}</p></div><div class="mdmark-comment-margin">${renderCommentMarker(
      { quote: textArg(args["quote"] ?? "") },
    ).replace("<button ", '<button style="top: 0.9em" ')}</div></div>`,
  "comment-orphans": (args) =>
    renderCommentOrphans({
      comments: storyValue({
        value: args["comments"],
        is: arrayOf(
          objectOf({ required: { quote: isString, body: isString } }),
        ),
      }),
      id: textArg(args["id"] ?? ""),
      drawBody: createCommentBodyDrawer(),
    }),
  "markdown-value": (args) =>
    renderMarkdownValue({
      markdown: textArg(args["markdown"] ?? ""),
      breaks: optionalFlag(args["breaks"]),
      interactive: optionalFlag(args["interactive"]),
    }),
  callout: (args) =>
    renderCallout({
      kind: storyValue({ value: args["kind"], is: oneOf(CALLOUT_KINDS) }),
      collapsed: optionalFlag(args["collapsed"]),
      open: optionalFlag(args["open"]),
      title: optionalText(args["title"]),
      // 入れ子のストーリーは、本文の段落の後ろに補足の注意書きを配置する
      body:
        args["nested"] === true
          ? `<p>設定を書き換える前に、今の設定のバックアップを取ってください。</p>${renderCallout(
              {
                kind: "note",
                body: "<p>バックアップは <code>mdmark upgrade</code> が自動で作ります。</p>",
              },
            )}`
          : bodyOf({ args, sample: SAMPLE_BODY }),
    }),
  tabs: (args) => {
    const titles = storyValue({ value: args["titles"], is: arrayOf(isString) });
    return renderTabs({
      id: "story",
      titles,
      panels: titles.map((...[title, index]) =>
        // 入れ子のストーリーは、2 つ目の中身に内側のタブを配置する
        // 入れ子のストーリーは、2 つ目の中身に内側のタブを配置する
        args["nested"] === true && index === 1
          ? renderTabs({
              id: "story-inner",
              titles: ["PowerShell", "WSL"],
              panels: ["PowerShell", "WSL"].map(
                (inner) => `<p>${inner} の中身の見本です。</p>`,
              ),
              selected: 0,
            })
          : `<p>${title} の中身の見本です。</p>`,
      ),
      selected: optionalNumber(args["selected"]),
      group: optionalText(args["group"]),
      wrap: args["wrap"] === true,
      collapse: storyValue({
        value: args["collapse"],
        is: orUndefined(isCollapseMode),
      }),
      title: optionalText(args["title"]),
    });
  },
  steps: (args) =>
    renderSteps({
      items: storyValue({ value: args["items"], is: arrayOf(isString) }),
      collapse: storyValue({
        value: args["collapse"],
        is: orUndefined(isCollapseMode),
      }),
      title: optionalText(args["title"]),
    }),
  tree: (args) =>
    renderTree({
      nodes: storyValue({ value: args["nodes"], is: arrayOf(isTreeNode) }),
      source: textArg(args["source"] ?? ""),
      open: args["open"] === undefined ? undefined : textArg(args["open"]),
      interactive: args["interactive"] === true,
      copyState: storyValue({
        value: args["copyState"],
        is: orUndefined(oneOf(["idle", "copied"] as const)),
      }),
      copyFallback: args["copyFallback"] === true,
      wrap: args["wrap"] === true,
      ...(args["language"] === undefined
        ? {}
        : { language: textArg(args["language"]).replace(/^""$/, "") }),
    }),
  badge: (args) =>
    renderBadge({
      label: textArg(args["label"] ?? ""),
      ...(args["color"] === undefined
        ? {}
        : {
            color: storyValue({ value: args["color"], is: oneOf(COLOR_NAMES) }),
          }),
    }),
  "footnote-ref": (args) => {
    const html = renderFootnoteRef({
      number: Number(args["number"]),
      refIndex: args["refIndex"] === undefined ? 0 : Number(args["refIndex"]),
      bodies: storyValue({ value: args["bodies"], is: arrayOf(isString) }),
      below: args["below"] === true,
      kind: args["kind"] === "annotation" ? "annotation" : "footnote",
      afterRef: args["afterRef"] === true,
    });
    // 開いた状態を見せるストーリーは、番号に `is-open` を付け、ツールチップの上と下に余白を取る
    const open = args["open"] === true;
    const ref = open
      ? html.replace('class="mdmark-fn-ref', 'class="mdmark-fn-ref is-open')
      : html;
    // 脚注の番号の直後に続く注記の参照は、前に脚注の番号を並べる
    const before =
      args["afterRef"] === true
        ? renderFootnoteRef({ number: 1, bodies: ["保存の期間の補足。"] })
        : "";
    const space = open ? "12rem" : "0";
    return `<p style="padding-block:${space}">本文の補足${before}${ref}を読み込む。</p>`;
  },
  footnotes: (args) =>
    renderFootnotes({
      items: storyValue({ value: args["items"], is: arrayOf(isFootnoteItem) }),
      open: args["open"] === true,
      kind: args["kind"] === "annotation" ? "annotation" : "footnote",
    }),
  "text-color": storyTextColor,
  "inline-icon": (args) => {
    const icon = renderInlineIcon({
      name: textArg(args["name"] ?? ""),
      node: storyValue({
        value: args["node"],
        is: orUndefined(isMdmarkIconNode),
      }),
    });
    return args["heading"] === true
      ? `<h2>${icon}はじめに</h2>`
      : `<p>保存した${icon}内容を確認する。</p>`;
  },
  kbd: (args) =>
    `<p>${renderKbd({ keys: storyValue({ value: args["keys"], is: arrayOf(isString) }) })} を押す。</p>`,
  highlight: (args) =>
    `<p>本文の中の${renderHighlight({
      html: textArg(args["html"] ?? ""),
      ...(args["color"] === undefined
        ? {}
        : {
            color: storyValue({ value: args["color"], is: oneOf(COLOR_NAMES) }),
          }),
    })}を目立たせる。</p>`,
  "layout-columns": (args) =>
    renderLayoutColumns({
      columns: storyValue({ value: args["columns"], is: arrayOf(isString) }),
    }),
  "details-range": (args) =>
    renderCollapsible({
      title: textArg(args["title"] ?? ""),
      open: args["open"] === true,
      body: textArg(args["html"] ?? ""),
    }),
  frontmatter: (args) =>
    renderFrontmatter({
      body: textArg(args["body"] ?? ""),
      open: args["open"] === true,
    }),
  wide: (args) =>
    `<p>範囲の前の段落</p>${renderWide({
      body: textArg(args["html"] ?? ""),
      state: args["state"] === "narrow" ? "narrow" : "wide",
      toggle: args["toggle"] === true,
    })}`,
  "image-figure": storyImageFigure,
  gallery: (args) => {
    const cols = Number(args["cols"] ?? GALLERY_DEFAULT_COLS);
    // 番号を付けたギャラリーは、図表の番号の図に入れて全体の番号を下に出す
    return args["numbered"] === true
      ? renderFigure({
          kind: "image",
          id: "schemes",
          number: 2,
          caption: "配色ごとのプレビュー",
          body: storyGallery({ cols, numbered: true }),
        })
      : storyGallery({ cols, numbered: false });
  },
  lightbox: storyLightbox,
  media: (args) =>
    renderMedia({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["video", "audio"] as const),
      }),
      src: sampleMedia(args["src"]),
      alt: textArg(args["alt"] ?? ""),
      ...(args["caption"] === undefined
        ? {}
        : { caption: textArg(args["caption"]) }),
      ...(args["width"] === undefined ? {} : { width: textArg(args["width"]) }),
      ...(args["poster"] === undefined
        ? {}
        : { poster: sampleMedia(args["poster"]) }),
      autoplay: args["autoplay"] === true,
      loop: args["loop"] === true,
    }) + mediaResizeMarker(args),
  "media-opener": (args) =>
    renderMediaOpener({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["video", "audio"] as const),
      }),
      src: sampleMedia(args["src"]),
      alt: textArg(args["alt"] ?? ""),
      ...(args["caption"] === undefined
        ? {}
        : { caption: textArg(args["caption"]) }),
      ...(args["poster"] === undefined
        ? {}
        : { poster: sampleMedia(args["poster"]) }),
      opener: args["opener"] === "thumbnail" ? "thumbnail" : "button",
      inline: args["inline"] === true,
    }),
  // ライトボックスと同じく、開いた状態を文書の流れの中に描く
  "media-modal": (args) =>
    renderMediaModal({
      id: "story-media-modal",
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["video", "audio"] as const),
      }),
      src: sampleMedia(args["src"]),
      label: textArg(args["label"] ?? ""),
      ...(args["caption"] === undefined
        ? {}
        : { caption: textArg(args["caption"]) }),
      ...(args["poster"] === undefined
        ? {}
        : { poster: sampleMedia(args["poster"]) }),
      ...(args["autoplay"] === false ? { autoplay: false } : {}),
    }).replace(
      '<dialog class="mdmark-media-modal"',
      '<dialog open class="mdmark-media-modal" style="position: static; width: 100%; height: 26rem"',
    ),
  // 文書と同じく画像の図の中に配置する（`mount` は図の中の `img` を包む）
  gif: (args) =>
    `<figure class="mdmark-figure mdmark-image">${renderGif({
      src: sampleMedia(args["src"]),
      alt: textArg(args["alt"] ?? ""),
      paused: args["paused"] === true,
      lightbox: args["lightbox"] !== false,
    })}</figure>`,
  card: (args) =>
    renderCard({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["link", "file"] as const),
      }),
      href: textArg(args["href"] ?? ""),
      title: textArg(args["title"] ?? ""),
      ...(args["fileKind"] === undefined
        ? {}
        : {
            fileKind: storyValue({
              value: args["fileKind"],
              is: oneOf(Object.values(ATTACHMENT_KINDS)),
            }),
          }),
    }),
  // 配布物に入れないアイコンは、記法のアイコンと同じく Lucide の構造を指定する
  "card-grid": (args) => {
    return renderCardGrid({
      items: storyValue({ value: args["items"], is: arrayOf(isCardGridItem) }),
      icons: CARD_GRID_ICONS,
    });
  },
  "media-error": (args) =>
    renderMediaError({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["video", "audio"] as const),
      }),
      format: textArg(args["format"] ?? ""),
      path: textArg(args["path"] ?? ""),
    }),
  "code-block": (args) => {
    const language = textArg(args["language"] ?? "");
    const lines = storyValue({ value: args["lines"], is: arrayOf(isCodeLine) });
    const html = renderCodeBlock({
      language,
      title: textArg(args["title"] ?? ""),
      lineNumbers: args["lineNumbers"] === true,
      ...(typeof args["lineStart"] === "number"
        ? { lineStart: args["lineStart"] }
        : {}),
      wrap: args["wrap"] === true,
      lines,
      ...(typeof args["fileName"] === "string"
        ? { fileName: args["fileName"] }
        : {}),
      ...(typeof args["syntax"] === "string" ? { syntax: args["syntax"] } : {}),
      ...storyCopyState(args),
      // 畳める行を持つストーリーは、`mount` が付ける開閉のボタンと `⋯` を配置した状態で出す
      foldButtons: lines.some((line) => line.foldLines !== undefined),
      foldColumnHovered: args["foldColumnHovered"] === true,
      // 言語 markdown のストーリーは、`mount` が付ける Raw のボタンと、中身を `render` で描いた結果を配置した状態で出す
      ...(args["preview"] === "rendered" || args["preview"] === "raw"
        ? {
            markdown: true,
            preview: args["preview"],
            previewHtml: `<div class="mdmark">${render({ markdown: lines.map((line) => line.text).join("\n") })}</div>`,
          }
        : {}),
    });
    const withToggle = withStoryWrapToggle({ html, args });
    return args["highlight"] === true
      ? highlightCodeBlock({ html: withToggle, language, lines })
      : withToggle;
  },
  toc: (args) =>
    renderToc({
      headings: storyValue({
        value: args["headings"],
        is: arrayOf(isTocHeading),
      }),
    }),
  "back-to-top": (args) =>
    renderBackToTop({ hidden: optionalFlag(args["hidden"]) }),
  "side-toc": (args) =>
    // 本文の列を左に配置し、右側の目次を描く先の要素の右端に配置する（`mount` が描く並びと同じ）
    // hover の出し方でピン止めしたときは、attachSideToc が入れる本文の列の空け方（描く先の要素の右端から目次の枠の左端までと間隔）を入れる
    `<div class="mdmark-content"${args["pinned"] === true && (args["mode"] ?? "hover") === "hover" ? ' style="--mdmark-side-toc-pinned-space: calc(15rem + var(--mdmark-space))"' : ""}>${SAMPLE_BODY}</div>${renderSideToc(
      {
        headings: storyValue({
          value: args["headings"],
          is: arrayOf(isSideTocHeading),
        }),
        mode: storyValue({
          value: args["mode"],
          is: orUndefined(oneOf(SIDE_TOC_MODES)),
        }),
        sections: optionalFlag(args["sections"]),
        markdownButtons: optionalFlag(args["markdownButtons"]),
        markdownCopy: storyValue({
          value: args["markdownCopy"],
          is: orUndefined(oneOf(["idle", "copied", "failed"] as const)),
        }),
        markdownCopyReason: optionalText(args["markdownCopyReason"]),
        markdownText: optionalText(args["markdownText"]),
        open: optionalFlag(args["open"]),
        pinned: optionalFlag(args["pinned"]),
        current: optionalText(args["current"]),
      },
    )}`,
  section: (args) =>
    renderSection({
      level: storyValue({
        value: args["level"],
        is: oneOf([1, 2, 3, 4] as const),
      }),
      id: textArg(args["id"]),
      title: textArg(args["title"]),
      open: optionalFlag(args["open"]),
      toggle: optionalFlag(args["toggle"]),
      headingIds: optionalFlag(args["headingIds"]),
      bodyId: optionalText(args["bodyId"]),
      body: bodyOf({ args, sample: SAMPLE_BODY }),
    }),
  "row-detail": (args) => {
    const columns = Number(args["columns"]);
    const { row, toggle } = renderRowDetail({
      id: "story-detail",
      row: Number(args["row"]),
      columns,
      label: textArg(args["label"]),
      open: optionalFlag(args["open"]),
      body: bodyOf({ args, sample: SAMPLE_BODY }),
    });
    const cell = textArg(args["cell"] ?? args["label"]);
    const head = `<td><span class="mdmark-row-head">${toggle}<span class="mdmark-label-text">${cell}</span></span></td>`;
    const cells = Array.from({ length: columns - 1 }, () => "<td>値</td>");
    return `<table><tbody><tr>${head}${cells.join("")}</tr>${row}</tbody></table>`;
  },
  "doc-list": (args) =>
    renderDocList({
      docs: storyValue({ value: args["docs"], is: arrayOf(isDocListItem) }),
      current: optionalText(args["current"]),
    }),
  "diagram-frame": (args) => {
    if (args["kind"] === "map") {
      return narrowed({ html: mapFrameStory(args), args });
    }
    if (args["kind"] === "mermaid") {
      return mermaidFrameStory(args);
    }
    const html = renderDiagram({
      kind: "chart",
      definition: chartStoryDefinition({ sample: "reply-time-6" }),
      id: "story-frame",
      ...diagramArgs(args),
    });
    const resized = args["fitHeight"] === true ? withFitHeight(html) : html;
    const frame =
      typeof args["height"] === "number" || args["focusResize"] === true
        ? resized +
          storyMarker({
            args,
            focus:
              args["focusResize"] === true
                ? ".mdmark-diagram-resize"
                : undefined,
          })
        : fitted({ html: resized, args });
    if (args["surface"] !== true) {
      return frame;
    }
    // 全画面は mount と同じく面の子の mdmark-diagram-dialog に描き、画面全体に配置する
    const body =
      args["modal"] === true
        ? `<dialog class="mdmark-diagram-dialog" open="open" style="position:fixed;inset:0">${frame}</dialog>`
        : frame;
    return `<div class="story-framed-surface" style="${FRAMED_SURFACE_STYLE}">${body}</div>`;
  },
  chart: (args) => {
    if (args["invalid"] === true) {
      return invalidDefinition({ directive: "chart", name: "reply-time" });
    }
    if (args["tooMany"] === true) {
      return tooManySeriesDefinition();
    }
    const chart = renderDiagram({
      kind: "chart",
      definition: chartStoryDefinition(args),
      id: "story-chart",
    });
    return args["focusItem"] === true
      ? chart + storyMarker({ args, focus: ".mdmark-diagram-item-hit" })
      : fitted({ html: chart, args });
  },
  "diagram-tooltip": (args) => {
    const open = args["open"] === true;
    if (args["termMarkdown"] !== undefined) {
      return termMarkdownTipStory(args["termMarkdown"]);
    }
    if (args["annotations"] !== undefined) {
      return annotatedTipStory({ args, open });
    }
    if (args["kind"] === "item" || args["group"] === true) {
      return itemOrGroupTipStory({ args, open });
    }
    if (args["kind"] === "merged") {
      return mergedTipStory({ roundTrip: args["roundTrip"] === true, open });
    }
    if (args["kind"] === "name") return nodeNameTipStory(open);
    return args["full"] === true
      ? fullTextTipStory(open)
      : plainTipStory({ args, open });
  },
  hint: (args) =>
    renderHint({
      text: HINT_TEXT,
      placement: (args["placement"] === "inline"
        ? "inline"
        : "block") satisfies HintPlacement,
      open: args["open"] === true,
      // 記載した人が地の色を付けたブロックの要素: マーカーが地の色の上でも判読できる
      ...(args["colored"] === true
        ? {
            style:
              "padding:1rem;background:#1f6feb;color:#fff;border-radius:6px",
          }
        : {}),
    }),
  "embedded-html": (args) => {
    const chart = renderDiagram({
      kind: "chart",
      definition: BAR_SAMPLE,
      id: "story-embedded-chart",
    });
    const boxes =
      '<div style="display:flex;gap:12px"><div style="padding:12px;border:1px solid var(--mdmark-color-border);color:var(--mdmark-color-link)">受け取り</div><div style="padding:12px;border:1px solid var(--mdmark-color-border);color:var(--mdmark-color-link)">分類</div></div><p><button type="button">押しても何も起きない</button></p>';
    const html =
      args["chart"] === true
        ? `<h3>窓口ごとの問い合わせの件数</h3>${chart}<p>見出しと段落の間のグラフだけに、図のボタンがある。</p>`
        : args["wide"] === true
          ? '<div style="width:900px;padding:12px;border:1px solid var(--mdmark-color-border)">列より広い HTML。中で横にスクロールする。</div>'
          : boxes;
    if (args["scope"] !== undefined) {
      return rangeScopeStory(args);
    }
    const embedded = renderEmbeddedHtml({ html, wide: args["wide"] === true });
    return args["chart"] === true ? fitted({ html: embedded, args }) : embedded;
  },
  param: (args) =>
    fitted({
      html: renderParam({
        definition: sampleDefinition({
          name: "strength",
          is: isParamDefinitionValue,
        }),
        state: {
          id: "story-param",
          ...(typeof args["value"] === "number"
            ? { value: args["value"] }
            : {}),
          ...(args["copy"] === undefined
            ? {}
            : {
                copy: storyValue({
                  value: args["copy"],
                  is: oneOf(["none", "copied", "failed"] as const),
                }),
              }),
          ...(typeof args["copyLabel"] === "string"
            ? { copyLabel: args["copyLabel"] }
            : {}),
        },
      }),
      args,
    }),
  figure: (args) =>
    renderFigure({
      kind: storyValue({
        value: args["kind"],
        is: oneOf(["image", "table"] as const),
      }),
      id: optionalText(args["id"]),
      number: Number(args["number"]),
      caption: optionalText(args["caption"]),
      body:
        args["body"] === "gallery"
          ? storyGallery({ cols: GALLERY_DEFAULT_COLS, numbered: true })
          : bodyOf({
              args,
              sample: args["kind"] === "table" ? SAMPLE_TABLE : SAMPLE_IMAGE,
            }),
    }),
};

/** 色分けの言語のモジュール名（`syntaxLanguageOf` の値）から、`highlight.js` の言語の定義を参照する表。描画のインターフェースは Node で動き、言語の登録を `renderPart` の同期のうちに終えるため、静的に import する */
const SYNTAX_LANGUAGE_MODULES: Readonly<Record<string, LanguageFn>> = {
  typescript: typescriptLanguage,
  javascript: javascriptLanguage,
  json: jsonLanguage,
  yaml: yamlLanguage,
  python: pythonLanguage,
  bash: bashLanguage,
  xml: xmlLanguage,
  css: cssLanguage,
  markdown: markdownLanguage,
  sql: sqlLanguage,
  dockerfile: dockerfileLanguage,
  diff: diffLanguage,
};

/** 部品の HTML の行の中身（行に分けないときは `code` の中身）を、`language` の言語で色分けした HTML に置き換える。色分けしない言語は部品の HTML のまま返却する */
const highlightCodeBlock = ({
  html,
  language,
  lines,
}: {
  html: string;
  language: string;
  lines: CodeLine[];
}): string => {
  const name = syntaxLanguageOf(language);
  const definition =
    name === undefined
      ? undefined
      : entryOf({ table: SYNTAX_LANGUAGE_MODULES, key: name });
  if (name === undefined || definition === undefined) {
    return html;
  }
  const hljs = hljsCore.newInstance();
  hljs.registerLanguage(name, definition);
  const colored = highlightLines({
    hljs,
    language: name,
    lines: lines.map((line) => line.text),
  });
  const textPattern = /(<span class="mdmark-code-text">)[\s\S]*?(<\/span>)/g;
  if (html.includes('class="mdmark-code-text"')) {
    let index = 0;
    return html.replace(
      textPattern,
      (...[, open, close]: [_: string, open: string, close: string]) =>
        `${open}${colored[index++] ?? ""}${close}`,
    );
  }
  return html.replace(
    /(<code[^>]*>)[\s\S]*?(<\/code>)/,
    (...[, open, close]: [_: string, open: string, close: string]) =>
      `${open}${colored.join("\n")}\n${close}`,
  );
};

/** 通知ブロックの部品を、問い合わせの引数で描く */
const renderNoticePart = (params: URLSearchParams): string => {
  const name = params.get("name") ?? "";
  // 真偽値は問い合わせの文字列で届くため、`"false"` のときだけ偽にする
  const figure = params.get("figure") !== "false";
  const requested = params.get("source");
  const source =
    requested === "extension" ||
    requested === "diff-revisions" ||
    requested === "diff-content" ||
    requested === "diff-blocks" ||
    requested === "icons" ||
    requested === "selection-actions"
      ? requested
      : "library";
  return `<div class="mdmark">${renderNotice({ name, figure, source })}</div>`;
};

/** 埋め込みの部品を、問い合わせの引数で描く */
const renderEmbedPart = (params: URLSearchParams): string => {
  const name = params.get("name") ?? "";
  // 引数の JSON のオブジェクトは JSON の文字列で届く
  const text = params.get("options");
  const parsed: unknown = text ? JSON.parse(text) : {};
  const options = isRecord(parsed) ? parsed : {};
  return `<div class="mdmark">${renderEmbed({ name, options })}</div>`;
};

/** mermaid の図の部品を、問い合わせの引数で描く。見本の SVG が無ければ `undefined` */
const renderMermaidPart = (params: URLSearchParams): string | undefined => {
  // 見本の SVG はファイルの名前で届く
  const html = renderMermaidStory({
    svg: params.get("svg") ?? "",
    printSvg: params.get("printSvg") ?? undefined,
    title: params.get("title") ?? "",
  });
  if (html === undefined) {
    return undefined;
  }
  const className =
    params.get("scheme") === "dark" ? "mdmark mdmark-theme-dark" : "mdmark";
  return `<div class="${className}">${html}${DIAGRAM_FIT_MARKER}</div>`;
};

/** 問い合わせの引数をそのまま受けて描く部品 */
const QUERY_PART_RENDERERS: Record<
  string,
  (params: URLSearchParams) => string | undefined
> = {
  notice: renderNoticePart,
  embed: renderEmbedPart,
  "mermaid-diagram": renderMermaidPart,
};

/** 問い合わせの引数を、部品の引数に読み込む。Markdown の値は、数や JSON に読み取れる文字でも文字列のままにする */
const partArgsOf = (params: URLSearchParams): PartArgs =>
  Object.fromEntries(
    [...params].map(([key, value]) => [
      key,
      key === "markdown" ? value : decodeValue(value),
    ]),
  );

/** ストーリーの `server.id` の部品を、問い合わせの引数で描き、描く先の要素（class `mdmark`）で包んで返却する。知らない部品は `undefined` */
export const renderPart = ({
  component,
  params,
}: {
  /** 部品の id */
  component: string;
  /** 問い合わせの引数 */
  params: URLSearchParams;
}): string | undefined => {
  const query = Object.hasOwn(QUERY_PART_RENDERERS, component)
    ? QUERY_PART_RENDERERS[component]
    : undefined;
  if (query) {
    return query(params);
  }
  const renderer = Object.hasOwn(PART_RENDERERS, component)
    ? PART_RENDERERS[component]
    : undefined;
  if (!renderer) {
    return undefined;
  }
  const args = partArgsOf(params);
  // `scheme` が `dark` のストーリーは暗い配色で、`frameWidth` を持つストーリーはその幅の要素で包んで描く（描く先の要素の幅を超えない）
  const className =
    args["scheme"] === "dark" ? "mdmark mdmark-theme-dark" : "mdmark";
  const html = renderer(args);
  const framed =
    typeof args["frameWidth"] === "string"
      ? `<div style="width: ${args["frameWidth"]}; max-width: 100%">${html}</div>`
      : html;
  // `scrollLeft` を持つストーリーは、表を描いた後にその量だけ横にスクロールする（`.storybook/preview.tsx`）
  const scroll =
    typeof args["scrollLeft"] === "number"
      ? ` data-story-scroll-left="${textArg(args["scrollLeft"])}"`
      : "";
  if (args["transparentBg"] !== true) {
    return `<div class="${className}"${scroll}>${framed}</div>`;
  }
  // `transparentBg` のストーリーは、利用側が `--mdmark-color-bg` を透明にした描く先の要素を、縞模様のページの上に描く
  return `<div style="${STORY_STRIPED_PAGE_STYLE}"><div class="${className}" style="--mdmark-color-bg: transparent"${scroll}>${framed}</div></div>`;
};

/** 利用側が `--mdmark-color-bg` を透明にしたページの背景。部品の後ろが透けると縞模様が見える */
const STORY_STRIPED_PAGE_STYLE =
  "padding: 16px; background: repeating-linear-gradient(45deg, #f59e0b 0 12px, #2563eb 12px 24px)";

/** 操作の処理（`source`）をブラウザの ES モジュールにまとめた文字。経路ごとに、初めて求められたときにまとめる */
const scriptCodes = new Map<string, Promise<string>>();
const bundledScript = ({
  root,
  path,
  source,
}: {
  root: string;
  path: string;
  source: string;
}): Promise<string> => {
  const key = `${root}\0${path}`;
  let code = scriptCodes.get(key);
  if (code === undefined) {
    code = build({
      absWorkingDir: root,
      entryPoints: [source],
      bundle: true,
      format: "esm",
      write: false,
      logLevel: "silent",
    }).then((result) => result.outputFiles[0]?.text ?? "");
    scriptCodes.set(key, code);
  }
  return code;
};

/** `GET /render/index.css` に `src/index.css` を、`GET /render/diagram.js`・`GET /render/sticky.js`・`GET /render/tables.js`・`GET /render/table-width.js`・`GET /render/layout-steps.js`・`GET /render/trees.js`・`GET /render/media-resize.js`・`GET /render/tabs.js` に操作の処理をまとめたものを、`GET /render/{部品の id}` に部品の HTML を返却する HTTP サーバーを作る（待ち受けは呼び出し側） */
export const createRenderServer = ({
  root,
}: {
  /** 作業ツリーの場所（`src/index.css` を読み込む） */
  root: string;
}): Server => {
  return createServer((...[request, response]) => {
    const url = new URL(request.url ?? "/", `http://${RENDER_HOST}`);
    if (url.pathname === CSS_PATH) {
      const css = readFileSync(join(root, "src", "index.css"), "utf8");
      response.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
      response.end(css);
      return;
    }
    const scriptSource = SCRIPT_SOURCES[url.pathname];
    if (scriptSource !== undefined) {
      bundledScript({
        root,
        path: url.pathname,
        source: scriptSource,
      }).then(
        (code) => {
          response.writeHead(200, {
            "Content-Type": "text/javascript; charset=utf-8",
          });
          response.end(code);
        },
        (error: unknown) => {
          response.writeHead(500, {
            "Content-Type": "text/plain; charset=utf-8",
          });
          response.end(String(error));
        },
      );
      return;
    }
    const component = PART_PATH_PATTERN.exec(url.pathname)?.[1];
    if (component === undefined) {
      response.writeHead(404);
      response.end();
      return;
    }
    const html = renderPart({ component, params: url.searchParams });
    if (html === undefined) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end(`知らない部品: ${component}`);
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
  });
};

/** 環境変数 `RENDER_PORT` のポートで、`RENDER_HOST` に描画のインターフェースを待ち受ける */
export const main = (): void => {
  const port = Number(process.env["RENDER_PORT"]);
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    console.error(
      `RENDER_PORT は ${String(MIN_PORT)}〜${String(MAX_PORT)} の整数にする: ${String(process.env["RENDER_PORT"])}`,
    );
    process.exitCode = 1;
    return;
  }
  createRenderServer({ root: REPO_ROOT }).listen(port, RENDER_HOST);
};

// `node scripts/storybook-render.ts` で入口として実行されたときだけ実行する
if (import.meta.main) {
  main();
}
