import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { type JsonSchema, mergeProperties } from "../src/plugin/setup/keys.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";
import type { DesignDocuments } from "./reference-pages.ts";

/** `{設計書の ID}#{設定のキー}` から、ページに出す既定値を参照する表。既定値が無いキーは持たない */
export type SettingDefaults = ReadonlyMap<string, string>;

/** 既定値の原本のファイル（リポジトリの直下からのパス）と、値の取り出し方 */
export type DefaultSource = {
  path: string;
  kind: "schema" | "extension_manifest" | "sample";
};

/** 設定の設計書の ID から、既定値の原本のファイルを参照する表。環境変数の既定値は、原本のファイルが無いためページの定義が持つ */
const DEFAULT_SOURCES: Readonly<Record<string, DefaultSource>> = {
  "CFG-472-2": { path: "vscode/package.json", kind: "extension_manifest" },
  "CFG-472-3": {
    path: "schemas/mdmark.settings.schema.json",
    kind: "schema",
  },
  "CFG-472-4": { path: "mdmark-style/settings.sample.yaml", kind: "sample" },
};

/** キーの並びの先の値を返却する。途中が無ければ `undefined` */
const valueIn = ({
  value,
  path,
}: {
  value: unknown;
  path: readonly string[];
}): unknown =>
  path.reduce<unknown>(
    (...[current, name]) =>
      isRecord(current) && Object.hasOwn(current, name)
        ? current[name]
        : undefined,
    value,
  );

/** JSON Schema のキーの `default` を返却する。キー自身に無ければ、`default` を持つ最も近い親の値から取り出す。無ければ `undefined` */
export const schemaDefaultOf = ({
  schema,
  resolveRef,
  key,
}: {
  schema: JsonSchema;
  resolveRef: (ref: string) => JsonSchema;
  key: string;
}): unknown => {
  let node: JsonSchema | undefined = schema;
  let value: unknown;
  for (const name of key.split(".")) {
    node = node && mergeProperties({ schema: node, resolveRef })[name];
    value = node?.default ?? valueIn({ value, path: [name] });
  }
  return value;
};

/** 既定値を、ページに出す行内のコードにする。文字列は記載のまま、空の文字列・配列・オブジェクトなどほかの値は JSON で出す */
export const formatDefault = (value: unknown): string =>
  `\`${typeof value === "string" && value !== "" ? value : JSON.stringify(value)}\``;

/** 読み込んだ値が JSON Schema のオブジェクトか（キーの構造は、リポジトリの `schemas/` のファイルのため確認しない） */
const isJsonSchema = (value: unknown): value is JsonSchema => isRecord(value);

/** JSON Schema と、`allOf` が指す同じフォルダの JSON Schema を読み込み、キーから既定値を取り出す関数を返却する */
const readSchemaDefaults = async (
  path: string,
): Promise<(key: string) => unknown> => {
  const readSchema = async (file: string): Promise<JsonSchema> => {
    const value: unknown = JSON.parse(await readFile(file, "utf8"));
    if (!isJsonSchema(value)) {
      throw new TypeError(
        `${file} が JSON Schema のオブジェクトではありません`,
      );
    }
    return value;
  };
  const schema = await readSchema(path);
  const refs = (schema.allOf ?? []).flatMap(({ $ref }) => $ref ?? []);
  const resolved = new Map(
    await Promise.all(
      refs.map(
        async (ref) =>
          [ref, await readSchema(join(dirname(path), ref))] as const,
      ),
    ),
  );
  const resolveRef = (ref: string): JsonSchema => {
    const found = resolved.get(ref);
    if (found === undefined) {
      throw new Error(`${path} の ${ref} を解決できません`);
    }
    return found;
  };
  return (key) => schemaDefaultOf({ schema, resolveRef, key });
};

/** 既定値の原本を読み込み、キーから既定値を取り出す関数を返却する */
const readDefaults = async ({
  root,
  source,
}: {
  root: string;
  source: DefaultSource;
}): Promise<(key: string) => unknown> => {
  const path = join(root, source.path);
  switch (source.kind) {
    case "schema":
      return await readSchemaDefaults(path);
    case "extension_manifest": {
      const manifest: unknown = JSON.parse(await readFile(path, "utf8"));
      return (key) =>
        valueIn({
          value: manifest,
          path: ["contributes", "configuration", "properties", key, "default"],
        });
    }
    case "sample": {
      const sample: unknown = parse(await readFile(path, "utf8"));
      return (key) => valueIn({ value: sample, path: key.split(".") });
    }
    default:
      return source.kind satisfies never;
  }
};

/** 設定の設計書の全てのキーの既定値を、JSON Schema・VS Code 拡張機能の定義・設定の見本から読み込む */
export const loadSettingDefaults = async ({
  root,
  documents,
}: {
  root: string;
  documents: DesignDocuments;
}): Promise<SettingDefaults> => {
  const entries = await Promise.all(
    Object.entries(DEFAULT_SOURCES).map(async ([id, source]) => {
      const settings = documents.get(id)?.["settings"];
      if (!Array.isArray(settings)) {
        return [];
      }
      const defaultOf = await readDefaults({ root, source });
      return settings.filter(isRecord).flatMap(({ key }) => {
        const value = typeof key === "string" ? defaultOf(key) : undefined;
        return value === undefined
          ? []
          : [[`${id}#${String(key)}`, formatDefault(value)] as const];
      });
    }),
  );
  return new Map(entries.flat());
};
