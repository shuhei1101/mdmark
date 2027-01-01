import { type IconName } from "../shared/icons.part.ts";
import type { MdmarkChartDefinition, MdmarkFlowDefinition, MdmarkNodeStyle, MdmarkWireDirection } from "./definition.ts";
/** 開閉のボタンのスクリーンリーダー向けの名前（畳んだとき） */
export declare const PANEL_OPEN_LABEL = "\u8868\u793A\u306E\u64CD\u4F5C\u3092\u958B\u304F";
/** 開閉のボタンのスクリーンリーダー向けの名前（開いたとき） */
export declare const PANEL_CLOSE_LABEL = "\u8868\u793A\u306E\u64CD\u4F5C\u3092\u9589\u3058\u308B";
/** 凡例の項目 */
export type DiagramLegendItem = {
    /** 見本の種類: `series-{n}`・`fill-{n}`・`point-{n}`・`bubble`・`info`・`underline` */
    sample: string;
    /** 意味 */
    label: string;
};
/** 図の枠の引数 */
export type DiagramFrame = {
    /** 中の図の種類 */
    kind: "chart" | "mermaid" | "map";
    /** 題名 */
    title: string;
    /** 範囲（種類 `mermaid` では持たず、タイトルに出さない） */
    scope?: string;
    /** 更新日（種類 `mermaid` では持たず、タイトルに出さない） */
    updated?: string;
    /** 凡例の項目 */
    legend: DiagramLegendItem[];
    /** 今の倍率（定義の大きさを 1 とする） */
    zoom?: number;
    /** 全体が収まる倍率（倍率のボタンはこれを 100% として出す。省くと 1） */
    fit?: number;
    /** 全画面のモーダルの中に描くか */
    modal?: boolean;
    /** 表示する枠の右下にリサイズハンドルを配置するか（既定 `true`。モーダルの中には配置しない） */
    resizable?: boolean;
    /** 開いたときの倍率の下限（`figure` の `data-fit-min` に入れる） */
    fitMin?: number;
    /** 置き場所の幅いっぱいに広げるか（`figure` に `data-wide="true"`。map の図） */
    wide?: boolean;
    /** 右上のパネルを開いた状態で描くか（パネルに `data-open` を付ける。ストーリーの状態だけが指定する） */
    panelOpen?: boolean;
    /** 右上のパネルの先頭に並べるボタン（map の図）。`name` は `MAP_TOOL_ICONS` のキー */
    tools?: Array<{
        name: string;
        label: string;
        disabled?: boolean;
    }>;
    /** 全画面のボタンの隣に書き出すボタンを配置するか（map の図） */
    exportable?: boolean;
    /** 書き出すボタンの「SVG」「PNG」の要素を開いた状態で描くか（ストーリーの状態だけが指定する） */
    exportOpen?: boolean;
    /** パネルの map のグループの先頭に一覧の表示のボタンを配置するか（map の構成図の部品の上に描く図とシーケンス図） */
    listable?: boolean;
    /** 表示する枠の中を図から一覧に替えた状態で描くか（一覧は呼び出し側が入れる） */
    listView?: boolean;
    /** パネルの倍率の前に Raw の切り替えのボタンを配置するか（map の図のカスタム要素） */
    rawable?: boolean;
    /** 図を隠して記法を出した状態で描くか */
    rawShown?: boolean;
    /** Raw で出す記法 */
    rawSource?: string;
    /** 図の上のホイールで拡大・縮小するか（`figure` に `data-wheel-zoom`） */
    wheelZoom?: boolean;
    /** ツールチップと矢じりの `id` の頭 */
    id: string;
};
/** map の図の右上の帯の先頭のボタンのアイコン */
export declare const MAP_TOOL_ICONS: Readonly<Record<string, IconName>>;
/** 図の中身 */
export type DiagramBody = {
    /** 図の HTML */
    html: string;
    /** 図の幅（px） */
    width: number;
    /** 図の高さ（px） */
    height: number;
    /** ツールチップの HTML */
    tips: string;
};
/** `renderFlow`・`renderChart` の戻り値: 図の中身と、凡例に記載する図の特徴 */
export type DiagramPart = DiagramBody & {
    /** 横の線が縦の線を飛び越える点があるか */
    jumps: boolean;
    /** 用語の下線を付けたノードの文字があるか */
    terms: boolean;
};
/** 用語から描いた意味の HTML を参照する関数。意味が無い用語は `undefined` */
export type TermLookup = (word: string) => string | undefined;
/** ツールチップの引数 */
export type DiagramTip = {
    /** ツールチップの `id` */
    id: string;
    /** 線の詳細か、文だけか（ノード・グループの説明・埋め込んだ HTML の `data-hint`）か、グラフの項目か、用語か、1 本にまとめた線（往復の線と、閉じたグループへの線）か、名前を図に描かない形状の名前か */
    kind: "wire" | "hint" | "item" | "term" | "merged" | "name";
    /** 持ち主の名前。ツールチップのタイトルに出す */
    label: string;
    /** グラフの項目の値の文（`item` のとき） */
    value?: string;
    /** 線の詳細 */
    tip?: string | undefined;
    /** 図に描いていないラベルを `label` に持つ線か。`tip` が無くても見出しに出す */
    unlabeled?: boolean | undefined;
    /** ノード・グループの説明か `data-hint` の文 */
    hint?: string | undefined;
    /** まとめた元の線（`merged` のとき。記載した順） */
    merged?: DiagramTipWire[] | undefined;
    /** ノードの種類の名前とアイコン（`name` のとき） */
    nodeKind?: Pick<MdmarkNodeStyle, "label" | "icon"> | undefined;
    /** 用語の描いた意味の HTML（`term` のとき）。エスケープしない */
    meaning?: string | undefined;
    /** 持ち主を参照する名前（線の `id`・`node:{ノードの id}`・`term:{単語}`）。省くとタイトル */
    owner?: string;
    /** 開いているか */
    open?: boolean;
    /** 持ち主が参照する注記（番号の順）。`html` は描いた HTML なのでエスケープしない */
    annotations?: DiagramAnnotation[] | undefined;
};
/** ツールチップに並べる、まとめた元の線 1 本 */
export type DiagramTipWire = {
    /** 元と先のノードの名前（1 行） */
    from: string;
    to: string;
    label?: string | undefined;
    /** 往復の線の向き。閉じたグループへの線は持たず、`{元} → {先}：{説明}` の行で描く */
    direction?: MdmarkWireDirection | undefined;
    /** 補足の `notes` の説明 */
    tip?: string | undefined;
};
/** 図のツールチップに出す注記 1 つ */
export type DiagramAnnotation = {
    number: number;
    html: string;
};
/** 図の要素の ID ごとの注記と、持ち主の `id` の頭（`renderFlow` の引数） */
export type DiagramAnnotations = {
    items: Record<string, DiagramAnnotation[]>;
    ownerPrefix: string;
};
/** 説明と注記の有無から、マーカーのボタンのスクリーンリーダー向けの名前を返却する */
export declare const infoLabel: ({ name, described, annotated, }: {
    name: string;
    described: boolean;
    annotated: boolean;
}) => string;
/** 注記を持つ要素の持ち主の `id` 属性（注記を持たなければ空） */
export declare const ownerIdAttribute: ({ annotations, elementId, }: {
    annotations: DiagramAnnotations | undefined;
    elementId: string;
}) => string;
/** 図のツールチップを描く。見出しの改行は空白にする。文だけの `hint` は、行内の要素の後ろにも配置できるよう `span` で出す */
export declare const renderDiagramTip: (source: DiagramTip) => string;
/** 図の中のツールチップを集める入れ物 */
export type TipList = {
    /** ツールチップを追加して `id` を返却する */
    add: (tip: Omit<DiagramTip, "id">) => string;
    /** 追加したツールチップの HTML */
    html: () => string;
};
/** `id` の頭から通し番号の `id` を振るツールチップの入れ物を作る */
export declare const createTips: (prefix: string) => TipList;
/** 定義の文字の `{{単語}}` を、意味のある用語なら下線とツールチップの持ち主にし、それ以外は単語だけにして、文字を逃がして返却する */
export declare const renderText: ({ text, context, }: {
    text: string;
    context: {
        tips: TipList;
        lookup: TermLookup | undefined;
        found: {
            terms: boolean;
        };
    };
}) => string;
/** Mermaid で指定した CSS の色のうち、属性と CSS 変数に入れてよい文字（色の名前・`#`・`rgb()` など）だけを返却する */
export declare const safeCssColor: (value: string | undefined) => string | undefined;
/** 輪郭の外側に配置する、マーカーとバッジの位置の `style`（位置を持たなければ空） */
export declare const markStyle: (at: [number, number] | undefined) => string;
/** 説明を持つグループのタイトルの右のマーカー（説明が無ければ空） */
export declare const groupInfo: ({ hint, label, owner, tips, annotations, ownerId, }: {
    hint: string | undefined;
    label: string;
    owner: string;
    tips: TipList;
    /** グループの注記 */
    annotations?: DiagramAnnotation[] | undefined;
    /** 注記を持つときの持ち主の `id` */
    ownerId?: string | undefined;
}) => string;
/** map の構成図のノードと線を描く */
export declare const renderFlow: ({ definition, id, options, }: {
    definition: MdmarkFlowDefinition;
    id: string;
    options: {
        hints: boolean;
        lookup?: TermLookup;
        annotations?: DiagramAnnotations | undefined;
        /** 線の SVG の後、ノードの前に置く HTML（データの印の層） */
        underNodes?: string;
    };
}) => DiagramPart;
/** 図の定義 */
type LegendDefinition = MdmarkChartDefinition;
/** 凡例の項目: グラフは系列（円とドーナツは項目）を並べる */
export declare const legendFor: (definition: LegendDefinition) => DiagramLegendItem[];
/** 凡例の項目の並び（`ul` の中身）。`id` はグラフの塗りの模様の見本が指す `id` の頭 */
export declare const renderLegendItems: ({ id, items, }: {
    id: string;
    items: DiagramLegendItem[];
}) => string;
/** 図の枠を描く: タイトル・表示するノード（パネルと表示する枠）・ツールチップの中身・凡例を並べる */
export declare const renderDiagramFrame: ({ frame, body, }: {
    frame: DiagramFrame;
    body: DiagramBody;
}) => string;
/** 図の種類 */
export type DiagramKind = Exclude<DiagramFrame["kind"], "mermaid" | "map">;
/** 図を描く: グラフの中身を描き、凡例を決めて枠に差す */
export declare const renderDiagram: ({ kind, definition, id, zoom, fit, modal, panelOpen, resizable, }: {
    kind: DiagramKind;
    definition: LegendDefinition;
    /** ツールチップと矢じりの `id` の頭 */
    id: string;
    /** 機能 `diagram-resize` がオンか（既定 `true`） */
    resizable?: boolean;
    zoom?: number;
    fit?: number;
    modal?: boolean;
    /** 右上のパネルを開いた状態で描くか（ストーリーの状態だけが指定する） */
    panelOpen?: boolean;
}) => string;
export {};
