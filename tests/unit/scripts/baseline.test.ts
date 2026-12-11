import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Linter, type SourceCode } from "eslint";
import { afterEach, beforeAll, expect, test } from "vitest";

// 対応ブラウザの下限を確認するスクリプトの読み込みを待つ上限（ミリ秒）。
// test:unit 全件で、読み込みを負った最初のテストの所要時間の最大は 34.7 秒。
// 34.7 秒 × 1.5 = 52.1 秒を 10 秒単位で切り上げて 60 秒にした
const BASELINE_LOAD_TIMEOUT_MS = 60_000;

/** 対応ブラウザの下限を確認するスクリプトを読み込む */
const importBaseline = () => import("../../../scripts/baseline.ts");

let baseline: Awaited<ReturnType<typeof importBaseline>> | undefined;

// 読み込みの時間を各テストの待ちに含めないよう、ファイルの最初に 1 回だけ読み込む
beforeAll(async () => {
  baseline = await importBaseline();
}, BASELINE_LOAD_TIMEOUT_MS);

/** beforeAll で読み込んだスクリプトを返却する */
const loadBaseline = async () => {
  if (baseline === undefined) {
    throw new Error("scripts/baseline.ts を読み込めていません");
  }
  return baseline;
};

// 位置を確認する API の名前
const API = "Intl.Segmenter";

const createdRoots: string[] = [];

/** 与えたコードを ESLint で解析し、その `SourceCode` を返却する */
const createSourceCode = (code: string): SourceCode => {
  const linter = new Linter({ configType: "flat" });
  linter.verify(
    code,
    [{ languageOptions: { ecmaVersion: "latest", sourceType: "module" } }],
    "input.js",
  );
  return linter.getSourceCode();
};

/** コードの中の `needle` の `occurrence` 番目（1 始まり）の先頭の位置を、行と列（どちらも 1 始まり）で返却する */
const positionOf = ({
  code,
  needle,
  occurrence = 1,
}: {
  code: string;
  needle: string;
  occurrence?: number;
}): { line: number; column: number } => {
  let index = -1;
  for (let count = 0; count < occurrence; count += 1) {
    index = code.indexOf(needle, index + 1);
  }
  const before = code.slice(0, index).split("\n");
  return { line: before.length, column: (before.at(-1) ?? "").length + 1 };
};

/** 一時フォルダに `files` を配置し、作業ツリーの node_modules へのリンクを張って、そのパスを返却する */
const createRoot = async (files: Record<string, string>): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "mdmark-baseline-"));
  createdRoots.push(root);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  await symlink(
    join(process.cwd(), "node_modules"),
    join(root, "node_modules"),
    "dir",
  );
  return root;
};

afterEach(async () => {
  await Promise.all(
    createdRoots
      .splice(0)
      .map((root) => rm(root, { recursive: true, force: true })),
  );
});

// 名前とバージョンの間に空白を入れる（正常系）
test("test_to_browserslist", async () => {
  // 準備
  const { toBrowserslist } = await loadBaseline();
  // 実行
  const queries = toBrowserslist(["chrome99", "firefox98", "safari16.4"]);
  // 検証
  expect(queries).toEqual(["chrome 99", "firefox 98", "safari 16.4"]);
});

// バージョンの無い target を拒む（異常系）
test("test_to_browserslist_when_format_invalid", async () => {
  // 準備
  const { toBrowserslist } = await loadBaseline();
  // 実行・検証
  expect(() => toBrowserslist(["chrome"])).toThrow(/chrome/);
});

// 同じ API の typeof の if のブロックの中は真（正常系）
test("test_is_guarded_by_typeof", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = [
    'if (typeof Intl.Segmenter !== "undefined") {',
    '  new Intl.Segmenter("ja");',
    "}",
    "",
  ].join("\n");
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: "new" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(true);
});

// else のブロックの中も真（正常系）
test("test_is_guarded_by_typeof_when_else_block", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = [
    'if (typeof Intl.Segmenter === "undefined") {',
    "  f();",
    "} else {",
    '  new Intl.Segmenter("ja");',
    "}",
    "",
  ].join("\n");
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: "new" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(true);
});

// 条件の typeof の式の中の参照も真（正常系）
test("test_is_guarded_by_typeof_when_in_test", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = 'if (typeof Intl.Segmenter !== "undefined") {}\n';
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: API }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(true);
});

// 確認の if の直前の位置は偽。列を 0 始まりに修正せず参照すると 1 つ右の if の i を指して真になる（正常系）
test("test_is_guarded_by_typeof_when_just_before_if", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = 'Intl.Segmenter;if (typeof Intl.Segmenter !== "undefined") {}\n';
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: ";" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(false);
});

// 無関係な条件の if の中は偽（正常系）
test("test_is_guarded_by_typeof_when_unrelated_if", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = ["if (x > 1) {", '  new Intl.Segmenter("ja");', "}", ""].join(
    "\n",
  );
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: "new" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(false);
});

// 別の API の typeof の if の中は偽（正常系）
test("test_is_guarded_by_typeof_when_other_api", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = [
    'if (typeof Highlight !== "undefined") {',
    '  new Intl.Segmenter("ja");',
    "}",
    "",
  ].join("\n");
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: "new" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(false);
});

// 早期 return の後ろは偽（正常系）
test("test_is_guarded_by_typeof_when_early_return", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code = [
    "function f() {",
    '  if (typeof Intl.Segmenter === "undefined") {',
    "    return;",
    "  }",
    '  return new Intl.Segmenter("ja");',
    "}",
    "",
  ].join("\n");
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: "new" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(false);
});

// 三項演算子は偽（正常系）
test("test_is_guarded_by_typeof_when_ternary", async () => {
  // 準備
  const { isGuardedByTypeof } = await loadBaseline();
  const code =
    'typeof Intl.Segmenter === "undefined" ? undefined : new Intl.Segmenter("ja");\n';
  // 実行
  const guarded = isGuardedByTypeof({
    sourceCode: createSourceCode(code),
    ...positionOf({ code, needle: "new" }),
    api: API,
  });
  // 検証
  expect(guarded).toBe(false);
});

// 確認せずに使用する下限に無い API を返却し、同じ API の typeof の if の中は返却しない（正常系）
test("test_lint_bundle", async () => {
  // 準備
  const { lintBundle } = await loadBaseline();
  const code = [
    'new Intl.Segmenter("ja");',
    'if (typeof Intl.Segmenter !== "undefined") { new Intl.Segmenter("ja"); }',
    "",
  ].join("\n");
  // 実行
  const violations = lintBundle({ code, file: "dist/index.js" });
  // 検証
  expect(violations).toHaveLength(1);
  expect(violations[0]?.file).toBe("dist/index.js");
  expect(violations[0]?.line).toBe(1);
  expect(violations[0]?.api).toBe(API);
});

// 他のプラグインの規則を無効にするコメントは落とす（正常系）
test("test_lint_bundle_when_inline_config", async () => {
  // 準備
  const { lintBundle } = await loadBaseline();
  const code = [
    "// eslint-disable-next-line foo/bar",
    "export const a = 1;",
    "",
  ].join("\n");
  // 実行
  const violations = lintBundle({ code, file: "dist/index.js" });
  // 検証
  expect(violations).toEqual([]);
});

// 構文として読み込めない JS を拒む（異常系）
test("test_lint_bundle_when_parse_error", async () => {
  // 準備
  const { lintBundle } = await loadBaseline();
  // 実行・検証
  expect(() =>
    lintBundle({ code: "let let = 1;\n", file: "dist/index.js" }),
  ).toThrow(/dist\/index\.js[\s\S]*Parsing error/);
});

// 設定が該当しないファイル名を拒む（異常系）
test("test_lint_bundle_when_config_not_matched", async () => {
  // 準備
  const { lintBundle } = await loadBaseline();
  // 実行・検証
  expect(() =>
    lintBundle({ code: "export const a = 1;\n", file: "dist/index.ts" }),
  ).toThrow(/dist\/index\.ts[\s\S]*No matching configuration/);
});

// 下限に無い API を使用しなければ空を返却する（正常系）
test("test_find_baseline_violations", async () => {
  // 準備
  const { findBaselineViolations } = await loadBaseline();
  const root = await createRoot({ "src/index.ts": "export const a = 1;\n" });
  // 実行
  const violations = await findBaselineViolations({ root, version: "v0.0.0" });
  // 検証
  expect(violations).toEqual([]);
});

// 確認せずに使用する下限に無い API を返却する（正常系）
test("test_find_baseline_violations_when_api_unguarded", async () => {
  // 準備
  const { findBaselineViolations } = await loadBaseline();
  const root = await createRoot({
    "src/index.ts": 'new Intl.Segmenter("ja");\nexport const a = 1;\n',
  });
  // 実行
  const violations = await findBaselineViolations({ root, version: "v0.0.0" });
  // 検証
  expect(violations).toHaveLength(1);
  expect(violations[0]?.file).toBe("dist/index.js");
  expect(violations[0]?.api).toBe(API);
  expect(violations[0]?.message).toContain("Firefox 98");
});

// 同じ API の typeof の if の中で使用すれば返却しない（正常系）
test("test_find_baseline_violations_when_api_guarded", async () => {
  // 準備
  const { findBaselineViolations } = await loadBaseline();
  const root = await createRoot({
    "src/index.ts": [
      'if (typeof Intl.Segmenter !== "undefined") {',
      '  new Intl.Segmenter("ja");',
      "}",
      "export const a = 1;",
      "",
    ].join("\n"),
  });
  // 実行
  const violations = await findBaselineViolations({ root, version: "v0.0.0" });
  // 検証
  expect(violations).toEqual([]);
});

// 無関係な条件の if の中の使用も返却する（正常系）
test("test_find_baseline_violations_when_unrelated_if", async () => {
  // 準備
  const { findBaselineViolations } = await loadBaseline();
  const root = await createRoot({
    "src/index.ts": [
      "export function f(x: number) {",
      "  if (x > 1) {",
      '    return new Intl.Segmenter("ja");',
      "  }",
      "}",
      "",
    ].join("\n"),
  });
  // 実行
  const violations = await findBaselineViolations({ root, version: "v0.0.0" });
  // 検証
  expect(violations).toHaveLength(1);
  expect(violations[0]?.api).toBe(API);
});

// 作業ツリーに無い入口は飛ばす（正常系）
test("test_find_baseline_violations_when_entry_missing", async () => {
  // 準備
  const { findBaselineViolations } = await loadBaseline();
  const root = await createRoot({ "src/index.ts": "export const a = 1;\n" });
  // 実行・検証
  await expect(
    findBaselineViolations({ root, version: "v0.0.0" }),
  ).resolves.toEqual([]);
});
