import type { ResolvedConfig } from "../config.ts";
import { type ResolveIdLink } from "../render/sanitize.ts";
import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
import { type MapChange, type MapData, type MapStep } from "./data.ts";
import { type Flowchart } from "./flowchart.ts";
import { type FlowchartRules, type MapLayout, type MapOverride, type MeasureText, type PlacedWire } from "./layout.ts";
import { type MapFlowArgs, type MapPacketMark, type MapPart } from "./map.part.ts";
import type { MapArgs, MapKind, MapLine } from "./spec.ts";
import { type MapState } from "./state.ts";
/** 強調するときに map-dim を付ける要素のセレクター（ノード・線・ラベル・ライフライン） */
export declare const DIM_SELECTOR = ".mdmark-diagram-node, .mdmark-diagram-wire, .mdmark-diagram-label, .mdmark-diagram-lifeline";
/** ノードとグループの、今の図での場所 */
export type MapItemPlace = 
/** 描いている */
{
    kind: "shown";
}
/** 閉じたグループの中にある（`group` は、描いている最も外の閉じたグループの ID） */
 | {
    kind: "inside";
    group: string;
}
/** 中へ入ったグループの外にあり、描いていない */
 | {
    kind: "outside";
}
/** 図のデータに無い */
 | {
    kind: "unknown";
};
/** ノードかグループの ID から、今の図での場所を返却する関数 */
export type LocateMapItem = (id: string) => MapItemPlace;
/** attachMapFlow の戻り値 */
export type MapFlowHandle = {
    /** ノードかグループの、今の図での場所を返却する */
    locate: LocateMapItem;
    /** 外から強調を当てる（シーケンス図の再生） */
    focus: (target: {
        nodes: string[];
        wires: string[];
    }) => void;
    /** 外から当てた強調を解く */
    clearFocus: () => void;
    /** ノードの中心へ表示する枠をスクロールする（シーケンス図の再生を自動で進めている間） */
    follow: (nodes: string[]) => void;
    /** 読者が触って止めたスクロールを再開する */
    resumeFollow: () => void;
    /** 時計・観察・操作を外す */
    destroy: () => void;
};
/** 構成図の描画と操作に、ER 図・状態遷移図が追加する処理（attachMapFlow の extension） */
export type MapFlowExtension = {
    /** parseFlowchart の代わりに配置するノード・グループ・線 */
    chart: Flowchart;
    /** 補足の layout の前に重ねる配置の上書き（ノードの幅・大きさ・上に空ける高さ） */
    overrides?: (view: {
        collapsed: ReadonlySet<string>;
        /** 補足の layout の width を持つ ID から幅 */
        widths: Record<string, number>;
        /** layoutMap に指定するのと同じ、名前の 1 行の幅を測る関数 */
        measureText: MeasureText;
        /** 種類の行の文字の 1 行の幅を測る関数 */
        measureLabel: MeasureText;
    }) => Record<string, MapOverride>;
    /** 描いた図の文字を測り、配置し直すなら `true` を返却する */
    measure?: (figure: HTMLElement) => boolean;
    /** `measure` が保った結果を捨てる */
    forget?: () => void;
    /** 名前の行の高さを `overrides` が決めるノードか */
    nameRow?: (id: string) => boolean;
    /** 押してもノードを選ばず、リンク先も開かない要素のセレクター */
    passive?: string;
    /** 補足の walkthroughs の代わりに帯で進める手順 */
    walkthroughs?: MapStep[] | undefined;
    /** 帯のモード（既定 walkthrough） */
    bandMode?: "walkthrough" | "playback";
    /** 再生で進める単位（既定 message） */
    bandUnit?: "message" | "transition" | "relation";
    /** 全て閉じるで閉じる、グループのほかの ID（ER 図のテーブル） */
    collapsibles?: string[];
    /** 自動配置の後に、線の経路を引き直す */
    rewire?: (args: {
        layout: MapLayout;
        view: {
            collapsed: string[];
        };
    }) => MapLayout["wires"];
    /** renderMapFlow の代わりに図の中身を描く部品 */
    render?: (args: MapFlowArgs) => MapPart;
    /** 強調を当てた後に呼ぶ（行が増える関連のマーカー・同じ状態への遷移を描き直す） */
    afterRender?: (args: {
        figure: HTMLElement;
        layout: MapLayout;
        view: {
            selected: Set<string>;
            step: number | undefined;
        };
    }) => void;
    /** 選んだノードから残すノードと線（undefined なら構成図の選び方） */
    selectionOf?: (selected: Set<string>) => {
        nodes: Set<string>;
        wires: Set<string>;
    } | undefined;
    /** 閉じたグループの名前の後ろの文字 */
    collapsedTag?: (groupId: string) => string | undefined;
    /** 設定の map.kinds に重ねるノードの種類 */
    kinds?: Record<string, MapKind> | undefined;
    /** 設定の map.lines に重ねる線の種類 */
    lines?: Record<string, MapLine> | undefined;
    /** 印に title が無いときの図の枠のタイトル */
    title?: string | undefined;
    /** 選べるノードか（undefined なら全てのノードを選べる） */
    selectable?: ((id: string) => boolean) | undefined;
    /** 線ごとのデータの印の向き（undefined なら線の元から先。both の線は両向き） */
    packetDirection?: ((wireId: string) => "forward" | "backward") | undefined;
    /** 左右に並べる箱の段の間を、線のラベルの幅に合わせて広げるか（省くと広げる） */
    labelGap?: boolean | undefined;
};
/** 全画面のモーダルに複製した図と、元の図で読み取った定義 */
type ModalFlow = {
    figure: HTMLElement;
    index: number;
    chart: Flowchart;
    data: MapData;
};
/** 1 つのノードと、そのノードの線と相手のノード */
export declare const neighborKept: ({ edges, id, }: {
    edges: Array<{
        id: string;
        from: string;
        to: string;
    }>;
    id: string;
}) => {
    nodes: Set<string>;
    wires: Set<string>;
};
/** 2 つのノードをつなぐ最短の経路に乗る全てのノードと線（つながらなければ 2 つのノードだけ） */
export declare const shortestPathKept: ({ edges, ends, }: {
    edges: Array<{
        id: string;
        from: string;
        to: string;
    }>;
    ends: [string, string];
}) => {
    nodes: Set<string>;
    wires: Set<string>;
};
/** ノードの ID ごとの、説明のマーカーと変更のバッジ（どちらも無いノードは入れない） */
export declare const nodeMarksOf: ({ chart, changes, notes, annotations, hints, }: {
    chart: Flowchart;
    changes: Record<string, MapChange>;
    notes: Record<string, string>;
    annotations: Record<string, readonly unknown[]>;
    /** 説明のマーカーを出すか */
    hints: boolean;
}) => FlowchartRules["marks"];
/** 線の端を、両端のノードの形状の輪郭につないだ線 */
export declare const attachedWires: ({ layout, wires, }: {
    layout: MapLayout;
    wires: PlacedWire[];
}) => PlacedWire[];
/** 範囲の `data-map-terms`（用語から描いた意味の HTML の JSON）を読み込む。HTML のまま配置するため、値の要素の他は取り除く。無ければ undefined */
export declare const termsOf: (range: HTMLElement) => Record<string, string> | undefined;
/** 図の枠の図のツールチップを差し替え、ツールチップの操作を付け直させる */
export declare const replaceTips: ({ figure, tips, }: {
    figure: HTMLElement;
    tips: string;
}) => void;
/** 要素の中の文字の描いた行の数（文字の要素が無ければ 0） */
export declare const drawnTextLines: ({ element, selector, }: {
    element: HTMLElement;
    selector: string;
}) => number;
/** 要素の大きさの変化を見る ResizeObserver（使えない環境では `undefined`） */
export declare const resizeObserverOf: (callback: () => void) => ResizeObserver | undefined;
/** 書体を読み込み終えると解決する Promise（`document.fonts` を持たない jsdom では `undefined`）。取得した時点でレイアウトの計算が起きるため、読み取りの工程で呼ぶ */
export declare const documentFontsReady: () => Promise<unknown> | undefined;
/** 動きを減らす設定か */
export declare const prefersReducedMotion: () => boolean;
/** 往復の線をまとめた線に流す、向きごとのデータの印。補足の packet は、その向きの元の線のうち、始めに指定した線のものを使用する */
export declare const roundTripPackets: ({ wire, flow, layout, }: {
    wire: PlacedWire;
    flow: "forward" | "backward" | "both";
    layout: MapData["layout"];
}) => MapPacketMark[];
/** 構成図を読み取り、状態を読んで配置し、描いて測った大きさで配置し直し、操作を付ける処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachMapFlow: ({ range, config, options, }: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
        args: MapArgs;
        onWalk?: () => void;
        extension?: MapFlowExtension;
        resolveIdLink?: ResolveIdLink | undefined;
        /** map の図のカスタム要素だけが指定する。ノードを押す・Enter で、選択に加えてノードの ID で呼ぶ */
        onNodeClick?: ((id: string) => void) | undefined;
        /** 全画面のモーダルに複製した図と、元の図で読み取った定義（付け直すとき） */
        modal?: ModalFlow;
        /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
        states?: Map<string, Partial<MapState>>;
    };
}) => LayoutSteps<MapFlowHandle>;
export {};
