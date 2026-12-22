/** CSS の変数の宣言 1 つと、それを囲む規則 */
export type CssDeclaration = {
  name: string;
  value: string;
  rules: readonly string[];
};

/** 変数の名前から値を参照する表 */
export type CssValues = {
  light: ReadonlyMap<string, string>;
  dark: ReadonlyMap<string, string>;
  themes: ReadonlyMap<
    string,
    { light: ReadonlyMap<string, string>; dark: ReadonlyMap<string, string> }
  >;
};

/** コメント・文字列・`url()`・括弧と区切りの記号・それ以外の 1 文字 */
const TOKEN_PATTERN =
  /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*[^"'\s)][^)]*\)|[\s\S]/gu;

/** 続く空白を 1 つにまとめ、前後の空白を除く */
const collapse = (text: string): string => text.replace(/\s+/gu, " ").trim();

/** 改行を挟んで記載した値を 1 行にし、括弧の内側の空白を除く */
const tidy = (value: string): string =>
  collapse(value).replaceAll("( ", "(").replaceAll(" )", ")");

const UNBALANCED = "CSS の波括弧の対応が合いません";

/** CSS の文字列から、`--mdmark-` の変数の宣言を、囲む規則と一緒に記載した順に取り出す */
export const readDeclarations = (css: string): CssDeclaration[] => {
  const declarations: CssDeclaration[] = [];
  const rules: string[] = [];
  let buffer = "";
  let depth = 0;
  const flush = (): void => {
    const match = /^(--mdmark-[\w-]+)\s*:([\s\S]*)$/u.exec(buffer.trim());
    const [, name, value] = match ?? [];
    if (name !== undefined && value !== undefined) {
      declarations.push({ name, value: collapse(value), rules: [...rules] });
    }
    buffer = "";
  };
  for (const [token] of css.matchAll(TOKEN_PATTERN)) {
    if (token.startsWith("/*")) {
      continue;
    }
    depth += Number(token === "(") - Number(token === ")");
    if (depth > 0 || !["{", "}", ";"].includes(token)) {
      buffer += token;
      continue;
    }
    if (token === "{") {
      rules.push(collapse(buffer));
      buffer = "";
      continue;
    }
    flush();
    if (token === "}" && rules.pop() === undefined) {
      throw new Error(UNBALANCED);
    }
  }
  if (rules.length > 0) {
    throw new Error(UNBALANCED);
  }
  return declarations;
};

const LAYER = "@layer mdmark";
const DARK_MEDIA = "@media screen and (prefers-color-scheme: dark)";

/** 囲む規則の並びを比べるための 1 つの文字列にする */
const ruleKey = (rules: readonly string[]): string => rules.join("\n");

/** テーマの選択子から、テーマの名前を取り出す */
const THEME_SELECTOR =
  /^:root:has\(\.mdmark\[data-mdmark-color-theme="([\w-]+)"\]\)$/u;

/** 既定の値を宣言する規則 */
const DEFAULT_RULES: ReadonlySet<string> = new Set(
  [
    [LAYER, ":root"],
    [LAYER, ".mdmark"],
    [LAYER, ".mdmark", "pre.mdmark-code-foldable code"],
  ].map(ruleKey),
);

/** データの印の既定の色合いを宣言する規則 */
const PACKET_RULE = ruleKey([LAYER, '[data-packet-palette="accent"]']);

/** 文字列の中の、変数を参照する `var()` の 2 つ目の引数を、重なりを除いて並べる */
const readFallbacks = ({
  text,
  name,
}: {
  text: string;
  name: string;
}): string[] => {
  const found = new Set<string>();
  for (const match of text.matchAll(
    new RegExp(`var\\(\\s*${name}\\s*,`, "gu"),
  )) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < text.length) {
      const character = text[end];
      depth += Number(character === "(") - Number(character === ")");
      end += 1;
    }
    found.add(tidy(text.slice(start, end - 1)));
  }
  return [...found];
};

/** 宣言の無い変数の既定の値を、`css`・`packetSource` の順に `var()` の 2 つ目の引数から選ぶ */
const fallbackOf = ({
  name,
  sources,
}: {
  name: string;
  sources: readonly string[];
}): string | undefined => {
  for (const text of sources) {
    const values = readFallbacks({ text, name });
    if (values.length > 1) {
      throw new Error(
        `${name} の既定の値が 1 つに決まりません: ${values.join("・")}`,
      );
    }
    if (values[0] !== undefined) {
      return values[0];
    }
  }
  return undefined;
};

/** 不透明な背景は計算式で宣言するため、同じ配色の背景の値にする */
const OPAQUE_BACKGROUND = "--mdmark-color-bg-opaque";

/** 公開する変数だけを、公開する順に並べた表にする */
const pickValues = ({
  names,
  values,
}: {
  names: readonly string[];
  values: ReadonlyMap<string, string>;
}): Map<string, string> => {
  const picked = new Map<string, string>();
  for (const name of names) {
    const value =
      name === OPAQUE_BACKGROUND
        ? values.get("--mdmark-color-bg")
        : values.get(name);
    if (value !== undefined) {
      picked.set(name, tidy(value));
    }
  }
  return picked;
};

/** 明るい配色とダークの配色の表 */
type SchemeTables = { light: Map<string, string>; dark: Map<string, string> };

/** 宣言を分けた表 */
type GroupedDeclarations = SchemeTables & {
  packets: Map<string, string>;
  themes: Map<string, SchemeTables>;
};

/** テーマの表を返却する。無ければ作って加える */
const themeTables = ({
  themes,
  theme,
}: {
  themes: Map<string, SchemeTables>;
  theme: string;
}): SchemeTables => {
  const tables = themes.get(theme) ?? {
    light: new Map<string, string>(),
    dark: new Map<string, string>(),
  };
  themes.set(theme, tables);
  return tables;
};

/** 囲む規則から、宣言を入れる表を選ぶ。どの規則にも該当しなければ `undefined` */
const tableFor = ({
  rules,
  grouped,
}: {
  rules: readonly string[];
  grouped: GroupedDeclarations;
}): Map<string, string> | undefined => {
  const key = ruleKey(rules);
  if (DEFAULT_RULES.has(key)) {
    return grouped.light;
  }
  if (key === PACKET_RULE) {
    return grouped.packets;
  }
  const selector = rules.at(-1) ?? "";
  const isDark = key === ruleKey([LAYER, DARK_MEDIA, selector]);
  if (!isDark && key !== ruleKey([LAYER, selector])) {
    return undefined;
  }
  if (selector === ":root") {
    return grouped.dark;
  }
  const [, theme] = THEME_SELECTOR.exec(selector) ?? [];
  if (theme === undefined) {
    return undefined;
  }
  return themeTables({ themes: grouped.themes, theme })[
    isDark ? "dark" : "light"
  ];
};

/** 宣言を、既定・ダークの配色・テーマごとの表に分ける */
const groupDeclarations = (
  declarations: readonly CssDeclaration[],
): GroupedDeclarations => {
  const grouped: GroupedDeclarations = {
    light: new Map(),
    dark: new Map(),
    packets: new Map(),
    themes: new Map(),
  };
  for (const { name, value, rules } of declarations) {
    tableFor({ rules, grouped })?.set(name, value);
  }
  return grouped;
};

/** 公開する変数ごとに、既定の値とテーマごとの値を選ぶ */
export const readCssValues = ({
  css,
  packetSource,
  names,
}: {
  css: string;
  packetSource: string;
  names: readonly string[];
}): CssValues => {
  const grouped = groupDeclarations(readDeclarations(css));
  const defaults = new Map(grouped.light);
  for (const name of names) {
    const [, packet] = /^--mdmark-map-packet-(\d+)$/u.exec(name) ?? [];
    const value =
      packet === undefined
        ? (defaults.get(name) ??
          fallbackOf({ name, sources: [css, packetSource] }))
        : grouped.packets.get(`--mdmark-map-packet-palette-${packet}`);
    if (value !== undefined) {
      defaults.set(name, value);
    }
  }
  const themes = new Map(
    [...grouped.themes].map(([theme, { light, dark }]) => [
      theme,
      {
        light: pickValues({ names, values: light }),
        dark: pickValues({ names, values: dark }),
      },
    ]),
  );
  return {
    light: pickValues({ names, values: defaults }),
    dark: pickValues({ names, values: grouped.dark }),
    themes,
  };
};
