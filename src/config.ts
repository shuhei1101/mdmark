import {
  DEFAULT_PACKET_STYLE,
  PACKET_FILLS,
  PACKET_PALETTES,
  type PacketStyle,
} from "./map/packet.ts";
import type { MapKind, MapLine, ResolvedMapConfig } from "./map/spec.ts";
import { isRecord } from "./shared/narrow.logic.ts";
import { isTimeoutSec } from "./shared/timeout.logic.ts";
import { featureDefaults } from "./syntax-definitions.ts";
import {
  DEFAULT_COLUMN_MAX_RATIO,
  DEFAULT_LONG_COLUMN_MIN_EM,
  DEFAULT_TABLE_PIN_MODE,
} from "./table/table.logic.ts";

/** 利用側が `config` に指定する設定。他のキーを持っていても読み込まない */
export type MdmarkConfig = {
  /** 待ちの上限の秒数。`moduleSec` はモジュール 1 つの読み込みの上限。範囲外の値も受けて `resolveConfig` が既定にするため、型は `unknown`。`commandSec` は CLI のみが読み込む */
  timeouts?: { moduleSec?: unknown; commandSec?: unknown };
  /** 機能のオン・オフの既定 */
  features?: Record<string, boolean>;
  /** マーカーの名前からモジュールの URL を参照する対応表 */
  libraries?: Record<string, string>;
  /** ツールチップの設定。`placement` は本文の用語などのツールチップ、`diagramPlacement` は図・ヒント・グラフの項目のツールチップを、持ち主の上と下のどちらに先に出すか（`top` / `bottom`）。知らない値も受けて `resolveConfig` が既定にするため、型は `string` */
  tooltips?: { placement?: string; diagramPlacement?: string };
  /** 色分けのライブラリの設定。`url` は highlight.js の `es/` フォルダの URL（末尾 `/`） */
  syntax?: { url?: string };
  /** 文書が指すファイルの探し方（CLI と VS Code 拡張機能だけが読み込む） */
  assets?: { root?: string };
  /** 右側の目次の設定。`mode` は出し方（`hover` / `fixed`）。知らない値も受けて `resolveConfig` が `hover` にするため、型は `string` */
  "side-toc"?: { mode?: string };
  /** 動画の設定。`width` は `{width=…}` を記載していない動画の幅の既定（`1%` 〜 `100%`）。知らない値も受けて `resolveConfig` が落とすため、型は `string` */
  media?: { width?: string; "max-height"?: string };
  /** コードブロックとファイルツリーの設定。`wrap` はマーカーの無いブロックを描いた直後に折り返すか。読み込めない値も受けて `resolveConfig` が `false` にするため、型は `unknown` */
  code?: { wrap?: unknown };
  /** 表の設定。`pin` はピン止めの動き（`each` / `through`）。知らない値も受けて `resolveConfig` が `each` にするため、型は `string`。`pin_default` は描いた直後に既定の列を留めるか。読み込めない値も受けて `resolveConfig` が `false` にするため、型は `unknown`。`long_column_min` は長文の列の最小の幅（em）、`column_max_ratio` は 1 列の幅の上限を決める、表の見える幅に掛ける割合。どちらも読み込めない値も受けて `resolveConfig` が既定にする */
  table?: {
    pin?: string;
    pin_default?: unknown;
    long_column_min?: unknown;
    column_max_ratio?: unknown;
  };
  /** 配色のテーマの名前（`COLOR_THEMES` のどれか）。知らない値も受けて `resolveConfig` が `DEFAULT_COLOR_THEME` にするため、型は `string` */
  colorTheme?: string;
  /** 配色の明暗（`COLOR_SCHEMES` のどれか）。知らない値も受けて `resolveConfig` が `DEFAULT_COLOR_SCHEME` にするため、型は `string` */
  colorScheme?: string;
  /** 部品の文言の設定。`paramCopy` は操作できる部品の今の値をコピーするボタンの文言。空文字も受けて `resolveConfig` が `DEFAULT_LABELS.paramCopy` にする */
  labels?: { paramCopy?: string };
  /** 範囲のスクリプトの設定。`url` は範囲の `ts`・`js` を変換する @babel/standalone の ES モジュールの URL */
  "html-scripts"?: { url?: string };
  /** mermaid の設定。`url` は mermaid の ES モジュールの URL、`theme` はテーマの名前（知らない値も受けて `resolveConfig` が `mdmark` にするため、型は `string`）、`themeVariables` はテーマの変数の上書き */
  mermaid?: {
    url?: string;
    theme?: string;
    themeVariables?: Record<string, unknown>;
  };
  /** map の図の設定。`node_fit` は名前の長いノードの広げ方、`url_state` は状態をクエリ文字列に保つか、`kinds` はクラス名ごとのノードの種類、`lines` は矢印と名前ごとの線の種類。知らない値も受けて `resolveConfig` が既定にする */
  map?: {
    node_fit?: string;
    url_state?: unknown;
    kinds?: Record<string, MapKind>;
    lines?: Record<string, MapLine>;
    packets?: { fill?: unknown; palette?: unknown };
  };
};

/** `MdmarkConfig` の全てのキー。キーの過不足は `satisfies` の型の検査で止める */
const MDMARK_CONFIG_KEY_SET = {
  features: true,
  libraries: true,
  tooltips: true,
  syntax: true,
  assets: true,
  "side-toc": true,
  media: true,
  code: true,
  table: true,
  colorTheme: true,
  colorScheme: true,
  labels: true,
  "html-scripts": true,
  mermaid: true,
  map: true,
  timeouts: true,
} as const satisfies Record<keyof MdmarkConfig, true>;

/** `MdmarkConfig` の全てのキーを実行時の値で持つ配列 */
export const MDMARK_CONFIG_KEYS: ReadonlyArray<keyof MdmarkConfig> =
  Object.keys(MDMARK_CONFIG_KEY_SET).filter((key): key is keyof MdmarkConfig =>
    Object.hasOwn(MDMARK_CONFIG_KEY_SET, key),
  );

/** mermaid の図のテーマの名前。`mdmark` は描く先の要素の CSS 変数から作る mdmark の外観のテーマ、ほかは mermaid のテーマの名前 */
export type MermaidTheme =
  | "mdmark"
  | "default"
  | "neutral"
  | "dark"
  | "forest"
  | "base";

/** ツールチップを持ち主の上と下のどちらに先に出すか。`top` は上に出し、上に収まらないときだけ下に出す。`bottom` は下に出し、下に収まらず上に収まるときだけ上に出す */
export type TooltipPlacement = "top" | "bottom";

/** 右側の目次の出し方。`hover` は右端の線を出し、指すかフォーカスで目次を重ねて出す。`fixed` は目次を出すボタンでサイドバーを開閉する */
export type SideTocMode = "hover" | "fixed";

/** 右側の目次の出し方 */
export const SIDE_TOC_MODES: readonly SideTocMode[] = ["hover", "fixed"];

/** 表のピン止めの動き。`each` は押した列だけを留め、留めた列より左を表示している間は右端に、過ぎた後は左端に留める。`through` は押した列までを左端に留める */
export type TablePinMode = "each" | "through";

/** mdmark に入れた配色のテーマの名前 */
export type ColorTheme =
  | "dev-swiss"
  | "theme-paper"
  | "theme-slate"
  | "theme-contrast";

/** 描いた文書の配色の明暗。`light`・`dark` は描く先の要素の class で祖先の class と OS の設定に勝たせ、`auto` は class を付けずに任せる */
export type ColorScheme = "light" | "dark" | "auto";

/** 文書の page のマーカーから読み込んだ、設定より優先する値。記載しなかったキーは持たない */
export type PageSettings = {
  /** `scheme=` の値 */
  scheme?: ColorScheme;
  /** `theme=` の値 */
  theme?: ColorTheme;
  /** `toc=` の値 */
  toc?: SideTocMode;
  /** `media.width` の値（`MEDIA_PERCENT_PATTERN` に合うもの） */
  mediaWidth?: string;
  /** `media.max-height` の値（`MEDIA_PERCENT_PATTERN` に合うもの） */
  mediaMaxHeight?: string;
};

/** 対応表の行: マーカー 1 つのモジュールの URL と、図のマーカーか */
export type LibraryEntry = {
  /** モジュールの URL */
  url: string;
  /** 図のマーカーか。通知ブロックのタイトルを分ける */
  figure: boolean;
};

/** 全てのキーに値を持つ、内部で使用する設定 */
export type ResolvedConfig = {
  /** 設定の `timeouts.moduleSec` が 1〜3600 の整数ならその値、それ以外は `undefined`（ページ全体の既定か 60 秒を使用する） */
  timeouts: { moduleSec: number | undefined };
  /** 機能のオン・オフ（キーはこのバージョンが知っている機能だけ） */
  features: Record<string, boolean>;
  /** 既定の対応表に設定の `libraries` を重ねたもの */
  libraries: Record<string, LibraryEntry>;
  /** `placement` は設定の `tooltips.placement` が `bottom` のときだけ `bottom`、それ以外は `top`。`diagramPlacement` は設定の `tooltips.diagramPlacement` が `top` のときだけ `top`、それ以外は `bottom` */
  tooltips: { placement: TooltipPlacement; diagramPlacement: TooltipPlacement };
  /** 設定の `syntax.url` が文字列ならその値、それ以外は `DEFAULT_SYNTAX_URL` */
  syntax: { url: string };
  /** 設定の `side-toc.mode` が `fixed` のときだけ `fixed`、それ以外は `hover` */
  sideToc: { mode: SideTocMode };
  /** `width` は設定の `media.width` が `MEDIA_PERCENT_PATTERN` に合い `100%` でなければその値、`maxHeight` は設定の `media.max-height` が `MEDIA_PERCENT_PATTERN` に合い `DEFAULT_MEDIA_MAX_HEIGHT` でなければその値。それ以外は `undefined` */
  media: { width: string | undefined; maxHeight: string | undefined };
  /** `wrap` は設定の `code.wrap` が `true` のときだけ `true`、それ以外は `false` */
  code: { wrap: boolean };
  /** `pin` は設定の `table.pin` が `through` のときだけ `through`、それ以外は `each`。`pinDefault` は設定の `table.pin_default` が `true` のときだけ `true`、それ以外は `false`。`longColumnMin` は設定の `table.long_column_min` が 0 より大きい有限の数ならその値、それ以外は `DEFAULT_LONG_COLUMN_MIN_EM`。`columnMaxRatio` は設定の `table.column_max_ratio` が 0 より大きく 1 以下の数ならその値、それ以外は `DEFAULT_COLUMN_MAX_RATIO` */
  table: {
    pin: TablePinMode;
    pinDefault: boolean;
    longColumnMin: number;
    columnMaxRatio: number;
  };
  /** 設定の `colorTheme` が `COLOR_THEMES` にあればその値、それ以外は `DEFAULT_COLOR_THEME` */
  colorTheme: ColorTheme;
  /** 設定の `colorScheme` が `COLOR_SCHEMES` にあればその値、それ以外は `DEFAULT_COLOR_SCHEME` */
  colorScheme: ColorScheme;
  /** 設定の `labels.paramCopy` が空でない文字列ならその値、それ以外は `DEFAULT_LABELS.paramCopy` */
  labels: { paramCopy: string };
  /** 範囲のスクリプトの変換のライブラリの URL（既定 `DEFAULT_HTML_SCRIPTS_URL`） */
  htmlScripts: { url: string };
  /** mermaid の読み込み先・テーマ・値が文字列のテーマの変数の上書き */
  mermaid: {
    url: string;
    theme: MermaidTheme;
    themeVariables: Record<string, string>;
  };
  /** `resolveMapConfig` で既定を当てた設定の `map` */
  map: ResolvedMapConfig;
};

/** mdmark に入れた配色のテーマの名前の並び。`resolveConfig`・CLI の点検と書き出しの警告が照らす */
export const COLOR_THEMES: readonly ColorTheme[] = [
  "dev-swiss",
  "theme-paper",
  "theme-slate",
  "theme-contrast",
];

/** 設定に `colorTheme` が無いか知らない名前のときのテーマ。配色の値は `src/index.css` の `:root` の既定のまま */
export const DEFAULT_COLOR_THEME: ColorTheme = "dev-swiss";

/** 配色の明暗の値の並び。`resolveConfig`・page のマーカーの読み取り・CLI の点検が照らす */
export const COLOR_SCHEMES: readonly ColorScheme[] = ["light", "dark", "auto"];

/** 設定に `colorScheme` が無いか知らない値のときの明暗 */
export const DEFAULT_COLOR_SCHEME: ColorScheme = "auto";

/** 設定の `labels.paramCopy` が空でない文字列でないときの部品の文言 */
export const DEFAULT_LABELS: { paramCopy: string } = {
  paramCopy: "今の値をコピーする",
};

/** このバージョンが知っている機能とその既定 */
export const DEFAULT_FEATURES: Record<string, boolean> = featureDefaults();

/** 設定の `syntax.url` が無いときに読み込む highlight.js の `es/` フォルダの URL。バージョンを固定する */
export const DEFAULT_SYNTAX_URL =
  "https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.12.0/es/";

/** 設定の `html-scripts.url` が無いときに読み込む @babel/standalone の ES モジュールの URL。バージョンを固定する */
export const DEFAULT_HTML_SCRIPTS_URL =
  "https://cdn.jsdelivr.net/npm/@babel/standalone@8.1.1/+esm";

/** 設定の `mermaid.url` が無いときに読み込む mermaid の ES モジュールの URL。バージョンを固定する */
export const DEFAULT_MERMAID_URL =
  "https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.esm.min.mjs";

/** `MermaidTheme` の値の並び。`resolveConfig` が照らす */
export const MERMAID_THEMES: readonly MermaidTheme[] = [
  "mdmark",
  "default",
  "neutral",
  "dark",
  "forest",
  "base",
];

/** 設定の `themeVariables` でも変えさせない mermaid のテーマの変数 */
const FIXED_MERMAID_VARIABLES = new Set(["useGradient", "dropShadow"]);

/** テーマの変数は、マップのときだけ値が文字列のキーを取り、固定の変数は取らない */
const pickThemeVariables = (given: unknown): Record<string, string> => {
  const themeVariables: Record<string, string> = {};
  if (given === null || typeof given !== "object" || Array.isArray(given)) {
    return themeVariables;
  }
  for (const [key, value] of Object.entries(given)) {
    if (typeof value === "string" && !FIXED_MERMAID_VARIABLES.has(key)) {
      themeVariables[key] = value;
    }
  }
  return themeVariables;
};

/** 設定の `mermaid` に既定を適用する */
const resolveMermaid = (
  mermaid: MdmarkConfig["mermaid"],
): ResolvedConfig["mermaid"] => ({
  url: urlOr({ url: mermaid?.url, fallback: DEFAULT_MERMAID_URL }),
  theme: MERMAID_THEMES.find((name) => name === mermaid?.theme) ?? "mdmark",
  themeVariables: pickThemeVariables(mermaid?.themeVariables),
});

/** マーカーの名前から `LibraryEntry` を参照する既定の対応表 */
export const DEFAULT_LIBRARIES: Record<string, LibraryEntry> = {};

/** マーカーの名前と設定の `libraries` のキーが合うべき書式 */
export const MARK_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

/** 機能は、知っているものだけを真偽値で置き換える */
const resolveFeatures = (
  given: MdmarkConfig["features"],
): Record<string, boolean> => {
  const features = { ...DEFAULT_FEATURES };
  for (const name of Object.keys(DEFAULT_FEATURES)) {
    const value = given?.[name];
    if (typeof value === "boolean") {
      features[name] = value;
    }
  }
  return features;
};

/** 対応表は、既定の行をコピーしてから設定の行を重ねる。既定にある名前は URL だけを置き換え、無い名前は図のマーカーとして追加する */
const resolveLibraries = ({
  given,
  defaultLibraries,
}: {
  given: MdmarkConfig["libraries"];
  defaultLibraries: Record<string, LibraryEntry>;
}): Record<string, LibraryEntry> => {
  const libraries: Record<string, LibraryEntry> = {};
  for (const [name, entry] of Object.entries(defaultLibraries)) {
    libraries[name] = { ...entry };
  }
  for (const [name, url] of Object.entries(given ?? {})) {
    if (!MARK_NAME_PATTERN.test(name) || typeof url !== "string") {
      continue;
    }
    const existing = Object.hasOwn(libraries, name)
      ? libraries[name]
      : undefined;
    libraries[name] = existing ? { ...existing, url } : { url, figure: true };
  }
  return libraries;
};

/** 出す場所は、本文の用語などは bottom だけ、図は top だけを受け、他の値は既定にする */
const resolveTooltips = (
  tooltips: MdmarkConfig["tooltips"],
): ResolvedConfig["tooltips"] => {
  return {
    placement: tooltips?.placement === "bottom" ? "bottom" : "top",
    diagramPlacement: tooltips?.diagramPlacement === "top" ? "top" : "bottom",
  };
};

/** 読み込み先の URL は、文字列のときだけ受け、他の値は既定にする */
const urlOr = ({
  url,
  fallback,
}: {
  url: unknown;
  fallback: string;
}): string => {
  return typeof url === "string" ? url : fallback;
};

/** 1 列の幅の上限の割合は、0 より大きく 1 以下の数だけを受け、他の値は既定にする */
const resolveColumnMaxRatio = (ratio: unknown): number =>
  typeof ratio === "number" && ratio > 0 && ratio <= 1
    ? ratio
    : DEFAULT_COLUMN_MAX_RATIO;

/** 表の設定。ピン止めの動きは through だけを受け、他の値は each にする。既定の列を留めるかは true だけを受け、他の値は false にする。長文の列の最小の幅は、0 より大きい有限の数だけを受け、他の値は既定にする */
const resolveTable = (
  table: MdmarkConfig["table"],
): ResolvedConfig["table"] => {
  const requestedMin = table?.long_column_min;
  const valid =
    typeof requestedMin === "number" &&
    Number.isFinite(requestedMin) &&
    requestedMin > 0;
  return {
    pin: table?.pin === "through" ? "through" : DEFAULT_TABLE_PIN_MODE,
    pinDefault: table?.pin_default === true,
    longColumnMin: valid ? requestedMin : DEFAULT_LONG_COLUMN_MIN_EM,
    columnMaxRatio: resolveColumnMaxRatio(table?.column_max_ratio),
  };
};

/** 部品の文言は、空でない文字列だけを受け、他の値は既定にする */
const resolveLabels = (
  labels: MdmarkConfig["labels"],
): ResolvedConfig["labels"] => {
  const paramCopy = labels?.paramCopy;
  return {
    paramCopy:
      typeof paramCopy === "string" && paramCopy !== ""
        ? paramCopy
        : DEFAULT_LABELS.paramCopy,
  };
};

/** 設定とページの設定の `media.width`・`media.max-height` が合うべき書式（`1%` 〜 `100%` の整数の %） */
export const MEDIA_PERCENT_PATTERN = /^(?:100|[1-9][0-9]?)%$/;

/** 設定の `media.max-height` の既定。この値のときは描いた HTML に配置せず、CSS の既定 `80dvh` に任せる */
export const DEFAULT_MEDIA_MAX_HEIGHT = "80%";

/** `MEDIA_PERCENT_PATTERN` に合い既定（`fallback`）でない値だけを返却する（既定と同じ値は指定しない） */
const resolveMediaPercent = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: string;
}): string | undefined =>
  typeof value === "string" &&
  MEDIA_PERCENT_PATTERN.test(value) &&
  value !== fallback
    ? value
    : undefined;

/** 画像と動画の設定: 既定の幅（`100%`）と既定の高さの上限（`80%`）と同じ値と、割合として読めない値は落とす */
const resolveMedia = (
  media: MdmarkConfig["media"],
): ResolvedConfig["media"] => ({
  width: resolveMediaPercent({ value: media?.width, fallback: "100%" }),
  maxHeight: resolveMediaPercent({
    value: media?.["max-height"],
    fallback: DEFAULT_MEDIA_MAX_HEIGHT,
  }),
});

/** 利用側の設定に既定を当て、型の合わない値を落とした設定を返却する */
export const resolveConfig = ({
  config = {},
  defaultLibraries = DEFAULT_LIBRARIES,
}: {
  /** 利用側の設定 */
  config?: MdmarkConfig | undefined;
  /** 既定の対応表（単体テストで差し替える） */
  defaultLibraries?: Record<string, LibraryEntry>;
}): ResolvedConfig => {
  return {
    features: resolveFeatures(config.features),
    libraries: resolveLibraries({ given: config.libraries, defaultLibraries }),
    tooltips: resolveTooltips(config.tooltips),
    syntax: {
      url: urlOr({ url: config.syntax?.url, fallback: DEFAULT_SYNTAX_URL }),
    },
    htmlScripts: {
      url: urlOr({
        url: config["html-scripts"]?.url,
        fallback: DEFAULT_HTML_SCRIPTS_URL,
      }),
    },
    mermaid: resolveMermaid(config.mermaid),
    // 右側の目次の出し方は、fixed だけを受け、他の値は hover にする
    sideToc: { mode: config["side-toc"]?.mode === "fixed" ? "fixed" : "hover" },
    media: resolveMedia(config.media),
    code: resolveCode(config.code),
    table: resolveTable(config.table),
    // テーマ・明暗は、COLOR_THEMES・COLOR_SCHEMES にある値だけを受け、他の値は既定にする
    colorTheme:
      oneOf({ list: COLOR_THEMES, value: config.colorTheme }) ??
      DEFAULT_COLOR_THEME,
    colorScheme:
      oneOf({ list: COLOR_SCHEMES, value: config.colorScheme }) ??
      DEFAULT_COLOR_SCHEME,
    labels: resolveLabels(config.labels),
    map: resolveMapConfig(config.map),
    timeouts: resolveTimeouts(config.timeouts),
  };
};

/** 待ちの上限の設定: `moduleSec` は使用できる秒数のときだけその値にする */
const resolveTimeouts = (timeouts: unknown): ResolvedConfig["timeouts"] => {
  const moduleSec = isRecord(timeouts) ? timeouts["moduleSec"] : undefined;
  return { moduleSec: isTimeoutSec(moduleSec) ? moduleSec : undefined };
};

/** コードブロックとファイルツリーの設定: `wrap` は `true` のときだけ `true` */
const resolveCode = (code: MdmarkConfig["code"]): ResolvedConfig["code"] => ({
  wrap: code?.wrap === true,
});

/** map の図の、ノードの形状に記載できる値 */
export const MAP_SHAPES = ["rounded", "rect", "pill", "double"] as const;
/** map の図の、線の模様に記載できる値 */
export const MAP_DASHES = [
  "solid",
  "dashed",
  "dotted",
  "dash-dot",
  "long-dash",
] as const;
/** map の図の、線の太さに記載できる値 */
export const MAP_WIDTHS = ["thin", "normal", "thick"] as const;
/** map の図の、線の矢じりに記載できる値 */
export const MAP_HEADS = ["filled", "open", "none"] as const;

/** 値が並びにあればその値、無ければ undefined */
const oneOf = <T extends string>({
  list,
  value,
}: {
  list: readonly T[];
  value: unknown;
}): T | undefined => list.find((item) => item === value);

/** 値が連想配列ならその行、そうでなければ空の行 */
const recordEntries = (value: unknown): Array<[string, unknown]> =>
  Object.entries(isRecord(value) ? value : {});

/** 種類の見た目の行から、知っているキーの値だけを取る */
const resolveMapKind = (kind: Record<string, unknown>): MapKind => {
  const entry: MapKind = {};
  if (typeof kind["label"] === "string") entry.label = kind["label"];
  if (typeof kind["icon"] === "string") entry.icon = kind["icon"];
  const shape = oneOf({ list: MAP_SHAPES, value: kind["shape"] });
  if (shape) entry.shape = shape;
  if (typeof kind["color"] === "string") entry.color = kind["color"];
  return entry;
};

/** 線の見た目の行から、知っているキーの値だけを取る */
const resolveMapLine = (line: Record<string, unknown>): MapLine => {
  const entry: MapLine = {};
  const dash = oneOf({ list: MAP_DASHES, value: line["dash"] });
  if (dash) entry.dash = dash;
  const width = oneOf({ list: MAP_WIDTHS, value: line["width"] });
  if (width) entry.width = width;
  const head = oneOf({ list: MAP_HEADS, value: line["head"] });
  if (head) entry.head = head;
  if (typeof line["color"] === "string") entry.color = line["color"];
  return entry;
};

/** 設定の map に既定を当て、知らない値を既定にする（キーごとの値のうち合わないものは捨てる） */
export const resolveMapConfig = (value: unknown): ResolvedMapConfig => {
  const map = isRecord(value) ? value : {};
  const kinds: Record<string, MapKind> = {};
  for (const [name, kind] of recordEntries(map["kinds"])) {
    if (isRecord(kind)) kinds[name] = resolveMapKind(kind);
  }
  const lines: Record<string, MapLine> = {};
  for (const [name, line] of recordEntries(map["lines"])) {
    if (isRecord(line)) lines[name] = resolveMapLine(line);
  }
  return {
    node_fit: map["node_fit"] === "width" ? "width" : "height",
    url_state: typeof map["url_state"] === "boolean" ? map["url_state"] : true,
    kinds,
    lines,
    packets: resolvePacketStyle(map["packets"]),
  };
};

/** 設定の map.packets に既定を当てる（塗り方・色合いの一覧に無い値は既定にする） */
const resolvePacketStyle = (value: unknown): PacketStyle => {
  const packets = isRecord(value) ? value : {};
  const fill = PACKET_FILLS.find((item) => item === packets["fill"]);
  const palette = PACKET_PALETTES.find((item) => item === packets["palette"]);
  return {
    fill: fill ?? DEFAULT_PACKET_STYLE.fill,
    palette: palette ?? DEFAULT_PACKET_STYLE.palette,
  };
};

/** 既定を適用した設定に、文書の page のマーカーの値を重ねた設定を返却する（指定された設定は書き換えない） */
export const applyPageSettings = ({
  config,
  page,
}: {
  /** 既定を適用した設定 */
  config: ResolvedConfig;
  /** `renderDocument` が返却したページの設定 */
  page: PageSettings;
}): ResolvedConfig => {
  return {
    ...config,
    colorScheme: page.scheme ?? config.colorScheme,
    colorTheme: page.theme ?? config.colorTheme,
    sideToc: { mode: page.toc ?? config.sideToc.mode },
  };
};
