import { type AxisGrid, type AxisGridLink, type AxisGridSelection, type AxisGridShape } from "./axis-grid.ts";
import { type MeasureText } from "./layout.ts";
/** 軸と格子の配置の寸法（px）。タスク名の列の幅・記載順の軸の 1 歩・1 日の幅・行の高さ・格子のセルの幅・行の間・外周の余白・項目の間・ボタンの下に配置する見出しの 1 行の高さ（CSS の `.map-axis-frame-head.is-below` の `line-height`） */
export declare const AXIS_GRID_LAYOUT: {
    readonly nameColumn: 200;
    readonly step: 104;
    readonly day: 28;
    readonly row: 32;
    readonly cellWidth: 156;
    readonly rowGap: 36;
    readonly margin: 24;
    readonly gap: 16;
    readonly titleLine: 18;
};
/** 項目 1 つの位置と描き方 */
export type AxisGridPlacement = {
    /** 項目の `stateKey`（閉じた section は section の `stateKey`） */
    stateKey: string;
    shape: AxisGridShape | "collapsed";
    x: number;
    y: number;
    width: number;
    height: number;
    /** section・ブランチの色の名前 */
    color: string | undefined;
    /** 閉じた section・入れ子のブロックの中の項目の数 */
    count: number | undefined;
    /** 項目の文字の、配置に使用した行の数（1 以上。commit は下の文字、ジャーニーのタスクはタスク名） */
    lines: number;
};
/** 軸の目盛り 1 つ（ガントチャートの日付・ジャーニーの点数） */
export type AxisGridTick = {
    /** ガントチャートは `YYYY-MM-DD`、ジャーニーは点数 */
    value: string;
    x: number;
    y: number;
    /** ガントチャートで土日を数えないときの土日 */
    weekend: boolean;
};
/** section の見出しの行・枠と入れ子のブロックの枠 */
export type AxisGridFrame = {
    /** section の `stateKey` */
    key: string;
    label: string;
    /** ガントチャートの行・タイムラインの枠・ジャーニーの帯・ブロック図の入れ子 */
    kind: "row" | "box" | "band" | "block";
    x: number;
    y: number;
    width: number;
    height: number;
    color: string | undefined;
    collapsed: boolean;
    /** ボタンの下に配置する見出しの行の数（0 はボタンの右に 1 行で配置する） */
    titleLines: 0 | 1 | 2;
};
/** Git グラフのブランチの線と、ジャーニーの人のタスクをつなぐ線 */
export type AxisGridLane = {
    kind: "branch" | "actor";
    /** ブランチ名か人の名前 */
    key: string;
    /** ブランチの線の y 座標（人の線は 0） */
    y: number;
    d: string;
    color: string | undefined;
    /** 線の上の項目の `stateKey` */
    members: string[];
};
/** つながりの線 */
export type AxisGridWire = {
    from: string;
    to: string;
    /** つながりの種類。期間から出来事への線は `stem`、ジャーニーの隣のタスクの線は `step` */
    kind: AxisGridLink["kind"] | "stem" | "step";
    d: string;
    color: string | undefined;
    /** ブロック図の線のラベル。文字は `<br>` と折り返した位置に改行を持ち、座標は描く位置の中心 */
    label: {
        text: string;
        x: number;
        y: number;
    } | undefined;
    /** 終点に矢じりを描くか */
    head: boolean;
};
/** `layoutAxisGrid` の戻り値 */
export type AxisGridLayout = {
    items: AxisGridPlacement[];
    ticks: AxisGridTick[];
    frames: AxisGridFrame[];
    lanes: AxisGridLane[];
    links: AxisGridWire[];
    /** ガントチャートの今日の線の x 座標 */
    today: number | undefined;
    /** ガントチャートのタスク名の列・ジャーニーのタスク名の行の上端 */
    baseline: number;
    width: number;
    height: number;
};
/** `layoutAxisGrid` の引数 */
type LayoutOptions = {
    grid: AxisGrid;
    entered: string | undefined;
    collapsed: ReadonlySet<string>;
    today: string;
    selected: AxisGridSelection | undefined;
    /** 描いて測った、ボタンの下に配置する見出しの、section の `stateKey` ごとの行の数 */
    titleLines?: Readonly<Record<string, 1 | 2>> | undefined;
    /** 描いて測った、項目の `stateKey` ごとの文字の行の数（無い項目は見積もる） */
    itemLines?: Readonly<Record<string, number>> | undefined;
    /** ブロック図の線のラベルの、左右の余白を除いた 1 行の幅を測る関数（省くと、文字の幅の見積もりで決める） */
    measureLabel?: MeasureText | undefined;
    /** 描いて測った、中へ入った図の上端のパンくずの右端と下端（px。パンくずが無い図は `undefined`） */
    trail?: {
        right: number;
        bottom: number;
    } | undefined;
    /** Git グラフのブランチ名ごとの、補足の `layout` の `color` の色の名前（無いブランチは順で割り当てる） */
    branchColors?: Readonly<Record<string, string>> | undefined;
};
/** ジャーニーの人の記載順の色の名前 */
export declare const JOURNEY_ACTOR_COLORS: readonly ["blue", "orange", "green"];
/** 種類ごとに、日付の軸・記載順の軸・`columns` の格子に項目を配置する */
export declare const layoutAxisGrid: ({ grid, entered, collapsed, today, selected, titleLines, itemLines, branchColors, measureLabel, trail, }: LayoutOptions) => AxisGridLayout;
export {};
