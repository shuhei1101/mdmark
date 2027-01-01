import type { MapState } from "../map/state.ts";
import type { SectionStates } from "../section/section.interact.ts";
import type { TableSortFilterStates } from "../table/table.interact.ts";
import type { TabStates } from "../tabs/tabs.interact.ts";
import type { PartStates } from "./part-states.interact.ts";
/** 文書ごとの状態を記載する sessionStorage のキーの頭 */
export declare const DOCUMENT_STATE_KEY_PREFIX = "mdmark-document-state:";
/** 状態を書き込んだ文書のキーを、書き込んだ順に並べた JSON の配列を記載する sessionStorage のキー */
export declare const DOCUMENT_STATE_ORDER_KEY = "mdmark-document-state-order";
/** 状態を保つ文書のキーの数の上限。超えたら最も前に書き込んだキーから削除する。sessionStorage の上限 5 MiB の 20% を割り当て、最も大きい記録の約 90 KB と安全率 20% から求めた値 */
export declare const DOCUMENT_STATE_LIMIT = 9;
/** 開閉の記録の値 */
type OpenState = {
    open: boolean;
    marker: string;
};
/** 表の並べ替えと絞り込みの記録の値 */
type TableSortFilterState = TableSortFilterStates extends Map<string, infer Value> ? Value : never;
/** sessionStorage に JSON で記載する、1 つの文書の読者が変えた部品の状態 */
export type DocumentState = {
    /** セクションの開閉 */
    sections: Record<string, OpenState>;
    /** 部品の開閉のうち、種類が `details`・`tree`・`code`・`row-detail`・`table-tree` のもの */
    parts: Record<string, OpenState>;
    /** 組の無いタブの選んだタブ名 */
    tabs: Record<string, {
        name: string;
        marker: string;
    }>;
    /** 表の並べ替え・絞り込み・読者が変えた列の幅 */
    tables: Record<string, TableSortFilterState>;
    /** map の図の状態（図の番号ごと） */
    maps: Record<string, Partial<MapState>>;
    /** 図の表示する枠の高さ（`diagramHeightKey` の鍵ごと。px） */
    diagramHeights: Record<string, number>;
    /** 動画の幅（`mediaWidthKey` の鍵ごと。px） */
    mediaWidths: Record<string, number>;
};
/** 各部品の操作へ指定する記録の組 */
export type DocumentStates = {
    /** セクションの開閉の記録 */
    sectionStates: SectionStates;
    /** 部品の開閉の記録 */
    partStates: PartStates;
    /** 組の無いタブの選択の記録 */
    tabStates: TabStates;
    /** 表の並べ替えと絞り込みの記録 */
    tableStates: TableSortFilterStates;
    /** map の図の状態の記録（図の番号ごと） */
    mapStates: Map<string, Partial<MapState>>;
    /** 図の表示する枠の高さの記録 */
    diagramHeights: Map<string, number>;
    /** 動画の幅の記録 */
    mediaWidths: Map<string, number>;
    /** 保留した通知があればその場で `onChange` を呼ぶ関数 */
    flush: () => void;
};
/** 同じページの同じ文書のキーだけが同じになる sessionStorage のキー */
export declare const documentStateKey: ({ pathname, documentKey, }: {
    /** ページの `location.pathname` */
    pathname: string;
    /** `mount` の `documentKey` */
    documentKey: string;
}) => string;
/** `storage` の `key` を JSON として読み込み、`DocumentState` の構造なら返却する */
export declare const readDocumentState: ({ storage, key, }: {
    /** 保つ先 */
    storage: Storage | null;
    /** `documentStateKey` のキー */
    key: string;
}) => DocumentState | undefined;
/** `storage` の `key` に状態の JSON を記載し、書き込んだ順を更新して上限を超えた分を前に書き込んだキーから削除する */
export declare const writeDocumentState: ({ storage, key, state, limit, }: {
    /** 保つ先 */
    storage: Storage | null;
    /** `documentStateKey` のキー */
    key: string;
    /** 保つ状態 */
    state: DocumentState;
    /** 保つ文書の数の上限 */
    limit: number;
}) => void;
/** 読み込んだ状態を入れた 7 つの記録を作り、同じタスクの中の記録の変更をまとめて `onChange` を 1 回呼ぶ */
export declare const createDocumentStates: ({ stored, onChange, }: {
    /** 読み込んだ状態（無ければ空の記録） */
    stored: DocumentState | undefined;
    /** 記録が変わったときに呼ぶ関数 */
    onChange: () => void;
}) => DocumentStates;
/** 記録の組を保つ状態にする。部品の開閉は種類が `details`・`tree`・`code`・`row-detail`・`table-tree` のものだけを入れる */
export declare const documentStateOf: (states: DocumentStates) => DocumentState;
export {};
