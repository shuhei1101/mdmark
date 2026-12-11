import type { PacketStyle } from "./packet.ts";
/** map の書き方の誤りの項目の種類（点検のずれの種類と同じ名前） */
export type MapProblemKind =
  | "map_invalid"
  | "map_unknown_ref"
  | "map_unknown_key"
  | "map_retired_key"
  | "map_invalid_value"
  | "map_unknown_icon"
  | "map_unknown_class"
  | "map_unknown_line"
  | "map_ambiguous_ref"
  | "annotation_undefined";

/** 読み取りと点検が返す、書き方の誤り 1 件 */
export type MapProblem = {
  kind: MapProblemKind;
  /** 範囲の中の行（読み取ったソースの 0 から）。範囲の全体を指すときは無い */
  line?: number | undefined;
  /** 書き方の警告と点検の内容に出す 1 文（直し方を含む） */
  message: string;
};

/** ノードの形状 */
export type MapShape = "rounded" | "rect" | "pill" | "double";

/** 設定の map.kinds の 1 つの値 */
export type MapKind = {
  label?: string | undefined;
  icon?: string | undefined;
  shape?: MapShape | undefined;
  color?: string | undefined;
};

/** 設定の map.lines の 1 つの値 */
export type MapLine = {
  dash?: "solid" | "dashed" | "dotted" | "dash-dot" | "long-dash" | undefined;
  width?: "thin" | "normal" | "thick" | undefined;
  head?: "filled" | "open" | "none" | undefined;
  color?: string | undefined;
};

/** 既定を当てた設定の map */
export type ResolvedMapConfig = {
  node_fit: "height" | "width";
  url_state: boolean;
  kinds: Record<string, MapKind>;
  lines: Record<string, MapLine>;
  packets: PacketStyle;
};

/** マーカーの引数（A-128 の構成の JSON のオブジェクト） */
export type MapArgs = {
  title?: string | undefined;
  focus?: string | undefined;
  collapse?: { open: boolean; title: string | undefined } | undefined;
  /** マインドマップの配置（無ければ `tidy`） */
  arrange?: MapMindmapArrange | undefined;
};

/** マーカーの JSON のオブジェクトで読むキー */
export const MAP_ARG_KEYS = ["title", "focus", "collapse", "arrange"] as const;

/** マーカーの `arrange` に記載できる値 */
export const MAP_MINDMAP_ARRANGES = ["tidy", "radial"] as const;

/** マーカーの `arrange` で選ぶマインドマップの配置 */
export type MapMindmapArrange = (typeof MAP_MINDMAP_ARRANGES)[number];

/** 読まずに map_retired_key の項目にするマーカーのキー */
export const RETIRED_MAP_ARG_KEYS = ["play", "interval"] as const;

/** 値の型が合わないときの項目 */
const invalidArg = ({
  key,
  expected,
}: {
  key: string;
  expected: string;
}): MapProblem => ({
  kind: "map_invalid_value",
  message: `マーカーの引数 \`${key}\` は${expected}で記載してください。既定の値で描いています。`,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** JSON を読む（読めなければ `undefined`） */
const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** マーカーの引数のキー 1 つの読み方。読めたら `args` に入れて `true` を返却する */
type MapArgReader = {
  /** 読めないときの項目に出す、記載できる値 */
  expected: string;
  read: (...args: [item: unknown, args: MapArgs]) => boolean;
  /** 読めないときの項目（無ければ `expected` で作る） */
  invalid?: (item: unknown) => MapProblem;
};

/** `arrange` に記載できる値か */
const isMindmapArrange = (item: unknown): item is MapMindmapArrange =>
  (MAP_MINDMAP_ARRANGES as readonly unknown[]).includes(item);

/** 空でない文字か */
const isNonEmptyText = (item: unknown): item is string =>
  typeof item === "string" && item !== "";

/** `collapse` の引数の構造か */
const isCollapseArg = (
  item: unknown,
): item is { open?: boolean; title?: string } =>
  isRecord(item) &&
  (item.open === undefined || typeof item.open === "boolean") &&
  (item.title === undefined || typeof item.title === "string");

/** キーごとのマーカーの引数の読み方 */
const MAP_ARG_READERS = {
  title: {
    expected: "空でない文字",
    read: (...[item, args]) => {
      if (!isNonEmptyText(item)) return false;
      args.title = item;
      return true;
    },
  },
  focus: {
    expected: "空でない文字",
    read: (...[item, args]) => {
      if (!isNonEmptyText(item)) return false;
      args.focus = item;
      return true;
    },
  },
  collapse: {
    expected: ' `{"open": false, "title": "見出し"}` の構造',
    read: (...[item, args]) => {
      if (!isCollapseArg(item)) return false;
      args.collapse = {
        open: item.open === true,
        title: typeof item.title === "string" ? item.title : undefined,
      };
      return true;
    },
  },
  arrange: {
    expected: MAP_MINDMAP_ARRANGES.map((value) => `\`${value}\``).join("・"),
    read: (...[item, args]) => {
      if (!isMindmapArrange(item)) return false;
      args.arrange = item;
      return true;
    },
    invalid: (item) => ({
      kind: "map_invalid_value",
      message: `マーカーの引数 \`arrange\` の値 \`${JSON.stringify(item)}\` は読めません。${MAP_MINDMAP_ARRANGES.map((value) => `\`${value}\``).join("・")} のどれかを記載してください。既定の配置 \`tidy\` で描いています。`,
    }),
  },
} satisfies Record<string, MapArgReader>;

/** マーカーの引数の文字を JSON のオブジェクトとして読み、知っているキーだけを MapArgs にする */
export const parseMapArgs = (
  source: string,
): {
  args: MapArgs;
  normalized: string;
  problems: MapProblem[];
  unknownKeys: string[];
} => {
  const args: MapArgs = {};
  const problems: MapProblem[] = [];
  const unknownKeys: string[] = [];
  const known: Record<string, unknown> = {};
  const text = source.trim();
  if (text === "") {
    return { args, normalized: "{}", problems, unknownKeys };
  }
  const value = parseJson(text);
  if (!isRecord(value)) {
    problems.push({
      kind: "map_invalid_value",
      message: `マーカーの引数 \`${text}\` を JSON のオブジェクトとして読めません。\`{"title": "全体の構成"}\` のように、キーと文字を二重引用符で囲んで記載してください。`,
    });
    return { args, normalized: "{}", problems, unknownKeys };
  }
  const retired = Object.keys(value).filter((key) =>
    (RETIRED_MAP_ARG_KEYS as readonly string[]).includes(key),
  );
  if (retired.length > 0)
    problems.push({
      kind: "map_retired_key",
      message: `<!-- map --> の引数 ${retired.join("・")} は廃止しました。mdmark upgrade を実行すると削除します。この引数を読まずに描いています。`,
    });
  for (const [key, item] of Object.entries(value)) {
    if (retired.includes(key)) continue;
    if (!Object.hasOwn(MAP_ARG_READERS, key)) {
      unknownKeys.push(key);
      continue;
    }
    const reader: MapArgReader =
      MAP_ARG_READERS[key as keyof typeof MAP_ARG_READERS];
    if (reader.read(item, args)) known[key] = item;
    else
      problems.push(
        reader.invalid?.(item) ??
          invalidArg({ key, expected: reader.expected }),
      );
  }
  return { args, normalized: JSON.stringify(known), problems, unknownKeys };
};
