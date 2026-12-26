import type { DiagramHeightRecord } from "../diagram/diagram.interact.ts";
import type { MapSide } from "./data.ts";
export type { MapSide } from "./data.ts";
/** 図の最初の見せ方の指定 */
export type MapSpec = {
    /** 最初に入るグループの指定（省いた場合は持たない） */
    focus?: string | undefined;
    /** 最初から閉じる ID */
    collapsed: string[];
};
/** 図ごとに保つ状態 */
export type MapState = {
    collapsed: string[];
    entered: string | undefined;
    selected: string[];
    positions: Record<string, {
        x: number;
        y: number;
    }>;
    /** 動かした線の区間のずらし。count は動かしたときの線の点の数（配置し直して変わったら捨てる） */
    wireShifts: Record<string, Array<{
        segment: number;
        offset: number;
        count?: number;
    }>>;
    attachments: Record<string, {
        from?: MapSide;
        to?: MapSide;
    }>;
    order: string[] | undefined;
    /** 図を付けたときに記録にあった表示する枠の高さ。変えた高さは `mapHeightRecord` が記録へ入れる */
    height: number | undefined;
    /** 角で大きさを変えたグループの幅と高さ */
    groupSizes: Record<string, {
        w: number;
        h: number;
    }>;
    /** 状態を保った時点の指定。状態の記録のみが持つ */
    spec?: MapSpec | undefined;
    /** 読者が外へ戻った状態か。状態の記録のみが持つ */
    left?: boolean | undefined;
};
/** クエリ文字列のキーの頭（`map-{図の番号}`） */
export declare const MAP_QUERY_PREFIX = "map-";
/** 指定した図の状態の記録。省いたときは付けるたびに空の記録を作る */
export declare const mapStatesOr: (states: Map<string, Partial<MapState>> | undefined) => Map<string, Partial<MapState>>;
/** 空の状態 */
export declare const emptyMapState: () => MapState;
/** クエリ文字列 → 文書の状態の記録 → マーカーの focus の順に入るグループかブロックを決め、ほかの状態を記録から読む。読者が外へ戻った記録では focus を使用しない */
export declare const readMapState: ({ states, index, ids, urlState, location, focus, collapsed, }: {
    index: number;
    ids: Set<string>;
    urlState: boolean;
    focus: string | undefined;
    /** 補足の layout の collapsed が true のグループ。保った開閉の状態が無いときに閉じる */
    collapsed: string[];
    /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
    states: Map<string, Partial<MapState>>;
    location: Pick<Location, "search">;
}) => MapState;
/** 記録の図の番号の値から保った高さを読み、変えた高さを同じ値の `height` にだけ入れる読み書きを作る */
export declare const mapHeightRecord: ({ index, states, }: {
    index: number;
    /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
    states: Map<string, Partial<MapState>>;
}) => DiagramHeightRecord;
/** 前の描画から変わった focus と閉じる指定を状態の記録に反映し、focus を適用する描画かを返却する。readMapState の前に呼ぶ */
export declare const applyMapSpec: ({ index, spec, ids, urlState, states, history, location, }: {
    index: number;
    spec: MapSpec;
    ids: ReadonlySet<string>;
    urlState: boolean;
    /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
    states: Map<string, Partial<MapState>>;
    history: Pick<History, "replaceState" | "state">;
    location: Pick<Location, "pathname" | "search" | "hash">;
}) => {
    focusChanged: boolean;
};
/** 文書の状態の記録に状態を書き、url_state が true なら入ったグループかブロックを history.replaceState でクエリ文字列に書く。scope が modal なら共有する状態だけを元の図の状態に重ねて書き、クエリ文字列は変えない。height は記録にある値を保つ。今の指定と、読者が外へ戻った状態かを一緒に入れる */
export declare const writeMapState: ({ index, scope, states, state, spec, urlState, location, history, }: {
    index: number;
    state: MapState;
    /** 今の指定（`applyMapSpec` に指定したもの） */
    spec: MapSpec;
    urlState: boolean;
    /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
    states: Map<string, Partial<MapState>>;
    history: Pick<History, "replaceState" | "state">;
    location: Pick<Location, "pathname" | "search" | "hash">;
    scope?: "page" | "modal";
}) => void;
