import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import type {
  ConstraintSection,
  CssVariableSection,
  InterfaceSection,
  ReferencePage,
  SettingsSection,
  UnpublishedSources,
} from "../../../scripts/reference-page-definitions.ts";
import type { ReferenceLink } from "../../../scripts/reference-pages.ts";
import { listAt, textAt } from "../../value-at.ts";
import { useTempDirs, writeFiles } from "../helpers/cli.ts";

/** リファレンスの生成を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPages = () => import("../../../scripts/reference-pages.ts");

/** ページの定義を読み込む */
const loadDefinitions = () =>
  import("../../../scripts/reference-page-definitions.ts");

/** CSS の値の読み込みを読み込む */
const loadCssValues = () => import("../../../scripts/css-values.ts");

const createTempDir = useTempDirs();

/** リポジトリの直下 */
const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..", "..");

/** テストで使用するページのパス */
const PAGE_PATH = "docs/guide/API.mark.md";

const NO_UNPUBLISHED: UnpublishedSources = { interfaces: {}, settings: {} };

const EMPTY_CSS_VALUES = {
  light: new Map<string, string>(),
  dark: new Map<string, string>(),
  themes: new Map<
    string,
    { light: Map<string, string>; dark: Map<string, string> }
  >(),
};

/** 既定値が無い表 */
const NO_DEFAULTS: ReadonlyMap<string, string> = new Map();

/** 設計書の並びから、ID で参照する表を作る */
const createDocuments = (
  documents: Record<string, unknown>[],
): Map<string, Record<string, unknown>> =>
  new Map(documents.map((document) => [String(document["id"]), document]));

/** インターフェース定義を作る */
const createInterface = (overrides: Record<string, unknown> = {}) => ({
  id: "IF-1-1",
  title: "文書を描く",
  lead: "要素の中に文書を描く。",
  request: [],
  constraints: [],
  ...overrides,
});

/** インターフェースのセクションの定義を作る */
const createInterfaceSection = (
  overrides: Partial<InterfaceSection> = {},
): InterfaceSection => ({
  kind: "interface",
  style: "call",
  heading: "文書を描く",
  label: "`mount`",
  summary: "文書を描く",
  source: "IF-1-1",
  ...overrides,
});

/** 設定のセクションの定義を作る */
const createSettingsSection = (
  overrides: Partial<SettingsSection> = {},
): SettingsSection => ({
  kind: "settings",
  layout: "each",
  heading: "見出し",
  label: "`theme`",
  summary: "テーマを選ぶ",
  source: "CFG-1-1",
  keys: ["theme"],
  ...overrides,
});

/** 設定のキーを作る */
const createSetting = (overrides: Record<string, unknown> = {}) => ({
  key: "theme",
  type: "string",
  description: "適用する CSS のパス。",
  ...overrides,
});

/** 制約のセクションの定義を作る */
const createConstraintSection = (
  overrides: Partial<ConstraintSection> = {},
): ConstraintSection => ({
  kind: "constraints",
  heading: "接続先",
  label: "接続先",
  summary: "接続先を示す",
  source: "IF-1-1",
  items: [],
  ...overrides,
});

/** CSS 変数のセクションの定義を作る */
const createCssSection = (): CssVariableSection => ({
  kind: "css_variables",
  heading: "CSS 変数",
  label: "`--mdmark-*`",
  summary: "外観を変える",
  source: "DATA-1-1",
});

/** 1 ページの定義を作る */
const createPage = (overrides: Partial<ReferencePage> = {}): ReferencePage => ({
  path: PAGE_PATH,
  title: "API",
  lead: "公開関数の一覧。",
  labelHeading: "呼び出し",
  sections: [createInterfaceSection()],
  ...overrides,
});

/** 公開する先を作る */
const createLink = (overrides: Partial<ReferenceLink> = {}): ReferenceLink => ({
  name: "インターフェース定義『文書を描く』",
  source: "IF-1-1",
  page: PAGE_PATH,
  url: "#文書を描く",
  constraints: new Map(),
  ...overrides,
});

/** 文の中の小見出しを並べる */
const headingsOf = (markdown: string): string[] =>
  markdown.split("\n").filter((line) => /^#{2,} /.test(line));

// 設計書のみを ID で参照できる（正常系）
test("test_load_design_documents", async () => {
  // 準備
  const { loadDesignDocuments } = await loadPages();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "docs/interface/IF-1-1.ts.yaml": "id: IF-1-1\ntitle: 文書を描く\n",
      "docs/interface/index.yaml": "items: []\n",
      "docs/config/CFG-1-1.yaml": "id: CFG-1-1\nsettings: []\n",
      "docs/data/index.yaml": "items: []\n",
      "docs/nonfunctional/index.yaml": "items: []\n",
    },
  });
  // 実行
  const documents = await loadDesignDocuments({ root });
  // 検証
  expect([...documents.keys()].sort()).toEqual(["CFG-1-1", "IF-1-1"]);
  expect(documents.get("IF-1-1")).toEqual({
    id: "IF-1-1",
    title: "文書を描く",
  });
});

// 一覧の表とセクションを定義の順に並べる（正常系）
test("test_render_reference_pages", async () => {
  // 準備
  const { GENERATED_NOTICE, renderReferencePages } = await loadPages();
  const page = createPage({
    sections: [
      createInterfaceSection({
        heading: "差し替える",
        source: "IF-1-2",
        label: "`update`",
      }),
      createInterfaceSection(),
    ],
  });
  const documents = createDocuments([
    createInterface(),
    createInterface({ id: "IF-1-2", title: "差し替える" }),
  ]);
  // 実行
  const { pages, problems } = renderReferencePages({
    pages: [page],
    unpublished: NO_UNPUBLISHED,
    publicLinks: {},
    documents,
    defaults: NO_DEFAULTS,
    cssValues: EMPTY_CSS_VALUES,
  });
  // 検証
  expect(problems).toEqual([]);
  expect(pages).toHaveLength(1);
  expect(pages[0]?.path).toBe(PAGE_PATH);
  const content = pages[0]?.content ?? "";
  expect(content.split("\n")[0]).toBe(GENERATED_NOTICE);
  expect(content).toContain("| [差し替える](#差し替える) | `update` |");
  expect(content).toContain("| [文書を描く](#文書を描く) | `mount` |");
  expect(headingsOf(content).filter((line) => line.startsWith("## "))).toEqual([
    "## 一覧",
    "## 差し替える",
    "## 文書を描く",
  ]);
  expect(content.endsWith("\n")).toBe(true);
  expect(content.endsWith("\n\n")).toBe(false);
});

// セクションの末尾に関連ページのリンクを並べる（正常系）
test("test_render_reference_pages_when_guides", async () => {
  // 準備
  const { renderReferencePages } = await loadPages();
  // 実行
  const { pages, problems } = renderReferencePages({
    pages: [
      createPage({
        sections: [
          createInterfaceSection({
            guides: ["導入/文書を描く.md", "書き方/記法.mark.md#表"],
          }),
        ],
      }),
    ],
    unpublished: NO_UNPUBLISHED,
    publicLinks: {},
    documents: createDocuments([createInterface()]),
    defaults: NO_DEFAULTS,
    cssValues: EMPTY_CSS_VALUES,
  });
  // 検証
  expect(problems).toEqual([]);
  expect(pages[0]?.content).toContain(
    [
      "### 関連ページ",
      "",
      "- [文書を描く](./導入/文書を描く.md)",
      "- [記法](./書き方/記法.mark.md#表)",
    ].join("\n"),
  );
});

// 公開できない記載の場所を返却する（正常系）
test("test_render_reference_pages_when_internal_text", async () => {
  // 準備
  const { renderReferencePages } = await loadPages();
  const documents = createDocuments([
    createInterface({ lead: "CFG-472-3 の値で描く。" }),
  ]);
  // 実行
  const { problems } = renderReferencePages({
    pages: [createPage()],
    unpublished: NO_UNPUBLISHED,
    publicLinks: {},
    documents,
    defaults: NO_DEFAULTS,
    cssValues: EMPTY_CSS_VALUES,
  });
  // 検証
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(PAGE_PATH);
  expect(problems[0]).toContain("文書を描く");
  expect(problems[0]).toContain("CFG-472-3");
});

// リポジトリの 5 ページが設計書と一致する（正常系）
test("test_reference_pages_up_to_date", async () => {
  // 準備
  const { loadDesignDocuments, renderReferencePages } = await loadPages();
  const { PUBLIC_DOCUMENT_LINKS, REFERENCE_PAGES, UNPUBLISHED_SOURCES } =
    await loadDefinitions();
  const { readCssValues } = await loadCssValues();
  const { loadSettingDefaults } = await import(
    "../../../scripts/setting-defaults.ts"
  );
  const documents = await loadDesignDocuments({ root: REPOSITORY_ROOT });
  const names = listAt({
    value: documents.get("DATA-1000-1"),
    path: ["fields"],
  }).map((field) => textAt({ value: field, path: ["key"] }));
  const cssValues = readCssValues({
    css: await readFile(join(REPOSITORY_ROOT, "src", "index.css"), "utf8"),
    packetSource: await readFile(
      join(REPOSITORY_ROOT, "src", "map", "packet.ts"),
      "utf8",
    ),
    names,
  });
  // 実行
  const { pages, problems } = renderReferencePages({
    pages: REFERENCE_PAGES,
    unpublished: UNPUBLISHED_SOURCES,
    publicLinks: PUBLIC_DOCUMENT_LINKS,
    documents,
    defaults: await loadSettingDefaults({ root: REPOSITORY_ROOT, documents }),
    cssValues,
  });
  // 検証
  expect(problems).toEqual([]);
  expect(pages).toHaveLength(5);
  for (const { path, content } of pages) {
    const actual = await readFile(join(REPOSITORY_ROOT, path), "utf8");
    expect(
      actual === content,
      `${path} が設計書と一致しません。npm run docs:reference を実行してください`,
    ).toBe(true);
  }
});

// 同じページに無い見出しへ任せる定義で止める（異常系）
test("test_render_reference_pages_when_same_as_missing", async () => {
  // 準備
  const { renderReferencePages } = await loadPages();
  const page = createPage({
    sections: [
      createInterfaceSection({
        sameAs: { heading: "無い見出し", parts: ["request"] },
      }),
    ],
  });
  // 実行・検証
  expect(() =>
    renderReferencePages({
      pages: [page],
      unpublished: NO_UNPUBLISHED,
      publicLinks: {},
      documents: createDocuments([createInterface()]),
      defaults: NO_DEFAULTS,
      cssValues: EMPTY_CSS_VALUES,
    }),
  ).toThrow("文書を描く: 無い見出し が同じページにありません");
});

// リクエスト・レスポンス・エラーの表を作る（正常系）
test("test_render_interface_section", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface({
      request: [
        {
          name: "element",
          type: "HTMLElement",
          required: true,
          description: "描く先の要素。",
        },
        {
          name: "options",
          type: "MountOptions",
          required: false,
          default: "{}",
          description: "描き方の指定。",
          constraints: "省けば既定で描く。",
        },
      ],
      request_example: "```ts\nmount(element);\n```",
      response: [
        { name: "handle", type: "Handle", description: "描いた文書。" },
      ],
      exceptions: [
        {
          name: "TypeError",
          condition: "要素が無い。要素を指定する",
        },
      ],
    }),
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection(),
    documents,
  });
  // 検証
  expect(headingsOf(markdown)).toEqual([
    "## 文書を描く",
    "### リクエスト",
    "### レスポンス",
    "### エラー",
  ]);
  expect(markdown).toContain("要素の中に文書を描く。");
  expect(markdown).toMatch(/\| `element` \| 必須 \| `HTMLElement` \|/);
  expect(markdown).toMatch(
    /\| `options` \| 任意 \| `MountOptions` \| `\{\}` \|/,
  );
  expect(markdown).toMatch(/描き方の指定。(?:<br>)?省けば既定で描く。/);
  expect(markdown).toContain("```ts\nmount(element);\n```");
  expect(markdown).toMatch(/\| `handle` \| `Handle` \| 描いた文書。 \|/);
  expect(markdown).toContain(
    "| 名前 | 発生条件 |\n| --- | --- |\n| TypeError | 要素が無い。要素を指定する |",
  );
});

// CLI の小見出しにする（正常系）
test("test_render_interface_section_when_cli", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface({
      request: [
        {
          name: "file",
          type: "string",
          required: true,
          description: "書き出す文書。",
        },
      ],
      exceptions: [{ name: "終了コード 1", condition: "文書が無い" }],
    }),
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection({
      style: "cli",
      usage: "```bash\nmdmark export guide.md\n```",
    }),
    documents,
  });
  // 検証
  expect(
    headingsOf(markdown).filter((line) => line.startsWith("### ")),
  ).toEqual(["### 使用方法", "### 引数", "### 終了コード"]);
  expect(markdown).toContain("mdmark export guide.md");
});

// 内部向けの項目を掲載しない（正常系）
test("test_render_interface_section_omits_internal", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface({
      constraints: [
        {
          item: "描く順番",
          constraint:
            "記載した順に描く。\n\n<!-- 公開しない補足 -->\n\n- 内部の補足",
          decided_by: "決めた経緯",
        },
        { item: "確認の方法", constraint: "掲載しない中身。" },
      ],
    }),
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection({ omitConstraints: ["確認の方法"] }),
    documents,
  });
  // 検証
  expect(markdown).toContain("### 決まり");
  expect(markdown).toContain("#### 描く順番\n\n記載した順に描く。");
  for (const hidden of [
    "確認の方法",
    "掲載しない中身",
    "内部の補足",
    "公開しない補足",
    "決めた経緯",
  ]) {
    expect(markdown).not.toContain(hidden);
  }
});

// 副作用と重ねて呼んだ場合の扱いを掲載する（正常系）
test("test_render_interface_section_when_effects", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface({
      side_effects: "要素の中身を書き換える。",
      exclusivity: "後の呼び出しで描き直す。",
    }),
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection(),
    documents,
  });
  const command = renderInterfaceSection({
    section: createInterfaceSection({ style: "cli" }),
    documents,
  });
  // 検証
  expect(markdown).toContain("### 副作用\n\n要素の中身を書き換える。");
  expect(markdown).toContain(
    "### 重ねて呼んだ場合\n\n後の呼び出しで描き直す。",
  );
  expect(command).toContain(
    "### 重ねて実行した場合\n\n後の呼び出しで描き直す。",
  );
});

// 指定した項目と、制約をほかの見出しに任せるセクションの副作用を掲載しない（正常系）
test("test_render_interface_section_omits_effects", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface({
      side_effects: "内部の状態を書き換える。",
      exclusivity: "後の呼び出しで描き直す。",
    }),
  ]);
  // 実行
  const omitted = renderInterfaceSection({
    section: createInterfaceSection({ omitEffects: ["side_effects"] }),
    documents,
  });
  const shared = renderInterfaceSection({
    section: createInterfaceSection({
      sameAs: { heading: "描く", parts: ["constraints"] },
    }),
    documents,
  });
  // 検証
  expect(omitted).not.toContain("内部の状態を書き換える。");
  expect(omitted).toContain("後の呼び出しで描き直す。");
  expect(shared).not.toContain("内部の状態を書き換える。");
  expect(shared).not.toContain("後の呼び出しで描き直す。");
});

// 設計書に無い項目を掲載しない指定にした定義で止める（異常系）
test("test_render_interface_section_when_unknown_effect", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderInterfaceSection({
      section: createInterfaceSection({ omitEffects: ["exclusivity"] }),
      documents: createDocuments([createInterface()]),
    }),
  ).toThrow("文書を描く: IF-1-1 の exclusivity がありません");
});

// 上限の値を原本から掲載する（正常系）
test("test_render_interface_section_when_limits", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface(),
    {
      id: "NFR-1-1",
      requirements: [{ id: "print-wait", value: "10", unit: "秒" }],
    },
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection({
      limits: [
        { name: "印刷の待ち", source: "NFR-1-1", key: "print-wait" },
        { name: "保つ文書の数", value: "9" },
      ],
    }),
    documents,
  });
  // 検証
  const limits = markdown.slice(markdown.indexOf("### 上限"));
  expect(limits).toContain("| 印刷の待ち | 10 秒 |");
  expect(limits).toContain("| 保つ文書の数 | 9 |");
});

// 設計書に無い制約の名前で止める（異常系）
test("test_render_interface_section_when_unknown_constraint", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderInterfaceSection({
      section: createInterfaceSection({ omitConstraints: ["無い制約"] }),
      documents: createDocuments([createInterface()]),
    }),
  ).toThrow("文書を描く: IF-1-1 の 無い制約 がありません");
});

// ほかの見出しに任せる項目をリンクにする（正常系）
test("test_render_interface_section_when_same_as", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface({
      request: [
        {
          name: "element",
          type: "HTMLElement",
          required: true,
          description: "描く先の要素。",
        },
      ],
      constraints: [{ item: "描く順番", constraint: "記載した順に描く。" }],
    }),
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection({
      heading: "横に描く",
      style: "command",
      intro: "横の列に描く。",
      sameAs: { heading: "文書を描く", parts: ["request", "constraints"] },
    }),
    documents,
  });
  // 検証
  expect(markdown).toContain("横の列に描く。");
  expect(markdown).not.toContain("要素の中に文書を描く。");
  expect(markdown).toContain("### 引数\n\n[文書を描く](#文書を描く) と同じ。");
  expect(markdown).not.toContain("描く先の要素。");
  expect(markdown).not.toContain("記載した順に描く。");
});

// データの設計書のキーを表にする（正常系）
test("test_render_interface_section_when_data", async () => {
  // 準備
  const { renderInterfaceSection } = await loadPages();
  const documents = createDocuments([
    createInterface(),
    {
      id: "DATA-1-1",
      fields: [
        {
          key: "columns",
          type: "Column[]",
          required: true,
          description: "列の定義。",
        },
        { key: "rows", type: "Row[]", description: "行のデータ。" },
      ],
      notes: {
        項目の詳細: "- `columns`: 列の決まり",
        "項目の詳細（2）": "- `rows`: 行の決まり",
        検査: "内部の検査",
      },
    },
  ]);
  // 実行
  const markdown = renderInterfaceSection({
    section: createInterfaceSection({
      data: [{ heading: "表のデータ", source: "DATA-1-1" }],
    }),
    documents,
  });
  // 検証
  const table = markdown.slice(markdown.indexOf("### 表のデータ"));
  expect(table).toMatch(/\| `columns` \|.*\| `Column\[\]` \|.*列の定義。 \|/);
  expect(table).toMatch(/\| `rows` \|.*\| `Row\[\]` \|.*行のデータ。 \|/);
  expect(
    table.endsWith("- `columns`: 列の決まり\n\n- `rows`: 行の決まり"),
  ).toBe(true);
  expect(table).not.toContain("内部の検査");
});

// キー 1 つの属性の表と記載例を作る（正常系）
test("test_render_settings_section", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  const documents = createDocuments([
    {
      id: "CFG-1-1",
      settings: [
        createSetting({
          allowed: "相対パスは設定のフォルダから。",
          missing: "既定の CSS のみで描く",
        }),
      ],
      notes: {
        再読み込み: "内部の作り",
        記載例: "**`index`**\n\n```yaml\nindex: a.yaml\n```",
        "記載例（2）":
          "**`theme`**\n\n```yaml\ntheme: a.css\n```\n\n文書に適用する。",
      },
    },
  ]);
  // 実行
  const markdown = renderSettingsSection({
    section: createSettingsSection(),
    documents,
    defaults: new Map([["CFG-1-1#theme", "`base.css`"]]),
  });
  // 検証
  expect(markdown.startsWith("## 見出し\n")).toBe(true);
  expect(markdown).toContain("適用する CSS のパス。");
  expect(markdown).toContain("| 型 | `string` |");
  expect(markdown).toContain("| 既定 | `base.css` |");
  expect(markdown).toContain("| 許可する値 | 相対パスは設定のフォルダから。 |");
  expect(markdown).toContain("| 省いた場合 | 既定の CSS のみで描く |");
  expect(
    markdown.endsWith("```yaml\ntheme: a.css\n```\n\n文書に適用する。"),
  ).toBe(true);
  expect(markdown).not.toContain("index: a.yaml");
  expect(markdown).not.toContain("内部の作り");
});

// ページの定義の既定値を、原本の既定値より優先する（正常系）
test("test_render_settings_section_when_section_defaults", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  // 実行
  const markdown = renderSettingsSection({
    section: createSettingsSection({ defaults: { theme: "全ての CSS" } }),
    documents: createDocuments([
      { id: "CFG-1-1", settings: [createSetting()] },
    ]),
    defaults: new Map([["CFG-1-1#theme", "`base.css`"]]),
  });
  // 検証
  expect(markdown).toContain("| 既定 | 全ての CSS |");
  expect(markdown).not.toContain("base.css");
});

// 掲載しないキーの既定値を持つ定義で止める（異常系）
test("test_render_settings_section_when_unknown_default", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderSettingsSection({
      section: createSettingsSection({ defaults: { index: "a.yaml" } }),
      documents: createDocuments([
        { id: "CFG-1-1", settings: [createSetting()] },
      ]),
      defaults: NO_DEFAULTS,
    }),
  ).toThrow("見出し: 既定値を指定した index が掲載するキーにありません");
});

// 複数のキーを 1 つの表にし、記載例を続ける（正常系）
test("test_render_settings_section_when_table", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  const documents = createDocuments([
    {
      id: "CFG-1-1",
      settings: [
        createSetting({ missing: "適用しない" }),
        createSetting({ key: "index", description: "索引。" }),
      ],
      notes: { 記載例: "**`index`**\n\n```yaml\nindex: a.yaml\n```" },
    },
  ]);
  // 実行
  const markdown = renderSettingsSection({
    section: createSettingsSection({
      layout: "table",
      keys: ["theme", "index"],
    }),
    documents,
    defaults: new Map([["CFG-1-1#index", "`b`"]]),
  });
  // 検証
  const rows = markdown.split("\n").filter((line) => line.startsWith("|"));
  expect(rows).toEqual([
    "| キー | 型 | 既定 | 省いた場合 | 説明 |",
    "| --- | --- | --- | --- | --- |",
    "| `theme` | `string` |  | 適用しない | 適用する CSS のパス。 |",
    "| `index` | `string` | `b` |  | 索引。 |",
  ]);
  expect(markdown.endsWith("**`index`**\n\n```yaml\nindex: a.yaml\n```")).toBe(
    true,
  );
});

// 設計書に無いキーで止める（異常系）
test("test_render_settings_section_when_unknown_key", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderSettingsSection({
      section: createSettingsSection({ keys: ["unknown"] }),
      documents: createDocuments([
        { id: "CFG-1-1", settings: [createSetting()] },
      ]),
      defaults: NO_DEFAULTS,
    }),
  ).toThrow("見出し: CFG-1-1 の unknown がありません");
});

// 表の後ろに制約と設計書の補足を掲載する（正常系）
test("test_render_settings_section_when_constraints", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  const documents = createDocuments([
    {
      id: "CFG-1-1",
      settings: [createSetting()],
      notes: { 記載例: "設計書の記載例。" },
    },
    createInterface({
      constraints: [{ item: "取り出し方", constraint: "近い設定を使用する。" }],
    }),
  ]);
  // 実行
  const markdown = renderSettingsSection({
    section: createSettingsSection({
      constraints: [{ source: "IF-1-1", items: ["取り出し方"] }],
      documentNotes: ["記載例"],
    }),
    documents,
    defaults: NO_DEFAULTS,
  });
  // 検証
  const table = markdown.lastIndexOf("\n| ");
  const constraint = markdown.indexOf("近い設定を使用する。");
  const note = markdown.indexOf("設計書の記載例。");
  expect(table).toBeGreaterThan(-1);
  expect(constraint).toBeGreaterThan(table);
  expect(note).toBeGreaterThan(constraint);
});

// 反映の値を表示の単語にする（正常系）
test("test_render_settings_section_reload", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  const reloads = ["immediate", "reload", "restart"];
  const documents = createDocuments([
    {
      id: "CFG-1-1",
      settings: reloads.map((reload) => createSetting({ key: reload, reload })),
    },
  ]);
  // 実行
  const markdown = renderSettingsSection({
    section: createSettingsSection({ keys: reloads }),
    documents,
    defaults: NO_DEFAULTS,
  });
  // 検証
  const rows = markdown
    .split("\n")
    .filter((line) => line.startsWith("| 反映 |"));
  expect(rows).toEqual([
    "| 反映 | 即時 |",
    "| 反映 | 再読み込み |",
    "| 反映 | 再起動 |",
  ]);
});

// 知らない反映の値で止める（異常系）
test("test_render_settings_section_when_unknown_reload", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderSettingsSection({
      section: createSettingsSection(),
      documents: createDocuments([
        { id: "CFG-1-1", settings: [createSetting({ reload: "later" })] },
      ]),
      defaults: NO_DEFAULTS,
    }),
  ).toThrow("見出し: theme の reload の値 later に対応していません");
});

// 設計書に無い補足の指定で止める（異常系）
test("test_render_settings_section_when_unknown_note", async () => {
  // 準備
  const { renderSettingsSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderSettingsSection({
      section: createSettingsSection({ documentNotes: ["無い補足"] }),
      documents: createDocuments([
        { id: "CFG-1-1", settings: [createSetting()] },
      ]),
      defaults: NO_DEFAULTS,
    }),
  ).toThrow("見出し: CFG-1-1 の 無い補足 がありません");
});

/** 2 つの変数を持つ CSS 変数の一覧の設計書 */
const CSS_VARIABLE_DOCUMENT = {
  id: "DATA-1-1",
  fields: [
    { key: "--mdmark-space", type: "string", description: "ブロックの間隔" },
    { key: "--mdmark-color-link", type: "string", description: "リンクの色" },
  ],
  notes: {
    補足: "上書きできる。",
    項目の詳細: "- `--mdmark-space`: 記載場所",
    既定の値: "内部の変数",
  },
};

// 既定とテーマの値の表を作る（正常系）
test("test_render_css_variable_section", async () => {
  // 準備
  const { renderCssVariableSection } = await loadPages();
  // 実行
  const markdown = renderCssVariableSection({
    section: createCssSection(),
    documents: createDocuments([CSS_VARIABLE_DOCUMENT]),
    cssValues: {
      light: new Map([
        ["--mdmark-color-link", "#00f"],
        ["--mdmark-space", "1rem"],
      ]),
      dark: new Map([["--mdmark-color-link", "#99f"]]),
      themes: new Map([
        [
          "theme-paper",
          {
            light: new Map([["--mdmark-color-link", "#800"]]),
            dark: new Map([["--mdmark-color-link", "#f88"]]),
          },
        ],
      ]),
    },
  });
  // 検証
  expect(markdown).toContain("上書きできる。\n\n- `--mdmark-space`: 記載場所");
  expect(markdown).not.toContain("内部の変数");
  const [defaults = "", theme = ""] = markdown.split("#### theme-paper");
  const rows = defaults.split("\n").filter((line) => line.startsWith("| `--"));
  expect(rows).toEqual([
    "| `--mdmark-space` | `1rem` |  | ブロックの間隔 |",
    "| `--mdmark-color-link` | `#00f` | `#99f` | リンクの色 |",
  ]);
  expect(theme).toContain("| `--mdmark-color-link` | `#800` | `#f88` |");
});

// 既定の値が無い変数で止める（異常系）
test("test_render_css_variable_section_when_value_missing", async () => {
  // 準備
  const { renderCssVariableSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderCssVariableSection({
      section: createCssSection(),
      documents: createDocuments([CSS_VARIABLE_DOCUMENT]),
      cssValues: {
        ...EMPTY_CSS_VALUES,
        light: new Map([["--mdmark-space", "1rem"]]),
      },
    }),
  ).toThrow(
    "--mdmark-color-link の既定の値を src/index.css から読み込めません",
  );
});

/** 3 件の制約を持つ設計書 */
const THREE_CONSTRAINTS = createInterface({
  constraints: [
    { item: "一", constraint: "一つ目の中身。" },
    { item: "二", constraint: "二つ目の中身。" },
    { item: "三", constraint: "三つ目の中身。" },
  ],
});

// 指定した制約のみを並べる（正常系）
test("test_render_constraint_section", async () => {
  // 準備
  const { renderConstraintSection } = await loadPages();
  // 実行
  const markdown = renderConstraintSection({
    section: createConstraintSection({ items: ["三", "一"] }),
    documents: createDocuments([THREE_CONSTRAINTS]),
  });
  // 検証
  expect(markdown.trimEnd()).toBe(
    "## 接続先\n\n三つ目の中身。\n\n一つ目の中身。",
  );
});

// 設計書に無い項目で止める（異常系）
test("test_render_constraint_section_when_unknown_item", async () => {
  // 準備
  const { renderConstraintSection } = await loadPages();
  // 実行・検証
  expect(() =>
    renderConstraintSection({
      section: createConstraintSection({ items: ["無い項目"] }),
      documents: createDocuments([THREE_CONSTRAINTS]),
    }),
  ).toThrow("接続先: IF-1-1 の 無い項目 がありません");
});

// 公開するセクションへのリンクにする（正常系）
test("test_link_design_references", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  // 実行
  const result = linkDesignReferences({
    text: "インターフェース定義『文書を描く』の結果",
    source: "IF-1-9",
    page: PAGE_PATH,
    links: [createLink()],
  });
  // 検証
  expect(result).toEqual({
    text: "[文書を描く](#文書を描く)の結果",
    rest: [],
  });
});

// 公開できない記載を返却する（正常系）
test("test_link_design_references_when_internal", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  // 実行
  const { rest } = linkDesignReferences({
    text: [
      "部品設計『表』に従う。",
      "モデリング『map の補足』を参照する。",
      "CFG-472-3 の値。",
      "`src/index.css` で宣言する。",
      "#123 で決めた。",
      "確認ログを参照する。",
      "結合テストで確認する。",
      "文書を描く.ts と同じ順に描く。",
      "構造はモジュール構成で決める。",
      "[種類](id:IF-472-39#response[種類]) の値。",
      "この設計書が契約の原本。",
      "owner/repository#123 で決めた。",
    ].join("\n"),
    source: "IF-1-1",
    page: PAGE_PATH,
    links: [],
  });
  // 検証
  expect(rest).toHaveLength(12);
});

// 色の値とコードブロックを対象にしない（正常系）
test("test_link_design_references_ignores_code", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  const text = [
    "背景は `#131316`。",
    "",
    "```yaml",
    "paths: [`docs/a.md`] # インターフェース定義『文書を描く』",
    "```",
  ].join("\n");
  // 実行
  const result = linkDesignReferences({
    text,
    source: "IF-1-9",
    page: PAGE_PATH,
    links: [createLink()],
  });
  // 検証
  expect(result).toEqual({ text, rest: [] });
});

// 掲載した制約へのリンクにする（正常系）
test("test_link_design_references_when_constraint", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  const links = [
    createLink({
      name: "インターフェース定義『図を描く』",
      source: "IF-1-2",
      url: "#図を描く",
      constraints: new Map([["図の移動", "#図の移動"]]),
    }),
    createLink({ constraints: new Map([["表の操作", "#表の操作"]]) }),
  ];
  // 実行
  const { text, rest } = linkDesignReferences({
    text: "制約『図の移動』と、文書を描く.ts の制約「表の操作」と、制約『掲載しない項目』",
    source: "IF-1-2",
    page: PAGE_PATH,
    links,
  });
  // 検証
  expect(text).toContain("(#図の移動)");
  expect(text).toContain("(#表の操作)");
  expect(text).not.toContain("制約『図の移動』");
  expect(text).not.toContain("文書を描く.ts");
  expect(rest).toEqual(["制約『掲載しない項目』"]);
});

/** 同じ名前で、設計書とページが異なる公開する先 2 つ */
const SAME_NAME_LINKS = [
  createLink({
    name: "インターフェース定義『文書を書き出す』",
    source: "IF-1-3",
    page: "docs/guide/CLI.mark.md",
    url: "./CLI.mark.md#文書を書き出す",
    constraints: new Map([["終了コード", "./CLI.mark.md#終了コード"]]),
  }),
  createLink({
    name: "インターフェース定義『文書を書き出す』",
    source: "IF-1-4",
    page: "docs/guide/MCP.mark.md",
    url: "./MCP.mark.md#文書を書き出す",
  }),
];

// 同じ名前の設計書は、同じページのものへのリンクにする（正常系）
test("test_link_design_references_when_same_name", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  for (const links of [SAME_NAME_LINKS, [...SAME_NAME_LINKS].reverse()]) {
    // 実行
    const { text, rest } = linkDesignReferences({
      text: "インターフェース定義『文書を書き出す』",
      source: "IF-1-9",
      page: "docs/guide/MCP.mark.md",
      links,
    });
    // 検証
    expect(text).toContain("MCP.mark.md#文書を書き出す");
    expect(rest).toEqual([]);
  }
});

// 同じページに無ければ、指定した制約を掲載したものへのリンクにする（正常系）
test("test_link_design_references_when_same_name_constraint", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  // 実行
  const { text, rest } = linkDesignReferences({
    text: "インターフェース定義『文書を書き出す』の制約『終了コード』",
    source: "IF-1-9",
    page: PAGE_PATH,
    links: SAME_NAME_LINKS,
  });
  // 検証
  expect(text).toContain("(./CLI.mark.md#終了コード)");
  expect(rest).toEqual([]);
});

// 1 つに決定できない参照を返却する（正常系）
test("test_link_design_references_when_ambiguous", async () => {
  // 準備
  const { linkDesignReferences } = await loadPages();
  const source = "インターフェース定義『文書を書き出す』と同じ";
  // 実行
  const { text, rest } = linkDesignReferences({
    text: source,
    source: "IF-1-9",
    page: PAGE_PATH,
    links: SAME_NAME_LINKS,
  });
  // 検証
  expect(text).toBe(source);
  expect(rest).toEqual(["インターフェース定義『文書を書き出す』"]);
});

// どこにも無い設計書とキーを返却する（正常系）
test("test_find_uncovered_sources", async () => {
  // 準備
  const { findUncoveredSources } = await loadPages();
  // 実行
  const problems = findUncoveredSources({
    pages: [createPage()],
    unpublished: NO_UNPUBLISHED,
    documents: createDocuments([
      createInterface(),
      createInterface({ id: "IF-1-2" }),
      { id: "CFG-1-1", settings: [createSetting()] },
    ]),
  });
  // 検証
  expect(problems).toHaveLength(2);
  expect(problems[0]).toContain("IF-1-2");
  expect(problems[1]).toContain("CFG-1-1");
  expect(problems[1]).toContain("theme");
});

// 全てあれば空にする（正常系）
test("test_find_uncovered_sources_when_covered", async () => {
  // 準備
  const { findUncoveredSources } = await loadPages();
  // 実行
  const problems = findUncoveredSources({
    pages: [
      createPage({
        sections: [createInterfaceSection(), createSettingsSection()],
      }),
    ],
    unpublished: {
      interfaces: { "IF-1-2": "フックのため" },
      settings: { "CFG-1-2#*": "開発者のみが使用するため" },
    },
    documents: createDocuments([
      createInterface(),
      createInterface({ id: "IF-1-2" }),
      { id: "CFG-1-1", settings: [createSetting()] },
      { id: "CFG-1-2", settings: [createSetting({ key: "PORT" })] },
    ]),
  });
  // 検証
  expect(problems).toEqual([]);
});

// 公開しない一覧に残った、設計書の無い ID を返却する（正常系）
test("test_find_uncovered_sources_when_stale", async () => {
  // 準備
  const { findUncoveredSources } = await loadPages();
  // 実行
  const problems = findUncoveredSources({
    pages: [createPage()],
    unpublished: { interfaces: { "IF-1-8": "削除した" }, settings: {} },
    documents: createDocuments([createInterface()]),
  });
  // 検証
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("IF-1-8");
});

// 指した要素が無ければ止める（異常系）
test("test_read_limit_when_missing", async () => {
  // 準備
  const { readLimit } = await loadPages();
  // 実行・検証
  expect(() =>
    readLimit({
      limit: { name: "上限", source: "NFR-1-1", key: "print-wait" },
      documents: createDocuments([{ id: "NFR-1-1", requirements: [] }]),
    }),
  ).toThrow("NFR-1-1 の print-wait がありません");
});

// 縦線と改行を変換する（正常系）
test("test_render_table", async () => {
  // 準備
  const { renderTable } = await loadPages();
  // 実行
  const markdown = renderTable({
    headings: ["一", "二", "三"],
    rows: [["a | b", String.raw`a \| b`, "1 行目\n2 行目"]],
  });
  // 検証
  expect(markdown).not.toContain("<!-- table");
  expect(markdown).toContain(
    String.raw`| a \| b | a \| b | 1 行目<br>2 行目 |`,
  );
});

// 行の多い表をマーカーで囲む（正常系）
test("test_render_table_when_many_rows", async () => {
  // 準備
  const { renderTable } = await loadPages();
  const rowsOf = (count: number): string[][] =>
    Array.from({ length: count }, () => ["a", "b"]);
  // 実行
  const [few, many] = [5, 6].map((count) =>
    renderTable({ headings: ["一", "二"], rows: rowsOf(count) }),
  );
  // 検証
  expect(few).not.toContain("<!-- table");
  expect(many?.startsWith('<!-- table: {"kind": "data"} -->')).toBe(true);
  expect(many?.trimEnd().endsWith("<!-- /table -->")).toBe(true);
});

// 全て空の列を除く（正常系）
test("test_render_table_drops_empty_column", async () => {
  // 準備
  const { renderTable } = await loadPages();
  // 実行
  const markdown = renderTable({
    headings: ["一", "二", "三"],
    rows: [
      ["a", "", "b"],
      ["c", "", "d"],
    ],
  });
  // 検証
  const rows = markdown.split("\n").filter((line) => line.startsWith("|"));
  expect(rows).toEqual([
    "| 一 | 三 |",
    "| --- | --- |",
    "| a | b |",
    "| c | d |",
  ]);
});

// コードブロックを表の外へ出す（正常系）
test("test_render_table_when_block_in_cell", async () => {
  // 準備
  const { renderTable } = await loadPages();
  // 実行
  const markdown = renderTable({
    headings: ["名前", "説明"],
    rows: [["`options`", "指定。\n\n```ts\nconst a = 1;\n```"]],
  });
  // 検証
  expect(markdown).toContain("| `options` | 表の後に記載 |");
  const after = markdown.slice(markdown.lastIndexOf("\n| "));
  expect(after).toContain("**`options`**");
  expect(after).toContain("```ts\nconst a = 1;\n```");
});

// 入れ子の無い箇条書きはセルに残す（正常系）
test("test_render_table_when_list_in_cell", async () => {
  // 準備
  const { renderTable } = await loadPages();
  // 実行
  const markdown = renderTable({
    headings: ["名前", "説明"],
    rows: [
      ["`a`", "指定。\n\n- 一つ目の\n  続き\n- 二つ目"],
      ["`b`", "- 親\n  - 子"],
    ],
  });
  // 検証
  expect(markdown).toContain("| `a` | 指定。<br>・一つ目の続き<br>・二つ目 |");
  expect(markdown).toContain("| `b` | 表の後に記載 |");
});

/** `main` が読み込む作業ツリーを作る */
const createTree = async (lead: string): Promise<string> => {
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "docs/interface/IF-1-1.ts.yaml": `id: IF-1-1\ntitle: 文書を描く\nlead: ${lead}\nrequest: []\n`,
      "docs/config/index.yaml": "items: []\n",
      "docs/data/index.yaml": "items: []\n",
      "docs/nonfunctional/index.yaml": "items: []\n",
      "docs/guide/index.yaml": "items: []\n",
      "src/index.css": ":root { --mdmark-space: 1rem; }\n",
      "src/map/packet.ts": "export {};\n",
    },
  });
  return root;
};

// ページを書き込む（正常系）
test("test_main", async () => {
  // 準備
  const { main } = await loadPages();
  const root = await createTree("要素の中に文書を描く。");
  const lines: string[] = [];
  const errors: string[] = [];
  // 実行
  const code = await main({
    root,
    pages: [createPage()],
    unpublished: NO_UNPUBLISHED,
    write: (line) => lines.push(line),
    writeError: (line) => errors.push(line),
  });
  // 検証
  expect(code).toBe(0);
  expect(await readFile(join(root, PAGE_PATH), "utf8")).toContain(
    "## 文書を描く",
  );
  expect(lines.join("\n")).toContain(PAGE_PATH);
  expect(errors).toEqual([]);
});

// 問題があれば書き込まない（異常系）
test("test_main_when_problems", async () => {
  // 準備
  const { main } = await loadPages();
  const root = await createTree("CFG-472-3 の値で描く。");
  const lines: string[] = [];
  const errors: string[] = [];
  // 実行
  const code = await main({
    root,
    pages: [createPage()],
    unpublished: NO_UNPUBLISHED,
    write: (line) => lines.push(line),
    writeError: (line) => errors.push(line),
  });
  // 検証
  expect(code).toBe(1);
  expect(existsSync(join(root, PAGE_PATH))).toBe(false);
  expect(lines).toEqual([]);
  expect(errors.join("\n")).toContain("CFG-472-3");
});
