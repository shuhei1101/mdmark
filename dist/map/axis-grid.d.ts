import { type MermaidStyles } from "./mermaid-style.ts";
import type { MapProblem } from "./spec.ts";
/** 軸と格子の配置の図の種類 */
export type AxisGridKind = "gantt" | "timeline" | "gitGraph" | "journey" | "block";
/** 軸と格子の配置の図の項目の形状 */
export type AxisGridShape = "bar" | "milestone" | "period" | "event" | "commit" | "highlight" | "reverse" | "merge" | "cherryPick" | "face" | "square" | "rounded" | "circle" | "cylinder" | "stadium" | "subroutine" | "flag" | "rhombus" | "hexagon" | "lean-right" | "lean-left" | "trapezoid" | "trapezoid-alt" | "double-circle" | "arrow-right" | "arrow-left" | "arrow-up" | "arrow-down" | "arrow-x" | "arrow-y" | "space";
/** 種類に固有の項目の値 */
export type AxisGridDetail = {
    kind: "gantt";
    /** 開始日（`YYYY-MM-DD`） */
    start: string;
    /** 終了日（`YYYY-MM-DD`。この日を含まない） */
    end: string;
    tags: string[];
} | {
    kind: "timeline";
} | {
    kind: "gitGraph";
    branch: string;
    tag: string | undefined;
    /** cherry-pick の元の commit の ID */
    source: string | undefined;
} | {
    kind: "journey";
    score: number;
    actors: string[];
} | {
    kind: "block";
    width: number;
};
/** 軸と格子の配置の図の項目 1 つ */
export type AxisGridItem = {
    /** 記載の順の番号（1 から） */
    order: number;
    id: string | undefined;
    label: string;
    shape: AxisGridShape;
    /** 属する section・入れ子のブロックの `stateKey` */
    section: string | undefined;
    /** タイムラインの出来事の期間の `order` */
    parent: number | undefined;
    detail: AxisGridDetail;
    /** 補足とマーカーの引数の `focus` が指すキー（ID、無ければ記載したままの表示する文字） */
    key: string;
    /** 状態の保存と描画が項目を区別するキー */
    stateKey: string;
};
/** section と入れ子のブロック */
export type AxisGridSection = {
    /** 記載の順の番号（1 から） */
    order: number;
    label: string;
    /** 補足とマーカーの引数が指すキー（記載したままの名前） */
    key: string;
    stateKey: string;
    /** 中の項目の `order`（タイムラインは期間だけ） */
    members: number[];
    /** 入れ子のブロックの中の `columns` */
    columns: number | undefined;
    /** 外の入れ子のブロックの `stateKey` */
    parent: string | undefined;
    /** ブロック図の入れ子のブロックの、外の格子での幅（列の数） */
    width: number;
    /** ブロック図の入れ子のブロックの前に記載した項目の `order`（無ければ 0）。外の格子の並びの位置になる */
    after: number;
};
/** 項目の間のつながり 1 つ。両端は項目か入れ子のブロックの `stateKey` */
export type AxisGridLink = {
    from: string;
    to: string;
    kind: "after" | "parent" | "merge" | "cherryPick" | "arrow";
    label: string | undefined;
    /** 終点に矢じりを描くか（ブロック図の `---` の線だけ `false`） */
    head: boolean;
};
/** 選んだ項目・ブランチ・人 */
/** 軸と格子の配置の図の種類 */
export declare const AXIS_GRID_KIND_NAMES: readonly AxisGridKind[];
export type AxisGridSelection = {
    kind: "item" | "branch" | "actor";
    key: string;
};
/** `parseAxisGrid` の戻り値 */
export type AxisGrid = {
    kind: AxisGridKind;
    title: string | undefined;
    items: AxisGridItem[];
    sections: AxisGridSection[];
    branches: string[];
    actors: string[];
    links: AxisGridLink[];
    options: {
        dateFormat?: string;
        axisFormat?: string;
        excludesWeekends: boolean;
        todayMarker: boolean;
        columns?: number;
    };
    /** ID を持たない 2 つ以上の項目が使う表示する文字と、2 つ以上の section が使う名前 */
    ambiguous: ReadonlySet<string>;
    problems: MapProblem[];
    /** Mermaid の 1 行目の最初の単語 */
    firstWord: string;
    /** `readMermaidStyles` が読み取った項目の色（ブロック図の `classDef`・`class`・`style`） */
    styles: MermaidStyles;
};
/** UTC の日付を `YYYY-MM-DD` にする */
export declare const dateText: (date: Date) => string;
/** 土日か */
export declare const isWeekend: (date: Date) => boolean;
/** 5 種類の Mermaid を、種類ごとの読み取りで共通の `AxisGrid` に読む */
export declare const parseAxisGrid: ({ kind, source, mainBranchName, }: {
    kind: AxisGridKind;
    source: string;
    /** Git グラフの最初のブランチの名前（省くと `source` の front matter と `%%{init}` から読み取り、無ければ `main`） */
    mainBranchName?: string | undefined;
}) => AxisGrid;
/** `axisGridItemOf` の戻り値 */
export type AxisGridFound = {
    kind: "item";
    item: AxisGridItem;
} | {
    kind: "section";
    section: AxisGridSection;
} | {
    kind: "branch";
    branch: string;
} | {
    kind: "ambiguous";
} | {
    kind: "missing";
};
/** 補足とマーカーの引数のキーが指す項目か section を探す */
export declare const axisGridItemOf: ({ grid, key, }: {
    grid: AxisGrid;
    key: string;
}) => AxisGridFound;
/** Git グラフのブランチの線の上にある commit を、記載順に返却する（merge と cherry-pick でそのブランチへ入った commit は含めない）。図に描かないブランチは空 */
export declare const gitBranchCommits: ({ grid, branch, }: {
    grid: AxisGrid;
    branch: string;
}) => AxisGridItem[];
/** Git グラフの commit の丸の下に出す文字（cherry-pick は元の ID、ほかは `id:`、無ければ `msg:`。どれも無ければ空） */
export declare const gitCaptionOf: (item: AxisGridItem) => string;
