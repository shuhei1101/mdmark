import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse, parseDocument } from "yaml";
import { validateConfig, validateSettingsKeys } from "../../config-files.ts";
import { errorCodeOf, isRecord } from "../../shared/narrow.logic.ts";
import { resolveSetupPaths, SetupError } from "./paths.ts";

/** プラグインの直下からの、端末の設定の雛形 */
export const SETTINGS_TEMPLATE = "settings.sample.yaml";

/** プラグインの直下からの、`mdmark init` と同じ `mdmark.config.yaml` の雛形 */
export const CONFIG_TEMPLATE = join("templates", "mdmark.config.yaml");

/** 文書のフォルダの設定ファイルの名前 */
const CONFIG_FILE = "mdmark.config.yaml";

/** 端末の設定だけが持つキーの頭 */
const SETTINGS_ONLY_ROOTS = ["config", "serve"];

/** `settings.json` に書き込む、端末の設定のパスの環境変数 */
const CONFIG_ENV = "MDMARK_CONFIG";

/** `--set` の 1 つ: キーの区切りと値 */
export type SetArg = { path: string[]; value: unknown };

/** 書き込んだファイルとキー */
export type WriteResult = { written: string[]; keys: string[] };

/** `{キー}={値}` の並びを、ドットで区切ったキーと YAML として読み込んだ値の組にする */
export const parseSetArgs = (args: string[]): SetArg[] =>
  args.map((arg) => {
    const index = arg.indexOf("=");
    if (index <= 0) {
      throw new SetupError({
        message: `--set ${arg} は {キー}={値} の構造で記載してください。`,
      });
    }
    const value: unknown = parse(arg.slice(index + 1));
    return { path: arg.slice(0, index).split("."), value };
  });

/** ファイルを読み込む。無ければ `undefined` */
const readIfExists = async (path: string): Promise<string | undefined> => {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (errorCodeOf(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
};

/** ずれの行を 1 つの `SetupError`（1）にする */
const assertNoIssues = (
  issues: Array<{ where: string; message: string }>,
): void => {
  if (issues.length > 0) {
    throw new SetupError({
      message: `${issues.map((issue) => `${issue.where}: ${issue.message}`).join("\n")}\n何も書き込んでいません。`,
    });
  }
};

/** 既にあるファイルか雛形を読み込み、`--set` を適用した YAML の文書を作る。新しく作るときだけ `version` を入れる */
const applySets = async ({
  path,
  templatePath,
  version,
  sets,
}: {
  path: string;
  templatePath: string;
  version: string;
  sets: SetArg[];
}) => {
  const existing = await readIfExists(path);
  const doc = parseDocument(existing ?? (await readFile(templatePath, "utf8")));
  if (existing === undefined) {
    doc.set("version", version);
  }
  for (const set of sets) {
    doc.setIn(set.path, set.value);
  }
  return doc;
};

/** `settings.json` の `env` の 1 つのキーだけを書き換える。同じ値なら書き込まずに偽を返却する */
export const writeClaudeEnv = async ({
  path,
  key,
  value,
}: {
  path: string;
  key: string;
  value: string;
}): Promise<boolean> => {
  const text = await readIfExists(path);
  const parsed: unknown = text === undefined ? {} : JSON.parse(text);
  const settings: Record<string, unknown> = isRecord(parsed) ? parsed : {};
  const env = isRecord(settings["env"]) ? settings["env"] : {};
  if (env[key] === value) {
    return false;
  }
  settings["env"] = { ...env, [key]: value };
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(settings, null, 2)}\n`);
  return true;
};

/** `write-settings`: 端末の設定を作る・書き換え、既定のパスでなければ `settings.json` の `env` に `MDMARK_CONFIG` を書き込む */
export const writeSettings = async ({
  env,
  sets: setsOption,
  pluginRoot,
  version,
}: {
  env: NodeJS.ProcessEnv;
  pluginRoot: string;
  version: string;
  sets: string[];
}): Promise<WriteResult> => {
  const paths = resolveSetupPaths(env);
  const sets = parseSetArgs(setsOption);
  const doc = await applySets({
    path: paths.settingsPath,
    templatePath: join(pluginRoot, SETTINGS_TEMPLATE),
    version,
    sets,
  });
  const raw: unknown = doc.toJS();
  assertNoIssues([
    ...validateConfig({ raw, file: paths.settingsPath }).issues,
    ...validateSettingsKeys({ raw, file: paths.settingsPath }),
  ]);
  await mkdir(dirname(paths.settingsPath), { recursive: true });
  await writeFile(
    paths.settingsPath,
    doc.toString({ flowCollectionPadding: false }),
  );
  const written = [paths.settingsPath];
  if (
    !paths.defaultPath &&
    (await writeClaudeEnv({
      path: paths.claudeSettingsPath,
      key: CONFIG_ENV,
      value: paths.settingsPath,
    }))
  ) {
    written.push(paths.claudeSettingsPath);
  }
  return { written, keys: sets.map((set) => set.path.join(".")) };
};

/** `write-config`: 文書のフォルダの `mdmark.config.yaml` を作る・書き換える */
export const writeConfig = async ({
  sets: setsOption,
  dir,
  pluginRoot,
  version,
}: {
  env: NodeJS.ProcessEnv;
  pluginRoot: string;
  version: string;
  dir: string;
  sets: string[];
}): Promise<WriteResult> => {
  const sets = parseSetArgs(setsOption);
  const settingsOnly = sets.find((set) =>
    SETTINGS_ONLY_ROOTS.includes(set.path[0] ?? ""),
  );
  if (settingsOnly) {
    throw new SetupError({
      message: `${settingsOnly.path.join(".")} は端末の設定だけが持つキーです。mdmark.config.yaml には書き込めません。`,
    });
  }
  const path = join(dir, CONFIG_FILE);
  const doc = await applySets({
    path,
    templatePath: join(pluginRoot, CONFIG_TEMPLATE),
    version,
    sets,
  });
  assertNoIssues(validateConfig({ raw: doc.toJS(), file: path }).issues);
  await writeFile(path, doc.toString({ flowCollectionPadding: false }));
  return { written: [path], keys: sets.map((set) => set.path.join(".")) };
};
