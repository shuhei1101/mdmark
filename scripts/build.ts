import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { build, type Metafile } from "esbuild";
import { execFileWithin } from "../src/cli/exec-file.ts";
import { releaseVersionOf } from "../src/cli/versions.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";
import {
  TimeoutError,
  type TimeoutLimit,
} from "../src/shared/timeout.logic.ts";
import { FEATURE_DEFINITIONS } from "../src/syntax-definitions.ts";
import { findBaselineViolations } from "./baseline.ts";
import {
  buildPlugin,
  listEmbeddedPackages,
  removePluginOutputs,
} from "./build-plugin.ts";
import {
  BROWSER_TARGETS,
  bundleDefines,
  CLI_EXTERNALS,
  listBundledPackages,
  NODE_BANNER,
  NODE_TARGET,
  postcssStubPlugin,
  readEmbeddedLicenseBlock,
  readLicenseBlock,
} from "./bundle.ts";
import { checkMigrations, versionTags } from "./migrations.ts";
import { SCRIPT_COMMAND_LIMIT } from "./spawn.ts";

// 埋めるバージョンが合うべき書式
const VERSION_PATTERN = /^v\d+\.\d+\.\d+$/;
// 配布ファイル 1 つの上限（非機能要件の 1024KB）
export const MAX_DIST_FILE_BYTES = 1024 * 1024;
// まとめた依存のライセンスを記載する、`dist/` と移行の手順のフォルダの中のファイル名
const LICENSES_FILE = "THIRD_PARTY_LICENSES.txt";
// サイズを検めない配布ファイル（利用側のページが jsDelivr から読み込まない出力）
const UNSIZED_OUTPUTS = ["dist/cli.js", "dist/viewer.js", "dist/viewer.css"];
// 今の書き方のマーカーを書き換える移行の手順のスクリプトと、そのフォルダにまとめる書き換えの処理のファイル名
const LEGACY_MIGRATION_SCRIPT = "marker-json.mjs";
const LEGACY_MARKS_FILE = "legacy-marks.js";
// 廃止した図の範囲を書き換える移行の手順のスクリプトと、そのフォルダにまとめる書き換えの処理と拡張の読み込みのファイル名
const RETIRED_MIGRATION_SCRIPTS = ["retired-diagrams.mjs", "retired-er.mjs"];
const RETIRED_DIAGRAMS_FILE = "retired-diagrams.js";
// 廃止した図の書き換えの処理と拡張の読み込みを re-export する入口
const RETIRED_DIAGRAMS_ENTRY = [
  'export { convertRetiredDiagrams, convertRetiredEr } from "./src/map/convert.ts";',
  'export { loadExtensionDirectives } from "./src/cli/check.ts";',
  'export { loadConfig } from "./src/cli/config.ts";',
].join("\n");
// バージョンを指定する引数の名前
const VERSION_OPTION = "--version";
// develop のビルドとしてビルドメタデータを添える引数の名前
const DEVELOP_OPTION = "--develop";
// 型定義を記載する tsc の設定
const DECLARATION_TSCONFIG = "tsconfig.dist.json";

/** バージョンの書式が違うときに投げる */
export class VersionFormatError extends Error {}

/** ビルドした作業ツリーの HEAD の短縮 SHA を返却する。参照できなければ投げ、時間切れは `TimeoutError` のまま投げる */
const headShortSha = async ({
  root,
  limit,
}: {
  root: string;
  limit: TimeoutLimit;
}): Promise<string> => {
  try {
    const { stdout } = await execFileWithin({
      file: "git",
      args: ["rev-parse", "--short=7", "HEAD"],
      cwd: root,
      limit,
    });
    return stdout.trim();
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw error;
    }
    throw new Error(
      `--develop のビルドで HEAD の commit を参照できない: ${root}（git の作業ツリーでビルドする）`,
    );
  }
};

/** `--version` があればその値、無ければ `version.ini` の先頭行を返却し、書式を検査する。`--develop` があれば `+develop.{短縮 SHA}` を添える */
export const resolveVersion = async ({
  argv,
  root,
  limit = SCRIPT_COMMAND_LIMIT,
}: {
  argv: string[];
  root: string;
  /** `git rev-parse` の上限（単体テストで短くする） */
  limit?: TimeoutLimit;
}): Promise<string> => {
  const index = argv.indexOf(VERSION_OPTION);
  const version =
    index >= 0
      ? (argv[index + 1] ?? "")
      : (
          readFileSync(join(root, "version.ini"), "utf8").split("\n")[0] ?? ""
        ).trim();
  if (!VERSION_PATTERN.test(version)) {
    throw new VersionFormatError(
      `バージョンの書式が違う: ${version}（v{MAJOR}.{MINOR}.{PATCH}）`,
    );
  }
  return argv.includes(DEVELOP_OPTION)
    ? `${version}+develop.${await headShortSha({ root, limit })}`
    : version;
};

/** まとめたパッケージと、その中に取り込まれたパッケージの名前・バージョン・ライセンス・ライセンスの本文を、名前の順に `outfile` に書き込む。複数の `metafile` で同じパッケージは 1 回だけ記載する */
export const writeThirdPartyLicenses = ({
  metafiles,
  root,
  outfile,
}: {
  /** まとめた esbuild の出力 */
  metafiles: Metafile[];
  /** 作業ツリーの場所 */
  root: string;
  /** 書き込むファイルの `root` からのパス */
  outfile: string;
}): void => {
  const bundled = new Set(metafiles.flatMap(listBundledPackages));
  const embedded = new Set(
    metafiles.flatMap((metafile) => listEmbeddedPackages({ metafile, root })),
  );
  const names = [...new Set([...bundled, ...embedded])].sort();
  const blocks = names.map((name) =>
    bundled.has(name)
      ? readLicenseBlock({ root, name })
      : readEmbeddedLicenseBlock({ root, name }),
  );
  writeFileSync(join(root, outfile), blocks.join("\n\n"));
};

/** 作業ツリーの `tsc` を実行し、`src/index.ts` から辿れる型定義を `dist/` に書き込む。`tsc` が失敗したら、その出力を含む例外を投げ、時間切れは `TimeoutError` のまま投げる */
export const emitDeclarations = async ({
  root,
  limit = SCRIPT_COMMAND_LIMIT,
}: {
  root: string;
  /** `tsc` の上限（単体テストで短くする） */
  limit?: TimeoutLimit;
}): Promise<void> => {
  try {
    await execFileWithin({
      file: join(root, "node_modules", ".bin", "tsc"),
      args: ["--project", DECLARATION_TSCONFIG],
      cwd: root,
      limit,
    });
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw error;
    }
    const stdout: unknown = isRecord(error) ? error["stdout"] : undefined;
    const stderr: unknown = isRecord(error) ? error["stderr"] : undefined;
    throw new Error(
      `tsc が失敗した:\n${typeof stdout === "string" ? stdout : ""}${typeof stderr === "string" ? stderr : ""}`,
    );
  }
};

/** ビュー・コメント・map の部品のモジュール `src/views/index.ts`・`src/comments/index.ts`・`src/map/index.ts` を `dist/view.js`・`dist/comments.js`・`dist/map.js` にまとめる。使用する関数はそれぞれのファイルにまとめ、`dist/index.js` は読み込まない。ソースが無ければ何も書き込まない */
const buildParts = async ({
  version,
  root,
}: {
  version: string;
  root: string;
}): Promise<Record<string, number>> => {
  const entryPoints = [
    { in: "src/views/index.ts", out: "view" },
    { in: "src/comments/index.ts", out: "comments" },
    { in: "src/map/index.ts", out: "map" },
  ].filter((entry) => existsSync(join(root, entry.in)));
  if (entryPoints.length === 0) {
    return {};
  }
  const result = await build({
    absWorkingDir: root,
    entryPoints,
    outdir: "dist",
    bundle: true,
    format: "esm",
    minify: true,
    target: BROWSER_TARGETS,
    plugins: [postcssStubPlugin],
    define: bundleDefines(version),
    metafile: true,
    logLevel: "silent",
  });
  return Object.fromEntries(
    Object.entries(result.metafile.outputs).map(([path, output]) => [
      path,
      output.bytes,
    ]),
  );
};

/** 書き出した HTML の起動の処理 `src/viewer/index.ts` と `src/viewer/viewer.css` を `dist/viewer.js` と `dist/viewer.css` にまとめる。ソースが無ければ何も書き込まない */
const buildViewer = async ({
  version,
  root,
}: {
  version: string;
  root: string;
}): Promise<Record<string, number>> => {
  const entryPoints = [
    { in: "src/viewer/index.ts", out: "viewer" },
    { in: "src/viewer/viewer.css", out: "viewer" },
  ].filter((entry) => existsSync(join(root, entry.in)));
  if (entryPoints.length === 0) {
    return {};
  }
  const result = await build({
    absWorkingDir: root,
    entryPoints,
    outdir: "dist",
    bundle: true,
    format: "esm",
    minify: true,
    target: BROWSER_TARGETS,
    plugins: [postcssStubPlugin],
    define: bundleDefines(version),
    metafile: true,
    logLevel: "silent",
  });
  return Object.fromEntries(
    Object.entries(result.metafile.outputs).map(([path, output]) => [
      path,
      output.bytes,
    ]),
  );
};

/** CLI の `src/cli/main.ts` を Node で動く `dist/cli.js` にまとめる（`yaml` と `esbuild` はまとめない）。出力のパスとバイト数と、ライセンスを記載するための esbuild の出力を返却する。ソースが無ければ何も書き込まず、出力を持たない */
const buildCli = async ({
  version,
  root,
}: {
  version: string;
  root: string;
}): Promise<{ outputs: Record<string, number>; metafile?: Metafile }> => {
  if (!existsSync(join(root, "src", "cli", "main.ts"))) {
    return { outputs: {} };
  }
  const result = await build({
    absWorkingDir: root,
    entryPoints: [{ in: "src/cli/main.ts", out: "cli" }],
    outdir: "dist",
    bundle: true,
    format: "esm",
    platform: "node",
    target: NODE_TARGET,
    banner: { js: NODE_BANNER },
    // `postcssStubPlugin` は使用しない。SVG の書き出しが、CSS を図に該当する規則に絞る処理で postcss を呼ぶ
    external: CLI_EXTERNALS,
    define: bundleDefines(version),
    metafile: true,
    logLevel: "silent",
  });
  // `npx` や `node_modules/.bin` から入口として実行できるようにする
  chmodSync(join(root, "dist", "cli.js"), 0o755);
  return {
    outputs: Object.fromEntries(
      Object.entries(result.metafile.outputs).map(([path, output]) => [
        path,
        output.bytes,
      ]),
    ),
    metafile: result.metafile,
  };
};

/** `migrations/` の直下のフォルダのうち、`scripts` のどれかを持ち、フォルダの名前が `versionTags` のタグに無い（出していないバージョンの）フォルダを、`migrations/{名前}` のパスで名前の順に返却する */
export const unreleasedMigrationFolders = async ({
  root,
  scripts,
}: {
  root: string;
  scripts: readonly string[];
}): Promise<string[]> => {
  const migrations = join(root, "migrations");
  const released = new Set(await versionTags({ root }));
  return readdirSync(migrations, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !released.has(entry.name) &&
        scripts.some((script) =>
          existsSync(join(migrations, entry.name, script)),
        ),
    )
    .map((entry) => `migrations/${entry.name}`)
    .sort();
};

/** `src/render/legacy-marks.ts` を、依存を含めて Node で動く 1 つのファイルにまとめ、`unreleasedMigrationFolders` が返却する `marker-json.mjs` を持つ出していないバージョンのフォルダごとに `legacy-marks.js` として書き込み、まとめた依存のライセンスを同じフォルダの `LICENSES_FILE` に書き込み、書き込んだ `legacy-marks.js` のパスを返却する。ソースが無ければ何も書き込まない（今の書き方を読む処理を消した後も、書き込み済みのファイルで移行の手順が動く） */
export const buildLegacyMarks = async ({
  version,
  root,
}: {
  version: string;
  root: string;
}): Promise<string[]> => {
  const migrations = join(root, "migrations");
  if (
    !existsSync(join(root, "src", "render", "legacy-marks.ts")) ||
    !existsSync(migrations)
  ) {
    return [];
  }
  const folders = await unreleasedMigrationFolders({
    root,
    scripts: [LEGACY_MIGRATION_SCRIPT],
  });
  for (const folder of folders) {
    const result = await build({
      absWorkingDir: root,
      entryPoints: ["src/render/legacy-marks.ts"],
      outfile: `${folder}/${LEGACY_MARKS_FILE}`,
      bundle: true,
      minify: true,
      format: "esm",
      platform: "node",
      target: NODE_TARGET,
      plugins: [postcssStubPlugin],
      define: bundleDefines(version),
      metafile: true,
      logLevel: "silent",
    });
    writeThirdPartyLicenses({
      metafiles: [result.metafile],
      root,
      outfile: `${folder}/${LICENSES_FILE}`,
    });
  }
  return folders.map((folder) => `${folder}/${LEGACY_MARKS_FILE}`);
};

/** `src/map/convert.ts` の `convertRetiredDiagrams`・`convertRetiredEr` と、拡張の `directive` と設定を読み込む `loadExtensionDirectives`・`loadConfig` を、Node で動く 1 つのファイルにまとめ、`unreleasedMigrationFolders` が返却する `retired-diagrams.mjs` か `retired-er.mjs` を持つ出していないバージョンのフォルダごとに `retired-diagrams.js` として書き込み、まとめた依存のライセンスを同じフォルダの `LICENSES_FILE` に書き込み、書き込んだ `retired-diagrams.js` のパスを返却する。ソースが無ければ何も書き込まない（廃止の前の定義を読む処理を消した後も、書き込み済みのファイルで移行の手順が動く） */
export const buildRetiredDiagrams = async ({
  version,
  root,
}: {
  version: string;
  root: string;
}): Promise<string[]> => {
  const migrations = join(root, "migrations");
  if (
    !existsSync(join(root, "src", "map", "convert.ts")) ||
    !existsSync(migrations)
  ) {
    return [];
  }
  const folders = await unreleasedMigrationFolders({
    root,
    scripts: RETIRED_MIGRATION_SCRIPTS,
  });
  for (const folder of folders) {
    const result = await build({
      absWorkingDir: root,
      stdin: {
        contents: RETIRED_DIAGRAMS_ENTRY,
        resolveDir: root,
        sourcefile: "retired-diagrams-entry.ts",
        loader: "ts",
      },
      outfile: `${folder}/${RETIRED_DIAGRAMS_FILE}`,
      bundle: true,
      minify: true,
      format: "esm",
      platform: "node",
      target: NODE_TARGET,
      plugins: [postcssStubPlugin],
      define: bundleDefines(version),
      external: CLI_EXTERNALS,
      metafile: true,
      logLevel: "silent",
    });
    // 同じフォルダに今の書き方のマーカーの書き換えの処理もあれば、そのライセンスと合わせて記載する
    const legacy =
      existsSync(join(root, folder, LEGACY_MIGRATION_SCRIPT)) &&
      existsSync(join(root, "src", "render", "legacy-marks.ts"))
        ? await build({
            absWorkingDir: root,
            entryPoints: ["src/render/legacy-marks.ts"],
            bundle: true,
            write: false,
            format: "esm",
            platform: "node",
            target: NODE_TARGET,
            plugins: [postcssStubPlugin],
            define: bundleDefines(version),
            metafile: true,
            logLevel: "silent",
          })
        : undefined;
    writeThirdPartyLicenses({
      metafiles: [result.metafile, ...(legacy ? [legacy.metafile] : [])],
      root,
      outfile: `${folder}/${LICENSES_FILE}`,
    });
  }
  return folders.map((folder) => `${folder}/${RETIRED_DIAGRAMS_FILE}`);
};

/** esbuild で `src/index.ts` と `src/index.css` を、バージョンを埋めた `dist/` にまとめ、型定義を書き込み、配布物と CLI にまとめた依存のライセンスを書き込む */
export const buildDist = async ({
  version,
  root,
}: {
  version: string;
  root: string;
}): Promise<Record<string, number>> => {
  const result = await build({
    absWorkingDir: root,
    // ブラウザの配布物に入るファイルからは、ファイルの読み書き・YAML・esbuild を使用しない
    entryPoints: ["src/index.ts", "src/index.css"],
    outdir: "dist",
    bundle: true,
    format: "esm",
    minify: true,
    target: BROWSER_TARGETS,
    plugins: [postcssStubPlugin],
    define: bundleDefines(version),
    banner: { css: `:root{--mdmark-version:"${version}"}` },
    metafile: true,
    // 失敗の理由は例外として返り、`main` が標準エラーに 1 回だけ出す
    logLevel: "silent",
  });
  await emitDeclarations({ root });
  const outputs = Object.fromEntries(
    Object.entries(result.metafile.outputs).map(([path, output]) => [
      path,
      output.bytes,
    ]),
  );
  Object.assign(outputs, await buildParts({ version, root }));
  Object.assign(outputs, await buildViewer({ version, root }));
  const cli = await buildCli({ version, root });
  Object.assign(outputs, cli.outputs);
  await buildLegacyMarks({ version, root });
  await buildRetiredDiagrams({ version, root });
  writeThirdPartyLicenses({
    metafiles: [result.metafile, ...(cli.metafile ? [cli.metafile] : [])],
    root,
    outfile: `dist/${LICENSES_FILE}`,
  });
  outputs[`dist/${LICENSES_FILE}`] = statSync(
    join(root, "dist", LICENSES_FILE),
  ).size;
  return outputs;
};

/** 出力ファイルのうち `UNSIZED_OUTPUTS` に無く上限を超えたものを返却する */
export const findTooLargeOutputs = ({
  outputs,
  maxBytes,
}: {
  outputs: Record<string, number>;
  maxBytes: number;
}): Array<{ path: string; bytes: number }> => {
  return Object.entries(outputs)
    .filter(
      ([path, bytes]) => !UNSIZED_OUTPUTS.includes(path) && bytes > maxBytes,
    )
    .map(([path, bytes]) => ({ path, bytes }));
};

/** 問題を標準エラーへ 1 行ずつ出し、問題が無ければ `true` を返却する */
const reportProblems = (problems: string[]): boolean => {
  for (const problem of problems) {
    console.error(problem);
  }
  return problems.length === 0;
};

/** `dist/` を書き込んでサイズと対応ブラウザの下限を検査し、プラグインをビルドする。どれかで問題があれば `false` を返却する */
const buildAndCheck = async ({
  version,
  root,
  maxBytes,
}: {
  version: string;
  root: string;
  maxBytes: number;
}): Promise<boolean> => {
  const outputs = await buildDist({ version, root });
  const tooLarge = findTooLargeOutputs({ outputs, maxBytes });
  const sized = reportProblems(
    tooLarge.map(
      ({ path, bytes }) =>
        `配布ファイルが上限 ${String(maxBytes)} バイトを超えた: ${path} ${String(bytes)} バイト`,
    ),
  );
  // 配布ファイルのサイズが上限内のときだけ、下限のブラウザに無い API を確認する
  if (!sized) {
    return false;
  }
  const violations = await findBaselineViolations({ root, version });
  const supported = reportProblems(
    violations.map(
      ({ file, line, column, message }) =>
        `${file}:${String(line)}:${String(column)} ${message}`,
    ),
  );
  if (!supported) {
    return false;
  }
  return reportProblems(await buildPlugin({ version, root }));
};

/** 設定の JSON Schema の `features` の機能ごとの説明と既定を、機能の定義の並びで置き換える。書き換えたら `true`、中身が変わらないか Schema が無いときは `false` */
export const writeConfigFeatures = (root: string): boolean => {
  const path = join(root, "schemas", "mdmark.config.schema.json");
  if (!existsSync(path)) {
    return false;
  }
  const before = readFileSync(path, "utf8");
  const schema: unknown = JSON.parse(before);
  const properties = isRecord(schema) ? schema["properties"] : undefined;
  const features = isRecord(properties) ? properties["features"] : undefined;
  if (!isRecord(features)) {
    throw new Error(`${path} に properties.features がありません`);
  }
  const definitions = Object.entries(FEATURE_DEFINITIONS);
  features["properties"] = Object.fromEntries(
    definitions.map(([name, definition]) => [
      name,
      { type: "boolean", description: definition.description },
    ]),
  );
  features["default"] = Object.fromEntries(
    definitions.map(([name, definition]) => [name, definition.default]),
  );
  const after = `${JSON.stringify(schema, null, 2)}\n`;
  if (after === before) {
    return false;
  }
  writeFileSync(path, after);
  return true;
};

/** 前回の `dist/` とプラグインの生成物を削除してから、バージョンを決めて検査し、設定の JSON Schema の `features` を機能の定義から書き込み、移行の手順を点検し、`dist/` を書き込んでサイズと対応ブラウザの下限を検査し、プラグインをビルドし、終了コードを返却する */
export const main = async ({
  argv,
  options = {
    root: process.cwd(),
    maxBytes: MAX_DIST_FILE_BYTES,
  },
}: {
  argv: string[];
  options?: {
    root: string;
    maxBytes: number;
  };
}): Promise<0 | 1> => {
  const { root, maxBytes } = options;
  const distDir = join(root, "dist");
  // 失敗したときに前回の配布物が残らないよう、最初に削除する
  rmSync(distDir, { recursive: true, force: true });
  removePluginOutputs(root);
  try {
    const version = await resolveVersion({ argv, root });
    writeConfigFeatures(root);
    // 移行の手順の配置漏れは、配布物を書き込む前に止める
    const migrated = reportProblems(
      await checkMigrations({ root, version: releaseVersionOf(version) }),
    );
    if (migrated && (await buildAndCheck({ version, root, maxBytes }))) {
      return 0;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
  }
  rmSync(distDir, { recursive: true, force: true });
  removePluginOutputs(root);
  return 1;
};

// `node scripts/build.ts` で入口として実行されたときだけ実行する
if (import.meta.main) {
  process.exitCode = await main({ argv: process.argv.slice(2) });
}
