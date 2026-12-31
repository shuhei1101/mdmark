import type {
  MdmarkDiagramNode,
  MdmarkDiagramWire,
  MdmarkFlowDefinition,
} from "../diagram/definition.ts";
import {
  createTips,
  type DiagramAnnotation,
  type DiagramAnnotations,
  type DiagramTip,
  type DiagramTipWire,
  groupInfo,
  infoLabel,
  markStyle,
  ownerIdAttribute,
  renderFlow,
  renderText,
  safeCssColor,
  type TermLookup,
  type TipList,
} from "../diagram/diagram.part.ts";
import { NOTE_OWNER_PREFIX, noteOwnerId } from "../footnote/footnote.part.ts";
import { withoutValueFocus } from "../markdown-value/value-html.logic.ts";
import { isColorName } from "../shared/colors.logic.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { iconNodeSvg } from "../shared/icon-node.logic.ts";
import { bundledIconNode, iconSvg } from "../shared/icons.part.ts";
import {
  toMultilineLabel,
  toSingleLineLabel,
} from "../shared/label-lines.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import type {
  AxisGrid,
  AxisGridItem,
  AxisGridSection,
  AxisGridSelection,
} from "./axis-grid.ts";
import { gitBranchCommits, gitCaptionOf } from "./axis-grid.ts";
import {
  AXIS_GRID_LAYOUT,
  type AxisGridFrame,
  type AxisGridLayout,
  type AxisGridPlacement,
} from "./axis-grid-layout.ts";
import type { MapChange } from "./data.ts";
import type { FlowArrow, FlowEdge } from "./flowchart.ts";
import { lucideIconOf } from "./icon-names.ts";
import {
  MAP_LAYOUT,
  type MapLayout,
  roundTripLabelSize,
  textWidth,
  wireLabelHeight,
  wireLabelWidth,
} from "./layout.ts";
import {
  type MermaidNodeStyle,
  type MermaidWireStyle,
  textColorOn,
} from "./mermaid-style.ts";
import type { Mindmap, MindmapItem } from "./mindmap.ts";
import type { MindmapLayout, MindmapPlacement } from "./mindmap-layout.ts";
import { isUnnamedShape, markRectsOf, nodeOutlineOf } from "./node-outline.ts";
import {
  DEFAULT_PACKET_STYLE,
  type PacketFill,
  type PacketPath,
  type PacketShape,
  type PacketStyle,
  renderPackets,
  resolvePacketMark,
} from "./packet.ts";
import { type RoundTrip, wireDirectionOf } from "./round-trip.ts";
import {
  SEQ_ARROW_STYLES,
  type Sequence,
  type SequenceArrowStyle,
  type SequenceFragment,
  type SequenceMessage,
  type SequenceNote,
} from "./sequence.ts";
import {
  noteLineCount,
  participantLineCount,
  SEQUENCE_TEXT_LINE,
  type SequenceRow,
  sequenceRowTops,
} from "./sequence-rows.ts";
import type { MapKind, MapLine, MapMindmapArrange } from "./spec.ts";
import { wrappedTextAttributes } from "./wrapped-lines.ts";

/** 線の上を流れるデータの印。color は色の名前か line・source・target（省く・知らない値は線の番号の色）、shape・fill を省くと線の番号と設定で決める */
export type MapPacketMark = {
  wire: string;
  direction: "forward" | "backward" | "both";
  color: string | undefined;
  shape: PacketShape | undefined;
  fill?: PacketFill | undefined;
};

/** 引数の `id` を省いた図の番号（ツールチップと矢じりの id の頭）。シーケンス図は後ろに `-seq` を付ける */
export const DEFAULT_MAP_ID = "map";

/** 線の既定の色 */
const LINE_FILL = "var(--mdmark-color-diagram-line)";

/** 色の名前を CSS 変数にする。色の名前の一覧に無い値は undefined（利用側の文字を CSS の値にそのまま埋めない） */
export const colorVar = ({
  name,
  tone = "text",
}: {
  name: string | undefined;
  tone?: "text" | "bg";
}): string | undefined =>
  name !== undefined && isColorName(name)
    ? `var(--mdmark-color-accent-${name}-${tone})`
    : undefined;

/** 折れ線の SVG の経路と長さ */
const polyline = (points: Array<[number, number]>) => ({
  d: points
    .map(
      (...[[x, y], index]) =>
        `${index === 0 ? "M" : "L"}${String(x)} ${String(y)}`,
    )
    .join(""),
  length: points
    .slice(1)
    .reduce(
      (...[sum, [x, y], index]) =>
        sum +
        Math.hypot(
          x - (defined(points[index]) satisfies [number, number])[0],
          y - (defined(points[index]) satisfies [number, number])[1],
        ),
      0,
    ),
});

/** 部品『mapの構成図』の引数 */
export type MapFlowArgs = {
  layout: MapLayout;
  /** 用語から描いた意味の HTML（`data-map-terms`）。ノードの名前の中の用語に下線を付ける */
  terms?: Record<string, string> | undefined;
  /** 設定の map.kinds（Mermaid のクラスごとのノードの種類） */
  kinds: Record<string, MapKind>;
  /** 設定の map.lines（矢印ごとと名前ごとの線の種類） */
  lines: Record<string, MapLine>;
  /** 補足の layout の line（線の ID ごとの線の種類の名前） */
  wireLines?: Record<string, string> | undefined;
  /** 補足の notes（ノード・グループ・線の ID ごとの説明） */
  notes?: Record<string, string> | undefined;
  /** 補足の notes の annotations（要素の ID ごとの注記。番号の順） */
  annotations?: Record<string, DiagramAnnotation[]> | undefined;
  /** 機能 `hints` がオンか（既定 `true`）。オフなら説明と注記のツールチップとマーカーを作らず、注記の持ち主の `id` を要素そのものに付ける */
  hints?: boolean | undefined;
  /** `mapLinkProblems` が許したノードのリンク先 */
  links?: Record<string, string> | undefined;
  /** 補足の layout の color（グループの ID ごとの色の名前） */
  colors?: Record<string, string> | undefined;
  collapsed: string[];
  entered: string | undefined;
  selected: string[];
  focus: { nodes: string[]; wires: string[] } | undefined;
  packets: MapPacketMark[];
  dragging: string | undefined;
  /** 図の番号（ツールチップと矢じりの id の頭） */
  id?: string | undefined;
  /** 閉じたグループの名前の後ろの文字（無ければ「ノード {数} 件」） */
  collapsedTag?: ((groupId: string) => string | undefined) | undefined;
  /** ノードの ID ごとの状態遷移図の形状（`start`・`end`・`choice` は名前と種類の行を出さずフォーカスを持たない。`note` は種類の行「ノート」） */
  shapes?: Record<string, MapStateShape> | undefined;
  /** ノードの ID ごとに、種類の行の末尾とノードの末尾へ入れる HTML と、そのツールチップ */
  nodeParts?: Record<string, MapNodePart> | undefined;
  /** 選択と強調の代わりに残すノードと線（ほかを薄くする） */
  keep?: { nodes: string[]; wires: string[] } | undefined;
  /** 補足の changes のノード・グループ・線の ID ごとの計画した変更 */
  changes?: Record<string, MapChange> | undefined;
  /** Mermaid の `style`・`classDef`・`linkStyle` の色（線はその線の ID から） */
  styles?: MapMermaidStyles | undefined;
  /** 設定の map.packets（無いときは `{ fill: "tinted", palette: "accent" }`） */
  packetStyle?: PacketStyle | undefined;
  /** 線のラベルを重ねない矩形のうち、図の種類が先に配置したもの */
  reserved?: Rect[] | undefined;
  /** 図の種類の部品がラベルを描いた線の ID。指定した場合、renderMapFlow はラベルを描かず、この中に無い線のラベルをツールチップに出す */
  drawnLabels?: ReadonlySet<string> | undefined;
};

/** renderMapFlow に渡す Mermaid の色（`readMermaidStyles` の戻り値の、線の番号を線の ID に置き換えたもの） */
export type MapMermaidStyles = {
  nodes: Record<string, MermaidNodeStyle>;
  wires: Record<string, MermaidWireStyle>;
  defaultWire?: MermaidWireStyle | undefined;
};

/** 状態遷移図のノードの形状（`junction` はアーキテクチャ図の分岐点） */
export type MapStateShape =
  | "start"
  | "end"
  | "choice"
  | "note"
  | "junction"
  | "fork";

/** ノードの中へ入れる HTML（`head` は種類の行の末尾、`body` はノードの末尾。`nameRow` はテーブルとクラスの名前の行） */
export type MapNodePart = {
  head: string;
  body: string;
  tips: string;
  nameRow?: MapNameRow;
};

/** テーブルとクラスの名前の行 */
type MapNameRow = {
  /** 行の高さ（px） */
  height: number;
  /** 配置に使用した名前の行の数 */
  lines: number;
  /** ノードの `style` に加える CSS 変数（名前から値） */
  variables?: Record<string, string>;
};

/** 改行の文字を持つか */
const isMultiline = (text: string): boolean => text.includes("\n");

/** 改行の文字を持つ文字に付ける class（後ろに足す形） */
const multilineClass = (text: string): string =>
  isMultiline(text) ? " is-multiline" : "";

/** 改行で分けた行のうち、最も長い行の文字の数 */
const longestLine = (text: string): number =>
  Math.max(...text.split("\n").map((line) => line.length));

/** 形状ごとの読み上げる名前 */
const STATE_SHAPE_NAMES = {
  start: "開始",
  end: "終了",
  choice: "分岐",
  note: "ノート",
  junction: "分岐点",
  fork: "並行の分岐と合流",
} satisfies Record<MapStateShape, string>;

/** html の index から始まる要素の、対応する閉じタグの位置（無ければ -1） */
const closingOf = ({
  html,
  index,
  tag,
}: {
  html: string;
  index: number;
  tag: string;
}): number => {
  const pattern = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
  pattern.lastIndex = index;
  let depth = 0;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    depth += match[1] === "/" ? -1 : 1;
    if (depth === 0) return match.index;
  }
  return -1;
};

/** ノードの種類の行の末尾と、ノードの末尾へ HTML を入れる */
const insertNodePart = ({
  html,
  id,
  name,
  part,
}: {
  html: string;
  id: string;
  name: string;
  part: MapNodePart;
}): string => {
  const at = html.indexOf(`data-node="${escapeHtml(id)}"`);
  const start = at < 0 ? -1 : html.lastIndexOf("<div", at);
  const end = start < 0 ? -1 : closingOf({ html, index: start, tag: "div" });
  if (end < 0) return html;
  let node = html.slice(start, end);
  const kindAt = node.indexOf('<span class="mdmark-diagram-node-kind');
  if (kindAt >= 0 && part.head !== "") {
    const kindEnd = closingOf({ html: node, index: kindAt, tag: "span" });
    node =
      `${node.slice(0, kindEnd)}${part.head}${node.slice(kindEnd)}`.replace(
        'class="mdmark-diagram-node-kind is-empty"',
        'class="mdmark-diagram-node-kind"',
      );
  }
  if (part.nameRow !== undefined)
    node = withNameRow({ node, id, name, row: part.nameRow });
  return `${html.slice(0, start)}${node}${part.body}${html.slice(end)}`;
};

/** ノードの開始タグに名前の行の CSS 変数、名前の要素に行の数を測る属性を加え、名前が 2 行以上なら class も付ける */
const withNameRow = ({
  node,
  id,
  name,
  row,
}: {
  node: string;
  id: string;
  name: string;
  row: MapNameRow;
}): string => {
  const variables = Object.entries({
    "--map-name-row": `${String(row.height)}px`,
    ...row.variables,
  })
    .map(([key, value]) => `;${key}:${value}`)
    .join("");
  const attributes = wrappedTextAttributes({
    key: id,
    text: name,
    lines: row.lines,
  });
  const nameTag = '<span class="mdmark-diagram-node-name"';
  const sized = node
    .replace(/^(<div [^>]*style="[^"]*)"/, `$1${variables}"`)
    .replace(nameTag, () => `${nameTag}${attributes}`);
  return row.lines > 1
    ? sized.replace(/^<div class="/, '<div class="map-multiline-name ')
    : sized;
};

/** 開閉の山形のボタン */
const disclosure = ({
  id,
  title,
  expanded,
}: {
  id: string;
  title: string;
  expanded: boolean;
}): string =>
  `<button class="map-disclosure" type="button" data-group-toggle="${escapeHtml(id)}" aria-expanded="${String(expanded)}" aria-label="${escapeHtml(`${toSingleLineLabel(title)}を${expanded ? "閉じる" : "開く"}`)}" title="${expanded ? "閉じる" : "開く"}">${iconSvg(expanded ? "chevron-down" : "chevron-right")}</button>`;

/** グループのタイトル。今入っているグループは押せない文字にする。`ownerId` は `hints` がオフのときの注記の持ち主の `id` */
const groupTitle = ({
  group,
  current,
  ownerId,
}: {
  group: { id: string; title: string };
  current: boolean;
  ownerId?: string | undefined;
}): string => {
  const { id, title } = group;
  const owner = ownerId === undefined ? "" : ` id="${escapeHtml(ownerId)}"`;
  return current
    ? `<span class="map-group-title is-current"${owner}${ownerId === undefined ? "" : ' tabindex="-1"'}>${escapeHtml(title)}</span>`
    : `<button class="map-group-title" type="button"${owner} data-group-enter="${escapeHtml(id)}" aria-label="${escapeHtml(`${toSingleLineLabel(title)}の中へ入る`)}" title="中へ入る">${escapeHtml(title)}</button>`;
};

/** `hints` がオフのとき、注記を持つ要素の持ち主の `id`（オンか注記を持たなければ `undefined`） */
const plainOwnerId = ({
  args,
  elementId,
}: {
  args: {
    hints?: boolean | undefined;
    annotations?: Record<string, DiagramAnnotation[]> | undefined;
    id?: string | undefined;
  };
  elementId: string;
}): string | undefined =>
  args.hints === false && (args.annotations?.[elementId]?.length ?? 0) > 0
    ? noteOwnerId({ prefix: noteOwnerPrefix(args.id), elementId })
    : undefined;

/** 強調するノードと線（選択が強調より優先する） */
const keptOf = ({
  keep,
  selected: selectedArg,
  layout,
  focus,
}: MapFlowArgs): { nodes: Set<string>; wires: Set<string> } | undefined => {
  if (keep !== undefined)
    return { nodes: new Set(keep.nodes), wires: new Set(keep.wires) };
  const selected = new Set(selectedArg);
  if (selected.size > 0) {
    const wires = layout.wires.filter((wire) =>
      selected.size === 1
        ? selected.has(wire.from) || selected.has(wire.to)
        : selected.has(wire.from) && selected.has(wire.to),
    );
    return { nodes: selected, wires: new Set(wires.map((wire) => wire.id)) };
  }
  if (focus === undefined) return undefined;
  return {
    nodes: new Set(focus.nodes),
    wires: new Set(focus.wires),
  };
};

/** 描いた HTML の、`data-node="{value}"` のノードに `data-selected` を付ける（`value` は正規表現に逃がした ID） */
const markSelected = ({
  html,
  value,
}: {
  html: string;
  value: string;
}): string =>
  html.replace(
    new RegExp(
      `(<div class="[^"]*map-kinded[^"]*"[^>]*\\sdata-node="${value}")`,
    ),
    "$1 data-selected",
  );

/** ID を逃がして、正規表現に入れる値にする */
const regExpValue = (id: string): string =>
  escapeHtml(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 描いた HTML の、属性 `{attribute}="{id}"` を持つ要素の class に `name` を足す */
const addClass = ({
  html,
  target,
}: {
  html: string;
  target: { attribute: string; id: string; name: string };
}): string => {
  const { attribute, id, name } = target;
  return html.replace(
    new RegExp(
      `<([a-z]+) class="([^"]*)"([^>]*\\s${attribute}="${regExpValue(id)}")`,
      "g",
    ),
    (...[, ...groups]: [_all: string, ...groups: string[]]) => {
      const [tag = "", classes = "", rest = ""] = groups;
      return `<${tag} class="${classes} ${name}"${rest}`;
    },
  );
};

/** Mermaid のクラスから、設定の map.kinds の種類を返却する（無ければ `undefined`） */
const kindOf = ({
  kinds,
  classes,
}: {
  kinds: Record<string, MapKind>;
  classes: string[] | undefined;
}): MapKind | undefined => {
  const name = (classes ?? []).find((item) => item in kinds);
  return name === undefined ? undefined : kinds[name];
};

/** 構成図の線 1 本 */
type MapWire = MapLayout["wires"][number];

/** 矢じりの無い線の種類が `lines` に無いときに、外観を参照する矢印 */
const PAIRED_ARROWS: Partial<Record<FlowArrow, FlowArrow>> = {
  "---": "-->",
  "-.-": "-.->",
  "===": "==>",
};

/** 矢印ごとの線の種類。矢じりの無い線は、同じ矢印のキーに `head` を記載したときだけ矢じりを持つ */
const arrowLineOf = ({
  lines,
  wire,
}: {
  lines: MapFlowArgs["lines"];
  wire: Pick<MapWire, "arrow" | "ends">;
}): MapLine | undefined => {
  const arrow = wire.arrow ?? "-->";
  const own = lines[arrow];
  const paired = PAIRED_ARROWS[arrow];
  if (paired === undefined || wire.ends !== undefined) return own;
  return own === undefined
    ? { ...lines[paired], head: "none" }
    : { ...own, head: own.head ?? "none" };
};

/** 線の種類（補足の layout の line の名前を、矢印ごとの種類より優先する） */
const wireLineOf = ({
  args,
  wire,
}: {
  args: Pick<MapFlowArgs, "lines" | "wireLines">;
  wire: Pick<MapWire, "id" | "arrow" | "ends">;
}): MapLine | undefined => {
  const named = args.wireLines?.[wire.id];
  return (
    (named === undefined ? undefined : args.lines[named]) ??
    arrowLineOf({ lines: args.lines, wire })
  );
};

/** 構成図の線の上のデータの印の SVG。線の番号・出発点のノードの色・設定の塗り方から見た目を決める */
export const renderMapPackets = ({
  args,
  marks,
}: {
  args: Pick<
    MapFlowArgs,
    | "layout"
    | "kinds"
    | "lines"
    | "wireLines"
    | "colors"
    | "styles"
    | "packetStyle"
  >;
  marks: MapPacketMark[];
}): string => {
  const { layout } = args;
  const style = args.packetStyle ?? DEFAULT_PACKET_STYLE;
  const nodeColor = (id: string): string | undefined => {
    const node = layout.nodes.find((item) => item.id === id);
    return (
      colorVar({
        name: kindOf({ kinds: args.kinds, classes: node?.classes })?.color,
      }) ??
      args.styles?.nodes[id]?.stroke ??
      args.styles?.nodes[id]?.fill
    );
  };
  const colored = layout.nodes.some((node) => nodeColor(node.id) !== undefined);
  const packetPaths = marks.flatMap((packet): PacketPath[] => {
    const index = layout.wires.findIndex((item) => item.id === packet.wire);
    const wire = layout.wires[index];
    if (!wire) return [];
    const lineColor = colorVar({
      name: args.colors?.[wire.id] ?? wireLineOf({ args, wire })?.color,
    });
    const color =
      packet.color === "source"
        ? nodeColor(wire.from)
        : packet.color === "target"
          ? nodeColor(wire.to)
          : packet.color === "line"
            ? (lineColor ?? LINE_FILL)
            : colorVar({ name: packet.color });
    return [
      {
        owner: `data-wire="${escapeHtml(wire.id)}"`,
        ...polyline(wire.points),
        mark: resolvePacketMark({
          index,
          wire: wire.id,
          style,
          override: { color, shape: packet.shape, fill: packet.fill },
          sourceColor: nodeColor(wire.from),
          colored,
        }),
        direction: packet.direction,
      },
    ];
  });
  return renderPackets(packetPaths);
};

/** 部品の HTML と、図の枠の `.mdmark-diagram-box` に配置するツールチップの HTML */
export type MapPart = { html: string; tips: string };

/** 文字の中の用語（`terms` のキー。長い用語を先に照合する）を `{{用語}}` で囲む */
const markTerms = ({
  text,
  words,
}: {
  text: string;
  words: string[];
}): string => {
  if (words.length === 0) return text;
  let out = "";
  let at = 0;
  while (at < text.length) {
    const word = words.find((item) => text.startsWith(item, at));
    if (word === undefined) {
      out += text.charAt(at);
      at += 1;
    } else {
      out += `{{${word}}}`;
      at += word.length;
    }
  }
  return out;
};

/** ツールチップの説明の文（逃がした HTML）の中の用語を、フォーカスを持たない下線にし、末尾に「{用語}：{意味}」の行を並べる。説明のツールチップは中へ移れないため、意味はフォーカスを受ける要素を除いた HTML にする */
const markTipTerms = ({
  tips,
  terms,
}: {
  tips: string;
  terms: Record<string, string> | undefined;
}): string => {
  const words = Object.keys(terms ?? {}).sort(
    (...[a, b]) => b.length - a.length,
  );
  if (words.length === 0) return tips;
  return tips.replace(
    /<span class="mdmark-term-tip-meaning">([\s\S]*?)<\/span>/g,
    (...[whole, text]: [whole: string, text: string]) => {
      const used: string[] = [];
      let out = "";
      let at = 0;
      while (at < text.length) {
        const word = words.find((item) =>
          text.startsWith(escapeHtml(item), at),
        );
        if (word === undefined) {
          out += text.charAt(at);
          at += 1;
          continue;
        }
        if (!used.includes(word)) used.push(word);
        out += `<span class="mdmark-term">${escapeHtml(word)}</span>`;
        at += escapeHtml(word).length;
      }
      if (used.length === 0) return whole;
      const lines = used
        .map(
          (word) =>
            `<span class="mdmark-term-tip-meaning map-tip-term"><span class="mdmark-term">${escapeHtml(word)}</span>：${withoutValueFocus(terms?.[word] ?? "")}</span>`,
        )
        .join("");
      return `<span class="mdmark-term-tip-meaning">${out}</span>${lines}`;
    },
  );
};

/** 用語の下線を付けるための、用語の並び・意味の参照・ツールチップ */
type TermMarker = {
  /** 文字を逃がし、用語を `span.mdmark-term` にした HTML */
  render: (text: string) => string;
  tips: TipList;
};

/** `terms`（用語から描いた意味の HTML）の下線を付ける関数と、そのツールチップ */
const termMarker = ({
  terms,
  id,
}: {
  terms: Record<string, string> | undefined;
  id: string;
}): TermMarker => {
  const words = Object.keys(terms ?? {}).sort(
    (...[a, b]) => b.length - a.length,
  );
  const lookup: TermLookup = (word) => terms?.[word];
  const tips = createTips(`${id}-term`);
  const found = { terms: false };
  return {
    render: (text) =>
      renderText({
        text: markTerms({ text, words }),
        context: { tips, lookup, found },
      }),
    tips,
  };
};

/** 構成図のノードで使うキー（選ぶ・動かす） */
const MAP_NODE_KEYS =
  "Enter Space Alt+ArrowLeft Alt+ArrowUp Alt+ArrowDown Alt+ArrowRight";

/** リンク先を持つノードのリンクのキー操作（Enter はリンクを開く） */
const MAP_LINK_KEYS =
  "Space Alt+ArrowLeft Alt+ArrowUp Alt+ArrowDown Alt+ArrowRight";

/** 分岐のノードのスクリーンリーダー向けの名前の末尾（`（選択中）` はその後ろ） */
export const MAP_DECISION_SUFFIX = "、分岐";

/** 選べるノード・参加者のスクリーンリーダー向けの名前（選んでいれば末尾に「（選択中）」） */
export const selectableName = ({
  name,
  selected,
}: {
  name: string;
  selected: boolean;
}): string => (selected ? `${name}（選択中）` : name);

/** 図の番号（`map-{図の通し番号}`）から、注記の持ち主の `id` の頭 */
export const noteOwnerPrefix = (id: string | undefined): string =>
  `${NOTE_OWNER_PREFIX}${(id ?? DEFAULT_MAP_ID).replace(/^map-/, "")}-`;

/** 構成図の要素の名前を引く関数 */
type FlowNames = {
  /** ノード・グループの ID から名前（無ければ ID） */
  nameOf: (id: string) => string;
  /** 線の押せる帯のスクリーンリーダー向けの名前 */
  wireName: (wire: MapWire) => string;
};

/** 構成図の要素の、1 行にした名前を引く関数を返却する */
const flowNamesOf = (layout: MapLayout): FlowNames => {
  const names = new Map<string, string>([
    ...layout.groups.map((group): [string, string] => [group.id, group.title]),
    ...layout.nodes.map((node): [string, string] => [
      node.id,
      node.label ?? node.lines.join(""),
    ]),
  ]);
  const nameOf = (id: string): string => toSingleLineLabel(names.get(id) ?? id);
  return {
    nameOf,
    wireName: (wire) =>
      (
        wire.roundTrip?.members ??
        (wire.merged !== undefined && wire.both === true
          ? [wire, { from: wire.to, to: wire.from, label: undefined }]
          : [wire])
      )
        .map(
          ({ from, to, label }) =>
            `${nameOf(from)}から${nameOf(to)}への線${wire.merged === undefined && label !== undefined ? `「${toSingleLineLabel(label)}」` : ""}`,
        )
        .join("、"),
  };
};

/** 構成図のノード 1 つ */
type MapNode = MapLayout["nodes"][number];

/** renderFlow に渡すノード（`notes` の説明を `hint`、`links` のリンク先を `href` にする） */
const flowNode = ({
  args,
  node,
}: {
  args: MapFlowArgs;
  node: MapNode;
}): MdmarkDiagramNode => {
  const note = args.notes?.[node.id];
  const href = args.links?.[node.id];
  return {
    id: node.id,
    x: node.x,
    y: node.y,
    w: node.w,
    h: node.h,
    name: node.label ?? node.lines.join(""),
    style: flowNodeStyle({ args, node }),
    // 四角のノードは、種類の構造の枠線で描く
    ...(node.outline === undefined || node.outline.shape === "rect"
      ? {}
      : {
          outline: nodeOutlineOf({
            node: { shape: node.outline.shape, w: node.w, h: node.h },
            marks: node.outline.marks,
          }),
        }),
    ...(node.img === undefined ? {} : { img: node.img }),
    ...(note === undefined ? {} : { hint: note }),
    ...(href === undefined ? {} : { href }),
  };
};

/** Mermaid の面・枠線・文字の色（`color` が無く `fill` があるときの文字は `textColorOn`。`changed` なら枠線を持たせない） */
const mermaidPaint = ({
  painted,
  changed,
}: {
  painted: MermaidNodeStyle | undefined;
  changed: boolean;
}): { fill?: string; stroke?: string; text?: string } => {
  if (painted === undefined) return {};
  const text =
    painted.color ??
    (painted.fill === undefined ? undefined : textColorOn(painted.fill));
  return {
    ...(painted.fill === undefined ? {} : { fill: painted.fill }),
    ...(painted.stroke === undefined || changed
      ? {}
      : { stroke: painted.stroke }),
    ...(text === undefined ? {} : { text }),
  };
};

/** ノードの種類の行のアイコン（記載したアイコンを、種類のアイコンより優先する） */
const nodeIcon = ({
  node,
  kindIcon,
}: {
  node: MapNode;
  kindIcon: string | undefined;
}): string | undefined =>
  node.icon === undefined ? kindIcon : lucideIconOf({ name: node.icon }).icon;

/** ノードの種類の行・アイコン・形状・色 */
const flowNodeStyle = ({
  args,
  node,
}: {
  args: MapFlowArgs;
  node: MapNode;
}): MdmarkDiagramNode["style"] => {
  const kind = kindOf({ kinds: args.kinds, classes: node.classes }) ?? {};
  const note = args.shapes?.[node.id] === "note";
  // 計画した変更を持つノードは、変更の色の枠線を優先する
  const changed = args.changes?.[node.id] !== undefined;
  return {
    label: note ? STATE_SHAPE_NAMES.note : kind.label,
    icon: nodeIcon({ node, kindIcon: kind.icon }),
    shape: kind.shape,
    color: args.colors?.[node.id] ?? kind.color,
    ...mermaidPaint({ painted: args.styles?.nodes[node.id], changed }),
  };
};

/** 線の横に置くラベルと線の間（px） */
const LABEL_BESIDE_GAP = 6;

/** 線の区間 1 つ */
type WireSegment = { from: Point; to: Point; length: number };

/** 線の区間を長い順に返却する（同じ長さの区間は線の順） */
const wireSegments = (points: Point[]): WireSegment[] =>
  points
    .slice(1)
    .map((...[to, index]) => {
      const from = defined(points[index]) satisfies Point;
      const length = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);
      return { from, to, length };
    })
    .sort((...[a, b]) => b.length - a.length);

/** 線のラベルの中心と、線の横に配置するか */
type LabelPlace = { at: [number, number]; beside: boolean };

/** ラベルの札の大きさ */
type LabelSize = { w: number; h: number };

/** 区間の中ほどに配置するラベル。区間より長いラベルは、横の区間は線の上、縦の区間は線の右に離す */
const labelPlaceOn = ({
  segment: { from, to, length },
  label,
}: {
  segment: WireSegment;
  label: LabelSize;
}): LabelPlace => {
  const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  if (label.w <= length) return { at: [x, y], beside: false };
  return {
    at:
      from[1] === to[1]
        ? [x, y - LABEL_BESIDE_GAP - label.h / 2]
        : [x + LABEL_BESIDE_GAP + label.w / 2, y],
    beside: true,
  };
};

/** 線の最も長い区間より長いラベルを、線の横に配置する中心（短いラベルは undefined） */
const besideLabelAt = ({
  points,
  text,
}: {
  points: Point[];
  text: string;
}): [number, number] | undefined => {
  const [segment] = wireSegments(points);
  if (!segment) return undefined;
  const place = labelPlaceOn({ segment, label: wireLabelSize(text) });
  return place.beside ? place.at : undefined;
};

/** 矩形が、`avoid` の矩形のどれにも重ならないか（辺が接する矩形は重ならない） */
const isClearOf = ({ rect, avoid }: { rect: Rect; avoid: Rect[] }): boolean =>
  avoid.every(
    (other) =>
      rect.x + rect.w <= other.x ||
      other.x + other.w <= rect.x ||
      rect.y + rect.h <= other.y ||
      other.y + other.h <= rect.y,
  );

/** 今の位置に最も近い、`avoid` の矩形のどれにも重ならない矩形の位置（`axis` の座標）。`allows` を満たす位置に無ければ undefined */
const nearestClear = ({
  rect,
  axis,
  avoid,
  allows,
}: {
  /** 動かす前の矩形 */
  rect: Rect;
  axis: "x" | "y";
  avoid: Rect[];
  allows: (at: number) => boolean;
}): number | undefined => {
  const start = rect[axis];
  const size = axis === "x" ? "w" : "h";
  const [cross, depth] =
    axis === "x" ? (["y", "h"] as const) : (["x", "w"] as const);
  // 動かす向きと直交する向きで離れた矩形には、どこへ動かしても重ならない
  const near = avoid.filter(
    (other) =>
      rect[cross] < other[cross] + other[depth] &&
      other[cross] < rect[cross] + rect[depth],
  );
  return [
    start,
    ...near.flatMap((other) => [
      other[axis] - rect[size],
      other[axis] + other[size],
    ]),
  ]
    .filter(allows)
    .sort((...[a, b]) => Math.abs(a - start) - Math.abs(b - start))
    .find((at) => isClearOf({ rect: { ...rect, [axis]: at }, avoid: near }));
};

/** 位置の計算の誤差（px） */
const PLACE_TOLERANCE = 0.01;

/** 矩形が図の中に収まるか */
const isInside = ({
  rect,
  size,
}: {
  rect: Rect;
  size: { width: number; height: number };
}): boolean =>
  rect.x >= 0 &&
  rect.y >= 0 &&
  rect.x + rect.w <= size.width + PLACE_TOLERANCE &&
  rect.y + rect.h <= size.height + PLACE_TOLERANCE;

/** 図の端を越える矩形を、`axis` の向きに図の端まで戻す */
const moveInside = ({
  rect,
  axis,
  size,
}: {
  rect: Rect;
  axis: "x" | "y";
  size: { width: number; height: number };
}): Rect => {
  const end = axis === "x" ? size.width - rect.w : size.height - rect.h;
  return { ...rect, [axis]: Math.max(0, Math.min(rect[axis], end)) };
};

/** 区間の中ほどの矩形を区間に沿って動かし、`avoid` の矩形のどれにも重ならない最も近い位置の矩形を返却する。`within` があれば、図の中に収まる位置のみを使用する。区間の中に無ければ undefined */
const slideAlong = ({
  segment,
  rect,
  avoid,
  within,
}: {
  segment: WireSegment;
  rect: Rect;
  avoid: Rect[];
  /** 図の大きさ（図の外へはみ出してよい場合は undefined） */
  within: { width: number; height: number } | undefined;
}): Rect | undefined => {
  const vertical = segment.from[0] === segment.to[0];
  const axis = vertical ? "y" : "x";
  const at = vertical ? 1 : 0;
  const size = vertical ? rect.h : rect.w;
  // 区間より長い矩形は、中心だけを区間の中に収める
  const inset = size > segment.length ? 0 : size / 2;
  const low = Math.min(segment.from[at], segment.to[at]) + inset;
  const high = Math.max(segment.from[at], segment.to[at]) - inset;
  const isAllowed = (value: number): boolean => {
    const center = value + size / 2;
    return (
      center >= low - PLACE_TOLERANCE &&
      center <= high + PLACE_TOLERANCE &&
      (!within || isInside({ rect: { ...rect, [axis]: value }, size: within }))
    );
  };
  const found = nearestClear({
    rect: within ? moveInside({ rect, axis, size: within }) : rect,
    axis,
    avoid,
    allows: isAllowed,
  });
  return found === undefined ? undefined : { ...rect, [axis]: found };
};

/** 中心と大きさの矩形 */
const rectAround = ({
  at: [x, y],
  size: { w, h },
}: {
  at: Point;
  size: { w: number; h: number };
}): Rect => ({ x: x - w / 2, y: y - h / 2, w, h });

/** 線のラベルの札の大きさの見積もり */
const wireLabelSize = (text: string): LabelSize => ({
  w: wireLabelWidth(text),
  h: wireLabelHeight(text),
});

/** 区間の横に離したラベルの中心。`first` は横の区間なら上・縦の区間なら右、`second` はその反対側 */
const besidePlaces = ({
  segment: { from, to },
  label: { w, h },
}: {
  segment: WireSegment;
  label: LabelSize;
}): { first: LabelPlace; second: LabelPlace } => {
  const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const horizontal = from[1] === to[1];
  const gap = LABEL_BESIDE_GAP + (horizontal ? h : w) / 2;
  return {
    first: { at: horizontal ? [x, y - gap] : [x + gap, y], beside: true },
    second: { at: horizontal ? [x, y + gap] : [x - gap, y], beside: true },
  };
};

/** 線のラベルの置き場所。`lines` があれば、始めに、それにも重ならない位置を探す。続けて、区間を長い順に参照し、図の中に収まる重ならない位置が無ければ、線の横と、その反対側を同じ順に参照する。それも無ければ、図の外へはみ出す位置を参照し、どこにも無ければ undefined */
const placeWireLabel = ({
  points,
  label,
  avoid,
  lines = [],
  size,
}: {
  points: Point[];
  label: LabelSize;
  avoid: Rect[];
  /** できれば重ねない、ほかの線の矩形 */
  lines?: Rect[];
  /** 図の大きさ */
  size: { width: number; height: number };
}): PlacedWireLabel | undefined => {
  const segments = wireSegments(joinStraight(points));
  const sides = segments.map((segment) => ({
    segment,
    ...besidePlaces({ segment, label }),
  }));
  const usual = segments.map((segment) => ({
    segment,
    place: labelPlaceOn({ segment, label }),
  }));
  // 図の中に収まる位置。線の上（長いラベルは横）を先に、続けて線の両側を参照する
  const inside = [
    ...usual,
    ...sides.flatMap(({ segment, first, second }) => [
      { segment, place: first },
      { segment, place: second },
    ]),
  ].map((item) => ({ ...item, bounded: true, clearOf: avoid }));
  const candidates = [
    ...(lines.length > 0
      ? inside.map((item) => ({ ...item, clearOf: [...avoid, ...lines] }))
      : []),
    ...inside,
    // 図の中に収まる位置が無いときだけ、図の外へはみ出す位置を使用する
    ...usual.map((item) => ({ ...item, bounded: false, clearOf: avoid })),
  ];
  for (const { segment, place, bounded, clearOf } of candidates) {
    const rect = slideAlong({
      segment,
      rect: rectAround({ at: place.at, size: label }),
      avoid: clearOf,
      within: bounded ? size : undefined,
    });
    if (rect)
      return {
        at: [rect.x + rect.w / 2, rect.y + rect.h / 2],
        beside: place.beside,
        rect,
      };
  }
  return undefined;
};

/** 配置した線のラベル（`rect` はラベルの札の矩形） */
type PlacedWireLabel = LabelPlace & { rect: Rect };

/** 図に出すラベルを持つ線のラベル（まとめた線と、ラベルの無い線は undefined） */
const wireLabelOf = (wire: MapWire): string | undefined =>
  wire.merged !== undefined || wire.label === "" ? undefined : wire.label;

/** 図に出すラベルの札の大きさ（ラベルの無い線は undefined） */
const shownLabelSize = (wire: MapWire): LabelSize | undefined => {
  const rows = wire.roundTrip?.labelRows ?? [];
  if (rows.length > 0) return roundTripLabelSize(rows);
  const text = wireLabelOf(wire);
  return text === undefined ? undefined : wireLabelSize(text);
};

/** ノードの輪郭の外側に配置する、マーカーとバッジの矩形 */
const outsideMarks = ({ x, y, w, h, outline }: MapNode): Rect[] =>
  outline === undefined
    ? []
    : markRectsOf({
        node: { shape: outline.shape, w, h },
        marks: outline.marks,
      }).map((mark) => ({ ...mark, x: x + mark.x, y: y + mark.y }));

/** ラベルを重ねない、ノードとその外側のマーカー・閉じたグループ・2 行以上のタイトルの行の矩形 */
const labelObstacles = (layout: MapLayout): Rect[] => [
  ...layout.nodes.map(({ x, y, w, h }) => ({ x, y, w, h })),
  ...layout.nodes.flatMap(outsideMarks),
  ...layout.groups
    .filter((group) => group.collapsed)
    .map(({ x, y, w, h }) => ({ x, y, w, h })),
  ...titleRows(layout),
];

/** 線と矢じりを避ける幅（px）。`WIRE_ROOM` は線の中心から片側の幅、`HEAD_ROOM` は端の記号の、線に沿った長さと片側の幅 */
const WIRE_ROOM = 2;
const HEAD_ROOM = { length: 10, side: 6 } as const;

/** 2 点を結ぶ縦か横の区間を、両側に `room` だけ広げた矩形 */
const segmentRect = ({
  from: [x1, y1],
  to: [x2, y2],
  room,
}: {
  from: Point;
  to: Point;
  room: number;
}): Rect => ({
  x: Math.min(x1, x2) - room,
  y: Math.min(y1, y2) - room,
  w: Math.abs(x1 - x2) + room * 2,
  h: Math.abs(y1 - y2) + room * 2,
});

/** 線の端 `tip` の記号の矩形。`next` は、端の次の点 */
const headRect = ({ tip, next }: { tip: Point; next: Point }): Rect => {
  const [dx, dy] = [Math.sign(next[0] - tip[0]), Math.sign(next[1] - tip[1])];
  const { length, side } = HEAD_ROOM;
  return {
    x: tip[0] + (dx === 0 ? -side : Math.min(0, dx * length)),
    y: tip[1] + (dy === 0 ? -side : Math.min(0, dy * length)),
    w: dx === 0 ? side * 2 : length,
    h: dy === 0 ? side * 2 : length,
  };
};

/** 線の区間と、両端の記号の矩形 */
const wireRects = ({ points }: MapWire): Rect[] =>
  points.flatMap((...[to, index]) => {
    const from = points[index - 1];
    if (from === undefined) return [];
    return [
      segmentRect({ from, to, room: WIRE_ROOM }),
      ...(index === 1 ? [headRect({ tip: from, next: to })] : []),
      ...(index === points.length - 1
        ? [headRect({ tip: to, next: from })]
        : []),
    ];
  });

/** 線を記載した順に、ノード・先に配置したラベル・2 行以上のタイトルの行に重ならないラベルの置き場所を決める。置き場所が無い線は入れない */
export const placeWireLabels = ({
  layout,
  reserved = [],
}: {
  layout: MapLayout;
  /** 図の種類が先に配置した矩形 */
  reserved?: Rect[] | undefined;
}): Map<string, PlacedWireLabel> => {
  const avoid = [...labelObstacles(layout), ...reserved];
  // 往復の線のラベルのみ、ほかの線にも重ねない位置を優先する
  const linesFor = (wire: MapWire): Rect[] =>
    (wire.roundTrip?.labelRows ?? []).length === 0
      ? []
      : layout.wires.filter(({ id }) => id !== wire.id).flatMap(wireRects);
  const placed = new Map<string, PlacedWireLabel>();
  for (const wire of layout.wires) {
    const label = shownLabelSize(wire);
    if (label === undefined) continue;
    const place = placeWireLabel({
      points: wire.points,
      label,
      avoid,
      lines: linesFor(wire),
      size: layout,
    });
    if (!place) continue;
    placed.set(wire.id, place);
    avoid.push(place.rect);
  }
  return placed;
};

/** 置き場所を決めたラベルか、往復の線のラベルの行（置き場所が無ければ空） */
const placedLabelOf = ({
  wire: { label, roundTrip },
  place,
}: {
  wire: MapWire;
  place: PlacedWireLabel | undefined;
}): Pick<MdmarkDiagramWire, "label" | "labelRows" | "labelAt" | "beside"> => {
  if (place === undefined) return {};
  const at = { labelAt: place.at, ...(place.beside ? { beside: true } : {}) };
  if (roundTrip !== undefined) return { labelRows: roundTrip.labelRows, ...at };
  return label === undefined ? {} : { label, ...at };
};

/** renderFlow に渡す線（置き場所を決めたラベルだけを出す） */
const flowWire = ({
  args,
  wire,
  place,
}: {
  args: MapFlowArgs;
  wire: MapWire;
  /** ラベルの置き場所（描かないラベルは undefined） */
  place: PlacedWireLabel | undefined;
}): MdmarkDiagramWire => {
  const line = wireLineOf({ args, wire }) ?? {};
  const tip = isMergedWire(wire) ? "" : (args.notes?.[wire.id] ?? "");
  return {
    id: wire.id,
    from: wire.from,
    to: wire.to,
    points: wire.points,
    ...placedLabelOf({ wire, place }),
    ...(tip === "" ? {} : { tip }),
    style: {
      ...line,
      color: args.colors?.[wire.id] ?? line.color,
      both: wire.both ?? false,
      ...(wire.ends === undefined ? {} : { ends: wire.ends }),
      ...wirePaint({ args, id: wire.id }),
    },
  };
};

/** 開いたグループの、タイトルの行の矩形 */
const titleRows = (layout: MapLayout): Rect[] =>
  layout.groups
    .filter((group) => !group.collapsed)
    .map(({ x, y, w, titleHeight }) => ({ x, y, w, h: titleHeight }));

/** 線の Mermaid の色（`linkStyle {番号}` を `linkStyle default` に重ねる。計画した変更を持つ線は変更の色を優先する） */
const wirePaint = ({
  args,
  id,
}: {
  args: Pick<MapFlowArgs, "styles" | "changes">;
  id: string;
}): { stroke?: string; text?: string } => {
  const paint = { ...args.styles?.defaultWire, ...args.styles?.wires[id] };
  return {
    ...(paint.stroke === undefined || args.changes?.[id] !== undefined
      ? {}
      : { stroke: paint.stroke }),
    ...(paint.color === undefined ? {} : { text: paint.color }),
  };
};

/** 線の種類に記載の無い、模様・太さ・矢じり・色の既定 */
const DEFAULT_LINE = {
  dash: "solid",
  width: "normal",
  head: "filled",
  color: "",
} as const;

/** 線の先の矢じりか端の記号の種類。先に印が無い線と、両端の記号が異なる線は undefined */
const endLookOf = ({
  ends,
  head,
}: {
  ends: MapWire["ends"];
  head: NonNullable<MapLine["head"]>;
}): string | undefined => {
  if (ends === undefined) return head === "none" ? undefined : head;
  return ends.from === undefined || ends.from === ends.to ? ends.to : undefined;
};

/** 線の外観を文字列にする関数を返却する。設定・補足・`linkStyle`・計画した変更を適用した後の外観で、向きは含めない。向きを持たない線・見えない線・片側だけに記号を持つ線は `undefined` */
export const wireLookOf =
  (
    args: Pick<
      MapFlowArgs,
      "lines" | "wireLines" | "colors" | "styles" | "changes"
    >,
  ): ((edge: FlowEdge) => string | undefined) =>
  (edge) => {
    if (edge.invisible === true) return undefined;
    const line = { ...DEFAULT_LINE, ...wireLineOf({ args, wire: edge }) };
    const end = endLookOf({
      ends: edge.ends,
      head: line.head ?? DEFAULT_LINE.head,
    });
    if (end === undefined) return undefined;
    return JSON.stringify([
      line.dash,
      line.width,
      end,
      args.colors?.[edge.id] ?? line.color,
      wirePaint({ args, id: edge.id }),
      args.changes?.[edge.id] ?? "",
    ]);
  };

/** 2 本以上の線を 1 本にまとめた線か（往復の線と、閉じたグループへの線） */
const isMergedWire = (wire: MapWire): boolean =>
  wire.roundTrip !== undefined || wire.merged !== undefined;

/** まとめた線のツールチップを作るときに引く値 */
type MergedTipContext = {
  args: MapFlowArgs;
  nameOf: (id: string) => string;
  /** 補足の `notes` の説明（空の説明は undefined） */
  noteOf: (id: string) => string | undefined;
};

/** 往復の線のツールチップに並べる元の線 */
const roundTripTipWires = ({
  context: { args, nameOf, noteOf },
  roundTrip,
}: {
  context: MergedTipContext;
  roundTrip: RoundTrip;
}): DiagramTipWire[] => {
  const rects = [...args.layout.nodes, ...args.layout.groups];
  const rectOf = (id: string): Rect =>
    defined(rects.find((rect) => rect.id === id));
  return roundTrip.members.map(({ id, from, to, both, label }) => ({
    from: nameOf(from),
    to: nameOf(to),
    label: label === undefined ? undefined : toSingleLineLabel(label),
    direction: wireDirectionOf({ from: rectOf(from), to: rectOf(to), both }),
    tip: noteOf(id),
  }));
};

/** 閉じたグループへの線のツールチップに並べる、説明を持つ元の線 */
const closedTipWires = ({
  context: { noteOf },
  merged,
}: {
  context: MergedTipContext;
  merged: NonNullable<MapWire["merged"]>;
}): DiagramTipWire[] =>
  merged.flatMap(({ from, to, fromLabel, toLabel }) => {
    const tip = noteOf(`${from}->${to}`);
    return tip === undefined
      ? []
      : [
          {
            from: toSingleLineLabel(fromLabel),
            to: toSingleLineLabel(toLabel),
            tip,
          },
        ];
  });

/** まとめた線のツールチップの引数（出すものが無ければ `undefined`）。往復の線は全ての元の線、閉じたグループへの線は、説明を持つ元の線だけを並べる */
const mergedWireTip = ({
  args,
  wire,
  hidden,
  nameOf,
}: {
  args: MapFlowArgs;
  wire: MapWire;
  /** ラベルを図に描いていないか */
  hidden: boolean;
  nameOf: (id: string) => string;
}): Omit<DiagramTip, "id" | "label"> | undefined => {
  const { roundTrip } = wire;
  const context: MergedTipContext = {
    args,
    nameOf,
    noteOf: (id) => (args.notes?.[id] === "" ? undefined : args.notes?.[id]),
  };
  const annotations = (roundTrip?.members ?? [wire]).flatMap(
    ({ id }) => args.annotations?.[id] ?? [],
  );
  const merged =
    roundTrip === undefined
      ? closedTipWires({ context, merged: wire.merged ?? [] })
      : roundTripTipWires({ context, roundTrip });
  const tip = roundTrip === undefined ? context.noteOf(wire.id) : undefined;
  const isNeeded = [
    hidden,
    roundTrip?.truncated === true,
    annotations.length > 0,
    tip !== undefined,
    merged.some((item) => item.tip !== undefined),
  ].includes(true);
  return isNeeded ? { kind: "merged", merged, tip, annotations } : undefined;
};

/** 置き場所が無く、図に描いていないラベル（描いた線と、ラベルの無い線は undefined） */
const hiddenLabelOf = ({
  args,
  wire,
  shown,
}: {
  args: MapFlowArgs;
  /** renderFlow に渡す線 */
  wire: MdmarkDiagramWire;
  /** 配置の線 */
  shown: MapWire;
}): string | undefined => {
  const drawn =
    wire.label !== undefined ||
    wire.labelRows !== undefined ||
    args.drawnLabels?.has(wire.id) === true;
  return drawn ? undefined : wireLabelOf(shown);
};

/** まとめていない線の、押せる帯を持ち主にしたツールチップの引数（出すものが無ければ `undefined`） */
const singleWireTip = ({
  args,
  wire,
  shown,
}: {
  args: MapFlowArgs;
  /** renderFlow に渡す線 */
  wire: MdmarkDiagramWire;
  /** 配置の線 */
  shown: MapWire;
}): (Omit<DiagramTip, "id" | "label"> & { label?: string }) | undefined => {
  const annotations = args.annotations?.[wire.id];
  const hidden = hiddenLabelOf({ args, wire, shown });
  const described = wire.tip !== undefined || Boolean(annotations?.length);
  if (hidden === undefined && !described) return undefined;
  return {
    kind: "wire",
    ...(hidden === undefined ? {} : { label: hidden }),
    unlabeled: hidden !== undefined,
    tip: wire.tip,
    annotations,
  };
};

/** ラベルを描かない線の説明とまとめた元の線・注記だけを持つ線・置き場所が無いラベルの線の、線の押せる帯を持ち主にしたツールチップと、ツールチップを持つ線 */
const flowWireTips = ({
  args,
  mapId,
  wires,
  names: { nameOf, wireName },
}: {
  args: MapFlowArgs;
  mapId: string;
  wires: MdmarkDiagramWire[];
  names: FlowNames;
}): { tips: TipList; tipped: Set<string> } => {
  const tips = createTips(`${mapId}-wire`);
  const tipped = new Set<string>();
  // ラベルと説明を持つ線は、ラベルのツールチップが説明と注記を出し、押せる帯は持ち主にしない
  const bands = wires.filter(
    (wire) => wire.label === undefined || wire.tip === undefined,
  );
  const shownWires = new Map(args.layout.wires.map((wire) => [wire.id, wire]));
  for (const wire of bands) {
    const shown = shownWires.get(wire.id);
    if (!shown) continue;
    const label = wireName(shown);
    const tip = isMergedWire(shown)
      ? mergedWireTip({
          args,
          wire: shown,
          hidden:
            wire.labelRows === undefined &&
            (shown.roundTrip?.labelRows ?? []).length > 0,
          nameOf,
        })
      : singleWireTip({ args, wire, shown });
    if (tip === undefined) continue;
    tipped.add(wire.id);
    tips.add({ label, ...tip, owner: wire.id });
  }
  return { tips, tipped };
};

/** 名前を図に描かない形状の、名前と説明のツールチップと、ノードの ID ごとの、押せる要素に付ける属性。`hints` がオフの場合は名前のみを出す */
const unnamedNodeTips = ({
  args,
  mapId,
}: {
  args: MapFlowArgs;
  mapId: string;
}): { tips: TipList; attributes: Map<string, string> } => {
  const tips = createTips(`${mapId}-name`);
  const attributes = new Map<string, string>();
  const unnamed = args.layout.nodes.filter(
    ({ outline }) => outline !== undefined && isUnnamedShape(outline.shape),
  );
  for (const node of unnamed) {
    const { label, icon } = flowNodeStyle({ args, node });
    const annotations = args.annotations?.[node.id] ?? [];
    const owner = `node:${node.id}`;
    const id = tips.add({
      kind: "name",
      label: node.label ?? node.lines.join(""),
      nodeKind: args.hints === false ? undefined : { label, icon },
      hint: args.notes?.[node.id],
      owner,
      annotations,
    });
    const ownerId =
      annotations.length > 0
        ? noteOwnerId({
            prefix: noteOwnerPrefix(args.id),
            elementId: node.id,
          })
        : undefined;
    attributes.set(
      node.id,
      `${ownerAttribute(ownerId)} aria-describedby="${id}" data-tip-owner="${escapeHtml(owner)}"`,
    );
  }
  return { tips, attributes };
};

/** ノードの名前の中の用語に下線を付ける（名前の文字は逃がしたまま、名前の要素の中に置く） */
const markNodeTerms = ({
  html,
  context,
}: {
  html: string;
  context: { nodes: MapNode[]; marker: TermMarker };
}): string => {
  let out = html;
  for (const node of context.nodes) {
    const label = node.label ?? node.lines.join("");
    const marked = context.marker.render(label);
    if (marked === escapeHtml(label)) continue;
    out = out.replace(
      new RegExp(
        `(data-node="${regExpValue(node.id)}"[^>]*>[\\s\\S]*?<span class="mdmark-diagram-node-name"[^>]*>)[\\s\\S]*?(</span>)`,
      ),
      (...[, head, tail]: [_whole: string, head: string, tail: string]) =>
        `${head}${marked}${tail}`,
    );
  }
  return out;
};

/** ノードはフォーカスして Enter・Space で選び、Alt + 矢印キーで動かせる。リンク先を持つノードは、ノードの代わりにリンクがフォーカスを受ける */
const markFlowNodes = ({
  html,
  context,
}: {
  html: string;
  context: {
    args: MapFlowArgs;
    nameOf: (id: string) => string;
    /** ノードの ID ごとの、名前のツールチップを指す属性 */
    tipAttributes: Map<string, string>;
  };
}): string => {
  const selectedIds = new Set(context.args.selected);
  return context.args.layout.nodes.reduce(
    (...[out, node]) =>
      markFlowNode({ html: out, context: { ...context, node, selectedIds } }),
    html,
  );
};

/** 構成図のノードに、Mermaid の形状の名前と、名前を折り返す幅を付ける */
const markShape = ({
  html,
  node: { outline },
  value,
}: {
  html: string;
  node: MapNode;
  /** 正規表現に入れる値にした、ノードの ID */
  value: string;
}): string =>
  outline === undefined
    ? html
    : html.replace(
        new RegExp(
          `(<div class="[^"]*map-kinded[^"]*"[^>]*\\sdata-node="${value}") style="`,
        ),
        `$1 data-mermaid-shape="${outline.shape}" style="--map-name-width:${String(outline.nameWidth)}px;`,
      );

/** 選ぶ・動かすキー操作の属性を、リンク先を持つノードはリンクに、持たないノードはノードを覆う押せる要素に付ける */
const markPressable = ({
  html,
  value,
  attributes: { owned, name, isDecision },
  linked,
}: {
  html: string;
  /** 正規表現に入れる値にした、ノードの ID */
  value: string;
  attributes: {
    /** 注記の持ち主の `id` と、名前のツールチップを指す属性 */
    owned: string;
    name: string;
    isDecision: boolean;
  };
  linked: boolean;
}): string => {
  // リンク先を持たないノードは、div がフォーカスを受けず、ノードを覆う押せる要素を先頭に入れて、中身をその兄弟にする
  if (!linked)
    return html.replace(
      new RegExp(
        `(<div class="[^"]*map-kinded[^"]*"[^>]*\\sdata-node="${value}"[^>]*>)`,
      ),
      `$1<span class="mdmark-diagram-node-hit"${owned} data-drag-owner role="button" tabindex="0" aria-roledescription="ノード" aria-keyshortcuts="${MAP_NODE_KEYS}"${isDecision ? " data-decision" : ""} aria-label="${name}"></span>`,
    );
  return html.replace(
    new RegExp(
      `(<div class="[^"]*map-kinded[^"]*"[^>]*\\sdata-node="${value}"[^>]*>[\\s\\S]*?<a class="mdmark-diagram-node-link" href="[^"]*") aria-label="[^"]*"`,
    ),
    `$1${owned} data-drag-owner aria-roledescription="ノード" aria-keyshortcuts="${MAP_LINK_KEYS}" aria-label="${name}"`,
  );
};

/** ノード 1 つに、形状か、選ぶ・動かすキー操作の属性を付ける */
const markFlowNode = ({
  html,
  context,
}: {
  html: string;
  context: {
    args: MapFlowArgs;
    nameOf: (id: string) => string;
    node: MapNode;
    selectedIds: Set<string>;
    tipAttributes: Map<string, string>;
  };
}): string => {
  const { args, nameOf, node, selectedIds, tipAttributes } = context;
  const value = regExpValue(node.id);
  const shape = args.shapes?.[node.id];
  // 開始・終了・分岐は形状だけを描き、選ばない
  if (shape !== undefined && shape !== "note") {
    return html.replace(
      new RegExp(
        `(<div class="[^"]*map-kinded[^"]*"[^>]*?) data-shape="[^"]*"([^>]*\\sdata-node="${value}")`,
      ),
      `$1 data-shape="${shape}"$2 role="img" aria-label="${STATE_SHAPE_NAMES[shape]}"`,
    );
  }
  const selected = selectedIds.has(node.id);
  const isDecision = node.outline?.shape === "diam";
  const owned = `${ownerAttribute(plainOwnerId({ args, elementId: node.id }))}${tipAttributes.get(node.id) ?? ""}`;
  const name = escapeHtml(
    selectableName({
      name: `${nameOf(node.id)}${isDecision ? MAP_DECISION_SUFFIX : ""}`,
      selected,
    }),
  );
  const hit = markPressable({
    html: markShape({ html, node, value }),
    value,
    attributes: { owned, name, isDecision },
    linked: args.links?.[node.id] !== undefined,
  });
  return selected ? markSelected({ html: hit, value }) : hit;
};

/** 計画した変更の名前（バッジとスクリーンリーダー向けの名前） */
export const MAP_CHANGE_LABELS: Readonly<Record<MapChange, string>> = {
  added: "追加",
  changed: "変更",
  removed: "削除",
};

/** 計画した変更のバッジ（読み上げは押せる要素の名前に足すため `aria-hidden`） */
export const mapChangeBadge = ({
  change,
  at,
}: {
  change: MapChange;
  /** 輪郭の外側に配置する位置（ノードの左上から。省くと右上の枠線に重ねる） */
  at?: [number, number] | undefined;
}): string =>
  `<span class="mdmark-map-change" data-change="${change}"${markStyle(at)} aria-hidden="true">${MAP_CHANGE_LABELS[change]}</span>`;

/** 輪郭で描くノードの、変更のバッジの位置（四角と同じ位置なら undefined） */
const badgeAtOf = ({
  args,
  id,
}: {
  args: MapFlowArgs;
  id: string;
}): [number, number] | undefined => {
  const node = args.layout.nodes.find((item) => item.id === id);
  return node === undefined
    ? undefined
    : flowNode({ args, node }).outline?.badgeAt;
};

/** 計画した変更を、ノード・グループに class とバッジ、押せる要素の名前の末尾に変更の名前、線に class で付ける */
const markChanges = ({
  html,
  args,
}: {
  html: string;
  args: MapFlowArgs;
}): string => {
  let out = html;
  for (const [id, change] of Object.entries(args.changes ?? {})) {
    const value = regExpValue(id);
    const name = `map-change-${change}`;
    out = addClass({ html: out, target: { attribute: "data-node", id, name } });
    out = addClass({
      html: out,
      target: { attribute: "data-group", id, name },
    });
    out = addClass({ html: out, target: { attribute: "data-wire", id, name } });
    out = out.replace(
      new RegExp(
        `<([a-z]+) class="([^"]*\\b${name}\\b[^"]*)"([^>]*\\sdata-(?:node|group|wire)="${value}")`,
        "g",
      ),
      `<$1 class="$2" data-change="${change}"$3`,
    );
    out = out.replace(
      new RegExp(
        `(<div class="[^"]*\\bmdmark-diagram-node\\b[^"]*"[^>]*\\sdata-(?:node|group)="${value}"[^>]*>|<div class="[^"]*\\bmap-group\\b[^"]*"[^>]*\\sdata-group="${value}"[^>]*>)`,
        "g",
      ),
      `$1${mapChangeBadge({ change, at: badgeAtOf({ args, id }) })}`,
    );
    out = out.replace(
      new RegExp(
        `(\\sdata-node="${value}"[^>]*>[\\s\\S]*?class="mdmark-diagram-node-(?:hit|link)"[^>]*?aria-label=")([^"]*)"`,
      ),
      `$1$2、${MAP_CHANGE_LABELS[change]}"`,
    );
  }
  return out;
};

/** 持ち主の `id` の属性（無ければ空） */
const ownerAttribute = (ownerId: string | undefined): string =>
  ownerId === undefined ? "" : ` id="${escapeHtml(ownerId)}"`;

/** 薄く残したノードに `map-faded` を付ける */
const fadeNodes = ({
  html,
  nodes,
}: {
  html: string;
  nodes: MapNode[];
}): string =>
  nodes
    .filter((node) => node.faded)
    .reduce(
      (...[out, node]) =>
        addClass({
          html: out,
          target: {
            attribute: "data-node",
            id: node.id,
            name: "map-faded",
          },
        }),
      html,
    );

/** ノードの中へ HTML を入れ、入れた HTML のツールチップを返却する */
const insertNodeParts = ({
  html,
  nodes,
  nodeParts,
}: {
  html: string;
  nodes: MapLayout["nodes"];
  nodeParts: Record<string, MapNodePart> | undefined;
}): { html: string; tips: string } => {
  let out = html;
  let tips = "";
  const names = new Map(nodes.map((node) => [node.id, node.label ?? ""]));
  for (const [id, part] of Object.entries(nodeParts ?? {})) {
    out = insertNodePart({ html: out, id, name: names.get(id) ?? "", part });
    tips += part.tips;
  }
  return { html: out, tips };
};

/** 強調するノードと線のほかを薄くする */
const dimUnkept = ({
  html,
  args,
}: {
  html: string;
  args: MapFlowArgs;
}): string => {
  const kept = keptOf(args);
  if (!kept) return html;
  const nodes = args.layout.nodes
    .filter((node) => !kept.nodes.has(node.id))
    .map((node) => ({ attribute: "data-node", id: node.id }));
  const wires = args.layout.wires
    .filter((wire) => !kept.wires.has(wire.id))
    .map((wire) => ({ attribute: "data-wire", id: wire.id }));
  return [...nodes, ...wires].reduce(
    (...[out, target]) =>
      addClass({ html: out, target: { ...target, name: "map-dim" } }),
    html,
  );
};

/** 選んだノードと、ドラッグしているノードのクラスを付ける */
const markFlowState = ({
  html,
  args,
}: {
  html: string;
  args: MapFlowArgs;
}): string => {
  const selected = args.selected.reduce(
    (...[out, id]) =>
      addClass({
        html: out,
        target: { attribute: "data-node", id, name: "is-selected" },
      }),
    html,
  );
  return args.dragging === undefined
    ? selected
    : addClass({
        html: selected,
        target: {
          attribute: "data-node",
          id: args.dragging,
          name: "is-dragging",
        },
      });
};

/** グループの色の名前を、面と文字の色の変数にする（知らない名前は色を持たない） */
const groupTint = ({ args, id }: { args: MapFlowArgs; id: string }): string => {
  const name = args.colors?.[id];
  const fill = colorVar({ name, tone: "bg" });
  const ink = colorVar({ name });
  return fill === undefined || ink === undefined
    ? ""
    : `;--map-fill:${fill};--map-ink:${ink}`;
};

/** グループのタイトルの右に配置する説明のマーカー */
type GroupMark = (args: { id: string; title: string }) => string;

/** 構成図のグループ 1 つ */
type MapGroup = MapLayout["groups"][number];

/** 開いたグループの面とタイトルの行。グループは外側から順に、線とノードの下に重ねる */
const renderOpenGroups = ({
  args,
  groupMark,
}: {
  args: MapFlowArgs;
  groupMark: GroupMark;
}): string =>
  args.layout.groups
    .filter((group) => !group.collapsed)
    .sort((...[a, b]) => a.ancestors.length - b.ancestors.length)
    .map((group) => renderOpenGroup({ args, group, groupMark }))
    .join("");

/** グループの右下の角の大きさを変えるボタンの斜線 */
const GROUP_RESIZE_ICON =
  '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M14 6 6 14M14 10l-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

/** 動かせるグループの左・右・下の縁の帯と、右下の角の大きさを変えるボタン */
const groupFrame = (title: string): string =>
  `${["is-left", "is-right", "is-bottom"].map((side) => `<div class="map-group-bar ${side}" data-drag-owner aria-hidden="true"></div>`).join("")}<button class="map-group-resize" type="button" data-drag-owner aria-label="${escapeHtml(`${toSingleLineLabel(title)}の大きさを変える`)}" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight" title="ドラッグでグループの大きさを変える">${GROUP_RESIZE_ICON}</button>`;

/** 開いたグループ 1 つの面とタイトルの行 */
const renderOpenGroup = ({
  args,
  group,
  groupMark,
}: {
  args: MapFlowArgs;
  group: MapGroup;
  groupMark: GroupMark;
}): string => {
  const current = group.id === args.entered;
  // 中へ入ったグループと薄く残したグループのほかは、タイトルの行の帯をドラッグして動かせる
  const movable = !current && !group.faded;
  const classes = `map-group${group.faded ? " map-faded" : ""}${current ? " is-entered" : ""}${movable ? " map-movable" : ""}${args.dragging === group.id ? " is-dragging" : ""}`;
  const bar = movable
    ? `<div class="map-group-bar" data-drag-owner tabindex="0" role="button" aria-label="${escapeHtml(`${toSingleLineLabel(group.title)}を動かす`)}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight" title="ドラッグでグループを動かす"></div>`
    : "";
  return `<div class="${classes}" data-group="${escapeHtml(group.id)}" style="left:${String(group.x)}px;top:${String(group.y)}px;width:${String(group.w)}px;height:${String(group.h)}px;--map-group-title-height:${String(group.titleHeight)}px${groupTint({ args, id: group.id })}">${bar}<div class="map-group-head" data-drag-owner>${disclosure({ id: group.id, title: group.title, expanded: true })}${groupTitle({ group, current, ownerId: plainOwnerId({ args, elementId: group.id }) })}${groupMark({ id: group.id, title: group.title })}</div>${movable ? groupFrame(group.title) : ""}</div>`;
};

/** 閉じたグループの名前の後ろの文字（無ければ「ノード {数} 件」） */
const closedCount = ({
  args,
  group,
}: {
  args: MapFlowArgs;
  group: MapGroup;
}): string => {
  const tag =
    args.collapsedTag?.(group.id) ??
    (group.count === undefined
      ? undefined
      : `ノード ${String(group.count)} 件`);
  return tag === undefined
    ? ""
    : `<span class="map-closed-count">${escapeHtml(tag)}</span>`;
};

/** 閉じたグループは、二重の枠線の 1 つのノードにする（本数とラベルは出さない） */
const renderClosedGroups = ({
  args,
  groupMark,
}: {
  args: MapFlowArgs;
  groupMark: GroupMark;
}): string =>
  args.layout.groups
    .filter((group) => group.collapsed)
    .map((group) => ({ ...group, title: toSingleLineLabel(group.title) }))
    .map(
      (group) =>
        `<div class="mdmark-diagram-node map-closed-group${group.faded ? " map-faded" : ""}" data-group="${escapeHtml(group.id)}" style="left:${String(group.x)}px;top:${String(group.y)}px;width:${String(group.w)}px;height:${String(group.h)}px"><div class="map-group-head" data-drag-owner>${disclosure({ id: group.id, title: group.title, expanded: false })}${groupTitle({ group, current: false, ownerId: plainOwnerId({ args, elementId: group.id }) })}${groupMark({ id: group.id, title: group.title })}</div>${closedCount({ args, group })}</div>`,
    )
    .join("");

/** 線の押せる範囲の帯の幅（px） */
const WIRE_HIT_WIDTH = 14;

/** `M`・`L`・`H`・`V`（絶対座標）だけの path の `d` を点の並びにする */
const pathPoints = (d: string): Point[] => {
  const points: Point[] = [];
  for (const [, command, values] of d.matchAll(/([MLHV])([^MLHV]*)/g)) {
    const numbers = (values ?? "")
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    const last = points.at(-1) ?? [0, 0];
    if (command === "H") points.push([numbers[0] ?? last[0], last[1]]);
    else if (command === "V") points.push([last[0], numbers[0] ?? last[1]]);
    else points.push([numbers[0] ?? 0, numbers[1] ?? 0]);
  }
  return points;
};

/** 線の押せる範囲の区間ごとの帯。`focus` の属性は最も長い区間（長さが同じときは先の区間）の帯に持たせ、ほかの帯は読み上げから除外する */
const wireHitBands = ({
  points,
  focus,
  firstSegment = 0,
}: {
  points: Point[];
  focus: string;
  /** 先頭の帯の区間の番号 */
  firstSegment?: number | undefined;
}): string => {
  const segments = points
    .slice(1)
    .map((...[point, index]): [Point, Point] => [
      defined(points[index]) satisfies Point,
      point,
    ]);
  const lengths = segments.map(
    ([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]),
  );
  const focusIndex = lengths.indexOf(Math.max(...lengths));
  const half = WIRE_HIT_WIDTH / 2;
  return segments
    .map((...[[a, b], index]) => {
      const x = Math.min(a[0], b[0]) - half;
      const y = Math.min(a[1], b[1]) - half;
      const width = Math.abs(a[0] - b[0]) + WIRE_HIT_WIDTH;
      const height = Math.abs(a[1] - b[1]) + WIRE_HIT_WIDTH;
      const axis = a[0] === b[0] ? "y" : "x";
      const attributes = index === focusIndex ? focus : ' aria-hidden="true"';
      return `<rect class="map-wire-hit-segment" data-segment="${String(index + firstSegment)}" data-axis="${axis}" x="${String(x)}" y="${String(y)}" width="${String(width)}" height="${String(height)}"${attributes}></rect>`;
    })
    .join("");
};

/** 注記の持ち主の `id` の属性。往復の線は、注記を持つ始めの元の線の `id` にし、ほかの元の線の `id` を並べて持たせる */
const wireOwnerAttributes = ({
  annotations,
  wire,
}: {
  annotations: DiagramAnnotations | undefined;
  wire: MapWire;
}): string => {
  const ids = (wire.roundTrip?.members ?? [wire])
    .map((item) => item.id)
    .filter((id) => (annotations?.items[id]?.length ?? 0) > 0);
  const [first, ...others] = ids;
  if (annotations === undefined || first === undefined) return "";
  const own = ownerIdAttribute({ annotations, elementId: first });
  if (others.length === 0) return own;
  const owners = others.map((elementId) =>
    noteOwnerId({ prefix: annotations.ownerPrefix, elementId }),
  );
  return `${own} data-note-owners="${escapeHtml(JSON.stringify(owners))}"`;
};

/** ツールチップを持つ往復の線のラベルを、ポインターで開く持ち主にする（フォーカスは線の押せる帯が受ける） */
const ownLabels = ({
  html,
  layout,
  tipped,
}: {
  html: string;
  layout: MapLayout;
  tipped: Set<string>;
}): string =>
  layout.wires
    .filter((wire) => wire.roundTrip !== undefined && tipped.has(wire.id))
    .reduce(
      (...[out, wire]) =>
        out.replace(
          new RegExp(
            `(<span class="mdmark-diagram-label mdmark-wire-label)("[^>]*\\sdata-wire="${regExpValue(wire.id)}")`,
          ),
          `$1 is-tip-owner$2 data-tip-owner="${escapeHtml(wire.id)}"`,
        ),
      html,
    );

/** 線を押す・指す場所: 線ごとの `g` に、区間ごとの透明の帯を並べる（区間の移動にも使う） */
const renderWireHits = ({
  layout,
  annotations,
  tipped,
  wireName,
}: {
  layout: MapLayout;
  annotations: DiagramAnnotations | undefined;
  tipped: Set<string>;
  wireName: (wire: MapWire) => string;
}): string => {
  const hits = layout.wires
    .map(
      (wire) =>
        `<g class="map-wire-hit" data-wire="${escapeHtml(wire.id)}" data-drag-owner>${wireHitBands({ points: wire.points satisfies Point[], firstSegment: wire.firstSegment, focus: `${wireOwnerAttributes({ annotations, wire })}${tipped.has(wire.id) ? ` data-tip-owner="${escapeHtml(wire.id)}"` : ""} tabindex="0" role="button" aria-label="${escapeHtml(wireName(wire))}"` })}</g>`,
    )
    .join("");
  return `<svg class="map-wire-hits" width="${String(layout.width)}" height="${String(layout.height)}">${hits}</svg>`;
};

/** 部品『mapの構成図』の HTML。ノードと線（`notes` の説明を `hint`、`links` のリンク先を `href` にする）を renderFlow で描き、グループの面とタイトルの行・開閉と中へ入るボタン・説明のマーカー・閉じたグループを重ねる */
export const renderMapFlow = ({
  layout,
  id: idArg,
  hints: hintsArg,
  annotations: annotationsArg,
  packetStyle,
  packets,
  terms,
  nodeParts,
  kinds,
  lines,
  wireLines,
  notes,
  links,
  colors,
  collapsed,
  entered,
  selected,
  focus,
  dragging,
  collapsedTag,
  shapes,
  keep,
  changes,
  styles,
  reserved,
  drawnLabels,
}: MapFlowArgs): MapPart => {
  const mapId = idArg ?? DEFAULT_MAP_ID;
  const hints = hintsArg !== false;
  // `hints` がオフなら、説明と注記のツールチップとマーカーの元を渡さない（注記の持ち主の `id` は要素そのものに付ける）
  const tipArgs: MapFlowArgs = hints
    ? {
        layout,
        id: idArg,
        hints: hintsArg,
        annotations: annotationsArg,
        packetStyle,
        packets,
        terms,
        nodeParts,
        kinds,
        lines,
        wireLines,
        notes,
        links,
        colors,
        collapsed,
        entered,
        selected,
        focus,
        dragging,
        collapsedTag,
        shapes,
        keep,
        changes,
        styles,
        drawnLabels,
      }
    : {
        layout,
        id: idArg,
        hints: hintsArg,
        packetStyle,
        packets,
        terms,
        nodeParts,
        kinds,
        lines,
        wireLines,
        links,
        colors,
        collapsed,
        entered,
        selected,
        focus,
        dragging,
        collapsedTag,
        shapes,
        keep,
        changes,
        styles,
        drawnLabels,
        notes: undefined,
        annotations: undefined,
      };
  const names = flowNamesOf(layout);
  const places =
    drawnLabels === undefined
      ? placeWireLabels({ layout, reserved })
      : undefined;
  const wires = layout.wires.map((wire) =>
    flowWire({ args: tipArgs, wire, place: places?.get(wire.id) }),
  );
  const definition: MdmarkFlowDefinition = {
    width: layout.width,
    height: layout.height,
    nodes: layout.nodes.map((node) =>
      flowNode({
        args: {
          layout,
          id: idArg,
          hints: hintsArg,
          annotations: annotationsArg,
          packetStyle,
          packets,
          terms,
          nodeParts,
          kinds,
          lines,
          wireLines,
          notes,
          links,
          colors,
          collapsed,
          entered,
          selected,
          focus,
          dragging,
          collapsedTag,
          shapes,
          keep,
          changes,
          styles,
        },
        node,
      }),
    ),
    wires,
  };
  const ownerPrefix = noteOwnerPrefix(idArg);
  const annotations =
    annotationsArg === undefined
      ? undefined
      : { items: annotationsArg, ownerPrefix };
  const palette = (packetStyle ?? DEFAULT_PACKET_STYLE).palette;
  const part = renderFlow({
    definition,
    id: mapId,
    options: {
      hints,
      annotations: hints ? annotations : undefined,
      underNodes: `<svg class="map-packets" data-packet-palette="${palette}" width="${String(layout.width)}" height="${String(layout.height)}" aria-hidden="true">${renderMapPackets({ args: { layout, packetStyle, kinds, lines, wireLines, colors, styles }, marks: packets })}</svg>`,
    },
  });
  const wireTips = flowWireTips({
    args: tipArgs,
    mapId,
    wires,
    names,
  });
  const nameTips = unnamedNodeTips({ args: tipArgs, mapId });
  const marker = termMarker({ terms, id: mapId });
  let html = markNodeTerms({
    html: part.html,
    context: { nodes: layout.nodes, marker },
  });
  html = fadeNodes({
    html: markFlowNodes({
      html,
      context: {
        args: {
          layout,
          id: idArg,
          hints: hintsArg,
          annotations: annotationsArg,
          packetStyle,
          packets,
          terms,
          nodeParts,
          kinds,
          lines,
          wireLines,
          notes,
          links,
          colors,
          collapsed,
          entered,
          selected,
          focus,
          dragging,
          collapsedTag,
          shapes,
          keep,
          changes,
          styles,
        },
        nameOf: names.nameOf,
        tipAttributes: nameTips.attributes,
      },
    }),
    nodes: layout.nodes,
  });
  const inserted = insertNodeParts({
    html,
    nodes: layout.nodes,
    nodeParts,
  });
  html = markFlowState({
    html: dimUnkept({
      html: inserted.html,
      args: {
        layout,
        id: idArg,
        hints: hintsArg,
        annotations: annotationsArg,
        packetStyle,
        packets,
        terms,
        nodeParts,
        kinds,
        lines,
        wireLines,
        notes,
        links,
        colors,
        collapsed,
        entered,
        selected,
        focus,
        dragging,
        collapsedTag,
        shapes,
        keep,
        changes,
        styles,
      },
    }),
    args: {
      layout,
      id: idArg,
      hints: hintsArg,
      annotations: annotationsArg,
      packetStyle,
      packets,
      terms,
      nodeParts,
      kinds,
      lines,
      wireLines,
      notes,
      links,
      colors,
      collapsed,
      entered,
      selected,
      focus,
      dragging,
      collapsedTag,
      shapes,
      keep,
      changes,
      styles,
    },
  });
  // 説明を持つグループは、タイトルの右にノードと同じマーカーを配置する
  const groupTips = createTips(`${mapId}-group`);
  const groupMark: GroupMark = ({ id, title }) =>
    groupInfo({
      hint: tipArgs.notes?.[id],
      label: title,
      owner: `group:${id}`,
      tips: groupTips,
      annotations: tipArgs.annotations?.[id],
      ownerId: noteOwnerId({ prefix: ownerPrefix, elementId: id }),
    });
  const groups = renderOpenGroups({
    args: {
      layout,
      id: idArg,
      hints: hintsArg,
      annotations: annotationsArg,
      packetStyle,
      packets,
      terms,
      nodeParts,
      kinds,
      lines,
      wireLines,
      notes,
      links,
      colors,
      collapsed,
      entered,
      selected,
      focus,
      dragging,
      collapsedTag,
      shapes,
      keep,
      changes,
      styles,
    },
    groupMark,
  });
  const closedHtml = renderClosedGroups({
    args: {
      layout,
      id: idArg,
      hints: hintsArg,
      annotations: annotationsArg,
      packetStyle,
      packets,
      terms,
      nodeParts,
      kinds,
      lines,
      wireLines,
      notes,
      links,
      colors,
      collapsed,
      entered,
      selected,
      focus,
      dragging,
      collapsedTag,
      shapes,
      keep,
      changes,
      styles,
    },
    groupMark,
  });
  const hitLayer = renderWireHits({
    layout,
    annotations,
    tipped: wireTips.tipped,
    wireName: names.wireName,
  });
  return {
    html: markChanges({
      html: `${groups}${ownLabels({ html, layout, tipped: wireTips.tipped })}${hitLayer}${closedHtml}`,
      args: {
        layout,
        id: idArg,
        hints: hintsArg,
        annotations: annotationsArg,
        packetStyle,
        packets,
        terms,
        nodeParts,
        kinds,
        lines,
        wireLines,
        notes,
        links,
        colors,
        collapsed,
        entered,
        selected,
        focus,
        dragging,
        collapsedTag,
        shapes,
        keep,
        changes,
        styles,
      },
    }),
    tips: `${markTipTerms({ tips: `${part.tips}${nameTips.tips.html()}${wireTips.tips.html()}${groupTips.html()}`, terms })}${marker.tips.html()}${inserted.tips}`,
  };
};

/** 再生で進める単位 */
export type MapBandUnit =
  | "message"
  | "transition"
  | "task"
  | "period"
  | "commit"
  | "relation";

/** 部品『案内の帯』の引数 */
export type MapBandArgs = {
  mode: "walkthrough" | "playback";
  /** 再生で進める単位（既定 message。transition は状態遷移図の遷移、task はガントチャートとジャーニーのタスク、period はタイムラインの期間、commit は Git グラフの commit） */
  unit?: MapBandUnit | undefined;
  /** 手順の数（区切りの数） */
  total: number;
  /** 今の番号（始める前は無し） */
  index: number | undefined;
  /** 手順ごとのタイトル（区切りの title 属性とバーの読み上げの値） */
  titles: string[];
  title: string;
  text: string;
  /** 今の手順を繰り返しているか（今の区切りの全体を塗る） */
  playing: boolean;
  label: string;
};

/** 単位ごとの名前（バーの名前と矢印のボタンの名前） */
const UNIT_NAMES = {
  walkthrough: "手順",
  message: "メッセージ",
  transition: "遷移",
  task: "タスク",
  period: "期間",
  commit: "commit",
  relation: "関係",
} as const;

/** 案内の帯の左右の矢印のボタン */
const bandArrow = ({ dir, label }: { dir: -1 | 1; label: string }): string =>
  `<button class="map-band-step" type="button" data-band="step" data-dir="${String(dir)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${iconSvg(dir < 0 ? "chevron-left" : "chevron-right")}</button>`;

/** 部品『案内の帯』の HTML */
export const renderMapBand = ({
  index,
  mode,
  unit: unitArg,
  playing,
  total,
  titles,
  title: titleOption,
  text: textArg,
  label,
}: MapBandArgs): string => {
  const titleArg = toSingleLineLabel(titleOption);
  const titleAt = (at: number): string | undefined => {
    const title = titles[at];
    return title === undefined ? undefined : toSingleLineLabel(title);
  };
  const unit =
    UNIT_NAMES[mode === "playback" ? (unitArg ?? "message") : "walkthrough"];
  const started = index !== undefined;
  const segClass = (i: number): string =>
    [
      "map-band-seg",
      started && i < index ? "is-done" : "",
      i === index ? "is-current" : "",
      i === index && playing ? "is-playing" : "",
    ]
      .filter(Boolean)
      .join(" ");
  const fill = (i: number): string =>
    i === index && playing
      ? '<span class="map-band-fill" style="width: 100%"></span>'
      : "";
  const segments = Array.from(
    { length: total },
    (...[, i]) =>
      `<span class="${segClass(i)}" data-index="${String(i)}" title="${escapeHtml(`${String(i + 1)}. ${titleAt(i) ?? ""}`)}">${fill(i)}</span>`,
  ).join("");
  const valueText = started
    ? `${unit} ${String(index + 1)}/${String(total)} ${titleAt(index) ?? titleArg}`.trimEnd()
    : "始める前";
  const bar = `<div class="map-band-steps" role="slider" tabindex="0" data-band="steps" aria-label="${escapeHtml(unit)}" aria-valuemin="0" aria-valuemax="${String(total)}" aria-valuenow="${String(started ? index + 1 : 0)}" aria-valuetext="${escapeHtml(valueText)}" aria-keyshortcuts="ArrowLeft ArrowRight Home End Escape">${segments}</div>`;
  const title = `<strong class="map-band-title"${titleArg === "" ? " hidden" : ""}>${escapeHtml(titleArg)}</strong>`;
  const text = `<p class="map-band-text" aria-live="polite"${textArg === "" ? " hidden" : ""}>${escapeHtml(textArg)}</p>`;
  // 英字で始まる単位（commit）は「の」との間に空白を置く
  const gap = /^[A-Za-z]/.test(unit) ? " " : "";
  return `<div class="map-band${started ? "" : " is-idle"}" role="region" aria-label="${escapeHtml(label)}" data-mode="${mode}"><div class="map-band-bar">${bandArrow({ dir: -1, label: `前の${gap}${unit}` })}${bar}${bandArrow({ dir: 1, label: `次の${gap}${unit}` })}</div>${title}${text}</div>`;
};

/** 部品『mapのシーケンス図』の引数 */
export type MapSequenceArgs = {
  sequence: Sequence;
  /** 用語から描いた意味の HTML（`data-map-terms`）。参加者の名前・メッセージの文・ノートの文の中の用語に下線を付ける */
  terms?: Record<string, string> | undefined;
  /** 補足の notes（記載の順に 1 からのメッセージの番号から説明）。説明を持つメッセージの線にツールチップを付ける */
  notes?: Record<string, string> | undefined;
  /** 補足の notes の annotations（メッセージの番号ごとの注記。番号の順）。注記を持つメッセージの線にもツールチップを付ける */
  annotations?: Record<string, DiagramAnnotation[]> | undefined;
  /** 機能 `hints` がオンか（既定 `true`）。オフなら説明と注記のツールチップを作らず、注記の持ち主の `id` だけをメッセージの線に付ける */
  hints?: boolean | undefined;
  /** 設定の map.packets（無いときは `{ fill: "tinted", palette: "accent" }`） */
  packetStyle?: PacketStyle | undefined;
  rows: SequenceRow[];
  participants: string[];
  /** 参加者の名前の、2 行目からの行の数（`sequenceRows` の `headRows`。省くと 0） */
  headRows?: number | undefined;
  /** 描いて測った、参加者の ID ごとの名前の行の数と、ノートの番号ごとの行の数（省くと見積もる） */
  textLines?:
    | {
        participants: Readonly<Record<string, number>>;
        notes: Readonly<Record<number, number>>;
      }
    | undefined;
  collapsed: number[];
  entered: number | undefined;
  selected: string[];
  focus: { message: number } | undefined;
  /** 設定の map.kinds を参加者の ID で引いた種類 */
  kinds?: Record<string, MapKind | undefined> | undefined;
  /** 図の番号（矢じりの id の頭） */
  id?: string | undefined;
};

/** シーケンス図の寸法（px） */
export const MAP_SEQ = {
  colGap: 180,
  firstX: 92,
  headW: 150,
  headH: 56,
  headTop: 16,
  rowH: 52,
  firstY: 116,
  pad: 24,
} as const;

/** ブロックのタブの中身（rect は名前だけ） */
const fragmentTitle = (fragment: SequenceFragment): string =>
  `${fragment.kind === "rect" ? "" : `<b>${fragment.kind}</b> `}${escapeHtml(fragment.label)}`;

/** シーケンス図を描くときに繰り返し引く値 */
type SeqContext = {
  args: MapSequenceArgs;
  /** データの印の塗り方と色合い（設定が無ければ既定） */
  packetStyle: PacketStyle;
  /** 矢じりの id の頭 */
  id: string;
  /** 参加者の縦線の左右の位置 */
  x: Map<string, number>;
  /** 最も右の参加者の位置 */
  lastX: number;
  /** 選んだ参加者 */
  selected: Set<string>;
  /** メッセージの番号から行の位置 */
  rowOfMessage: Map<number, number>;
  /** 行ごとの上下の位置（末尾は、最後の行の次の行の位置） */
  tops: number[];
  /** ノートの番号ごとの行の数 */
  noteLinesOf: (note: number) => number;
  /** 参加者の行の下端の位置 */
  headBottom: number;
  marker: TermMarker;
  /** 参加者を選ばずに再生しているか（今のメッセージのほかを薄くする） */
  dimByPlay: boolean;
  /** 再生している今のメッセージ */
  focusEnds: SequenceMessage | undefined;
};

/** 行の上下の位置 */
const seqRowTop = ({
  context,
  at,
}: {
  context: SeqContext;
  at: number;
}): number => context.tops[at] ?? MAP_SEQ.firstY;

/** 選んだ参加者に関わるメッセージか（選んでいなければ `undefined`） */
const seqRelated = ({
  selected,
  message,
}: {
  selected: Set<string>;
  message: SequenceMessage;
}): boolean | undefined => {
  if (selected.size === 0) return undefined;
  return selected.size === 1
    ? selected.has(message.from) || selected.has(message.to)
    : selected.has(message.from) && selected.has(message.to);
};

/** 部品『mapのシーケンス図』の HTML。参加者・ライフライン・メッセージに、ブロックのタブの開閉と名前のボタン・区間・ノート・活性化の帯・参加者の選択を重ねる */
export const renderMapSequence = ({
  rows,
  participants,
  headRows,
  textLines,
  id,
  terms,
  sequence,
  notes,
  annotations,
  hints,
  packetStyle,
  collapsed,
  entered,
  selected,
  focus,
  kinds,
}: MapSequenceArgs): MapPart => {
  const context = seqContextOf({
    rows,
    participants,
    headRows,
    textLines,
    id,
    terms,
    sequence,
    notes,
    annotations,
    hints,
    packetStyle,
    collapsed,
    entered,
    selected,
    focus,
    kinds,
  });
  const noteTips = createTips(`${id ?? DEFAULT_MAP_ID}-seq-note`);
  const width = context.lastX + MAP_SEQ.headW / 2 + MAP_SEQ.pad * 4;
  const height =
    seqRowTop({ context, at: rows.length }) +
    (rows.length === 0 ? MAP_SEQ.rowH : 0) +
    MAP_SEQ.pad;
  const parts = rows.map((...[row, at]) =>
    renderSeqRow({ context, place: { row, at } }),
  );
  const under = parts.map((part) => part.under).join("");
  const overlay = parts.map((part) => part.overlay).join("");
  const above = renderSeqActivations(context);
  const messages = [...context.rowOfMessage].flatMap(([message, at]) => {
    const part = renderSeqMessage({
      context,
      entry: { message, at, noteTips },
    });
    return part === undefined ? [] : [part];
  });
  const wires = messages.map((part) => part.wire).join("");
  const labels = messages.map((part) => part.label).join("");
  const packetPaths = messages.flatMap((part) =>
    part.packet === undefined ? [] : [part.packet],
  );
  const lifelines = participants
    .map(
      (name) =>
        `<line class="mdmark-diagram-lifeline${seqParticipantDim({ context, name })}" data-lifeline="${escapeHtml(name)}" x1="${String(context.x.get(name))}" y1="${String(context.headBottom)}" x2="${String(context.x.get(name))}" y2="${String(height - 12)}"></line>`,
    )
    .join("");
  // ポインターを合わせる判定の線（ライフラインと同じ座標。メッセージの線の判定より下に描く）
  const lifelineHits = participants
    .map(
      (name) =>
        `<line class="map-lifeline-hit" data-lifeline="${escapeHtml(name)}" x1="${String(context.x.get(name))}" y1="${String(context.headBottom)}" x2="${String(context.x.get(name))}" y2="${String(height - 12)}"></line>`,
    )
    .join("");
  const heads = participants
    .map((name) => renderSeqHead({ context, name }))
    .join("");
  const html = [
    `<svg class="mdmark-diagram-wires" width="${String(width)}" height="${String(height)}" aria-hidden="true"><defs>${renderSeqMarkers(context.id)}</defs><g class="map-seq-under">${under}</g>${lifelineHits}${lifelines}${wires}<g class="map-seq-above">${above}</g><g class="map-packets" data-packet-palette="${context.packetStyle.palette}" aria-hidden="true">${renderPackets(packetPaths)}</g></svg>`,
    labels,
    overlay,
    `<div class="mdmark-diagram-seq-heads" style="width:${String(width)}px;height:${String(context.headBottom + 8)}px">${heads}</div>`,
  ].join("");
  return {
    html,
    tips: `${markTipTerms({ tips: noteTips.html(), terms })}${context.marker.tips.html()}`,
  };
};

/** シーケンス図を描くときに繰り返し引く値を返却する */
const seqContextOf = ({
  sequence,
  rows,
  participants,
  headRows,
  textLines,
  selected: selectedArg,
  packetStyle,
  id,
  terms,
  focus,
  notes,
  annotations,
  hints,
  collapsed,
  entered,
  kinds,
}: MapSequenceArgs): SeqContext => {
  const selected = new Set(selectedArg);
  const rowOfMessage = new Map<number, number>();
  rows.forEach((...[row, at]) => {
    if (row.kind === "message") rowOfMessage.set(row.message, at);
  });
  const x = new Map(
    participants.map((...[name, index]): [string, number] => [
      name,
      MAP_SEQ.firstX + index * MAP_SEQ.colGap,
    ]),
  );
  const headGrowth = (headRows ?? 0) * SEQUENCE_TEXT_LINE;
  const noteLinesOf = (at: number): number => {
    const note = sequence.notes[at];
    const span = note && noteSpan({ note, x });
    return note && span
      ? noteLineCount({
          note,
          width: span[1] - span[0] - NOTE_INSET,
          drawn: textLines?.notes[at],
        })
      : 1;
  };
  return {
    args: {
      sequence,
      rows,
      participants,
      headRows,
      textLines,
      selected: selectedArg,
      packetStyle,
      id,
      terms,
      focus,
      notes,
      annotations,
      hints,
      collapsed,
      entered,
      kinds,
    },
    packetStyle: packetStyle ?? DEFAULT_PACKET_STYLE,
    id: id ?? `${DEFAULT_MAP_ID}-seq`,
    x,
    lastX:
      MAP_SEQ.firstX + Math.max(0, participants.length - 1) * MAP_SEQ.colGap,
    selected,
    rowOfMessage,
    tops: sequenceRowTops({
      sequence,
      rows: [...rows, { kind: "gap" }],
      firstY: MAP_SEQ.firstY + headGrowth,
      rowH: MAP_SEQ.rowH,
      noteLinesOf,
    }),
    noteLinesOf,
    headBottom: MAP_SEQ.headTop + MAP_SEQ.headH + headGrowth,
    marker: termMarker({
      terms,
      id: `${id ?? DEFAULT_MAP_ID}-seq`,
    }),
    dimByPlay: focus !== undefined && selected.size === 0,
    focusEnds:
      focus === undefined ? undefined : sequence.messages[focus.message],
  };
};

/** ブロックが囲む左右（関わる参加者の列） */
const seqSpanOf = ({
  context,
  fragment,
}: {
  context: SeqContext;
  fragment: SequenceFragment;
}): [number, number] => {
  const xs = context.args.sequence.messages
    .slice(fragment.start, fragment.end)
    .flatMap((message) => [
      context.x.get(message.from),
      context.x.get(message.to),
    ])
    .filter((value): value is number => value !== undefined);
  const pad = 70 - fragment.depth * 10;
  return xs.length === 0
    ? [MAP_SEQ.firstX - pad, context.lastX + pad]
    : [Math.min(...xs) - pad, Math.max(...xs) + pad];
};

/** ブロックのタブ（中へ入ったブロックは押せない名前、それ以外は開閉と名前のボタン） */
const renderFragmentTab = ({
  context,
  tab,
}: {
  context: SeqContext;
  tab: {
    fragment: SequenceFragment;
    index: number;
    expanded: boolean;
    left: number;
    top: number;
    extra?: string;
  };
}): string => {
  const { index, expanded, left, top, extra = "" } = tab;
  // 閉じたブロックのタイトルは 1 行で出す
  const fragment = expanded
    ? tab.fragment
    : { ...tab.fragment, label: toSingleLineLabel(tab.fragment.label) };
  const label = `${fragment.kind}「${toSingleLineLabel(fragment.label)}」`;
  const body =
    index === context.args.entered
      ? `<span class="map-seq-fragment-title is-current">${fragmentTitle(fragment)}</span>`
      : `<button class="map-disclosure" type="button" data-fragment-toggle="${String(index)}" aria-expanded="${String(expanded)}" aria-label="${escapeHtml(`${label}を${expanded ? "閉じる" : "開く"}`)}">${iconSvg(expanded ? "chevron-down" : "chevron-right")}</button><button class="map-seq-fragment-title" type="button" data-fragment-enter="${String(index)}" aria-label="${escapeHtml(`${label}の中だけを見る`)}" title="このブロックの中だけを見る">${fragmentTitle(fragment)}</button>`;
  return `<span class="map-seq-fragment-tab${multilineClass(fragment.label)}" data-kind="${fragment.kind}" data-fragment="${String(index)}" style="left:${String(left)}px;top:${String(top)}px">${body}${extra}</span>`;
};

/** 行が線とノードの下（`under`）と、上（`overlay`）に重ねる HTML */
type SeqRowPart = { under: string; overlay: string };

/** 何も重ねない行 */
const EMPTY_ROW: SeqRowPart = { under: "", overlay: "" };

/** 行 1 つが重ねる HTML（閉じたブロック・ブロック・区間・ノート）を返却する */
const renderSeqRow = ({
  context,
  place,
}: {
  context: SeqContext;
  place: { row: SequenceRow; at: number };
}): SeqRowPart => {
  const { row, at } = place;
  switch (row.kind) {
    case "collapsed":
      return renderCollapsedRow({ context, place: { row, at } });
    case "fragment":
      return renderFragmentRow({
        context,
        place: { fragment: row.fragment, at },
      });
    case "section":
      return renderSectionRow({ context, place: { row, at } });
    case "note":
      return renderNoteRow({ context, place: { note: row.note, at } });
    case "gap":
    case "message":
      return EMPTY_ROW;
  }
};

/** 閉じたブロックの行（枠とタブとメッセージの件数） */
const renderCollapsedRow = ({
  context,
  place,
}: {
  context: SeqContext;
  place: { row: { fragment: number; count: number }; at: number };
}): SeqRowPart => {
  const { row, at } = place;
  const fragment = context.args.sequence.fragments[row.fragment];
  if (!fragment) return EMPTY_ROW;
  const [left, right] = seqSpanOf({ context, fragment });
  const top = seqRowTop({ context, at }) - 30;
  return {
    under: `<rect class="map-seq-fragment is-collapsed" x="${String(left)}" y="${String(top)}" width="${String(right - left)}" height="40" rx="4"></rect>`,
    overlay: renderFragmentTab({
      context,
      tab: {
        fragment,
        index: row.fragment,
        expanded: false,
        left,
        top,
        extra: `<span class="map-seq-fragment-count">メッセージ ${String(row.count)} 件</span>`,
      },
    }),
  };
};

/** 行がブロックの中にあるか（メッセージの行と、中の閉じたブロックの行） */
const inFragment = ({
  sequence,
  fragment,
  item,
}: {
  sequence: Sequence;
  fragment: SequenceFragment;
  item: SequenceRow;
}): boolean => {
  if (item.kind === "message") {
    return fragment.start <= item.message && item.message < fragment.end;
  }
  if (item.kind !== "collapsed") return false;
  const inner = sequence.fragments[item.fragment];
  return (
    (inner?.start ?? -1) >= fragment.start &&
    (inner?.end ?? Infinity) <= fragment.end
  );
};

/** 開いたブロックの行（中の行の最後まで囲む枠とタブ） */
const renderFragmentRow = ({
  context,
  place,
}: {
  context: SeqContext;
  place: { fragment: number; at: number };
}): SeqRowPart => {
  const { at } = place;
  const { sequence, rows } = context.args;
  const fragment = sequence.fragments[place.fragment];
  if (!fragment) return EMPTY_ROW;
  const [left, right] = seqSpanOf({ context, fragment });
  const inside = rows.flatMap((...[item, index]) =>
    inFragment({ sequence, fragment, item }) ? [index] : [],
  );
  const lastRow = Math.max(at, ...inside);
  const top = seqRowTop({ context, at }) - 30;
  const bottom = seqRowTop({ context, at: lastRow }) + 14;
  return {
    under: `<rect class="map-seq-fragment${fragment.kind === "rect" ? " is-rect" : ""}" x="${String(left)}" y="${String(top)}" width="${String(right - left)}" height="${String(bottom - top)}" rx="4"></rect>`,
    overlay: renderFragmentTab({
      context,
      tab: {
        fragment,
        index: place.fragment,
        expanded: true,
        left,
        top,
      },
    }),
  };
};

/** ブロックの区間の行（区切りの線と名前） */
const renderSectionRow = ({
  context,
  place,
}: {
  context: SeqContext;
  place: { row: { fragment: number; section: number }; at: number };
}): SeqRowPart => {
  const { row, at } = place;
  const fragment = context.args.sequence.fragments[row.fragment];
  const section = fragment?.sections[row.section];
  if (!fragment || !section) return EMPTY_ROW;
  const [left, right] = seqSpanOf({ context, fragment });
  const y = seqRowTop({ context, at }) - 14;
  return {
    under: `<line class="map-seq-section" x1="${String(left)}" x2="${String(right)}" y1="${String(y)}" y2="${String(y)}"></line>`,
    overlay: `<span class="map-seq-section-label${multilineClass(section.label)}" style="left:${String(left + 8)}px;top:${String(y + 2)}px">[${escapeHtml(section.label)}]</span>`,
  };
};

/** ノートの箱の幅のうち、文字の外の幅（左右の余白 16px と枠線 2px） */
const NOTE_INSET = 18;

/** ノートの左右（参加者の左・右・上）。参加者が描かれていなければ `undefined` */
const noteSpan = ({
  note,
  x,
}: {
  note: SequenceNote;
  x: Map<string, number>;
}): [number, number] | undefined => {
  const xs = note.of
    .map((name) => x.get(name))
    .filter((value): value is number => value !== undefined);
  const first = xs[0];
  if (first === undefined) return undefined;
  if (note.placement === "left") return [first - 170, first - 16];
  if (note.placement === "right") return [first + 16, first + 170];
  return [Math.min(...xs) - 60, Math.max(...xs) + 60];
};

/** ノートの行 */
const renderNoteRow = ({
  context,
  place,
}: {
  context: SeqContext;
  place: { note: number; at: number };
}): SeqRowPart => {
  const note = context.args.sequence.notes[place.note];
  if (!note) return EMPTY_ROW;
  const span = noteSpan({ note, x: context.x });
  if (span === undefined) return EMPTY_ROW;
  const [left, right] = span;
  const lines = context.noteLinesOf(place.note);
  return {
    under: "",
    overlay: `<div class="map-seq-note${lines > 1 ? " is-multiline" : ""}"${wrappedTextAttributes({ key: `note:${String(place.note)}`, text: note.text, lines })} style="left:${String(left)}px;top:${String(seqRowTop({ context, at: place.at }) - 32)}px;width:${String(right - left)}px">${context.marker.render(note.text)}</div>`,
  };
};

/** メッセージの行の位置（閉じたブロックの中のメッセージは、閉じたブロックの行） */
const seqRowOf = ({
  context,
  message,
}: {
  context: SeqContext;
  message: number;
}): number => {
  const { sequence, rows } = context.args;
  return (
    context.rowOfMessage.get(message) ??
    rows.findIndex(
      (row) =>
        row.kind === "collapsed" &&
        (sequence.fragments[row.fragment]?.start ?? Infinity) <= message &&
        message < (sequence.fragments[row.fragment]?.end ?? -1),
    )
  );
};

/** 活性化の帯: 参加者の縦線の上に、始まりの行から終わりの行まで（入れ子は右へずらす） */
const renderSeqActivations = (context: SeqContext): string =>
  context.args.sequence.activations
    .flatMap((activation) => {
      const center = context.x.get(activation.id);
      const start = seqRowOf({ context, message: activation.start });
      const end = seqRowOf({ context, message: activation.end });
      if (center === undefined || start < 0 || end < 0) return [];
      const left = center - 5 + activation.depth * 6;
      const top = seqRowTop({ context, at: start });
      const bottom = seqRowTop({ context, at: end });
      return [
        `<rect class="map-seq-activation" x="${String(left)}" y="${String(top)}" width="10" height="${String(Math.max(12, bottom - top))}"></rect>`,
      ];
    })
    .join("");

/** メッセージの線の端（活性化の帯の上にいる参加者は、帯の縁） */
const activeEdge = ({
  sequence,
  edge,
}: {
  sequence: Sequence;
  edge: { name: string; message: number; at: number; towards: number };
}): number => {
  const { name, message, at, towards } = edge;
  const depths = sequence.activations
    .filter(
      (item) =>
        item.id === name && item.start <= message && message <= item.end,
    )
    .map((item) => item.depth);
  if (depths.length === 0) return at;
  return towards > at ? at + 5 + Math.max(...depths) * 6 : at - 5;
};

/** 参加者の名前（無ければ ID） */
const seqLabelOf = ({
  sequence,
  name,
}: {
  sequence: Sequence;
  name: string;
}): string =>
  sequence.participants.find((item) => item.id === name)?.label ?? name;

/** メッセージ 1 つの線・ラベル・データの印 */
type SeqMessagePart = {
  wire: string;
  label: string;
  packet: PacketPath | undefined;
};

/** 自分へのメッセージの折り返しの寸法（px）。ラベルの札（高さ 20px）は折り返しの上の辺から `labelGap` だけ上に離す */
/** 自分へのメッセージの折り返しの幅と高さ、札の下端と線の間、札の高さの半分（線のラベルの文字 11px × 行の高さ 1.5 と上下の枠線 1px の半分） */
const SEQ_SELF = { width: 40, rise: 8, labelGap: 6, labelHalf: 9.25 } as const;

/** メッセージの線の形（自分へのメッセージは右へ折り返す） */
type SeqGeometry = {
  y: number;
  self: boolean;
  start: number;
  end: number;
  d: string;
};

/** メッセージの線の形を返却する（参加者が描かれていなければ `undefined`） */
const seqMessageGeometry = ({
  context,
  entry,
}: {
  context: SeqContext;
  entry: { item: SequenceMessage; message: number; at: number };
}): SeqGeometry | undefined => {
  const { item, message, at } = entry;
  const x1 = context.x.get(item.from);
  const x2 = context.x.get(item.to);
  if (x1 === undefined || x2 === undefined) return undefined;
  const y = seqRowTop({ context, at });
  if (item.from === item.to) {
    return {
      y,
      self: true,
      start: x1,
      end: x2,
      d: `M${String(x1)} ${String(y - SEQ_SELF.rise)}H${String(x1 + SEQ_SELF.width)}V${String(y + SEQ_SELF.rise)}H${String(x1 + 4)}`,
    };
  }
  const { sequence } = context.args;
  const start = activeEdge({
    sequence,
    edge: {
      name: item.from,
      message,
      at: x1,
      towards: x2,
    },
  });
  const end = activeEdge({
    sequence,
    edge: {
      name: item.to,
      message,
      at: x2,
      towards: x1,
    },
  });
  return {
    y,
    self: false,
    start,
    end,
    d: `M${String(start)} ${String(y)}H${String(end + Math.sign(start - end))}`,
  };
};

/** 中央の参加者へのメッセージ（`->>()`・`()->>`）の端の小さな円 */
const seqCentral = ({
  item,
  geometry,
  dim,
}: {
  item: SequenceMessage;
  geometry: { y: number; self: boolean; start: number; end: number };
  dim: string;
}): string => {
  if (item.central === undefined || geometry.self) return "";
  const at = (x: number) =>
    `<circle class="map-seq-central${dim}" cx="${String(x)}" cy="${String(geometry.y)}" r="4" fill="var(--mdmark-color-bg)" stroke="var(--mdmark-color-diagram-line)" stroke-width="1.5"></circle>`;
  return (
    (item.central === "to" ? "" : at(geometry.start)) +
    (item.central === "from" ? "" : at(geometry.end))
  );
};

/** メッセージの線の矢じりの属性 */
const seqArrowHeads = ({
  id,
  style,
}: {
  id: string;
  style: SequenceArrowStyle;
}): string => {
  const head =
    style.head === "none" ? "" : ` marker-end="url(#${id}-head-${style.head})"`;
  const both = style.both
    ? ` marker-start="url(#${id}-head-${style.head})"`
    : "";
  return `${head}${both}`;
};

/** 補足の notes に説明があるメッセージは、線の押せる帯を持ち主にしたツールチップを持つ。ツールチップを足し、持ち主の属性を返却する */
const seqNoteOwner = ({
  context,
  entry,
}: {
  context: SeqContext;
  entry: { message: number; item: SequenceMessage; noteTips: TipList };
}): string => {
  const { args } = context;
  const { message, item, noteTips } = entry;
  const key = String(message + 1);
  const note = args.notes?.[key];
  const notes = args.annotations?.[key];
  const annotated = (notes?.length ?? 0) > 0;
  if ((note === undefined || note === "") && !annotated) return "";
  const ownerId = annotated
    ? ` id="${escapeHtml(noteOwnerId({ prefix: noteOwnerPrefix(args.id), elementId: key }))}" tabindex="0"`
    : "";
  // `hints` がオフなら、ツールチップを作らず注記の持ち主の `id` だけを残す
  if (args.hints === false) return ownerId;
  noteTips.add({
    kind: "wire",
    label: `${seqLabelOf({ sequence: args.sequence, name: item.from })} → ${seqLabelOf({ sequence: args.sequence, name: item.to })}`,
    tip: note,
    owner: `message:${String(message)}`,
    annotations: notes,
  });
  return `${ownerId} data-tip-owner="${escapeHtml(`message:${String(message)}`)}"`;
};

/** メッセージ 1 つの線・ラベル・データの印を返却する（描けなければ `undefined`） */
const renderSeqMessage = ({
  context,
  entry,
}: {
  context: SeqContext;
  entry: { message: number; at: number; noteTips: TipList };
}): SeqMessagePart | undefined => {
  const { args, selected } = context;
  const { message, noteTips } = entry;
  const item = args.sequence.messages[message];
  if (!item) return undefined;
  const geometry = seqMessageGeometry({
    context,
    entry: { item, message, at: entry.at },
  });
  if (!geometry) return undefined;
  const style = SEQ_ARROW_STYLES[item.arrow];
  const hit = seqRelated({ selected, message: item });
  const playing = message === args.focus?.message;
  const dim =
    hit === false || (context.dimByPlay && !playing) ? " map-dim" : "";
  const noteOwner = seqNoteOwner({
    context,
    entry: { message, item, noteTips },
  });
  const { d } = geometry;
  return {
    wire: `<path class="mdmark-diagram-wire${dim}" data-line="map" data-message="${String(message)}" d="${d}"${style.dotted ? ' stroke-dasharray="6 4"' : ""} stroke-width="1.5" style="stroke:var(--mdmark-color-diagram-line)"${seqArrowHeads({ id: context.id, style })}></path>${seqCentral({ item, geometry, dim })}<g class="map-wire-hit" data-message="${String(message)}">${wireHitBands({ points: pathPoints(d), focus: noteOwner })}</g>`,
    label: seqMessageLabel({
      context,
      entry: { message, item, geometry, dim },
    }),
    // 選んだ参加者のメッセージと再生している今のメッセージの線に、データの印を送り手から受け手へ流す
    packet:
      hit === true || playing
        ? seqPacket({
            message,
            geometry,
            style,
            packetStyle: context.packetStyle,
          })
        : undefined,
  };
};

/** メッセージのラベル（番号を振るときは番号を頭に付ける） */
const seqMessageLabel = ({
  context,
  entry,
}: {
  context: SeqContext;
  entry: {
    message: number;
    item: SequenceMessage;
    geometry: SeqGeometry;
    dim: string;
  };
}): string => {
  const { message, item, geometry, dim } = entry;
  const number = context.args.sequence.autonumber
    ? `${String(message + 1)} `
    : "";
  // 自分へのメッセージの札は、折り返しの左右の中央の上に、折り返しの線と重ねずに置く
  const left = geometry.self
    ? geometry.start + SEQ_SELF.width / 2
    : (geometry.start + geometry.end) / 2;
  const center = geometry.self
    ? geometry.y - SEQ_SELF.rise - SEQ_SELF.labelGap - SEQ_SELF.labelHalf
    : geometry.y - 14;
  // 札の下端を 1 行の札と同じ位置に合わせ、増えた行を上へ伸ばす
  const top = center - (wireLabelHeight(item.text) - MAP_LAYOUT.wireLabel) / 2;
  return `<span class="mdmark-diagram-label${dim}" data-message="${String(message)}" style="left:${String(left)}px;top:${String(top)}px">${escapeHtml(number)}${context.marker.render(item.text)}</span>`;
};

/** メッセージの線に流すデータの印 */
const seqPacket = (entry: {
  message: number;
  geometry: SeqGeometry;
  style: SequenceArrowStyle;
  packetStyle: PacketStyle;
}): PacketPath => {
  const { message, geometry, style, packetStyle } = entry;
  return {
    owner: `data-message="${String(message)}"`,
    d: geometry.d,
    length: geometry.self ? 64 : Math.abs(geometry.end - geometry.start),
    mark: resolvePacketMark({
      index: message,
      wire: String(message),
      style: packetStyle,
      colored: false,
    }),
    direction: style.both ? "both" : "forward",
  };
};

/** 参加者を薄くするか（選んだ参加者のほかと、再生している今のメッセージの両端のほか） */
const seqParticipantDim = ({
  context,
  name,
}: {
  context: SeqContext;
  name: string;
}): string => {
  const { selected, dimByPlay, focusEnds } = context;
  if (selected.size > 0 && !selected.has(name)) return " map-dim";
  return dimByPlay &&
    focusEnds !== undefined &&
    name !== focusEnds.from &&
    name !== focusEnds.to
    ? " map-dim"
    : "";
};

/** 矢じりの形 */
const SEQ_MARKER_SHAPES = {
  filled:
    '<path d="M0,0 L9,4.5 L0,9 z" style="fill:var(--mdmark-color-diagram-line)"></path>',
  cross:
    '<path d="M1,1 L8,8 M8,1 L1,8" fill="none" stroke-width="1.5" style="stroke:var(--mdmark-color-diagram-line)"></path>',
  async:
    '<path d="M1,1 L8,4.5 L1,8" fill="none" stroke-width="1.5" style="stroke:var(--mdmark-color-diagram-line)"></path>',
} as const;

/** 矢じりの `marker` */
const renderSeqMarkers = (id: string): string =>
  (["filled", "cross", "async"] as const)
    .map(
      (head) =>
        `<marker id="${id}-head-${head}" class="mdmark-diagram-arrowhead" data-head="${head}" viewBox="0 0 9 9" refX="8.5" refY="4.5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">${SEQ_MARKER_SHAPES[head]}</marker>`,
    )
    .join("");

/** 参加者の種類の行（アイコンと種類の名前） */
const seqHeadKind = (kind: MapKind | undefined): string => {
  const bundled =
    kind?.icon === undefined ? undefined : bundledIconNode(kind.icon);
  // まとめたアイコンはその場で描き、まとめていないアイコンは読み込む場所を配置する
  const icon =
    kind?.icon === undefined
      ? ""
      : `<span class="mdmark-map-icon" data-icon="${escapeHtml(kind.icon)}" aria-hidden="true">${bundled ? iconNodeSvg(bundled) : ""}</span>`;
  const tag =
    kind?.label === undefined ? "" : `<span>${escapeHtml(kind.label)}</span>`;
  return `<span class="mdmark-diagram-node-kind${icon === "" && tag === "" ? " is-empty" : ""}">${icon}${tag}</span>`;
};

/** 参加者の形と色の属性 */
const seqHeadLook = (kind: MapKind | undefined): string =>
  ` data-shape="${kind?.shape ?? "rounded"}"${kind?.color === undefined ? "" : ` data-color="${escapeHtml(kind.color)}"`}`;

/** 参加者 1 人の頭（選べるノード）。箱の `div` はフォーカスを受けず、箱を覆う押せる要素を先頭に入れて、種類の行と名前をその兄弟にする */
const renderSeqHead = ({
  context,
  name,
}: {
  context: SeqContext;
  name: string;
}): string => {
  const { args, selected, marker } = context;
  const kind = args.kinds?.[name];
  const isSelected = selected.has(name);
  const label = seqLabelOf({ sequence: args.sequence, name });
  const hit = `<span class="mdmark-diagram-node-hit" role="button" tabindex="0" aria-keyshortcuts="Enter Space Alt+ArrowLeft Alt+ArrowRight" aria-label="${escapeHtml(selectableName({ name: toSingleLineLabel(label), selected: isSelected }))}"></span>`;
  return `<div class="mdmark-diagram-node map-participant map-kinded${seqParticipantDim({ context, name })}${isSelected ? " is-selected" : ""}" data-kind="map"${seqHeadLook(kind)} data-node="${escapeHtml(name)}" data-participant="${escapeHtml(name)}"${isSelected ? " data-selected" : ""} style="left:${String((context.x.get(name) ?? 0) - MAP_SEQ.headW / 2)}px;top:${String(MAP_SEQ.headTop)}px;width:${String(MAP_SEQ.headW)}px">${hit}${seqHeadKind(kind)}<span class="mdmark-diagram-node-name"${wrappedTextAttributes({ key: `participant:${name}`, text: label, lines: participantLineCount({ label, drawn: args.textLines?.participants[name] }) })}>${marker.render(label)}</span></div>`;
};

/** 部品『mapのER図』のテーブルのノードの寸法（px）。列の行は、テーブル名の行の下から同じ高さで並ぶ */
export const MAP_ER = {
  width: 240,
  /** テーブル名の行（名前と開閉のボタンの 1 行）の高さ */
  head: 36,
  row: 28,
  foot: 6,
  /** ノードの左右に空ける幅（関連の端と多重度の置き場所） */
  aside: 32,
  /** 関連の端の、ノードの辺から外へ出す長さ（同じ辺から出る 2 本目からは step ずつ延ばす） */
  endOut: 14,
  step: MAP_LAYOUT.clearance,
  /** 同じ列の行から同じ辺へ出る 2 本目からの端の縦のずれ */
  shift: 6,
  /** 多重度の文字の 1 文字の幅と、文字の高さ（重なりの見積もり） */
  cardinalityChar: 7,
  cardinalityLine: 13,
  /** 関連のラベルの 1 文字の幅と、1 行の高さ（ラベルどうしの重なりの見積もり） */
  labelChar: 12,
  labelLine: 16,
  /** 多重度の文字の、端からの離れ */
  cardinalityGap: 4,
  /** 行が増える関連のマーカーの、線からの離れ */
  fanoutGap: 22,
  /** 行が増える関連のマーカーの一辺 */
  fanoutSize: 24,
} as const;

/** テーブルのノードの大きさ（列を閉じたテーブルはテーブル名の行だけ） */
export const mapErNodeSize = ({
  collapsed,
  columns,
  head = MAP_ER.head,
}: {
  columns: number;
  collapsed: boolean;
  /** 名前の行の高さ */
  head?: number;
}): { w: number; h: number } => ({
  w: MAP_ER.width,
  h:
    collapsed || columns === 0
      ? head
      : head + columns * MAP_ER.row + MAP_ER.foot,
});

/** テーブルとクラスの名前の行の高さ（`lines` は名前の行の数） */
export const mapNameRowHeight = (lines: number): number =>
  MAP_ER.head + (lines - 1) * MAP_LAYOUT.groupTitleLine;

/** 部品『mapのER図』のテーブルの引数 */
export type MapErTableArgs = {
  name: string;
  columns: Array<{ type: string; name: string; keys: string[] }>;
  /** 列の名前ごとの説明（補足の `{テーブル}.{列}` か列のコメント） */
  notes: Record<string, string>;
  collapsed: boolean;
  /** 名前の行の高さ（省くと `MAP_ER.head`） */
  head?: number | undefined;
  /** 列の名前ごとの注記（番号の順） */
  annotations?: Record<string, DiagramAnnotation[]> | undefined;
  /** 注記を持つ列の説明のボタンの `id` の頭 */
  ownerPrefix?: string | undefined;
  /** 機能 `hints` がオンか（既定 `true`）。オフなら説明のボタンとツールチップを作らず、注記の持ち主の `id` を列の行に付ける */
  hints?: boolean | undefined;
  /** ツールチップの id の頭 */
  id?: string | undefined;
};

/** 注記を持つ列の持ち主の `id` の属性（`ownerPrefix` が無ければ空） */
const erOwnerId = ({
  args,
  column,
}: {
  args: MapErTableArgs;
  column: string;
}): string =>
  args.ownerPrefix === undefined
    ? ""
    : ` id="${escapeHtml(noteOwnerId({ prefix: args.ownerPrefix, elementId: `${args.name}.${column}` }))}"`;

/** ER 図の列の説明のボタンと、そのツールチップ */
const erNoteButton = ({
  args,
  context,
}: {
  args: MapErTableArgs;
  context: {
    column: MapErTableArgs["columns"][number];
    tips: TipList;
    ownerId: string;
  };
}): string => {
  const { column, tips, ownerId } = context;
  const note = args.notes[column.name];
  const notes = args.annotations?.[column.name];
  const owner = `column:${args.name}.${column.name}`;
  const label = infoLabel({
    name: column.name,
    described: note !== undefined,
    annotated: (notes?.length ?? 0) > 0,
  }).replace(/^「(.*)」/, "$1");
  return `<button class="map-er-note" type="button"${ownerId} aria-label="${escapeHtml(label)}" aria-describedby="${tips.add({ kind: "hint", label: column.name, hint: note, owner, annotations: notes })}" data-tip-owner="${escapeHtml(owner)}">${iconSvg("info")}</button>`;
};

/** ER 図の列の行 1 つ。説明か注記を持つ列は、説明のボタンとツールチップを持つ。`hints` がオフなら説明のボタンを作らず、注記の持ち主の `id` を列の行に付ける */
const renderMapErColumn = ({
  args,
  context,
}: {
  args: MapErTableArgs;
  context: { column: MapErTableArgs["columns"][number]; tips: TipList };
}): string => {
  const { column, tips } = context;
  const note = args.notes[column.name];
  const notes = args.annotations?.[column.name];
  const annotated = (notes?.length ?? 0) > 0;
  const ownerId = annotated ? erOwnerId({ args, column: column.name }) : "";
  const plain = args.hints === false;
  const row = plain && ownerId !== "" ? `${ownerId} tabindex="-1"` : "";
  const mark =
    plain || (note === undefined && !annotated)
      ? ""
      : erNoteButton({ args, context: { column, tips, ownerId } });
  return `<div class="map-er-column"${row} role="listitem" data-column="${escapeHtml(column.name)}"><span class="map-er-key">${escapeHtml(column.keys.join(","))}</span><span class="map-er-name">${escapeHtml(column.name)}</span><span class="map-er-type">${escapeHtml(column.type)}</span><span class="map-er-note-cell">${mark}</span></div>`;
};

/** 部品『mapのER図』のテーブルの中身。列を開閉するボタン・列の行・列の説明のツールチップ */
export const renderMapEr = ({
  name,
  collapsed,
  id,
  columns,
  notes,
  annotations,
  ownerPrefix,
  hints,
  head = MAP_ER.head,
}: MapErTableArgs): { toggle: string; columns: string; tips: string } => {
  const label = `${toSingleLineLabel(name)}の列を${collapsed ? "開く" : "閉じる"}`;
  const toggle = `<button class="map-er-toggle" type="button" data-node-toggle="${escapeHtml(name)}" aria-expanded="${String(!collapsed)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${iconSvg("chevron-down")}</button>`;
  if (collapsed) return { toggle, columns: "", tips: "" };
  const tips = createTips(id ?? `map-er-${name}`);
  const rows = columns
    .map((column) =>
      renderMapErColumn({
        args: {
          name,
          collapsed,
          id,
          columns,
          notes,
          annotations,
          ownerPrefix,
          hints,
        },
        context: { column, tips },
      }),
    )
    .join("");
  return {
    toggle,
    columns: `<div class="map-er-columns" role="list" style="top:${String(head)}px;grid-auto-rows:${String(MAP_ER.row)}px">${rows}</div>`,
    tips: tips.html(),
  };
};

/** 部品『mapのER図』の関連。端をつなぐ列は、その端のテーブルの列の名前 */
export type MapErRelation = {
  id: string;
  from: string;
  to: string;
  fromCardinality: string;
  toCardinality: string;
  label: string | undefined;
  fromColumn: string | undefined;
  toColumn: string | undefined;
};

/** 2 つのテーブルの経路を 1 の側から多の側へたどる関連（`wire` は関連の ID） */
export type MapErFanout = { wire: string; from: string; to: string };

type Point = [number, number];

/** `reanchor` の引数 */
type ReanchorArgs = {
  points: Point[];
  rect: { x: number; y: number; w: number; h: number };
  y: number;
  side: "left" | "right" | undefined;
  /** 辺ごとに、その辺から出す長さを返す */
  outOf: (side: "left" | "right") => number;
  /** 辺ごとに、同じ高さから出る端をずらす量を返す */
  shiftOf: (side: "left" | "right") => number;
};

/** ノードの左右の辺 */
type ReanchorSide = "left" | "right";

/** 付け替える辺を選ぶ: 補足の指定 → 元の辺（自動配置が左右のうち相手に近い方から引いた辺）→ 次の点がある側 */
const chooseSide = ({
  args,
  ends,
}: {
  args: ReanchorArgs;
  ends: { p1: Point; original: ReanchorSide | undefined };
}): ReanchorSide => {
  const { rect, side } = args;
  const { p1, original } = ends;
  return side ?? original ?? (p1[0] >= rect.x + rect.w / 2 ? "right" : "left");
};

/**
 * 自動配置の経路の元の端を、高さ y の左右の辺へ付け替える。経路の残りは自動配置のまま使い、ノードを横切らない。
 * 辺は、補足の指定 → 元の辺 → 次の点がある側の順に選ぶ。
 * 元の辺と反対の辺から出すとき（補足の指定が元の辺と違うとき）は、ノードの上を回って元の経路へ戻す
 */
const reanchor = ({
  points,
  rect,
  side,
  y: yArg,
  shiftOf,
  outOf,
}: ReanchorArgs): Point[] => {
  const [p0, p1] = points;
  if (!p0 || !p1) return points;
  const original =
    p0[0] === rect.x ? "left" : p0[0] === rect.x + rect.w ? "right" : undefined;
  const chosen = chooseSide({
    args: { points, rect, side, y: yArg, shiftOf, outOf },
    ends: { p1, original },
  });
  const sx = chosen === "right" ? rect.x + rect.w : rect.x;
  const y = yArg + shiftOf(chosen);
  const out = outOf(chosen);
  const ox = sx + (chosen === "right" ? out : -out);
  if (original === undefined || side !== undefined)
    return [[sx, y], [ox, y], [ox, p1[1]], ...points.slice(1)];
  if (chosen === original)
    return [[sx, y], [ox, y], [ox, p0[1]], ...points.slice(1)];
  const top = rect.y - out;
  return [[sx, y], [ox, y], [ox, top], [p1[0], top], ...points.slice(1)];
};

/**
 * 関連の線の両端を、つなぐ列の行の縦の中ほどの左右の辺へ付け替えた線。
 * 列を閉じたテーブルと列の無い端は、ノードの縦の中ほどにつなぐ。`ends` は補足の layout の `{関連}.ends`
 */
export const rewireMapEr = ({
  relations: relationsArg,
  tables,
  layout,
  collapsed,
  heads,
  ends: endsArg,
}: {
  layout: MapLayout;
  tables: Array<{ name: string; columns: Array<{ name: string }> }>;
  relations: MapErRelation[];
  collapsed: string[];
  /** テーブル名ごとの名前の行の高さ（無いテーブルは `MAP_ER.head`） */
  heads?: Record<string, number> | undefined;
  ends?: Record<string, { from?: string | undefined; to?: string | undefined }>;
}): MapLayout["wires"] => {
  const relations = new Map(relationsArg.map((item) => [item.id, item]));
  const columnsOf = new Map(
    tables.map((table) => [
      table.name,
      table.columns.map((column) => column.name),
    ]),
  );
  const sideOf = (value: string | undefined) =>
    value === "left" || value === "right" ? value : undefined;
  /** ノードの辺ごとの、つないだ端の数（同じ辺から出る端を縦の区間が重ならないようずらす） */
  const used = new Map<string, number>();
  /** 辺と高さごとの、つないだ端の数（同じ列の行から同じ辺へ出る端を MAP_ER.shift ずつずらす） */
  const rows = new Map<string, number>();
  const shiftFor =
    ({ node, y }: { node: string; y: number }) =>
    (side: "left" | "right") => {
      const key = `${node}:${side}:${String(y)}`;
      const count = rows.get(key) ?? 0;
      rows.set(key, count + 1);
      return count * MAP_ER.shift;
    };
  const outFor = (node: string) => (side: "left" | "right") => {
    const key = `${node}:${side}`;
    const count = used.get(key) ?? 0;
    used.set(key, count + 1);
    return MAP_ER.endOut + count * MAP_ER.step;
  };
  return layout.wires.map((wire) => {
    const relation = relations.get(wire.id);
    const from = layout.nodes.find((node) => node.id === wire.from);
    const to = layout.nodes.find((node) => node.id === wire.to);
    if (!relation || !from || !to || wire.points.length < 2) return wire;
    const yOf = ({
      node,
      column,
    }: {
      node: { id: string; y: number; h: number };
      column: string | undefined;
    }): number => {
      const index =
        column === undefined
          ? -1
          : (columnsOf.get(node.id) ?? []).indexOf(column);
      return index < 0 || collapsed.includes(node.id)
        ? node.y + node.h / 2
        : node.y +
            (heads?.[node.id] ?? MAP_ER.head) +
            index * MAP_ER.row +
            MAP_ER.row / 2;
    };
    const fromColumn =
      wire.from === relation.from ? relation.fromColumn : relation.toColumn;
    const toColumn =
      wire.to === relation.to ? relation.toColumn : relation.fromColumn;
    const ends = endsArg?.[wire.id];
    const fromY = yOf({ node: from, column: fromColumn });
    let points = reanchor({
      points: wire.points satisfies Point[],
      rect: from,
      y: fromY,
      side: sideOf(ends?.from),
      outOf: outFor(from.id),
      shiftOf: shiftFor({ node: from.id, y: fromY }),
    });
    const toY = yOf({ node: to, column: toColumn });
    points = reanchor({
      points: [...points].reverse(),
      rect: to,
      y: toY,
      side: sideOf(ends?.to),
      outOf: outFor(to.id),
      shiftOf: shiftFor({ node: to.id, y: toY }),
    }).reverse();
    return { ...wire, points };
  });
};

/** 両端の区間を除いた最も長い区間（無ければ全体） */
const longestInner = (points: Point[]): [Point, Point] => {
  let best: [Point, Point] = [
    defined(points[0]) satisfies Point,
    defined(points[points.length - 1]) satisfies Point,
  ];
  let length = -1;
  for (let at = 1; at < points.length - 2; at++) {
    const a: Point = defined(points[at]);
    const b: Point = defined(points[at + 1]);
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (size > length) {
      length = size;
      best = [a, b];
    }
  }
  return best;
};

/** 関連のラベルの置き場所（両端を除いた最も長い区間の中ほどの、縦の区間なら右・横の区間なら上） */
const erMarkOf = (points: Point[]): { label: Point; vertical: boolean } => {
  const [a, b] = longestInner(points);
  const vertical = a[0] === b[0];
  const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return {
    label: vertical ? [mid[0] + 8, mid[1] + 4] : [mid[0], mid[1] - 8],
    vertical,
  };
};

/**
 * 行が増える関連のマーカーの置き場所。両端を除いた区間を長い順に、区間の中ほど → 4 分の 1 → 4 分の 3 の位置で、
 * ラベルの反対側を試し、次にラベルの側を試して、避ける矩形（ノードの左右に空ける幅を含む矩形と、多重度・ラベルの文字の矩形）のどれとも重ならない最初の置き場所にする。
 * 全て重なるときは最も長い区間の中ほどのラベルの反対側
 */
const fanoutMarkOf = ({
  points,
  avoid,
}: {
  points: Point[];
  avoid: Rect[];
}): Point => {
  /** 区間の位置 t の、ラベルの反対側（`away`）かラベルの側の点 */
  const at = ({
    segment: [a, b],
    t,
    away,
  }: {
    segment: [Point, Point];
    t: number;
    away: boolean;
  }): Point => {
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const gap = away ? MAP_ER.fanoutGap : -MAP_ER.fanoutGap;
    return a[0] === b[0] ? [x - gap, y] : [x, y + gap];
  };
  const inner = points.slice(1, -1);
  const segments: Array<[Point, Point]> =
    inner.length >= 2
      ? inner
          .slice(0, -1)
          .map((...[a, at]) => [a, defined(inner[at + 1]) satisfies Point])
      : [
          [
            defined(points[0]) satisfies Point,
            defined(points[points.length - 1]) satisfies Point,
          ],
        ];
  segments.sort(
    (...[[a, b], [c, d]]) =>
      Math.hypot(d[0] - c[0], d[1] - c[1]) -
      Math.hypot(b[0] - a[0], b[1] - a[1]),
  );
  const half = MAP_ER.fanoutSize / 2;
  const free = ([x, y]: Point) =>
    isClearOf({
      rect: { x: x - half, y: y - half, w: half * 2, h: half * 2 },
      avoid,
    });
  const candidates = [true, false].flatMap((away) =>
    segments.flatMap((segment) =>
      [0.5, 0.25, 0.75].map((t) => at({ segment, t, away })),
    ),
  );
  return candidates.find(free) ?? (defined(candidates[0]) satisfies Point);
};

/** 配置した文字の左端・最後の行のベースライン・幅・行の数（省くと 1） */
type PlacedText = { x: number; y: number; w: number; lines?: number };

/** SVG の `text` の中身。1 行の文字はそのまま、2 行以上の文字は行ごとの `tspan` にする */
const svgTextLines = ({ text, x }: { text: string; x: number }): string => {
  const lines = text.split("\n");
  return lines.length === 1
    ? escapeHtml(text)
    : lines
        .map(
          (...[line, index]) =>
            `<tspan x="${String(x)}" dy="${String(index === 0 ? 0 : MAP_ER.labelLine)}">${escapeHtml(line)}</tspan>`,
        )
        .join("");
};

/** 最後の行の位置から求めた、1 行目の位置 */
const firstBaseline = ({ text, last }: { text: string; last: number }) =>
  last - (text.split("\n").length - 1) * MAP_ER.labelLine;

/** 多重度とラベルの `text`（`at` は最後の行の位置） */
const erMarkText = ({
  dim,
  options,
}: {
  dim: ReadonlySet<string>;
  options: {
    wire: string;
    at: Point;
    value: string;
    className: string;
    anchor: "start" | "middle" | "end";
  };
}): string =>
  `<text class="${options.className}${dim.has(options.wire) ? " map-dim" : ""}" data-wire-mark="${escapeHtml(options.wire)}" x="${String(options.at[0])}" y="${String(firstBaseline({ text: options.value, last: options.at[1] }))}" text-anchor="${options.anchor}">${svgTextLines({ text: options.value, x: options.at[0] })}</text>`;

/** 関連の両端（端の点・隣の点・その端の多重度） */
const erEnds = ({
  wire,
  relation,
}: {
  wire: MapLayout["wires"][number];
  relation: MapErRelation;
}): Array<[Point, Point, string]> => {
  const points: Point[] = wire.points;
  return [
    [
      defined(points[0]) satisfies Point,
      defined(points[1]) satisfies Point,
      wire.from === relation.from
        ? relation.fromCardinality
        : relation.toCardinality,
    ],
    [
      defined(points[points.length - 1]) satisfies Point,
      defined(points[points.length - 2]) satisfies Point,
      wire.to === relation.to
        ? relation.toCardinality
        : relation.fromCardinality,
    ],
  ];
};

/** 多重度の位置。先に配置した多重度と重なるときは、ノードから離れる向きへずらし、配置した多重度に足す */
const placeCardinality = ({
  placed,
  end,
}: {
  placed: PlacedText[];
  end: { x: number; y: number; nx: number; value: string };
}): { at: Point; right: boolean } => {
  const { x, y, nx, value } = end;
  const right = nx >= x;
  const width = value.length * MAP_ER.cardinalityChar;
  const baseline = y - 5;
  let at = x + (right ? MAP_ER.cardinalityGap : -MAP_ER.cardinalityGap);
  const leftOf = () => (right ? at : at - width);
  const hits = ({ item, left }: { item: PlacedText; left: number }) =>
    left < item.x + item.w &&
    item.x < left + width &&
    Math.abs(item.y - baseline) < MAP_ER.cardinalityLine;
  for (
    let other = placed.find((item) => hits({ item, left: leftOf() }));
    other !== undefined;
    other = placed.find((item) => hits({ item, left: leftOf() }))
  )
    at = right
      ? other.x + other.w + MAP_ER.cardinalityGap
      : other.x - MAP_ER.cardinalityGap;
  placed.push({ x: leftOf(), y: baseline, w: width });
  return { at: [at, baseline], right };
};

/** ラベルの最後の行の位置。縦の区間のラベルは行の並びの中央を元の位置に合わせ、横の区間のラベルは上へ伸ばす。先に配置したラベルと重なるときは、1 行分ずつ下へずらし、配置したラベルに足す */
const placeLabel = ({
  placed,
  label,
}: {
  placed: PlacedText[];
  label: { at: Point; vertical: boolean; text: string };
}): Point => {
  const { vertical, text } = label;
  const lines = text.split("\n").length;
  const width = longestLine(text) * MAP_ER.labelChar;
  const [x, start] = label.at;
  let y = start + (vertical ? ((lines - 1) * MAP_ER.labelLine) / 2 : 0);
  const left = vertical ? x : x - width / 2;
  while (
    placed.some(
      (other) =>
        left < other.x + other.w &&
        other.x < left + width &&
        y - lines * MAP_ER.labelLine < other.y &&
        other.y - (other.lines ?? 1) * MAP_ER.labelLine < y,
    )
  )
    y += MAP_ER.labelLine;
  placed.push({ x: left, y, w: width, lines });
  return [x, y];
};

/** 配置した多重度・ラベルの文字 */
type ErMark = {
  wire: string;
  at: Point;
  value: string;
  className: "map-er-cardinality" | "map-er-label";
  anchor: "start" | "middle" | "end";
};

/** 関連の線の区間を、両端を除いた区間・両端の区間の順に、それぞれ長い順に返却する */
const erLabelSegments = (points: Point[]): WireSegment[] => {
  if (points.length < 4) return wireSegments(points);
  return [
    ...wireSegments(points.slice(1, -1)),
    ...[points.slice(0, 2), points.slice(-2)]
      .flatMap(wireSegments)
      .sort((...[a, b]) => b.length - a.length),
  ];
};

/** 区間の中ほどに置く関連のラベル。縦の区間は線の右、横の区間は線の上に離し、`opposite` なら反対側に離す */
const erLabelOn = ({
  segment: { from, to },
  label,
  opposite,
}: {
  segment: WireSegment;
  label: { wire: string; value: string };
  opposite: boolean;
}): ErMark => {
  const lines = label.value.split("\n").length;
  const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  if (from[0] === to[0])
    return {
      ...label,
      at: [
        x + (opposite ? -8 : 8),
        y + 4 + ((lines - 1) * MAP_ER.labelLine) / 2,
      ],
      className: "map-er-label",
      anchor: opposite ? "end" : "start",
    };
  return {
    ...label,
    at: [x, y + (opposite ? 4 + lines * MAP_ER.labelLine : -8)],
    className: "map-er-label",
    anchor: "middle",
  };
};

/** 関連のラベルを、線の縦の区間なら右、横の区間なら上に離して、`avoid` に重ならない位置に配置する。図の中に収まる位置がどの区間にも無ければ、反対側を同じ順に参照し、それも無ければ、図の外へはみ出す位置を参照する。どこにも無ければ undefined */
const placeErLabel = ({
  points,
  label,
  avoid,
  size,
}: {
  points: Point[];
  label: { wire: string; value: string };
  avoid: Rect[];
  /** 図の大きさ */
  size: { width: number; height: number };
}): ErMark | undefined => {
  const segments = erLabelSegments(points);
  // 図の中に収まる位置を、いつもの側・反対側の順に参照し、無いときだけ図の外へはみ出す位置を使用する
  const candidates = [
    { opposite: false, bounded: true },
    { opposite: true, bounded: true },
    { opposite: false, bounded: false },
  ].flatMap((side) => segments.map((segment) => ({ segment, ...side })));
  for (const { segment, opposite, bounded } of candidates) {
    const mark = erLabelOn({ segment, label, opposite });
    const rect = erMarkRect(mark);
    const found = slideAlong({
      segment,
      rect,
      avoid,
      within: bounded ? size : undefined,
    });
    if (found)
      return {
        ...mark,
        at: [mark.at[0] + found.x - rect.x, mark.at[1] + found.y - rect.y],
      };
  }
  return undefined;
};

/** 全ての関連の両端の多重度を配置した後に、ラベルを、テーブル・多重度・先に配置したラベル・2 行以上のタイトルの行に重ならない位置に配置する。置き場所が無いラベルは含まない */
const placeErMarks = ({
  layout,
  relations,
}: {
  layout: MapLayout;
  relations: MapErRelation[];
}): ErMark[] => {
  const byId = new Map(relations.map((item) => [item.id, item]));
  const marks: ErMark[] = [];
  const cardinalities: PlacedText[] = [];
  const shown = layout.wires.flatMap((wire) => {
    const relation = byId.get(wire.id);
    return relation && wire.points.length >= 2 ? [{ wire, relation }] : [];
  });
  for (const { wire, relation } of shown) {
    for (const [[x, y], [nx], value] of erEnds({ wire, relation })) {
      const { at, right } = placeCardinality({
        placed: cardinalities,
        end: {
          x,
          y,
          nx,
          value,
        },
      });
      marks.push({
        wire: wire.id,
        at,
        value,
        className: "map-er-cardinality",
        anchor: right ? "start" : "end",
      });
    }
  }
  const avoid = [...labelObstacles(layout), ...marks.map(erMarkRect)];
  for (const { wire, relation } of shown) {
    if (relation.label === undefined) continue;
    const mark = placeErLabel({
      points: wire.points,
      label: { wire: wire.id, value: relation.label },
      avoid,
      size: layout,
    });
    if (!mark) continue;
    marks.push(mark);
    avoid.push(erMarkRect(mark));
  }
  return marks;
};

/** 多重度・ラベルの文字の矩形（文字の幅と高さの見積もり） */
const erMarkRect = (mark: ErMark): Rect => {
  const label = mark.className === "map-er-label";
  const w =
    longestLine(mark.value) *
    (label ? MAP_ER.labelChar : MAP_ER.cardinalityChar);
  const h = label
    ? mark.value.split("\n").length * MAP_ER.labelLine
    : MAP_ER.cardinalityLine;
  const [x, y] = mark.at;
  const left =
    mark.anchor === "middle" ? x - w / 2 : mark.anchor === "end" ? x - w : x;
  return { x: left, y: y - h, w, h };
};

/** 関連の両端の多重度とラベルの SVG。文字は `data-wire-mark` に関連の ID を持ち、薄くする関連は `map-dim` */
export const renderMapErMarks = ({
  layout,
  relations,
  dim,
}: {
  layout: MapLayout;
  relations: MapErRelation[];
  dim: ReadonlySet<string>;
}): string => {
  const texts = placeErMarks({
    layout,
    relations,
  }).map((mark) => erMarkText({ dim, options: mark }));
  return `<svg class="map-er-marks" width="${String(layout.width)}" height="${String(layout.height)}" aria-hidden="true">${texts.join("")}</svg>`;
};

/** 行が増える関連のマーカー（`button.map-er-fanout`）と、その説明のツールチップ */
export const renderMapErFanouts = ({
  id,
  layout,
  relations,
  fanouts,
}: {
  layout: MapLayout;
  relations: MapErRelation[];
  fanouts: MapErFanout[];
  /** ツールチップの id の頭 */
  id: string;
}): MapPart => {
  const tips = createTips(`${id}-fanout`);
  const avoid: Rect[] = [
    ...layout.nodes.map((node) => ({
      x: node.x - MAP_ER.aside,
      y: node.y,
      w: node.w + MAP_ER.aside * 2,
      h: node.h,
    })),
    ...placeErMarks({ layout, relations }).map(erMarkRect),
  ];
  const html = fanouts
    .flatMap((...[fanout, index]) => {
      const wire = layout.wires.find((item) => item.id === fanout.wire);
      if (!wire || wire.points.length < 2) return [];
      const mark = fanoutMarkOf({
        points: wire.points satisfies Point[],
        avoid,
      });
      const owner = `fanout:${String(index)}`;
      const tip = tips.add({
        kind: "wire",
        label: "行が増える関連",
        tip: `${fanout.from} から ${fanout.to} へたどると、${fanout.from} の 1 行に ${fanout.to} の行が複数つながり、行が増えます`,
        owner,
      });
      return [
        `<button class="map-er-fanout" type="button" style="left:${String(mark[0])}px;top:${String(mark[1])}px" aria-label="${escapeHtml(`${fanout.from} から ${fanout.to} で行が増える`)}" aria-describedby="${escapeHtml(tip)}" data-tip-owner="${escapeHtml(owner)}">×n</button>`,
      ];
    })
    .join("");
  return { html, tips: tips.html() };
};

/** 部品『mapのER図』の引数。`layout` の関連の線は rewireMapEr で付け替えた線 */
export type MapErArgs = MapFlowArgs & {
  tables: Array<Omit<MapErTableArgs, "collapsed" | "id" | "head">>;
  /** テーブル名ごとの名前の行の高さ（`erOverrides` の `heads`。無いテーブルは `MAP_ER.head`） */
  heads?: Record<string, number> | undefined;
  /** テーブル名ごとの名前の行の数（`erOverrides` の `nameLines`。無いテーブルは 1） */
  nameLines?: Record<string, number> | undefined;
  relations: MapErRelation[];
  fanouts: MapErFanout[];
};

/** テーブルの名前の行（無いテーブルは 1 行） */
const erNameRow = ({
  name,
  heads,
  nameLines,
}: {
  name: string;
  heads: Record<string, number> | undefined;
  nameLines: Record<string, number> | undefined;
}): MapNameRow => ({
  height: heads?.[name] ?? MAP_ER.head,
  lines: nameLines?.[name] ?? 1,
});

/** 部品『mapのER図』の HTML。構成図の部品のテーブルのノードに列の行と開閉のボタンを入れ、関連の多重度・ラベルと行が増える関連のマーカーを重ねる */
export const renderMapErDiagram = ({
  id: idArg,
  layout,
  tables,
  heads,
  nameLines,
  annotations,
  collapsed,
  hints,
  selected,
  relations,
  keep: keepArg,
  lines: linesArg,
  fanouts: fanoutsArg,
  terms,
  kinds,
  wireLines,
  notes: notesArg,
  links,
  colors,
  entered,
  focus,
  packets,
  dragging,
  collapsedTag,
  shapes,
  nodeParts: nodePartsArg,
  changes,
  styles,
  packetStyle,
}: MapErArgs): MapPart => {
  const id = idArg ?? DEFAULT_MAP_ID;
  const shown = new Set(
    layout.nodes.filter((node) => !node.faded).map((node) => node.id),
  );
  const nodeParts: Record<string, MapNodePart> = {};
  for (const [index, table] of tables.entries()) {
    if (!shown.has(table.name)) continue;
    // 補足の `{テーブル}.{列}` の注記を、列の名前ごとの注記にする
    const columnNotes = Object.fromEntries(
      Object.entries(annotations ?? {}).flatMap(([key, notes]) =>
        key.startsWith(`${table.name}.`)
          ? [[key.slice(table.name.length + 1), notes]]
          : [],
      ),
    );
    const nameRow = erNameRow({ name: table.name, heads, nameLines });
    const part = renderMapEr({
      ...table,
      head: nameRow.height,
      collapsed: collapsed.includes(table.name),
      id: `${id}-er-${String(index)}`,
      annotations: columnNotes,
      ownerPrefix: noteOwnerPrefix(idArg),
      hints,
    });
    nodeParts[table.name] = {
      head: part.toggle,
      body: part.columns,
      tips: part.tips,
      nameRow,
    };
  }
  // テーブルを 1 つ選んだときは、その関連と相手のテーブルを残す
  const only = selected.length === 1 ? selected[0] : undefined;
  const near = relations.filter(
    (relation) => relation.from === only || relation.to === only,
  );
  const keep =
    only === undefined
      ? keepArg
      : {
          nodes: [only, ...near.flatMap((item) => [item.from, item.to])],
          wires: near.map((item) => item.id),
        };
  // 関連の線は設定の線の種類によらず矢じりを持たず、`..` の関連は破線
  const lines = {
    ...linesArg,
    "---": { ...linesArg["---"], head: "none" as const },
    "-.->": {
      ...linesArg["-.->"],
      dash: "dashed" as const,
      head: "none" as const,
    },
  };
  const flow = renderMapFlow({
    id: idArg,
    layout,
    annotations,
    collapsed,
    hints,
    selected,
    terms,
    kinds,
    wireLines,
    notes: notesArg,
    links,
    colors,
    entered,
    focus,
    packets,
    dragging,
    collapsedTag,
    shapes,
    changes,
    styles,
    packetStyle,
    lines,
    nodeParts,
    keep,
    drawnLabels: new Set(
      placeErMarks({ layout, relations })
        .filter((mark) => mark.className === "map-er-label")
        .map((mark) => mark.wire),
    ),
  });
  const kept = keptOf({
    id: idArg,
    layout,
    annotations,
    collapsed,
    hints,
    selected,
    lines: linesArg,
    terms,
    kinds,
    wireLines,
    notes: notesArg,
    links,
    colors,
    entered,
    focus,
    packets,
    dragging,
    collapsedTag,
    shapes,
    nodeParts: nodePartsArg,
    changes,
    styles,
    packetStyle,
    keep,
  });
  const dim = new Set(
    kept === undefined
      ? []
      : layout.wires
          .filter((wire) => !kept.wires.has(wire.id))
          .map((wire) => wire.id),
  );
  const marks = renderMapErMarks({
    layout,
    relations,
    dim,
  });
  const fanouts = renderMapErFanouts({
    layout,
    relations,
    fanouts: fanoutsArg,
    id,
  });
  return {
    html: `${flow.html}${marks}${fanouts.html}`,
    tips: `${flow.tips}${fanouts.tips}`,
  };
};

/** 部品『mapの状態遷移図』の同じ状態への遷移の引数 */
export type MapStateLoopArgs = {
  wire: string;
  x: number;
  y: number;
  width: number;
  label: string | undefined;
  /** ラベルの左端と最後の行の位置（描かないラベルは undefined） */
  labelAt: [number, number] | undefined;
  /** 描かないラベルを出すツールチップの id（無ければ undefined） */
  tipId: string | undefined;
  /** 再生でその遷移の手順か */
  active: boolean;
  dim: boolean;
};

/** 同じ状態への遷移の折れ線の点（状態の右の辺から出て上を回り、上の辺へ戻る） */
export const stateLoopPoints = ({
  x,
  width,
  y,
}: Pick<MapStateLoopArgs, "x" | "y" | "width">): Array<[number, number]> => [
  [x + width, y + 14],
  [x + width + 20, y + 14],
  [x + width + 20, y - 20],
  [x + width / 2, y - 20],
  [x + width / 2, y],
];

/** 部品『mapの状態遷移図』の同じ状態への遷移の線・押せる帯・ラベル */
export const renderMapState = ({
  active,
  dim,
  label: labelArg,
  labelAt,
  tipId,
  x: xArg,
  width,
  y: yArg,
  wire,
}: MapStateLoopArgs): string => {
  const points = stateLoopPoints({ x: xArg, width, y: yArg });
  const d = points
    .map(
      (...[[x, y], index]) =>
        `${index === 0 ? "M" : "L"}${String(x)} ${String(y)}`,
    )
    .join("");
  const classes = `map-state-loop${active ? " is-active" : ""}${dim ? " map-dim" : ""}`;
  const name = `${toSingleLineLabel(labelArg ?? "")}（同じ状態への遷移）`;
  const label =
    labelArg === undefined || labelAt === undefined
      ? ""
      : `<text class="map-state-loop-label${dim ? " map-dim" : ""}" x="${String(labelAt[0])}" y="${String(firstBaseline({ text: labelArg, last: labelAt[1] }))}">${svgTextLines({ text: labelArg, x: labelAt[0] })}</text>`;
  const tip =
    tipId === undefined
      ? ""
      : ` aria-describedby="${escapeHtml(tipId)}" data-tip-owner="${escapeHtml(wire)}"`;
  return `<g data-loop="${escapeHtml(wire)}"><path class="${classes}" data-wire="${escapeHtml(wire)}" d="${d}"></path><path class="map-wire-hit" data-wire="${escapeHtml(wire)}" tabindex="0" role="button" aria-label="${escapeHtml(name)}"${tip} d="${d}"></path>${label}</g>`;
};

/** 部品『mapの状態遷移図』のノードの寸法（px）。`loopSpace` は同じ状態への遷移を持つ状態の上に空ける高さ */
export const MAP_STATE = {
  point: 32,
  choice: 40,
  loopSpace: 56,
  /** 同じ状態への遷移のラベルの、2 行目からの 1 行の高さ */
  loopLine: MAP_ER.labelLine,
  /** 並行の分岐と合流（`<<fork>>`・`<<join>>`）の細い棒の幅と高さ */
  forkWidth: 72,
  forkHeight: 10,
} as const;

/** 部品『mapの状態遷移図』の同じ状態への遷移（`node` は状態の ID） */
export type MapStateLoop = {
  wire: string;
  node: string;
  label: string | undefined;
};

/** 同じ状態への遷移のラベルの矩形を、線の上の区間のすぐ上から、区間に沿って左右にずらして `avoid` に重ならない位置に置く。区間と左右に重なる範囲に無ければ undefined */
const placeLoopLabel = ({
  node,
  label,
  avoid,
}: {
  node: Rect;
  label: string;
  avoid: Rect[];
}): Rect | undefined => {
  const [left, right] = [node.x + node.w / 2, node.x + node.w + 20];
  const w = longestLine(label) * MAP_ER.labelChar;
  const h = label.split("\n").length * MAP_ER.labelLine;
  const rect = { x: left + 8, y: node.y - 26 - h, w, h };
  const x = nearestClear({
    rect,
    axis: "x",
    avoid,
    allows: (at) => at < right && at + w > left,
  });
  return x === undefined ? undefined : { ...rect, x };
};

/** 同じ状態への遷移の SVG と、置き場所が無いラベルのツールチップと、配置したラベルの矩形。`active` は再生でその遷移の手順、`dim` は薄くする遷移の ID */
export const renderMapStateLoops = ({
  loops,
  layout,
  active,
  dim,
  id,
  notes,
  annotations,
  hints = true,
}: {
  layout: MapLayout;
  loops: MapStateLoop[];
  active: ReadonlySet<string>;
  dim: ReadonlySet<string>;
  /** ツールチップの id の頭 */
  id: string;
  notes?: MapFlowArgs["notes"];
  annotations?: MapFlowArgs["annotations"];
  /** 説明と注記をツールチップに出すか */
  hints?: boolean | undefined;
}): MapPart & { labels: Rect[] } => {
  const tips = createTips(`${id}-loop`);
  const avoid = labelObstacles(layout);
  const labels: Rect[] = [];
  /** ラベルの矩形。置き場所が無ければ、ツールチップに出して id を返却する */
  const labelOf = ({
    node,
    loop,
  }: {
    node: Rect;
    loop: MapStateLoop;
  }): { rect?: Rect; tipId?: string } => {
    const { label, wire } = loop;
    if (label === undefined) return {};
    const rect = placeLoopLabel({ node, label, avoid: [...avoid, ...labels] });
    if (rect) {
      labels.push(rect);
      return { rect };
    }
    return {
      tipId: tips.add({
        kind: "wire",
        label,
        unlabeled: true,
        tip: hints ? notes?.[wire] : undefined,
        owner: wire,
        annotations: hints ? annotations?.[wire] : undefined,
      }),
    };
  };
  const html = loops
    .flatMap((loop) => {
      const node = layout.nodes.find((item) => item.id === loop.node);
      if (!node) return [];
      const { rect, tipId } = labelOf({ node, loop });
      return [
        renderMapState({
          wire: loop.wire,
          x: node.x,
          y: node.y,
          width: node.w,
          label: loop.label,
          labelAt: rect && [rect.x, rect.y + rect.h],
          tipId,
          active: active.has(loop.wire),
          dim: dim.has(loop.wire),
        }),
      ];
    })
    .join("");
  return {
    html: `<svg class="map-state-loops" width="${String(layout.width)}" height="${String(layout.height)}">${html}</svg>`,
    tips: tips.html(),
    labels,
  };
};

/** 部品『mapの状態遷移図』の引数 */
export type MapStateArgs = MapFlowArgs & {
  shapes: Record<string, MapStateShape>;
  loops: MapStateLoop[];
};

/** 薄くする同じ状態への遷移（選んだ状態の遷移と、強調する遷移のほか） */
export const mapStateLoopDim = ({
  loops,
  selected,
  focus,
}: {
  loops: MapStateLoop[];
  selected: ReadonlySet<string>;
  focus: ReadonlySet<string> | undefined;
}): Set<string> =>
  new Set(
    loops
      .filter((loop) =>
        selected.size > 0
          ? !selected.has(loop.node)
          : focus !== undefined && !focus.has(loop.wire),
      )
      .map((loop) => loop.wire),
  );

/** 部品『mapの状態遷移図』の HTML。構成図の部品に開始・終了・分岐の形状とノートの種類の行を付け、同じ状態への遷移を重ねる */
export const renderMapStateDiagram = ({
  focus: focusArg,
  layout,
  loops: loopsArg,
  selected,
  terms,
  kinds,
  lines,
  wireLines,
  notes,
  annotations,
  hints,
  links,
  colors,
  collapsed,
  entered,
  packets,
  dragging,
  id,
  collapsedTag,
  shapes,
  nodeParts,
  keep,
  changes,
  styles,
  packetStyle,
}: MapStateArgs): MapPart => {
  const focus = focusArg === undefined ? undefined : new Set(focusArg.wires);
  const loops = renderMapStateLoops({
    layout,
    loops: loopsArg,
    active: focus ?? new Set(),
    dim: mapStateLoopDim({
      loops: loopsArg,
      selected: new Set(selected),
      focus,
    }),
    id: id ?? DEFAULT_MAP_ID,
    notes,
    annotations,
    hints,
  });
  const flow = renderMapFlow({
    focus: focusArg,
    layout,
    selected,
    terms,
    kinds,
    lines,
    wireLines,
    notes,
    annotations,
    hints,
    links,
    colors,
    collapsed,
    entered,
    packets,
    dragging,
    id,
    collapsedTag,
    shapes,
    nodeParts,
    keep,
    changes,
    styles,
    packetStyle,
    reserved: loops.labels,
  });
  return {
    html: `${flow.html}${loops.html}`,
    tips: `${flow.tips}${loops.tips}`,
  };
};

/** 線の点の並びを、長さの半分の位置までたどった点 */
const middleOf = (points: Point[]): Point => {
  const steps = points
    .slice(1)
    .map((...[to, index]): [Point, Point] => [
      defined(points[index]) satisfies Point,
      to,
    ]);
  const lengthOf = ([a, b]: [Point, Point]): number =>
    Math.hypot(b[0] - a[0], b[1] - a[1]);
  let rest = steps.reduce((...[sum, step]) => sum + lengthOf(step), 0) / 2;
  for (const [a, b] of steps) {
    const length = lengthOf([a, b]);
    if (length > 0 && rest <= length)
      return [
        a[0] + ((b[0] - a[0]) * rest) / length,
        a[1] + ((b[1] - a[1]) * rest) / length,
      ];
    rest -= length;
  }
  return defined(points[0]) satisfies Point;
};

/** 再生している関係のラベルを描いていない線の、線の中ほどへ出すラベルの HTML と、重なるため隠すラベルの線の ID。線が無いか、ラベルを描いた線では undefined */
export const renderMapC4PlayingLabel = ({
  layout,
  wire: id,
  label,
}: {
  layout: MapLayout;
  /** 描いた線の ID（閉じた境界へまとめた線を含む） */
  wire: string;
  label: string;
}): { html: string; hidden: string[] } | undefined => {
  const wire = layout.wires.find((item) => item.id === id);
  if (!wire || wire.points.length < 2) return undefined;
  const places = placeWireLabels({ layout });
  if (places.has(id)) return undefined;
  const at = middleOf(wire.points);
  const rect = rectAround({ at, size: wireLabelSize(label) });
  return {
    html: `<span class="mdmark-diagram-label map-c4-playing-label" data-wire="${escapeHtml(id)}" style="left:${String(at[0])}px;top:${String(at[1])}px">${escapeHtml(label)}</span>`,
    hidden: [...places].flatMap(([other, place]) =>
      isClearOf({ rect, avoid: [place.rect] }) ? [] : [other],
    ),
  };
};

/** 部品『mapのクラス図』のクラスのノードの寸法（px）。メンバーの行は、名前の行の下から同じ高さで並ぶ */
export const MAP_CLASS = {
  width: 220,
  /** 名前の行（名前と種類と開閉のボタンの 1 行）の高さ */
  head: 36,
  row: 22,
  /** 種類のラベルの幅の上限（超えるラベルは省略する） */
  annotationMax: 88,
  /** 折り返したメンバーの 2 行目からの 1 行の高さ（メンバーの文字の line-height） */
  line: 16,
  /** 属性とメソッドの区画を分ける区切り線の分の高さ */
  divider: 6,
  foot: 6,
  /** メンバーの等幅の文字の 1 文字の幅（全角・半角）の見積もり */
  charWide: 12,
  charNarrow: 7.2,
  /** メンバーの行の、文字の列の外の幅（ノードの枠線・左右の余白・可視性の列・説明のボタンの列・列の間） */
  memberInset: 66,
  /** 関係のラベルの前後に空ける幅 */
  labelGap: 8,
  /** 端の形の長さと、幅の半分 */
  endLength: 14,
  endHalf: 6,
} as const;

/** 全角の文字か */
const isWideChar = (char: string): boolean => {
  const code = char.codePointAt(0) ?? 0;
  return !(code <= 0x7e || (code >= 0xff61 && code <= 0xff9f));
};

/** メンバーの等幅の文字の、最も広い行の幅の見積もり（全角を `charWide`、半角を `charNarrow`） */
export const mapClassTextWidth = (text: string): number =>
  textWidth({
    text,
    measure: (line) =>
      Array.from(line).reduce(
        (...[sum, char]) =>
          sum + (isWideChar(char) ? MAP_CLASS.charWide : MAP_CLASS.charNarrow),
        0,
      ),
  });

/** メンバーの文字を、改行で分けた行ごとに、クラスの幅から文字の列の外の幅を除いた幅で折り返した行の数の和 */
export const mapClassMemberLines = (member: {
  text: string;
  width: number;
}): number => {
  const room = Math.max(1, member.width - MAP_CLASS.memberInset);
  return member.text
    .split("\n")
    .reduce((...[sum, line]) => sum + wrappedLines({ line, room }), 0);
};

/** メンバーの改行を持たない 1 行を、`room` の幅で折り返した行の数 */
const wrappedLines = ({
  line,
  room,
}: {
  line: string;
  room: number;
}): number => {
  let lines = 1;
  let used = 0;
  for (const char of line) {
    const advance = isWideChar(char)
      ? MAP_CLASS.charWide
      : MAP_CLASS.charNarrow;
    if (used > 0 && used + advance > room) {
      lines += 1;
      used = 0;
    }
    used += advance;
  }
  return lines;
};

/** メンバーの行 1 つの高さ */
const classRowHeight = (lines: number): number =>
  MAP_CLASS.row + (lines - 1) * MAP_CLASS.line;

/** クラスのノードの大きさ（メンバーを閉じたクラスと、メンバーを持たないクラスは名前の行だけ） */
export const mapClassNodeSize = ({
  width,
  collapsed,
  lines: linesArg,
  head = MAP_CLASS.head,
}: {
  width: number;
  lines: number[];
  collapsed: boolean;
  /** 名前の行の高さ */
  head?: number;
}): { w: number; h: number } => ({
  w: width,
  h:
    collapsed || linesArg.length === 0
      ? head
      : head +
        linesArg.reduce((...[sum, lines]) => sum + classRowHeight(lines), 0) +
        MAP_CLASS.divider * 2 +
        MAP_CLASS.foot,
});

/** 部品『mapのクラス図』のクラスの中身 */
export type MapClassNode = {
  id: string;
  annotation: string | undefined;
  /** 名前の行の高さ */
  head: number;
  /** 名前の文字の幅（種類のラベルと開閉のボタンを除いた残り） */
  nameWidth: number;
  /** 配置に使用した名前の行の数（1 以上） */
  nameLines: number;
  members: Array<{
    visibility: string;
    name: string;
    text: string;
    method: boolean;
    isStatic: boolean;
    isAbstract: boolean;
    /** クラスの幅で折り返した行の数（1 以上） */
    lines: number;
  }>;
};

/** 部品『mapのクラス図』の関係の端（`wire` は関係の ID） */
export type MapClassEnd = {
  wire: string;
  at: "from" | "to";
  shape: "triangle" | "diamond-filled" | "diamond-open" | "arrow" | undefined;
  card: string | undefined;
};

/** 部品『mapのクラス図』のクラスの中身の引数 */
export type MapClassMembersArgs = {
  node: MapClassNode;
  /** メンバーの名前ごとの説明 */
  notes: Record<string, string>;
  collapsed: boolean;
  /** メンバーの名前ごとの注記（番号の順） */
  annotations?: Record<string, DiagramAnnotation[]> | undefined;
  /** 注記を持つメンバーの説明のボタンの `id` の頭 */
  ownerPrefix?: string | undefined;
  /** 機能 `hints` がオンか（既定 `true`） */
  hints?: boolean | undefined;
  /** ツールチップの id の頭 */
  id?: string | undefined;
};

/** 注記を持つメンバーの持ち主の `id` の属性（注記が無いか `ownerPrefix` が無ければ空） */
const classMemberOwnerId = ({
  args,
  name,
}: {
  args: MapClassMembersArgs;
  name: string;
}): string =>
  (args.annotations?.[name]?.length ?? 0) > 0 && args.ownerPrefix !== undefined
    ? ` id="${escapeHtml(noteOwnerId({ prefix: args.ownerPrefix, elementId: `${args.node.id}.${name}` }))}"`
    : "";

/** クラス図のメンバーの説明のボタンと、そのツールチップ */
const classMemberNote = ({
  args,
  context,
}: {
  args: MapClassMembersArgs;
  context: {
    member: MapClassNode["members"][number];
    tips: TipList;
    ownerId: string;
  };
}): string => {
  const { member, tips, ownerId } = context;
  const note = args.notes[member.name];
  const notes = args.annotations?.[member.name];
  const owner = `member:${args.node.id}.${member.name}`;
  const label = infoLabel({
    name: member.name,
    described: note !== undefined,
    annotated: (notes?.length ?? 0) > 0,
  }).replace(/^「(.*)」/, "$1");
  return `<button class="map-class-note" type="button"${ownerId} aria-label="${escapeHtml(label)}" aria-describedby="${tips.add({ kind: "hint", label: member.name, hint: note, owner, annotations: notes })}" data-tip-owner="${escapeHtml(owner)}">i</button>`;
};

/** メンバーが説明か注記を持つか */
const classMemberDescribed = ({
  args,
  name,
}: {
  args: MapClassMembersArgs;
  name: string;
}): boolean =>
  args.notes[name] !== undefined || (args.annotations?.[name]?.length ?? 0) > 0;

/** メンバーの行の class（静的は is-static、抽象は is-abstract） */
const classMemberClasses = (member: MapClassNode["members"][number]): string =>
  [
    "map-class-member",
    member.isStatic ? "is-static" : "",
    member.isAbstract ? "is-abstract" : "",
  ]
    .filter((name) => name !== "")
    .join(" ");

/** クラス図のメンバーの行 1 つ。説明か注記を持つメンバーは、説明のボタンとツールチップを持つ */
const renderMapClassMember = ({
  args,
  context,
}: {
  args: MapClassMembersArgs;
  context: { member: MapClassNode["members"][number]; tips: TipList };
}): string => {
  const { member, tips } = context;
  const ownerId = classMemberOwnerId({ args, name: member.name });
  const plain = args.hints === false;
  const row = plain && ownerId !== "" ? `${ownerId} tabindex="-1"` : "";
  const mark =
    plain || !classMemberDescribed({ args, name: member.name })
      ? ""
      : classMemberNote({ args, context: { member, tips, ownerId } });
  return `<div class="${classMemberClasses(member)}"${row} role="listitem" data-member="${escapeHtml(member.name)}"><span class="map-class-visibility">${escapeHtml(member.visibility)}</span><span class="map-class-text">${escapeHtml(member.text)}</span><span class="map-class-info-cell">${mark}</span></div>`;
};

/** 部品『mapのクラス図』のクラスの中身。メンバーを開閉するボタン・属性とメソッドの区画・メンバーの説明のツールチップ */
export const renderMapClassMembers = ({
  node,
  collapsed,
  id,
  notes,
  annotations,
  ownerPrefix,
  hints,
}: MapClassMembersArgs): { toggle: string; members: string; tips: string } => {
  const count = node.members.length;
  const label = `${toSingleLineLabel(node.id)}のメンバーを${collapsed ? "開く" : "閉じる"}`;
  const toggle =
    count === 0
      ? ""
      : `<button class="map-class-toggle" type="button" data-node-toggle="${escapeHtml(node.id)}" aria-expanded="${String(!collapsed)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${iconSvg("chevron-down")}</button>`;
  if (collapsed || count === 0) return { toggle, members: "", tips: "" };
  const tips = createTips(id ?? `map-class-${node.id}`);
  const attributes = node.members.filter((member) => !member.method);
  const methods = node.members.filter((member) => member.method);
  const list = ({
    items,
    top,
  }: {
    items: MapClassNode["members"];
    top: number;
  }): string =>
    `<div class="map-class-members" role="list" style="top:${String(top)}px;grid-template-rows:${items.map((member) => `${String(classRowHeight(member.lines))}px`).join(" ")}">${items.map((member) => renderMapClassMember({ args: { node, collapsed, id, notes, annotations, ownerPrefix, hints }, context: { member, tips } })).join("")}</div>`;
  const second =
    node.head +
    attributes.reduce(
      (...[sum, member]) => sum + classRowHeight(member.lines),
      0,
    ) +
    MAP_CLASS.divider;
  return {
    toggle,
    members: `${list({ items: attributes, top: node.head })}${list({ items: methods, top: second })}`,
    tips: tips.html(),
  };
};

/** 線の端の点と、端から線の内側へ向かう単位の向き */
const wireEndOf = ({
  points,
  at,
}: {
  points: Point[];
  at: "from" | "to";
}): { tip: Point; dir: Point } => {
  const tip = defined(at === "from" ? points[0] : points.at(-1));
  const next = defined(at === "from" ? points[1] : points.at(-2));
  const length = Math.hypot(next[0] - tip[0], next[1] - tip[1]) || 1;
  return {
    tip,
    dir: [(next[0] - tip[0]) / length, (next[1] - tip[1]) / length],
  };
};

/** 関係の端の形の `d`（三角とひし形は閉じた形、矢じりは開いた形） */
const classEndPath = ({
  shape,
  end,
}: {
  shape: NonNullable<MapClassEnd["shape"]>;
  end: { tip: Point; dir: Point };
}): string => {
  const { tip, dir } = end;
  const along = (k: number): Point => [
    tip[0] + dir[0] * k,
    tip[1] + dir[1] * k,
  ];
  const side = ({ base, k }: { base: Point; k: number }): Point => [
    base[0] - dir[1] * k,
    base[1] + dir[0] * k,
  ];
  const { endLength: length, endHalf: half } = MAP_CLASS;
  const fmt = ([x, y]: Point) =>
    `${String(Math.round(x * 10) / 10)} ${String(Math.round(y * 10) / 10)}`;
  if (shape === "triangle") {
    const base = along(length);
    return `M${fmt(tip)}L${fmt(side({ base, k: half }))}L${fmt(side({ base, k: -half }))}Z`;
  }
  if (shape === "arrow") {
    const base = along(length * 0.8);
    return `M${fmt(side({ base, k: half }))}L${fmt(tip)}L${fmt(side({ base, k: -half }))}`;
  }
  const middle = along(length * 0.6);
  return `M${fmt(tip)}L${fmt(side({ base: middle, k: half * 0.8 }))}L${fmt(along(length * 1.2))}L${fmt(side({ base: middle, k: -half * 0.8 }))}Z`;
};

/** 関係の端 1 つの形と多重度の SVG の要素 */
const classEndMarks = ({
  dim,
  context,
}: {
  dim: ReadonlySet<string>;
  context: { end: MapClassEnd; points: Point[]; cardinalities: PlacedText[] };
}): string[] => {
  const { end, points, cardinalities } = context;
  const at = wireEndOf({ points, at: end.at });
  const dimmed = dim.has(end.wire) ? " map-dim" : "";
  const shape =
    end.shape === undefined
      ? []
      : [
          `<path class="map-class-end map-class-end-${end.shape}${dimmed}" data-wire-mark="${escapeHtml(end.wire)}" data-end-shape="${end.shape}" d="${classEndPath({ shape: end.shape, end: at })}"></path>`,
        ];
  if (end.card === undefined) return shape;
  const near: Point = [
    at.tip[0] + at.dir[0] * (MAP_CLASS.endLength + 4),
    at.tip[1] + at.dir[1] * (MAP_CLASS.endLength + 4),
  ];
  const placed = placeCardinality({
    placed: cardinalities,
    end: {
      x: near[0],
      y: near[1],
      nx: near[0] + (at.dir[0] < 0 ? -1 : 1),
      value: end.card,
    },
  });
  return [
    ...shape,
    erMarkText({
      dim,
      options: {
        wire: end.wire,
        at: placed.at,
        value: end.card,
        className: "map-class-card",
        anchor: placed.right ? "start" : "end",
      },
    }),
  ];
};

/** 配置した文字の矩形（最後の行のベースラインから上へ、行の数の高さ） */
const textRect = ({ x, y, w, lines = 1 }: PlacedText): Rect => ({
  x,
  y: y - lines * MAP_ER.labelLine + 4,
  w,
  h: lines * MAP_ER.labelLine,
});

/**
 * 関係のラベルの置き場所。両端を除いた区間を長い順に、区間の中ほど → 4 分の 1 → 4 分の 3 の位置で、
 * 縦の区間なら右 → 左、横の区間なら上 → 下を試し、避ける矩形のどれとも重ならない最初の置き場所にする。
 * 全て重なるときは、改行を持つラベルのみ両端の区間も同じく試し、それも重なるときは無し
 */
const classLabelPlace = ({
  points,
  label,
}: {
  points: Point[];
  label: { width: number; lines: number; avoid: Rect[] };
}):
  | { at: Point; left: number; anchor: "start" | "middle" | "end" }
  | undefined => {
  const { width, lines } = label;
  const inner = points.slice(1, -1);
  const first = defined(points[0]) satisfies Point;
  const last = defined(points[points.length - 1]) satisfies Point;
  const byLength = (list: Array<[Point, Point]>): Array<[Point, Point]> =>
    list.sort(
      (...[[a, b], [c, d]]) =>
        Math.hypot(d[0] - c[0], d[1] - c[1]) -
        Math.hypot(b[0] - a[0], b[1] - a[1]),
    );
  const [innerFirst, innerLast] = [inner[0], inner.at(-1)];
  const segments: Array<[Point, Point]> =
    inner.length >= 2 && innerFirst && innerLast
      ? [
          ...byLength(
            inner
              .slice(0, -1)
              .map((...[a, at]) => [a, defined(inner[at + 1]) satisfies Point]),
          ),
          ...(lines > 1
            ? byLength([
                [first, innerFirst],
                [innerLast, last],
              ])
            : []),
        ]
      : [[first, last]];
  const gap = MAP_CLASS.labelGap;
  // 縦の区間の横に置くラベルは、行の並びの中央を区間の位置に合わせる
  const middle = 4 + ((lines - 1) * MAP_ER.labelLine) / 2;
  for (const [a, b] of segments) {
    const vertical = a[0] === b[0];
    for (const t of [0.5, 0.25, 0.75]) {
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      const options = vertical
        ? [
            {
              at: [x + gap, y + middle] satisfies Point,
              left: x + gap,
              anchor: "start" as const,
            },
            {
              at: [x - gap, y + middle] satisfies Point,
              left: x - gap - width,
              anchor: "end" as const,
            },
          ]
        : [
            {
              at: [x, y - gap] satisfies Point,
              left: x - width / 2,
              anchor: "middle" as const,
            },
            {
              at: [x, y + gap + lines * MAP_ER.labelLine - 4] satisfies Point,
              left: x - width / 2,
              anchor: "middle" as const,
            },
          ];
      const found = options.find((option) => {
        const rect = textRect({
          x: option.left,
          y: option.at[1],
          w: width,
          lines,
        });
        return isClearOf({ rect, avoid: label.avoid });
      });
      if (found) return found;
    }
  }
  return undefined;
};

/** 関係の端の形と、端の近くの多重度と、両端を除いた最も長い区間の中ほどのラベルの SVG */
export const renderMapClassEnds = ({
  layout,
  ends,
  dim,
  labels: labelsArg,
}: {
  layout: MapLayout;
  ends: MapClassEnd[];
  labels?: Record<string, string> | undefined;
  dim: ReadonlySet<string>;
}): string => {
  const pointsOf = (id: string): Point[] =>
    (layout.wires.find((item) => item.id === id)?.points ??
      []) satisfies Point[];
  const cardinalities: PlacedText[] = [];
  const labels: PlacedText[] = [];
  // ラベルが避ける、クラス・ノートのノードとグループのタイトルの行
  const avoid: Rect[] = [
    ...layout.nodes.map(({ x, y, w, h }) => ({ x, y, w, h })),
    ...layout.groups
      .filter((group) => !group.collapsed)
      .map(({ x, y, w, titleHeight }) => ({ x, y, w, h: titleHeight })),
  ];
  const parts = [
    ...ends.flatMap((end) => {
      const points = pointsOf(end.wire);
      return points.length < 2
        ? []
        : classEndMarks({
            dim,
            context: { end, points, cardinalities },
          });
    }),
    ...Object.entries(labelsArg ?? {}).flatMap(([id, label]) => {
      const points = pointsOf(id);
      if (points.length < 2) return [];
      const width = longestLine(label) * MAP_ER.labelChar;
      const lines = label.split("\n").length;
      const free = classLabelPlace({
        points,
        label: {
          width,
          lines,
          avoid: [...avoid, ...[...cardinalities, ...labels].map(textRect)],
        },
      });
      if (free) {
        labels.push({ x: free.left, y: free.at[1], w: width, lines });
        return [
          erMarkText({
            dim,
            options: {
              wire: id,
              at: free.at,
              value: label,
              className: "map-class-label",
              anchor: free.anchor,
            },
          }),
        ];
      }
      const place = erMarkOf(points);
      const at = placeLabel({
        placed: labels,
        label: {
          at: place.label,
          vertical: place.vertical,
          text: label,
        },
      });
      return [
        erMarkText({
          dim,
          options: {
            wire: id,
            at,
            value: label,
            className: "map-class-label",
            anchor: place.vertical ? "start" : "middle",
          },
        }),
      ];
    }),
  ];
  return `<svg class="map-class-ends" width="${String(layout.width)}" height="${String(layout.height)}" aria-hidden="true">${parts.join("")}</svg>`;
};

/** 部品『mapのクラス図』の引数。`layout` の線は `attachMapFlow` が `spreadWireEnds` で端を並べた線 */
export type MapClassArgs = MapFlowArgs & {
  classes: MapClassNode[];
  ends: MapClassEnd[];
  /** 種類のラベルを省略したクラスの ID */
  truncated?: readonly string[] | undefined;
};

/** クラスの種類のラベル。省略したラベルは、全文のツールチップの持ち主にする */
const classAnnotation = ({
  node,
  truncated,
  tips,
}: {
  node: MapClassNode;
  truncated: boolean;
  tips: TipList;
}): string => {
  if (node.annotation === undefined) return "";
  const text = `«${node.annotation}»`;
  if (!truncated)
    return `<span class="map-class-annotation">${escapeHtml(text)}</span>`;
  const owner = `annotation:${node.id}`;
  const id = tips.add({ kind: "hint", label: text, hint: text, owner });
  return `<span class="map-class-annotation is-truncated" tabindex="0" aria-describedby="${id}" data-tip-owner="${escapeHtml(owner)}" data-tip-full>${escapeHtml(text)}</span>`;
};

/** 部品『mapのクラス図』の HTML。クラスのノードに注釈・メンバーの区画・開閉のボタンを入れ、関係の端の形・多重度・ラベルを重ねる */
export const renderMapClassDiagram = ({
  id: idArg,
  layout,
  classes,
  notes: notesArg,
  collapsed,
  annotations,
  hints,
  shapes: shapesArg,
  lines: linesArg,
  ends: endsArg,
  truncated,
  terms,
  kinds,
  wireLines,
  links,
  colors,
  entered,
  selected,
  focus,
  packets,
  dragging,
  collapsedTag,
  nodeParts: nodePartsArg,
  keep,
  changes,
  styles,
  packetStyle,
}: MapClassArgs): MapPart => {
  const id = idArg ?? DEFAULT_MAP_ID;
  const shown = new Set(
    layout.nodes.filter((node) => !node.faded).map((node) => node.id),
  );
  const nodeParts: Record<string, MapNodePart> = {};
  for (const [index, node] of classes.entries()) {
    if (!shown.has(node.id)) continue;
    const memberNotes = <T>(
      source: Record<string, T> | undefined,
    ): Record<string, T> =>
      Object.fromEntries(
        Object.entries(source ?? {}).flatMap(([key, value]) =>
          key.startsWith(`${node.id}.`)
            ? [[key.slice(node.id.length + 1), value]]
            : [],
        ),
      );
    const part = renderMapClassMembers({
      node,
      notes: memberNotes(notesArg),
      collapsed: collapsed.includes(node.id),
      annotations: memberNotes(annotations),
      ownerPrefix: noteOwnerPrefix(idArg),
      hints,
      id: `${id}-class-${String(index)}`,
    });
    const annotationTips = createTips(
      `${id}-class-${String(index)}-annotation`,
    );
    const annotation = classAnnotation({
      node,
      truncated: truncated?.includes(node.id) === true,
      tips: annotationTips,
    });
    nodeParts[node.id] = {
      head: `${annotation}${part.toggle}`,
      body: part.members,
      tips: `${annotationTips.html()}${part.tips}`,
      nameRow: {
        height: node.head,
        lines: node.nameLines,
        variables: {
          "--map-name-width": `${String(node.nameWidth)}px`,
          "--map-annotation-max": `${String(MAP_CLASS.annotationMax)}px`,
        },
      },
    };
  }
  const classIds = new Set(classes.map((node) => node.id));
  const shapes: Record<string, MapStateShape> = { ...shapesArg };
  for (const node of layout.nodes)
    if (!classIds.has(node.id) && node.id.startsWith("note_"))
      shapes[node.id] = "note";
  // 関係の線は矢じりを持たず、`..` の関係は破線
  const lines = {
    ...linesArg,
    "---": { ...linesArg["---"], head: "none" as const },
    "-.->": {
      ...linesArg["-.->"],
      dash: "dashed" as const,
      head: "none" as const,
    },
  };
  // メンバーの説明はクラスの中のボタンに出し、クラスのマーカーには出さない
  const notes = Object.fromEntries(
    Object.entries(notesArg ?? {}).filter(([key]) => !key.includes(".")),
  );
  // 関係のラベルは線の中ほどに描くため、構成図の部品には渡さない
  const labels: Record<string, string> = {};
  const wires = layout.wires.map((wire) => {
    if (wire.label === undefined || wire.merged !== undefined) return wire;
    labels[wire.id] = wire.label;
    return { ...wire, label: undefined };
  });
  const flow = renderMapFlow({
    id: idArg,
    collapsed,
    annotations,
    hints,
    terms,
    kinds,
    wireLines,
    links,
    colors,
    entered,
    selected,
    focus,
    packets,
    dragging,
    collapsedTag,
    keep,
    changes,
    styles,
    packetStyle,
    layout: { ...layout, wires },
    notes,
    lines,
    nodeParts,
    shapes,
  });
  const kept = keptOf({
    id: idArg,
    layout,
    notes: notesArg,
    collapsed,
    annotations,
    hints,
    shapes: shapesArg,
    lines: linesArg,
    terms,
    kinds,
    wireLines,
    links,
    colors,
    entered,
    selected,
    focus,
    packets,
    dragging,
    collapsedTag,
    nodeParts: nodePartsArg,
    keep,
    changes,
    styles,
    packetStyle,
  });
  const dim = new Set(
    kept === undefined
      ? []
      : layout.wires
          .filter((wire) => !kept.wires.has(wire.id))
          .map((wire) => wire.id),
  );
  const ends = renderMapClassEnds({
    layout,
    ends: endsArg,
    labels,
    dim,
  });
  return { html: `${flow.html}${ends}`, tips: flow.tips };
};

/** アーキテクチャ図の線の辺の指定（部品が引く値。`fromGroup`・`toGroup` は group の枠の辺を端にする） */
export type MapArchEdge = {
  id: string;
  from: string;
  fromSide: MapSide;
  fromGroup: boolean;
  to: string;
  toSide: MapSide;
  toGroup: boolean;
};

/** ノードの辺 */
type MapSide = "top" | "right" | "bottom" | "left";

/** 部品『mapのアーキテクチャ図』の寸法（px） */
export const MAP_ARCH = {
  /** junction の点の一辺 */
  junction: 16,
  /** 線の端の、辺から外へ出す長さ */
  endOut: 16,
} as const;

/** 矩形の辺の中ほどの点と、辺から外へ出た点 */
const sideAnchor = ({
  rect,
  side,
}: {
  rect: { x: number; y: number; w: number; h: number };
  side: MapSide;
}): { at: Point; out: Point } => {
  const { x, y, w, h } = rect;
  const at: Point = {
    top: [x + w / 2, y] satisfies Point,
    right: [x + w, y + h / 2] satisfies Point,
    bottom: [x + w / 2, y + h] satisfies Point,
    left: [x, y + h / 2] satisfies Point,
  }[side];
  const out: Point = {
    top: [at[0], at[1] - MAP_ARCH.endOut] satisfies Point,
    right: [at[0] + MAP_ARCH.endOut, at[1]] satisfies Point,
    bottom: [at[0], at[1] + MAP_ARCH.endOut] satisfies Point,
    left: [at[0] - MAP_ARCH.endOut, at[1]] satisfies Point,
  }[side];
  return { at, out };
};

/** 辺から外へ出た 2 点を直角につなぐ点（左右どうしは中ほどの縦、上下どうしは中ほどの横、組なら 1 回だけ折れる） */
const elbow = ({
  a,
  b,
}: {
  a: { out: Point; side: MapSide; rect: Rect };
  b: { out: Point; side: MapSide; rect: Rect };
}): Point[] => {
  const horizontal = (side: MapSide) => side === "left" || side === "right";
  const [ax, ay] = a.out;
  const [bx, by] = b.out;
  if (ax === bx || ay === by) return [];
  if (horizontal(a.side) && horizontal(b.side)) {
    const mx = (ax + bx) / 2;
    return [
      [mx, ay],
      [mx, by],
    ];
  }
  if (!horizontal(a.side) && !horizontal(b.side)) {
    const my = (ay + by) / 2;
    return [
      [ax, my],
      [bx, my],
    ];
  }
  // 左右と上下の組は、折れる点の 2 つの候補のうち、両端の矩形の中を通らない方にする
  const candidates: Point[] = horizontal(a.side)
    ? [
        [bx, ay],
        [ax, by],
      ]
    : [
        [ax, by],
        [bx, ay],
      ];
  const clear = (corner: Point) =>
    [a.rect, b.rect].every(
      (rect) =>
        !segmentInside({ segment: [a.out, corner], rect }) &&
        !segmentInside({ segment: [corner, b.out], rect }),
    );
  return [candidates.find(clear) ?? (defined(candidates[0]) satisfies Point)];
};

/** 縦か横の区間が、矩形の内側（辺を除く）を通るか */
const segmentInside = ({
  segment: [p, q],
  rect,
}: {
  segment: [Point, Point];
  rect: Rect;
}): boolean => {
  const [left, right] = [Math.min(p[0], q[0]), Math.max(p[0], q[0])];
  const [top, bottom] = [Math.min(p[1], q[1]), Math.max(p[1], q[1])];
  return (
    left < rect.x + rect.w &&
    right > rect.x &&
    top < rect.y + rect.h &&
    bottom > rect.y
  );
};

/** 矩形 */
type Rect = { x: number; y: number; w: number; h: number };

/** 線の元と先の辺と、group の枠を端にするか（補足の `ends` を Mermaid の辺の指定より優先する）。元の線が無ければ `undefined` */
const archWireSides = ({
  wire,
  args,
}: {
  wire: MapLayout["wires"][number];
  args: {
    edges: MapArchEdge[];
    ends?: Record<string, { from?: MapSide; to?: MapSide }> | undefined;
  };
}):
  | {
      from: { side: MapSide; group: boolean };
      to: { side: MapSide; group: boolean };
    }
  | undefined => {
  const original = wire.merged?.[0] ?? { from: wire.from, to: wire.to };
  const edge = args.edges.find(
    (item) =>
      (item.from === original.from && item.to === original.to) ||
      (item.from === original.to && item.to === original.from),
  );
  if (!edge) return undefined;
  const override = args.ends?.[edge.id];
  const head = {
    side: override?.from ?? edge.fromSide,
    group: edge.fromGroup,
  };
  const tail = { side: override?.to ?? edge.toSide, group: edge.toGroup };
  return edge.from === original.from
    ? { from: head, to: tail }
    : { from: tail, to: head };
};

/** アーキテクチャ図の線を、指定の辺の中ほどから外へ出た 2 点を直角につなぐ経路に引き直す */
export const rewireMapArchitecture = ({
  layout,
  edges,
  ends,
}: {
  layout: MapLayout;
  edges: MapArchEdge[];
  collapsed: string[];
  ends?: Record<string, { from?: MapSide; to?: MapSide }> | undefined;
}): MapLayout["wires"] => {
  const rectOf = ({ id, group }: { id: string; group: boolean }) => {
    const node = layout.nodes.find((item) => item.id === id);
    if (node) {
      const owner = group ? node.ancestors[0] : undefined;
      return (
        layout.groups.find((item) => item.id === owner) ??
        (node satisfies { x: number; y: number; w: number; h: number })
      );
    }
    return layout.groups.find((item) => item.id === id);
  };
  return layout.wires.map((wire) => {
    const sides = archWireSides({ wire, args: { edges, ends } });
    if (!sides) return wire;
    const fromRect = rectOf({ id: wire.from, group: sides.from.group });
    const toRect = rectOf({ id: wire.to, group: sides.to.group });
    if (!fromRect || !toRect) return wire;
    const a = sideAnchor({ rect: fromRect, side: sides.from.side });
    const b = sideAnchor({ rect: toRect, side: sides.to.side });
    return {
      ...wire,
      points: [
        a.at,
        a.out,
        ...elbow({
          a: { out: a.out, side: sides.from.side, rect: fromRect },
          b: { out: b.out, side: sides.to.side, rect: toRect },
        }),
        b.out,
        b.at,
      ],
    };
  });
};

/** アイコンの名前の svg。まとめていないアイコンは読み込む場所を配置する（名前が無ければ空） */
const archIconHtml = (name: string | undefined): string => {
  if (name === undefined) return "";
  const node = bundledIconNode(name);
  return node
    ? iconNodeSvg(node)
    : `<span class="mdmark-map-icon" data-icon="${escapeHtml(name)}" aria-hidden="true"></span>`;
};

/** 部品『mapのアーキテクチャ図』の引数。`layout` の線は rewireMapArchitecture で引き直した線 */
export type MapArchArgs = MapFlowArgs & {
  /** group の ID ごとの Lucide のアイコンの名前 */
  groupIcons: Record<string, string>;
  junctions: string[];
  /** 線の ID ごとの矢じり（線の点の並びの向きで、`end` は終点） */
  heads: Record<string, "none" | "end" | "start" | "both">;
};

/** 部品『mapのアーキテクチャ図』の HTML。group のタイトルにアイコンを、junction を点にし、線の矢じりを `heads` のとおりに描く */
export const renderMapArchitecture = ({
  shapes: shapesArg,
  junctions,
  lines: linesArg,
  wireLines: wireLinesArg,
  layout,
  heads,
  groupIcons,
  terms,
  kinds,
  notes,
  annotations,
  hints,
  links,
  colors,
  collapsed,
  entered,
  selected,
  focus,
  packets,
  dragging,
  id: idArg,
  collapsedTag,
  nodeParts,
  keep,
  changes,
  styles,
  packetStyle,
}: MapArchArgs): MapPart => {
  const shapes: Record<string, MapStateShape> = { ...shapesArg };
  for (const id of junctions) shapes[id] = "junction";
  const lines = {
    ...linesArg,
    "mdmark-arch-plain": { ...linesArg["---"], head: "none" as const },
    "mdmark-arch-head": {
      ...linesArg["-->"],
      head: linesArg["-->"]?.head ?? ("filled" as const),
    },
  };
  const wireLines: Record<string, string> = { ...wireLinesArg };
  const wires = layout.wires.map((wire) => {
    const head = heads[wire.id] ?? "none";
    wireLines[wire.id] ??=
      head === "none" ? "mdmark-arch-plain" : "mdmark-arch-head";
    return {
      ...wire,
      both: head === "both",
      // 始点の側だけに矢じりを持つ線は、点の並びを逆にして終点の矢じりで描く
      points: head === "start" ? [...wire.points].reverse() : wire.points,
    };
  });
  const flow = renderMapFlow({
    terms,
    kinds,
    notes,
    annotations,
    hints,
    links,
    colors,
    collapsed,
    entered,
    selected,
    focus,
    packets,
    dragging,
    id: idArg,
    collapsedTag,
    nodeParts,
    keep,
    changes,
    styles,
    packetStyle,
    layout: { ...layout, wires },
    lines,
    wireLines,
    shapes,
  });
  let html = flow.html;
  for (const [id, icon] of Object.entries(groupIcons)) {
    const svg = archIconHtml(icon);
    if (svg === "") continue;
    html = html.replace(
      new RegExp(
        `(data-group="${regExpValue(id)}"[^>]*>(?:<div class="map-group-bar"[^>]*></div>)?<div class="map-group-head[^"]*"[^>]*><button class="map-disclosure"[\\s\\S]*?</button>)`,
        "g",
      ),
      `$1<span class="map-group-icon">${svg}</span>`,
    );
  }
  return { html, tips: flow.tips };
};

/** 閉じたグループのノードの大きさの見積もり（開閉のボタン・タイトル・「{数} 件」の 2 行が収まる大きさ） */
export const mapClosedGroupSize = (
  title: string,
): { w: number; h: number } => ({
  w: Math.min(360, Math.max(160, title.length * 14 + 72)),
  h: 76,
});

/** C4 図の境界のタイトル（名前の後ろに種類） */
export const mapC4BoundaryTitle = ({
  title,
  kind,
}: {
  title: string;
  kind: keyof typeof C4_BOUNDARY_NAMES;
}): string => `${title}${C4_BOUNDARY_NAMES[kind]}`;

/** 境界の種類ごとの、タイトルの後ろの文字 */
const C4_BOUNDARY_NAMES = {
  enterprise: "［Enterprise］",
  system: "［Software System］",
  container: "［Container］",
  boundary: "",
  deployment: "",
} as const;

/** 部品『mapのC4図』の引数 */
export type MapC4Args = MapFlowArgs & {
  /** 要素の ID ごとの説明 */
  descriptions: Record<string, string>;
  /** 境界の ID ごとの種類 */
  boundaries: Record<string, keyof typeof C4_BOUNDARY_NAMES>;
  /** 外部の要素（`_Ext`）の ID。灰色の面で描く */
  externals: string[];
  /** 矢じりを線の元の側に描く線の ID（`Rel_U`・`Rel_Back`） */
  reversed: string[];
};

/** 部品『mapのC4図』の HTML。要素の名前の下に説明を入れ、境界を破線の枠にしてタイトルの後ろに種類を付ける */
export const renderMapC4Diagram = ({
  terms,
  id: idArg,
  descriptions,
  reversed: reversedArg,
  layout: layoutArg,
  boundaries,
  externals,
  kinds,
  lines,
  wireLines,
  notes,
  annotations,
  hints,
  links,
  colors,
  collapsed,
  entered,
  selected,
  focus,
  packets,
  dragging,
  collapsedTag,
  shapes,
  keep,
  changes,
  styles,
  packetStyle,
}: MapC4Args): MapPart => {
  // 説明の中の用語は、名前と同じ下線とツールチップにする
  const marker = termMarker({
    terms,
    id: `${idArg ?? DEFAULT_MAP_ID}-c4`,
  });
  const nodeParts: Record<string, MapNodePart> = {};
  for (const [id, text] of Object.entries(descriptions)) {
    if (text === "") continue;
    nodeParts[id] = {
      head: "",
      body: `<p class="map-c4-description">${marker.render(text)}</p>`,
      tips: "",
    };
  }
  const reversed = new Set(reversedArg);
  const layout = {
    ...layoutArg,
    groups: layoutArg.groups.map((group) => ({
      ...group,
      title: mapC4BoundaryTitle({
        title: group.title,
        kind: boundaries[group.id] ?? "boundary",
      }),
    })),
    // 矢じりを元の側に描く線は、点の並びを逆にして終点の矢じりで描く
    wires: layoutArg.wires.map((wire) =>
      reversed.has(wire.id)
        ? { ...wire, points: [...wire.points].reverse() }
        : wire,
    ),
  };
  const flow = renderMapFlow({
    terms,
    id: idArg,
    kinds,
    lines,
    wireLines,
    notes,
    annotations,
    hints,
    links,
    colors,
    collapsed,
    entered,
    selected,
    focus,
    packets,
    dragging,
    collapsedTag,
    shapes,
    keep,
    changes,
    styles,
    packetStyle,
    layout,
    nodeParts,
  });
  let html = flow.html;
  for (const [id, kind] of Object.entries(boundaries))
    html = html.replace(
      new RegExp(`class="(map-group[^"]*)"( data-group="${regExpValue(id)}")`),
      `class="$1 ${kind === "deployment" ? "map-c4-deployment" : "map-c4-boundary"}"$2`,
    );
  for (const id of externals)
    html = addClass({
      html,
      target: {
        attribute: "data-node",
        id,
        name: "map-c4-external",
      },
    });
  return { html, tips: `${flow.tips}${marker.tips.html()}` };
};

/** 部品『mapのマインドマップ』の引数。項目は `stateKey` で指す */
export type MapMindmapArgs = {
  mindmap: Mindmap;
  tree: MindmapLayout;
  /** 補足の `layout` の `color` を持つ項目（その色の面も付ける） */
  filled: ReadonlySet<string>;
  collapsed: string[];
  selected: string | undefined;
  focus: { nodes: string[] } | undefined;
  notes: Record<string, string>;
  annotations: Record<string, DiagramAnnotation[]>;
  hints?: boolean | undefined;
  id: string;
  terms?: Record<string, string> | undefined;
  /** `tree` を求めた配置 */
  arrange: MapMindmapArrange;
};

/** 描くときに繰り返し引く値 */
type MindmapContext = {
  args: MapMindmapArgs;
  byKey: Map<string, MindmapItem>;
  /** 薄くせずに残す項目（選択と案内の強調が無ければ undefined） */
  kept: Set<string> | undefined;
  marker: TermMarker;
  tips: TipList;
  ownerPrefix: string;
};

/** 根から項目までの項目（両端を含む） */
const mindmapPath = ({
  mindmap,
  item,
}: {
  mindmap: Mindmap;
  item: MindmapItem;
}): MindmapItem[] => {
  const path: MindmapItem[] = [];
  let at: MindmapItem | undefined = item;
  while (at) {
    path.unshift(at);
    at = at.parent === undefined ? undefined : mindmap.items[at.parent];
  }
  return path;
};

/** 項目の子孫 */
const mindmapDescendants = ({
  mindmap,
  item,
}: {
  mindmap: Mindmap;
  item: MindmapItem;
}): MindmapItem[] =>
  item.children.flatMap((order) => {
    const child = mindmap.items[order];
    return child
      ? [child, ...mindmapDescendants({ mindmap, item: child })]
      : [];
  });

/** 選んだ項目の道筋と子孫、無ければ案内で強調する項目と道筋。どちらも無ければ undefined */
const mindmapKept = ({
  args,
  byKey,
}: {
  args: MapMindmapArgs;
  byKey: Map<string, MindmapItem>;
}): Set<string> | undefined => {
  const selected =
    args.selected === undefined ? undefined : byKey.get(args.selected);
  if (selected) {
    return new Set(
      [
        ...mindmapPath({ mindmap: args.mindmap, item: selected }),
        ...mindmapDescendants({ mindmap: args.mindmap, item: selected }),
      ].map((item) => item.stateKey),
    );
  }
  const focused = (args.focus?.nodes ?? []).flatMap((key) => {
    const item = byKey.get(key);
    return item ? mindmapPath({ mindmap: args.mindmap, item }) : [];
  });
  return focused.length === 0
    ? undefined
    : new Set(focused.map((item) => item.stateKey));
};

/** 薄くする項目と線の class（残す項目の外なら付ける） */
const mindmapDim = ({
  context,
  key,
}: {
  context: MindmapContext;
  key: string;
}): string =>
  context.kept !== undefined && !context.kept.has(key) ? " map-dim" : "";

/** 説明か注記を持つ項目の説明のマーカー。`hints` がオフなら空 */
const mindmapInfo = ({
  context,
  item,
}: {
  context: MindmapContext;
  item: MindmapItem;
}): string => {
  const { args, tips, ownerPrefix } = context;
  const hint = args.notes[item.stateKey];
  const notes = args.annotations[item.stateKey];
  const described = hint !== undefined && hint !== "";
  const annotated = (notes?.length ?? 0) > 0;
  if (args.hints === false || !(described || annotated)) return "";
  const owner = `node:${item.stateKey}`;
  const id = tips.add({
    kind: "hint",
    label: item.label,
    hint,
    owner,
    annotations: notes,
  });
  const ownerId = annotated
    ? ` id="${escapeHtml(noteOwnerId({ prefix: ownerPrefix, elementId: item.stateKey }))}"`
    : "";
  return `<button class="mdmark-diagram-info" type="button"${ownerId} aria-label="${escapeHtml(infoLabel({ name: item.label, described, annotated }))}" aria-describedby="${id}" data-tip-owner="${escapeHtml(owner)}">${iconSvg("info")}</button>`;
};

/** 項目の押せる要素。`hints` がオフで注記を持てば、持ち主の `id` を付ける */
const mindmapHit = ({
  context,
  item,
}: {
  context: MindmapContext;
  item: MindmapItem;
}): string => {
  const { args, ownerPrefix } = context;
  const selected = args.selected === item.stateKey;
  const ownerId =
    args.hints === false && (args.annotations[item.stateKey]?.length ?? 0) > 0
      ? ` id="${escapeHtml(noteOwnerId({ prefix: ownerPrefix, elementId: item.stateKey }))}"`
      : "";
  return `<span class="mdmark-diagram-node-hit" role="button" tabindex="0" aria-roledescription="項目"${ownerId} aria-keyshortcuts="Enter Space" aria-label="${escapeHtml(selectableName({ name: toSingleLineLabel(item.label), selected }))}"></span>`;
};

/** 項目の色と位置の style */
const mindmapStyle = ({
  context,
  placed,
}: {
  context: MindmapContext;
  placed: MindmapPlacement;
}): string => {
  const color = colorVar({ name: placed.color });
  const fill = context.args.filled.has(placed.stateKey)
    ? colorVar({ name: placed.color, tone: "bg" })
    : undefined;
  return [
    `left:${String(placed.x)}px`,
    `top:${String(placed.y)}px`,
    `width:${String(placed.width)}px`,
    `min-height:${String(placed.height)}px`,
    color === undefined ? "" : `--map-mindmap-color:${color}`,
    fill === undefined ? "" : `--map-mindmap-fill:${fill}`,
  ]
    .filter((item) => item !== "")
    .join(";");
};

/** 子を持つ項目の、押せる要素の次（名前の前）に配置する開閉のボタン */
const mindmapToggle = ({
  context,
  item,
  placed,
}: {
  context: MindmapContext;
  item: MindmapItem;
  placed: MindmapPlacement;
}): string => {
  if (!placed.hasChildren) return "";
  const closed = context.args.collapsed.includes(item.stateKey);
  const name = toSingleLineLabel(item.label);
  const label = closed
    ? `${name}の子孫 ${String(placed.descendants)} 件を開く`
    : `${name}の子孫を閉じる`;
  return `<button class="map-mindmap-toggle" type="button" data-mindmap-toggle="${escapeHtml(item.stateKey)}" aria-expanded="${closed ? "false" : "true"}" aria-label="${escapeHtml(label)}">${iconSvg(closed ? "chevron-right" : "chevron-down")}</button>`;
};

/** 閉じた項目の子孫の項目の数のバッジ */
const mindmapCount = ({
  context,
  item,
  placed,
}: {
  context: MindmapContext;
  item: MindmapItem;
  placed: MindmapPlacement;
}): string =>
  placed.hasChildren && context.args.collapsed.includes(item.stateKey)
    ? `<span class="map-mindmap-count" aria-hidden="true">${String(placed.descendants)}</span>`
    : "";

/** 項目 1 つ。項目の `div` はフォーカスを受けず、全体を覆う押せる要素を先頭に入れ、開閉のボタン・名前・説明のマーカーをその兄弟にする */
const renderMindmapItem = ({
  context,
  placed,
}: {
  context: MindmapContext;
  placed: MindmapPlacement;
}): string => {
  const item = context.byKey.get(placed.stateKey);
  if (!item) return "";
  const { args } = context;
  const selected = args.selected === item.stateKey;
  const classes = [
    "mdmark-diagram-node",
    "map-mindmap-item",
    placed.side === "root" ? "map-mindmap-root" : "",
    args.filled.has(item.stateKey) ? "map-mindmap-filled" : "",
    placed.hasChildren ? "map-mindmap-has-toggle" : "",
  ]
    .filter((name) => name !== "")
    .join(" ");
  return `<div class="${classes}${mindmapDim({ context, key: item.stateKey })}" data-node="${escapeHtml(item.stateKey)}" data-shape="${item.shape}" data-side="${placed.side}"${selected ? " data-selected" : ""} style="${mindmapStyle({ context, placed })}">${mindmapHit({ context, item })}${mindmapToggle({ context, item, placed })}<span class="mdmark-diagram-node-name">${context.marker.render(item.label)}</span>${mindmapInfo({ context, item })}${mindmapCount({ context, item, placed })}</div>`;
};

/** 部品『mapのマインドマップ』の HTML。項目・項目の中の開閉のボタン・枝の曲線を描く */
export const renderMapMindmap = ({
  tree,
  mindmap,
  terms,
  id,
  arrange,
  filled,
  collapsed,
  selected,
  focus,
  notes,
  annotations,
  hints,
}: MapMindmapArgs): MapPart => {
  const byKey = new Map(mindmap.items.map((item) => [item.stateKey, item]));
  const context: MindmapContext = {
    args: {
      tree,
      mindmap,
      terms,
      id,
      arrange,
      filled,
      collapsed,
      selected,
      focus,
      notes,
      annotations,
      hints,
    },
    byKey,
    kept: mindmapKept({
      args: {
        tree,
        mindmap,
        terms,
        id,
        arrange,
        filled,
        collapsed,
        selected,
        focus,
        notes,
        annotations,
        hints,
      },
      byKey,
    }),
    marker: termMarker({ terms, id }),
    tips: createTips(`${id}-mindmap`),
    ownerPrefix: noteOwnerPrefix(id),
  };
  const branches = tree.curves
    .map(
      (curve) =>
        `<path class="map-mindmap-branch${mindmapDim({ context, key: curve.to })}" data-branch="${escapeHtml(`${curve.from}->${curve.to}`)}" aria-hidden="true" d="${curve.d}"${curve.color === undefined ? "" : ` style="--map-mindmap-color:${String(colorVar({ name: curve.color }))}"`}></path>`,
    )
    .join("");
  const items = tree.items
    .map((placed) => renderMindmapItem({ context, placed }))
    .join("");
  const html = `<svg class="mdmark-diagram-wires map-mindmap-branches" data-arrange="${arrange}" width="${String(tree.width)}" height="${String(tree.height)}" aria-hidden="true">${branches}</svg>${items}`;
  return {
    html,
    tips: `${markTipTerms({ tips: context.tips.html(), terms })}${context.marker.tips.html()}`,
  };
};

/** 部品『mapの軸と格子の配置の図』の引数。項目は `stateKey` で指す */
export type MapAxisGridArgs = {
  grid: AxisGrid;
  layout: AxisGridLayout;
  /** 補足の `layout` の `color` を持つ項目（色の名前の面と縁で描く） */
  filled: ReadonlySet<string>;
  colors: Record<string, string>;
  collapsed: string[];
  entered: string | undefined;
  selected: AxisGridSelection | undefined;
  /** ブロック図で 2 つ目に選んだブロックか入れ子のブロック（2 つの選択はその 2 つと間の線を残す） */
  pair?: string | undefined;
  /** 案内か再生で強調する項目と、Git グラフの案内で強調するブランチ名 */
  focus: { nodes: string[]; branches?: string[] | undefined } | undefined;
  notes: Record<string, string>;
  annotations: Record<string, DiagramAnnotation[]>;
  /** Git グラフのブランチ名ごとの説明と注記（commit の `stateKey` と同じ文字のブランチ名があるため、`notes`・`annotations` と分ける） */
  branches?:
    | Record<
        string,
        { note: string | undefined; annotations: DiagramAnnotation[] }
      >
    | undefined;
  hints?: boolean | undefined;
  id: string;
  terms?: Record<string, string> | undefined;
  /** 省略した文字（描いて測った結果）。全文のツールチップを付ける */
  truncated?: readonly AxisGridText[] | undefined;
};

/** 軸と格子の配置の図の、収まらなければ省略する文字。`key` はブランチ名・commit・section か入れ子のブロックの `stateKey` */
export type AxisGridText = {
  kind: "branch" | "tag" | "frame" | "collapsed";
  key: string;
};

/** 閉じた section・入れ子のブロックの中身の種類の名前 */
const AXIS_GRID_UNITS = {
  gantt: "タスク",
  timeline: "期間",
  gitGraph: "commit",
  journey: "タスク",
  block: "ブロック",
} as const satisfies Record<AxisGrid["kind"], string>;

/** 描くときに繰り返し引く値 */
type AxisGridContext = {
  args: MapAxisGridArgs;
  byKey: Map<string, AxisGridItem>;
  sections: Map<string, AxisGridSection>;
  /** 薄くせずに残す項目（選択と案内の強調が無ければ undefined） */
  kept: Set<string> | undefined;
  marker: TermMarker;
  tips: TipList;
  ownerPrefix: string;
};

/** Git グラフの commit から、親をたどった全ての祖先（自分を含む） */
const axisGridAncestors = ({
  grid,
  key,
}: {
  grid: AxisGrid;
  key: string;
}): string[] => {
  const kept = new Set<string>();
  const walk = (at: string) => {
    if (kept.has(at)) return;
    kept.add(at);
    for (const link of grid.links) if (link.to === at) walk(link.from);
  };
  walk(key);
  return [...kept];
};

/** 選んだ項目と種類ごとのつながりの項目 */
const axisGridItemKept = ({
  grid,
  key,
}: {
  grid: AxisGrid;
  key: string;
}): string[] => {
  const item = grid.items.find((entry) => entry.stateKey === key);
  if (!item) return [key];
  switch (grid.kind) {
    case "gitGraph":
      return axisGridAncestors({ grid, key });
    case "timeline": {
      const period = grid.items.find((entry) => entry.order === item.parent);
      const events = grid.items.filter((entry) => entry.parent === item.order);
      return [
        key,
        ...(period ? [period.stateKey] : []),
        ...events.map((entry) => entry.stateKey),
      ];
    }
    case "journey":
      return [key];
    case "block":
    case "gantt":
      return [
        key,
        ...grid.links.flatMap((link) =>
          link.from === key ? [link.to] : link.to === key ? [link.from] : [],
        ),
      ];
  }
};

/** Git グラフのブランチの commit と、merge と cherry-pick でそのブランチへ入った commit */
const axisGridBranchKept = ({
  grid,
  branch,
}: {
  grid: AxisGrid;
  branch: string;
}): string[] => {
  const own = gitBranchCommits({ grid, branch });
  const keys = new Set(own.map((item) => item.stateKey));
  const brought = grid.links.flatMap((link) =>
    (link.kind === "merge" || link.kind === "cherryPick") && keys.has(link.to)
      ? [link.from]
      : [],
  );
  return [...keys, ...brought];
};

/** ジャーニーの人を持つタスク */
const axisGridActorKept = ({
  grid,
  actor,
}: {
  grid: AxisGrid;
  actor: string;
}): string[] =>
  grid.items
    .filter(
      (item) =>
        item.detail.kind === "journey" && item.detail.actors.includes(actor),
    )
    .map((item) => item.stateKey);

/** 選んだものの種類ごとの、残す項目 */
const axisGridSelectionKept = ({
  args,
  selected,
}: {
  args: MapAxisGridArgs;
  selected: AxisGridSelection;
}): string[] => {
  if (selected.kind === "branch")
    return axisGridBranchKept({ grid: args.grid, branch: selected.key });
  if (selected.kind === "actor")
    return axisGridActorKept({ grid: args.grid, actor: selected.key });
  return args.pair === undefined
    ? axisGridItemKept({ grid: args.grid, key: selected.key })
    : [selected.key, args.pair];
};

/** 選んだもののつながり、無ければ案内と再生で強調する項目。どちらも無ければ undefined */
const axisGridKept = ({
  selected,
  focus,
  grid,
  layout,
  filled,
  colors,
  collapsed,
  entered,
  pair,
  notes,
  annotations,
  branches,
  hints,
  id,
  terms,
  truncated,
}: MapAxisGridArgs): Set<string> | undefined => {
  if (selected !== undefined)
    return new Set(
      axisGridSelectionKept({
        args: {
          selected,
          focus,
          grid,
          layout,
          filled,
          colors,
          collapsed,
          entered,
          pair,
          notes,
          annotations,
          branches,
          hints,
          id,
          terms,
          truncated,
        },
        selected,
      }),
    );
  const nodes = [
    ...(focus?.nodes ?? []),
    ...(focus?.branches ?? []).flatMap((branch) =>
      axisGridBranchKept({ grid, branch }),
    ),
  ];
  return nodes.length === 0 ? undefined : new Set(nodes);
};

/** 薄くする項目と線の class（残す項目の外なら付ける） */
const axisGridDim = ({
  context,
  keys,
}: {
  context: AxisGridContext;
  keys: string[];
}): string =>
  context.kept !== undefined && !keys.some((key) => context.kept?.has(key))
    ? " map-dim"
    : "";

/** 説明か注記を持つ要素の説明のマーカー。`hints` がオフなら空 */
const axisGridMarker = ({
  context,
  target,
}: {
  context: AxisGridContext;
  target: {
    /** ツールチップの持ち主の名前 */
    owner: string;
    /** 注記の持ち主の `id` を決める、補足のキー */
    elementId: string;
    label: string;
    hint: string | undefined;
    notes: DiagramAnnotation[] | undefined;
    /** 加える class（前に空白を付ける） */
    className?: string;
  };
}): string => {
  const { args, tips, ownerPrefix } = context;
  const { owner, elementId, label, hint, notes, className = "" } = target;
  const described = hint !== undefined && hint !== "";
  const annotated = (notes?.length ?? 0) > 0;
  if (args.hints === false || !(described || annotated)) return "";
  const id = tips.add({
    kind: "hint",
    label,
    hint,
    owner,
    annotations: notes,
  });
  const ownerId = annotated
    ? ` id="${escapeHtml(noteOwnerId({ prefix: ownerPrefix, elementId }))}"`
    : "";
  return `<button class="mdmark-diagram-info${className}" type="button"${ownerId} aria-label="${escapeHtml(infoLabel({ name: label, described, annotated }))}" aria-describedby="${id}" data-tip-owner="${escapeHtml(owner)}">${iconSvg("info")}</button>`;
};

/** 説明か注記を持つ項目の説明のマーカー。`hints` がオフなら空 */
const axisGridInfo = ({
  context,
  item,
}: {
  context: AxisGridContext;
  item: { stateKey: string; label: string };
}): string =>
  axisGridMarker({
    context,
    target: {
      owner: `node:${item.stateKey}`,
      elementId: item.stateKey,
      label: item.label,
      hint: context.args.notes[item.stateKey],
      notes: context.args.annotations[item.stateKey],
    },
  });

/** 省略する文字の要素の class と属性。省略した文字は、全文のツールチップの持ち主にする */
const axisGridText = ({
  context,
  text,
  button = false,
}: {
  context: AxisGridContext;
  text: AxisGridText & { label: string };
  /** 持ち主がボタンか（ボタンでない持ち主は `tabindex` を持つ） */
  button?: boolean;
}): { truncated: boolean; name: string; attributes: string } => {
  const { kind, key, label } = text;
  const base = ` data-axis-text="${kind}" data-axis-key="${escapeHtml(key)}"`;
  const truncated =
    context.args.truncated?.some(
      (entry) => entry.kind === kind && entry.key === key,
    ) === true;
  if (!truncated) return { truncated, name: "", attributes: base };
  const owner = `text:${kind}:${key}`;
  const id = context.tips.add({
    kind: "hint",
    label,
    hint: toSingleLineLabel(label),
    owner,
  });
  return {
    truncated,
    name: " is-truncated",
    attributes: `${base}${button ? "" : ' tabindex="0"'} aria-describedby="${id}" data-tip-owner="${escapeHtml(owner)}" data-tip-full`,
  };
};

/** 項目の名前（commit の名前は `id:` か `msg:`、どちらも無ければ `commit {番号}`） */
const axisGridName = (item: AxisGridItem): string => {
  if (item.label !== "") return item.label;
  if (item.id !== undefined) return toMultilineLabel(item.id);
  return `commit ${String(item.order)}`;
};

/** 項目の押せる要素。`hints` がオフで注記を持てば、持ち主の `id` を付ける */
const axisGridHit = ({
  context,
  item,
}: {
  context: AxisGridContext;
  item: { stateKey: string; name: string };
}): string => {
  const { args, ownerPrefix } = context;
  const selected =
    args.selected?.kind === "item" && args.selected.key === item.stateKey;
  const ownerId =
    args.hints === false && (args.annotations[item.stateKey]?.length ?? 0) > 0
      ? ` id="${escapeHtml(noteOwnerId({ prefix: ownerPrefix, elementId: item.stateKey }))}"`
      : "";
  return `<span class="mdmark-diagram-node-hit" role="button" tabindex="0" aria-roledescription="項目"${ownerId} aria-keyshortcuts="Enter Space" aria-label="${escapeHtml(selectableName({ name: toSingleLineLabel(item.name), selected }))}"></span>`;
};

/** 項目の位置と色の style */
const axisGridStyle = ({
  context,
  placed,
}: {
  context: AxisGridContext;
  placed: AxisGridPlacement;
}): string => {
  const own = context.args.colors[placed.stateKey];
  const color = colorVar({ name: own ?? placed.color });
  const fill = colorVar({ name: own ?? placed.color, tone: "bg" });
  // ブロック図の Mermaid の `style`・`classDef` の色（ID を持つ項目だけ）
  const item = context.args.grid.items.find(
    (one) => one.stateKey === placed.stateKey,
  );
  const paint = mermaidPaint({
    painted:
      item?.id === undefined
        ? undefined
        : context.args.grid.styles.nodes[item.id],
    changed: false,
  });
  return [
    `left:${String(placed.x)}px`,
    `top:${String(placed.y)}px`,
    `width:${String(placed.width)}px`,
    `height:${String(placed.height)}px`,
    color === undefined ? "" : `--map-axis-color:${color}`,
    fill === undefined ? "" : `--map-axis-fill:${fill}`,
    ...(
      [
        ["--map-node-fill", paint.fill],
        ["--map-node-stroke", paint.stroke],
        ["--map-node-text", paint.text],
      ] as const
    ).flatMap(([name, value]) => {
      const safe = safeCssColor(value);
      return safe === undefined ? [] : [`${name}: ${escapeHtml(safe)}`];
    }),
  ]
    .filter((entry) => entry !== "")
    .join(";");
};

/** 点数に合った表情の顔（1・2 は口を下げ、3 は横、4・5 は上げる） */
const axisGridFace = (score: number): string => {
  const mouth =
    score >= 4
      ? "M9 15 Q12 18 15 15"
      : score >= 3
        ? "M9 15.5 H15"
        : "M9 17 Q12 14 15 17";
  return `<svg class="map-axis-face" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="10" r="1.2"></circle><circle cx="15" cy="10" r="1.2"></circle><path d="${mouth}"></path></svg>`;
};

/** 閉じた section・入れ子のブロックの件数（「（{種類} {数} 件）」） */
const axisGridCount = ({
  kind,
  count,
}: {
  kind: AxisGrid["kind"];
  count: number;
}): string => `（${AXIS_GRID_UNITS[kind]} ${String(count)} 件）`;

/** 閉じた項目の、1 行目の名前と 2 行目の件数 */
const axisGridClosedName = ({
  context,
  section,
  count,
}: {
  context: AxisGridContext;
  section: AxisGridSection;
  count: string;
}): string => {
  const text = axisGridText({
    context,
    text: { kind: "collapsed", key: section.stateKey, label: section.label },
  });
  return `<span class="mdmark-diagram-node-name${text.name}"${text.attributes}>${escapeHtml(section.label)}</span><span class="map-axis-count">${escapeHtml(count)}</span>`;
};

/** 閉じた section・入れ子のブロックの項目 */
const renderAxisGridCollapsed = ({
  context,
  placed,
}: {
  context: AxisGridContext;
  placed: AxisGridPlacement;
}): string => {
  const section = context.sections.get(placed.stateKey);
  if (!section) return "";
  const { kind } = context.args.grid;
  const count = axisGridCount({
    kind,
    count: placed.count ?? section.members.length,
  });
  const members = section.members.flatMap((order) => {
    const item = context.args.grid.items[order - 1];
    return item ? [item.stateKey] : [];
  });
  const face =
    kind === "journey" ? axisGridFace(placedScore({ context, members })) : "";
  // ガントチャートの名前と件数は見出しの行に、ジャーニーの名前と件数はタスク名の場所に出す
  const inside =
    kind === "gantt" || kind === "journey"
      ? ""
      : axisGridClosedName({ context, section, count });
  const info =
    kind === "gantt"
      ? ""
      : axisGridInfo({
          context,
          item: { stateKey: placed.stateKey, label: section.label },
        });
  return `<div class="mdmark-diagram-node map-axis-item map-axis-collapsed${axisGridDim({ context, keys: [placed.stateKey, ...members] })}" data-node="${escapeHtml(placed.stateKey)}" data-shape="collapsed" data-kind="${kind}" style="${axisGridStyle({ context, placed })}">${axisGridHit({ context, item: { stateKey: placed.stateKey, name: `${section.label}${count}` } })}${face}${inside}${info}</div>`;
};

/** 閉じたジャーニーの section の点数の平均 */
const placedScore = ({
  context,
  members,
}: {
  context: AxisGridContext;
  members: string[];
}): number => {
  const scores = members.flatMap((key) => {
    const detail = context.byKey.get(key)?.detail;
    return detail?.kind === "journey" ? [detail.score] : [];
  });
  return scores.length === 0
    ? 3
    : scores.reduce((...[sum, score]) => sum + score, 0) / scores.length;
};

/** ガントチャートのタスクのタグの class */
const axisGridTags = (item: AxisGridItem): string =>
  item.detail.kind === "gantt"
    ? item.detail.tags.map((tag) => ` map-axis-${tag}`).join("")
    : "";

/** 項目 1 つ。項目の `div` はフォーカスを受けず、全体を覆う押せる要素を先頭に入れ、名前と説明のマーカーをその兄弟にする */
const renderAxisGridItem = ({
  context,
  placed,
}: {
  context: AxisGridContext;
  placed: AxisGridPlacement;
}): string => {
  if (placed.shape === "collapsed")
    return renderAxisGridCollapsed({ context, placed });
  const item = context.byKey.get(placed.stateKey);
  if (!item) return "";
  const { args } = context;
  const selected =
    args.selected?.kind === "item" && args.selected.key === item.stateKey;
  const name = axisGridName(item);
  const classes = [
    "mdmark-diagram-node",
    "map-axis-item",
    args.filled.has(item.stateKey) ? "map-axis-filled" : "",
  ]
    .filter((entry) => entry !== "")
    .join(" ");
  const face =
    item.detail.kind === "journey" ? axisGridFace(item.detail.score) : "";
  return `<div class="${classes}${axisGridTags(item)}${axisGridDim({ context, keys: [item.stateKey] })}" data-node="${escapeHtml(item.stateKey)}" data-shape="${item.shape}" data-kind="${args.grid.kind}"${selected ? " data-selected" : ""} style="${axisGridStyle({ context, placed })}">${axisGridHit({ context, item: { stateKey: item.stateKey, name } })}${face}<span class="mdmark-diagram-node-name"${["period", "event"].includes(item.shape) || item.detail.kind === "block" ? wrappedTextAttributes({ key: item.stateKey, text: name, lines: placed.lines }) : ""}>${context.marker.render(name)}</span>${axisGridInfo({ context, item: { stateKey: item.stateKey, label: name } })}</div>`;
};

/** section・入れ子のブロックの開閉と中へ入るボタン（中へ入った section には付けない） */
const renderAxisGridControls = ({
  context,
  section,
}: {
  context: AxisGridContext;
  section: AxisGridSection;
}): string => {
  if (context.args.entered === section.stateKey) return "";
  const closed = context.args.collapsed.includes(section.stateKey);
  const key = escapeHtml(section.stateKey);
  const label = closed ? `${section.label}を開く` : `${section.label}を閉じる`;
  const toggle = `<button class="map-axis-toggle" type="button" data-map-section-toggle="${key}" aria-expanded="${closed ? "false" : "true"}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${iconSvg(closed ? "chevron-right" : "chevron-down")}</button>`;
  const enterLabel = `${section.label}の中へ入る`;
  const enter = `<button class="map-axis-enter" type="button" data-map-section-enter="${key}" aria-label="${escapeHtml(enterLabel)}" title="${escapeHtml(enterLabel)}">${iconSvg("maximize-2")}</button>`;
  return `${toggle}${enter}`;
};

/** section の名前。ブロック図の入れ子のブロックは選ぶボタンにし、ガントチャートの閉じた section は後ろに件数を並べる */
const axisGridFrameTitle = ({
  context,
  section,
  collapsed,
}: {
  context: AxisGridContext;
  section: AxisGridSection;
  collapsed: boolean;
}): string => {
  const { kind } = context.args.grid;
  const label = escapeHtml(section.label);
  const text = axisGridText({
    context,
    text: { kind: "frame", key: section.stateKey, label: section.label },
    button: kind === "block",
  });
  if (kind !== "block") {
    const count =
      kind === "gantt" && collapsed
        ? `<span class="map-axis-count">${escapeHtml(axisGridCount({ kind, count: section.members.length }))}</span>`
        : "";
    return `<span class="map-axis-frame-title${text.name}"${text.attributes}>${label}</span>${count}`;
  }
  const { selected, pair } = context.args;
  const pressed =
    (selected?.kind === "item" && selected.key === section.stateKey) ||
    pair === section.stateKey;
  return `<button class="map-axis-frame-title map-axis-frame-select${text.name}" type="button" data-map-section-select="${escapeHtml(section.stateKey)}" aria-pressed="${String(pressed)}"${text.attributes}>${label}</button>`;
};

/** section の見出しの行・枠と入れ子のブロックの枠 */
const renderAxisGridFrame = ({
  context,
  frame,
}: {
  context: AxisGridContext;
  frame: AxisGridFrame;
}): string => {
  const section = context.sections.get(frame.key);
  if (!section) return "";
  const color = colorVar({ name: frame.color });
  const fill = colorVar({ name: frame.color, tone: "bg" });
  const style = [
    `left:${String(frame.x)}px`,
    `top:${String(frame.y)}px`,
    `width:${String(frame.width)}px`,
    `height:${String(frame.height)}px`,
    color === undefined ? "" : `--map-axis-color:${color}`,
    fill === undefined ? "" : `--map-axis-fill:${fill}`,
  ]
    .filter((entry) => entry !== "")
    .join(";");
  return `<div class="map-axis-frame" data-frame="${frame.kind}" data-section="${escapeHtml(frame.key)}"${frame.collapsed ? " data-collapsed" : ""} style="${style}"><div class="map-axis-frame-head${frame.titleLines > 0 ? " is-below" : ""}">${renderAxisGridControls({ context, section })}${axisGridFrameTitle({ context, section, collapsed: frame.collapsed })}${axisGridInfo({ context, item: { stateKey: section.stateKey, label: section.label } })}</div></div>`;
};

/** 枠を持たない閉じた入れ子のブロックの、項目の上に置く開閉と中へ入るボタン */
const renderAxisGridGrips = (context: AxisGridContext): string => {
  const framed = new Set(context.args.layout.frames.map((frame) => frame.key));
  return context.args.layout.items
    .filter(
      (placed) => placed.shape === "collapsed" && !framed.has(placed.stateKey),
    )
    .map((placed) => {
      const section = context.sections.get(placed.stateKey);
      if (!section) return "";
      return `<div class="map-axis-grip" style="left:${String(placed.x)}px;top:${String(placed.y - 30)}px">${renderAxisGridControls({ context, section })}</div>`;
    })
    .join("");
};

/** 軸の目盛り・タスク名・commit の下の文字と札・ブランチ名のボタン・ジャーニーのタスク名と人の丸 */
const renderAxisGridLabels = (context: AxisGridContext): string => {
  const { args } = context;
  const { grid, layout } = args;
  const ticks = layout.ticks
    .map((tick) =>
      grid.kind === "gantt"
        ? `<span class="map-axis-tick${tick.weekend ? " map-axis-weekend" : ""}" aria-hidden="true" style="left:${String(tick.x - 14)}px;top:${String(tick.y - 8)}px">${escapeHtml(String(Number(tick.value.slice(8))))}</span>`
        : `<span class="map-axis-score" aria-hidden="true" style="left:${String(tick.x)}px;top:${String(tick.y - 8)}px">${escapeHtml(tick.value)}</span>`,
    )
    .join("");
  const labels = layout.items.map((entry) => {
    if (entry.shape === "collapsed")
      return grid.kind === "journey"
        ? axisGridClosedTask({ context, placed: entry })
        : "";
    const item = context.byKey.get(entry.stateKey);
    return item ? axisGridLabel({ context, item, placed: entry }) : "";
  });
  return `${ticks}${labels.join("")}${renderAxisGridBranches(context)}`;
};

/** 閉じたジャーニーの section の、タスク名の場所の名前と件数 */
const axisGridClosedTask = ({
  context,
  placed,
}: {
  context: AxisGridContext;
  placed: AxisGridPlacement;
}): string => {
  const section = context.sections.get(placed.stateKey);
  if (!section) return "";
  const members = section.members.flatMap(
    (order) => context.args.grid.items[order - 1]?.stateKey ?? [],
  );
  const dim = axisGridDim({ context, keys: [placed.stateKey, ...members] });
  const count = axisGridCount({
    kind: "journey",
    count: placed.count ?? section.members.length,
  });
  return `<div class="map-axis-task map-axis-closed-task${dim}" style="${axisGridTaskStyle({ context, placed })}">${axisGridClosedName({ context, section, count })}</div>`;
};

/** ジャーニーのタスク名の場所（顔のマーカーの中央に合わせた、幅 `step` の下の行）の style */
const axisGridTaskStyle = ({
  context,
  placed,
}: {
  context: AxisGridContext;
  placed: AxisGridPlacement;
}): string =>
  `left:${String(placed.x + (placed.width - AXIS_GRID_LAYOUT.step) / 2)}px;top:${String(context.args.layout.baseline)}px`;

/** 項目 1 つの外に出す文字（ガントチャートのタスク名・commit の文字と札・ジャーニーのタスク名と人の丸） */
const axisGridLabel = ({
  context,
  item,
  placed,
}: {
  context: AxisGridContext;
  item: AxisGridItem;
  placed: AxisGridPlacement;
}): string => {
  const { grid, layout } = context.args;
  const dim = axisGridDim({ context, keys: [item.stateKey] });
  const detail = item.detail;
  if (detail.kind === "gantt")
    return `<span class="map-axis-name${dim}" aria-hidden="true" style="left:${String(layout.ticks.length === 0 ? 0 : 40)}px;top:${String(placed.y + placed.height / 2 - 9)}px">${escapeHtml(item.label)}</span>`;
  if (detail.kind === "gitGraph") {
    const caption = gitCaptionOf(item);
    const text =
      caption === ""
        ? ""
        : `<span class="map-axis-caption${dim}"${wrappedTextAttributes({ key: item.stateKey, text: caption, lines: placed.lines })} aria-hidden="true" style="left:${String(placed.x + placed.width / 2 - 44)}px;top:${String(placed.y + placed.height + 4)}px">${escapeHtml(caption)}</span>`;
    return `${text}${axisGridTag({ context, tag: { key: item.stateKey, label: detail.tag, dim }, placed })}`;
  }
  if (detail.kind === "journey") {
    const dots = detail.actors
      .map(
        (name) =>
          `<span class="map-axis-actor" data-actor="${String(grid.actors.indexOf(name) % 3)}" title="${escapeHtml(toSingleLineLabel(name))}"></span>`,
      )
      .join("");
    return `<span class="map-axis-task${dim}" aria-hidden="true" style="${axisGridTaskStyle({ context, placed })}"><span${wrappedTextAttributes({ key: item.stateKey, text: item.label, lines: placed.lines })}>${escapeHtml(item.label)}</span><span class="map-axis-actors">${dots}</span></span>`;
  }
  return "";
};

/** commit の上のタグの札（タグが無ければ空） */
const axisGridTag = ({
  context,
  tag,
  placed,
}: {
  context: AxisGridContext;
  tag: { key: string; label: string | undefined; dim: string };
  placed: AxisGridPlacement;
}): string => {
  const { key, label, dim } = tag;
  if (label === undefined) return "";
  const text = axisGridText({ context, text: { kind: "tag", key, label } });
  const hidden = text.truncated ? "" : ' aria-hidden="true"';
  return `<span class="map-axis-tag${text.name}${dim}"${text.attributes}${hidden} style="left:${String(placed.x + placed.width / 2 - 36)}px;top:${String(placed.y - 26)}px">${escapeHtml(label)}</span>`;
};

/** 選択か案内で残すブランチ名。選択も、案内で強調するブランチも無ければ undefined */
const axisGridKeptBranches = ({
  selected,
  focus,
}: Pick<MapAxisGridArgs, "selected" | "focus">): string[] | undefined => {
  if (selected !== undefined)
    return selected.kind === "branch" ? [selected.key] : undefined;
  return focus?.branches?.length ? focus.branches : undefined;
};

/** 説明のマーカーを出さない図で、注記を持つブランチ名のボタンに付ける `id` の属性（ほかは空） */
const axisGridBranchOwnerId = ({
  context,
  branch,
}: {
  context: AxisGridContext;
  branch: string;
}): string => {
  const { args, ownerPrefix } = context;
  return args.hints === false && args.branches?.[branch]?.annotations.length
    ? ` id="${escapeHtml(noteOwnerId({ prefix: ownerPrefix, elementId: branch }))}"`
    : "";
};

/** Git グラフの 1 つのブランチの、ブランチ名のボタンと、説明か注記を持つときの説明のマーカー */
const renderAxisGridBranch = ({
  context,
  lane,
  dim,
}: {
  context: AxisGridContext;
  lane: AxisGridLayout["lanes"][number];
  /** 強調しないブランチに加える class（前に空白を付ける。強調するブランチは空） */
  dim: string;
}): string => {
  const { selected, branches } = context.args;
  const pressed = selected?.kind === "branch" && selected.key === lane.key;
  const color = colorVar({ name: lane.color });
  const own = branches?.[lane.key];
  const text = axisGridText({
    context,
    text: { kind: "branch", key: lane.key, label: lane.key },
    button: true,
  });
  const info = axisGridMarker({
    context,
    target: {
      owner: `branch:${lane.key}`,
      elementId: lane.key,
      label: lane.key,
      hint: own?.note,
      notes: own?.annotations,
      className: dim,
    },
  });
  return `<div class="map-axis-branch-head" style="left:${String(AXIS_GRID_LAYOUT.margin)}px;top:${String(lane.y - 12)}px${color === undefined ? "" : `;--map-axis-color:${color}`}"><button class="map-axis-branch${text.name}${dim}" type="button"${axisGridBranchOwnerId({ context, branch: lane.key })} data-map-branch="${escapeHtml(lane.key)}" aria-pressed="${String(pressed)}"${text.attributes}>${escapeHtml(toSingleLineLabel(lane.key))}</button>${info}</div>`;
};

/** Git グラフのブランチ名のボタンと、説明か注記を持つブランチの説明のマーカー */
const renderAxisGridBranches = (context: AxisGridContext): string => {
  const kept = axisGridKeptBranches(context.args);
  return context.args.layout.lanes
    .filter((lane) => lane.kind === "branch")
    .map((lane) =>
      renderAxisGridBranch({
        context,
        lane,
        dim: kept === undefined || kept.includes(lane.key) ? "" : " map-dim",
      }),
    )
    .join("");
};

/** つながりの線・ブランチと人の線・今日の線・ガントチャートの土日の面（SVG） */
const renderAxisGridWires = (context: AxisGridContext): string => {
  const { layout } = context.args;
  const colored = (color: string | undefined) => {
    const value = colorVar({ name: color });
    return value === undefined ? "" : ` style="--map-axis-color:${value}"`;
  };
  const weekends = layout.ticks
    .filter((tick) => tick.weekend)
    .map(
      (tick) =>
        `<rect class="map-axis-weekend-face" x="${String(tick.x - AXIS_GRID_LAYOUT.day / 2)}" y="${String(tick.y + AXIS_GRID_LAYOUT.row / 2)}" width="${String(AXIS_GRID_LAYOUT.day)}" height="${String(Math.max(layout.height - tick.y - AXIS_GRID_LAYOUT.margin * 2, 0))}"></rect>`,
    )
    .join("");
  const lanes = layout.lanes
    .map(
      (lane) =>
        `<path class="map-axis-lane${axisGridDim({ context, keys: [...lane.members] })}" data-lane="${lane.kind}" d="${lane.d}"${colored(lane.color)}></path>`,
    )
    .join("");
  const wires = layout.links
    .map((wire) => {
      const arrow =
        wire.head && (wire.kind === "arrow" || wire.kind === "after")
          ? ` marker-end="url(#${context.args.id}-axis-arrow)"`
          : "";
      const dim =
        axisGridDim({ context, keys: [wire.from] }) !== "" ||
        axisGridDim({ context, keys: [wire.to] }) !== ""
          ? " map-dim"
          : "";
      return `<path class="map-axis-wire${dim}" data-wire="${wire.kind}" d="${wire.d}"${arrow}${colored(wire.color)}></path>`;
    })
    .join("");
  const today =
    layout.today === undefined
      ? ""
      : `<path class="map-axis-today" aria-hidden="true" d="M${String(layout.today)} ${String(layout.baseline)} V${String(layout.height - AXIS_GRID_LAYOUT.margin - AXIS_GRID_LAYOUT.row / 2)}"></path>`;
  const marker = `<defs><marker id="${context.args.id}-axis-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z"></path></marker></defs>`;
  return `<svg class="mdmark-diagram-wires map-axis-wires" width="${String(layout.width)}" height="${String(layout.height)}" aria-hidden="true">${marker}${weekends}${lanes}${wires}${today}</svg>`;
};

/** 前後の点と同じ直線の上にある点を除いた、折れる点と両端の並び */
const joinStraight = (points: Point[]): Point[] =>
  points.reduce<Point[]>((...[joined, point]) => {
    const [before, last] = [joined.at(-2), joined.at(-1)];
    if (last && last[0] === point[0] && last[1] === point[1]) return joined;
    const straight =
      before !== undefined &&
      last !== undefined &&
      ((before[0] === last[0] && last[0] === point[0]) ||
        (before[1] === last[1] && last[1] === point[1]));
    return [...(straight ? joined.slice(0, -1) : joined), point];
  }, []);

/** ブロック図の線のラベル。線より長いラベルは線の横に置き、`data-beside` を付ける */
const axisWireLabel = ({
  context,
  wire,
}: {
  context: AxisGridContext;
  wire: AxisGridContext["args"]["layout"]["links"][number];
}): string => {
  const label = wire.label;
  if (label === undefined) return "";
  const dim = axisGridDim({ context, keys: [wire.from, wire.to] });
  const points = pathPoints(wire.d);
  // 改行を持つラベルは、まっすぐ続く区間を 1 つの区間として、その中ほどに置く
  const at = besideLabelAt({
    points: isMultiline(label.text) ? joinStraight(points) : points,
    text: label.text,
  });
  return at === undefined
    ? `<span class="map-axis-wire-label${dim}" aria-hidden="true" style="left:${String(label.x - 28)}px;top:${String(label.y - wireLabelHeight(label.text))}px">${escapeHtml(label.text)}</span>`
    : `<span class="map-axis-wire-label${dim}" data-beside aria-hidden="true" style="left:${String(at[0])}px;top:${String(at[1])}px">${escapeHtml(label.text)}</span>`;
};

/** ブロック図の線のラベルと、ガントチャートの今日の文字 */
const renderAxisGridWireLabels = (context: AxisGridContext): string => {
  const { layout } = context.args;
  const labels = layout.links
    .flatMap((wire) =>
      wire.label === undefined ? [] : [axisWireLabel({ context, wire })],
    )
    .join("");
  const today =
    layout.today === undefined
      ? ""
      : `<span class="map-axis-today-label" aria-hidden="true" style="left:${String(layout.today - 16)}px;top:${String(layout.height - AXIS_GRID_LAYOUT.margin - AXIS_GRID_LAYOUT.row / 2)}px">今日</span>`;
  return `${labels}${today}`;
};

/** 中へ入ったときの、全体から入った section までの道筋 */
const renderAxisGridTrail = (context: AxisGridContext): string => {
  const { entered } = context.args;
  if (entered === undefined) return "";
  const names: string[] = [];
  let at = context.sections.get(entered);
  while (at) {
    names.unshift(at.label);
    at = at.parent === undefined ? undefined : context.sections.get(at.parent);
  }
  const spans = ["全体", ...names].map(
    (name) => `<span>${escapeHtml(name)}</span>`,
  );
  return `<nav class="map-axis-trail" aria-label="全体からの道筋">${spans.join(' <span aria-hidden="true">›</span> ')}</nav>`;
};

/** 部品『mapの軸と格子の配置の図』の HTML。項目・枠・軸・線・中へ入ったときの道筋を描く */
export const renderMapAxisGrid = ({
  grid,
  terms,
  id,
  layout,
  filled,
  colors,
  collapsed,
  entered,
  selected,
  pair,
  focus,
  notes,
  annotations,
  branches,
  hints,
  truncated,
}: MapAxisGridArgs): MapPart => {
  const context: AxisGridContext = {
    args: {
      grid,
      terms,
      id,
      layout,
      filled,
      colors,
      collapsed,
      entered,
      selected,
      pair,
      focus,
      notes,
      annotations,
      branches,
      hints,
      truncated,
    },
    byKey: new Map(grid.items.map((item) => [item.stateKey, item])),
    sections: new Map(
      grid.sections.map((section) => [section.stateKey, section]),
    ),
    kept: axisGridKept({
      grid,
      terms,
      id,
      layout,
      filled,
      colors,
      collapsed,
      entered,
      selected,
      pair,
      focus,
      notes,
      annotations,
      branches,
      hints,
      truncated,
    }),
    marker: termMarker({ terms, id }),
    tips: createTips(`${id}-axis`),
    ownerPrefix: noteOwnerPrefix(id),
  };
  const frames = layout.frames
    .map((frame) => renderAxisGridFrame({ context, frame }))
    .join("");
  const items = layout.items
    .map((placed) => renderAxisGridItem({ context, placed }))
    .join("");
  const html = `${frames}${renderAxisGridWires(context)}${renderAxisGridLabels(context)}${renderAxisGridWireLabels(context)}${items}${renderAxisGridGrips(context)}${renderAxisGridTrail(context)}`;
  return {
    html,
    tips: `${markTipTerms({ tips: context.tips.html(), terms })}${context.marker.tips.html()}`,
  };
};

/** ジャーニーの人の凡例のボタン（図の枠の凡例の行に入れる `li`） */
export const renderMapAxisGridLegend = ({
  grid,
  selected,
}: {
  grid: AxisGrid;
  selected: AxisGridSelection | undefined;
}): string =>
  grid.actors
    .map((...[name, index]) => {
      const pressed = selected?.kind === "actor" && selected.key === name;
      return `<li class="mdmark-diagram-legend-item"><button class="map-axis-legend" type="button" data-map-actor="${escapeHtml(name)}" aria-pressed="${String(pressed)}"><span class="map-axis-actor" data-actor="${String(index % 3)}" aria-hidden="true"></span>${escapeHtml(toSingleLineLabel(name))}</button></li>`;
    })
    .join("");
