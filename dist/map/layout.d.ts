import type { MapSide } from "./data.ts";
import type { FlowArrow, Flowchart, FlowEnd } from "./flowchart.ts";
import { type MermaidShape, type NodeContent, type NodeMarks, type OutlineSize } from "./node-outline.ts";
import { type RoundTrip, type WireLookOf } from "./round-trip.ts";
/** 描いた文書の CSS の `.mdmark-diagram-node` と同じ文字の大きさ（px）・行の高さの倍率・余白（px）。`padRight` は map のノードが右上の i と開閉の山形の分だけ右に空ける幅、`padPill` は種類の形状が `pill` のノードの左の余白、`border` はノードの枠線の幅。CSS を修正したときは合わせて修正する */
export declare const LABEL_METRICS: {
    kindSize: number;
    nameSize: number;
    subSize: number;
    lineHeight: number;
    padY: number;
    padX: number;
    padRight: number;
    padPill: number;
    border: number;
};
/** 配置の寸法（px）と経路の重み */
export declare const MAP_LAYOUT: {
    maxWidth: number;
    maxWidthWide: number;
    minWidth: number;
    gapItem: number;
    gapRank: number;
    groupPad: number;
    groupTitle: number;
    margin: number;
    /** 線を引く通り道の、矩形からの離れ */
    clearance: number;
    bendCost: number;
    /** 祖先でないグループの枠を出入りする 1 回の重み。最短より出入りを増やさないために大きくする */
    borderCost: number;
    /** 線の端を、相手のノードに向いた辺でない辺から出入りさせる 1 回の重み。向いた辺へ回る曲がりとノード 1 つ分の回り込みより大きくする */
    sideCost: number;
    /** ドラッグで近づけられる間の下限 */
    minGap: number;
    /** 先に引いた線が通った同じ向きの格子の区間 1 つの重み（曲がり 2 回分。別の通り道へ回るほうを選ばせる） */
    usedCost: number;
    /** 先に引いた線と直角に交わる 1 回の重み（段の計算に閉路を持つ図のみ） */
    crossCost: number;
    /** 同じ区間を通る線を並べるときの線の間と、同じ辺に並べる線の端の間 */
    wireGap: number;
    /** 閉じたグループの数の行の高さ（補足の文字 12px × 行の高さ 1.4 の切り上げ） */
    closedCount: number;
    /** 閉じたグループの二重の枠線の上下の幅の和（CSS の `.map-closed-group` の `border: 3px double`） */
    closedBorder: number;
    /** 画像を持つノードの、名前の上に描く画像の高さ */
    imageHeight: number;
    /** 画像と名前の行の間 */
    imageGap: number;
    /** グループのタイトルの 1 行の高さ（CSS の `.map-group-title` の `line-height`）と、行の外の上下の余白の和 */
    groupTitleLine: number;
    groupTitlePad: number;
    /** グループのタイトルの文字の大きさ */
    groupTitleSize: number;
    /** グループの幅のうち、タイトルの文字の外の幅（左右の枠線 2・左の余白 6・開閉のボタン 24・間 2・タイトルのボタンの余白 8） */
    groupTitleInset: number;
    /** タイトルの右に残す、グループを動かす範囲の幅（CSS の `.map-group > .map-group-head` の `right`） */
    groupTitleDragInset: number;
    /** 1 行の線のラベルの高さと、2 行目からの 1 行の高さ（文字 11px × 行の高さ 1.5） */
    wireLabel: number;
    wireLabelLine: number;
    /** 左右に並べる図の段の間を広げるときの、線のラベルの幅の上限（全角 20 文字のラベルが収まる幅） */
    wireLabelMax: number;
};
/** 見せ方（中へ入る・閉じる） */
export type MapView = {
    entered?: string | undefined;
    collapsed: string[];
};
/** 補足の layout・動かした位置・測った大きさを合わせた 1 つの ID の制約 */
export type MapOverride = {
    align?: string | undefined;
    order?: number | undefined;
    pos?: {
        x: number;
        y: number;
    } | undefined;
    width?: number | undefined;
    /** 段の中で寄せる側 */
    justify?: "start" | "center" | "end" | undefined;
    /** 線の端をつなぐ辺（補足の ends と、つなぎ替えた辺） */
    ends?: {
        from?: MapSide;
        to?: MapSide;
    } | undefined;
    /** 線の経由点（両端の共通の祖先の中身の左上からの座標） */
    via?: Array<{
        x: number;
        y: number;
    }> | undefined;
    size?: {
        w: number;
        h: number;
    } | undefined;
    /** 開いたグループの下限の大きさ（角で大きさを変えたグループ） */
    minSize?: {
        w: number;
        h: number;
    } | undefined;
    /** ノードの上に空ける高さ（同じ状態への遷移の線とラベルの置き場所。線も通さない） */
    above?: number | undefined;
    /** ノードの左右に空ける幅（ER 図の関連の端と多重度の置き場所。線は通す） */
    aside?: number | undefined;
    /** 線の ID に指定すると、段を決める処理でその線を使わない（経路は引く） */
    rankless?: boolean | undefined;
    /** ノードの ID に指定すると、そのノードの線の端を左右の辺だけにつなぐ（ER 図のテーブル） */
    sides?: "horizontal" | undefined;
    /** ノードの左の余白（種類の形状が pill のノードは LABEL_METRICS.padPill。無ければ LABEL_METRICS.padX） */
    padLeft?: number | undefined;
    /** 描くときにグループのタイトルの後ろへ付ける文字（C4 図の境界の種類） */
    titleSuffix?: string | undefined;
    /** グループのタイトルの行に置く、アイコンと説明のマーカーの幅の和 */
    titleAside?: number | undefined;
    /** 描いて測った、グループのタイトルの行の数 */
    titleLines?: number | undefined;
};
/** 構成図（`flowchart`）のみが指定する、形状と往復の線の決まり。省いた図は、ノードを四角で配置し、往復の線をまとめない */
export type FlowchartRules = {
    /** 描いて測った、ノードの ID ごとの文字の範囲（測っていないノードは見積もる） */
    contents: Record<string, NodeContent>;
    /** ノードの ID ごとの、説明のマーカーと変更のバッジ */
    marks: Record<string, NodeMarks>;
    lookOf: WireLookOf;
    /** 補足の `ends` か `via` を指定した線の ID */
    apart: ReadonlySet<string>;
};
export type Rect = {
    x: number;
    y: number;
    w: number;
    h: number;
};
/** 矩形が、`avoid` の矩形のどれにも重ならないか（辺が接する矩形は重ならない） */
export declare const isClearOf: ({ rect, avoid, }: {
    rect: Rect;
    avoid: Rect[];
}) => boolean;
/** 今の位置に最も近い、`avoid` の矩形のどれにも重ならない矩形の位置（`axis` の座標）。`allows` を満たす位置に無ければ undefined */
export declare const nearestClear: ({ rect, axis, avoid, allows, }: {
    /** 動かす前の矩形 */
    rect: Rect;
    axis: "x" | "y";
    avoid: Rect[];
    allows: (at: number) => boolean;
}) => number | undefined;
/** まとめた線の元の線 */
export type MergedWire = {
    from: string;
    to: string;
    label: string | undefined;
    /** 元の線の端のノードの名前（閉じたグループの中のノードは描かないため、名前を持たせる） */
    fromLabel: string;
    toLabel: string;
};
/** 配置したノード。ancestors は内側から */
export type PlacedNode = Rect & {
    id: string;
    lines: string[];
    faded: boolean;
    ancestors: string[];
    /** Mermaid の名前（グループを外に薄く残したノードはグループのタイトル） */
    label?: string;
    /** Mermaid のクラス（設定の map.kinds を引く） */
    classes?: string[];
    /** `@{ icon: … }` に記載したアイコンの名前 */
    icon?: string;
    /** `@{ img: … }` に記載した画像の URL */
    img?: string;
    /** 輪郭で描く形状と、線をつなぐ高さと、大きさの計算に使用したマーカーとバッジと、名前を折り返す幅（`FlowchartRules` を指定した図のみ） */
    outline?: {
        shape: MermaidShape;
        marks: NodeMarks;
        nameWidth: number;
    } & Pick<OutlineSize, "wireAt">;
};
/** 配置したグループ。閉じたグループは collapsed が true の 1 つのノードの大きさ */
export type PlacedGroup = Rect & {
    id: string;
    title: string;
    ancestors: string[];
    collapsed: boolean;
    faded: boolean;
    /** タイトルの行の高さ */
    titleHeight: number;
    /** 閉じたグループの中（入れ子のグループの中を含む）のノードの数。開いたグループは持たない */
    count?: number;
};
/** 配置した線 */
export type PlacedWire = {
    id: string;
    from: string;
    to: string;
    label: string | undefined;
    merged: MergedWire[] | undefined;
    /** 1 本にまとめた往復の線。閉じたグループへの線は `merged` のみを持つ */
    roundTrip?: RoundTrip | undefined;
    points: Array<[number, number]>;
    /** 形状の輪郭につなぐときに、始点の側で除いた区間の数。描いた区間の番号に加えると、除く前の線の区間の番号になる（省くと 0） */
    firstSegment?: number;
    /** Mermaid の矢印（設定の map.lines を引く） */
    arrow?: FlowArrow;
    /** 両向きの矢印か */
    both?: boolean;
    /** 線の端に付ける丸・×（`--o`・`x--x` など） */
    ends?: {
        from?: FlowEnd;
        to?: FlowEnd;
    };
};
/** layoutMap の戻り値 */
export type MapLayout = {
    width: number;
    height: number;
    nodes: PlacedNode[];
    groups: PlacedGroup[];
    wires: PlacedWire[];
};
/** 1 行の幅（px）を返す関数 */
export type MeasureText = (text: string) => number;
/** 全角を名前の文字の大きさ、半角を 0.6 倍の幅とみなした 1 行の幅（描くフォントを測れない呼び出しが使用する） */
export declare const estimateTextWidth: MeasureText;
/** 段落ごとに先頭から文字を足した行の幅を測り、幅を超える文字の手前で行に分ける（行の先頭の 1 文字は幅を超えても入れる） */
export declare const splitLines: ({ text, width, measure, }: {
    text: string;
    width: number;
    measure: MeasureText;
}) => string[];
/** 改行で分けた行のうち最も広い行の幅 */
export declare const textWidth: ({ text, measure, }: {
    text: string;
    measure: MeasureText;
}) => number;
/** 文字を `width` で折り返した行の数。改行を持たない文字は、描いて測った行の数があればその数、無ければ見積もりの数 */
export declare const wrappedLineCount: ({ text, width, measure, drawn, }: {
    text: string;
    width: number;
    measure: MeasureText;
    /** 描いて測った行の数（測っていない文字は `undefined`） */
    drawn?: number | undefined;
}) => number;
/** グループのタイトルの行の高さ。`lines` は描いて測った行の数（測る前は、グループの幅から見積もる） */
export declare const groupTitleHeight: ({ title, width, aside, lines, measure, }: {
    title: string;
    width: number;
    /** アイコンと説明のマーカーの幅 */
    aside: number;
    lines: number | undefined;
    measure: MeasureText;
}) => number;
/** 線の横に配置するラベルと線の間（px） */
export declare const LABEL_BESIDE_GAP = 6;
/** 線のラベルの文字の大きさと、左右の余白と枠線の幅の和 */
export declare const WIRE_LABEL: {
    readonly size: 12;
    readonly inset: 14;
};
/** 線のラベルの、最も広い行の幅の見積もり（px）。段の間に使用しても要素の座標が整数のままになるよう、切り上げる */
export declare const wireLabelWidth: (text: string) => number;
/** 線のラベルの札の高さ（ラベルは改行の文字の位置のみで改行する） */
export declare const wireLabelHeight: (text: string) => number;
/** まとめた往復の線のラベルの札の大きさの見積もり。行は、描くフォントで測って幅の上限に収めてある */
export declare const roundTripLabelSize: (rows: RoundTrip["labelRows"]) => {
    w: number;
    h: number;
};
/** 種類の行と名前の行の数から見積もるノードの高さ */
export declare const leafHeight: (lines: number) => number;
/** 構成図と見せ方と上書きから、ノード・グループ・線の配置を返す */
export declare const layoutMap: ({ chart, view, options, }: {
    chart: Flowchart;
    view: MapView;
    options: {
        overrides: Record<string, MapOverride>;
        nodeFit: "height" | "width";
        /** 段の中の間と段の間に足す幅（separateWires の crowded） */
        spread?: number | undefined;
        /** 左右に並べる箱の段の間を、線のラベルの幅に合わせて広げるか（省くと広げる） */
        labelGap?: boolean | undefined;
        /** 構成図（`flowchart`）だけが指定する、形状と往復の線の決まり */
        flowchart?: FlowchartRules | undefined;
        /** 名前の 1 行の幅を測る関数（ブラウザは描くフォントで測り、DOM を持たない呼び出しは estimateTextWidth） */
        measureText: MeasureText;
    };
}) => MapLayout;
/** 同じ向きで同じ直線の上に重なる区間を持つ線を、区間と直角の向きに wireGap ずつずらして並べ、両側の矩形の間に収まらないときに広げる幅を返す */
export declare const separateWires: (layout: MapLayout) => {
    wires: PlacedWire[];
    crowded: number;
};
/** 同じノードの同じ辺の同じ点に出入りする 2 本以上の線の端を、向こう側の点の並びの順に wireGap 間隔で辺に沿って並べる（辺に収まらないときは辺の長さを等分する） */
export declare const spreadWireEnds: (layout: MapLayout) => MapLayout["wires"];
