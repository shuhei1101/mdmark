import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { LoadedConfig } from "../../../../src/cli/config.ts";
import { PACKET_FILLS, PACKET_PALETTES } from "../../../../src/map/packet.ts";
import { COLOR_NAMES } from "../../../../src/shared/colors.logic.ts";
import { errorOf } from "../../../checked.ts";
import {
  CLEAN_INDEX,
  createIo,
  useTempDirs,
  writeFiles,
} from "../../helpers/cli.ts";
import { REPLY_TIME_TEXT, wrapDirective } from "../../helpers/diagrams.ts";
import { BASE_TAG, setUpChangeTogetherRepository } from "../../helpers/git.ts";
import {
  INQUIRY_SEQ_TEXT,
  INQUIRY_TEXT,
} from "../../helpers/retired-diagrams.ts";

/** 点検の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCheck = () => import("../../../../src/cli/check.ts");

const createTempDir = useTempDirs();

/** build の設定を `lines` で書き換えられる、ずれの無いフォルダを作る */
const createCleanDir = async ({
  buildLines: buildLinesOption,
  extraDocs,
}: {
  buildLines?: string[];
  extraDocs?: string;
} = {}): Promise<string> => {
  const dir = await createTempDir();
  const buildLines = buildLinesOption ?? [
    '  include: ["docs/*.md"]',
    "  out: dist/docs.html",
  ];
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": [
        "index: docs/index.yaml",
        "build:",
        ...buildLines,
        "",
      ].join("\n"),
      "docs/index.yaml": extraDocs ? `${CLEAN_INDEX}${extraDocs}` : CLEAN_INDEX,
      "docs/a.md": "# A\n",
      "docs/b.md": "# B\n",
    },
  });
  return dir;
};

// ずれの無いフォルダで 0 件（正常系）
test("test_run_check", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const dir = await createCleanDir();
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runCheck({ options: {}, io });
  // 検証
  expect(code).toBe(0);
  expect(stdout).toEqual(["ずれ 0 件"]);
});

// 設定の schema と索引の missing_doc をこの順に出す（正常系）
test("test_run_check_when_drift", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const dir = await createCleanDir({
    buildLines: ['  include: ["docs/*.md"]'],
    extraDocs: "  - id: old\n    path: old.md\n    title: Old\n",
  });
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runCheck({ options: {}, io });
  // 検証
  expect(code).toBe(1);
  expect(stdout).toHaveLength(3);
  expect(stdout[0]).toMatch(/^mdmark\.config\.yaml:build: schema: /);
  expect(stdout[0]).toContain("build.out");
  expect(stdout[1]).toMatch(
    /^docs\/index\.yaml:docs\[2\]\.path: missing_doc: /,
  );
  expect(stdout[1]).toContain("old.md");
  expect(stdout[2]).toBe("ずれ 2 件");
});

// build の対象が 0 件なら no_documents（正常系）
test("test_run_check_when_no_documents", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const dir = await createCleanDir({
    buildLines: ['  include: ["nothing/**/*.md"]', "  out: dist/docs.html"],
  });
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runCheck({ options: {}, io });
  // 検証
  expect(code).toBe(1);
  expect(
    stdout.some((line) =>
      line.startsWith("mdmark.config.yaml:build.include: no_documents:"),
    ),
  ).toBe(true);
});

// まとめる文書に該当しない build.entry を schema のずれにする（正常系）
test("test_run_check_when_entry_outside", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const dir = await createCleanDir({
    buildLines: [
      '  include: ["docs/*.md"]',
      "  entry: missing.md",
      "  out: dist/docs.html",
    ],
  });
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runCheck({ options: {}, io });
  // 検証
  expect(code).toBe(1);
  expect(
    stdout.some((line) =>
      line.startsWith("mdmark.config.yaml:build.entry: schema:"),
    ),
  ).toBe(true);
});

// 設定の schema と索引の missing_doc をこの順に返却する（正常系）
test("test_collect_check_issues", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createCleanDir({
    buildLines: ['  include: ["docs/*.md"]'],
    extraDocs: "  - id: old\n    path: old.md\n    title: Old\n",
  });
  // 実行
  const issues = await collectCheckIssues({
    path: join(dir, "mdmark.config.yaml"),
  });
  // 検証
  expect(issues.map((issue) => issue.kind)).toEqual(["schema", "missing_doc"]);
});

/** 設定ファイルのフォルダの直下に索引（`index.yaml`）と文書 `a.md`・`b.md` を配置したフォルダを作る */
const createRootDir = async ({
  configLines,
  extraDocs,
  aMarkdown,
  files,
}: {
  configLines?: string[];
  aMarkdown?: string;
  extraDocs?: string;
  files?: Record<string, string>;
} = {}): Promise<string> => {
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": [
        "index: index.yaml",
        ...(configLines ?? []),
        "",
      ].join("\n"),
      "index.yaml": extraDocs ? `${CLEAN_INDEX}${extraDocs}` : CLEAN_INDEX,
      "a.md": aMarkdown ?? "# A\n",
      "b.md": "# B\n",
      ...files,
    },
  });
  return dir;
};

/** 3 行目に知らないマーカー `<!-- tabz -->` を持つ文書 */
const TABZ_MARKDOWN = "# A\n\n<!-- tabz -->\n";

/** 読み込みの時点でブラウザの API を使用する拡張 */
const BROKEN_EXTENSION = [
  "class Broken extends HTMLElement {}",
  'customElements.define("x-broken", Broken);',
  'export default { name: "broken", directive: "broken", load: async () => ({}) };',
  "",
].join("\n");

/** 設定ファイルのフォルダを `dir` にした読み込み済みの設定を作る */
const createLoaded = ({
  dir,
  config,
}: {
  dir: string;
  config: Record<string, unknown>;
}): LoadedConfig => {
  return { path: join(dir, "mdmark.config.yaml"), dir, config };
};

// 知っているマーカーに該当しないマーカーだけをずれにする（正常系）
test("test_check_unknown_marks", async () => {
  // 準備
  const { checkUnknownMarks } = await loadCheck();
  const documents = [
    {
      path: "a.md",
      markdown: [
        '<!-- features: {"toc": true} -->',
        '<!-- table: {"kind": "data"} -->',
        "<!-- tabz -->",
        "<!-- /table -->",
        "",
      ].join("\n"),
    },
  ];
  // 実行
  const issues = checkUnknownMarks({
    documents,
    config: {},
    directives: new Set(),
  });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({
    file: "a.md",
    where: "3",
    kind: "unknown_mark",
  });
  expect(issues[0]?.message).toContain("tabz");
});

// 知っているマーカーを含む純粋な .md だけを、最初のマーカーの行で 1 件にする（正常系）
test("test_check_plain_markdown", async () => {
  // 準備
  const { checkPlainMarkdown } = await loadCheck();
  const table = '<!-- table: {"kind": "data"} -->';
  const documents = [
    {
      path: "a.md",
      markdown: ["# A", "", "", "", table, "", "", "", table, ""].join("\n"),
    },
    { path: "b.mark.md", markdown: `# B\n\n${table}\n` },
    {
      path: "c.md",
      markdown: [
        "# C",
        "",
        "<!-- prettier-ignore -->",
        "| a |",
        "| - |",
        "",
        "```mermaid",
        "flowchart TD",
        "```",
        "",
      ].join("\n"),
    },
    { path: "d.md", markdown: `# D\n\n\`\`\`markdown\n${table}\n\`\`\`\n` },
  ];
  const known = new Set(["table", "features", "mermaid"]);
  // 実行
  const issues = checkPlainMarkdown({ documents, known });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({
    file: "a.md",
    where: "5",
    kind: "plain_md_with_marks",
  });
  expect(issues[0]?.message).toContain("a.mark.md");
  expect(issues[0]?.message).toContain("check.suggestMarkExtension");
});

// 対応表・拡張・check.ignore の名前のマーカーはずれにしない（正常系）
test("test_check_unknown_marks_when_known_by_config", async () => {
  // 準備
  const { checkUnknownMarks } = await loadCheck();
  const documents = [
    {
      path: "a.md",
      markdown: [
        "<!-- mermaid -->",
        '<!-- greet: {"target": "x"} -->',
        "<!-- prettier-ignore -->",
        "",
      ].join("\n"),
    },
  ];
  const config = {
    libraries: { mermaid: "/mermaid.js" },
    check: { ignore: ["prettier-ignore"] },
  };
  // 実行
  const issues = checkUnknownMarks({
    documents,
    config,
    directives: new Set(["greet"]),
  });
  // 検証
  expect(issues).toEqual([]);
});

// 拡張の既定の書き出しの directive を集める（正常系）
test("test_load_extension_directives", async () => {
  // 準備
  const { loadExtensionDirectives } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "extensions/example.js": await readFile(
        join(
          import.meta.dirname,
          "../../../../templates/extensions/example.js",
        ),
        "utf8",
      ),
    },
  });
  const loaded = createLoaded({
    dir,
    config: { extensions: ["extensions/example.js"] },
  });
  // 実行
  const result = await loadExtensionDirectives({
    loaded,
    file: "mdmark.config.yaml",
  });
  // 検証
  expect(result.directives).toEqual(new Set(["greet"]));
  expect(result.issues).toEqual([]);
});

// 読み込みの時点でブラウザの API を使用する拡張を schema のずれにする（異常系）
test("test_load_extension_directives_when_browser_api", async () => {
  // 準備
  const { loadExtensionDirectives } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: { "extensions/broken.js": BROKEN_EXTENSION },
  });
  const loaded = createLoaded({
    dir,
    config: { extensions: ["extensions/broken.js"] },
  });
  // 実行
  const result = await loadExtensionDirectives({
    loaded,
    file: "mdmark.config.yaml",
  });
  // 検証
  expect(result.directives.size).toBe(0);
  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]).toMatchObject({
    where: "extensions[0]",
    kind: "schema",
  });
  expect(result.issues[0]?.message).toContain("HTMLElement");
  expect(result.issues[0]?.message).toContain("load");
});

// 既定の書き出しが directive を持たない拡張を schema のずれにする（異常系）
test("test_load_extension_directives_when_no_directive", async () => {
  // 準備
  const { loadExtensionDirectives } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "extensions/x.js": 'export default { name: "x" };\n',
    },
  });
  const loaded = createLoaded({
    dir,
    config: { extensions: ["extensions/x.js"] },
  });
  // 実行
  const result = await loadExtensionDirectives({
    loaded,
    file: "mdmark.config.yaml",
  });
  // 検証
  expect(result.directives.size).toBe(0);
  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]).toMatchObject({
    where: "extensions[0]",
    kind: "schema",
  });
});

// 無いファイルの拡張はまとめずにずれにしない（正常系）
test("test_load_extension_directives_when_file_missing", async () => {
  // 準備
  const { loadExtensionDirectives } = await loadCheck();
  const dir = await createTempDir();
  const loaded = createLoaded({ dir, config: { extensions: ["missing.js"] } });
  const failingImport = (): Promise<unknown> => {
    return Promise.reject(
      new Error("無いファイルの拡張は読み込まないはずです"),
    );
  };
  // 実行
  const result = await loadExtensionDirectives({
    loaded,
    file: "mdmark.config.yaml",
    importCode: failingImport,
  });
  // 検証
  expect(result.directives.size).toBe(0);
  expect(result.issues).toEqual([]);
});

// 索引の文書と build の文書を重なりを除いてパスの順に返却する（正常系）
test("test_collect_check_documents", async () => {
  // 準備
  const { collectCheckDocuments } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "docs/index.yaml": CLEAN_INDEX,
      "docs/a.md": "# A\n",
      "docs/b.md": "# B\n",
      "notes/c.md": "# C\n",
    },
  });
  const loaded = createLoaded({
    dir,
    config: {
      index: "docs/index.yaml",
      build: { include: ["docs/b.md", "notes/c.md"], out: "dist/docs.html" },
    },
  });
  // 実行
  const documents = await collectCheckDocuments(loaded);
  // 検証
  expect(documents).toEqual([
    { path: "docs/a.md", markdown: "# A\n" },
    { path: "docs/b.md", markdown: "# B\n" },
    { path: "notes/c.md", markdown: "# C\n" },
  ]);
});

// index も build も無い設定では空（正常系）
test("test_collect_check_documents_when_no_index_and_build", async () => {
  // 準備
  const { collectCheckDocuments } = await loadCheck();
  const dir = await createTempDir();
  const loaded = createLoaded({ dir, config: { version: "v0.3.0" } });
  // 実行
  const documents = await collectCheckDocuments(loaded);
  // 検証
  expect(documents).toEqual([]);
});

// 知らないマーカーを checkIndex のずれの後ろに返却する（正常系）
test("test_collect_check_issues_when_unknown_mark", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createRootDir({
    aMarkdown: TABZ_MARKDOWN,
    extraDocs: "  - id: old\n    path: old.md\n    title: Old\n",
  });
  // 実行
  const issues = await collectCheckIssues({
    path: join(dir, "mdmark.config.yaml"),
  });
  // 検証
  expect(issues.map((issue) => issue.kind)).toEqual([
    "missing_doc",
    "unknown_mark",
  ]);
  expect(issues[1]).toMatchObject({ file: "a.md", where: "3" });
});

// 記法を含む純粋な .md の提案を map のずれの後ろに配置し、設定と unknownMarks で止める（正常系）
test("test_collect_check_issues_when_plain_md_has_marks", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const table = '<!-- table: {"kind": "data"} -->';
  const files = {
    "a.md": [
      "# A",
      "",
      "",
      "",
      table,
      "<!-- /table -->",
      "<!-- tabz -->",
      "",
    ].join("\n"),
    "b.md": "# B\n",
    "c.mark.md": `# C\n\n${table}\n<!-- /table -->\n`,
  };
  const extraDocs = "  - id: c\n    path: c.mark.md\n    title: C\n";
  const defaultDir = await createRootDir({ files, extraDocs });
  const offDir = await createRootDir({
    files,
    extraDocs,
    configLines: ["check:", "  suggestMarkExtension: false"],
  });
  // 実行
  const byDefault = await collectCheckIssues({
    path: join(defaultDir, "mdmark.config.yaml"),
  });
  const bySetting = await collectCheckIssues({
    path: join(offDir, "mdmark.config.yaml"),
  });
  const byUpgrade = await collectCheckIssues({
    path: join(defaultDir, "mdmark.config.yaml"),
    options: { unknownMarks: false },
  });
  // 検証
  expect(
    byDefault.map((issue) => [issue.kind, issue.file, issue.where]),
  ).toEqual([
    ["unknown_mark", "a.md", "7"],
    ["plain_md_with_marks", "a.md", "5"],
  ]);
  expect(bySetting.map((issue) => issue.kind)).not.toContain(
    "plain_md_with_marks",
  );
  expect(byUpgrade.map((issue) => issue.kind)).not.toContain(
    "plain_md_with_marks",
  );
});

// 知らないテーマの名前を schema の後・no_documents の前に返却する（正常系）
test("test_collect_check_issues_when_unknown_color_theme", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  // build.out が無いと build ごと落ちて no_documents が出ないため、schema は存在しない拡張で作る
  const buildLines = [
    "extensions: [missing.js]",
    "build:",
    '  include: ["nothing/**/*.md"]',
    "  out: dist/docs.html",
  ];
  const unknownDir = await createRootDir({
    configLines: ["colorTheme: sepia", ...buildLines],
  });
  const knownDir = await createRootDir({
    configLines: ["colorTheme: theme-slate", ...buildLines],
  });
  // 実行
  const unknownIssues = await collectCheckIssues({
    path: join(unknownDir, "mdmark.config.yaml"),
  });
  const knownIssues = await collectCheckIssues({
    path: join(knownDir, "mdmark.config.yaml"),
  });
  // 検証
  expect(unknownIssues.map((issue) => issue.kind)).toEqual([
    "schema",
    "unknown_color_theme",
    "no_documents",
  ]);
  expect(unknownIssues[1]).toMatchObject({ where: "colorTheme" });
  for (const text of [
    "sepia",
    "dev-swiss",
    "theme-paper",
    "theme-slate",
    "theme-contrast",
  ]) {
    expect(unknownIssues[1]?.message).toContain(text);
  }
  expect(knownIssues.map((issue) => issue.kind)).toEqual([
    "schema",
    "no_documents",
  ]);
});

// 知らない明暗の値を unknown_color_theme の後・no_documents の前に返却する（正常系）
test("test_collect_check_issues_when_unknown_color_scheme", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const unknownDir = await createRootDir({
    configLines: ["colorTheme: sepia", "colorScheme: sepia"],
  });
  const knownDir = await createRootDir({
    configLines: ["colorScheme: dark"],
  });
  // 実行
  const unknownIssues = await collectCheckIssues({
    path: join(unknownDir, "mdmark.config.yaml"),
  });
  const knownIssues = await collectCheckIssues({
    path: join(knownDir, "mdmark.config.yaml"),
  });
  // 検証
  const kinds = unknownIssues.map((issue) => issue.kind);
  expect(kinds.indexOf("unknown_color_scheme")).toBe(
    kinds.indexOf("unknown_color_theme") + 1,
  );
  const scheme = unknownIssues.find(
    (issue) => issue.kind === "unknown_color_scheme",
  );
  expect(scheme).toMatchObject({ where: "colorScheme" });
  for (const text of ["sepia", "light", "dark", "auto"]) {
    expect(scheme?.message).toContain(text);
  }
  expect(knownIssues.map((issue) => issue.kind)).not.toContain(
    "unknown_color_scheme",
  );
});

// エイリアスのずれを checkIndex の後・unknown_mark の前に配置する（正常系）
test("test_collect_check_issues_when_alias_drift", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createRootDir({
    configLines: [
      "aliases:",
      "  - id: missing",
      '    paths: ["missing/*.yaml"]',
      "    alias_type: term",
      "  - id: terms",
      '    paths: ["aliases/term.yaml"]',
      "    alias_type: term",
      "  - id: servers",
      '    paths: ["aliases/env.yaml"]',
      "    alias_type: env",
    ],
    aMarkdown: TABZ_MARKDOWN,
    files: {
      "aliases/term.yaml": "id: empty-term\nname: 空の用語\ndescription: ''\n",
      "aliases/env.yaml":
        "id: dev-server\nname: 開発サーバー\nurl: http://127.0.0.1:8767/\n",
    },
  });
  // 実行
  const issues = await collectCheckIssues({
    path: join(dir, "mdmark.config.yaml"),
  });
  // 検証
  expect(issues.map((issue) => issue.kind)).toEqual([
    "alias_no_files",
    "alias_required_empty",
    "unknown_mark",
  ]);
  expect(issues[0]?.where).toBe("aliases[0].paths");
  expect(issues[0]?.message).toContain("missing/*.yaml");
  expect(issues[1]).toMatchObject({
    file: "aliases/term.yaml",
    where: "description",
  });
  // env のレコードを指すずれは無い
  expect(issues.some((issue) => issue.file === "aliases/env.yaml")).toBe(false);
});

// unknownMarks: false では知らないマーカーを返却せず、拡張を読み込まない（正常系）
test("test_collect_check_issues_when_unknown_marks_off", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createRootDir({
    configLines: ["extensions: [broken.js]"],
    aMarkdown: TABZ_MARKDOWN,
    files: { "broken.js": BROKEN_EXTENSION },
  });
  // 実行
  const issues = await collectCheckIssues({
    path: join(dir, "mdmark.config.yaml"),
    options: {
      unknownMarks: false,
    },
  });
  // 検証
  expect(issues).toEqual([]);
});

// 知らないマーカーを文書と行を指す unknown_mark の行にする（正常系）
test("test_run_check_when_unknown_mark", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const dir = await createRootDir({
    aMarkdown: `${TABZ_MARKDOWN}\n\`\`\`markdown\n<!-- tabz -->\n\`\`\`\n`,
  });
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runCheck({ options: {}, io });
  // 検証
  expect(code).toBe(1);
  expect(
    stdout.filter((line) => line.startsWith("a.md:3: unknown_mark:")),
  ).toHaveLength(1);
  expect(stdout).toHaveLength(2);
  expect(stdout[1]).toBe("ずれ 1 件");
});

// `--base` から片方だけが変わった change_together の組を出す（正常系）
test("test_run_check_when_base_given", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const dir = await createTempDir();
  await setUpChangeTogetherRepository(dir);
  const withBase = createIo(dir);
  const withoutBase = createIo(dir);
  // 実行
  const codeWithBase = await runCheck({
    options: { base: BASE_TAG },
    io: withBase.io,
  });
  const codeWithoutBase = await runCheck({ options: {}, io: withoutBase.io });
  // 検証
  expect(codeWithBase).toBe(1);
  expect(withBase.stdout).toHaveLength(2);
  expect(withBase.stdout[0]).toMatch(/^b\.md: missed_change_together: /);
  expect(withBase.stdout[0]).toContain("a.md");
  expect(withBase.stdout[1]).toBe("ずれ 1 件");
  expect(codeWithoutBase).toBe(0);
  expect(withoutBase.stdout).toEqual(["ずれ 0 件"]);
});

// 参照できない `--base` は、ずれを点検せずに止める（異常系）
test("test_run_check_when_base_unknown", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const { CliError } = await import("../../../../src/cli/errors.ts");
  const dir = await createTempDir();
  await setUpChangeTogetherRepository(dir);
  const { io, stdout } = createIo(dir);
  // 実行・検証
  const error = await runCheck({ options: { base: "no-such-ref" }, io }).catch(
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(CliError);
  expect(errorOf(error).message).toContain("no-such-ref");
  expect(stdout.some((line) => line.startsWith("ずれ"))).toBe(false);
});

// 設定に `index` が無ければ `base` を使用しない（正常系）
test("test_collect_check_issues_when_base_without_index", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": [
        "build:",
        '  include: ["*.md"]',
        "  out: dist/docs.html",
        "",
      ].join("\n"),
      "a.md": "# A\n",
    },
  });
  const path = join(dir, "mdmark.config.yaml");
  // 実行
  const withoutBase = await collectCheckIssues({ path });
  const withBase = await collectCheckIssues({
    path,
    options: { base: "no-such-ref" },
  });
  // 検証
  expect(withBase).toEqual(withoutBase);
});

// 見つからないファイルを unknown_mark の前に返却し、無い assets.root を schema にする（正常系）
test("test_collect_check_issues_when_missing_file", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": [
        "assets:",
        "  root: none",
        "build:",
        '  include: ["a.md"]',
        "  out: dist/docs.html",
        "",
      ].join("\n"),
      "a.md": ["# A", "![図](x.png)", "", "<!-- tabz -->", ""].join("\n"),
    },
  });
  // 実行
  const issues = await collectCheckIssues({
    path: join(dir, "mdmark.config.yaml"),
  });
  // 検証
  expect(
    issues.map((issue) => ({ kind: issue.kind, where: issue.where })),
  ).toEqual([
    { kind: "schema", where: "assets.root" },
    { kind: "missing_file", where: "2" },
    { kind: "unknown_mark", where: "4" },
  ]);
});

// map の色とデータの印の知らない値を、1 つにつき 1 件の schema のずれにする（正常系）
test("test_collect_check_issues_when_map_values_invalid", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const mapIssuesOf = async (map: string[]) => {
    const dir = await createTempDir();
    await writeFiles({
      root: dir,
      files: {
        "mdmark.config.yaml": [
          "map:",
          ...map,
          "build:",
          '  include: ["a.md"]',
          "  out: dist/docs.html",
          "",
        ].join("\n"),
        "a.md": "# A\n",
      },
    });
    const issues = await collectCheckIssues({
      path: join(dir, "mdmark.config.yaml"),
    });
    return issues.filter((issue) => issue.where.startsWith("map"));
  };
  // 実行
  const invalid = await mapIssuesOf([
    "  kinds:",
    "    store: { color: bleu }",
    "    api: { color: blue }",
    "  lines:",
    "    async: { color: pink }",
    "  packets: { fill: stripe, palette: neon }",
  ]);
  const valid = await mapIssuesOf([
    "  kinds:",
    "    store: { color: green }",
    "    api: { color: blue }",
    "  lines:",
    "    async: { color: gray }",
    "  packets: { fill: ring, palette: vivid }",
  ]);
  // 検証
  expect(invalid.map(({ where, kind }) => ({ where, kind }))).toEqual([
    { where: "map.kinds.store.color", kind: "schema" },
    { where: "map.lines.async.color", kind: "schema" },
    { where: "map.packets.fill", kind: "schema" },
    { where: "map.packets.palette", kind: "schema" },
  ]);
  const allowed = [COLOR_NAMES, COLOR_NAMES, PACKET_FILLS, PACKET_PALETTES];
  for (const [index, names] of allowed.entries()) {
    for (const name of names) {
      expect(invalid[index]?.message).toContain(`\`${name}\``);
    }
  }
  expect(valid).toEqual([]);
});

/** 読み込めないグラフの定義のマーカー（開きが先頭の行） */
const BROKEN_CHART = wrapDirective({
  directive: "chart",
  json: '{ "type": "nope" }',
});

// 図の点検のずれを最後に返却し、upgrade の呼び方でも点検する（正常系）
test("test_collect_check_issues_when_diagram", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": [
        "build:",
        '  include: ["docs/*.md"]',
        "  out: dist/docs.html",
        "",
      ].join("\n"),
      "docs/a.md": [
        "# A",
        "",
        wrapDirective({ directive: "chart", json: "{ broken" }),
        "![図](x.png)",
        "",
      ].join("\n"),
    },
  });
  const path = join(dir, "mdmark.config.yaml");
  // 実行
  const checked = await collectCheckIssues({ path });
  const upgraded = await collectCheckIssues({
    path,
    options: { unknownMarks: false },
  });
  // 検証
  for (const issues of [checked, upgraded]) {
    const kinds = issues.map((issue) => issue.kind);
    expect(kinds.indexOf("missing_file")).toBeGreaterThanOrEqual(0);
    const diagrams = issues.filter((issue) =>
      issue.kind.startsWith("diagram_"),
    );
    expect(diagrams).toHaveLength(1);
    expect(diagrams[0]).toMatchObject({
      file: "docs/a.md",
      where: "3",
      kind: "diagram_invalid",
    });
    expect(kinds.indexOf("diagram_invalid")).toBeGreaterThan(
      kinds.lastIndexOf("missing_file"),
    );
  }
});

/** 3 行目に読み込めないグラフの定義、10 行目に `flow` の範囲、20 行目に `sequence` の範囲を持つ文書 */
const DIAGRAMS_MARKDOWN = (() => {
  const lines = ["# A", "", ...BROKEN_CHART.split("\n").slice(0, -1)];
  while (lines.length < 9) lines.push("");
  // 定義は 1 行の JSON にして、範囲を 7 行に収める
  const oneLine = (text: string) => JSON.stringify(JSON.parse(text));
  lines.push(
    ...wrapDirective({ directive: "flow", json: oneLine(INQUIRY_TEXT) })
      .split("\n")
      .slice(0, -1),
  );
  while (lines.length < 19) lines.push("");
  lines.push(
    ...wrapDirective({
      directive: "sequence",
      json: oneLine(INQUIRY_SEQ_TEXT),
    }).split("\n"),
  );
  return lines.join("\n");
})();

// 読み込めない定義と廃止した図の範囲を返却する（正常系）
test("test_check_diagrams", async () => {
  // 準備
  const { checkDiagrams } = await loadCheck();
  const markdown = DIAGRAMS_MARKDOWN;
  // 実行
  const issues = checkDiagrams({
    documents: [{ path: "a.md", markdown }],
    directives: new Set(),
  });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    { file: "a.md", where: "3", kind: "diagram_invalid" },
    { file: "a.md", where: "10", kind: "retired_diagram" },
    { file: "a.md", where: "20", kind: "retired_diagram" },
  ]);
  for (const issue of issues.slice(1)) {
    expect(issue.message).toContain("mdmark upgrade");
  }
});

// 同じ名前の拡張がある範囲を廃止した図にしない（正常系）
test("test_check_diagrams_when_extension_named", async () => {
  // 準備
  const { checkDiagrams } = await loadCheck();
  // 実行
  const issues = checkDiagrams({
    documents: [{ path: "a.md", markdown: DIAGRAMS_MARKDOWN }],
    directives: new Set(["flow"]),
  });
  // 検証
  expect(issues.map(({ where, kind }) => ({ where, kind }))).toEqual([
    { where: "3", kind: "diagram_invalid" },
    { where: "20", kind: "retired_diagram" },
  ]);
});

// 整った図と図の無い文書はずれを返却しない（正常系）
test("test_check_diagrams_when_clean", async () => {
  // 準備
  const { checkDiagrams } = await loadCheck();
  const documents = [
    {
      path: "a.md",
      markdown: `# A\n\n${wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT })}`,
    },
    { path: "b.md", markdown: "# B\n\n本文\n" },
  ];
  // 実行
  const issues = checkDiagrams({ documents, directives: new Set() });
  // 検証
  expect(issues).toEqual([]);
});

// 問題を種類ごとのずれにする（正常系）
test("test_check_includes", async () => {
  // 準備
  const { checkIncludes } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": "",
      "共通/手順.md": "## 実行\n\nB\n",
      "app.ts": "1\n2\n3\n",
      "a.md": '<!-- include: {"path": "b.md"} -->\n',
      "b.md": '<!-- include: {"path": "a.md"} -->\n',
    },
  });
  const markdown = [
    '<!-- include: {"path": "missing.md"} -->',
    "",
    '<!-- include: {"path": "共通/手順.md", "heading": "無い見出し"} -->',
    "",
    '<!-- include: {"path": "app.ts", "lines": {"from": 8, "to": 10}} -->',
    "",
    '<!-- include: {"path": "a.md"} -->',
    "",
    '<!-- include: {"path": "共通/手順.md", "heading": "実行"} -->',
    "",
  ].join("\n");
  // 実行
  const issues = await checkIncludes({
    documents: [{ path: "guide.md", markdown }],
    root: dir,
  });
  // 検証
  // 循環は、循環を閉じるマーカーを記載したファイル（`b.md` の 1 行目）で報告する
  expect(issues.map((issue) => [issue.kind, issue.file, issue.where])).toEqual([
    ["include_circular", "b.md", "1"],
    ["include_target_missing", "guide.md", "1"],
    ["include_target_missing", "guide.md", "3"],
    ["include_target_missing", "guide.md", "5"],
  ]);
});

// 文字列の記載の警告を - の行にして出す（正常系）
test("test_run_check_when_text", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const { WARNINGS_MARKDOWN } = await import("../../helpers/diagrams.ts");
  const dir = await createCleanDir();
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runCheck({ options: { text: WARNINGS_MARKDOWN }, io });
  // 検証
  expect(code).toBe(1);
  expect(stdout.map((line) => line.split(": ")[0])).toEqual([
    "-:1",
    "-:20",
    "-:22",
    "ずれ 3 件",
  ]);
  expect(stdout[0]).toMatch(/^-:1: retired_diagram: /);
  expect(stdout[1]).toMatch(/^-:20: unknown_mark: /);
  expect(stdout[2]).toMatch(/^-:22: syntax_warning: /);
});

// 一緒に指定できない引数を点検せずに止める（異常系）
test("test_run_check_when_arguments_conflict", async () => {
  // 準備
  const { runCheck } = await loadCheck();
  const { CliError } = await import("../../../../src/cli/errors.ts");
  const dir = await createCleanDir();
  const { io, stdout } = createIo(dir);
  // 実行・検証
  const withBase = runCheck({ options: { text: "a", base: "main" }, io });
  await expect(withBase).rejects.toBeInstanceOf(CliError);
  await expect(withBase).rejects.toThrow(/--text[\s\S]*--base/);
  const withoutKey = runCheck({ options: { file: "records.yaml" }, io });
  await expect(withoutKey).rejects.toBeInstanceOf(CliError);
  await expect(withoutKey).rejects.toThrow(/--key/);
  expect(stdout).toEqual([]);
});

// ずれ 3 件（正常系）
test("test_check_maps", async () => {
  // 準備
  const { checkMaps } = await loadCheck();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const { mapRange } = await import("../../helpers/map.ts");
  const drift = mapRange({
    mermaid: "flowchart LR\n  A --> B\n",
    data: '{\n  "version": 1,\n  "notes": {\n    "ghost": {"text": "無い"}\n  },\n  "layuot": {},\n  "walkthroughs": [{"text": "a -- b"}]\n}',
  });
  const markdown = `# A\n\n${drift}\n${"\n".repeat(4)}${mapRange({ mermaid: "flowchart LR\n  C --> D\n" })}`;
  // 実行
  const issues = checkMaps({
    documents: [{ path: "docs/a.md", markdown }],
    config: resolveConfig({}),
    idLinks: { mode: "skip" },
  });
  // 検証
  expect(issues.map((issue) => issue.kind).sort()).toEqual([
    "map_invalid_value",
    "map_unknown_key",
    "map_unknown_ref",
  ]);
  expect(issues.every((issue) => issue.file === "docs/a.md")).toBe(true);
  const dataLine =
    markdown.split("\n").findIndex((line) => line.startsWith('    "ghost"')) +
    1;
  expect(issues.find((issue) => issue.kind === "map_unknown_ref")?.where).toBe(
    String(dataLine),
  );
});

// 機能を外した文書（正常系）
test("test_check_maps_when_map_disabled", async () => {
  // 準備
  const { checkMaps } = await loadCheck();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const { mapRange } = await import("../../helpers/map.ts");
  const markdown = `<!-- features: {"map": false} -->\n\n${mapRange({ mermaid: "flowchart LR\n  A -> B\n" })}`;
  // 実行
  const issues = checkMaps({
    documents: [{ path: "a.md", markdown }],
    config: resolveConfig({}),
    idLinks: { mode: "skip" },
  });
  // 検証
  expect(issues).toEqual([]);
});

/** 見出しごとに 1 段落を持つ 2 つの文を比べる範囲の行（`headings` の数だけ文を持つ） */
const compareLines = (headings: string[]): string[] => [
  "<!-- compare -->",
  "",
  ...headings.flatMap((heading) => [
    `### ${heading}`,
    "",
    `${heading}の文`,
    "",
  ]),
  "<!-- /compare -->",
];

// 文が 2 つでない範囲をずれにする（正常系）
test("test_check_compares", async () => {
  // 準備
  const { checkCompares } = await loadCheck();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const three = compareLines(["現状", "今後", "案"]);
  const two = compareLines(["変更前", "変更後"]);
  const lines = ["# A", "", ...three];
  // 2 つめの範囲を 20 行目から始める
  while (lines.length < 19) {
    lines.push("");
  }
  lines.push(...two, "");
  const markdown = lines.join("\n");
  // 実行
  const issues = checkCompares({
    documents: [{ path: "docs/a.md", markdown }],
    config: resolveConfig({}),
    idLinks: { mode: "skip" },
  });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({
    file: "docs/a.md",
    where: "3",
    kind: "compare_text_count",
  });
  expect(issues[0]?.message).toContain("3");
});

// 機能を解除した文書（正常系）
test("test_check_compares_when_disabled", async () => {
  // 準備
  const { checkCompares } = await loadCheck();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const markdown = [
    '<!-- features: {"compare": false} -->',
    "",
    ...compareLines(["現状", "今後", "案"]),
    "",
  ].join("\n");
  // 実行
  const issues = checkCompares({
    documents: [{ path: "a.md", markdown }],
    config: resolveConfig({}),
    idLinks: { mode: "skip" },
  });
  // 検証
  expect(issues).toEqual([]);
});

// 今の書き方・知らないキー・適用しない列の設定・型の誤りを行の順のずれにする（正常系）
test("test_check_mark_options", async () => {
  // 準備
  const { checkMarkOptions } = await loadCheck();
  const documents = [
    {
      path: "a.md",
      markdown: [
        '<!-- code: {"title": "app.ts", "color": "red"} -->',
        "",
        "<!-- table: data filter=名前 -->",
        "",
        '<!-- section: {"open": "no"} -->',
        "",
        "",
        "",
        '<!-- table: {"features": {"total": {"enabled": false}}, "columns": {"数量": {"total": [{"calc": "sum"}]}}} -->',
        "",
      ].join("\n"),
    },
    { path: "b.md", markdown: "<!-- section: closed -->\n" },
  ];
  // 実行
  const issues = checkMarkOptions({ documents, embedNames: new Set() });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    { file: "a.md", where: "1", kind: "unknown_mark_arg" },
    { file: "a.md", where: "3", kind: "legacy_mark" },
    { file: "a.md", where: "5", kind: "mark_option_invalid" },
    { file: "a.md", where: "9", kind: "mark_option_unapplied" },
    { file: "b.md", where: "1", kind: "legacy_mark" },
  ]);
  expect(issues[0]?.message).toContain("color");
  expect(issues[1]?.message).toContain("mdmark upgrade");
  expect(issues[2]?.message).toContain("open");
  expect(issues[3]?.message).toContain("columns.数量.total");
});

// 拡張と libraries のマーカーは今の書き方だけをずれにし、キーを検証しない（正常系）
test("test_check_mark_options_when_embed", async () => {
  // 準備
  const { checkMarkOptions } = await loadCheck();
  const documents = [
    {
      path: "a.md",
      markdown: [
        "<!-- greet: world -->",
        "",
        '<!-- chart: {"size": 1} -->',
        "",
        '<!-- map: {"title": 1} -->',
        "",
      ].join("\n"),
    },
  ];
  // 実行
  const issues = checkMarkOptions({
    documents,
    embedNames: new Set(["greet", "chart"]),
  });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([{ file: "a.md", where: "1", kind: "legacy_mark" }]);
});

// 記法・外部ライブラリ・拡張・check.ignore の名前を集める（正常系）
test("test_collect_mark_names", async () => {
  // 準備
  const { collectMarkNames } = await loadCheck();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "extensions/example.js": await readFile(
        join(
          import.meta.dirname,
          "../../../../templates/extensions/example.js",
        ),
        "utf8",
      ),
    },
  });
  const loaded: LoadedConfig = {
    path: join(dir, "mdmark.config.yaml"),
    dir,
    config: {
      libraries: { "test-lib": "./vendor/test-lib.js" },
      extensions: ["extensions/example.js"],
      check: { ignore: ["memo"] },
    },
  };
  // 実行
  const names = await collectMarkNames(loaded);
  // 検証
  for (const name of [
    "table",
    "html",
    "features",
    "page",
    "test-lib",
    "greet",
    "memo",
  ]) {
    expect(names.has(name)).toBe(true);
  }
});

// 設定の term の行に無い alias_row（無い行・enabled が false の行）だけをずれにする（異常系）
test("test_check_glossary_alias_rows", async () => {
  // 準備
  const { checkGlossaryAliasRows } = await loadCheck();
  const aliasRows = [
    {
      id: "terms",
      paths: ["docs/guide/用語集.yaml"],
      alias_type: "term",
      records: "terms",
    },
    {
      id: "off-terms",
      paths: ["docs/guide/off.yaml"],
      alias_type: "term",
      enabled: false,
    },
    { id: "docs", paths: ["docs/guide/files.yml"], alias_type: "doc" },
  ];
  const documents = [
    {
      path: "docs/guide/用語集.mark.md",
      markdown: '<!-- glossary: {"alias_row": "terms"} -->\n',
    },
    {
      path: "guide.mark.md",
      markdown: [
        "# ガイド",
        "",
        '<!-- glossary: {"alias_row": "glossary-terms"} -->',
        "",
        '<!-- glossary: {"alias_row": "off-terms"} -->',
        "",
        '<!-- glossary: {"alias_row": "docs"} -->',
        "",
      ].join("\n"),
    },
  ];
  // 実行
  const issues = checkGlossaryAliasRows({ documents, aliasRows });
  // 検証
  expect(issues.map((issue) => [issue.file, issue.where])).toEqual([
    ["guide.mark.md", "3"],
    ["guide.mark.md", "5"],
    ["guide.mark.md", "7"],
  ]);
  for (const issue of issues) {
    expect(issue.kind).toBe("glossary_alias_row_missing");
  }
  expect(issues[0]?.message).toContain("glossary-terms");
  expect(issues[1]?.message).toContain("off-terms");
});

/** `id:` のリンク先を持つ map の範囲・本文・範囲の外の図の文書 */
const idLinkDocument = async (): Promise<string> => {
  const { mapRange } = await import("../../helpers/map.ts");
  return [
    "# A",
    "",
    mapRange({
      mermaid: [
        "flowchart LR",
        "  A --> B",
        "  B --> C",
        '  click A "id:SC-1"',
        '  click B "https://example.com/"',
        '  click C "javascript:alert(1)"',
        "",
      ].join("\n"),
    }),
    mapRange({
      mermaid: ["classDiagram", "  class D", '  link D "id:SC-2"', ""].join(
        "\n",
      ),
    }),
    "[手順](id:SC-3)",
    "",
    "```mermaid",
    "flowchart LR",
    "  E",
    '  click E "id:SC-4"',
    "```",
    "",
  ].join("\n");
};

// id: のリンク先を、描いた場合の記載の警告と同じ文のずれにする（正常系）
test("test_check_maps_when_id_links_warned", async () => {
  // 準備
  const { checkMaps } = await loadCheck();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const markdown = await idLinkDocument();
  const lines = markdown.split("\n");
  const check = (idLinks: Parameters<typeof checkMaps>[0]["idLinks"]) =>
    checkMaps({
      documents: [{ path: "a.md", markdown }],
      config: resolveConfig({}),
      idLinks,
    });
  /** ずれが指す行の文字 */
  const linesOf = (issues: ReturnType<typeof check>): string[] =>
    issues.map(({ where }) => (lines[Number(where) - 1] ?? "").trim());
  // 実行
  const warned = check({ mode: "resolve", resolveIdLink: undefined });
  const skipped = check({ mode: "skip" });
  // 検証
  expect(new Set(warned.map(({ kind }) => kind))).toEqual(
    new Set(["map_invalid_value"]),
  );
  expect(linesOf(warned)).toEqual([
    'click A "id:SC-1"',
    'click C "javascript:alert(1)"',
    'link D "id:SC-2"',
  ]);
  expect(linesOf(skipped)).toEqual(['click C "javascript:alert(1)"']);
});

// warn の場合のみ、関数の無い resolve にする（正常系）
test("test_map_id_links_of", async () => {
  // 準備
  const { mapIdLinksOf } = await loadCheck();
  // 実行
  const results = [
    {},
    { check: { map: { idLinks: { mode: "skip" as const } } } },
    { check: { map: { idLinks: { mode: "warn" as const } } } },
  ].map((config) => mapIdLinksOf(config));
  // 検証
  expect(results).toEqual([
    { mode: "skip" },
    { mode: "skip" },
    { mode: "resolve", resolveIdLink: undefined },
  ]);
});

// mapIdLinks: false では、設定が warn でも id: のリンク先をずれにしない（正常系）
test("test_collect_check_issues_when_map_id_links_off", async () => {
  // 準備
  const { collectCheckIssues } = await loadCheck();
  const { mapRange } = await import("../../helpers/map.ts");
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": [
        "build:",
        '  include: ["docs/*.md"]',
        "  out: dist/docs.html",
        "check:",
        "  map:",
        "    idLinks:",
        "      mode: warn",
        "",
      ].join("\n"),
      "docs/a.mark.md": mapRange({
        mermaid: 'flowchart LR\n  A --> B\n  click A "id:SC-1"\n',
      }),
    },
  });
  const path = join(dir, "mdmark.config.yaml");
  // 実行
  const normal = await collectCheckIssues({ path });
  const off = await collectCheckIssues({
    path,
    options: { mapIdLinks: false },
  });
  // 検証
  expect(normal.map(({ kind }) => kind)).toEqual(["map_invalid_value"]);
  expect(off).toEqual([]);
});
