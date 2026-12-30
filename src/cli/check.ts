import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { build } from "esbuild";
import type { Token } from "markdown-it";
import MarkdownIt from "markdown-it";
import { bundleModule, createFetchText } from "../bundle-module.ts";
import {
  COMPARE_TEXT_COUNT,
  splitCompareTexts,
} from "../compare/compare.syntax.ts";
import {
  COLOR_SCHEMES,
  COLOR_THEMES,
  MARK_NAME_PATTERN,
  type ResolvedConfig,
  resolveConfig,
} from "../config.ts";
import { displayConfigPath, relativizeConfigPaths } from "../config-files.ts";
import { definitionWarning, readDefinition } from "../diagram/definition.ts";
import {
  findDiagramBlocks,
  isRetiredDiagram,
  retiredDiagramMessage,
} from "../diagram/diagram.syntax.ts";
import type { MdmarkAliasProblem } from "../knowledge/aliases.ts";
import { checkIndex, type MdmarkIndexIssue } from "../knowledge/check.ts";
import {
  isMarkMarkdown,
  MARK_MARKDOWN_SUFFIX,
  normalizePath,
} from "../knowledge/paths.ts";
import { checkMapConfig, collectMapProblems } from "../map/check.ts";
import type { MapIdLinks } from "../map/flowchart.ts";
import { lucideIconNames } from "../map/lucide-names.ts";
import { PACKET_FILLS, PACKET_PALETTES } from "../map/packet.ts";
import type { MapProblem } from "../map/spec.ts";
import type { MapRangeSource } from "../map/structure.ts";
import { renderDocument } from "../render/index.ts";
import { readMarkArgs } from "../render/mark-options.ts";
import { markOptionNotes, validateMarkOptions } from "../render/mark-schema.ts";
import {
  FEATURES_MARK,
  MARK_PATTERN,
  PAGE_MARK,
  SYNTAX_MARKS,
} from "../render/marks.ts";
import { findMarks, findMarkTexts } from "../render/parser.ts";
import { COLOR_NAMES } from "../shared/colors.logic.ts";
import { isRecord, oneOf } from "../shared/narrow.logic.ts";
import { configLimit } from "../shared/timeout.logic.ts";
import { loadAliases } from "./aliases.ts";
import { checkMissingFiles } from "./assets.ts";
import {
  type CliConfig,
  findConfigFile,
  type LoadedConfig,
  readLayeredConfig,
} from "./config.ts";
import {
  collectBuildDocuments,
  readFrontmatterValues,
  readIndexWithDocuments,
} from "./documents.ts";
import { CliError, type CliIo } from "./errors.ts";
import { changedPathsSince } from "./git.ts";
import { collectIncludes, includeProblemMessage } from "./includes.ts";
import { formatCheckIssue } from "./issues.ts";
import { checkMarkdownSource } from "./markdown-check.ts";

/** `mdmark check` が出すずれ 1 件 */
export type CheckIssue = {
  /** ずれのあるファイル（設定ファイルのフォルダからの相対パス） */
  file: string;
  /** キーのパスか行。ファイル全体は空文字 */
  where: string;
  /** ずれの種類 */
  kind:
    | "schema"
    // 知らないテーマと配色の名前は、Schema で拒まずにずれとして返却する
    | "unknown_color_theme"
    | "unknown_color_scheme"
    | "no_documents"
    | "unknown_mark"
    | "missing_file"
    | "diagram_invalid"
    | "retired_diagram"
    | "syntax_warning"
    | "unknown_mark_arg"
    | "legacy_mark"
    | "mark_option_unapplied"
    | "mark_option_invalid"
    | "plain_md_with_marks"
    | "glossary_alias_row_missing"
    | "annotation_undefined"
    | "annotation_unused"
    | "annotation_duplicate"
    | "compare_text_count"
    | MapProblem["kind"]
    | "alias_no_files"
    | "alias_unreadable"
    | "include_target_missing"
    | "include_circular"
    | MdmarkAliasProblem["kind"]
    | MdmarkIndexIssue["kind"];
  /** 内容と修正方法の 1 文 */
  message: string;
};

/** ファイルが在るか */
const exists = async (path: string): Promise<boolean> => {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
};

/** OS の区切りを `/` にそろえる */
const toPosix = (path: string): string => {
  return path.split(sep).join("/");
};

/** フォルダが在るか */
const isDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
};

/** 文書が指すファイルのうち、文書のフォルダにも `assets.root` のフォルダにも無いものを集める */
const checkDocumentFiles = async (
  loaded: LoadedConfig,
): Promise<CheckIssue[]> => {
  const root = loaded.config.assets?.root;
  const assetsRoot =
    root !== undefined && (await isDirectory(resolve(loaded.dir, root)))
      ? resolve(loaded.dir, root)
      : undefined;
  const issues: CheckIssue[] = [];
  for (const doc of await collectCheckDocuments(loaded)) {
    issues.push(
      ...(await checkMissingFiles({
        markdown: doc.markdown,
        docFile: resolve(loaded.dir, doc.path),
        file: doc.path,
        assetsRoot,
      })),
    );
  }
  return issues;
};

/** 設定が指すファイル（`theme`・`extensions`・`assets.root`）が在るかを確認する */
const checkReferencedFiles = async ({
  loaded,
  file,
}: {
  loaded: LoadedConfig;
  file: string;
}): Promise<CheckIssue[]> => {
  const issues: CheckIssue[] = [];
  const { theme, extensions, assets } = loaded.config;
  if (
    assets?.root !== undefined &&
    !(await isDirectory(resolve(loaded.dir, assets.root)))
  ) {
    issues.push({
      file,
      where: "assets.root",
      kind: "schema",
      message: `\`assets.root\` のフォルダ \`${assets.root}\` が見つかりません。パスを修正するかフォルダを配置してください。`,
    });
  }
  if (theme !== undefined && !(await exists(resolve(loaded.dir, theme)))) {
    issues.push({
      file,
      where: "theme",
      kind: "schema",
      message: `\`theme\` の \`${theme}\` が見つかりません。パスを修正するか CSS を配置してください。`,
    });
  }
  for (const [position, path] of (extensions ?? []).entries()) {
    if (!(await exists(resolve(loaded.dir, path)))) {
      issues.push({
        file,
        where: `extensions[${String(position)}]`,
        kind: "schema",
        message: `\`extensions[${String(position)}]\` の \`${path}\` が見つかりません。パスを修正するか拡張を配置してください。`,
      });
    }
  }
  return issues;
};

/** `build` の対象の文書が 0 件でないことと、`build.glossary`・`build.entry` がまとめる文書に該当することを確認する */
const checkBuild = async ({
  loaded,
  file,
}: {
  loaded: LoadedConfig;
  file: string;
}): Promise<{ schema: CheckIssue[]; noDocuments: CheckIssue[] }> => {
  const build = loaded.config.build;
  if (!build) {
    return { schema: [], noDocuments: [] };
  }
  const paths = await collectBuildDocuments({ dir: loaded.dir, build });
  const included = new Set(paths);
  const schema: CheckIssue[] = [];
  for (const [position, path] of (build.glossary ?? []).entries()) {
    if (!included.has(normalizePath(path))) {
      schema.push({
        file,
        where: `build.glossary[${String(position)}]`,
        kind: "schema",
        message: `\`build.glossary[${String(position)}]\` の \`${path}\` がまとめる文書に該当しません。\`build.include\` に該当する文書のパスにしてください。`,
      });
    }
  }
  if (build.entry !== undefined && !included.has(normalizePath(build.entry))) {
    schema.push({
      file,
      where: "build.entry",
      kind: "schema",
      message: `\`build.entry\` の \`${build.entry}\` がまとめる文書に該当しません。\`build.include\` に該当する文書のパスにしてください。`,
    });
  }
  const noDocuments: CheckIssue[] =
    paths.length === 0
      ? [
          {
            file,
            where: "build.include",
            kind: "no_documents",
            message:
              "`build.include` に該当する文書がありません。`build.include` を修正してください。",
          },
        ]
      : [];
  return { schema, noDocuments };
};

/** 索引と文書のずれ（`checkIndex`）を、設定ファイルのフォルダからの相対パスのずれにして返却する。索引を読み込めないときは索引を指す `schema` のずれにする */
const checkIndexFile = async ({
  loaded,
  base,
}: {
  loaded: LoadedConfig;
  base: string | undefined;
}): Promise<CheckIssue[]> => {
  if (loaded.config.index === undefined) {
    return [];
  }
  let read: Awaited<ReturnType<typeof readIndexWithDocuments>>;
  try {
    read = await readIndexWithDocuments(loaded);
  } catch (error) {
    if (!(error instanceof CliError)) {
      throw error;
    }
    return [
      {
        file: toPosix(loaded.config.index),
        where: "",
        kind: "schema",
        message: error.message,
      },
    ];
  }
  if (!read) {
    return [];
  }
  const indexDirFromConfig = toPosix(relative(loaded.dir, read.indexDir));
  // 比べる基準を指定したときだけ、基準から変わった文書を `change_together` の修正漏れの検査に指定する
  const changedPaths =
    base === undefined
      ? undefined
      : await changedPathsSince({
          cwd: loaded.dir,
          base,
          indexDir: read.indexDir,
          limit: configLimit({ config: loaded.config, name: "commandSec" }),
        });
  return checkIndex({
    index: read.raw,
    documents: read.documents,
    indexFile: read.indexFile,
    frontmatter: readFrontmatterValues(read.documents),
    ...(changedPaths !== undefined && { changedPaths }),
  }).map((issue) => ({
    ...issue,
    // 索引のずれは設定ファイルのフォルダからの相対パスで出ているので、文書のずれだけ索引のフォルダの分を追加する
    file:
      issue.file === read.indexFile || indexDirFromConfig === ""
        ? issue.file
        : join(indexDirFromConfig, issue.file).split(sep).join("/"),
  }));
};

/** まとめたコードを `data:` の URL にして `import()` し、モジュールの名前空間を返却する */
export const importBundledCode = async (code: string): Promise<unknown> => {
  const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  return import(url);
};

/** 拡張のモジュール 1 つをまとめて読み込み、既定の書き出しの `directive` を返却する。まとめられない・読み込めない・`directive` が無いときは、ずれの文言 */
const readExtensionDirective = async ({
  loaded,
  path,
  where,
  importCode,
}: {
  loaded: LoadedConfig;
  path: string;
  where: string;
  importCode: (code: string) => Promise<unknown>;
}): Promise<{ directive: string } | { message: string }> => {
  const bundled = await bundleModule({
    entry: path,
    baseDir: loaded.dir,
    deps: {
      fetchText: createFetchText(
        configLimit({ config: loaded.config, name: "moduleSec" }),
      ),
      build,
    },
  });
  if ("error" in bundled) {
    return {
      message: `\`${where}\` の \`${path}\` をまとめられません（${bundled.error}）。拡張のモジュールを修正してください。`,
    };
  }
  let module: unknown;
  try {
    module = await importCode(bundled.code);
  } catch (error) {
    const reason =
      error instanceof Error ? error.message.split("\n")[0] : String(error);
    return {
      message: `\`${where}\` の \`${path}\` を読み込めません（${String(reason)}）。モジュールの読み込みの時点でブラウザの API を使用する処理は、\`load\` の中へ移してください。`,
    };
  }
  const exported = isRecord(module) ? module["default"] : undefined;
  const directive = isRecord(exported) ? exported["directive"] : undefined;
  return typeof directive === "string" && MARK_NAME_PATTERN.test(directive)
    ? { directive }
    : {
        message: `\`${where}\` の \`${path}\` の既定の書き出しに \`directive\` がありません。英小文字で始まるマーカーの名前を \`directive\` に記載してください。`,
      };
};

/** 設定の `extensions` の拡張をまとめて Node で読み込み、既定の書き出しの `directive` を集める。まとめられない・読み込めない・`directive` がマーカーの名前でない拡張は `schema` のずれにする */
export const loadExtensionDirectives = async ({
  loaded,
  file,
  importCode = importBundledCode,
}: {
  loaded: LoadedConfig;
  file: string;
  importCode?: (code: string) => Promise<unknown>;
}): Promise<{ directives: Set<string>; issues: CheckIssue[] }> => {
  const directives = new Set<string>();
  const issues: CheckIssue[] = [];
  for (const [position, path] of (loaded.config.extensions ?? []).entries()) {
    const where = `extensions[${String(position)}]`;
    // 無いファイルは `checkReferencedFiles` のずれだけにする
    if (!(await exists(resolve(loaded.dir, path)))) {
      continue;
    }
    const read = await readExtensionDirective({
      loaded,
      path,
      where,
      importCode,
    });
    if ("directive" in read) {
      directives.add(read.directive);
    } else {
      issues.push({ file, where, kind: "schema", message: read.message });
    }
  }
  return { directives, issues };
};

/** 設定の `colorTheme` が選べるテーマの名前に無いときの、`unknown_color_theme` のずれを返却する */
const checkColorTheme = ({
  config,
  file,
}: {
  config: CliConfig;
  file: string;
}): CheckIssue[] => {
  const name = config.colorTheme;
  if (name === undefined || COLOR_THEMES.some((theme) => theme === name)) {
    return [];
  }
  return [
    {
      file,
      where: "colorTheme",
      kind: "unknown_color_theme",
      message: `不明なテーマ名 ${name} です。${COLOR_THEMES.join("・")} のいずれかに修正してください。`,
    },
  ];
};

/** 設定の `map` の値ごとに記載できる値（`schemas/mdmark.config.schema.json` と同じ） */
const MAP_ENUMS = {
  node_fit: ["height", "width"],
  shape: ["rounded", "rect", "pill", "double"],
  dash: ["solid", "dashed", "dotted", "dash-dot", "long-dash"],
  width: ["thin", "normal", "thick"],
  head: ["filled", "open", "none"],
  color: COLOR_NAMES,
  fill: PACKET_FILLS,
  palette: PACKET_PALETTES,
} as const;

/** 設定の `map` の `kinds`・`lines` の行の、値を決めたキーの場所と値と取れる値 */
const mapRowValues = (
  value: Record<string, unknown>,
): Array<{ where: string; item: unknown; allowed: readonly string[] }> => {
  const values: Array<{
    where: string;
    item: unknown;
    allowed: readonly string[];
  }> = [];
  for (const [group, keys] of [
    ["kinds", ["shape", "color"]],
    ["lines", ["dash", "width", "head", "color"]],
  ] as const) {
    const rows = value[group];
    if (!isRecord(rows)) continue;
    for (const [name, row] of Object.entries(rows)) {
      if (!isRecord(row)) continue;
      for (const key of keys)
        values.push({
          where: `map.${group}.${name}.${key}`,
          item: row[key],
          allowed: MAP_ENUMS[key],
        });
    }
  }
  return values;
};

/** 設定の `map` の値のうち、記載できる値に無いものを `schema` のずれにして返却する（描くときは既定にする） */
const checkMapValues = ({
  map,
  file,
}: {
  map: unknown;
  file: string;
}): CheckIssue[] => {
  const issues: CheckIssue[] = [];
  if (!isRecord(map)) return issues;
  const value = map;
  const check = ({
    where,
    item,
    allowed,
  }: {
    where: string;
    item: unknown;
    allowed: readonly string[];
  }) => {
    if (item === undefined || oneOf(allowed)(item)) return;
    issues.push({
      file,
      where,
      kind: "schema",
      message: `\`${where}\` は ${allowed.map((name) => `\`${name}\``).join("・")} のどれかで記載してください。`,
    });
  };
  check({
    where: "map.node_fit",
    item: value["node_fit"],
    allowed: MAP_ENUMS.node_fit,
  });
  if (
    value["url_state"] !== undefined &&
    typeof value["url_state"] !== "boolean"
  )
    issues.push({
      file,
      where: "map.url_state",
      kind: "schema",
      message: "`map.url_state` は `true` か `false` で記載してください。",
    });
  for (const { where, item, allowed } of mapRowValues(value)) {
    check({ where, item, allowed });
  }
  const packets = value["packets"];
  if (isRecord(packets)) {
    for (const key of ["fill", "palette"] as const) {
      check({
        where: `map.packets.${key}`,
        item: packets[key],
        allowed: MAP_ENUMS[key],
      });
    }
  }
  return issues;
};

/** 設定の `colorScheme` が記載できる値に無いときの、`unknown_color_scheme` のずれを返却する */
const checkColorScheme = ({
  config,
  file,
}: {
  config: CliConfig;
  file: string;
}): CheckIssue[] => {
  const value = config.colorScheme;
  if (value === undefined || COLOR_SCHEMES.some((scheme) => scheme === value)) {
    return [];
  }
  return [
    {
      file,
      where: "colorScheme",
      kind: "unknown_color_scheme",
      message: `不明な明暗 ${value} です。${COLOR_SCHEMES.join("・")} のいずれかに修正してください。`,
    },
  ];
};

/** 索引の点検に指定する文書と `build` の対象の文書を合わせ、設定ファイルのフォルダからの相対パスの順に、重なりを除いて読み込む */
export const collectCheckDocuments = async (
  loaded: LoadedConfig,
): Promise<Array<{ path: string; markdown: string }>> => {
  const documents = new Map<string, string>();
  try {
    const read = await readIndexWithDocuments(loaded);
    if (read) {
      const indexDirFromConfig = toPosix(relative(loaded.dir, read.indexDir));
      for (const [key, markdown] of Object.entries(read.documents)) {
        documents.set(toPosix(join(indexDirFromConfig, key)), markdown);
      }
    }
  } catch (error) {
    // 索引を読み込めないときのずれは `checkIndexFile` が出す
    if (!(error instanceof CliError)) {
      throw error;
    }
  }
  const build = loaded.config.build;
  if (build) {
    for (const path of await collectBuildDocuments({
      dir: loaded.dir,
      build,
    })) {
      if (!documents.has(path)) {
        documents.set(path, await readFile(resolve(loaded.dir, path), "utf8"));
      }
    }
  }
  return [...documents]
    .map(([path, markdown]) => ({ path, markdown }))
    .sort((...[a, b]) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
};

/** 記法のマーカー・`features`・設定の `libraries` に既定を適用した対応表・拡張の `directive` の名前を集める（`check.ignore` の名前は含まない） */
const knownMarkNames = ({
  config,
  directives,
}: {
  config: CliConfig;
  directives: Set<string>;
}): Set<string> => {
  return new Set([
    FEATURES_MARK,
    ...Object.keys(SYNTAX_MARKS),
    ...Object.keys(resolveConfig({ config }).libraries),
    ...directives,
  ]);
};

/** 記法・外部ライブラリ・拡張の `directive`・設定の `check.ignore` の、描画が参照するマーカーの名前を集める */
export const collectMarkNames = async (
  loaded: LoadedConfig,
): Promise<Set<string>> => {
  // 拡張の誤りは書き出しの警告が出すため、ずれは捨てる
  const { directives } = await loadExtensionDirectives({
    loaded,
    file: loaded.path,
  });
  return new Set([
    ...knownMarkNames({ config: loaded.config, directives }),
    PAGE_MARK,
    ...(loaded.config.check?.ignore ?? []),
  ]);
};

/** 文書ごとに取得したマーカーのうち、知っているマーカーに該当しないものを 1 つにつき 1 件の `unknown_mark` のずれにする */
export const checkUnknownMarks = ({
  documents,
  config,
  directives,
}: {
  documents: Array<{ path: string; markdown: string }>;
  config: CliConfig;
  directives: Set<string>;
}): CheckIssue[] => {
  const known = new Set([
    ...knownMarkNames({ config, directives }),
    ...(config.check?.ignore ?? []),
  ]);
  const issues: CheckIssue[] = [];
  for (const document of documents) {
    for (const mark of findMarks(document.markdown)) {
      if (!known.has(mark.name)) {
        issues.push({
          file: document.path,
          where: String(mark.line),
          kind: "unknown_mark",
          message: `マーカー \`${mark.name}\` は知らないマーカーで、描くときに取り除かれます。名前を修正するか、拡張・\`libraries\`・\`check.ignore\` に追加してください。`,
        });
      }
    }
  }
  return issues;
};

/** 純粋な `.md`（`.mark.md` で終わらない文書）ごとに、知っているマーカーがあれば最初のマーカーの行を指す `plain_md_with_marks` のずれを 1 件にする */
export const checkPlainMarkdown = ({
  documents,
  known,
}: {
  documents: Array<{ path: string; markdown: string }>;
  known: Set<string>;
}): CheckIssue[] => {
  const issues: CheckIssue[] = [];
  for (const document of documents) {
    if (isMarkMarkdown(document.path)) {
      continue;
    }
    const mark = findMarks(document.markdown).find((found) =>
      known.has(found.name),
    );
    if (mark === undefined) {
      continue;
    }
    const renamed = `${basename(document.path).replace(/\.md$/, "")}${MARK_MARKDOWN_SUFFIX}`;
    issues.push({
      file: document.path,
      where: String(mark.line),
      kind: "plain_md_with_marks",
      message: `記法を含む文書の拡張子が .md です。${renamed} に改名するか、拡張子の提案を止めるときは設定の check.suggestMarkExtension を false にしてください。`,
    });
  }
  return issues;
};

/** 検証しないマーカー（map の範囲は map の点検の種類で点検する） */
const UNCHECKED_MARKS = new Set(["map", "map-data"]);

/** 記載の警告の文から、行内のコードの `` ` `` を除く */
const plainOf = (text: string): string => text.replaceAll("`", "");

/** 点検するマーカーなら、mdmark のマーカーか、拡張のマーカーか（閉じ・点検しないマーカー・知らないマーカーは `undefined`） */
const markKind = ({
  mark,
  embedNames,
}: {
  mark: ReturnType<typeof findMarkTexts>[number];
  embedNames: Set<string>;
}): { own: boolean; isExtension: boolean } | undefined => {
  if (mark.closing || UNCHECKED_MARKS.has(mark.name)) {
    return undefined;
  }
  const own =
    mark.name === FEATURES_MARK ||
    mark.name === PAGE_MARK ||
    Object.hasOwn(SYNTAX_MARKS, mark.name);
  const isExtension = !own && embedNames.has(mark.name);
  return own || isExtension ? { own, isExtension } : undefined;
};

/** マーカー 1 つの引数のずれと注意（`mark` は `findMarkTexts` の 1 件）。点検しないマーカーは空 */
const markIssues = ({
  mark,
  embedNames,
}: {
  mark: ReturnType<typeof findMarkTexts>[number];
  embedNames: Set<string>;
}): Array<{ kind: CheckIssue["kind"]; message: string }> => {
  const checked = markKind({ mark, embedNames });
  if (checked === undefined) {
    return [];
  }
  const { own, isExtension } = checked;
  const args = readMarkArgs(mark.args);
  if (args.kind === "invalid") {
    return [
      {
        kind: "mark_option_invalid",
        message: plainOf(`${mark.raw}${args.message}`),
      },
    ];
  }
  const found: Array<{ kind: CheckIssue["kind"]; message: string }> = [];
  let options = args.kind === "json" ? args.options : {};
  let unknownKeys: string[] = [];
  if (args.kind === "json" && own) {
    const checked = validateMarkOptions({ name: mark.name, options });
    options = checked.options;
    unknownKeys = checked.unknownKeys;
    for (const problem of checked.problems) {
      found.push({
        kind: "mark_option_invalid",
        message: plainOf(`${mark.raw}${problem.message}`),
      });
    }
  }
  const notes = markOptionNotes({
    name: mark.name,
    source: args.kind,
    options,
    unknownKeys,
    isExtension,
  });
  return [...found, ...notes];
};

/** 設定の `aliases` の、`alias_type` が `term` で `enabled` が `false` でない行の `id` */
const termRowIds = (aliasRows: unknown): Set<string> => {
  const ids = new Set<string>();
  for (const row of Array.isArray(aliasRows) ? aliasRows : []) {
    if (
      isRecord(row) &&
      row["alias_type"] === "term" &&
      row["enabled"] !== false &&
      typeof row["id"] === "string"
    ) {
      ids.add(row["id"]);
    }
  }
  return ids;
};

/** 文書ごとに、`glossary` のマーカーの `alias_row` が設定の `term` の行の `id` のどれでもないとき、1 つのマーカーにつき 1 件の `glossary_alias_row_missing` のずれにする */
export const checkGlossaryAliasRows = ({
  aliasRows,
  documents,
}: {
  /** 点検する文書 */
  documents: Array<{ path: string; markdown: string }>;
  /** 設定の `aliases` の行（配列でなければ行が無いとみなす） */
  aliasRows: unknown;
}): CheckIssue[] => {
  const ids = termRowIds(aliasRows);
  const issues: CheckIssue[] = [];
  for (const document of documents) {
    for (const mark of findMarkTexts(document.markdown)) {
      if (mark.name !== "glossary" || mark.closing) {
        continue;
      }
      const read = readMarkArgs(mark.args);
      const row = read.kind === "json" ? read.options["alias_row"] : undefined;
      if (typeof row !== "string" || ids.has(row)) {
        continue;
      }
      issues.push({
        file: document.path,
        where: String(mark.line),
        kind: "glossary_alias_row_missing",
        message: `用語集の表のマーカーの \`alias_row\` が指す行 \`${row}\` が、設定の \`aliases\` の \`alias_type\` が \`term\` の行にありません。設定の \`aliases\` に \`term\` の行 \`${row}\` を記載するか、\`alias_row\` を修正してください。`,
      });
    }
  }
  return issues;
};

/** 文書ごとに取得した記法のマーカーと、拡張・`libraries` のマーカーの引数を読み、引数の誤りを `mark_option_invalid`、注記をその種類のずれにする */
export const checkMarkOptions = ({
  documents,
  embedNames,
}: {
  documents: Array<{ path: string; markdown: string }>;
  embedNames: Set<string>;
}): CheckIssue[] => {
  return documents.flatMap((document) =>
    findMarkTexts(document.markdown).flatMap((mark) =>
      markIssues({ mark, embedNames }).map(({ kind, message }) => ({
        file: document.path,
        where: String(mark.line),
        kind,
        message,
      })),
    ),
  );
};

/** html_block の中身が、名前のマーカー 1 つだけなら、その引数（無ければ空）と閉じかを返す */
const onlyMark = ({
  content,
  name,
}: {
  content: string;
  name: string;
}): { rest: string; closing: boolean; offset: number } | undefined => {
  const found = [...content.matchAll(MARK_PATTERN)];
  const [only] = found;
  if (found.length !== 1 || !only || only[2] !== name) return undefined;
  const rest = only[3] ?? "";
  // 引数の先頭が始まる行（中身の先頭からの改行の数）
  const start = content.indexOf(rest.trimStart(), only.index);
  return {
    rest: rest.trim(),
    closing: only[1] === "/",
    offset: (content.slice(0, Math.max(0, start)).match(/\n/g) ?? []).length,
  };
};

/** map の範囲の中のトークン 1 つを、範囲の中身へ加える。最初の mermaid のコードブロックと最初の map-data の引数を取り、数を数える */
const addMapInner = ({
  range,
  inner,
  at,
}: {
  range: MapRangeSource;
  inner: Token;
  at: number;
}): void => {
  if (
    inner.type === "fence" &&
    inner.info.trim().split(/\s+/)[0] === "mermaid"
  ) {
    range.mermaidCount += 1;
    if (range.mermaid === undefined) {
      range.mermaid = inner.content;
      range.mermaidLine = at + 1;
    }
    return;
  }
  const data =
    inner.type === "html_block"
      ? onlyMark({ content: inner.content, name: "map-data" })
      : undefined;
  if (data) {
    range.dataCount += 1;
    if (range.data === undefined) {
      range.data = data.rest;
      range.dataLine = at + data.offset;
    }
  }
};

/** map の閉じのマーカーの html_block か */
const isMapClose = (inner: Token): boolean =>
  inner.type === "html_block" &&
  onlyMark({ content: inner.content, name: "map" })?.closing === true;

/** 開きのマーカーの次のトークンから閉じのマーカーまでを範囲の中身にし、閉じのマーカーの位置（閉じが無ければトークンの数）を返却する */
const readMapRange = ({
  tokens,
  from,
  args,
  start,
}: {
  tokens: Token[];
  from: number;
  args: string;
  start: number;
}): { range: MapRangeSource; next: number } => {
  const range: MapRangeSource = {
    args,
    mermaid: undefined,
    mermaidCount: 0,
    data: undefined,
    dataCount: 0,
  };
  let next = from;
  for (; next < tokens.length; next++) {
    const inner = tokens[next];
    if (!inner) continue;
    if (isMapClose(inner)) break;
    addMapInner({ range, inner, at: (inner.map?.[0] ?? start) - start });
  }
  return { range, next };
};

/** 文書の map の範囲ごとに、開きのマーカーの行（1 から）と、範囲の中身を返却する（`buildMapRanges` と同じ範囲の読み込み方） */
const findMapRanges = (
  markdown: string,
): Array<{ line: number; range: MapRangeSource }> => {
  const tokens = new MarkdownIt({ html: true }).parse(markdown, {});
  const ranges: Array<{ line: number; range: MapRangeSource }> = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const open =
      token?.type === "html_block"
        ? onlyMark({ content: token.content, name: "map" })
        : undefined;
    if (!token || !open || open.closing) continue;
    const start = token.map?.[0] ?? 0;
    const { range, next } = readMapRange({
      tokens,
      from: index + 1,
      args: open.rest,
      start,
    });
    ranges.push({ line: start + 1, range });
    index = next;
  }
  return ranges;
};

/** 設定の `check.map.idLinks.mode` から、点検での `id:` のリンク先の扱いを決める。`warn` は、利用側の関数を指定せずに描いた場合と同じ警告を出す */
export const mapIdLinksOf = (config: Pick<CliConfig, "check">): MapIdLinks =>
  config.check?.map?.idLinks?.mode === "warn"
    ? { mode: "resolve", resolveIdLink: undefined }
    : { mode: "skip" };

/** `collectCheckIssues` の `mapIdLinks` と設定から、`id:` のリンク先の扱いを決める */
const checkedIdLinks = ({
  config,
  mapIdLinks,
}: {
  config: CliConfig;
  mapIdLinks: boolean | undefined;
}): MapIdLinks =>
  mapIdLinks === false ? { mode: "skip" } : mapIdLinksOf(config);

/** 文書ごとに map の範囲を読み、`collectMapProblems` の項目を 1 つにつき 1 件のずれにする。`features: -map` の文書は点検しない */
export const checkMaps = ({
  documents,
  config,
  idLinks,
}: {
  documents: Array<{ path: string; markdown: string }>;
  config: ResolvedConfig;
  /** `id:` で始まるノードのリンク先の扱い */
  idLinks: MapIdLinks;
}): CheckIssue[] => {
  const issues: CheckIssue[] = [];
  for (const document of documents) {
    const { features, annotationIds } = renderDocument({
      markdown: document.markdown,
      config,
    });
    if (features["map"] === false) continue;
    // 注記の機能がオフの文書は、補足の注記の参照を確かめない
    const annotations =
      features["annotations"] === false ? undefined : new Set(annotationIds);
    for (const { line, range } of findMapRanges(document.markdown)) {
      for (const problem of collectMapProblems({
        range: { ...range, annotationIds: annotations },
        config: config.map,
        options: {
          includeUnknownKeys: true,
          idLinks,
          lucideNames: lucideIconNames(),
        },
      })) {
        issues.push({
          file: document.path,
          where: String(line + (problem.line ?? 0)),
          kind: problem.kind,
          message: problem.message,
        });
      }
    }
  }
  return issues;
};

/** 文書の `compare` の範囲ごとに、開きのマーカーの行（1 から）と、見出しで区切った文の数を返却する */
const findCompareRanges = (
  markdown: string,
): Array<{ line: number; count: number }> => {
  const tokens = new MarkdownIt({ html: true }).parse(markdown, {});
  const markAt = (index: number) => {
    const token = tokens[index];
    return token?.type === "html_block"
      ? onlyMark({ content: token.content, name: "compare" })
      : undefined;
  };
  const ranges: Array<{ line: number; count: number }> = [];
  for (let index = 0; index < tokens.length; index++) {
    const open = markAt(index);
    if (!open || open.closing) continue;
    let close = index + 1;
    while (close < tokens.length && markAt(close)?.closing !== true) {
      close += 1;
    }
    const count = splitCompareTexts({
      tokens,
      from: index + 1,
      to: close,
    }).length;
    ranges.push({ line: (tokens[index]?.map?.[0] ?? 0) + 1, count });
    index = close;
  }
  return ranges;
};

/** 文書ごとに `compare` の範囲を見出しで区切り、文が 2 つでない範囲を 1 つにつき 1 件の `compare_text_count` のずれにする。`compare` がオフの文書は点検しない */
export const checkCompares = ({
  documents,
  config,
}: {
  documents: Array<{ path: string; markdown: string }>;
  config: ResolvedConfig;
}): CheckIssue[] => {
  return documents.flatMap((document) => {
    const { features } = renderDocument({
      markdown: document.markdown,
      config,
    });
    if (features["compare"] === false) return [];
    return findCompareRanges(document.markdown)
      .filter(({ count }) => count !== COMPARE_TEXT_COUNT)
      .map(({ line, count }) => ({
        file: document.path,
        where: String(line),
        kind: "compare_text_count" as const,
        message: `2 つの文を比べる範囲の文が ${String(count)} つです。見出しで区切った 2 つの文に修正してください。`,
      }));
  });
};

/** 文書ごとに図の部品の範囲を読み込み、拡張の `directive` に無い廃止した図の範囲を 1 件の `retired_diagram`、読み込めない定義を 1 件の `diagram_invalid` にする。拡張の `directive` の範囲は点検しない。並びは文書の順、同じ文書の中は行の順 */
export const checkDiagrams = ({
  documents,
  directives,
}: {
  documents: Array<{ path: string; markdown: string }>;
  directives: Set<string>;
}): CheckIssue[] => {
  const issues: CheckIssue[] = [];
  for (const document of documents) {
    for (const found of findDiagramBlocks(document.markdown)) {
      if (directives.has(found.directive)) {
        continue;
      }
      const where = String(found.line);
      if (isRetiredDiagram(found.directive)) {
        issues.push({
          file: document.path,
          where,
          kind: "retired_diagram",
          message: retiredDiagramMessage(found.directive),
        });
        continue;
      }
      const result = readDefinition({
        directive: found.directive,
        blocks: found.blocks,
      });
      if (!result.ok || result.definition === undefined) {
        const warning = definitionWarning({
          directive: found.directive,
          problems: result.problems,
        });
        issues.push({
          file: document.path,
          where,
          kind: "diagram_invalid",
          message: [
            warning.message,
            ...warning.items.map((item) => item.message),
          ].join(" "),
        });
      }
    }
  }
  return issues;
};

/** 点検する文書ごとに取り込み先を集め、循環を `include_circular`、それ以外を `include_target_missing` のずれにして、マーカーを記載したファイルと行の順に返却する */
export const checkIncludes = async ({
  documents,
  root,
}: {
  /** `collectCheckDocuments` の文書 */
  documents: Array<{ path: string; markdown: string }>;
  /** 設定ファイルのフォルダ */
  root: string;
}): Promise<CheckIssue[]> => {
  const issues = new Map<string, CheckIssue & { line: number }>();
  for (const doc of documents) {
    const docPath = resolve(root, doc.path);
    const { problems } = await collectIncludes({
      docPath,
      markdown: doc.markdown,
      root,
    });
    for (const problem of problems) {
      const file =
        problem.file === ""
          ? doc.path
          : toPosix(relative(root, resolve(dirname(docPath), problem.file)));
      const kind =
        problem.kind === "circular"
          ? "include_circular"
          : "include_target_missing";
      // 同じマーカーを複数の文書からたどったときは 1 件にする
      issues.set(`${file}\u0000${String(problem.line)}\u0000${kind}`, {
        file,
        where: String(problem.line),
        kind,
        message: includeProblemMessage(problem),
        line: problem.line,
      });
    }
  }
  return [...issues.values()]
    .sort((...[a, b]) =>
      a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1,
    )
    .map(({ line: _line, ...issue }) => issue);
};

/** 端末の設定と上のフォルダの設定ファイルを重ねて読み込み、重ねた設定ファイルのそれぞれと端末の設定の構造・設定が指すファイル・`build` の対象・`checkIndex`・文書の本文の知らないマーカー・取り込み先・図の部品の定義のずれをこの並びで返却する。`unknownMarks` が `false` なら、拡張を読み込まず、知らないマーカーを点検しない。`mapIdLinks` が `false` なら、設定の `check.map.idLinks.mode` を適用しない。`base` があり設定に `index` があれば、`change_together` の修正漏れも確認する。`explicit` のときは `path` と端末の設定だけを重ねる */
export const collectCheckIssues = async ({
  path,
  options = {},
}: {
  path: string;
  options?: {
    unknownMarks?: boolean;
    mapIdLinks?: boolean;
    base?: string;
    cwd?: string;
    explicit?: boolean;
  };
}): Promise<CheckIssue[]> => {
  const cwd = options.cwd ?? dirname(path);
  const layered = options.explicit
    ? await readLayeredConfig({
        cwd,
        explicit: path,
        purpose: "export",
        keepInvalid: true,
      })
    : await readLayeredConfig({
        cwd: dirname(path),
        explicit: undefined,
        purpose: "export",
        keepInvalid: true,
      });
  const shown = (target: string) =>
    displayConfigPath({ path: target, base: cwd, home: homedir() });
  if (layered.unreadable) {
    const { path: target, line, message } = layered.unreadable;
    throw new CliError(
      `${shown(target)} の ${String(line)} 行目を YAML として読み込めません（${message}）。字下げと記載方法を修正してください。`,
    );
  }
  const shapeIssues = layered.issues.map((issue) => ({
    ...issue,
    file: shown(issue.file),
  }));
  const file = basename(path);
  const config = relativizeConfigPaths({
    config: layered.config,
    dir: dirname(path),
  });
  const loaded: LoadedConfig = { path, dir: dirname(path), config };
  const referenced = await checkReferencedFiles({ loaded, file });
  const build = await checkBuild({ loaded, file });
  const indexIssues = await checkIndexFile({ loaded, base: options.base });
  const aliasIssues = (await loadAliases(loaded)).issues;
  const missingFiles = await checkDocumentFiles(loaded);
  const checkMarks = options.unknownMarks !== false;
  const extensions = checkMarks
    ? await loadExtensionDirectives({ loaded, file })
    : { directives: new Set<string>(), issues: [] };
  const documents = await collectCheckDocuments(loaded);
  const unknownMarks = checkMarks
    ? checkUnknownMarks({
        documents,
        config,
        directives: extensions.directives,
      })
    : [];
  const markOptions = checkMarkOptions({
    documents,
    embedNames: new Set([
      ...Object.keys(resolveConfig({ config }).libraries),
      ...extensions.directives,
    ]),
  });
  const includes = await checkIncludes({ documents, root: loaded.dir });
  // upgrade の呼び方では拡張を読み込まないため、移行の報告に挙げた廃止した図の範囲を除く
  const diagrams = checkDiagrams({
    documents,
    directives: extensions.directives,
  }).filter((issue) => checkMarks || issue.kind !== "retired_diagram");
  const maps = checkMaps({
    documents,
    config: resolveConfig({ config }),
    idLinks: checkedIdLinks({ config, mapIdLinks: options.mapIdLinks }),
  });
  const compares = checkCompares({
    documents,
    config: resolveConfig({ config }),
  });
  const glossaryRows = checkGlossaryAliasRows({
    documents,
    aliasRows: config.aliases,
  });
  const plainMarkdown =
    checkMarks && config.check?.suggestMarkExtension !== false
      ? checkPlainMarkdown({
          documents,
          known: knownMarkNames({ config, directives: extensions.directives }),
        })
      : [];
  const mapIcons: CheckIssue[] = checkMapConfig(config.map).map((issue) => ({
    file,
    where: issue.key,
    kind: "map_unknown_icon",
    message: issue.message,
  }));
  return [
    ...shapeIssues,
    ...referenced,
    ...build.schema,
    ...checkMapValues({ map: config.map, file }),
    ...mapIcons,
    ...extensions.issues,
    ...checkColorTheme({ config, file }),
    ...checkColorScheme({ config, file }),
    ...build.noDocuments,
    ...indexIssues,
    ...aliasIssues,
    ...missingFiles,
    ...unknownMarks,
    ...markOptions,
    ...includes,
    ...diagrams,
    ...maps,
    ...compares,
    ...plainMarkdown,
    ...glossaryRows,
  ];
};

/** `--text` と一緒に指定できない引数を指定していれば、例外を投げる */
const checkTextArgs = ({
  file,
  key,
  base,
}: {
  file?: string | undefined;
  key?: string | undefined;
  base?: string | undefined;
}): void => {
  const others = [
    ...(base !== undefined ? ["--base"] : []),
    ...(file !== undefined ? ["--file"] : []),
    ...(key !== undefined ? ["--key"] : []),
  ];
  if (others.length > 0) {
    throw new CliError(
      `--text は ${others.join("・")} と一緒に指定できません。Markdown の文字列は --text だけで、YAML のキーの値は --file と --key で点検してください。`,
    );
  }
};

/** `--text`・`--file`・`--key`・`--base` の組を確認し、一緒に指定できない引数か足りない引数があれば `CliError` を投げる */
export const validateSourceArgs = ({
  text,
  file,
  key,
  base,
}: {
  text?: string | undefined;
  file?: string | undefined;
  key?: string | undefined;
  base?: string | undefined;
}): void => {
  if (text !== undefined) {
    checkTextArgs({ file, key, base });
    return;
  }
  if (file === undefined && key === undefined) {
    return;
  }
  if (file === undefined || key === undefined) {
    throw new CliError(
      "--file と --key は一緒に指定してください（例 --file records.yaml --key items[0].body）。",
    );
  }
  if (base !== undefined) {
    throw new CliError(
      "--file は --base と一緒に指定できません。--base は設定と索引の点検だけで使用できます。",
    );
  }
};

/** 設定の構造・設定が指すファイル・`build` の対象・`checkIndex`・文書の本文の知らないマーカーのずれを集め、`{ファイル}:{場所}: {種類}: {内容}` の行と `ずれ {件数} 件` を出す。`text` か `file` を指定したときは、指定した Markdown の記法だけを点検する */
export const runCheck = async ({
  options,
  io,
}: {
  options: {
    config?: string | undefined;
    base?: string | undefined;
    text?: string | undefined;
    file?: string | undefined;
    key?: string | undefined;
  };
  io: CliIo;
}): Promise<0 | 1> => {
  validateSourceArgs(options);
  const fromSource = options.text !== undefined || options.file !== undefined;
  const issues = fromSource
    ? await checkMarkdownSource({
        cwd: io.cwd,
        config: options.config,
        text: options.text,
        file: options.file,
        key: options.key,
        importCode: importBundledCode,
      })
    : await collectCheckIssues({
        path: await findConfigFile({ cwd: io.cwd, explicit: options.config }),
        options: {
          cwd: io.cwd,
          explicit: options.config !== undefined,
          ...(options.base === undefined ? {} : { base: options.base }),
        },
      });
  for (const issue of issues) {
    io.stdout(formatCheckIssue(issue));
  }
  io.stdout(`ずれ ${String(issues.length)} 件`);
  return issues.length === 0 ? 0 : 1;
};
