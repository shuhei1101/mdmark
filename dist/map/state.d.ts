import type { MapSide } from "./data.ts";
export type { MapSide } from "./data.ts";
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
    height: number | undefined;
    /** 角で大きさを変えたグループの幅と高さ */
    groupSizes: Record<string, {
        w: number;
        h: number;
    }>;
};
/** sessionStorage のキーの頭（`{頭}{pathname}{まとめた HTML の文書の経路}#{図の番号}`） */
export declare const MAP_STATE_KEY_PREFIX = "mdmark-map:";
/** クエリ文字列のキーの頭（`map-{図の番号}`） */
export declare const MAP_QUERY_PREFIX = "map-";
/** 空の状態 */
export declare const emptyMapState: () => MapState;
/** クエリ文字列 → sessionStorage → マーカーの focus の順に入るグループかブロックを決め、ほかの状態を sessionStorage から読む */
export declare const readMapState: (options: {
    index: number;
    ids: Set<string>;
    urlState: boolean;
    focus: string | undefined;
    /** 補足の layout の collapsed が true のグループ。保った開閉の状態が無いときに閉じる */
    collapsed: string[];
    storage: Storage | undefined;
    location: Pick<Location, "pathname" | "search" | "hash">;
}) => MapState;
/** sessionStorage に状態を書き、url_state が true なら入ったグループかブロックを history.replaceState でクエリ文字列に書く。scope が modal なら共有する状態だけを元の図の状態に重ねて書き、クエリ文字列は変えない */
export declare const writeMapState: (options: {
    index: number;
    state: MapState;
    urlState: boolean;
    storage: Storage | undefined;
    history: Pick<History, "replaceState" | "state">;
    location: Pick<Location, "pathname" | "search" | "hash">;
    scope?: "page" | "modal";
}) => void;
