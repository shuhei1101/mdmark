import { defined, oneOf } from "../shared/narrow.logic.ts";
import {
  PACKET_FILLS,
  PACKET_SHAPES,
  type PacketFill,
  type PacketShape,
} from "./packet.ts";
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
  pos?: { x: number; y: number } | undefined;
  width?: number | undefined;
  color?: string | undefined;
  line?: string | undefined;
  packet?: MapPacket | undefined;
  ends?: { from?: MapSide; to?: MapSide } | undefined;
  via?: Array<{ x: number; y: number }> | undefined;
  collapsed?: boolean | undefined;
};

/** ノード・線の説明と、参照する注記の ID の並び（どちらか一方だけでもよい） */
export type MapNote = {
  text?: string | undefined;
  annotations?: string[] | undefined;
};

/** 補足の `notes` のうち説明を持つものを、ID ごとの説明の文にする */
export const noteTexts = (
  notes: Record<string, MapNote>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(notes).flatMap(([id, note]) =>
      note.text === undefined ? [] : [[id, note.text]],
    ),
  );

/** ER 図の分類（テーブルをまとめるグループ） */
export type MapGroup = {
  title: string;
  tables: string[];
  parent: string | undefined;
};

/** 計画した変更の種類 */
export type MapChange = "added" | "changed" | "removed";

/** 計画した変更の種類（使用できる値） */
export const MAP_CHANGES: readonly MapChange[] = [
  "added",
  "changed",
  "removed",
];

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
  changes: Record<string, { type: MapChange }>;
};

/** 補足のトップレベルのキー */
export const MAP_DATA_KEYS = [
  "version",
  "notes",
  "walkthroughs",
  "layout",
  "plays_over",
  "groups",
  "changes",
] as const;
const GROUP_KEYS = ["title", "tables", "parent"];
const CHANGE_KEYS = ["type"];
const STEP_KEYS = ["title", "text", "nodes", "edges", "enter"];
const LAYOUT_KEYS = [
  "align",
  "order",
  "justify",
  "pos",
  "width",
  "color",
  "line",
  "packet",
  "ends",
  "via",
  "collapsed",
];
const SIDES: readonly MapSide[] = ["top", "right", "bottom", "left"];
const JUSTIFIES = ["start", "center", "end"] as const;

/** 空の補足 */
export const emptyMapData = (): MapData => ({
  version: 1,
  notes: {},
  walkthroughs: [],
  layout: {},
  plays_over: undefined,
  groups: {},
  changes: {},
});

/**
 * JSON の文字を走査し、オブジェクトのキーと配列の要素のパス（`notes.ghost`・`walkthroughs[0]`）ごとに、
 * 始まる行（0 から）と、元の文字に `--` をそのまま記載した文字列の値のパスを返す。JSON.parse で読めた文字だけを渡す
 */
export const jsonPaths = (
  source: string,
): { lines: Map<string, number>; hyphens: Set<string> } => {
  const value = (path: string): void => {
    skip();
    const char = source[at];
    if (char === "{" || char === "[") {
      container({ char, path });
    } else if (char === '"') {
      const start = at;
      readString();
      if (source.slice(start, at).includes("--")) hyphens.add(path);
    } else {
      while (
        at < source.length &&
        !/[,\]}\s]/.test(defined(source[at]) satisfies string)
      )
        at += 1;
    }
  };
  const lines = new Map<string, number>();
  const hyphens = new Set<string>();
  let at = 0;
  let line = 0;
  const skip = () => {
    while (
      at < source.length &&
      /\s/.test(defined(source[at]) satisfies string)
    ) {
      if (source[at] === "\n") line += 1;
      at += 1;
    }
  };
  const readString = (): string => {
    const start = at;
    at += 1;
    while (at < source.length && source[at] !== '"')
      at += source[at] === "\\" ? 2 : 1;
    at += 1;
    const value: unknown = JSON.parse(source.slice(start, at));
    return String(value);
  };
  /** オブジェクトのキーか配列の要素のパスを、始まる行とともに記録する */
  const childPath = ({
    char,
    context,
  }: {
    char: string;
    context: { path: string; index: number };
  }): string => {
    const { path, index } = context;
    if (char !== "{") {
      const child = `${path}[${String(index)}]`;
      lines.set(child, line);
      return child;
    }
    const keyLine = line;
    const key = readString();
    const child = path === "" ? key : `${path}.${key}`;
    lines.set(child, keyLine);
    skip();
    at += 1;
    return child;
  };
  /** オブジェクトか配列の中を走査する */
  const container = ({ char, path }: { char: string; path: string }): void => {
    const close = char === "{" ? "}" : "]";
    at += 1;
    skip();
    let index = 0;
    while (at < source.length && source[at] !== close) {
      value(childPath({ char, context: { path, index } }));
      index += 1;
      skip();
      if (source[at] === ",") at += 1;
      skip();
    }
    at += 1;
  };
  value("");
  return { lines, hyphens };
};

/** JSON.parse のエラーの文から、補足の中の行（0 から）を求める */
const errorLine = ({
  source,
  error,
}: {
  source: string;
  error: unknown;
}): number | undefined => {
  const message = error instanceof Error ? error.message : "";
  const lineMatch = /line (\d+)/.exec(message);
  if (lineMatch) return Number(lineMatch[1]) - 1;
  const position = /position (\d+)/.exec(message);
  if (!position) return undefined;
  return source.slice(0, Number(position[1])).split("\n").length - 1;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 補足を読むときに、項目とパスごとの行を持つ読み手 */
type DataReader = {
  problems: MapProblem[];
  lines: Map<string, number>;
  /** 元の文字に `--` をそのまま記載した文字列の値のパス */
  hyphens: Set<string>;
};

/** 値の型が合わない項目を足す */
const invalid = ({
  reader,
  path,
  expected,
}: {
  reader: DataReader;
  path: string;
  expected: string;
}): void => {
  reader.problems.push({
    kind: "map_invalid_value",
    line: reader.lines.get(path),
    message: `補足の \`${path}\` は${expected}で記載してください。`,
  });
};

/** 知らないキーの項目を足す */
const unknownKey = ({
  reader,
  item,
}: {
  reader: DataReader;
  item: { path: string; key: string; keys: readonly string[] };
}): void => {
  const { path, key, keys } = item;
  reader.problems.push({
    kind: "map_unknown_key",
    line: reader.lines.get(path === "" ? key : `${path}.${key}`),
    message: `補足${path === "" ? "" : `の \`${path}\``}に知らないキー \`${key}\` があります。使用できるキーは ${keys.map((name) => `\`${name}\``).join("・")} です。`,
  });
};

/** 文字の値。元の文字に `--` をそのまま記載していれば項目にする */
const readText = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): string | undefined => {
  if (typeof value !== "string") {
    invalid({ reader, path, expected: "文字" });
    return undefined;
  }
  if (reader.hyphens.has(path)) {
    reader.problems.push({
      kind: "map_invalid_value",
      line: reader.lines.get(path),
      message: `補足の \`${path}\` に \`--\` をそのまま記載しています。HTML コメントを閉じてしまうため、\`--\` をそのまま記載せずに 2 つ目の \`-\` を JSON の Unicode エスケープで記載してください。`,
    });
    return undefined;
  }
  return value;
};

/** ID の配列（読めない ID は除く） */
const readIds = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): string[] | undefined => {
  if (!Array.isArray(value)) {
    invalid({ reader, path, expected: "ID の配列" });
    return undefined;
  }
  const out: string[] = [];
  for (const [i, item] of value.entries()) {
    const id = readText({ reader, value: item, path: `${path}[${String(i)}]` });
    if (id !== undefined) out.push(id);
  }
  return out;
};

/** 数の値 */
const readNumber = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  invalid({ reader, path, expected: "数" });
  return undefined;
};

/** `{"x", "y"}` の値 */
const readPoint = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): { x: number; y: number } | undefined => {
  if (!isObject(value)) {
    invalid({ reader, path, expected: ' `{"x", "y"}` ' });
    return undefined;
  }
  const x = readNumber({ reader, value: value["x"], path: `${path}.x` });
  const y = readNumber({ reader, value: value["y"], path: `${path}.y` });
  return x === undefined || y === undefined ? undefined : { x, y };
};

/** 選べる値のどれか */
const readChoice = <T extends string>({
  reader,
  value,
  place,
}: {
  reader: DataReader;
  value: unknown;
  place: { path: string; choices: readonly T[] };
}): T | undefined => {
  const { path, choices } = place;
  if (oneOf(choices)(value)) return value;
  invalid({
    reader,
    path,
    expected: ` ${choices.map((name) => `\`${name}\``).join("・")} `,
  });
  return undefined;
};

/** 線の両端の辺 */
const readEnds = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): MapLayoutEntry["ends"] | undefined => {
  if (!isObject(value)) {
    invalid({
      reader,
      path,
      expected: ' `{"from": {"side"}, "to": {"side"}}` ',
    });
    return undefined;
  }
  const out: { from?: MapSide; to?: MapSide } = {};
  for (const end of ["from", "to"] as const) {
    const item = value[end];
    if (item === undefined) continue;
    if (!isObject(item)) {
      invalid({ reader, path: `${path}.${end}`, expected: ' `{"side"}` ' });
      return undefined;
    }
    const side = readChoice<MapSide>({
      reader,
      value: item["side"],
      place: {
        path: `${path}.${end}.side`,
        choices: SIDES,
      },
    });
    if (side === undefined) return undefined;
    out[end] = side;
  }
  return out;
};

/** データの印の色と形状 */
const readPacket = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): MapPacket | undefined => {
  if (!isObject(value)) {
    invalid({ reader, path, expected: ' `{"color", "shape", "fill"}` ' });
    return undefined;
  }
  const out: MapPacket = {};
  if (value["color"] !== undefined)
    out.color = readText({
      reader,
      value: value["color"],
      path: `${path}.color`,
    });
  if (value["shape"] !== undefined)
    out.shape = readChoice({
      reader,
      value: value["shape"],
      place: {
        path: `${path}.shape`,
        choices: [...PACKET_SHAPES],
      },
    });
  if (value["fill"] !== undefined)
    out.fill = readChoice({
      reader,
      value: value["fill"],
      place: {
        path: `${path}.fill`,
        choices: [...PACKET_FILLS],
      },
    });
  return out;
};

/** 線が通る点の並び */
const readVia = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): Array<{ x: number; y: number }> | undefined => {
  if (!Array.isArray(value)) {
    invalid({ reader, path, expected: ' `[{"x", "y"}]` ' });
    return undefined;
  }
  const points = value.map((...[item, i]) =>
    readPoint({ reader, value: item, path: `${path}[${String(i)}]` }),
  );
  return points.every((item) => item !== undefined)
    ? (points satisfies Array<{ x: number; y: number }>)
    : undefined;
};

/** layout のキーごとの値の読み方 */
const LAYOUT_FIELD_READERS: Record<
  string,
  (args: { reader: DataReader; field: unknown; at: string }) => MapLayoutEntry
> = {
  align: ({ reader, field, at }) => ({
    align: readText({ reader, value: field, path: at }),
  }),
  color: ({ reader, field, at }) => ({
    color: readText({ reader, value: field, path: at }),
  }),
  line: ({ reader, field, at }) => ({
    line: readText({ reader, value: field, path: at }),
  }),
  order: ({ reader, field, at }) => ({
    order: readNumber({ reader, value: field, path: at }),
  }),
  width: ({ reader, field, at }) => ({
    width: readNumber({ reader, value: field, path: at }),
  }),
  justify: ({ reader, field, at }) => ({
    justify: readChoice({
      reader,
      value: field,
      place: { path: at, choices: JUSTIFIES },
    }),
  }),
  pos: ({ reader, field, at }) => ({
    pos: readPoint({ reader, value: field, path: at }),
  }),
  packet: ({ reader, field, at }) => ({
    packet: readPacket({ reader, value: field, path: at }),
  }),
  ends: ({ reader, field, at }) => ({
    ends: readEnds({ reader, value: field, path: at }),
  }),
  via: ({ reader, field, at }) => ({
    via: readVia({ reader, value: field, path: at }),
  }),
  collapsed: ({ reader, field, at }) => {
    if (typeof field === "boolean") return { collapsed: field };
    invalid({ reader, path: at, expected: "真偽値" });
    return {};
  },
};

/** layout の ID ごとの上書き（読めない値のキーは持たない） */
const readLayoutEntry = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: Record<string, unknown>;
  path: string;
}): MapLayoutEntry => {
  const entry: MapLayoutEntry = {};
  for (const [name, field] of Object.entries(value)) {
    if (Object.hasOwn(LAYOUT_FIELD_READERS, name)) {
      const read: (typeof LAYOUT_FIELD_READERS)[string] = defined(
        LAYOUT_FIELD_READERS[name],
      );
      Object.assign(entry, read({ reader, field, at: `${path}.${name}` }));
    } else unknownKey({ reader, item: { path, key: name, keys: LAYOUT_KEYS } });
  }
  for (const [key, field] of Object.entries(entry))
    if (field === undefined) Reflect.deleteProperty(entry, key);
  return entry;
};

/** 手順のキー 1 つを読んで `out` に入れる。本文が読めなければ `false` を返却する */
const applyStepField = ({
  reader,
  out,
  item,
}: {
  reader: DataReader;
  out: MapStep;
  item: { name: string; field: unknown; path: string };
}): boolean => {
  const { name, field, path } = item;
  if (name === "title")
    out.title = readText({ reader, value: field, path: `${path}.title` });
  else if (name === "text") {
    const body = readText({ reader, value: field, path: `${path}.text` });
    if (body === undefined) return false;
    out.text = body;
  } else if (name === "nodes")
    out.nodes = readIds({ reader, value: field, path: `${path}.nodes` }) ?? [];
  else if (name === "edges")
    out.edges = readIds({ reader, value: field, path: `${path}.edges` });
  else if (name === "enter")
    out.enter = readText({ reader, value: field, path: `${path}.enter` });
  else unknownKey({ reader, item: { path, key: name, keys: STEP_KEYS } });
  return true;
};

/** 案内の 1 手順（本文が読めなければ `undefined`） */
const readStep = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): MapStep | undefined => {
  if (!isObject(value)) {
    invalid({ reader, path, expected: " JSON のオブジェクト " });
    return undefined;
  }
  const out: MapStep = {
    title: undefined,
    text: "",
    nodes: [],
    edges: undefined,
    enter: undefined,
  };
  let ok = true;
  for (const [name, field] of Object.entries(value)) {
    if (!applyStepField({ reader, out, item: { name, field, path } }))
      ok = false;
  }
  return ok ? out : undefined;
};

/** 説明か注記の ID の並びの、少なくとも一方を持つ notes の 1 件（読めなければ `undefined`） */
const readNote = ({
  reader,
  note,
  path,
}: {
  reader: DataReader;
  note: unknown;
  path: string;
}): MapNote | undefined => {
  if (!isObject(note)) {
    invalid({ reader, path, expected: ' `{"text": 説明の文}` ' });
    return undefined;
  }
  if (note["text"] === undefined && note["annotations"] === undefined) {
    invalid({
      reader,
      path,
      expected: ' `{"text": 説明の文}` か `{"annotations": [注記の ID]}` ',
    });
    return undefined;
  }
  const parsed: MapNote = {};
  if (note["text"] !== undefined) {
    const body = readText({
      reader,
      value: note["text"],
      path: `${path}.text`,
    });
    if (body === undefined) return undefined;
    parsed.text = body;
  }
  if (note["annotations"] === undefined) return parsed;
  const ids = note["annotations"];
  if (!Array.isArray(ids) || !ids.every((item) => typeof item === "string")) {
    invalid({
      reader,
      path: `${path}.annotations`,
      expected: " 注記の ID の配列 ",
    });
    return undefined;
  }
  parsed.annotations = ids;
  return parsed;
};

/** notes を読んで `data` に入れる */
const readNotes = ({
  reader,
  value,
  data,
}: {
  reader: DataReader;
  value: unknown;
  data: MapData;
}): void => {
  if (!isObject(value)) {
    invalid({ reader, path: "notes", expected: ' ID ごとの `{"text"}` ' });
    return;
  }
  for (const [id, note] of Object.entries(value)) {
    const parsed = readNote({ reader, note, path: `notes.${id}` });
    if (parsed !== undefined) data.notes[id] = parsed;
  }
};

/** walkthroughs を読んで `data` に入れる */
const readWalkthroughs = ({
  reader,
  value,
  data,
}: {
  reader: DataReader;
  value: unknown;
  data: MapData;
}): void => {
  if (!Array.isArray(value)) {
    invalid({ reader, path: "walkthroughs", expected: "手順の配列" });
    return;
  }
  for (const [i, item] of value.entries()) {
    const parsed = readStep({
      reader,
      value: item,
      path: `walkthroughs[${String(i)}]`,
    });
    if (parsed) data.walkthroughs.push(parsed);
  }
};

/** layout を読んで `data` に入れる */
const readLayout = ({
  reader,
  value,
  data,
}: {
  reader: DataReader;
  value: unknown;
  data: MapData;
}): void => {
  if (!isObject(value)) {
    invalid({ reader, path: "layout", expected: " ID ごとの上書き " });
    return;
  }
  for (const [id, entry] of Object.entries(value)) {
    const path = `layout.${id}`;
    if (isObject(entry))
      data.layout[id] = readLayoutEntry({ reader, value: entry, path });
    else invalid({ reader, path, expected: " JSON のオブジェクト " });
  }
};

/** 分類の 1 件のキー（知らないキーは項目にする） */
const readGroupFields = ({
  reader,
  group,
  path,
}: {
  reader: DataReader;
  group: Record<string, unknown>;
  path: string;
}): Partial<MapGroup> => {
  const out: Partial<MapGroup> = {};
  for (const [name, field] of Object.entries(group)) {
    if (name === "title") {
      const title = readText({ reader, value: field, path: `${path}.title` });
      if (title !== undefined) out.title = title;
    } else if (name === "tables") {
      const tables = readIds({ reader, value: field, path: `${path}.tables` });
      if (tables !== undefined) out.tables = tables;
    } else if (name === "parent")
      out.parent = readText({ reader, value: field, path: `${path}.parent` });
    else unknownKey({ reader, item: { path, key: name, keys: GROUP_KEYS } });
  }
  return out;
};

/** 分類の 1 件（名前とテーブルが読めなければ `undefined`） */
const readGroup = ({
  reader,
  group,
  path,
}: {
  reader: DataReader;
  group: unknown;
  path: string;
}): MapGroup | undefined => {
  if (!isObject(group)) {
    invalid({ reader, path, expected: ' `{"title", "tables"}` ' });
    return undefined;
  }
  const { title, tables, parent } = readGroupFields({ reader, group, path });
  if (title === undefined && group["title"] === undefined)
    invalid({ reader, path: `${path}.title`, expected: "文字" });
  if (tables === undefined && group["tables"] === undefined)
    invalid({ reader, path: `${path}.tables`, expected: "テーブル名の配列" });
  if (title === undefined || tables === undefined) return undefined;
  return { title, tables, parent };
};

/** groups を読んで `data` に入れる */
const readGroups = ({
  reader,
  value,
  data,
}: {
  reader: DataReader;
  value: unknown;
  data: MapData;
}): void => {
  if (!isObject(value)) {
    invalid({
      reader,
      path: "groups",
      expected: ' 分類の ID ごとの `{"title", "tables"}` ',
    });
    return;
  }
  for (const [id, group] of Object.entries(value)) {
    const parsed = readGroup({ reader, group, path: `groups.${id}` });
    if (parsed !== undefined) data.groups[id] = parsed;
  }
};

/** changes の 1 件（読めなければ `undefined`） */
const readChange = ({
  reader,
  value,
  path,
}: {
  reader: DataReader;
  value: unknown;
  path: string;
}): { type: MapChange } | undefined => {
  if (!isObject(value)) {
    invalid({ reader, path, expected: ' `{"type": 変更の種類}` ' });
    return undefined;
  }
  let type: MapChange | undefined;
  for (const [name, field] of Object.entries(value)) {
    if (name === "type")
      type = readChoice<MapChange>({
        reader,
        value: field,
        place: {
          path: `${path}.type`,
          choices: MAP_CHANGES,
        },
      });
    else unknownKey({ reader, item: { path, key: name, keys: CHANGE_KEYS } });
  }
  if (type === undefined && value["type"] === undefined)
    invalid({
      reader,
      path: `${path}.type`,
      expected: ` ${MAP_CHANGES.map((name) => `\`${name}\``).join("・")} `,
    });
  return type === undefined ? undefined : { type };
};

/** changes を読んで `data` に入れる */
const readChanges = ({
  reader,
  value,
  data,
}: {
  reader: DataReader;
  value: unknown;
  data: MapData;
}): void => {
  if (!isObject(value)) {
    invalid({ reader, path: "changes", expected: ' ID ごとの `{"type"}` ' });
    return;
  }
  for (const [id, change] of Object.entries(value)) {
    const parsed = readChange({ reader, value: change, path: `changes.${id}` });
    if (parsed !== undefined) data.changes[id] = parsed;
  }
};

/** トップレベルのキー 1 つを読んで `data` に入れる */
const readRootKey = ({
  reader,
  data,
  item,
}: {
  reader: DataReader;
  data: MapData;
  item: { key: string; value: unknown };
}): void => {
  const { key, value } = item;
  switch (key) {
    case "version":
      if (value !== 1) invalid({ reader, path: "version", expected: " `1` " });
      return;
    case "notes":
      readNotes({ reader, value, data });
      return;
    case "walkthroughs":
      readWalkthroughs({ reader, value, data });
      return;
    case "layout":
      readLayout({ reader, value, data });
      return;
    case "plays_over": {
      const target = readNumber({ reader, value, path: "plays_over" });
      if (target !== undefined) data.plays_over = target;
      return;
    }
    case "groups":
      readGroups({ reader, value, data });
      return;
    case "changes":
      readChanges({ reader, value, data });
      return;
    default:
      unknownKey({ reader, item: { path: "", key, keys: MAP_DATA_KEYS } });
  }
};

/** 補足の JSON のオブジェクトを読み込み、スキーマに合う部分を MapData にし、合わない箇所を項目にする（line は補足の中の 0 からの行。lines はパスごとの行） */
export const parseMapData = (
  source: string | undefined,
): { data: MapData; problems: MapProblem[]; lines: Map<string, number> } => {
  const data = emptyMapData();
  const problems: MapProblem[] = [];
  if (source === undefined || source.trim() === "")
    return { data, problems, lines: new Map() };
  let root: unknown;
  try {
    root = JSON.parse(source);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    problems.push({
      kind: "map_invalid_value",
      line: errorLine({ source, error }),
      message: `補足を JSON のオブジェクトとして読めません（${reason}）。\`<!-- map-data: {"version": 1} -->\` のように JSON のオブジェクトで記載してください。`,
    });
    return { data, problems, lines: new Map() };
  }
  if (!isObject(root)) {
    problems.push({
      kind: "map_invalid_value",
      line: 0,
      message:
        '補足は JSON のオブジェクト（`{"version": 1}` など）で記載してください。',
    });
    return { data, problems, lines: new Map() };
  }
  const { lines, hyphens } = jsonPaths(source);
  const reader: DataReader = { problems, lines, hyphens };
  for (const [key, value] of Object.entries(root))
    readRootKey({ reader, data, item: { key, value } });
  return { data, problems, lines };
};
