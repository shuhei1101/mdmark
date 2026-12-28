import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, inject, test } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import { PACKET_FILLS, PACKET_PALETTES } from "../../../src/map/packet.ts";
import { COLOR_NAMES } from "../../../src/shared/colors.logic.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { chartDefinitionOf } from "../../definitions.ts";
import { unchecked } from "../../unchecked.ts";
import {
  INQUIRY_SEQ_TEXT,
  INQUIRY_TEXT,
  REPLY_TIME_TEXT,
  WARNINGS_MARKDOWN,
} from "../../unit/helpers/diagrams.ts";
import { shopEr } from "../../unit/helpers/er.ts";
import { plainText } from "../../unit/helpers/html.ts";
import { placeStubbornCommand } from "../../unit/helpers/stalled.ts";
import {
  BASE_TAG,
  createChangeTogetherDir,
  git,
  linesOf,
  runCli,
  useBrowser,
  useTempDirs,
  writeFiles,
} from "../cli.ts";

const createTempDir = useTempDirs();
const browser = useBrowser(createTempDir);

// 雛形が配置する設定の build.out の行
const OUT_LINE = "  out: dist/docs.html\n";

/** ずれの無いフォルダを作る: `mdmark init` の雛形に文書 2 つを追加し、索引に 2 つとも記載する */
const createCleanDir = async ({
  js,
}: {
  js?: boolean;
} = {}): Promise<string> => {
  const dir = await createTempDir();
  await runCli({
    args: ["init", dir, ...(js ? ["--js"] : [])],
    cwd: dir,
  });
  await writeFiles({
    root: dir,
    files: {
      "a.mark.md": "# A\n",
      "b.mark.md": "# B\n",
      "index.yaml": [
        "schema: 2",
        "docs:",
        "  - id: a",
        "    path: a.mark.md",
        "    title: A",
        "  - id: b",
        "    path: b.mark.md",
        "    title: B",
        "",
      ].join("\n"),
    },
  });
  return dir;
};

/** フォルダの設定・索引・文書の中身を返却する（変わっていないことを確認する） */
const snapshot = async (dir: string): Promise<string[]> => {
  return Promise.all(
    ["mdmark.config.yaml", "index.yaml", "a.mark.md", "b.mark.md"].map((path) =>
      readFile(join(dir, path), "utf8"),
    ),
  );
};

// ずれの無いフォルダで 0 件を返却する（正常系）
test("test_normal", async () => {
  // 準備
  const dir = await createCleanDir();
  const before = await snapshot(dir);
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(0);
  expect(linesOf(result.stdout)).toEqual(["ずれ 0 件"]);
  expect(await snapshot(dir)).toEqual(before);
});

// 索引と文書のずれと設定の Schema のずれを出し、終了コード 1 で終わる（正常系（ずれがある））
test("test_normal_when_drift", async () => {
  // 準備
  const dir = await createCleanDir();
  const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": config.replace(OUT_LINE, ""),
      "index.yaml": `${await readFile(join(dir, "index.yaml"), "utf8")}  - id: old\n    path: old.md\n    title: Old\n`,
    },
  });
  const before = await snapshot(dir);
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(
    lines.some(
      (line) =>
        line.startsWith("mdmark.config.yaml:build: schema:") &&
        line.includes("build.out"),
    ),
  ).toBe(true);
  expect(
    lines.some(
      (line) => line.includes("missing_doc") && line.includes("old.md"),
    ),
  ).toBe(true);
  expect(lines.at(-1)).toBe("ずれ 2 件");
  expect(await snapshot(dir)).toEqual(before);
});

// build.include がどの文書にも該当しないと no_documents を出す（正常系（build の対象が 0 件））
test("test_normal_when_no_documents", async () => {
  // 準備
  const dir = await createCleanDir();
  const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": config.replace(
        'include: ["**/*.md"]',
        'include: ["nothing/**/*.md"]',
      ),
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  expect(
    linesOf(result.stdout).some((line) =>
      line.startsWith("mdmark.config.yaml:build.include: no_documents:"),
    ),
  ).toBe(true);
});

// 設定ファイルが見つからないと、mdmark init で配置できることを示して終わる（異常系（設定ファイルが無い））
test("test_error_when_config_missing", async () => {
  // 準備
  const dir = await createTempDir();
  await writeFiles({ root: dir, files: { "a.mark.md": "# A\n" } });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("mdmark.config.yaml");
  expect(result.stderr).toContain("mdmark init");
});

// YAML として読み込めない設定ファイルは、読み込めない行を示して終わる（異常系（設定ファイルを読み込めない））
test("test_error_when_config_unreadable", async () => {
  // 準備
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": "features:\n  print: true\n table: false\n",
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("mdmark.config.yaml");
  expect(result.stderr).toContain("3 行目");
});

/** 設定ファイルの末尾に、キーを追加する */
const appendConfig = async ({
  dir,
  lines,
}: {
  dir: string;
  lines: string[];
}): Promise<void> => {
  const path = join(dir, "mdmark.config.yaml");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": `${await readFile(path, "utf8")}\n${lines.join("\n")}\n`,
    },
  });
};

// 文書の本文の知らないマーカーを、文書と行を指す unknown_mark の行にして終了コード 1 で終わる（正常系（知らないマーカーがある））
test("test_normal_when_unknown_mark", async () => {
  // 準備
  const dir = await createCleanDir();
  await writeFiles({
    root: dir,
    files: {
      "a.mark.md": "# A\n\n<!-- tabz -->\n\n```markdown\n<!-- tabz -->\n```\n",
    },
  });
  const before = await snapshot(dir);
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const marks = lines.filter((line) => line.includes("unknown_mark"));
  expect(marks).toHaveLength(1);
  expect(marks[0]).toMatch(/^a\.mark\.md:3: unknown_mark: .*tabz/);
  expect(lines.at(-1)).toBe("ずれ 1 件");
  expect(await snapshot(dir)).toEqual(before);
});

/** 記法を含む純粋な .md・.mark.md・GFM と Mermaid だけの .md を持ち、check.ignore に prettier-ignore を記載したフォルダを作る */
const createPlainMarkdownDir = async (): Promise<string> => {
  const dir = await createCleanDir();
  const table = '<!-- table: {"kind": "data"} -->';
  await appendConfig({ dir, lines: ["check:", "  ignore: [prettier-ignore]"] });
  await writeFiles({
    root: dir,
    files: {
      "a.md": [
        "# A",
        "",
        "",
        "",
        table,
        "| a |",
        "| - |",
        "<!-- /table -->",
        table,
        "| b |",
        "| - |",
        "<!-- /table -->",
        "",
      ].join("\n"),
      "b.mark.md": `# B\n\n${table}\n\n| a |\n| - |\n\n<!-- /table -->\n`,
      "c.md": [
        "# C",
        "",
        "<!-- prettier-ignore -->",
        "| a |",
        "| - |",
        "",
        "```mermaid",
        "flowchart TD",
        "  A --> B",
        "```",
        "",
      ].join("\n"),
      "index.yaml": [
        "schema: 2",
        "docs:",
        "  - id: a",
        "    path: a.md",
        "    title: A",
        "  - id: b",
        "    path: b.mark.md",
        "    title: B",
        "  - id: c",
        "    path: c.md",
        "    title: C",
        "  - id: a2",
        "    path: a.mark.md",
        "    title: A2",
        "",
      ].join("\n"),
    },
  });
  return dir;
};

// 拡張子が純粋な .md で mdmark の記法を含む文書を、最初の記法の行を指す plain_md_with_marks の行にして終了コード 1 で終わる（正常系（記法を含む純粋な .md がある））
test("test_normal_when_plain_md_has_marks", async () => {
  // 準備
  const dir = await createPlainMarkdownDir();
  const files = [
    "mdmark.config.yaml",
    "index.yaml",
    "a.md",
    "b.mark.md",
    "c.md",
  ];
  const before = await Promise.all(
    files.map((path) => readFile(join(dir, path), "utf8")),
  );
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const plain = lines.filter((line) => line.includes("plain_md_with_marks"));
  expect(plain).toHaveLength(1);
  expect(plain[0]).toMatch(/^a\.md:5: plain_md_with_marks: /);
  expect(plain[0]).toContain("a.mark.md");
  expect(plain[0]).toContain("check.suggestMarkExtension");
  expect(
    lines.some(
      (line) => line.startsWith("b.mark.md") || line.startsWith("c.md"),
    ),
  ).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 1 件");
  expect(
    await Promise.all(files.map((path) => readFile(join(dir, path), "utf8"))),
  ).toEqual(before);
});

// check.suggestMarkExtension が false のときは plain_md_with_marks を出さない（正常系（拡張子の提案を止める））
test("test_normal_when_extension_hint_disabled", async () => {
  // 準備
  const dir = await createPlainMarkdownDir();
  await appendConfig({ dir, lines: ["  suggestMarkExtension: false"] });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(0);
  expect(linesOf(result.stdout)).toEqual(["ずれ 0 件"]);
});

// 拡張が登録したマーカーと check.ignore に記載した名前のマーカーは、ずれにしない（正常系（拡張と check.ignore のマーカー））
test("test_normal_when_known_extension_and_ignored_mark", async () => {
  // 準備
  const dir = await createCleanDir({ js: true });
  await appendConfig({
    dir,
    lines: [
      "extensions: [extensions/example.js]",
      "check:",
      "  ignore: [prettier-ignore]",
    ],
  });
  await writeFiles({
    root: dir,
    files: {
      "a.mark.md":
        '# A\n\n<!-- greet: {"name": "太郎"} -->\n\n<!-- prettier-ignore -->\n',
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(0);
  expect(linesOf(result.stdout)).toEqual(["ずれ 0 件"]);
});

// 読み込めない拡張を schema のずれにし、その拡張のマーカーを知らないマーカーとして出す（正常系（拡張を読み込めない））
test("test_normal_when_extension_unloadable", async () => {
  // 準備
  const dir = await createCleanDir();
  await appendConfig({ dir, lines: ["extensions: [extensions/broken.js]"] });
  await writeFiles({
    root: dir,
    files: {
      "extensions/broken.js": [
        "class Broken extends HTMLElement {}",
        'customElements.define("x-broken", Broken);',
        'export default { name: "broken", directive: "broken", load: async () => ({}) };',
        "",
      ].join("\n"),
      "a.mark.md": "# A\n\n<!-- broken -->\n",
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(
    lines.some(
      (line) =>
        line.startsWith("mdmark.config.yaml:extensions[0]: schema:") &&
        line.includes("HTMLElement") &&
        line.includes("load"),
    ),
  ).toBe(true);
  expect(
    lines.some(
      (line) =>
        line.startsWith("a.mark.md:3: unknown_mark:") &&
        line.includes("broken"),
    ),
  ).toBe(true);
});

// --base との merge-base から片方だけが変わった change_together の組を出し、終了コード 1 で終わる（正常系（比べる基準を指定する））
test("test_normal_when_base_given", async () => {
  // 準備
  const dir = await createChangeTogetherDir(createTempDir);
  const before = await snapshot(dir);
  const head = await git({ cwd: dir, args: ["rev-parse", "HEAD"] });
  // 実行
  const result = await runCli({
    args: ["check", "--base", BASE_TAG],
    cwd: dir,
  });
  const withoutBase = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(
    lines.some(
      (line) =>
        line.startsWith("b.mark.md: missed_change_together:") &&
        line.includes("a.mark.md"),
    ),
  ).toBe(true);
  expect(lines.at(-1)).toBe("ずれ 1 件");
  expect(withoutBase.code).toBe(0);
  expect(linesOf(withoutBase.stdout)).toEqual(["ずれ 0 件"]);
  expect(await snapshot(dir)).toEqual(before);
  expect(await git({ cwd: dir, args: ["rev-parse", "HEAD"] })).toBe(head);
});

// merge-base を参照できない --base は、参照できないことと修正方法を示して終わる（異常系（比べる基準を参照できない））
test("test_error_when_base_unknown", async () => {
  // 準備
  const dir = await createChangeTogetherDir(createTempDir);
  const before = await snapshot(dir);
  // 実行
  const result = await runCli({
    args: ["check", "--base", "no-such-ref"],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("no-such-ref");
  expect(result.stderr).toContain("fetch-depth");
  expect(await snapshot(dir)).toEqual(before);
});

// 終わらない git を上限で強制終了し、上限と変更方法を出す（異常系（git が上限まで終わらない・終了コード 1））
test("test_error_when_base_timed_out", async () => {
  // 準備
  const dir = await createChangeTogetherDir(createTempDir);
  const configPath = join(dir, "mdmark.config.yaml");
  await writeFile(
    configPath,
    `${await readFile(configPath, "utf8")}timeouts:\n  commandSec: 1\n`,
  );
  const before = await snapshot(dir);
  const command = await placeStubbornCommand({
    path: join(await createTempDir(), "git"),
  });
  // 実行
  const result = await runCli({
    args: ["check", "--base", BASE_TAG],
    cwd: dir,
    env: {
      PATH: `${dirname(command.file)}${delimiter}${process.env["PATH"] ?? ""}`,
    },
  });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain(BASE_TAG);
  expect(result.stderr).toContain("1 秒");
  expect(result.stderr).toContain("timeouts.commandSec");
  expect(result.stdout).not.toContain("missed_change_together");
  await command.waitGone();
  expect(await snapshot(dir)).toEqual(before);
});

// 待ちの上限の範囲外の値と、オブジェクトでない timeouts を schema のずれにする（正常系（待ちの上限の設定に誤りがある））
test.each([
  {
    yaml: "timeouts:\n  moduleSec: 0\n",
    where: "timeouts.moduleSec",
    range: true,
  },
  {
    yaml: "timeouts:\n  commandSec: 3601\n",
    where: "timeouts.commandSec",
    range: true,
  },
  { yaml: "timeouts: 60\n", where: "timeouts", range: false },
])(
  "test_normal_when_timeouts_invalid[$where]",
  async ({ yaml, where, range }) => {
    // 準備
    const dir = await createCleanDir();
    const configPath = join(dir, "mdmark.config.yaml");
    await writeFile(configPath, `${await readFile(configPath, "utf8")}${yaml}`);
    // 実行
    const result = await runCli({ args: ["check"], cwd: dir });
    // 検証
    expect(result.code).toBe(1);
    const drifts = linesOf(result.stdout).filter((line) =>
      line.startsWith(`mdmark.config.yaml:${where}: schema:`),
    );
    expect(drifts).toHaveLength(1);
    expect(linesOf(result.stdout).at(-1)).toBe("ずれ 1 件");
    if (range) {
      expect(drifts[0]).toContain("1〜3600");
    }
  },
);

// エイリアスの行とレコードのずれを出し、終了コード 1 で終わる（正常系（エイリアスにずれがある））
test("test_normal_when_alias_drift", async () => {
  // 準備
  const dir = await createCleanDir();
  const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": `${config}${[
        "aliases:",
        "  - id: terms",
        "    paths: [aliases/terms.yaml]",
        "    alias_type: term",
        "  - id: servers",
        "    paths: [aliases/servers.yaml]",
        "    alias_type: env",
        "  - id: missing",
        "    paths: [missing/*.yaml]",
        "    alias_type: term",
        "",
      ].join("\n")}`,
      "aliases/terms.yaml": [
        "id: empty-term",
        "name: 空の用語",
        "description: ''",
        "",
      ].join("\n"),
      "aliases/servers.yaml": [
        "id: dev-server",
        "name: 開発サーバー",
        "url: http://127.0.0.1:8767/",
        "",
      ].join("\n"),
    },
  });
  const before = [
    ...(await snapshot(dir)),
    await readFile(join(dir, "aliases/terms.yaml"), "utf8"),
    await readFile(join(dir, "aliases/servers.yaml"), "utf8"),
  ];
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(
    lines.some(
      (line) =>
        line.includes("alias_no_files") && line.includes("missing/*.yaml"),
    ),
  ).toBe(true);
  expect(
    lines.some((line) =>
      line.startsWith("aliases/terms.yaml:description: alias_required_empty"),
    ),
  ).toBe(true);
  expect(lines.some((line) => line.includes("aliases/servers.yaml"))).toBe(
    false,
  );
  expect(lines.at(-1)).toBe("ずれ 2 件");
  expect([
    ...(await snapshot(dir)),
    await readFile(join(dir, "aliases/terms.yaml"), "utf8"),
    await readFile(join(dir, "aliases/servers.yaml"), "utf8"),
  ]).toEqual(before);
});

// 設定の colorTheme の知らない名前を unknown_color_theme のずれで出し、選べる名前では出さない（正常系（知らないテーマの名前がある））
test("test_normal_when_unknown_color_theme", async () => {
  // 準備
  const unknownDir = await createCleanDir();
  const knownDir = await createCleanDir();
  for (const [dir, name] of [
    [unknownDir, "sepia"],
    [knownDir, "theme-slate"],
  ] as const) {
    const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
    await writeFiles({
      root: dir,
      files: {
        "mdmark.config.yaml": `${config}colorTheme: ${name}\n`,
      },
    });
  }
  const unknownBefore = await snapshot(unknownDir);
  // 実行
  const unknown = await runCli({ args: ["check"], cwd: unknownDir });
  const known = await runCli({ args: ["check"], cwd: knownDir });
  // 検証
  expect(unknown.code).toBe(1);
  const lines = linesOf(unknown.stdout);
  const themeLines = lines.filter((line) =>
    line.startsWith("mdmark.config.yaml:colorTheme: unknown_color_theme:"),
  );
  expect(themeLines).toHaveLength(1);
  for (const text of [
    "sepia",
    "dev-swiss",
    "theme-paper",
    "theme-slate",
    "theme-contrast",
  ]) {
    expect(themeLines[0]).toContain(text);
  }
  expect(lines.at(-1)).toBe("ずれ 1 件");
  expect(known.code).toBe(0);
  expect(known.stdout).not.toContain("unknown_color_theme");
  expect(await snapshot(unknownDir)).toEqual(unknownBefore);
});

// 設定の colorScheme の知らない値を unknown_color_scheme のずれで出し、記載できる値では出さない（正常系（知らない明暗の値がある））
test("test_normal_when_unknown_color_scheme", async () => {
  // 準備
  const unknownDir = await createCleanDir();
  const knownDir = await createCleanDir();
  for (const [dir, value] of [
    [unknownDir, "sepia"],
    [knownDir, "dark"],
  ] as const) {
    const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
    await writeFiles({
      root: dir,
      files: {
        "mdmark.config.yaml": `${config}colorScheme: ${value}\n`,
      },
    });
  }
  // 実行
  const unknown = await runCli({ args: ["check"], cwd: unknownDir });
  const known = await runCli({ args: ["check"], cwd: knownDir });
  // 検証
  expect(unknown.code).toBe(1);
  const schemeLines = linesOf(unknown.stdout).filter((line) =>
    line.startsWith("mdmark.config.yaml:colorScheme: unknown_color_scheme:"),
  );
  expect(schemeLines).toHaveLength(1);
  for (const text of ["sepia", "light", "dark", "auto"]) {
    expect(schemeLines[0]).toContain(text);
  }
  expect(known.code).toBe(0);
  expect(known.stdout).not.toContain("unknown_color_scheme");
});

// 文書からの相対パスにもアセットのルートにも無い画像・動画・音声・添付のファイルを missing_file のずれにする（正常系（見つからないファイルがある））
test("test_normal_when_files_missing", async () => {
  // 準備
  const dir = await createTempDir();
  const config = [
    "assets:",
    "  root: assets",
    "build:",
    '  include: ["docs/**/*.md"]',
    "  out: dist/docs.html",
    "",
  ].join("\n");
  const guide = [
    "# ガイド",
    "",
    "![無い画像](images/missing.png)",
    "",
    "![無い動画](media/missing.mp4)",
    "",
    "![無い音声](media/missing.mp3)",
    "",
    "[仕様書](files/missing.pdf)",
    "",
    "![ロゴ](images/logo.png)",
    "",
    "![外の画像](https://example.com/a.png)",
    "",
  ].join("\n");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": config,
      "docs/guide.mark.md": guide,
      "assets/images/logo.png": "png",
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  for (const [line, path] of [
    [3, "images/missing.png"],
    [5, "media/missing.mp4"],
    [7, "media/missing.mp3"],
    [9, "files/missing.pdf"],
  ] as const) {
    const found = lines.find((text) =>
      text.startsWith(`docs/guide.mark.md:${String(line)}: missing_file:`),
    );
    expect(found, path).toContain(path);
  }
  expect(lines.some((text) => text.includes("images/logo.png"))).toBe(false);
  expect(lines.some((text) => text.includes("https://example.com/a.png"))).toBe(
    false,
  );
  expect(lines.at(-1)).toBe("ずれ 4 件");
  expect(await readFile(join(dir, "mdmark.config.yaml"), "utf8")).toBe(config);
  expect(await readFile(join(dir, "docs", "guide.mark.md"), "utf8")).toBe(
    guide,
  );
  expect(existsSync(join(dir, "dist"))).toBe(false);
});

/** 図の部品のマーカーの範囲の行にする */
const diagramLines = ({
  directive,
  definition,
}: {
  directive: string;
  definition: unknown;
}): string[] => {
  return [
    `<!-- ${directive} -->`,
    "",
    "```json",
    JSON.stringify(definition),
    "```",
    "",
    `<!-- /${directive} -->`,
  ];
};

// 図の定義の読み込めない箇所を、文書と行を指す行で出し、終了コード 1 で終わる（正常系（図の定義にずれがある））
test("test_normal_when_diagram_drift", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const chart = chartDefinitionOf(REPLY_TIME_TEXT);
  const x = defined(chart.x);
  x.ticks = defined(x.ticks).slice(0, 4);
  chart.series = defined(chart.series).map((series) => ({
    ...series,
    points: series.points.slice(0, 3),
  }));
  const head = ["# A", "", "本文"];
  const a = [
    ...head,
    ...Array.from({ length: 19 - head.length }, () => ""),
    ...diagramLines({ directive: "chart", definition: chart }),
    "",
  ];
  await writeFiles({
    root: dir,
    files: {
      "docs/a.mark.md": a.join("\n"),
      "docs/b.mark.md": [
        "# B",
        "",
        ...diagramLines({
          directive: "chart",
          definition: JSON.parse(REPLY_TIME_TEXT),
        }),
        "",
      ].join("\n"),
      "index.yaml": [
        "schema: 2",
        "docs:",
        "  - id: a",
        "    path: docs/a.mark.md",
        "    title: A",
        "  - id: b",
        "    path: docs/b.mark.md",
        "    title: B",
        "",
      ].join("\n"),
    },
  });
  const files = [
    "mdmark.config.yaml",
    "index.yaml",
    "docs/a.mark.md",
    "docs/b.mark.md",
  ];
  const read = () =>
    Promise.all(files.map((path) => readFile(join(dir, path), "utf8")));
  const before = await read();
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(a.indexOf("<!-- chart -->") + 1).toBe(20);
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const found = lines.filter((text) =>
    text.startsWith("docs/a.mark.md:20: diagram_invalid:"),
  );
  expect(found).toHaveLength(1);
  expect(found[0]).toContain("x.ticks");
  expect(lines.some((line) => line.includes("unknown_mark"))).toBe(false);
  expect(lines.some((line) => line.includes("docs/b.mark.md"))).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 1 件");
  expect(await read()).toEqual(before);
});

// 廃止した flow・sequence・er の範囲を retired_diagram のずれにし、範囲の中の定義は点検しない（正常系（廃止した図の範囲がある））
test("test_normal_when_retired_diagram", async () => {
  // 準備
  const dir = await createCleanDir();
  const retiredHead = [
    "# A",
    "",
    ...diagramLines({
      directive: "flow",
      definition: JSON.parse(INQUIRY_TEXT),
    }),
    "",
  ];
  await writeFiles({
    root: dir,
    files: {
      "a.mark.md": [
        ...retiredHead,
        ...Array.from({ length: 19 - retiredHead.length }, () => ""),
        ...diagramLines({ directive: "er", definition: shopEr() }),
        "",
      ].join("\n"),
      "b.mark.md": [
        "# B",
        "",
        "本文",
        "",
        ...diagramLines({
          directive: "sequence",
          definition: JSON.parse(INQUIRY_SEQ_TEXT),
        }),
        "",
      ].join("\n"),
    },
  });
  const before = await snapshot(dir);
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  for (const prefix of [
    "a.mark.md:3: retired_diagram:",
    "a.mark.md:20: retired_diagram:",
    "b.mark.md:5: retired_diagram:",
  ]) {
    const found = lines.filter((line) => line.startsWith(prefix));
    expect(found, prefix).toHaveLength(1);
    expect(found[0]).toContain("map の範囲");
    expect(found[0]).toContain("mdmark upgrade");
  }
  expect(lines.some((line) => line.includes("diagram_invalid"))).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 3 件");
  expect(await snapshot(dir)).toEqual(before);
});

/** ビルドした `dist/cli.js` を `cwd` で実行し、`input` を標準入力に記載する。終了コードと出力を返却する */
const runCliWithInput = ({
  args,
  cwd,
  input,
}: {
  args: string[];
  cwd: string;
  input: string;
}): Promise<{ code: number; stdout: string; stderr: string }> => {
  const cli = join(inject("builtRoot"), "dist", "cli.js");
  return new Promise((...[resolve, reject]) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? -1, stdout, stderr });
    });
    child.stdin.end(input);
  });
};

/** `items[0].body` が 5 行目の `|` で始まり、値の 3 行目（ファイルの 8 行目）に `<!-- tabz -->` を持ち、`items[1].body` に正しい Markdown を持つ YAML */
const RECORDS_YAML = [
  "title: 記録",
  "items:",
  "  - id: a",
  "    name: 1 つ目",
  "    body: |",
  "      # 見出し",
  "      本文",
  "      <!-- tabz -->",
  "  - id: b",
  "    body: |",
  "      正しい本文",
  "",
].join("\n");

/** フォルダの中のファイルの一覧と中身（変わっていないことを確認する） */
const folderSnapshot = async ({
  dir,
  paths,
}: {
  dir: string;
  paths: string[];
}): Promise<string[]> => {
  return Promise.all(paths.map((path) => readFile(join(dir, path), "utf8")));
};

/** `docs/*.md` を build の対象にした設定 */
const DOCS_CONFIG = [
  "build:",
  '  include: ["docs/*.md"]',
  "  out: dist/docs.html",
  "",
].join("\n");

/** フォルダの中のファイルの中身を、名前の順に返却する（変わっていないことを確認する） */
const snapshotFiles = async ({
  dir,
  paths,
}: {
  dir: string;
  paths: string[];
}): Promise<string[]> => {
  return Promise.all(paths.map((path) => readFile(join(dir, path), "utf8")));
};

/** map の範囲の行（3 行目から始まるよう `# A` と空行を前に置く） */
const mapLines = ({
  args,
  mermaid,
  data,
}: {
  args?: string;
  mermaid: string[];
  data?: string;
}): string[] => [
  args === undefined ? "<!-- map -->" : `<!-- map: ${args} -->`,
  "",
  "```mermaid",
  ...mermaid,
  "```",
  "",
  ...(data === undefined ? [] : [`<!-- map-data: ${data} -->`, ""]),
  "<!-- /map -->",
];

/** `docs/a.mark.md` だけを索引に持つフォルダを作る */
const createMapDir = async ({
  a,
  config = "",
}: {
  a: string[];
  config?: string;
}): Promise<string> => {
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const base = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": `${base}${config}`,
      "docs/a.mark.md": a.join("\n"),
      "index.yaml": [
        "schema: 2",
        "docs:",
        "  - id: a",
        "    path: docs/a.mark.md",
        "    title: A",
        "",
      ].join("\n"),
    },
  });
  return dir;
};

const MAP_FILES = ["mdmark.config.yaml", "index.yaml", "docs/a.mark.md"];

// 記載の警告を持たない Markdown の文字列で 0 件を返却する（正常系（文字列の記法を点検する））
test("test_normal_when_text", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const paths = ["mdmark.config.yaml", "theme.css"];
  const before = await folderSnapshot({ dir, paths });
  const markdown = [
    ...diagramLines({
      directive: "chart",
      definition: JSON.parse(REPLY_TIME_TEXT),
    }),
    "",
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 列 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const result = await runCliWithInput({
    args: ["check", "--text", "-"],
    cwd: dir,
    input: markdown,
  });
  // 検証
  expect(result.code).toBe(0);
  expect(linesOf(result.stdout)).toEqual(["ずれ 0 件"]);
  expect(await folderSnapshot({ dir, paths })).toEqual(before);
});

// 文字列を描いたときの記載の警告を、行を指すずれにして終了コード 1 で終わる（正常系（文字列に記載の警告がある））
test("test_normal_when_text_warnings", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const { render } = unchecked<Pick<typeof IndexModule, "render">>(
    await import(
      pathToFileURL(join(inject("builtRoot"), "dist", "index.js")).href
    ),
  );
  // 実行
  const result = await runCli({
    args: ["check", "--text", WARNINGS_MARKDOWN],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(lines).toHaveLength(4);
  expect(lines[0]).toMatch(/^-:1: retired_diagram: /);
  expect(lines[1]).toMatch(/^-:20: unknown_mark: /);
  expect(lines[2]).toMatch(/^-:22: syntax_warning: /);
  expect(lines.at(-1)).toBe("ずれ 3 件");
  const rendered = plainText(render({ markdown: WARNINGS_MARKDOWN })).replace(
    /\s+/g,
    "",
  );
  for (const line of [lines[0], lines[2]]) {
    const message = (line ?? "").replace(/^-:\d+: \w+: /, "");
    expect(rendered).toContain(message.replace(/\s+/g, ""));
  }
});

// 描くときに無視する記法のマーカーの知らないキー（知らない機能名を含む）を、行を指す unknown_mark_arg のずれにして終了コード 1 で終わる（正常系（文字列の記法のマーカーに知らない引数がある））
test("test_normal_when_text_unknown_mark_args", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const markdown = [
    '<!-- table: {"kind": "data", "features": {"unknown": {}}, "widht": {"説明": {}}} -->',
    "",
    "| 名前 | 説明 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
    "<!-- /table -->",
    '<!-- tabs: {"grop": "os"} -->',
    "",
    "### macOS",
    "",
    "本文",
    "",
    "### Windows",
    "",
    "本文",
    "",
    "<!-- /tabs -->",
    "",
  ].join("\n");
  // 実行
  const result = await runCli({
    args: ["check", "--text", markdown],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(lines).toHaveLength(4);
  const first = lines.filter((line) =>
    line.startsWith("-:1: unknown_mark_arg: "),
  );
  expect(first).toHaveLength(2);
  expect(first.join("\n")).toContain("features.unknown");
  expect(first.join("\n")).toContain("sort");
  expect(first.join("\n")).toContain("widht");
  expect(first.join("\n")).toContain("columns");
  const eighth = lines.filter((line) =>
    line.startsWith("-:8: unknown_mark_arg: "),
  );
  expect(eighth).toHaveLength(1);
  expect(eighth[0]).toContain("grop");
  expect(lines.some((line) => line.includes("syntax_warning"))).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 3 件");
});

// YAML のキーの値の Markdown を点検し、YAML のファイルの行を指すずれにする（正常系（ファイルと YAML のキー））
test("test_normal_when_yaml_key", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  await writeFiles({ root: dir, files: { "records.yaml": RECORDS_YAML } });
  // 実行
  const first = await runCli({
    args: ["check", "--file", "records.yaml", "--key", "items[0].body"],
    cwd: dir,
  });
  const second = await runCli({
    args: ["check", "--file", "records.yaml", "--key", "items[1].body"],
    cwd: dir,
  });
  // 検証
  expect(first.code).toBe(1);
  const marks = linesOf(first.stdout).filter((line) =>
    line.startsWith("records.yaml:"),
  );
  expect(marks).toHaveLength(1);
  expect(marks[0]).toMatch(/^records\.yaml:8: unknown_mark: .*tabz/);
  expect(second.code).toBe(0);
  expect(linesOf(second.stdout)).toEqual(["ずれ 0 件"]);
  expect(await readFile(join(dir, "records.yaml"), "utf8")).toBe(RECORDS_YAML);
});

// 設定の extensions が追加するマーカーを知っているマーカーとして点検する（正常系（拡張のマーカーを持つ文字列））
test("test_normal_when_text_extension_mark", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  await appendConfig({ dir, lines: ["extensions: [extensions/note-card.js]"] });
  await writeFiles({
    root: dir,
    files: {
      "extensions/note-card.js": [
        "export default {",
        '  name: "note-card",',
        '  directive: "note-card",',
        "  load: async () => ({ draw() {} }),",
        "};",
        "",
      ].join("\n"),
    },
  });
  // 実行
  const result = await runCli({
    args: ["check", "--text", "<!-- note-card -->\n\n<!-- tabz -->\n"],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(
    lines.filter((line) => line.startsWith("-:3: unknown_mark:")),
  ).toHaveLength(1);
  expect(lines.some((line) => line.startsWith("-:1:"))).toBe(false);
});

// YAML に無いキーは、キーが無いことと修正方法を示して終わる（異常系（キーが無い））
test("test_error_when_key_missing", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  await writeFiles({ root: dir, files: { "records.yaml": RECORDS_YAML } });
  // 実行
  const result = await runCli({
    args: ["check", "--file", "records.yaml", "--key", "items[5].body"],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("records.yaml");
  expect(result.stderr).toContain("items[5].body");
  expect(result.stderr).toContain("2 要素");
  expect(await readFile(join(dir, "records.yaml"), "utf8")).toBe(RECORDS_YAML);
});

// include のマーカーが指すファイル・見出し・行の範囲が無いものを include_target_missing にする（正常系（取り込み先が無い））
test("test_normal_when_include_targets_missing", async () => {
  // 準備
  const dir = await createTempDir();
  const files = {
    "mdmark.config.yaml": DOCS_CONFIG,
    "docs/a.mark.md": [
      "# A",
      "",
      '<!-- include: {"path": "missing.md"} -->',
      "",
      '<!-- include: {"path": "共通/手順.md", "heading": "実行"} -->',
      "",
      '<!-- include: {"path": "共通/手順.md", "heading": "cleanup"} -->',
      "",
    ].join("\n"),
    "docs/b.mark.md": [
      "# B",
      '<!-- include: {"path": "共通/手順.md", "heading": "無い見出し"} -->',
      "",
      '<!-- include: {"path": "../src/app.ts", "lines": {"from": 8, "to": 10}} -->',
      "",
    ].join("\n"),
    "docs/共通/手順.md":
      "## 実行\n\n実行の段落\n\n## 片付け {#cleanup}\n\n片付けの段落\n",
    "src/app.ts": "1\n2\n3\n4\n5\n",
  };
  await writeFiles({ root: dir, files });
  const before = await snapshotFiles({ dir, paths: Object.keys(files) });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const lineOf = (prefix: string) =>
    lines.find((line) => line.startsWith(prefix)) ?? "";
  expect(lineOf("docs/a.mark.md:3: include_target_missing:")).toContain(
    "missing.md",
  );
  expect(lineOf("docs/b.mark.md:2: include_target_missing:")).toContain(
    "無い見出し",
  );
  const range = lineOf("docs/b.mark.md:4: include_target_missing:");
  expect(range).toContain("L8-L10");
  expect(range).toContain("5 行");
  for (const line of [
    lineOf("docs/a.mark.md:3:"),
    lineOf("docs/b.mark.md:2:"),
    range,
  ]) {
    expect(line).toContain("修正してください");
  }
  for (const line of ["docs/a.mark.md:5", "docs/a.mark.md:7"])
    expect(
      lines.some((item) => item.startsWith(line)),
      line,
    ).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 3 件");
  expect(await snapshotFiles({ dir, paths: Object.keys(files) })).toEqual(
    before,
  );
});

// 循環する取り込みを include_circular、設定ファイルのフォルダの外を指す取り込みを include_target_missing にする（正常系（取り込みが循環する・フォルダの外を指す））
test("test_normal_when_include_circular_or_outside", async () => {
  // 準備
  const parent = await createTempDir();
  const dir = join(parent, "root");
  const files = {
    "root/mdmark.config.yaml": [
      "build:",
      '  include: ["docs/a.mark.md"]',
      "  out: dist/docs.html",
      "",
    ].join("\n"),
    "root/docs/a.mark.md": [
      "# A",
      "",
      '<!-- include: {"path": "b.mark.md"} -->',
      "",
      '<!-- include: {"path": "../../outside.md"} -->',
      "",
    ].join("\n"),
    "root/docs/b.mark.md": '# B\n<!-- include: {"path": "a.mark.md"} -->\n',
    "outside.md": '<!-- include: {"path": "nowhere.md"} -->\n',
  };
  await writeFiles({ root: parent, files });
  const before = await snapshotFiles({
    dir: parent,
    paths: Object.keys(files),
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const circular = lines.find((line) =>
    line.startsWith("docs/b.mark.md:2: include_circular:"),
  );
  expect(circular).toContain("a.mark.md → b.mark.md → a.mark.md");
  expect(circular).toContain("修正してください");
  const outside = lines.find((line) =>
    line.startsWith("docs/a.mark.md:5: include_target_missing:"),
  );
  expect(outside).toContain("../../outside.md");
  expect(outside).toContain("設定ファイルのフォルダの外");
  expect(lines.some((line) => line.includes("nowhere.md"))).toBe(false);
  expect(
    await snapshotFiles({ dir: parent, paths: Object.keys(files) }),
  ).toEqual(before);
});

// 設定の tooltips.diagramPlacement が top・bottom でないとき、schema のずれにする（正常系（図のツールチップの位置に誤った値がある））
test("test_normal_when_diagram_placement_invalid", async () => {
  // 準備
  const invalidDir = await createCleanDir();
  const topDir = await createCleanDir();
  const bottomDir = await createCleanDir();
  const omittedDir = await createCleanDir();
  for (const [dir, value] of [
    [invalidDir, "left"],
    [topDir, "top"],
    [bottomDir, "bottom"],
  ] as const) {
    await appendConfig({
      dir,
      lines: ["tooltips:", `  diagramPlacement: ${value}`],
    });
  }
  const before = await snapshot(invalidDir);
  // 実行
  const invalid = await runCli({ args: ["check"], cwd: invalidDir });
  const valid = await Promise.all(
    [topDir, bottomDir, omittedDir].map((dir) =>
      runCli({ args: ["check"], cwd: dir }),
    ),
  );
  // 検証
  expect(invalid.code).toBe(1);
  const lines = linesOf(invalid.stdout).filter((line) =>
    line.startsWith("mdmark.config.yaml:tooltips.diagramPlacement: schema:"),
  );
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("top");
  expect(lines[0]).toContain("bottom");
  for (const result of valid) {
    expect(result.code).toBe(0);
    expect(result.stdout).not.toContain("diagramPlacement");
  }
  expect(await snapshot(invalidDir)).toEqual(before);
});

// 文書の map の補足が指す無い ID・知らないキー・-- をそのまま記載した値を、範囲の場所を指すずれにし、Unicode エスケープで記載した -- はずれにしない（正常系（map の補足にずれがある））
test("test_normal_when_map_data_drift", async () => {
  // 準備
  const drift = mapLines({
    args: '{"title": "全体", "mdoe": 1}',
    mermaid: ["flowchart LR", "  A[A] --> B[B]"],
    data: '{"version": 1, "notes": {"ghost": {"text": "無い"}}, "layuot": {}, "walkthroughs": [{"text": "a -- b", "nodes": ["A"]}]}',
  });
  const head = ["# A", "", ...drift];
  const a = [
    ...head,
    ...Array.from({ length: 19 - head.length }, () => ""),
    ...mapLines({
      mermaid: ["flowchart LR", "  C[C] --> D[D]"],
      data: '{"version": 1, "notes": {"C": {"text": "コンテナの中・-\\u002dmcp-config"}}}',
    }),
    "",
  ];
  expect(a.indexOf("<!-- map -->") + 1).toBe(20);
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const at = ({ line, kind }: { line: number; kind: string }) =>
    lines.filter((item) =>
      item.startsWith(`docs/a.mark.md:${String(line)}: ${kind}:`),
    );
  expect(
    a.indexOf(drift.find((item) => item.startsWith("<!-- map-data")) ?? "") + 1,
  ).toBe(10);
  expect(at({ line: 10, kind: "map_unknown_ref" })).toHaveLength(1);
  expect(at({ line: 10, kind: "map_unknown_ref" })[0]).toContain("notes.ghost");
  expect(at({ line: 10, kind: "map_unknown_key" })).toHaveLength(1);
  expect(at({ line: 10, kind: "map_unknown_key" })[0]).toContain("layuot");
  expect(at({ line: 10, kind: "map_invalid_value" })).toHaveLength(1);
  expect(at({ line: 10, kind: "map_invalid_value" })[0]).toContain(
    "walkthroughs[0].text",
  );
  expect(at({ line: 10, kind: "map_invalid_value" })[0]).toContain("--");
  expect(at({ line: 10, kind: "map_invalid_value" })[0]).toContain(
    "Unicode エスケープ",
  );
  const mark = lines.filter((item) => item.startsWith("docs/a.mark.md:3:"));
  expect(mark).toHaveLength(1);
  expect(mark[0]).toMatch(/^docs\/a\.mark\.md:3: map_unknown_key: .*mdoe/);
  for (const key of ["title", "focus", "collapse"])
    expect(mark[0]).toContain(key);
  expect(mark[0]).not.toContain("interval");
  expect(lines.some((line) => line.startsWith("docs/a.mark.md:20:"))).toBe(
    false,
  );
  expect(lines.at(-1)).toBe("ずれ 4 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// ER 図・状態遷移図の map の補足が指す無いテーブル・列・関連・遷移の ID と、groups の誤りをずれにする（正常系（ER 図・状態遷移図の map の補足にずれがある））
test("test_normal_when_map_er_state_data_drift", async () => {
  // 準備
  const a = [
    "# A",
    "",
    "<!-- map -->",
    "```mermaid",
    "erDiagram",
    '  注文 ||--|{ 明細 : "含む"',
    '  注文 ||..o{ 明細 : "控える"',
    "```",
    "",
    '<!-- map-data: {"version": 1, "notes": {"注文.幽霊": {"text": "無い列"}, "r3": {"text": "無い関連"}}, "groups": {"記録": {"title": "記録", "tables": ["注文", "支払い"]}, "明細": {"title": "明細", "tables": ["明細"]}}} -->',
    "",
    "<!-- /map -->",
    "",
    ...Array.from({ length: 6 }, () => ""),
    "<!-- map -->",
    "```mermaid",
    "stateDiagram-v2",
    "  [*] --> 下書き",
    "```",
    "",
    "",
    '<!-- map-data: {"version": 1, "notes": {"t2": {"text": "無い遷移"}}} -->',
    "",
    "<!-- /map -->",
    "",
  ];
  expect(a.indexOf("<!-- map -->") + 1).toBe(3);
  expect(a.lastIndexOf("<!-- map -->") + 1).toBe(20);
  const data = a.flatMap((...[line, index]) =>
    line.startsWith("<!-- map-data") ? [index + 1] : [],
  );
  expect(data).toEqual([10, 27]);
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const at = ({ line, kind }: { line: number; kind: string }) =>
    lines.filter((item) =>
      item.startsWith(`docs/a.mark.md:${String(line)}: ${kind}:`),
    );
  const refs = at({ line: 10, kind: "map_unknown_ref" });
  expect(refs).toHaveLength(3);
  expect(refs.some((item) => item.includes("notes.注文.幽霊"))).toBe(true);
  expect(refs.some((item) => item.includes("notes.r3"))).toBe(true);
  expect(
    refs.some(
      (item) => item.includes("groups.記録.tables") && item.includes("支払い"),
    ),
  ).toBe(true);
  const invalid = at({ line: 10, kind: "map_invalid_value" });
  expect(invalid).toHaveLength(1);
  expect(invalid[0]).toContain("明細");
  expect(invalid[0]).toContain("付け直して");
  const state = at({ line: 27, kind: "map_unknown_ref" });
  expect(state).toHaveLength(1);
  expect(state[0]).toContain("notes.t2");
  expect(state[0]).toContain("t{番号}");
  expect(lines.at(-1)).toBe("ずれ 5 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// クラス図・アーキテクチャ図・C4 図の map の補足が指す無い ID をずれにする（正常系（クラス図・アーキテクチャ図・C4 図の map の補足にずれがある））
test("test_normal_when_map_class_arch_c4_data_drift", async () => {
  // 準備: 範囲の開きのマーカーを 3・20・35・50 行目、補足を 10・27・42・57 行目に置く
  const range = ({ mermaid, data }: { mermaid: string[]; data: string }) => [
    "<!-- map -->",
    "```mermaid",
    ...mermaid,
    "```",
    ...Array.from({ length: 4 - mermaid.length }, () => ""),
    data,
    "",
    "<!-- /map -->",
  ];
  const pad = ({ lines, length }: { lines: string[]; length: number }) => [
    ...lines,
    ...Array.from({ length: length - lines.length }, () => ""),
  ];
  const a = [
    ...pad({ lines: ["# A", ""], length: 2 }),
    ...pad({
      lines: range({
        mermaid: [
          "classDiagram",
          "  class 図形",
          "  図面 : +名前 string",
          "  図面 --> 図形",
        ],
        data: '<!-- map-data: {"version": 1, "notes": {"図面.幽霊": {"text": "無いメンバー"}}} -->',
      }),
      length: 17,
    }),
    ...pad({
      lines: range({
        mermaid: [
          "architecture-beta",
          "  service api(server)[API]",
          "  service db(database)[DB]",
          "  api:R --> L:db",
        ],
        data: '<!-- map-data: {"version": 1, "notes": {"r2": {"text": "無い線"}}} -->',
      }),
      length: 15,
    }),
    ...pad({
      lines: range({
        mermaid: [
          "C4Context",
          '  System(store, "注文")',
          '  System_Ext(pay, "決済")',
          '  Rel(store, pay, "決済する")',
        ],
        data: '<!-- map-data: {"version": 1, "layout": {"ghost": {"color": "blue"}}} -->',
      }),
      length: 15,
    }),
    ...range({
      mermaid: ["classDiagram", "  class 紙", "  class 印刷", "  紙 --> 印刷"],
      data: '<!-- map-data: {"version": 1, "notes": {"紙": {"text": "紙"}, "r1": {"text": "印刷する"}}} -->',
    }),
    "",
  ];
  const opens = a.flatMap((...[line, index]) =>
    line === "<!-- map -->" ? [index + 1] : [],
  );
  expect(opens).toEqual([3, 20, 35, 50]);
  const data = a.flatMap((...[line, index]) =>
    line.startsWith("<!-- map-data") ? [index + 1] : [],
  );
  expect(data).toEqual([10, 27, 42, 57]);
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const at = ({ line, kind }: { line: number; kind: string }) =>
    lines.filter((item) =>
      item.startsWith(`docs/a.mark.md:${String(line)}: ${kind}:`),
    );
  const classRefs = at({ line: 10, kind: "map_unknown_ref" });
  expect(classRefs).toHaveLength(1);
  expect(classRefs[0]).toContain("notes.図面.幽霊");
  const archRefs = at({ line: 27, kind: "map_unknown_ref" });
  expect(archRefs).toHaveLength(1);
  expect(archRefs[0]).toContain("notes.r2");
  expect(archRefs[0]).toContain("r{番号}");
  const c4Refs = at({ line: 42, kind: "map_unknown_ref" });
  expect(c4Refs).toHaveLength(1);
  expect(c4Refs[0]).toContain("layout.ghost");
  for (const line of [50, 51, 52, 53, 54, 55, 56, 57])
    expect(
      lines.some((item) => item.startsWith(`docs/a.mark.md:${String(line)}:`)),
      `${String(line)} 行目`,
    ).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 3 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// --text の Markdown の map の範囲の書き方の警告を、警告の項目ごとのずれにする（正常系（文字列の map の書き方の警告））
test("test_normal_when_text_map_warnings", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const markdown = [
    "<!-- map -->",
    "```mermaid",
    "flowchart LR",
    "  A -> B",
    "```",
    "<!-- map-data: {",
    '  "version": 1,',
    '  "layuot": {}',
    "} -->",
    "<!-- /map -->",
    "",
  ].join("\n");
  // 実行
  const result = await runCli({
    args: ["check", "--text", markdown],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const invalid = lines.filter((line) => line.startsWith("-:4: map_invalid:"));
  expect(invalid).toHaveLength(1);
  expect(invalid[0]).toContain("A -> B");
  expect(invalid[0]).toContain("-->");
  const key = lines.filter((line) => line.startsWith("-:8: map_unknown_key:"));
  expect(key).toHaveLength(1);
  expect(key[0]).toContain("layuot");
  expect(lines.at(-1)).toBe("ずれ 2 件");
});

// 設定の map の Schema に合わない値と無いアイコン、文書の map の範囲の設定に無いクラスと線の名前をずれにする（正常系（map の設定にずれがある））
test("test_normal_when_map_config_drift", async () => {
  // 準備
  const a = [
    "# A",
    "",
    ...mapLines({
      mermaid: ["flowchart LR", "  A[A]:::queue --> B[B]"],
      data: '{"version": 1, "layout": {"A->B": {"line": "back"}}}',
    }),
    "",
  ];
  const dir = await createMapDir({
    a,
    config: [
      "map:",
      "  node_fit: tall",
      "  kinds:",
      "    store:",
      "      shape: hexagon",
      "      icon: no-such-icon",
      "      color: bleu",
      "    api:",
      "      color: blue",
      "  lines:",
      "    async:",
      "      color: pink",
      "  packets:",
      "    fill: stripe",
      "    palette: neon",
      "",
    ].join("\n"),
  });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const config = lines.filter((line) => line.startsWith("mdmark.config.yaml"));
  const schema = config.filter((line) => line.includes(" schema:"));
  const allowedValues: Record<string, readonly string[]> = {
    "map.node_fit": ["height", "width"],
    "map.kinds.store.shape": ["rounded", "rect", "pill", "double"],
    "map.kinds.store.color": COLOR_NAMES,
    "map.lines.async.color": COLOR_NAMES,
    "map.packets.fill": PACKET_FILLS,
    "map.packets.palette": PACKET_PALETTES,
  };
  expect(schema).toHaveLength(Object.keys(allowedValues).length);
  for (const [where, values] of Object.entries(allowedValues)) {
    const found = schema.filter((line) => line.includes(`:${where}: schema:`));
    expect(found, where).toHaveLength(1);
    for (const value of values) {
      expect(found[0], where).toContain(`\`${value}\``);
    }
  }
  expect(lines.some((line) => line.includes("map.kinds.api.color"))).toBe(
    false,
  );
  const icon = config.filter((line) => line.includes(" map_unknown_icon:"));
  expect(icon).toHaveLength(1);
  expect(icon[0]).toContain("no-such-icon");
  const doc = (kind: string) =>
    lines.filter(
      (line) => line.startsWith("docs/a.mark.md") && line.includes(` ${kind}:`),
    );
  expect(doc("map_unknown_class")).toHaveLength(1);
  expect(doc("map_unknown_class")[0]).toContain("queue");
  expect(doc("map_unknown_class")[0]).toContain("map.kinds");
  expect(doc("map_unknown_line")).toHaveLength(1);
  expect(doc("map_unknown_line")[0]).toContain("back");
  expect(doc("map_unknown_line")[0]).toContain("map.lines");
  expect(lines.at(-1)).toBe("ずれ 9 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// 文書の今の書き方のマーカーを、文書と行を指す legacy_mark の行にして終了コード 1 で終わる（正常系（今の書き方のマーカーがある））
test("test_normal_when_legacy_mark", async () => {
  // 準備
  const dir = await createCleanDir({ js: true });
  await appendConfig({ dir, lines: ["extensions: [extensions/example.js]"] });
  await writeFiles({
    root: dir,
    files: {
      "a.mark.md": [
        "# A",
        "",
        "<!-- table: data filter=名前 -->",
        "",
        "| 名前 |",
        "| --- |",
        "| a |",
        "",
        "<!-- /table -->",
        "",
      ].join("\n"),
      "b.mark.md": [
        "<!-- section: closed -->",
        "",
        "# B",
        "",
        "<!-- greet: 太郎 -->",
        "",
      ].join("\n"),
    },
  });
  const before = await snapshot(dir);
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  for (const head of [
    "a.mark.md:3: legacy_mark:",
    "b.mark.md:1: legacy_mark:",
    "b.mark.md:5: legacy_mark:",
  ]) {
    const found = lines.filter((line) => line.startsWith(head));
    expect(found, head).toHaveLength(1);
    expect(found[0]).toContain("mdmark upgrade");
  }
  expect(lines.find((line) => line.startsWith("b.mark.md:5:"))).toContain(
    "描くときに描きません",
  );
  for (const head of ["a.mark.md:3:", "b.mark.md:1:"]) {
    expect(lines.find((line) => line.startsWith(head))).toContain(
      "描くときに引数を適用しません",
    );
  }
  expect(lines.at(-1)).toBe("ずれ 3 件");
  expect(await snapshot(dir)).toEqual(before);
});

// 文書のマーカーの知らないキー・型の誤り・削除した機能の列の設定・map の印の廃止したキーを、文書と行を指す行にして終了コード 1 で終わる（正常系（マーカーの設定にずれがある））
test("test_normal_when_mark_options_drift", async () => {
  // 準備
  const dir = await createCleanDir();
  await writeFiles({
    root: dir,
    files: {
      "a.mark.md": [
        '<!-- code: {"title": "app.ts", "color": "red"} -->',
        "```ts",
        "const a = 1;",
        "```",
        '<!-- section: {"open": "no"} -->',
        "",
        "# A",
        "",
        '<!-- table: {"features": {"total": {"enabled": false}}, "columns": {"数量": {"total": [{"calc": "sum"}]}}} -->',
        "",
        "| 名前 | 数量 |",
        "| --- | --- |",
        "| a | 1 |",
        "",
        "<!-- /table -->",
        "",
        '<!-- map: {"title": "全体の構成", "play": "autoplay", "interval": 3} -->',
        "",
        "```mermaid",
        "flowchart LR",
        "  A --> B",
        "```",
        "",
        "<!-- /map -->",
        "",
      ].join("\n"),
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const unknown = lines.filter((line) =>
    line.startsWith("a.mark.md:1: unknown_mark_arg:"),
  );
  expect(unknown).toHaveLength(1);
  expect(unknown[0]).toContain("color");
  const invalid = lines.filter((line) =>
    line.startsWith("a.mark.md:5: mark_option_invalid:"),
  );
  expect(invalid).toHaveLength(1);
  expect(invalid[0]).toContain("open");
  const unapplied = lines.filter((line) =>
    line.startsWith("a.mark.md:9: mark_option_unapplied:"),
  );
  expect(unapplied).toHaveLength(1);
  expect(unapplied[0]).toContain("columns.数量.total");
  const retired = lines.filter((line) =>
    line.startsWith("a.mark.md:17: map_retired_key:"),
  );
  expect(retired).toHaveLength(1);
  expect(retired[0]).toContain("play");
  expect(retired[0]).toContain("interval");
  expect(retired[0]).toContain("mdmark upgrade");
  expect(lines.at(-1)).toBe("ずれ 4 件");
});

// 文字列の今の書き方のマーカーを、行を指す legacy_mark のずれにして終了コード 1 で終わる（正常系（文字列に今の書き方のマーカーがある））
test("test_normal_when_text_legacy_mark", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const markdown = [
    "<!-- table: data +total total=数量:sum -->",
    "",
    "| 名前 | 数量 |",
    "| --- | --- |",
    "<!-- /table -->",
    "",
    "<!-- details: 補足 open -->",
    "",
    "段落",
    "",
    "<!-- /details -->",
    "",
  ].join("\n");
  // 実行
  const result = await runCli({
    args: ["check", "--text", markdown],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  for (const head of ["-:1: legacy_mark:", "-:7: legacy_mark:"]) {
    const found = lines.filter((line) => line.startsWith(head));
    expect(found, head).toHaveLength(1);
    expect(found[0]).toContain("mdmark upgrade");
  }
  expect(lines.some((line) => line.includes("syntax_warning"))).toBe(false);
});

// 文字列の JSON として読めない引数と値の --> で閉じた引数を、syntax_warning のずれにして終了コード 1 で終わる（正常系（文字列に JSON として読めない引数がある））
test("test_normal_when_text_mark_args_not_json", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const markdown = [
    '<!-- code: {"title": "app.ts",} -->',
    "```ts",
    "const a = 1;",
    "```",
    "",
    "",
    '<!-- details: {"title": "a --\\u003e b"} -->',
    "",
    "段落",
    "<!-- /details -->",
    '<!-- details: {"title": "a --> b"} -->',
    "",
    "段落",
    "",
    "<!-- /details -->",
    "",
  ].join("\n");
  // 実行
  const result = await runCli({
    args: ["check", "--text", markdown],
    cwd: dir,
  });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const first = lines.find((line) => line.startsWith("-:1: syntax_warning:"));
  expect(first).toContain("JSON として読めません");
  expect(first).toContain("文字目");
  const closed = lines.find((line) => line.startsWith("-:11: syntax_warning:"));
  expect(closed).toContain("コメントがそこで閉じます");
  expect(closed).toContain("--\\u003e");
  expect(lines.some((line) => line.startsWith("-:7:"))).toBe(false);
});

// マインドマップの補足が指す無い項目・同じ文字の 2 つ以上の項目を指すキー・手順の enter と、印の arrange の誤りを点検のずれにする（正常系（マインドマップの map の補足にずれがある））
test("test_normal_when_map_mindmap_data_drift", async () => {
  // 準備: 範囲の開きのマーカーを 2・19・30 行目、補足を 12・26 行目に置く
  const a = [
    "# A",
    '<!-- map: {"arrange": "tree"} -->',
    "```mermaid",
    "mindmap",
    "  root((企画))",
    "    体制",
    "      課題",
    "    予算",
    "      課題",
    "```",
    "",
    '<!-- map-data: {"version": 1, "notes": {"幽霊": {"text": "無い項目"}, "課題": {"text": "どちらの課題か決まらない"}}, "walkthroughs": [{"title": "体制", "enter": "体制", "nodes": ["体制"]}]} -->',
    "",
    "<!-- /map -->",
    "",
    "",
    "",
    "",
    "<!-- map -->",
    "```mermaid",
    "mindmap",
    "  root((旅行))",
    "    行き先",
    "    予算",
    "```",
    '<!-- map-data: {"version": 1, "notes": {"行き先": {"text": "海"}}} -->',
    "",
    "<!-- /map -->",
    "",
    '<!-- map: {"arrange": "radial"} -->',
    "```mermaid",
    "flowchart LR",
    "  a --> b",
    "```",
    "",
    "<!-- /map -->",
    "",
  ];
  const opens = a.flatMap((...[line, index]) =>
    line.startsWith("<!-- map -->") || line.startsWith("<!-- map:")
      ? [index + 1]
      : [],
  );
  expect(opens).toEqual([2, 19, 30]);
  const data = a.flatMap((...[line, index]) =>
    line.startsWith("<!-- map-data") ? [index + 1] : [],
  );
  expect(data).toEqual([12, 26]);
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const at = ({ line, kind }: { line: number; kind: string }) =>
    lines.filter((item) =>
      item.startsWith(`docs/a.mark.md:${String(line)}: ${kind}:`),
    );
  const unknown = at({ line: 12, kind: "map_unknown_ref" });
  expect(unknown).toHaveLength(1);
  expect(unknown[0]).toContain("notes.幽霊");
  const ambiguous = at({ line: 12, kind: "map_ambiguous_ref" });
  expect(ambiguous).toHaveLength(1);
  expect(ambiguous[0]).toContain("notes.課題");
  expect(ambiguous[0]).toContain("ID");
  const entered = at({ line: 12, kind: "map_invalid_value" });
  expect(entered).toHaveLength(1);
  expect(entered[0]).toContain("walkthroughs[0].enter");
  expect(entered[0]).toContain("手順から `enter` を削除してください");
  const arrange = at({ line: 2, kind: "map_invalid_value" });
  expect(arrange).toHaveLength(1);
  expect(arrange[0]).toContain('"tree"');
  expect(arrange[0]).toContain("`tidy`・`radial`");
  const notMindmap = at({ line: 30, kind: "map_invalid_value" });
  expect(notMindmap).toHaveLength(1);
  expect(notMindmap[0]).toContain("マインドマップ（`mindmap`）の図にだけ適用");
  expect(notMindmap[0]).toContain("マーカーから `arrange` を削除してください");
  for (let line = 19; line <= 28; line += 1)
    expect(
      lines.some((item) => item.startsWith(`docs/a.mark.md:${String(line)}:`)),
      `${String(line)} 行目`,
    ).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 5 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// 軸と格子の配置の図の map の補足が指す無い項目・同じ名前の section・同じ文字の commit をずれにする（正常系（軸と格子の配置の図の map の補足にずれがある））
test("test_normal_when_map_axis_grid_data_drift", async () => {
  // 準備: 範囲の開きのマーカーを 3・20・32・44 行目、補足を 14・27・38・50 行目に置く
  const a = [
    "# A",
    "",
    "<!-- map -->",
    "```mermaid",
    "gantt",
    "  dateFormat YYYY-MM-DD",
    "  section 準備",
    "    要件を決める :req, 2026-11-02, 3d",
    "  section 開発",
    "    実装する :imp, after req, 2d",
    "  section 準備",
    "    手順書を書く :2026-11-09, 2d",
    "```",
    '<!-- map-data: {"version": 1, "notes": {"幽霊": {"text": "無い項目"}}, "layout": {"準備": {"collapsed": true}}} -->',
    "",
    "<!-- /map -->",
    "",
    "",
    "",
    "<!-- map -->",
    "```mermaid",
    "gitGraph",
    '  commit msg: "直す"',
    '  commit msg: "直す"',
    '  commit id: "x"',
    "```",
    '<!-- map-data: {"version": 1, "notes": {"直す": {"text": "どちらの commit か決まらない"}}} -->',
    "",
    "<!-- /map -->",
    "",
    "",
    "<!-- map -->",
    "```mermaid",
    "block-beta",
    "  columns 2",
    '  a["A"] b["B"]',
    "```",
    '<!-- map-data: {"version": 1, "layout": {"ghost": {"color": "green"}}} -->',
    "",
    "<!-- /map -->",
    "",
    "",
    "",
    "<!-- map -->",
    "```mermaid",
    "timeline",
    "  2026-04 : 構想を書く",
    "  2026-05 : 記法を作る",
    "```",
    '<!-- map-data: {"version": 1, "notes": {"2026-04": {"text": "始まり"}}} -->',
    "",
    "<!-- /map -->",
    "",
  ];
  const opens = a.flatMap((...[line, index]) =>
    line === "<!-- map -->" ? [index + 1] : [],
  );
  expect(opens).toEqual([3, 20, 32, 44]);
  const data = a.flatMap((...[line, index]) =>
    line.startsWith("<!-- map-data") ? [index + 1] : [],
  );
  expect(data).toEqual([14, 27, 38, 50]);
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const at = ({ line, kind }: { line: number; kind: string }) =>
    lines.filter((item) =>
      item.startsWith(`docs/a.mark.md:${String(line)}: ${kind}:`),
    );
  const ghost = at({ line: 14, kind: "map_unknown_ref" });
  expect(ghost).toHaveLength(1);
  expect(ghost[0]).toContain("notes.幽霊");
  const section = at({ line: 14, kind: "map_ambiguous_ref" });
  expect(section).toHaveLength(1);
  expect(section[0]).toContain("layout.準備");
  expect(section[0]).toContain("section の名前を分け");
  const commit = at({ line: 27, kind: "map_ambiguous_ref" });
  expect(commit).toHaveLength(1);
  expect(commit[0]).toContain("notes.直す");
  expect(commit[0]).toContain("`id:` を記載");
  const block = at({ line: 38, kind: "map_unknown_ref" });
  expect(block).toHaveLength(1);
  expect(block[0]).toContain("layout.ghost");
  for (let line = 44; line <= 52; line += 1)
    expect(
      lines.some((item) => item.startsWith(`docs/a.mark.md:${String(line)}:`)),
      `${String(line)} 行目`,
    ).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 4 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// map の flowchart のノードの id: のリンク先はずれにせず、許可しないリンク先だけをずれにする（正常系（map の flowchart のノードが id: のリンク先を持つ））
test("test_normal_when_map_node_id_link_checked", async () => {
  // 準備: click の行を 8・9・10 行目に置く
  const a = [
    "# A",
    "",
    "<!-- map -->",
    "```mermaid",
    "flowchart LR",
    "  A[仕様] --> B[実装]",
    "  B --> C[公開]",
    '  click A "id:SC-1#scenarios[正常シナリオ]"',
    '  click B href "id:SC-2"',
    '  click C "javascript:alert(1)"',
    "```",
    "",
    "<!-- /map -->",
    "",
  ];
  expect(a[9]).toContain("javascript:");
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const invalid = lines.filter((item) =>
    item.startsWith("docs/a.mark.md:10: map_invalid_value:"),
  );
  expect(invalid).toHaveLength(1);
  for (const text of [
    "C",
    "javascript:alert(1)",
    "http",
    "https",
    "mailto",
    "相対パス",
    "`id:`",
  ])
    expect(invalid[0]).toContain(text);
  for (const line of [8, 9])
    expect(
      lines.some((item) => item.startsWith(`docs/a.mark.md:${String(line)}:`)),
      `${String(line)} 行目`,
    ).toBe(false);
  expect(lines.at(-1)).toBe("ずれ 1 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// map の計画した変更の補足にずれがある（正常系）
test("test_normal_when_map_changes_drift", async () => {
  // 準備: 10 行目・27 行目に 1 行の補足、40 行目からずれの無い範囲を置く
  const flow = [
    "# A",
    "",
    "<!-- map -->",
    "```mermaid",
    "flowchart LR",
    "  mount[mount] --> marker[マーカー]",
    "```",
    "",
    "",
    '<!-- map-data: {"version": 1, "changes": {"ghost": {"type": "added"}, "mount": {"type": "moved"}}} -->',
    "",
    "<!-- /map -->",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ];
  const sequence = [
    "<!-- map -->",
    "```mermaid",
    "sequenceDiagram",
    "  A->>B: 送る",
    "```",
    "",
    "",
    '<!-- map-data: {"version": 1, "changes": {"1": {"type": "added"}}} -->',
    "",
    "<!-- /map -->",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ];
  const clean = [
    "<!-- map -->",
    "```mermaid",
    "flowchart LR",
    "  a[A] --> b[B]",
    "  b --> c[C]",
    "```",
    "",
    '<!-- map-data: {"version": 1, "changes": {"a": {"type": "added"}, "b": {"type": "changed"}, "b->c": {"type": "removed"}}} -->',
    "",
    "<!-- /map -->",
    "",
  ];
  const a = [...flow, ...sequence, ...clean];
  expect(a[9]).toContain("ghost");
  expect(a[26]).toContain('"1"');
  expect(a[39]).toBe("<!-- map -->");
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const at10 = lines.filter((item) => item.startsWith("docs/a.mark.md:10: "));
  const unknown = at10.filter((item) => item.includes("map_unknown_ref"));
  expect(unknown).toHaveLength(1);
  expect(unknown[0]).toContain("changes.ghost");
  const invalid = at10.filter((item) => item.includes("map_invalid_value"));
  expect(invalid).toHaveLength(1);
  for (const text of ["changes.mount.type", "added", "changed", "removed"])
    expect(invalid[0]).toContain(text);
  const at27 = lines.filter((item) =>
    item.startsWith("docs/a.mark.md:27: map_invalid_value:"),
  );
  expect(at27).toHaveLength(1);
  for (const text of [
    "changes",
    "flowchart・ER 図・状態遷移図・クラス図・アーキテクチャ図・C4 図",
  ])
    expect(at27[0]).toContain(text);
  expect(lines.some((item) => /^docs\/a\.mark\.md:(4\d|5\d):/.test(item))).toBe(
    false,
  );
  expect(lines.at(-1)).toBe("ずれ 3 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

// glossary のマーカーの alias_row が設定の term の行に無いとき、glossary_alias_row_missing のずれを返却する（正常系（用語集の表が無いエイリアスの行を指す））
test("test_normal_when_glossary_alias_row_missing", async () => {
  // 準備
  const dir = await createCleanDir();
  const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  const index = await readFile(join(dir, "index.yaml"), "utf8");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": `${config}${[
        "aliases:",
        "  - id: terms",
        "    paths: [aliases/terms.yaml]",
        "    alias_type: term",
        "    records: terms",
        "",
      ].join("\n")}`,
      "aliases/terms.yaml": [
        "terms:",
        "  - id: marker",
        "    name: マーカー",
        "    description: HTML コメントで記載する指定",
        "",
      ].join("\n"),
      "a.mark.md": '# A\n\n<!-- glossary: {"alias_row": "terms"} -->\n',
      "guide.mark.md":
        '# ガイド\n\n<!-- glossary: {"alias_row": "glossary-terms"} -->\n',
      "index.yaml": `${index}${[
        "  - id: guide",
        "    path: guide.mark.md",
        "    title: ガイド",
        "",
      ].join("\n")}`,
    },
  });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).not.toBe(0);
  const lines = linesOf(result.stdout).filter((line) =>
    line.includes("glossary_alias_row_missing"),
  );
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/^guide\.mark\.md:3: glossary_alias_row_missing: /);
  expect(lines[0]).toContain("glossary-terms");
  expect(
    linesOf(result.stdout).some((line) => line.startsWith("a.mark.md:")),
  ).toBe(false);
});

// 文が 2 つでない compare の範囲を compare_text_count、知らない mode を mark_option_invalid のずれにして終了コード 1 で終わる（正常系（2 つの文を比べる範囲に記載の誤りがある））
test("test_normal_when_compare_drift", async () => {
  // 準備: 1 行目から見出しが 3 つの範囲、10 行目から知らない mode の範囲を置く
  const dir = await createCleanDir();
  const three = [
    "<!-- compare -->",
    "### 現状",
    "現状の段落",
    "### 今後",
    "今後の段落",
    "### 案",
    "案の段落",
    "<!-- /compare -->",
    "",
  ];
  const split = [
    '<!-- compare: {"mode": "split"} -->',
    "### 現状",
    "現状の段落",
    "### 今後",
    "今後の段落",
    "<!-- /compare -->",
    "",
  ];
  const a = [...three, ...split];
  expect(a[0]).toBe("<!-- compare -->");
  expect(a[9]).toContain('"split"');
  await writeFiles({ root: dir, files: { "a.mark.md": a.join("\n") } });
  const files = ["mdmark.config.yaml", "index.yaml", "a.mark.md"];
  const before = await snapshotFiles({ dir, paths: files });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  const count = lines.filter((line) =>
    line.startsWith("a.mark.md:1: compare_text_count:"),
  );
  expect(count).toHaveLength(1);
  expect(count[0]).toContain("3");
  expect(count[0]).toContain("2 つの文");
  const mode = lines.filter((line) =>
    line.startsWith("a.mark.md:10: mark_option_invalid:"),
  );
  expect(mode).toHaveLength(1);
  for (const value of ["split", "tabs", "side-by-side", "inline"])
    expect(mode[0]).toContain(value);
  expect(lines.at(-1)).toBe("ずれ 2 件");
  expect(await snapshotFiles({ dir, paths: files })).toEqual(before);
});

/** `docs/a.mark.md` の `from` 行目から `to` 行目の手前までを指すずれの、行と種類と内容 */
const driftsBetween = ({
  lines,
  from,
  to,
}: {
  lines: string[];
  from: number;
  to: number;
}): Array<{ at: number; kind: string; message: string }> =>
  lines.flatMap((line) => {
    const found = /^docs\/a\.mark\.md:(\d+): (\w+): (.*)$/.exec(line);
    if (!found) return [];
    const [, at, kind = "", message = ""] = found;
    return Number(at) >= from && Number(at) < to
      ? [{ at: Number(at), kind, message }]
      : [];
  });

/** どのずれの内容も、全ての単語を持つことを確かめる */
const expectWords = ({
  drifts,
  words,
}: {
  drifts: Array<{ message: string }>;
  words: string[];
}): void => {
  for (const { message } of drifts)
    for (const word of words) expect(message).toContain(word);
};

// Git グラフで適用しない指定と、図のどの項目にも一致しない focus をずれにし、ブランチ名を指す適用する指定はずれにしない（正常系（Git グラフの適用しない指定と図に無い項目を指す focus がある））
test("test_normal_when_map_git_graph_options_and_focus_drift", async () => {
  // 準備: 6 つの map の範囲を順に並べる
  const git = [
    "gitGraph",
    '  commit id: "始まり"',
    "  branch dev",
    '  commit id: "直した"',
  ];
  const ranges = [
    mapLines({
      args: '{"focus": "dev"}',
      mermaid: git,
      data: '{"version": 1, "layout": {"dev": {"collapsed": true}}, "walkthroughs": [{"title": "開発", "nodes": ["直した"], "enter": "dev"}]}',
    }),
    mapLines({ args: '{"focus": "幽霊"}', mermaid: git }),
    mapLines({
      args: '{"focus": "幽霊"}',
      mermaid: ["mindmap", "  root((文書))", "    書く"],
    }),
    mapLines({
      args: '{"focus": "幽霊"}',
      mermaid: [
        "gantt",
        "  dateFormat YYYY-MM-DD",
        "  section 準備",
        "    決める :req, 2026-11-02, 3d",
      ],
    }),
    mapLines({
      mermaid: ["gitGraph", '  commit id: "始まり"', "  branch empty"],
      data: '{"version": 1, "notes": {"empty": {"text": "まだ commit が無い"}}}',
    }),
    mapLines({
      mermaid: git,
      data: '{"version": 1, "notes": {"dev": {"text": "開発のブランチ"}}, "layout": {"dev": {"color": "red"}}, "walkthroughs": [{"title": "開発", "nodes": ["dev"]}]}',
    }),
  ];
  const a = ["# A", "", ...ranges.flatMap((range) => [...range, ""])];
  const opens = a.flatMap((...[line, index]) =>
    line.startsWith("<!-- map") && !line.startsWith("<!-- map-data")
      ? [index + 1]
      : [],
  );
  expect(opens).toHaveLength(6);
  /** 範囲の補足の行 */
  const dataLine = (range: number): number =>
    a.findIndex(
      (...[line, index]) =>
        index + 1 > defined(opens[range]) && line.startsWith("<!-- map-data"),
    ) + 1;
  const dir = await createMapDir({ a });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const result = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  const lines = linesOf(result.stdout);
  expect(lines.at(-1)).toBe("ずれ 7 件");
  const driftsIn = (range: number) =>
    driftsBetween({
      lines,
      from: defined(opens[range]),
      to: opens[range + 1] ?? a.length + 1,
    });
  // 検証: 1 つ目の範囲の、適用しない 3 つの指定
  const unsupported = driftsIn(0);
  expect(unsupported.map(({ kind }) => kind)).toEqual([
    "map_invalid_value",
    "map_invalid_value",
    "map_invalid_value",
  ]);
  for (const [word, at] of [
    ["`focus`", opens[0]],
    ["layout.dev.collapsed", dataLine(0)],
    ["walkthroughs[0].enter", dataLine(0)],
  ] as const) {
    const found = unsupported.filter(({ message }) => message.includes(word));
    expect(
      found.map((drift) => drift.at),
      word,
    ).toEqual([at]);
    expectWords({
      drifts: found,
      words: ["Git グラフには適用しません", "削除してください"],
    });
  }
  // 検証: 2 つ目の範囲は、無いキーでも適用しない旨の 1 件のみ
  expect(driftsIn(1).map(({ at, kind }) => ({ at, kind }))).toEqual([
    { at: opens[1], kind: "map_invalid_value" },
  ]);
  // 検証: 3 つ目と 4 つ目の範囲は、focus が指す項目が無い旨の 1 件ずつ
  for (const range of [2, 3]) {
    const drifts = driftsIn(range);
    expect(drifts.map(({ at, kind }) => ({ at, kind }))).toEqual([
      { at: opens[range], kind: "map_unknown_ref" },
    ]);
    expectWords({
      drifts,
      words: ["幽霊", "にしてください", "`focus` を削除"],
    });
  }
  // 検証: 5 つ目の範囲は、図に描かれないブランチを指すキーの 1 件
  const empty = driftsIn(4);
  expect(empty.map(({ at, kind }) => ({ at, kind }))).toEqual([
    { at: dataLine(4), kind: "map_invalid_value" },
  ]);
  expectWords({
    drifts: empty,
    words: ["notes.empty", "commit を記載", "キーを削除"],
  });
  // 検証: 6 つ目の範囲はずれを持たない
  expect(driftsIn(5)).toEqual([]);
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
});

/** `id:` のリンク先を警告にする設定の行 */
const ID_LINKS_WARN = [
  "check:",
  "  map:",
  "    idLinks:",
  "      mode: warn",
  "",
].join("\n");

/** map の範囲の構成図とクラス図・本文・範囲に入れない構成図に、`id:` のリンク先を持つ文書 */
const ID_LINK_LINES = [
  "# A",
  "",
  "[手順](id:SC-3)",
  "",
  ...mapLines({
    mermaid: [
      "flowchart LR",
      "  A[仕様] --> B[実装]",
      "  B --> C[公開]",
      '  click A "id:SC-1"',
      '  click B "https://example.com/"',
      '  click C "javascript:alert(1)"',
    ],
  }),
  "",
  ...mapLines({
    mermaid: ["classDiagram", "  class D", '  link D "id:SC-2"'],
  }),
  "",
  "```mermaid",
  "flowchart LR",
  "  E[範囲の外]",
  '  click E "id:SC-4"',
  "```",
  "",
];

/** 文書の中の、`text` を含む行の番号（1 から） */
const lineNumberOf = (text: string): number =>
  ID_LINK_LINES.findIndex((line) => line.includes(text)) + 1;

// 設定を warn にすると、map の id: のリンク先を、mount の記載の警告と同じ文のずれにする（正常系（map の id: のリンク先を警告にする））
test("test_normal_when_map_id_link_warned", async () => {
  // 準備
  const dir = await createMapDir({ a: ID_LINK_LINES, config: ID_LINKS_WARN });
  const before = await snapshotFiles({ dir, paths: MAP_FILES });
  // 実行
  const warned = await runCli({ args: ["check"], cwd: dir });
  // 検証
  expect(warned.code).toBe(1);
  const lines = linesOf(warned.stdout);
  const messageAt = (text: string): string => {
    const head = `docs/a.mark.md:${String(lineNumberOf(text))}: map_invalid_value: `;
    const found = lines.filter((line) => line.startsWith(head));
    expect(found, text).toHaveLength(1);
    return defined(found[0]).slice(head.length);
  };
  const messages = ["click A", "click C", "link D"].map(messageAt);
  expect(lines).toHaveLength(4);
  expect(lines.at(-1)).toBe("ずれ 3 件");
  expect(await snapshotFiles({ dir, paths: MAP_FILES })).toEqual(before);
  // 検証: resolveIdLink を指定しない描画の、記載の警告の項目と同じ文
  await runCli({
    args: ["export", "docs/a.mark.md", "--out", "a.html"],
    cwd: dir,
  });
  const { page } = await browser.openHtml({ htmlFile: join(dir, "a.html") });
  // 書き出した HTML では class の名前が変わるため、役割で指す
  const warnings = page.locator('[role="note"]');
  await expect.poll(() => warnings.count()).toBe(2);
  const shown = (await warnings.allTextContents()).join("").replace(/\s+/g, "");
  for (const message of messages) {
    expect(shown).toContain(message.replace(/\s+/g, ""));
  }
  // 実行・検証: skip は、設定を省いた場合と同じ
  const config = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  const outputs = [];
  for (const text of [
    config.replace("mode: warn", "mode: skip"),
    config.replace(ID_LINKS_WARN, ""),
  ]) {
    await writeFiles({ root: dir, files: { "mdmark.config.yaml": text } });
    outputs.push(await runCli({ args: ["check"], cwd: dir }));
  }
  expect(outputs[0]).toEqual(outputs[1]);
  expect(outputs[0]?.code).toBe(1);
  const skipped = linesOf(outputs[0]?.stdout ?? "");
  expect(skipped).toHaveLength(2);
  expect(skipped[0]).toMatch(
    new RegExp(
      `^docs/a\\.mark\\.md:${String(lineNumberOf("click C"))}: map_invalid_value: .* C: javascript:alert\\(1\\)$`,
    ),
  );
  expect(skipped[1]).toBe("ずれ 1 件");
});

// 文字列と YAML のキーの点検にも、id: のリンク先の設定を適用する（正常系（文字列と YAML のキーの map の id: のリンク先を警告にする））
test("test_normal_when_text_map_id_link_warned", async () => {
  // 準備
  const dir = await createTempDir();
  await runCli({ args: ["init", dir], cwd: dir });
  const base = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  const body = mapLines({
    mermaid: ["flowchart LR", "  A[仕様]", '  click A "id:SC-1"'],
  });
  const records = [
    "items:",
    "  - body: |",
    ...body.map((line) => (line === "" ? "" : `      ${line}`)),
    "",
  ].join("\n");
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": `${base}${ID_LINKS_WARN}`,
      "records.yaml": records,
    },
  });
  const checkBoth = () =>
    Promise.all([
      runCli({ args: ["check", "--text", body.join("\n")], cwd: dir }),
      runCli({
        args: ["check", "--file", "records.yaml", "--key", "items[0].body"],
        cwd: dir,
      }),
    ]);
  // 実行
  const warned = await checkBoth();
  await writeFiles({ root: dir, files: { "mdmark.config.yaml": base } });
  const skipped = await checkBoth();
  // 検証
  for (const { code, stdout } of warned) {
    expect(code).toBe(1);
    const lines = linesOf(stdout);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/: map_invalid_value: .*A.*id:SC-1/);
    expect(lines[1]).toBe("ずれ 1 件");
  }
  for (const { code, stdout } of skipped) {
    expect(code).toBe(0);
    expect(linesOf(stdout)).toEqual(["ずれ 0 件"]);
  }
  await expect(readFile(join(dir, "records.yaml"), "utf8")).resolves.toBe(
    records,
  );
});

// id: のリンク先の設定の誤りを schema のずれにし、既定の skip で点検する（正常系（map の id: のリンク先の点検の設定に誤りがある））
test.each([
  {
    config: ID_LINKS_WARN.replace("mode: warn", "mode: error"),
    where: "check.map.idLinks.mode",
  },
  { config: "check:\n  map: warn\n", where: "check.map" },
  { config: "check:\n  map:\n    idLinks: warn\n", where: "check.map.idLinks" },
])(
  "test_normal_when_map_id_link_mode_invalid[$where]",
  async ({ config, where }) => {
    // 準備
    const dir = await createMapDir({ a: ID_LINK_LINES, config });
    // 実行
    const result = await runCli({ args: ["check"], cwd: dir });
    // 検証
    expect(result.code).toBe(1);
    const lines = linesOf(result.stdout);
    const schema = lines.filter((line) => line.includes(": schema: "));
    expect(schema).toHaveLength(1);
    expect(schema[0]).toContain(`mdmark.config.yaml:${where}: schema: `);
    for (const value of ["`skip`", "`warn`"]) {
      expect(schema[0]).toContain(value);
    }
    expect(result.stdout).not.toContain("id:SC-");
  },
);
