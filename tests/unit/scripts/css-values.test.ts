import { expect, test } from "vitest";

/** CSS の値の読み込みを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCssValues = () => import("../../../scripts/css-values.ts");

/** 既定・ダーク・テーマの明るい配色・テーマのダークの配色の値を宣言した CSS を作る */
const createCss = ({
  light = "",
  dark = "",
  themeLight = "",
  themeDark = "",
  extra = "",
}: {
  light?: string;
  dark?: string;
  themeLight?: string;
  themeDark?: string;
  extra?: string;
}): string => `@layer mdmark {
  :root { ${light} }
  @media screen and (prefers-color-scheme: dark) {
    :root { ${dark} }
    :root:has(.mdmark[data-mdmark-color-theme="theme-paper"]) { ${themeDark} }
  }
  :root:has(.mdmark[data-mdmark-color-theme="theme-paper"]) { ${themeLight} }
  ${extra}
}
`;

// 入れ子の規則の宣言を取り出す（正常系）
test("test_read_declarations", async () => {
  // 準備
  const { readDeclarations } = await loadCssValues();
  const css = `@layer mdmark {
  :root { --mdmark-a: 1px; color: red; }
  @media screen and (prefers-color-scheme: dark) {
    :root {
      --mdmark-a: calc(
        1px + 2px
      );
    }
  }
}`;
  // 実行
  const declarations = readDeclarations(css);
  // 検証
  expect(declarations).toEqual([
    { name: "--mdmark-a", value: "1px", rules: ["@layer mdmark", ":root"] },
    {
      name: "--mdmark-a",
      value: "calc( 1px + 2px )",
      rules: [
        "@layer mdmark",
        "@media screen and (prefers-color-scheme: dark)",
        ":root",
      ],
    },
  ]);
});

// 文字列とコメントの中の記号を区切りにしない（正常系）
test("test_read_declarations_ignores_strings_and_comments", async () => {
  // 準備
  const { readDeclarations } = await loadCssValues();
  const css = `/* :root { --mdmark-comment: 1px; } */
.icon { --mdmark-icon: url("data:image/svg+xml;utf8,{a;b}"); mask: url(data:x;{y}); }
.next { --mdmark-next: 2px }`;
  // 実行
  const declarations = readDeclarations(css);
  // 検証
  expect(declarations).toEqual([
    {
      name: "--mdmark-icon",
      value: 'url("data:image/svg+xml;utf8,{a;b}")',
      rules: [".icon"],
    },
    { name: "--mdmark-next", value: "2px", rules: [".next"] },
  ]);
});

// 波括弧の対応が合わない CSS で止める（異常系）
test("test_read_declarations_when_unbalanced", async () => {
  // 準備
  const { readDeclarations } = await loadCssValues();
  // 実行・検証
  expect(() => readDeclarations(":root { --mdmark-a: 1px;")).toThrow(
    "CSS の波括弧の対応が合いません",
  );
  expect(() => readDeclarations(":root { --mdmark-a: 1px; } }")).toThrow(
    "CSS の波括弧の対応が合いません",
  );
});

// 既定・ダーク・テーマの値を別の規則から選ぶ（正常系）
test("test_read_css_values", async () => {
  // 準備
  const { readCssValues } = await loadCssValues();
  const css = createCss({
    light: "--mdmark-color-link: #111;",
    dark: "--mdmark-color-link: #222;",
    themeLight: "--mdmark-color-link: #333;",
    themeDark: "--mdmark-color-link: #444;",
  });
  // 実行
  const values = readCssValues({
    css,
    packetSource: "",
    names: ["--mdmark-color-link"],
  });
  // 検証
  expect([...values.light]).toEqual([["--mdmark-color-link", "#111"]]);
  expect([...values.dark]).toEqual([["--mdmark-color-link", "#222"]]);
  expect([...values.themes.keys()]).toEqual(["theme-paper"]);
  const theme = values.themes.get("theme-paper");
  expect([...(theme?.light ?? [])]).toEqual([["--mdmark-color-link", "#333"]]);
  expect([...(theme?.dark ?? [])]).toEqual([["--mdmark-color-link", "#444"]]);
});

// class で配色を固定する規則を使用しない（正常系）
test("test_read_css_values_ignores_class_rules", async () => {
  // 準備
  const { readCssValues } = await loadCssValues();
  const css = createCss({
    light: "--mdmark-color-link: #111;",
    extra: `@media screen {
    :root:has(.mdmark-theme-dark) { --mdmark-color-link: #999; }
  }`,
  });
  // 実行
  const values = readCssValues({
    css,
    packetSource: "",
    names: ["--mdmark-color-link"],
  });
  // 検証
  expect([...values.light]).toEqual([["--mdmark-color-link", "#111"]]);
  expect([...values.dark]).toEqual([]);
  const themeValues = [...values.themes.values()].flatMap(({ light, dark }) => [
    ...light.values(),
    ...dark.values(),
  ]);
  expect(themeValues).toEqual([]);
});

// 宣言の無い変数は var() の 2 つ目の引数にする（正常系）
test("test_read_css_values_when_fallback", async () => {
  // 準備
  const { readCssValues } = await loadCssValues();
  const css = createCss({
    extra: `mark {
    background: var(
      --mdmark-highlight-bg,
      var(--mdmark-color-accent-yellow-bg)
    );
  }`,
  });
  const packetSource =
    'const GRAY = "var(--mdmark-map-packet-gray, var(--mdmark-color-accent-gray-text))";';
  // 実行
  const values = readCssValues({
    css,
    packetSource,
    names: ["--mdmark-highlight-bg", "--mdmark-map-packet-gray"],
  });
  // 検証
  expect([...values.light]).toEqual([
    ["--mdmark-highlight-bg", "var(--mdmark-color-accent-yellow-bg)"],
    ["--mdmark-map-packet-gray", "var(--mdmark-color-accent-gray-text)"],
  ]);
});

// データの印の色を既定の色合いから読み込む（正常系）
test("test_read_css_values_when_packet_palette", async () => {
  // 準備
  const { readCssValues } = await loadCssValues();
  const css = createCss({
    extra: `[data-packet-palette="vivid"] { --mdmark-map-packet-palette-1: #f00; }
  [data-packet-palette="accent"] { --mdmark-map-packet-palette-1: #00f; }`,
  });
  // 実行
  const values = readCssValues({
    css,
    packetSource: "",
    names: ["--mdmark-map-packet-1"],
  });
  // 検証
  expect([...values.light]).toEqual([["--mdmark-map-packet-1", "#00f"]]);
});

// 2 つ目の引数が異なる変数で止める（異常系）
test("test_read_css_values_when_fallback_differs", async () => {
  // 準備
  const { readCssValues } = await loadCssValues();
  const css = createCss({
    extra: `.a { width: var(--mdmark-icon-inline-size, 1em); }
  .b { width: var(--mdmark-icon-inline-size, 2em); }`,
  });
  // 実行・検証
  expect(() =>
    readCssValues({
      css,
      packetSource: "",
      names: ["--mdmark-icon-inline-size"],
    }),
  ).toThrow(
    "--mdmark-icon-inline-size の既定の値が 1 つに決まりません: 1em・2em",
  );
});
