import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Environment, Interpreter, Template } from "@huggingface/jinja";
import { parse } from "yaml";

/** パッケージの直下からのプロンプトファイルのフォルダ */
export const PROMPTS_DIR = "content/prompts";

/** プロンプトファイルの部品 */
export type PromptPart = {
  id: string;
  when?: string;
  texts: { lang: string; text: string }[];
};

/** プロンプトファイル 1 枚を読み込んだ値 */
export type PromptFile = {
  id: string;
  kind: "instructions" | "tool" | "hook";
  lang: string;
  vars?: Record<string, { required?: boolean; default?: unknown }>;
  parts: PromptPart[];
};

/** プロンプトファイルの読み込み・検査・描画の誤り。文にプロンプトの id と理由を含む */
export class PromptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PromptError";
  }
}

/** 構文木のノード */
type Node = Template["parsed"]["body"][number];

/** 子のノードを読むために、ノードを辞書として扱う */
type AnyNode = { type: string } & Record<string, unknown>;

/** 構文木のノードか（`type` を持つオブジェクトか） */
const isNode = (value: unknown): value is AnyNode =>
  typeof value === "object" &&
  value !== null &&
  "type" in value &&
  typeof value.type === "string";

/** 例外の文 */
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** 本文の変数として扱わない組み込みの名前 */
const BUILTIN_NAMES = new Set(["true", "false", "none"]);

/** for の中でだけ使用できる組み込みの名前 */
const LOOP_NAME = "loop";

/** 使用するフィルタ */
const ALLOWED_FILTER = "length";

/** たどるノードと、その中で使用できるループ変数 */
type Visit = { node: unknown; scope: ReadonlySet<string> };

/** ノードの子と、子の中で使用できるループ変数を返却する */
type ChildrenOf = (args: {
  node: AnyNode;
  scope: ReadonlySet<string>;
  promptId: string;
}) => Visit[];

/** ノードの並びを、同じループ変数でたどる子にする */
const visitAll = ({
  nodes,
  scope,
}: {
  nodes: unknown;
  scope: ReadonlySet<string>;
}): Visit[] =>
  Array.isArray(nodes) ? nodes.map((node) => ({ node, scope })) : [];

/** フィルタが `length` か確かめる */
const assertFilter = ({
  node,
  promptId,
}: {
  node: AnyNode;
  promptId: string;
}): void => {
  const { filter } = node;
  if (
    !isNode(filter) ||
    filter.type !== "Identifier" ||
    filter.value !== ALLOWED_FILTER
  ) {
    throw new PromptError(
      `プロンプト ${promptId} に使用しないフィルタがあります（使用できるのは ${ALLOWED_FILTER} だけです）`,
    );
  }
};

/** for のループ変数の名前を返却する */
const loopVariable = ({
  node,
  promptId,
}: {
  node: AnyNode;
  promptId: string;
}): string => {
  const { loopvar } = node;
  if (
    !isNode(loopvar) ||
    loopvar.type !== "Identifier" ||
    typeof loopvar.value !== "string"
  ) {
    throw new PromptError(
      `プロンプト ${promptId} の for のループ変数は 1 つの名前にしてください`,
    );
  }
  return loopvar.value;
};

/** 使用する構文（変数・文字列・数・属性・length・比較・論理演算・if・for）のノードの子 */
const CHILDREN_OF: Record<string, ChildrenOf> = {
  Program: ({ node, scope }) => visitAll({ nodes: node.body, scope }),
  Identifier: () => [],
  StringLiteral: () => [],
  IntegerLiteral: () => [],
  MemberExpression: ({ node, scope }) => [
    { node: node.object, scope },
    ...(node.computed === true ? [{ node: node.property, scope }] : []),
  ],
  FilterExpression: ({ node, scope, promptId }) => {
    assertFilter({ node, promptId });
    return [{ node: node.operand, scope }];
  },
  BinaryExpression: ({ node, scope }) => [
    { node: node.left, scope },
    { node: node.right, scope },
  ],
  UnaryExpression: ({ node, scope }) => [{ node: node.argument, scope }],
  If: ({ node, scope }) => [
    { node: node.test, scope },
    ...visitAll({ nodes: node.body, scope }),
    ...visitAll({ nodes: node.alternate, scope }),
  ],
  For: ({ node, scope, promptId }) => [
    { node: node.iterable, scope },
    ...visitAll({
      nodes: node.body,
      scope: new Set([...scope, LOOP_NAME, loopVariable({ node, promptId })]),
    }),
    ...visitAll({ nodes: node.defaultBlock, scope }),
  ],
};

/** 使用する構文のノードと、その子を返却する関数を返却する。使用しない構文なら誤りにする */
const usedNode = ({
  node,
  promptId,
}: {
  node: unknown;
  promptId: string;
}): { node: AnyNode; childrenOf: ChildrenOf } => {
  const childrenOf = isNode(node) ? CHILDREN_OF[node.type] : undefined;
  if (!isNode(node) || childrenOf === undefined) {
    throw new PromptError(
      `プロンプト ${promptId} に使用しない構文 ${isNode(node) ? node.type : String(node)} があります`,
    );
  }
  return { node, childrenOf };
};

/** 変数のノードの名前（変数でなければ `undefined`） */
const identifierName = (node: AnyNode): string | undefined =>
  node.type === "Identifier" && typeof node.value === "string"
    ? node.value
    : undefined;

/** 構文木から、指定されていない変数の名前を集める。使用しない構文があれば誤りにする */
const collectUndefinedNames = (options: {
  program: Node;
  defined: ReadonlySet<string>;
  promptId: string;
}): string[] => {
  const { program, defined, promptId } = options;
  const missing = new Set<string>();
  const pending: Visit[] = [{ node: program, scope: new Set() }];
  for (let visit = pending.pop(); visit !== undefined; visit = pending.pop()) {
    const { node, childrenOf } = usedNode({ node: visit.node, promptId });
    const name = identifierName(node);
    if (
      name !== undefined &&
      !visit.scope.has(name) &&
      !BUILTIN_NAMES.has(name) &&
      !defined.has(name)
    ) {
      missing.add(name);
    }
    pending.push(...childrenOf({ node, scope: visit.scope, promptId }));
  }
  return [...missing].sort();
};

/** テンプレートを解析し、未定義の変数と使用しない構文を確かめる */
const parseChecked = (options: {
  source: string;
  defined: ReadonlySet<string>;
  promptId: string;
}): Template => {
  const { source, defined, promptId } = options;
  let template: Template;
  try {
    template = new Template(source);
  } catch (error) {
    throw new PromptError(
      `プロンプト ${promptId} の Jinja を解析できません: ${messageOf(error)}`,
    );
  }
  const missing = collectUndefinedNames({
    program: template.parsed,
    defined,
    promptId,
  });
  if (missing.length > 0) {
    throw new PromptError(
      `プロンプト ${promptId} に vars に無い変数があります: ${missing.join(", ")}`,
    );
  }
  return template;
};

/** 部品の使用条件 `when` を Jinja の真偽で評価する */
const evaluateWhen = (options: {
  when: string;
  values: Record<string, unknown>;
  promptId: string;
}): boolean => {
  const { when, values, promptId } = options;
  const template = parseChecked({
    source: when,
    defined: new Set(Object.keys(values)),
    promptId,
  });
  const body = template.parsed.body;
  const expression = body[0];
  if (
    body.length !== 1 ||
    expression === undefined ||
    expression.type === "If" ||
    expression.type === "For"
  ) {
    throw new PromptError(
      `プロンプト ${promptId} の when は {{ 式 }} を 1 つだけにしてください: ${when}`,
    );
  }
  // 同じ Environment に同じ名前を 2 回登録できないため、評価ごとに作る
  const env = new Environment();
  for (const [name, value] of Object.entries({
    true: true,
    false: false,
    none: null,
    ...values,
  })) {
    env.set(name, value);
  }
  return new Interpreter(env).evaluate(expression, env).__bool__().value;
};

/** 値がオブジェクトか */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** プロンプトファイルの種類 */
const PROMPT_KINDS: readonly string[] = ["instructions", "tool", "hook"];

/** 部品の本文の並びか */
const isPromptTexts = (value: unknown): value is PromptPart["texts"] =>
  Array.isArray(value) &&
  value.every(
    (text) =>
      isRecord(text) &&
      typeof text.lang === "string" &&
      typeof text.text === "string",
  );

/** プロンプトファイルの部品か */
const isPromptPart = (value: unknown): value is PromptPart =>
  isRecord(value) &&
  typeof value.id === "string" &&
  (value.when === undefined || typeof value.when === "string") &&
  isPromptTexts(value.texts);

/** 変数の定義か */
const isPromptVars = (value: unknown): value is PromptFile["vars"] =>
  value === undefined ||
  (isRecord(value) &&
    Object.values(value).every(
      (definition) =>
        isRecord(definition) &&
        (definition.required === undefined ||
          typeof definition.required === "boolean"),
    ));

/** 読み込んだ YAML がプロンプトファイルの形か */
const isPromptFile = (value: unknown): value is PromptFile =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.kind === "string" &&
  PROMPT_KINDS.includes(value.kind) &&
  typeof value.lang === "string" &&
  isPromptVars(value.vars) &&
  Array.isArray(value.parts) &&
  value.parts.every(isPromptPart);

/** `{root}/content/prompts/{id}.yaml` を読み込み、実行時に要る確認をして返却する */
export const loadPrompt = async (options: {
  root: string;
  id: string;
}): Promise<PromptFile> => {
  const { root, id } = options;
  const relative = `${PROMPTS_DIR}/${id}.yaml`;
  let raw: string;
  try {
    raw = await readFile(join(root, relative), "utf8");
  } catch (error) {
    throw new PromptError(
      `プロンプトファイル ${relative} を読み込めません: ${messageOf(error)}`,
    );
  }
  const value: unknown = parse(raw);
  if (!isRecord(value) || !Array.isArray(value.parts)) {
    throw new PromptError(
      `プロンプトファイル ${relative} に parts がありません`,
    );
  }
  if (value.id !== id) {
    throw new PromptError(
      `プロンプトファイル ${relative} の id がパスと一致しません: ${String(value.id)}`,
    );
  }
  if (!isPromptFile(value)) {
    throw new PromptError(
      `プロンプトファイル ${relative} の kind・lang・vars・parts の形が違います`,
    );
  }
  const prompt = value;
  for (const part of prompt.parts) {
    const langs = part.texts.map((text) => text.lang);
    if (!langs.includes(prompt.lang)) {
      throw new PromptError(
        `プロンプト ${id} の部品 ${part.id} に ${prompt.lang} の本文がありません`,
      );
    }
    if (new Set(langs).size !== langs.length) {
      throw new PromptError(
        `プロンプト ${id} の部品 ${part.id} で texts の言語が重なっています`,
      );
    }
  }
  return prompt;
};

/** 必須の変数を確かめ、指定されていない任意の変数を既定値（無ければ null）で埋める */
const fillValues = ({
  prompt,
  vars,
}: {
  prompt: PromptFile;
  vars: Record<string, unknown>;
}): Record<string, unknown> => {
  const definitions = Object.entries(prompt.vars ?? {});
  const missing = definitions.find(
    ([name, definition]) => definition.required === true && !(name in vars),
  );
  if (missing !== undefined) {
    throw new PromptError(
      `プロンプト ${prompt.id} の必須の変数 ${missing[0]} が指定されていません`,
    );
  }
  return {
    ...Object.fromEntries(
      definitions.map(([name, definition]) => [
        name,
        definition.default ?? null,
      ]),
    ),
    ...vars,
  };
};

/** 部品 1 つの `lang` の本文を描く。本文の末尾の改行は残す（project-index の prompt-doc の keep_trailing_newline と同じ） */
const renderPart = (options: {
  prompt: PromptFile;
  part: PromptPart;
  values: Record<string, unknown>;
}): string => {
  const { prompt, part, values } = options;
  const text = part.texts.find((item) => item.lang === prompt.lang)?.text;
  if (text === undefined) {
    throw new PromptError(
      `プロンプト ${prompt.id} の部品 ${part.id} に ${prompt.lang} の本文がありません`,
    );
  }
  const output = parseChecked({
    source: text,
    defined: new Set(Object.keys(values)),
    promptId: prompt.id,
  }).render(values);
  return text.endsWith("\n") && !output.endsWith("\n") ? `${output}\n` : output;
};

/** 変数を指定して、`when` が真の部品の `lang` の本文を並び順につなぐ */
export const renderPrompt = ({
  prompt,
  vars,
}: {
  prompt: PromptFile;
  vars: Record<string, unknown>;
}): string => {
  const values = fillValues({ prompt, vars });
  const rendered = prompt.parts
    .filter(
      (part) =>
        part.when === undefined ||
        evaluateWhen({ when: part.when, values, promptId: prompt.id }),
    )
    .map((part) => renderPart({ prompt, part, values }));
  // project-index の prompt-doc と同じく、区切り無しでつないで末尾の改行を除く
  return rendered.join("").replace(/\n+$/, "");
};
