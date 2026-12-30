/** map の構成図のノード */
export type MdmarkDiagramNode = {
    /** 線が端に指す id */
    id: string;
    /** 左上の x（px） */
    x: number;
    /** 左上の y（px） */
    y: number;
    /** 幅（px） */
    w: number;
    /** 高さ（px） */
    h: number;
    /** 名前 */
    name: string;
    /** 補足 */
    sub?: string;
    /** ノードの右上のマーカーに出す説明（補足の `notes`） */
    hint?: string;
    /** 許可したリンク先 */
    href?: string;
    /** 名前の上に描く画像の URL（`data:`・相対パス・`http:`・`https:` のときだけ描く） */
    img?: string;
    /** 設定の map.kinds の種類（種類の行の名前・アイコン・構造・色） */
    style: MdmarkNodeStyle;
    /** Mermaid の形状の輪郭。省いたノードは、種類の構造の枠線で描く */
    outline?: MdmarkNodeOutline;
};
/** ノードに重ねる、Mermaid の形状の輪郭（SVG の path の `d`。座標はノードの左上から） */
export type MdmarkNodeOutline = {
    /** 面と枠線 */
    face: string;
    /** 面の後ろに重ねる面 */
    back: string[];
    /** 面の中の線 */
    lines: string[];
    /** 枠線の色で塗る部分 */
    solid: string[];
    /** 選択とフォーカスの線を沿わせる範囲 */
    ring: string;
    /** 枠線を描くか（`text`・`datastore`・括弧の形状は、面に枠線を持たない） */
    bordered: boolean;
    /** 色を指定しない場合に、面を塗らないか */
    clear: boolean;
    /** 文字の余白（px。上・右・下・左） */
    padding: [number, number, number, number];
    /** 文字を左右の中央に寄せるか */
    centered: boolean;
    /** 名前を図に描かず、ツールチップに出すか */
    unnamed: boolean;
    /** 輪郭の外側に配置する、説明のマーカーと変更のバッジの左上（持たない場合は、四角と同じ位置） */
    infoAt?: [number, number];
    badgeAt?: [number, number];
};
/** map の構成図のノードの種類（種類の行の名前・Lucide のアイコンの名前・構造・色の名前） */
export type MdmarkNodeStyle = {
    label?: string | undefined;
    icon?: string | undefined;
    shape?: "rounded" | "rect" | "pill" | "double" | undefined;
    color?: string | undefined;
    /** Mermaid の `style`・`classDef` の面・枠線・名前の文字の色（CSS の色のまま） */
    fill?: string | undefined;
    stroke?: string | undefined;
    text?: string | undefined;
};
/** map の構成図の線の種類（模様・太さ・矢じり・色の名前） */
export type MdmarkWireStyle = {
    dash?: "solid" | "dashed" | "dotted" | "dash-dot" | "long-dash" | undefined;
    width?: "thin" | "normal" | "thick" | undefined;
    head?: "filled" | "open" | "none" | undefined;
    color?: string | undefined;
    /** 両端に矢じりを付けるか（`<-->`） */
    both?: boolean | undefined;
    /** Mermaid の `linkStyle` の線と線のラベルの文字の色（CSS の色のまま） */
    stroke?: string | undefined;
    text?: string | undefined;
    /** 線の端に付ける丸・×（矢じりの代わりに付ける） */
    ends?: {
        from?: "circle" | "cross";
        to?: "circle" | "cross";
    } | undefined;
};
/** map の構成図の線 */
export type MdmarkDiagramWire = {
    /** 線の id */
    id: string;
    /** 元のノードの id */
    from: string;
    /** 先のノードの id */
    to: string;
    /** 縦横だけの折れ線の点 */
    points: Array<[number, number]>;
    /** 線のラベル */
    label?: string;
    /** ラベルの中心 */
    labelAt?: [number, number];
    /** ラベルを線に重ねず線の横に置くか（`data-beside` を付ける） */
    beside?: boolean;
    /** 1 本にまとめた往復の線のラベルの行。`label` の代わりに、行頭に向きのアイコンを付けて描く */
    labelRows?: MdmarkWireLabelRow[];
    /** ラベルの詳細。持つラベルにツールチップを付ける */
    tip?: string;
    /** 設定の map.lines の線の種類（模様・太さ・矢じり・色） */
    style: MdmarkWireStyle;
};
/** 図の中での線の向き（`horizontal`・`vertical` は両方の向き） */
export type MdmarkWireDirection = "right" | "left" | "up" | "down" | "horizontal" | "vertical";
/** 往復の線のラベルの 1 行。「ほか {数} 件」の行は向きを持たない */
export type MdmarkWireLabelRow = {
    text: string;
    direction?: MdmarkWireDirection;
};
/** map の構成図のノードと線（自動配置の結果から作り、`renderFlow` に渡す） */
export type MdmarkFlowDefinition = {
    /** 図の幅（px） */
    width: number;
    /** 図の高さ（px） */
    height: number;
    /** ノード */
    nodes: MdmarkDiagramNode[];
    /** 線 */
    wires: MdmarkDiagramWire[];
};
/** グラフの種類 */
export type MdmarkChartType = "line" | "bar" | "pie" | "scatter" | "area" | "stacked-bar" | "stacked-area" | "horizontal-bar" | "donut" | "radar" | "bubble" | "combo";
/** グラフの系列 */
export type MdmarkChartSeries = {
    name: string;
    points: number[] | Array<[number, number]> | Array<[number, number, number]>;
    /** `combo` の系列の描き方。省くと `line` */
    as?: "line" | "bar";
    /** `combo` の系列が使用する縦の軸。省くと `y` */
    axis?: "y" | "y2";
};
/** 縦の軸。`min`・`max`・`step` は 3 つとも記載するか 3 つとも省き、省くとデータから切る */
export type MdmarkChartYAxis = {
    label: string;
    min?: number;
    max?: number;
    step?: number;
};
/** グラフの定義 */
export type MdmarkChartDefinition = {
    /** グラフの種類。省くと `line` */
    type?: MdmarkChartType;
    /** 題名 */
    title: string;
    /** 範囲 */
    scope: string;
    /** 更新日 */
    updated: string;
    /** 横の軸。`scatter`・`bubble` は数値の軸で `ticks` を持たず、`radar` は `ticks` を軸の名前にする。それ以外は `ticks` が必須（`horizontal-bar` は縦に並ぶ項目）。`pie`・`donut` は持たない */
    x?: {
        label: string;
        ticks?: string[];
    };
    /** 縦の軸。`pie`・`donut` は持たない */
    y?: MdmarkChartYAxis;
    /** `combo` の右の縦の軸 */
    y2?: MdmarkChartYAxis;
    /** `bubble` の円の面積が表す値の名前 */
    size?: {
        label: string;
    };
    /** 系列。`pie`・`donut` 以外で 1〜6 つ。`points` の数は `x.ticks` と同じ、`scatter` は `[x, y]`、`bubble` は `[x, y, size]` の組 */
    series?: MdmarkChartSeries[];
    /** `pie`・`donut` の項目。1〜6 つで、`value` は 0 より大きい */
    items?: Array<{
        name: string;
        value: number;
    }>;
    /** `pie`・`donut` の凡例の値と `donut` の中央の合計に付ける単位 */
    unit?: string;
};
/** 操作できる部品の定義 */
export type MdmarkParamDefinition = {
    /** 部品のタイトル */
    title: string;
    /** スライダー。`value` が既定の値 */
    knob: {
        key: string;
        label: string;
        min: number;
        max: number;
        step: number;
        value: number;
    };
    /** グラフのタイトルと軸（折れ線） */
    chart: {
        title: string;
        scope: string;
        updated: string;
        x: {
            label: string;
            ticks: string[];
        };
        y: {
            label: string;
            min: number;
            max: number;
            step: number;
        };
    };
    /** スライダーの値（文字にしたもの）ごとの点。`min` から `max` まで `step` ごとの全ての値を持つ */
    table: Record<string, number[]>;
};
/** 読み込めた定義の種類 */
export type MdmarkDefinition = MdmarkChartDefinition | MdmarkParamDefinition;
/** 定義を読み込んだ結果 */
export type DefinitionResult = {
    /** 読み込めたか */
    ok: boolean;
    /** 読み込めた定義 */
    definition?: MdmarkDefinition | undefined;
    /** 読み込めない箇所と修正方法の文。読み込めたときは空 */
    problems: string[];
};
/** 図の部品のマーカーの名前 */
export type DiagramDirective = "chart" | "param";
/** 図の部品のマーカーの名前 */
export declare const DIAGRAM_DIRECTIVE_NAMES: readonly DiagramDirective[];
/** 読み込めた定義が操作できる部品の定義か（グラフの定義は `knob` を持たない） */
export declare const isParamDefinition: (definition: MdmarkDefinition) => definition is MdmarkParamDefinition;
/** 廃止した図の部品のマーカーの名前 */
export type RetiredDiagramDirective = "flow" | "sequence" | "er";
/** 廃止した図の部品のマーカー。同じ名前の拡張が無い範囲を、描く処理・点検・参照の取り出し・移行の手順が廃止した図として扱う */
export declare const RETIRED_DIAGRAM_DIRECTIVES: readonly RetiredDiagramDirective[];
/** 図の部品のマーカーの名前と、記載の警告に出す図の種類の名前・呼び名 */
export declare const DIAGRAM_DIRECTIVES: Readonly<Record<DiagramDirective, {
    name: string;
    call: string;
}>>;
/** 定義の JSON を読み込む。読み込めないときは、読み込めた最後の行・その行の文字・足りない記号を返却する */
export declare const parseDefinitionJson: (text: string) => {
    ok: true;
    value: unknown;
} | {
    ok: false;
    line: number;
    after: string;
    missing: string;
};
/** マーカーの範囲の `json` のコードブロックを読み込み、種類ごとの構造を確認する。読み込めない箇所は記載の警告の文にして返却する */
export declare const readDefinition: ({ directive, blocks, }: {
    directive: DiagramDirective;
    blocks: string[];
}) => DefinitionResult;
/** 読み込んだ定義の値を、種類ごとの構造で確認する */
export declare const checkDefinitionValue: ({ directive, value, }: {
    directive: DiagramDirective;
    value: unknown;
}) => DefinitionResult;
/** 読み込めない定義の記載の警告の本文と項目。読み込めない箇所が 2 つ以上あるときは、1 つ目を本文に記載し、残りを項目に並べる */
export declare const definitionWarning: ({ directive, problems, }: {
    directive: DiagramDirective;
    problems: string[];
}) => {
    message: string;
    items: Array<{
        label: string;
        message: string;
    }>;
};
