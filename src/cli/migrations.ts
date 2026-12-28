import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import {
  type Document,
  isMap,
  isScalar,
  isSeq,
  parse,
  parseDocument,
} from "yaml";
import { isRecord } from "../shared/narrow.logic.ts";
import { TimeoutError, type TimeoutLimit } from "../shared/timeout.logic.ts";
import { CliError } from "./errors.ts";
import { execFileWithin } from "./exec-file.ts";
import { compareVersions, VERSION_PATTERN } from "./versions.ts";

/** 移行の手順の配置場所と、その中の名前 */
export const MIGRATIONS_DIR = {
  root: "migrations",
  next: "next",
  steps: "steps.yaml",
  noSteps: "no-steps.yaml",
} as const;

/** `call` のスクリプトに許す拡張子（`node_modules` の下で実行できるものだけ） */
export const SCRIPT_EXTENSIONS = [".js", ".mjs"];

/** 手順が書き換える YAML: `config` は設定ファイル、`index` は設定の `index` が指す索引 */
export type StepFile = "config" | "index";

/** `call` のスクリプトが書き換えうるもの */
export type CallFile = StepFile | "documents";

/** 手順に共通のプロパティ */
type StepBase = {
  /** 何をどう変えるかの 1 文 */
  description: string;
  /** 適用すると値が失われる手順か */
  destructive?: boolean;
};

/** キーの名前を変える手順 */
export type RenameKeyStep = StepBase & {
  op: "rename_key";
  file: StepFile;
  /** 元のキーのパス（`.` でつなぐ） */
  from: string;
  /** 新しいキーのパス */
  to: string;
};

/** 無いキーを追加する手順 */
export type SetDefaultStep = StepBase & {
  op: "set_default";
  file: StepFile;
  key: string;
  /** 追加する値。`ask` とどちらか 1 つ */
  value?: unknown;
  /** 利用者に値を聞く質問の文 */
  ask?: string;
};

/** 値を解釈する手順 */
export type MapValuesStep = StepBase & {
  op: "map_values";
  file: StepFile;
  key: string;
  /** 元の値から新しい値への表 */
  mapping: Record<string, unknown>;
};

/** 文書のマーカーを書き換える手順 */
export type ReplaceMarkStep = StepBase & {
  op: "replace_mark";
  /** 書き換える前のマーカー */
  from: string;
  /** 書き換えた後のマーカー */
  to: string;
};

/** スクリプトで適用する手順 */
export type CallStep = StepBase & {
  op: "call";
  /** `steps.yaml` のあるフォルダからのスクリプトのパス */
  script: string;
  files: CallFile[];
};

/** `steps.yaml` の `steps` の要素 1 つ */
export type MigrationStep =
  | RenameKeyStep
  | SetDefaultStep
  | MapValuesStep
  | ReplaceMarkStep
  | CallStep;

/** 適用する 1 つのバージョンと、そのバージョンの検めた手順 */
export type MigrationVersion = {
  /** バージョン（`v{MAJOR}.{MINOR}.{PATCH}`） */
  version: string;
  /** そのバージョンのフォルダの絶対パス（`call` のスクリプトの基準） */
  dir: string;
  /** 記載した順の手順 */
  steps: MigrationStep[];
};

/** 手順を適用する設定・索引・文書の場所と、適用する前に聞いた回答 */
export type MigrationTarget = {
  /** 設定ファイルの絶対パス */
  configPath: string;
  /** 設定の `index` が指す索引の絶対パス。設定に `index` が無ければ `undefined` */
  indexPath: string | undefined;
  /** `build` の対象と索引の文書の絶対パス（重なりなし） */
  documents: string[];
  /** `ask` を持つ `set_default` に回答した値 */
  answers: Map<MigrationStep, string>;
  /** `call` のスクリプト 1 つの上限 */
  commandLimit: TimeoutLimit;
};

/** 手順の種類ごとに持てるプロパティ（共通の `op`・`description`・`destructive` のほか） */
const STEP_KEYS = {
  rename_key: ["file", "from", "to"],
  set_default: ["file", "key", "value", "ask"],
  map_values: ["file", "key", "mapping"],
  replace_mark: ["from", "to"],
  call: ["script", "files"],
} as const;

/** 手順の共通のプロパティ */
const COMMON_KEYS = ["op", "description", "destructive"];

/** `file` に記載できる値 */
const STEP_FILES: string[] = ["config", "index"];

/** `files` に記載できる値 */
const CALL_FILES: string[] = ["config", "index", "documents"];

/** 手順の `op` の名前か */
const isStepOp = (op: string): op is keyof typeof STEP_KEYS =>
  Object.hasOwn(STEP_KEYS, op);

/** 失敗の理由を 1 行の文字にする */
const reasonOf = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n")[0] ?? "";
};

/** 空でない文字列か */
const isFilled = (value: unknown): value is string => {
  return typeof value === "string" && value !== "";
};

/** 手順 1 つを検める間に使う、手順の値と、合わないところを指定する関数 */
type StepCheck = {
  item: Record<string, unknown>;
  where: string;
  problem: (args: { where: string; message: string }) => void;
  /** 空でない文字列の必須のプロパティを検める */
  requireString: (key: string) => void;
  /** `file` が設定か索引を指すことを検める */
  requireStepFile: () => void;
};

/** `set_default` の `value` と `ask` を検める */
const checkSetDefault = (check: StepCheck): void => {
  const { item, where, problem, requireString, requireStepFile } = check;
  requireStepFile();
  requireString("key");
  const hasValue = "value" in item;
  const hasAsk = item["ask"] !== undefined;
  if (hasValue === hasAsk) {
    problem({
      where: `${where}.value`,
      message: "value か ask のどちらか 1 つだけを記載してください。",
    });
  }
  if (hasAsk) {
    requireString("ask");
  }
};

/** `map_values` の `mapping` を検める。新しい値が元の値にあると、もう一度適用するたびに値が変わる */
const checkMapValues = (check: StepCheck): void => {
  const { item, where, problem, requireString, requireStepFile } = check;
  requireStepFile();
  requireString("key");
  const mapping = item["mapping"];
  if (!isRecord(mapping)) {
    problem({
      where: `${where}.mapping`,
      message: "mapping は元の値と新しい値の表で記載してください。",
    });
    return;
  }
  for (const [from, to] of Object.entries(mapping)) {
    if (typeof to === "string" && Object.hasOwn(mapping, to)) {
      problem({
        where: `${where}.mapping`,
        message: `${from} の新しい値 ${to} が元の値にもあります。もう一度適用しても変わらないよう、新しい値は元の値にしないでください。`,
      });
    }
  }
};

/** `replace_mark` の `from`・`to` を検める */
const checkReplaceMark = (check: StepCheck): void => {
  const { item, where, problem, requireString } = check;
  requireString("from");
  requireString("to");
  if (
    isFilled(item["from"]) &&
    isFilled(item["to"]) &&
    item["to"].includes(item["from"])
  ) {
    problem({
      where: `${where}.to`,
      message:
        "to が from を含みます。もう一度適用しても変わらないよう、to は from を含まないようにしてください。",
    });
  }
};

/** `call` の `script`・`files` を検める */
const checkCall = (check: StepCheck): void => {
  const { item, where, problem, requireString } = check;
  requireString("script");
  const script = item["script"];
  if (
    isFilled(script) &&
    !SCRIPT_EXTENSIONS.some((extension) => script.endsWith(extension))
  ) {
    problem({
      where: `${where}.script`,
      message: `script の拡張子は ${SCRIPT_EXTENSIONS.join(" か ")} で記載してください。TypeScript は JavaScript にしたものを配置します。`,
    });
  }
  const files = item["files"];
  const valid =
    Array.isArray(files) &&
    files.length > 0 &&
    files.every(
      (file) => typeof file === "string" && CALL_FILES.includes(file),
    );
  if (!valid) {
    problem({
      where: `${where}.files`,
      message:
        "files は config・index・documents のうち 1 つ以上の並びで記載してください。",
    });
  }
};

/** 手順の種類ごとの、種類が持つプロパティの検め方 */
const STEP_CHECKS: Record<keyof typeof STEP_KEYS, (check: StepCheck) => void> =
  {
    rename_key: ({ requireString, requireStepFile }) => {
      requireStepFile();
      requireString("from");
      requireString("to");
    },
    set_default: checkSetDefault,
    map_values: checkMapValues,
    replace_mark: checkReplaceMark,
    call: checkCall,
  };

/** 手順の共通のプロパティと、種類が持たないキーを検める */
const checkCommonKeys = ({
  check,
  op,
}: {
  check: StepCheck;
  op: keyof typeof STEP_KEYS;
}): void => {
  const { item, where, problem } = check;
  if (!isFilled(item["description"])) {
    problem({
      where: `${where}.description`,
      message: "description は空でない文字列で記載してください。",
    });
  }
  if (
    item["destructive"] !== undefined &&
    typeof item["destructive"] !== "boolean"
  ) {
    problem({
      where: `${where}.destructive`,
      message: "destructive は true か false で記載してください。",
    });
  }
  const allowed: string[] = [...COMMON_KEYS, ...STEP_KEYS[op]];
  for (const key of Object.keys(item)) {
    if (!allowed.includes(key)) {
      problem({
        where: `${where}.${key}`,
        message: `${op} が持たないキーです。削除してください。`,
      });
    }
  }
};

/** 手順 1 つの構造を検め、合わないところを `problem` に指定する */
const validateStep = ({
  item,
  where,
  problem,
}: {
  item: unknown;
  where: string;
  problem: (args: { where: string; message: string }) => void;
}): void => {
  if (!isRecord(item)) {
    problem({ where, message: "手順はキーと値で記載してください。" });
    return;
  }
  const op = item["op"];
  if (typeof op !== "string" || !isStepOp(op)) {
    problem({
      where: `${where}.op`,
      message:
        "op は rename_key・set_default・map_values・replace_mark・call のどれかで記載してください。",
    });
    return;
  }
  const kind = op;
  const check: StepCheck = {
    item,
    where,
    problem,
    requireString: (key) => {
      if (!isFilled(item[key])) {
        problem({
          where: `${where}.${key}`,
          message: `${key} は空でない文字列で記載してください。`,
        });
      }
    },
    requireStepFile: () => {
      if (
        typeof item["file"] !== "string" ||
        !STEP_FILES.includes(item["file"])
      ) {
        problem({
          where: `${where}.file`,
          message: "file は config か index で記載してください。",
        });
      }
    },
  };
  checkCommonKeys({ check, op: kind });
  STEP_CHECKS[kind](check);
};

/** `validateStep` で確かめ、ずれが無ければ手順として受ける判定の関数を作る */
const stepGuard =
  ({
    where,
    problem,
  }: {
    where: string;
    problem: (args: { where: string; message: string }) => void;
  }) =>
  (item: unknown): item is MigrationStep => {
    let found = 0;
    validateStep({
      item,
      where,
      problem: (args) => {
        found += 1;
        problem(args);
      },
    });
    return found === 0;
  };

/** 読み込んだ `steps.yaml` を `schemas/mdmark.steps.schema.json` と同じ構造で検め、構造の合う手順と、合わないところ 1 つ 1 文を返却する */
export const validateSteps = ({
  raw,
  file,
}: {
  raw: unknown;
  file: string;
}): {
  steps: MigrationStep[];
  problems: string[];
} => {
  const problems: string[] = [];
  const problem = ({ where, message }: { where: string; message: string }) => {
    problems.push(`${file}: ${where}: ${message}`);
  };
  if (!isRecord(raw)) {
    problem({ where: "steps", message: "steps の並びを記載してください。" });
    return { steps: [], problems };
  }
  for (const key of Object.keys(raw)) {
    if (key !== "steps") {
      problem({
        where: key,
        message: "steps 以外のキーは記載できません。削除してください。",
      });
    }
  }
  const steps = raw["steps"];
  if (!Array.isArray(steps)) {
    problem({
      where: "steps",
      message: "steps は手順の並びで記載してください。",
    });
    return { steps: [], problems };
  }
  const checked: MigrationStep[] = [];
  for (const [index, item] of steps.entries()) {
    if (stepGuard({ where: `steps[${String(index)}]`, problem })(item)) {
      checked.push(item);
    }
  }
  return {
    steps: problems.length === 0 ? checked : [],
    problems,
  };
};

/** パスがファイルとして在るか */
const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

/** バージョンのフォルダの `steps.yaml` を読み込んで構造を検め、`call` のスクリプトがバージョンのフォルダの中にあることを確認する。`label` は合わないところに出すファイルの名前 */
export const readStepsFile = async ({
  dir,
  label,
}: {
  dir: string;
  label: string;
}): Promise<{ steps: MigrationStep[]; problems: string[] }> => {
  let raw: unknown;
  try {
    raw = parse(await readFile(join(dir, MIGRATIONS_DIR.steps), "utf8"));
  } catch (error) {
    return {
      steps: [],
      problems: [`${label}: 読み込めません（${reasonOf(error)}）`],
    };
  }
  const result = validateSteps({ raw, file: label });
  if (result.problems.length > 0) {
    return result;
  }
  for (const [index, step] of result.steps.entries()) {
    if (step.op !== "call") {
      continue;
    }
    const script = resolve(dir, step.script);
    const path = relative(dir, script);
    if (path.startsWith("..") || isAbsolute(path)) {
      result.problems.push(
        `${label}: steps[${String(index)}].script: バージョンのフォルダの外を指しています。`,
      );
    } else if (!(await isFile(script))) {
      result.problems.push(
        `${label}: steps[${String(index)}].script: ${step.script} が見つかりません。`,
      );
    }
  }
  return result;
};

/** パッケージの `migrations/` から手元のバージョンより新しく目標のバージョン以下の `v{バージョン}` をバージョンの昇順に読み込み、構造を検めて返却する */
export const loadMigrationVersions = async ({
  packageDir,
  from,
  to,
}: {
  packageDir: string;
  from: string;
  to: string;
}): Promise<MigrationVersion[]> => {
  const root = join(packageDir, MIGRATIONS_DIR.root);
  let names: string[];
  try {
    names = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  const versions = names
    .filter(
      (name) =>
        VERSION_PATTERN.test(name) &&
        compareVersions({ a: name, b: from }) > 0 &&
        compareVersions({ a: name, b: to }) <= 0,
    )
    .sort((...[a, b]) => compareVersions({ a, b }));
  const loaded: MigrationVersion[] = [];
  const problems: string[] = [];
  for (const version of versions) {
    const dir = join(root, version);
    const result = await readStepsFile({
      dir,
      label: `${MIGRATIONS_DIR.root}/${version}/${MIGRATIONS_DIR.steps}`,
    });
    problems.push(...result.problems);
    loaded.push({ version, dir, steps: result.steps });
  }
  if (problems.length > 0) {
    throw new CliError(
      `移行の手順に誤りがあります（${problems.join("、")}）。mdmark をもう一度入れてください。`,
    );
  }
  return loaded;
};

/** 元のキーがあり新しいキーが無いときだけ、値とコメントを保って新しいキーへ移す */
export const renameKey = ({
  doc,
  from,
  to,
}: {
  doc: Document;
  from: string;
  to: string;
}): boolean => {
  const fromPath = from.split(".");
  const toPath = to.split(".");
  if (!doc.hasIn(fromPath) || doc.hasIn(toPath)) {
    return false;
  }
  const fromParent = fromPath.slice(0, -1);
  const toParent = toPath.slice(0, -1);
  const oldName = fromPath[fromPath.length - 1];
  const newName = toPath[toPath.length - 1] ?? "";
  if (fromParent.join(".") === toParent.join(".")) {
    // 同じ親の下なら、元のキーの位置で名前だけを替える
    const parent =
      fromParent.length === 0 ? doc.contents : doc.getIn(fromParent, true);
    if (isMap(parent)) {
      const pair = parent.items.find(
        (item) => isScalar(item.key) && item.key.value === oldName,
      );
      if (pair && isScalar(pair.key)) {
        pair.key.value = newName;
        return true;
      }
    }
  }
  // 親が違えば、新しい親の末尾に移す
  const node = doc.getIn(fromPath, true);
  doc.deleteIn(fromPath);
  doc.setIn(toPath, node);
  return true;
};

/** キーが無いときだけ値を追加する */
export const setDefault = ({
  doc,
  key,
  value,
}: {
  doc: Document;
  key: string;
  value: unknown;
}): boolean => {
  const path = key.split(".");
  if (doc.hasIn(path)) {
    return false;
  }
  doc.setIn(path, value);
  return true;
};

/** スカラーが解釈しの表の元の値なら新しい値に替える */
const mapScalar = ({
  node,
  mapping,
}: {
  node: unknown;
  mapping: Record<string, unknown>;
}): boolean => {
  if (!isScalar(node)) {
    return false;
  }
  const value = node.value;
  const key =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : undefined;
  if (key === undefined || !Object.hasOwn(mapping, key)) {
    return false;
  }
  node.value = mapping[key];
  return true;
};

/** キーの値が解釈しの表の元の値のときだけ新しい値に替える。値が配列のときは要素ごとに替える */
export const mapValues = ({
  doc,
  key,
  mapping,
}: {
  doc: Document;
  key: string;
  mapping: Record<string, unknown>;
}): boolean => {
  const node = doc.getIn(key.split("."), true);
  if (isSeq(node)) {
    let changed = false;
    for (const item of node.items) {
      changed = mapScalar({ node: item, mapping }) || changed;
    }
    return changed;
  }
  return mapScalar({ node, mapping });
};

/** 文書の本文の `from` を全て `to` にする（文字列として一致した箇所を替える） */
export const replaceMark = ({
  text,
  from,
  to,
}: {
  text: string;
  from: string;
  to: string;
}): string => {
  return text.split(from).join(to);
};

/** 手順が書き換える索引と文書 */
const stepTouches = (
  step: MigrationStep,
): {
  index: boolean;
  documents: boolean;
} => {
  switch (step.op) {
    case "replace_mark":
      return { index: false, documents: true };
    case "call":
      return {
        index: step.files.includes("index"),
        documents: step.files.includes("documents"),
      };
    case "map_values":
    case "rename_key":
    case "set_default":
      return { index: step.file === "index", documents: false };
  }
};

/** 適用する全ての手順が書き換えうるファイルを、設定ファイルを先頭に重なりなく返却する */
export const stepFiles = ({
  versions,
  target,
}: {
  versions: MigrationVersion[];
  target: MigrationTarget;
}): string[] => {
  // 設定ファイルはバージョンを書き換えるため、手順に関わらず含める
  const files = new Set<string>([target.configPath]);
  for (const step of versions.flatMap(({ steps }) => steps)) {
    const touches = stepTouches(step);
    if (touches.index && target.indexPath !== undefined) {
      files.add(target.indexPath);
    }
    if (touches.documents) {
      for (const document of target.documents) {
        files.add(document);
      }
    }
  }
  return [...files];
};

/** YAML のファイルを Document で読み込み、`edit` が書き換えたときだけ書き込んで戻す */
const editYaml = async ({
  path,
  edit,
}: {
  path: string;
  edit: (doc: Document) => boolean;
}): Promise<void> => {
  const doc = parseDocument(await readFile(path, "utf8"));
  const [first] = doc.errors;
  if (first) {
    throw new Error(
      `${path} を YAML として読み込めません（${reasonOf(first)}）`,
    );
  }
  if (edit(doc)) {
    await writeFile(path, doc.toString({ flowCollectionPadding: false }));
  }
};

/** 出力を行に分け、空行を除く */
const outputLines = (output: unknown): string[] => {
  return typeof output === "string"
    ? output.split(/\r?\n/).filter((line) => line.trim() !== "")
    : [];
};

/** 文書のマーカーの名前を置き換える */
const replaceDocumentMarks = async ({
  step,
  documents,
}: {
  step: Extract<MigrationStep, { op: "replace_mark" }>;
  documents: string[];
}): Promise<void> => {
  for (const path of documents) {
    const text = await readFile(path, "utf8");
    const replaced = replaceMark({ text, from: step.from, to: step.to });
    if (replaced !== text) {
      await writeFile(path, replaced);
    }
  }
};

/** `call` のスクリプトを動かし、標準出力の行を返却する。失敗したら、標準エラーへ書き込んだ行を `onStderr` に渡して例外を投げる */
const runCallStep = async ({
  step,
  version,
  target,
  onStderr,
}: {
  step: Extract<MigrationStep, { op: "call" }>;
  version: MigrationVersion;
  target: MigrationTarget;
  onStderr: (lines: string[]) => void;
}): Promise<string[]> => {
  const script = resolve(version.dir, step.script);
  try {
    const { stdout } = await execFileWithin({
      file: process.execPath,
      args: [script, "--config", target.configPath],
      cwd: dirname(target.configPath),
      limit: target.commandLimit,
    });
    return outputLines(stdout);
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw new Error(`スクリプト ${step.script} が ${error.message}`);
    }
    onStderr(isRecord(error) ? outputLines(error["stderr"]) : []);
    const code =
      isRecord(error) && typeof error["code"] === "number"
        ? `終了コード ${String(error["code"])} で終わりました`
        : reasonOf(error);
    throw new Error(`スクリプト ${step.script} が${code}`);
  }
};

/** 設定か索引の YAML のキーを書き換える。設定に `index` が無ければ、索引の手順は何もしない */
const editStepYaml = async ({
  step,
  target,
}: {
  step: Exclude<MigrationStep, { op: "replace_mark" | "call" }>;
  target: MigrationTarget;
}): Promise<void> => {
  const path = step.file === "config" ? target.configPath : target.indexPath;
  if (path === undefined) {
    return;
  }
  await editYaml({
    path,
    edit: (doc) => {
      switch (step.op) {
        case "rename_key":
          return renameKey({ doc, from: step.from, to: step.to });
        case "map_values":
          return mapValues({ doc, key: step.key, mapping: step.mapping });
        case "set_default": {
          if (step.ask === undefined) {
            return setDefault({ doc, key: step.key, value: step.value });
          }
          const answer = target.answers.get(step);
          // 値を聞かなかった（キーが既にあった）ときは追加しない
          return answer === undefined
            ? false
            : setDefault({ doc, key: step.key, value: parse(answer) });
        }
      }
    },
  });
};

/** 手順 1 つを当て先へ当て、`call` のスクリプトが標準出力に書き込んだ行を返却する */
export const applyStep = async ({
  step,
  version,
  target,
}: {
  step: MigrationStep;
  version: MigrationVersion;
  target: MigrationTarget;
}): Promise<string[]> => {
  // `call` のスクリプトが失敗したときに標準エラーへ書き込んだ行
  let stderrLines: string[] = [];
  try {
    switch (step.op) {
      case "replace_mark":
        await replaceDocumentMarks({ step, documents: target.documents });
        return [];
      case "call":
        return await runCallStep({
          step,
          version,
          target,
          onStderr: (lines) => {
            stderrLines = lines;
          },
        });
      case "map_values":
      case "rename_key":
      case "set_default":
        await editStepYaml({ step, target });
        return [];
    }
  } catch (error) {
    throw new CliError(
      [
        `${version.version} の手順「${step.description}」に失敗しました（${reasonOf(error)}）。`,
        ...stderrLines,
      ].join("\n"),
    );
  }
};
