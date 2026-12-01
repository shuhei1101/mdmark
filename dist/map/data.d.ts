import { type PacketFill, type PacketShape } from "./packet.ts";
import type { MapProblem } from "./spec.ts";
/** 案内の 1 手順 */
export type MapStep = {
    title: string | undefined;
    text: string;
    nodes: string[];
    edges: string[] | undefined;
    enter: string | undefined;
};
/** データの印の色と形状 */
export type MapPacket = {
    color?: string | undefined;
    shape?: PacketShape | undefined;
    fill?: PacketFill | undefined;
};
/** 線の端をつなぐノードの辺 */
export type MapSide = "top" | "right" | "bottom" | "left";
/** ID ごとの配置と見た目の上書き */
export type MapLayoutEntry = {
    align?: string | undefined;
    order?: number | undefined;
    justify?: "start" | "center" | "end" | undefined;
    pos?: {
        x: number;
        y: number;
    } | undefined;
    width?: number | undefined;
    color?: string | undefined;
    line?: string | undefined;
    packet?: MapPacket | undefined;
    ends?: {
        from?: MapSide;
        to?: MapSide;
    } | undefined;
    via?: Array<{
        x: number;
        y: number;
    }> | undefined;
    collapsed?: boolean | undefined;
};
/** ノード・線の説明と、参照する注記の ID の並び（どちらか一方だけでもよい） */
export type MapNote = {
    text?: string | undefined;
    annotations?: string[] | undefined;
};
/** 補足の `notes` のうち説明を持つものを、ID ごとの説明の文にする */
export declare const noteTexts: (notes: Record<string, MapNote>) => Record<string, string>;
/** ER 図の分類（テーブルをまとめるグループ） */
export type MapGroup = {
    title: string;
    tables: string[];
    parent: string | undefined;
};
/** 計画した変更の種類 */
export type MapChange = "added" | "changed" | "removed";
/** 計画した変更の種類（使用できる値） */
export declare const MAP_CHANGES: readonly MapChange[];
/** 補足 */
export type MapData = {
    version: 1;
    notes: Record<string, MapNote>;
    walkthroughs: MapStep[];
    layout: Record<string, MapLayoutEntry>;
    plays_over: number | undefined;
    /** ER 図の分類（分類の ID ごと） */
    groups: Record<string, MapGroup>;
    /** ノード・グループ・線の ID ごとの計画した変更 */
    changes: Record<string, {
        type: MapChange;
    }>;
};
/** 補足のトップレベルのキー */
export declare const MAP_DATA_KEYS: readonly ["version", "notes", "walkthroughs", "layout", "plays_over", "groups", "changes"];
/** 空の補足 */
export declare const emptyMapData: () => MapData;
/**
 * JSON の文字を走査し、オブジェクトのキーと配列の要素のパス（`notes.ghost`・`walkthroughs[0]`）ごとに、
 * 始まる行（0 から）と、元の文字に `--` をそのまま記載した文字列の値のパスを返す。JSON.parse で読めた文字だけを渡す
 */
export declare const jsonPaths: (source: string) => {
    lines: Map<string, number>;
    hyphens: Set<string>;
};
/** 補足の JSON のオブジェクトを読み込み、スキーマに合う部分を MapData にし、合わない箇所を項目にする（line は補足の中の 0 からの行。lines はパスごとの行） */
export declare const parseMapData: (source: string | undefined) => {
    data: MapData;
    problems: MapProblem[];
    lines: Map<string, number>;
};
