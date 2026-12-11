import type { MapChange } from "./data.ts";
/** 部品『mapの一覧』の項目 */
export type MapListItem = {
    /** ノード・グループの ID かメッセージの番号 */
    id: string;
    /** 名前かメッセージの項目の文字 */
    name: string;
    /** 種類の名前 */
    kind?: string | undefined;
    /** 補足の notes の説明 */
    note?: string | undefined;
    /** 出る線の文字 */
    out: string[];
    /** 計画した変更 */
    change?: MapChange | undefined;
    /** グループの中の項目 */
    children?: MapListItem[] | undefined;
};
/** 部品『mapの一覧』の引数 */
export type MapListArgs = {
    /** 一覧のスクリーンリーダー向けの名前 */
    label: string;
    items: MapListItem[];
    /** 閉じた子を持つ項目の ID */
    collapsed?: string[] | undefined;
    /** `tabindex="0"` を持たせる項目の ID（省くと最初の項目） */
    focused?: string | undefined;
};
/** 部品設計『mapの一覧』の HTML を返却する（DOM を使用しない） */
export declare const renderMapList: ({ collapsed, focused, items, label, }: MapListArgs) => string;
