import { isRecord, oneOf } from "../shared/narrow.logic.ts";
/** map の構成図のノード */
export type MdmarkDiagramNode = {
  /** 線が端に指す id */
  id: string;
  /** 左上の x（px） */
  x: number;
  /** 左上の y（px） */
  y: number;
  /** 幅（px） */
  w: number;
  /** 高さ（px） */
  h: number;
  /** 名前 */
  name: string;
  /** 補足 */
  sub?: string;
  /** ノードの右上のマーカーに出す説明（補足の `notes`） */
  hint?: string;
  /** 許可したリンク先 */
  href?: string;
  /** 名前の上に描く画像の URL（`data:`・相対パス・`http:`・`https:` のときだけ描く） */
  img?: string;
  /** 設定の map.kinds の種類（種類の行の名前・アイコン・構造・色） */
  style: MdmarkNodeStyle;
  /** Mermaid の形状の輪郭。省いたノードは、種類の構造の枠線で描く */
  outline?: MdmarkNodeOutline;
};

/** ノードに重ねる、Mermaid の形状の輪郭（SVG の path の `d`。座標はノードの左上から） */
export type MdmarkNodeOutline = {
  /** 面と枠線 */
  face: string;
  /** 面の後ろに重ねる面 */
  back: string[];
  /** 面の中の線 */
  lines: string[];
  /** 枠線の色で塗る部分 */
  solid: string[];
  /** 選択とフォーカスの線を沿わせる範囲 */
  ring: string;
  /** 枠線を描くか（`text`・`datastore`・括弧の形状は、面に枠線を持たない） */
  bordered: boolean;
  /** 色を指定しない場合に、面を塗らないか */
  clear: boolean;
  /** 文字の余白（px。上・右・下・左） */
  padding: [number, number, number, number];
  /** 文字を左右の中央に寄せるか */
  centered: boolean;
  /** 名前を図に描かず、ツールチップに出すか */
  unnamed: boolean;
  /** 輪郭の外側に配置する、説明のマーカーと変更のバッジの左上（持たない場合は、四角と同じ位置） */
  infoAt?: [number, number];
  badgeAt?: [number, number];
};

/** map の構成図のノードの種類（種類の行の名前・Lucide のアイコンの名前・構造・色の名前） */
export type MdmarkNodeStyle = {
  label?: string | undefined;
  icon?: string | undefined;
  shape?:
    | "rounded"
    | "rect"
    | "pill"
    | "double"
    | MdmarkMermaidShape
    | undefined;
  color?: string | undefined;
  /** Mermaid の `style`・`classDef` の面・枠線・名前の文字の色（CSS の色のまま） */
  fill?: string | undefined;
  stroke?: string | undefined;
  text?: string | undefined;
};

/** map の構成図のノードの、Mermaid の記法で指定する形状 */
export type MdmarkMermaidShape =
  | "lean-right"
  | "lean-left"
  | "trapezoid"
  | "trapezoid-alt"
  | "double-circle"
  | "doc"
  | "cylinder";

/** map の構成図の線の種類（模様・太さ・矢じり・色の名前） */
export type MdmarkWireStyle = {
  dash?: "solid" | "dashed" | "dotted" | "dash-dot" | "long-dash" | undefined;
  width?: "thin" | "normal" | "thick" | undefined;
  head?: "filled" | "open" | "none" | undefined;
  color?: string | undefined;
  /** 両端に矢じりを付けるか（`<-->`） */
  both?: boolean | undefined;
  /** Mermaid の `linkStyle` の線と線のラベルの文字の色（CSS の色のまま） */
  stroke?: string | undefined;
  text?: string | undefined;
  /** 線の端に付ける丸・×（矢じりの代わりに付ける） */
  ends?: { from?: "circle" | "cross"; to?: "circle" | "cross" } | undefined;
};

/** map の構成図の線 */
export type MdmarkDiagramWire = {
  /** 線の id */
  id: string;
  /** 元のノードの id */
  from: string;
  /** 先のノードの id */
  to: string;
  /** 縦横だけの折れ線の点 */
  points: Array<[number, number]>;
  /** 線のラベル */
  label?: string;
  /** ラベルの中心 */
  labelAt?: [number, number];
  /** ラベルを線に重ねず線の横に置くか（`data-beside` を付ける） */
  beside?: boolean;
  /** 1 本にまとめた往復の線のラベルの行。`label` の代わりに、行頭に向きのアイコンを付けて描く */
  labelRows?: MdmarkWireLabelRow[];
  /** ラベルの詳細。持つラベルにツールチップを付ける */
  tip?: string;
  /** 設定の map.lines の線の種類（模様・太さ・矢じり・色） */
  style: MdmarkWireStyle;
};

/** 図の中での線の向き（`horizontal`・`vertical` は両方の向き） */
export type MdmarkWireDirection =
  | "right"
  | "left"
  | "up"
  | "down"
  | "horizontal"
  | "vertical";

/** 往復の線のラベルの 1 行。「ほか {数} 件」の行は向きを持たない */
export type MdmarkWireLabelRow = {
  text: string;
  direction?: MdmarkWireDirection;
};

/** map の構成図のノードと線（自動配置の結果から作り、`renderFlow` に渡す） */
export type MdmarkFlowDefinition = {
  /** 図の幅（px） */
  width: number;
  /** 図の高さ（px） */
  height: number;
  /** ノード */
  nodes: MdmarkDiagramNode[];
  /** 線 */
  wires: MdmarkDiagramWire[];
};

/** グラフの種類 */
export type MdmarkChartType =
  | "line"
  | "bar"
  | "pie"
  | "scatter"
  | "area"
  | "stacked-bar"
  | "stacked-area"
  | "horizontal-bar"
  | "donut"
  | "radar"
  | "bubble"
  | "combo";

/** グラフの系列 */
export type MdmarkChartSeries = {
  name: string;
  points: number[] | Array<[number, number]> | Array<[number, number, number]>;
  /** `combo` の系列の描き方。省くと `line` */
  as?: "line" | "bar";
  /** `combo` の系列が使用する縦の軸。省くと `y` */
  axis?: "y" | "y2";
};

/** 縦の軸。`min`・`max`・`step` は 3 つとも記載するか 3 つとも省き、省くとデータから切る */
export type MdmarkChartYAxis = {
  label: string;
  min?: number;
  max?: number;
  step?: number;
};

/** グラフの定義 */
export type MdmarkChartDefinition = {
  /** グラフの種類。省くと `line` */
  type?: MdmarkChartType;
  /** 題名 */
  title: string;
  /** 範囲 */
  scope: string;
  /** 更新日 */
  updated: string;
  /** 横の軸。`scatter`・`bubble` は数値の軸で `ticks` を持たず、`radar` は `ticks` を軸の名前にする。それ以外は `ticks` が必須（`horizontal-bar` は縦に並ぶ項目）。`pie`・`donut` は持たない */
  x?: { label: string; ticks?: string[] };
  /** 縦の軸。`pie`・`donut` は持たない */
  y?: MdmarkChartYAxis;
  /** `combo` の右の縦の軸 */
  y2?: MdmarkChartYAxis;
  /** `bubble` の円の面積が表す値の名前 */
  size?: { label: string };
  /** 系列。`pie`・`donut` 以外で 1〜6 つ。`points` の数は `x.ticks` と同じ、`scatter` は `[x, y]`、`bubble` は `[x, y, size]` の組 */
  series?: MdmarkChartSeries[];
  /** `pie`・`donut` の項目。1〜6 つで、`value` は 0 より大きい */
  items?: Array<{ name: string; value: number }>;
  /** `pie`・`donut` の凡例の値と `donut` の中央の合計に付ける単位 */
  unit?: string;
};

/** 操作できる部品の定義 */
export type MdmarkParamDefinition = {
  /** 部品のタイトル */
  title: string;
  /** スライダー。`value` が既定の値 */
  knob: {
    key: string;
    label: string;
    min: number;
    max: number;
    step: number;
    value: number;
  };
  /** グラフのタイトルと軸（折れ線） */
  chart: {
    title: string;
    scope: string;
    updated: string;
    x: { label: string; ticks: string[] };
    y: { label: string; min: number; max: number; step: number };
  };
  /** スライダーの値（文字にしたもの）ごとの点。`min` から `max` まで `step` ごとの全ての値を持つ */
  table: Record<string, number[]>;
};

/** 読み込めた定義の種類 */
export type MdmarkDefinition = MdmarkChartDefinition | MdmarkParamDefinition;

/** 定義を読み込んだ結果 */
export type DefinitionResult = {
  /** 読み込めたか */
  ok: boolean;
  /** 読み込めた定義 */
  definition?: MdmarkDefinition | undefined;
  /** 読み込めない箇所と修正方法の文。読み込めたときは空 */
  problems: string[];
};

/** 読み込めない値を、記載の警告の文に記載する文字列にする */
const shownValue = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value);

/** 図の部品のマーカーの名前 */
export type DiagramDirective = "chart" | "param";

/** 図の部品のマーカーの名前 */
export const DIAGRAM_DIRECTIVE_NAMES: readonly DiagramDirective[] = [
  "chart",
  "param",
];

/** 読み込めた定義が操作できる部品の定義か（グラフの定義は `knob` を持たない） */
export const isParamDefinition = (
  definition: MdmarkDefinition,
): definition is MdmarkParamDefinition => "knob" in definition;

/** 廃止した図の部品のマーカーの名前 */
export type RetiredDiagramDirective = "flow" | "sequence" | "er";

/** 廃止した図の部品のマーカー。同じ名前の拡張が無い範囲を、描く処理・点検・参照の取り出し・移行の手順が廃止した図として扱う */
export const RETIRED_DIAGRAM_DIRECTIVES: readonly RetiredDiagramDirective[] = [
  "flow",
  "sequence",
  "er",
];

/** 図の部品のマーカーの名前と、記載の警告に出す図の種類の名前・呼び名 */
export const DIAGRAM_DIRECTIVES: Readonly<
  Record<DiagramDirective, { name: string; call: string }>
> = {
  chart: { name: "グラフ", call: "このグラフ" },
  param: { name: "操作できる部品", call: "この部品" },
};

/** 系列の数の下限と上限（円の項目の数も同じ） */
const SERIES_RANGE = { min: 1, max: 6 };

/** グラフの種類 */
const CHART_TYPES: readonly MdmarkChartType[] = [
  "line",
  "bar",
  "pie",
  "scatter",
  "area",
  "stacked-bar",
  "stacked-area",
  "horizontal-bar",
  "donut",
  "radar",
  "bubble",
  "combo",
];

/** 項目を持つ（軸を持たない）グラフの種類 */
const ITEM_CHART_TYPES: readonly string[] = ["pie", "donut"];

/** 横の軸が数値のグラフの種類 */
const NUMERIC_X_CHART_TYPES: readonly string[] = ["scatter", "bubble"];

/** 横の目盛りの数の下限（記載していない種類は 1） */
const MIN_TICKS: Readonly<Record<string, number>> = {
  line: 2,
  area: 2,
  "stacked-area": 2,
  radar: 3,
};

/** 小数のスライダーの値を統一する桁 */
const KNOB_DIGITS = 10;

/** JSON として読み込めないことを記載の警告の文に入れる頭 */
const JSON_PROBLEM_HEAD = "JSON として読み込めません";

/** 閉じていない括弧と文字列から、足りない記号を閉じる順に並べる */
const missingSymbols = (text: string): string => {
  const stack: string[] = [];
  let inString = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      // 文字列の中は、エスケープの次の文字を飛ばし、`"` で文字列を閉じる
      if (char === "\\") {
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    inString = char === '"';
    trackBracket({ stack, char });
  }
  return `${inString ? '"' : ""}${stack.reverse().join("")}`;
};

/** 開き括弧なら閉じる記号を積み、閉じ括弧なら 1 つ下ろす */
const trackBracket = ({
  stack,
  char,
}: {
  stack: string[];
  char: string | undefined;
}): void => {
  if (char === "{") {
    stack.push("}");
  } else if (char === "[") {
    stack.push("]");
  } else if (char === "}" || char === "]") {
    stack.pop();
  }
};

/** `JSON.parse` の例外の文から、読み込めなかった位置を取り出す。位置が無ければ終わりを返却する */
const errorPosition = ({
  error,
  length,
}: {
  error: unknown;
  length: number;
}): number => {
  const message = error instanceof Error ? error.message : "";
  const position = /position (\d+)/.exec(message)?.[1];
  return position === undefined ? length : Math.min(Number(position), length);
};

/** 定義の JSON を読み込む。読み込めないときは、読み込めた最後の行・その行の文字・足りない記号を返却する */
export const parseDefinitionJson = (
  text: string,
):
  | { ok: true; value: unknown }
  | { ok: false; line: number; after: string; missing: string } => {
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch (error) {
    const position = errorPosition({ error, length: text.length });
    // 読み込めた部分は、読み込めなかった位置の手前の空白を除いた終わりまで
    const readable = text.slice(0, position).trimEnd();
    const lines = readable.split("\n");
    const atEnd = text.slice(position).trim() === "";
    return {
      ok: false,
      line: lines.length,
      after: (lines.at(-1) ?? "").trim(),
      missing: atEnd ? missingSymbols(readable) : "",
    };
  }
};

/** JSON の値の型の名前 */
type ValueType = "文字" | "数" | "真偽値" | "配列" | "オブジェクト";

/** 値が型の名前に合うか */
const isType = ({
  value,
  type,
}: {
  value: unknown;
  type: ValueType;
}): boolean => {
  switch (type) {
    case "文字":
      return typeof value === "string";
    case "数":
      return typeof value === "number" && Number.isFinite(value);
    case "真偽値":
      return typeof value === "boolean";
    case "配列":
      return Array.isArray(value);
    case "オブジェクト":
      return (
        typeof value === "object" && value !== null && !Array.isArray(value)
      );
  }
};

/** 定義を確認する間に集める読み込めない箇所 */
type Problems = {
  readonly list: string[];
  /** 読み込めない箇所を追加する */
  add: (message: string) => void;
  /** `value` が型に合うかを確認し、合わなければ読み込めない箇所を追加する。合うときだけ `true` */
  expect: (args: { value: unknown; type: ValueType; path: string }) => boolean;
};

/** 空の読み込めない箇所の集まりを作る */
const createProblems = (): Problems => {
  const list: string[] = [];
  const add = (message: string): void => {
    list.push(message);
  };
  return {
    list,
    add,
    expect: ({ value, type, path }) => {
      if (isType({ value, type })) {
        return true;
      }
      add(
        value === undefined
          ? `${path} がありません。${type}で記載してください`
          : `${path} が${type}ではありません。${type}で記載してください`,
      );
      return false;
    },
  };
};

/** 値をオブジェクトとして取り出す。オブジェクトでなければ読み込めない箇所を追加して `undefined` を返却する */
const asObject = ({
  value,
  path,
  problems,
}: {
  value: unknown;
  path: string;
  problems: Problems;
}): Record<string, unknown> | undefined => {
  return problems.expect({ value, type: "オブジェクト", path }) &&
    isRecord(value)
    ? value
    : undefined;
};

/** 値を配列として取り出す。配列でなければ読み込めない箇所を追加して `undefined` を返却する */
const asArray = ({
  value,
  path,
  problems,
}: {
  value: unknown;
  path: string;
  problems: Problems;
}): unknown[] | undefined => {
  return problems.expect({ value, type: "配列", path }) && Array.isArray(value)
    ? value
    : undefined;
};

/** 題名・範囲・更新日を確認する */
const checkHead = ({
  source,
  problems,
}: {
  source: Record<string, unknown>;
  problems: Problems;
}): void => {
  for (const key of ["title", "scope", "updated"]) {
    problems.expect({ value: source[key], type: "文字", path: key });
  }
};

/** 文字の項目を確認する（省けるものは、あるときだけ） */
const checkOptionalText = ({
  value,
  path,
  problems,
}: {
  value: unknown;
  path: string;
  problems: Problems;
}): void => {
  if (value !== undefined) {
    problems.expect({ value, type: "文字", path });
  }
};

/** グラフの軸を確認する。目盛りの数を返却する */
const checkAxes = ({
  source,
  problems,
}: {
  source: Record<string, unknown>;
  problems: Problems;
}): number | undefined => {
  const x = asObject({ value: source["x"], path: "x", problems });
  const y = asObject({ value: source["y"], path: "y", problems });
  const tickCount = x ? checkTicksAxis({ x, problems }) : undefined;
  if (y) {
    checkRangeAxis({ y, problems });
  }
  return tickCount;
};

/** 操作できる部品のグラフの横の軸（目盛りは 2 つ以上の文字）を確認する。目盛りの数を返却する */
const checkTicksAxis = ({
  x,
  problems,
}: {
  x: Record<string, unknown>;
  problems: Problems;
}): number | undefined => {
  problems.expect({ value: x["label"], type: "文字", path: "x.label" });
  const ticks = asArray({ value: x["ticks"], path: "x.ticks", problems });
  if (!ticks) {
    return undefined;
  }
  if (ticks.length < 2) {
    problems.add(
      "x.ticks が 2 つに満たないです。目盛りを 2 つ以上書いてください",
    );
  }
  if (ticks.every((tick) => typeof tick === "string")) {
    return ticks.length;
  }
  problems.add(
    "x.ticks に文字でない目盛りがあります。目盛りは文字で記載してください",
  );
  return undefined;
};

/** 操作できる部品のグラフの縦の軸（`min`・`max`・`step` は必須）を確認する */
const checkRangeAxis = ({
  y,
  problems,
}: {
  y: Record<string, unknown>;
  problems: Problems;
}): void => {
  problems.expect({ value: y["label"], type: "文字", path: "y.label" });
  const numbers = ["min", "max", "step"].map((key) =>
    problems.expect({ value: y[key], type: "数", path: `y.${key}` }),
  );
  if (!numbers.every(Boolean)) {
    return;
  }
  const { min, max, step } = y;
  if (typeof min === "number" && typeof max === "number" && min >= max) {
    problems.add("y.min が y.max 以上です。min は max より小さくしてください");
  }
  if (typeof step === "number" && step <= 0) {
    problems.add("y.step が 0 以下です。step は正の数にしてください");
  }
};

/** 記載の警告の文の頭（どの系列・表の行か）と、警告を集める先 */
type CheckAt = { label: string; problems: Problems };

/** 点の並びが数だけで、数が目盛りと合うかを確認する */
const checkPointList = ({
  points,
  tickCount,
  at,
}: {
  points: unknown;
  tickCount: number | undefined;
  at: CheckAt;
}): void => {
  const { label, problems } = at;
  const list = asArray({ value: points, path: `${label}の points`, problems });
  if (!list) {
    return;
  }
  if (!list.every((point) => isType({ value: point, type: "数" }))) {
    problems.add(
      `${label}の points に数でない点があります。点は数で記載してください`,
    );
  } else if (tickCount !== undefined && list.length !== tickCount) {
    problems.add(
      `${label}の点が ${String(list.length)} つで、横の目盛り（x.ticks）の ${String(tickCount)} つと合いません`,
    );
  }
};

/** 横の軸の名前と目盛り（折れ線・棒）を確認する。目盛りの数を返却する */
const checkTickAxis = ({
  source,
  minTicks,
  problems,
}: {
  source: Record<string, unknown>;
  minTicks: number;
  problems: Problems;
}): number | undefined => {
  const x = asObject({ value: source["x"], path: "x", problems });
  if (!x) {
    return undefined;
  }
  problems.expect({ value: x["label"], type: "文字", path: "x.label" });
  const ticks = asArray({ value: x["ticks"], path: "x.ticks", problems });
  if (!ticks) {
    return undefined;
  }
  if (ticks.length < minTicks) {
    problems.add(
      `x.ticks が ${String(minTicks)} つに満たないです。目盛りを ${String(minTicks)} つ以上書いてください`,
    );
  }
  if (!ticks.every((tick) => typeof tick === "string")) {
    problems.add(
      "x.ticks に文字でない目盛りがあります。目盛りは文字で記載してください",
    );
    return undefined;
  }
  return ticks.length;
};

/** 散布図の横の軸（数値の軸で、目盛りを持たない）を確認する */
const checkNumericXAxis = ({
  source,
  problems,
}: {
  source: Record<string, unknown>;
  problems: Problems;
}): void => {
  const x = asObject({ value: source["x"], path: "x", problems });
  if (!x) {
    return;
  }
  problems.expect({ value: x["label"], type: "文字", path: "x.label" });
  if (x["ticks"] !== undefined) {
    problems.add(
      "散布図の x は数値の軸なので、ticks は記載できません。ticks を削除してください",
    );
  }
};

/** 縦の軸（`y`・`y2`）を確認する。`min`・`max`・`step` は 3 つとも記載するか 3 つとも省く */
const checkYAxis = ({
  source,
  problems,
  key = "y",
}: {
  source: Record<string, unknown>;
  problems: Problems;
  key?: "y" | "y2";
}): void => {
  const y = asObject({ value: source[key], path: key, problems });
  if (!y) {
    return;
  }
  problems.expect({ value: y["label"], type: "文字", path: `${key}.label` });
  const given = ["min", "max", "step"].filter((name) => y[name] !== undefined);
  if (given.length === 0) {
    return;
  }
  if (given.length < 3) {
    problems.add(
      `${key} の min・max・step は 3 つとも記載するか、3 つとも省いてください。省くとデータから切ります`,
    );
    return;
  }
  const numbers = ["min", "max", "step"].map((name) =>
    problems.expect({ value: y[name], type: "数", path: `${key}.${name}` }),
  );
  if (numbers.every(Boolean)) {
    checkYRange({ y, key, problems });
  }
};

/** 縦の軸の `min` が `max` より小さく、`step` が正の数かを確認する */
const checkYRange = ({
  y,
  key,
  problems,
}: {
  y: Record<string, unknown>;
  key: "y" | "y2";
  problems: Problems;
}): void => {
  const { min, max, step } = y;
  if (typeof min === "number" && typeof max === "number" && min >= max) {
    problems.add(
      `${key}.min が ${key}.max 以上です。min は max より小さくしてください`,
    );
  }
  if (typeof step === "number" && step <= 0) {
    problems.add(`${key}.step が 0 以下です。step は正の数にしてください`);
  }
};

/** 散布図の点が `[x, y]`、バブルの点が `[x, y, size]` の数の組だけかを確認する */
const checkTupleList = ({
  points,
  bubble,
  at,
}: {
  points: unknown;
  bubble: boolean;
  at: CheckAt;
}): void => {
  const { label, problems } = at;
  const list = asArray({ value: points, path: `${label}の points`, problems });
  const shape = bubble ? "[x, y, size]" : "[x, y]";
  if (
    list &&
    !list.every(
      (point) =>
        Array.isArray(point) &&
        point.length === (bubble ? 3 : 2) &&
        point.every((value) => isType({ value, type: "数" })),
    )
  ) {
    problems.add(
      `${label}の points に ${shape} でない点があります。点は ${shape} の数の組で記載してください`,
    );
  }
};

/** 組み合わせのグラフの系列の `as`・`axis` を確認する */
const checkComboSeries = ({
  entry,
  hasY2,
  at,
}: {
  entry: Record<string, unknown>;
  hasY2: boolean;
  at: CheckAt;
}): void => {
  const { label, problems } = at;
  if (
    entry["as"] !== undefined &&
    entry["as"] !== "line" &&
    entry["as"] !== "bar"
  ) {
    problems.add(
      `${label}の as ${shownValue(entry["as"])} は使用できません。as は line・bar のどちらかで記載してください`,
    );
  }
  if (
    entry["axis"] !== undefined &&
    entry["axis"] !== "y" &&
    entry["axis"] !== "y2"
  ) {
    problems.add(
      `${label}の axis ${shownValue(entry["axis"])} は使用できません。axis は y・y2 のどちらかで記載してください`,
    );
  } else if (entry["axis"] === "y2" && !hasY2) {
    problems.add(
      `${label}の axis が y2 ですが、y2 がありません。右の縦の軸を y2 に記載してください`,
    );
  }
};

/** 円の項目を確認する */
const checkPieItems = ({
  source,
  problems,
}: {
  source: Record<string, unknown>;
  problems: Problems;
}): void => {
  checkOptionalText({ value: source["unit"], path: "unit", problems });
  const items = asArray({ value: source["items"], path: "items", problems });
  if (!items) {
    return;
  }
  if (items.length < SERIES_RANGE.min || items.length > SERIES_RANGE.max) {
    problems.add(
      `項目が ${String(items.length)} つです。項目は ${String(SERIES_RANGE.min)}〜${String(SERIES_RANGE.max)} つで記載してください`,
    );
  }
  items.forEach((...[value, index]) => {
    const item = asObject({ value, path: `items[${String(index)}]`, problems });
    if (!item) {
      return;
    }
    const name =
      typeof item["name"] === "string"
        ? item["name"]
        : `${String(index + 1)} つ目`;
    problems.expect({
      value: item["name"],
      type: "文字",
      path: `items[${String(index)}].name`,
    });
    if (
      problems.expect({
        value: item["value"],
        type: "数",
        path: `項目「${name}」の value`,
      }) &&
      typeof item["value"] === "number" &&
      item["value"] <= 0
    ) {
      problems.add(
        `項目「${name}」の value が 0 以下です。value は 0 より大きい数にしてください`,
      );
    }
  });
};

/** グラフの定義を確認する */
const checkChart = ({
  source,
  problems,
}: {
  source: Record<string, unknown>;
  problems: Problems;
}): void => {
  checkHead({ source, problems });
  const type = source["type"] ?? "line";
  if (typeof type !== "string" || !oneOf(CHART_TYPES)(type)) {
    problems.add(
      `グラフの種類 ${shownValue(type)} は使用できません。使用できる種類は ${CHART_TYPES.join("・")} です`,
    );
    return;
  }
  if (ITEM_CHART_TYPES.includes(type)) {
    checkPieItems({ source, problems });
    return;
  }
  const tickCount = checkChartAxes({ source, type, problems });
  const series = asArray({ value: source["series"], path: "series", problems });
  if (!series) {
    return;
  }
  if (series.length < SERIES_RANGE.min || series.length > SERIES_RANGE.max) {
    problems.add(
      `系列が ${String(series.length)} つです。系列は ${String(SERIES_RANGE.min)}〜${String(SERIES_RANGE.max)} つで記載してください`,
    );
  }
  series.forEach((...[value, index]) => {
    const entry = asObject({
      value,
      path: `series[${String(index)}]`,
      problems,
    });
    if (entry) {
      checkChartSeries({
        entry,
        index,
        chart: {
          type,
          tickCount,
          hasY2: source["y2"] !== undefined,
          problems,
        },
      });
    }
  });
};

/** 軸を持つグラフの横・縦の軸と、バブルの大きさを確認する。横の目盛りの数を返却する */
const checkChartAxes = ({
  source,
  type,
  problems,
}: {
  source: Record<string, unknown>;
  type: string;
  problems: Problems;
}): number | undefined => {
  let tickCount: number | undefined;
  if (NUMERIC_X_CHART_TYPES.includes(type)) {
    checkNumericXAxis({ source, problems });
  } else {
    tickCount = checkTickAxis({
      source,
      minTicks: MIN_TICKS[type] ?? 1,
      problems,
    });
  }
  checkYAxis({ source, problems });
  if (type === "combo" && source["y2"] !== undefined) {
    checkYAxis({ source, problems, key: "y2" });
  }
  if (type === "bubble") {
    const size = asObject({ value: source["size"], path: "size", problems });
    if (size) {
      problems.expect({
        value: size["label"],
        type: "文字",
        path: "size.label",
      });
    }
  }
  return tickCount;
};

/** 軸を持つグラフの系列 1 つの名前・点・組み合わせの指定を確認する */
const checkChartSeries = ({
  entry,
  index,
  chart,
}: {
  entry: Record<string, unknown>;
  index: number;
  chart: {
    type: string;
    tickCount: number | undefined;
    hasY2: boolean;
    problems: Problems;
  };
}): void => {
  const { type, tickCount, hasY2, problems } = chart;
  const name =
    typeof entry["name"] === "string"
      ? entry["name"]
      : `${String(index + 1)} つ目`;
  problems.expect({
    value: entry["name"],
    type: "文字",
    path: `series[${String(index)}].name`,
  });
  const at = { label: `系列「${name}」`, problems };
  if (NUMERIC_X_CHART_TYPES.includes(type)) {
    checkTupleList({ points: entry["points"], bubble: type === "bubble", at });
  } else {
    checkPointList({ points: entry["points"], tickCount, at });
  }
  if (type === "combo") {
    checkComboSeries({ entry, hasY2, at });
  }
};

/** スライダーの値を `min` から `max` まで `step` ごとに並べる */
const knobValues = (knob: {
  min: number;
  max: number;
  step: number;
}): number[] => {
  const values: number[] = [];
  const count = Math.floor((knob.max - knob.min) / knob.step + 1e-9);
  for (let index = 0; index <= count; index++) {
    values.push(Number((knob.min + index * knob.step).toFixed(KNOB_DIGITS)));
  }
  return values;
};

/** スライダーの指定を確認する。値の並びを作れる指定なら `min`・`max`・`step`・`value` を返却する */
const checkKnob = ({
  knob,
  problems,
}: {
  knob: Record<string, unknown>;
  problems: Problems;
}): { min: number; max: number; step: number; value: number } | undefined => {
  problems.expect({ value: knob["key"], type: "文字", path: "knob.key" });
  problems.expect({ value: knob["label"], type: "文字", path: "knob.label" });
  const numbers = ["min", "max", "step", "value"].map((key) =>
    problems.expect({ value: knob[key], type: "数", path: `knob.${key}` }),
  );
  const { min, max, step, value } = knob;
  if (
    !numbers.every(Boolean) ||
    typeof min !== "number" ||
    typeof max !== "number" ||
    typeof step !== "number" ||
    typeof value !== "number"
  ) {
    return undefined;
  }
  const checked = { min, max, step, value };
  if (checked.min >= checked.max) {
    problems.add(
      "knob.min が knob.max 以上です。min は max より小さくしてください",
    );
    return undefined;
  }
  if (checked.step <= 0) {
    problems.add("knob.step が 0 以下です。step は正の数にしてください");
    return undefined;
  }
  return checked;
};

/** スライダーの全ての値の点が表にあり、既定の値が値の並びに該当するかを確認する */
const checkKnobValues = ({
  knob,
  table,
  problems,
}: {
  knob: { min: number; max: number; step: number; value: number };
  table: Record<string, unknown>;
  problems: Problems;
}): void => {
  const values = knobValues(knob);
  for (const value of values) {
    if (!Object.hasOwn(table, String(value))) {
      problems.add(
        `スライダーの値 ${String(value)} の点が table にありません。min から max まで step ごとの全ての値を記載してください`,
      );
    }
  }
  if (!values.includes(knob.value)) {
    problems.add(
      `knob.value ${String(knob.value)} が min から step ごとの値に該当しません。既定の値は step ごとの値で記載してください`,
    );
  }
};

/** 操作できる部品の定義を確認する */
const checkParam = ({
  source,
  problems,
}: {
  source: Record<string, unknown>;
  problems: Problems;
}): void => {
  problems.expect({ value: source["title"], type: "文字", path: "title" });
  const knobSource = asObject({
    value: source["knob"],
    path: "knob",
    problems,
  });
  const knob = knobSource
    ? checkKnob({ knob: knobSource, problems })
    : undefined;
  const chart = asObject({ value: source["chart"], path: "chart", problems });
  let tickCount: number | undefined;
  if (chart) {
    checkHead({ source: chart, problems });
    tickCount = checkAxes({ source: chart, problems });
  }
  const table = asObject({ value: source["table"], path: "table", problems });
  if (!table) {
    return;
  }
  for (const [key, points] of Object.entries(table)) {
    checkPointList({
      points,
      tickCount,
      at: { label: `table の ${key}`, problems },
    });
  }
  if (knob) {
    checkKnobValues({ knob, table, problems });
  }
};

/** 種類ごとの構造の確認 */
const CHECKERS: Record<
  DiagramDirective,
  (args: { source: Record<string, unknown>; problems: Problems }) => void
> = {
  chart: checkChart,
  param: checkParam,
};

/** 定義を種類ごとの構造で確認し、読み込めない箇所が無いときだけ `MdmarkDefinition` と判定する関数を作る。読み込めない箇所は `problems` に追加する */
const isCheckedDefinition =
  ({
    directive,
    problems,
  }: {
    directive: DiagramDirective;
    problems: Problems;
  }) =>
  (value: unknown): value is MdmarkDefinition => {
    const source = asObject({ value, path: "定義", problems });
    if (source) {
      CHECKERS[directive]({ source, problems });
    }
    return problems.list.length === 0;
  };

/** マーカーの範囲の `json` のコードブロックを読み込み、種類ごとの構造を確認する。読み込めない箇所は記載の警告の文にして返却する */
export const readDefinition = ({
  directive,
  blocks,
}: {
  directive: DiagramDirective;
  blocks: string[];
}): DefinitionResult => {
  const [block] = blocks;
  if (blocks.length !== 1 || block === undefined) {
    return {
      ok: false,
      problems: [
        "マーカーの範囲に json のコードブロックを 1 つだけ配置してください",
      ],
    };
  }
  const parsed = parseDefinitionJson(block);
  if (!parsed.ok) {
    // 記載の警告は逆引用符で行内のコードを囲むので、読み込めた文字の逆引用符は引用符に替える
    const where = `${String(parsed.line)} 行目の ${parsed.after.replaceAll("`", "'")} の後`;
    return {
      ok: false,
      problems: [
        parsed.missing === ""
          ? `${JSON_PROBLEM_HEAD}（${where}が読み込めません）`
          : `${JSON_PROBLEM_HEAD}（${where}に ${parsed.missing} がありません）`,
      ],
    };
  }
  return checkDefinitionValue({ directive, value: parsed.value });
};

/** 読み込んだ定義の値を、種類ごとの構造で確認する */
export const checkDefinitionValue = ({
  directive,
  value,
}: {
  directive: DiagramDirective;
  value: unknown;
}): DefinitionResult => {
  const problems = createProblems();
  if (!isCheckedDefinition({ directive, problems })(value)) {
    return { ok: false, problems: problems.list };
  }
  return { ok: true, definition: value, problems: [] };
};

/** 読み込めない定義の記載の警告の本文と項目。読み込めない箇所が 2 つ以上あるときは、1 つ目を本文に記載し、残りを項目に並べる */
export const definitionWarning = ({
  directive,
  problems,
}: {
  directive: DiagramDirective;
  problems: string[];
}): { message: string; items: Array<{ label: string; message: string }> } => {
  const { name, call } = DIAGRAM_DIRECTIVES[directive];
  const [first = "", ...rest] = problems;
  const head = first.startsWith(JSON_PROBLEM_HEAD)
    ? `${name}の部品の定義を ${first}。`
    : `${name}の部品の定義を読み込めません。${first}。`;
  return {
    message: `${head}${call}は描いていません。`,
    items: rest.map((message) => ({ label: "", message })),
  };
};
