import { type DiagramAnnotation } from "../diagram/diagram.part.ts";
import type { AxisGrid, AxisGridSelection } from "./axis-grid.ts";
import { type AxisGridLayout } from "./axis-grid-layout.ts";
import type { MapChange } from "./data.ts";
import type { FlowEdge } from "./flowchart.ts";
import { type MapLayout } from "./layout.ts";
import { type MermaidNodeStyle, type MermaidWireStyle } from "./mermaid-style.ts";
import type { Mindmap } from "./mindmap.ts";
import type { MindmapLayout } from "./mindmap-layout.ts";
import { type PacketFill, type PacketShape, type PacketStyle } from "./packet.ts";
import { type Sequence } from "./sequence.ts";
import { type SequenceRow } from "./sequence-rows.ts";
import type { MapKind, MapLine, MapMindmapArrange } from "./spec.ts";
/** 線の上を流れるデータの印。color は色の名前か line・source・target（省く・知らない値は線の番号の色）、shape・fill を省くと線の番号と設定で決める */
export type MapPacketMark = {
    wire: string;
    direction: "forward" | "backward" | "both";
    color: string | undefined;
    shape: PacketShape | undefined;
    fill?: PacketFill | undefined;
};
/** 引数の `id` を省いた図の番号（ツールチップと矢じりの id の頭）。シーケンス図は後ろに `-seq` を付ける */
export declare const DEFAULT_MAP_ID = "map";
/** 色の名前を CSS 変数にする。色の名前の一覧に無い値は undefined（利用側の文字を CSS の値にそのまま埋めない） */
export declare const colorVar: ({ name, tone, }: {
    name: string | undefined;
    tone?: "text" | "bg";
}) => string | undefined;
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
    focus: {
        nodes: string[];
        wires: string[];
    } | undefined;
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
    keep?: {
        nodes: string[];
        wires: string[];
    } | undefined;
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
export type MapStateShape = "start" | "end" | "choice" | "note" | "junction" | "fork";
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
/** 構成図の線の上のデータの印の SVG。線の番号・出発点のノードの色・設定の塗り方から見た目を決める */
export declare const renderMapPackets: ({ args, marks, }: {
    args: Pick<MapFlowArgs, "layout" | "kinds" | "lines" | "wireLines" | "colors" | "styles" | "packetStyle">;
    marks: MapPacketMark[];
}) => string;
/** 部品の HTML と、図の枠の `.mdmark-diagram-box` に配置するツールチップの HTML */
export type MapPart = {
    html: string;
    tips: string;
};
/** 分岐のノードのスクリーンリーダー向けの名前の末尾（`（選択中）` はその後ろ） */
export declare const MAP_DECISION_SUFFIX = "\u3001\u5206\u5C90";
/** 選べるノード・参加者のスクリーンリーダー向けの名前（選んでいれば末尾に「（選択中）」） */
export declare const selectableName: ({ name, selected, }: {
    name: string;
    selected: boolean;
}) => string;
/** 図の番号（`map-{図の通し番号}`）から、注記の持ち主の `id` の頭 */
export declare const noteOwnerPrefix: (id: string | undefined) => string;
/** 線のラベルの中心と、線の横に配置するか */
type LabelPlace = {
    at: [number, number];
    beside: boolean;
};
/** 配置した線のラベル（`rect` はラベルの札の矩形） */
type PlacedWireLabel = LabelPlace & {
    rect: Rect;
};
/** 線を記載した順に、ノード・先に配置したラベル・2 行以上のタイトルの行に重ならないラベルの置き場所を決める。置き場所が無い線は入れない */
export declare const placeWireLabels: ({ layout, reserved, }: {
    layout: MapLayout;
    /** 図の種類が先に配置した矩形 */
    reserved?: Rect[] | undefined;
}) => Map<string, PlacedWireLabel>;
/** 線の外観を文字列にする関数を返却する。設定・補足・`linkStyle`・計画した変更を適用した後の外観で、向きは含めない。向きを持たない線・見えない線・片側だけに記号を持つ線は `undefined` */
export declare const wireLookOf: (args: Pick<MapFlowArgs, "lines" | "wireLines" | "colors" | "styles" | "changes">) => ((edge: FlowEdge) => string | undefined);
/** 計画した変更の名前（バッジとスクリーンリーダー向けの名前） */
export declare const MAP_CHANGE_LABELS: Readonly<Record<MapChange, string>>;
/** 計画した変更のバッジ（読み上げは押せる要素の名前に足すため `aria-hidden`） */
export declare const mapChangeBadge: ({ change, at, }: {
    change: MapChange;
    /** 輪郭の外側に配置する位置（ノードの左上から。省くと右上の枠線に重ねる） */
    at?: [number, number] | undefined;
}) => string;
/** 部品『mapの構成図』の HTML。ノードと線（`notes` の説明を `hint`、`links` のリンク先を `href` にする）を renderFlow で描き、グループの面とタイトルの行・開閉と中へ入るボタン・説明のマーカー・閉じたグループを重ねる */
export declare const renderMapFlow: ({ layout, id: idArg, hints: hintsArg, annotations: annotationsArg, packetStyle, packets, terms, nodeParts, kinds, lines, wireLines, notes, links, colors, collapsed, entered, selected, focus, dragging, collapsedTag, shapes, keep, changes, styles, reserved, drawnLabels, }: MapFlowArgs) => MapPart;
/** 再生で進める単位 */
export type MapBandUnit = "message" | "transition" | "task" | "period" | "commit" | "relation";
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
/** 部品『案内の帯』の HTML */
export declare const renderMapBand: ({ index, mode, unit: unitArg, playing, total, titles, title: titleOption, text: textArg, label, }: MapBandArgs) => string;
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
    textLines?: {
        participants: Readonly<Record<string, number>>;
        notes: Readonly<Record<number, number>>;
    } | undefined;
    collapsed: number[];
    entered: number | undefined;
    selected: string[];
    focus: {
        message: number;
    } | undefined;
    /** 設定の map.kinds を参加者の ID で引いた種類 */
    kinds?: Record<string, MapKind | undefined> | undefined;
    /** 図の番号（矢じりの id の頭） */
    id?: string | undefined;
};
/** シーケンス図の寸法（px） */
export declare const MAP_SEQ: {
    readonly colGap: 180;
    readonly firstX: 92;
    readonly headW: 150;
    readonly headH: 56;
    readonly headTop: 16;
    readonly rowH: 52;
    readonly firstY: 116;
    readonly pad: 24;
};
/** 部品『mapのシーケンス図』の HTML。参加者・ライフライン・メッセージに、ブロックのタブの開閉と名前のボタン・区間・ノート・活性化の帯・参加者の選択を重ねる */
export declare const renderMapSequence: ({ rows, participants, headRows, textLines, id, terms, sequence, notes, annotations, hints, packetStyle, collapsed, entered, selected, focus, kinds, }: MapSequenceArgs) => MapPart;
/** 部品『mapのER図』のテーブルのノードの寸法（px）。列の行は、テーブル名の行の下から同じ高さで並ぶ */
export declare const MAP_ER: {
    readonly width: 240;
    /** テーブル名の行（名前と開閉のボタンの 1 行）の高さ */
    readonly head: 36;
    readonly row: 28;
    readonly foot: 6;
    /** ノードの左右に空ける幅（関連の端と多重度の置き場所） */
    readonly aside: 32;
    /** 関連の端の、ノードの辺から外へ出す長さ（同じ辺から出る 2 本目からは step ずつ延ばす） */
    readonly endOut: 14;
    readonly step: number;
    /** 同じ列の行から同じ辺へ出る 2 本目からの端の縦のずれ */
    readonly shift: 6;
    /** 多重度の文字の 1 文字の幅と、文字の高さ（重なりの見積もり） */
    readonly cardinalityChar: 7;
    readonly cardinalityLine: 13;
    /** 関連のラベルの 1 文字の幅と、1 行の高さ（ラベルどうしの重なりの見積もり） */
    readonly labelChar: 12;
    readonly labelLine: 16;
    /** 多重度の文字の、端からの離れ */
    readonly cardinalityGap: 4;
    /** 行が増える関連のマーカーの、線からの離れ */
    readonly fanoutGap: 22;
    /** 行が増える関連のマーカーの一辺 */
    readonly fanoutSize: 24;
};
/** テーブルのノードの大きさ（列を閉じたテーブルはテーブル名の行だけ） */
export declare const mapErNodeSize: ({ collapsed, columns, head, }: {
    columns: number;
    collapsed: boolean;
    /** 名前の行の高さ */
    head?: number;
}) => {
    w: number;
    h: number;
};
/** テーブルとクラスの名前の行の高さ（`lines` は名前の行の数） */
export declare const mapNameRowHeight: (lines: number) => number;
/** 部品『mapのER図』のテーブルの引数 */
export type MapErTableArgs = {
    name: string;
    columns: Array<{
        type: string;
        name: string;
        keys: string[];
    }>;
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
/** 部品『mapのER図』のテーブルの中身。列を開閉するボタン・列の行・列の説明のツールチップ */
export declare const renderMapEr: ({ name, collapsed, id, columns, notes, annotations, ownerPrefix, hints, head, }: MapErTableArgs) => {
    toggle: string;
    columns: string;
    tips: string;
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
export type MapErFanout = {
    wire: string;
    from: string;
    to: string;
};
/**
 * 関連の線の両端を、つなぐ列の行の縦の中ほどの左右の辺へ付け替えた線。
 * 列を閉じたテーブルと列の無い端は、ノードの縦の中ほどにつなぐ。`ends` は補足の layout の `{関連}.ends`
 */
export declare const rewireMapEr: ({ relations: relationsArg, tables, layout, collapsed, heads, ends: endsArg, }: {
    layout: MapLayout;
    tables: Array<{
        name: string;
        columns: Array<{
            name: string;
        }>;
    }>;
    relations: MapErRelation[];
    collapsed: string[];
    /** テーブル名ごとの名前の行の高さ（無いテーブルは `MAP_ER.head`） */
    heads?: Record<string, number> | undefined;
    ends?: Record<string, {
        from?: string | undefined;
        to?: string | undefined;
    }>;
}) => MapLayout["wires"];
/** 関連の両端の多重度とラベルの SVG。文字は `data-wire-mark` に関連の ID を持ち、薄くする関連は `map-dim` */
export declare const renderMapErMarks: ({ layout, relations, dim, }: {
    layout: MapLayout;
    relations: MapErRelation[];
    dim: ReadonlySet<string>;
}) => string;
/** 行が増える関連のマーカー（`button.map-er-fanout`）と、その説明のツールチップ */
export declare const renderMapErFanouts: ({ id, layout, relations, fanouts, }: {
    layout: MapLayout;
    relations: MapErRelation[];
    fanouts: MapErFanout[];
    /** ツールチップの id の頭 */
    id: string;
}) => MapPart;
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
/** 部品『mapのER図』の HTML。構成図の部品のテーブルのノードに列の行と開閉のボタンを入れ、関連の多重度・ラベルと行が増える関連のマーカーを重ねる */
export declare const renderMapErDiagram: ({ id: idArg, layout, tables, heads, nameLines, annotations, collapsed, hints, selected, relations, keep: keepArg, lines: linesArg, fanouts: fanoutsArg, terms, kinds, wireLines, notes: notesArg, links, colors, entered, focus, packets, dragging, collapsedTag, shapes, nodeParts: nodePartsArg, changes, styles, packetStyle, }: MapErArgs) => MapPart;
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
export declare const stateLoopPoints: ({ x, width, y, }: Pick<MapStateLoopArgs, "x" | "y" | "width">) => Array<[number, number]>;
/** 部品『mapの状態遷移図』の同じ状態への遷移の線・押せる帯・ラベル */
export declare const renderMapState: ({ active, dim, label: labelArg, labelAt, tipId, x: xArg, width, y: yArg, wire, }: MapStateLoopArgs) => string;
/** 部品『mapの状態遷移図』のノードの寸法（px）。`loopSpace` は同じ状態への遷移を持つ状態の上に空ける高さ */
export declare const MAP_STATE: {
    readonly point: 32;
    readonly choice: 40;
    readonly loopSpace: 56;
    /** 同じ状態への遷移のラベルの、2 行目からの 1 行の高さ */
    readonly loopLine: 16;
    /** 並行の分岐と合流（`<<fork>>`・`<<join>>`）の細い棒の幅と高さ */
    readonly forkWidth: 72;
    readonly forkHeight: 10;
};
/** 部品『mapの状態遷移図』の同じ状態への遷移（`node` は状態の ID） */
export type MapStateLoop = {
    wire: string;
    node: string;
    label: string | undefined;
};
/** 同じ状態への遷移の SVG と、置き場所が無いラベルのツールチップと、配置したラベルの矩形。`active` は再生でその遷移の手順、`dim` は薄くする遷移の ID */
export declare const renderMapStateLoops: ({ loops, layout, active, dim, id, notes, annotations, hints, }: {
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
}) => MapPart & {
    labels: Rect[];
};
/** 部品『mapの状態遷移図』の引数 */
export type MapStateArgs = MapFlowArgs & {
    shapes: Record<string, MapStateShape>;
    loops: MapStateLoop[];
};
/** 薄くする同じ状態への遷移（選んだ状態の遷移と、強調する遷移のほか） */
export declare const mapStateLoopDim: ({ loops, selected, focus, }: {
    loops: MapStateLoop[];
    selected: ReadonlySet<string>;
    focus: ReadonlySet<string> | undefined;
}) => Set<string>;
/** 部品『mapの状態遷移図』の HTML。構成図の部品に開始・終了・分岐の形状とノートの種類の行を付け、同じ状態への遷移を重ねる */
export declare const renderMapStateDiagram: ({ focus: focusArg, layout, loops: loopsArg, selected, terms, kinds, lines, wireLines, notes, annotations, hints, links, colors, collapsed, entered, packets, dragging, id, collapsedTag, shapes, nodeParts, keep, changes, styles, packetStyle, }: MapStateArgs) => MapPart;
/** 再生している関係のラベルを描いていない線の、線の中ほどへ出すラベルの HTML と、重なるため隠すラベルの線の ID。線が無いか、ラベルを描いた線では undefined */
export declare const renderMapC4PlayingLabel: ({ layout, wire: id, label, }: {
    layout: MapLayout;
    /** 描いた線の ID（閉じた境界へまとめた線を含む） */
    wire: string;
    label: string;
}) => {
    html: string;
    hidden: string[];
} | undefined;
/** 部品『mapのクラス図』のクラスのノードの寸法（px）。メンバーの行は、名前の行の下から同じ高さで並ぶ */
export declare const MAP_CLASS: {
    readonly width: 220;
    /** 名前の行（名前と種類と開閉のボタンの 1 行）の高さ */
    readonly head: 36;
    readonly row: 22;
    /** 種類のラベルの幅の上限（超えるラベルは省略する） */
    readonly annotationMax: 88;
    /** 折り返したメンバーの 2 行目からの 1 行の高さ（メンバーの文字の line-height） */
    readonly line: 16;
    /** 属性とメソッドの区画を分ける区切り線の分の高さ */
    readonly divider: 6;
    readonly foot: 6;
    /** メンバーの等幅の文字の 1 文字の幅（全角・半角）の見積もり */
    readonly charWide: 12;
    readonly charNarrow: 7.2;
    /** メンバーの行の、文字の列の外の幅（ノードの枠線・左右の余白・可視性の列・説明のボタンの列・列の間） */
    readonly memberInset: 66;
    /** 関係のラベルの前後に空ける幅 */
    readonly labelGap: 8;
    /** 端の形の長さと、幅の半分 */
    readonly endLength: 14;
    readonly endHalf: 6;
};
/** メンバーの等幅の文字の、最も広い行の幅の見積もり（全角を `charWide`、半角を `charNarrow`） */
export declare const mapClassTextWidth: (text: string) => number;
/** メンバーの文字を、改行で分けた行ごとに、クラスの幅から文字の列の外の幅を除いた幅で折り返した行の数の和 */
export declare const mapClassMemberLines: (member: {
    text: string;
    width: number;
}) => number;
/** クラスのノードの大きさ（メンバーを閉じたクラスと、メンバーを持たないクラスは名前の行だけ） */
export declare const mapClassNodeSize: ({ width, collapsed, lines: linesArg, head, }: {
    width: number;
    lines: number[];
    collapsed: boolean;
    /** 名前の行の高さ */
    head?: number;
}) => {
    w: number;
    h: number;
};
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
/** 部品『mapのクラス図』のクラスの中身。メンバーを開閉するボタン・属性とメソッドの区画・メンバーの説明のツールチップ */
export declare const renderMapClassMembers: ({ node, collapsed, id, notes, annotations, ownerPrefix, hints, }: MapClassMembersArgs) => {
    toggle: string;
    members: string;
    tips: string;
};
/** 関係の端の形と、端の近くの多重度と、両端を除いた最も長い区間の中ほどのラベルの SVG */
export declare const renderMapClassEnds: ({ layout, ends, dim, labels: labelsArg, }: {
    layout: MapLayout;
    ends: MapClassEnd[];
    labels?: Record<string, string> | undefined;
    dim: ReadonlySet<string>;
}) => string;
/** 部品『mapのクラス図』の引数。`layout` の線は `attachMapFlow` が `spreadWireEnds` で端を並べた線 */
export type MapClassArgs = MapFlowArgs & {
    classes: MapClassNode[];
    ends: MapClassEnd[];
    /** 種類のラベルを省略したクラスの ID */
    truncated?: readonly string[] | undefined;
};
/** 部品『mapのクラス図』の HTML。クラスのノードに注釈・メンバーの区画・開閉のボタンを入れ、関係の端の形・多重度・ラベルを重ねる */
export declare const renderMapClassDiagram: ({ id: idArg, layout, classes, notes: notesArg, collapsed, annotations, hints, shapes: shapesArg, lines: linesArg, ends: endsArg, truncated, terms, kinds, wireLines, links, colors, entered, selected, focus, packets, dragging, collapsedTag, nodeParts: nodePartsArg, keep, changes, styles, packetStyle, }: MapClassArgs) => MapPart;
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
export declare const MAP_ARCH: {
    /** junction の点の一辺 */
    readonly junction: 16;
    /** 線の端の、辺から外へ出す長さ */
    readonly endOut: 16;
};
/** 矩形 */
type Rect = {
    x: number;
    y: number;
    w: number;
    h: number;
};
/** アーキテクチャ図の線を、指定の辺の中ほどから外へ出た 2 点を直角につなぐ経路に引き直す */
export declare const rewireMapArchitecture: ({ layout, edges, ends, }: {
    layout: MapLayout;
    edges: MapArchEdge[];
    collapsed: string[];
    ends?: Record<string, {
        from?: MapSide;
        to?: MapSide;
    }> | undefined;
}) => MapLayout["wires"];
/** 部品『mapのアーキテクチャ図』の引数。`layout` の線は rewireMapArchitecture で引き直した線 */
export type MapArchArgs = MapFlowArgs & {
    /** group の ID ごとの Lucide のアイコンの名前 */
    groupIcons: Record<string, string>;
    junctions: string[];
    /** 線の ID ごとの矢じり（線の点の並びの向きで、`end` は終点） */
    heads: Record<string, "none" | "end" | "start" | "both">;
};
/** 部品『mapのアーキテクチャ図』の HTML。group のタイトルにアイコンを、junction を点にし、線の矢じりを `heads` のとおりに描く */
export declare const renderMapArchitecture: ({ shapes: shapesArg, junctions, lines: linesArg, wireLines: wireLinesArg, layout, heads, groupIcons, terms, kinds, notes, annotations, hints, links, colors, collapsed, entered, selected, focus, packets, dragging, id: idArg, collapsedTag, nodeParts, keep, changes, styles, packetStyle, }: MapArchArgs) => MapPart;
/** 閉じたグループのノードの大きさの見積もり（開閉のボタン・タイトル・「{数} 件」の 2 行が収まる大きさ） */
export declare const mapClosedGroupSize: (title: string) => {
    w: number;
    h: number;
};
/** C4 図の境界のタイトル（名前の後ろに種類） */
export declare const mapC4BoundaryTitle: ({ title, kind, }: {
    title: string;
    kind: keyof typeof C4_BOUNDARY_NAMES;
}) => string;
/** 境界の種類ごとの、タイトルの後ろの文字 */
declare const C4_BOUNDARY_NAMES: {
    readonly enterprise: "［Enterprise］";
    readonly system: "［Software System］";
    readonly container: "［Container］";
    readonly boundary: "";
    readonly deployment: "";
};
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
export declare const renderMapC4Diagram: ({ terms, id: idArg, descriptions, reversed: reversedArg, layout: layoutArg, boundaries, externals, kinds, lines, wireLines, notes, annotations, hints, links, colors, collapsed, entered, selected, focus, packets, dragging, collapsedTag, shapes, keep, changes, styles, packetStyle, }: MapC4Args) => MapPart;
/** 部品『mapのマインドマップ』の引数。項目は `stateKey` で指す */
export type MapMindmapArgs = {
    mindmap: Mindmap;
    tree: MindmapLayout;
    /** 補足の `layout` の `color` を持つ項目（その色の面も付ける） */
    filled: ReadonlySet<string>;
    collapsed: string[];
    selected: string | undefined;
    focus: {
        nodes: string[];
    } | undefined;
    notes: Record<string, string>;
    annotations: Record<string, DiagramAnnotation[]>;
    hints?: boolean | undefined;
    id: string;
    terms?: Record<string, string> | undefined;
    /** `tree` を求めた配置 */
    arrange: MapMindmapArrange;
};
/** 部品『mapのマインドマップ』の HTML。項目・項目の中の開閉のボタン・枝の曲線を描く */
export declare const renderMapMindmap: ({ tree, mindmap, terms, id, arrange, filled, collapsed, selected, focus, notes, annotations, hints, }: MapMindmapArgs) => MapPart;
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
    focus: {
        nodes: string[];
        branches?: string[] | undefined;
    } | undefined;
    notes: Record<string, string>;
    annotations: Record<string, DiagramAnnotation[]>;
    /** Git グラフのブランチ名ごとの説明と注記（commit の `stateKey` と同じ文字のブランチ名があるため、`notes`・`annotations` と分ける） */
    branches?: Record<string, {
        note: string | undefined;
        annotations: DiagramAnnotation[];
    }> | undefined;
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
/** 部品『mapの軸と格子の配置の図』の HTML。項目・枠・軸・線・中へ入ったときの道筋を描く */
export declare const renderMapAxisGrid: ({ grid, terms, id, layout, filled, colors, collapsed, entered, selected, pair, focus, notes, annotations, branches, hints, truncated, }: MapAxisGridArgs) => MapPart;
/** ジャーニーの人の凡例のボタン（図の枠の凡例の行に入れる `li`） */
export declare const renderMapAxisGridLegend: ({ grid, selected, }: {
    grid: AxisGrid;
    selected: AxisGridSelection | undefined;
}) => string;
export {};
