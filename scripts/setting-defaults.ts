import type { JsonSchema } from "../src/plugin/setup/keys.ts";
import type { DesignDocuments } from "./reference-pages.ts";

/** `{設計書の ID}#{設定のキー}` から、ページに出す既定値を参照する表。既定値が無いキーは持たない */
export type SettingDefaults = ReadonlyMap<string, string>;

/** 既定値の原本のファイル（リポジトリの直下からのパス）と、値の取り出し方 */
export type DefaultSource = {
  path: string;
  kind: "schema" | "extension_manifest" | "sample";
};

/** JSON Schema のキーの `default` を返却する。キー自身に無ければ、`default` を持つ最も近い親の値から取り出す。無ければ `undefined` */
export const schemaDefaultOf = (_args: {
  schema: JsonSchema;
  resolveRef: (ref: string) => JsonSchema;
  key: string;
}): unknown => {
  throw new Error("未実装");
};

/** 既定値を、ページに出す文字にする。空のオブジェクトと配列・空の文字列も JSON の記載のまま出す */
export const formatDefault = (_value: unknown): string => {
  throw new Error("未実装");
};

/** 設定の設計書の全てのキーの既定値を、JSON Schema・VS Code 拡張機能の定義・設定の見本から読み込む */
export const loadSettingDefaults = async (_args: {
  root: string;
  documents: DesignDocuments;
}): Promise<SettingDefaults> => {
  throw new Error("未実装");
};
