import { type MeasureText, type Rect } from "./layout.ts";
/** ブロック図の線のラベルの寸法（px） */
export declare const BLOCK_LABEL: {
    /** 折り返す幅の上限（左右の余白を含む） */
    readonly maxWidth: number;
    /** 文字の大きさ */
    readonly size: 12;
    /** 1 行の高さ */
    readonly line: 16;
    /** 左右の余白の和（枠線を持たないため、`WIRE_LABEL.inset` から枠線の幅の 2px を除いた値） */
    readonly inset: number;
    /** 線との間 */
    readonly beside: 6;
    /** ほかの要素との間 */
    readonly clear: 8;
    /** 矢じりを隠さないために、横の区間の左右に空ける長さ */
    readonly head: 16;
};
/** 格子の中のブロック 1 つの場所（行と列は 0 から数え、`span` は占める列の数） */
export type BlockCellPlace = {
    row: number;
    column: number;
    span: number;
};
/** ブロックを並べる格子 1 つ（最上位か、入れ子のブロック） */
export type BlockGridShape = {
    /** 入れ子のブロックの `stateKey`（最上位は `undefined`） */
    key: string | undefined;
    /** 入れ子のブロックが入る格子のキーと、その中の場所（描く範囲の最上位は `undefined`） */
    parent: {
        key: string | undefined;
        cell: BlockCellPlace;
    } | undefined;
    columns: number;
    /** 広げる前の 1 列の幅（px） */
    columnWidth: number;
    /** 直下のブロックの場所（`space` は含まない） */
    cells: BlockCellPlace[];
};
/** ブロック図の線 1 本。両端は、両方のブロックを含む最も内側の格子の、直下のブロックの場所で表す */
export type BlockLabelWire = {
    /** 両端を含む最も内側の格子のキー */
    grid: string | undefined;
    from: BlockCellPlace;
    to: BlockCellPlace;
    /** Mermaid に記載したラベル（`<br>` は改行。無い線は `undefined`） */
    label: string | undefined;
};
/** 線と、その折れる点の座標（px。始点から順） */
export type BlockDrawnWire = BlockLabelWire & {
    points: Array<[number, number]>;
};
/** 格子のキーごとの、列の幅と列の間（px。左から順。`gaps` は `widths` より 1 つ少ない） */
export type BlockColumnSizes = ReadonlyMap<string | undefined, {
    widths: readonly number[];
    gaps: readonly number[];
}>;
/** 格子のキーごとの、行の前に加える高さ（px。上から順） */
export type BlockRowGrowth = ReadonlyMap<string | undefined, readonly number[]>;
/** 線のラベルの、折り返した位置に改行を持つ文字と、中心の座標（px） */
export type BlockLabelPlace = {
    text: string;
    x: number;
    y: number;
};
/** 列か行 1 つの始まりと終わり（px） */
export type BlockTrack = {
    start: number;
    end: number;
};
/** ラベルが横の区間に収まる列の幅と列の間を、全ての入れ子を開いた格子から決める。収まるラベルのみの格子は変えない */
export declare const blockColumnSizes: ({ grids, wires, gap, framePad, measure, }: {
    /** 開閉によらず、描く範囲の全ての格子 */
    grids: BlockGridShape[];
    /** 描く範囲の線。折れる点は、ラベルのために広げる前の、全ての入れ子を開いた配置のもので、x 座標は `grid` の格子の左端、y 座標は図の上端を原点とする */
    wires: BlockDrawnWire[];
    /** 広げる前の列の間（px） */
    gap: number;
    /** 入れ子のブロックの枠と、中の格子との左右それぞれの間（px） */
    framePad: number;
    /** 左右の余白を除いた 1 行の幅を測る関数 */
    measure: MeasureText;
}) => BlockColumnSizes;
/** 描いた格子 1 つの、直下のブロックの場所と、列ごとの左右の端と、行ごとの上下の端（px。図の左上を原点とする） */
export type BlockGridTracks = {
    cells: BlockCellPlace[];
    columns: BlockTrack[];
    rows: BlockTrack[];
};
/** 配置したブロックに合わせて線のラベルを折り返して配置し、行の間に収まらないラベルのために行の前に加える高さを求める */
export declare const placeBlockLabels: ({ wires, grids, avoid, measure, }: {
    /** 描く線（折れる点は、図の左上を原点とする） */
    wires: BlockDrawnWire[];
    /** 描く格子のキーごとの、ブロックの場所と、列と行の端 */
    grids: ReadonlyMap<string | undefined, BlockGridTracks>;
    /** ラベルを重ねない矩形（ブロック・入れ子の見出しと枠線・閉じた入れ子のボタン・パンくず） */
    avoid: Rect[];
    /** 左右の余白を除いた 1 行の幅を測る関数 */
    measure: MeasureText;
}) => {
    /** `wires` と同じ順のラベル（ラベルの無い線は `undefined`） */
    labels: Array<BlockLabelPlace | undefined>;
    /** 全て 0 なら、`labels` のために加える高さは無い */
    rowGrowth: BlockRowGrowth;
};
/** 配置したラベルの矩形（左右の余白を含む） */
export declare const labelRect: ({ label: { text, x, y }, measure, }: {
    label: BlockLabelPlace;
    /** 左右の余白を除いた 1 行の幅を測る関数 */
    measure: MeasureText;
}) => Rect;
/** 入れ子のブロックとその中のブロックをつなぐ線のラベルを、線の中央から上下に動かして、`avoid` とほかのラベルに重ならない最も近い位置に配置する */
export declare const placeInnerLabels: ({ labels, avoid, measure, }: {
    /** 折り返す前のラベルの文字と、線の中央の座標（戻り値の文字は、`BLOCK_LABEL.maxWidth` で折り返した位置に改行を持つ） */
    labels: BlockLabelPlace[];
    /** ラベルを重ねない矩形（`placeBlockLabels` の `avoid` と、`placeBlockLabels` が配置したラベル） */
    avoid: Rect[];
    /** 左右の余白を除いた 1 行の幅を測る関数 */
    measure: MeasureText;
}) => BlockLabelPlace[];
