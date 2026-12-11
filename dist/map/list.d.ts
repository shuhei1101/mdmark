import type { MapChange } from "./data.ts";
import type { Flowchart } from "./flowchart.ts";
import { type MapListItem } from "./list.part.ts";
import type { Sequence } from "./sequence.ts";
/** 構成図の一覧の項目を作る元 */
type FlowListInput = {
    chart: Flowchart;
    /** 補足の notes の ID ごとの説明 */
    notes: Record<string, string>;
    /** 計画した変更（使用できる値だけ） */
    changes: Record<string, MapChange>;
    /** ノードの種類の名前（種類を持たなければ undefined） */
    kindLabel: (node: string) => string | undefined;
};
/** 構成図の読み取った図から、グループを子を持つ項目、ノードを項目にした入れ子の一覧の項目を Mermaid の記載順で作る */
export declare const flowListItems: ({ chart, notes, changes, kindLabel, }: FlowListInput) => MapListItem[];
/** シーケンス図のメッセージを記載順に「{送信元} → {送信先}: {メッセージ}」の項目（ID はメッセージの番号）にする */
export declare const sequenceListItems: (sequence: Sequence) => MapListItem[];
/** 一覧の表示の項目と名前を作る関数 */
export type MapListSource = {
    items: () => MapListItem[];
    label: () => string;
};
/** 図の枠の一覧の表示のボタンで、表示する枠の中を図と一覧で切り替え、一覧のキー操作を付ける。片付ける関数を返却する */
export declare const attachMapList: ({ range, options: source, }: {
    range: HTMLElement;
    options: MapListSource;
}) => (() => void);
export {};
