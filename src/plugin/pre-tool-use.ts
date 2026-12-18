import { isRecord } from "../shared/narrow.logic.ts";
/** Claude Code がフックに指定する、セッションの作業のフォルダの絶対パスの環境変数 */
export const PROJECT_DIR_ENV = "CLAUDE_PROJECT_DIR";

/** Claude Code がプラグイン mdmark の MCP サーバー mdmark のツール名の前に付ける頭 */
export const TOOL_NAME_PREFIX = "mcp__plugin_mdmark_mdmark__";

/** `project_dir` を入れるツールの名前。`plugin/hooks/hooks.json` の PreToolUse の `matcher` は、この名前に `TOOL_NAME_PREFIX` を付けて `|` でつないだもの */
export const PROJECT_DIR_TOOLS = [
  "check",
  "export_html",
  "export_markdown",
  "build_site",
  "list_templates",
  "add_template",
  "apply_template",
];

/** `permissionDecision` の `allow` と一緒に返却する `permissionDecisionReason`。Claude Code はデバッグのログにだけ書く */
export const PERMISSION_DECISION_REASON =
  "mdmark のプラグインが作業のフォルダを project_dir に入れた";

/** 作業のフォルダを入れるツールの引数の名前 */
const PROJECT_DIR_ARG = "project_dir";

/** 標準入力の `tool_input` に作業のフォルダを `project_dir` で入れた `updatedInput` を、`permissionDecision` の `allow` と一緒に標準出力に 1 行書く。環境変数が無いか空なら何も書き込まない */
export const runPreToolUse = ({
  env,
  input,
  stdout,
}: {
  /** 環境変数 */
  env: NodeJS.ProcessEnv;
  /** 標準入力の文字列 */
  input: string;
  /** 標準出力へ 1 行書く */
  stdout: (line: string) => void;
}): 0 => {
  const projectDir = env[PROJECT_DIR_ENV];
  if (!projectDir) {
    return 0;
  }
  const parsed: unknown = JSON.parse(input);
  const toolInput =
    isRecord(parsed) && isRecord(parsed["tool_input"])
      ? parsed["tool_input"]
      : {};
  stdout(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
        permissionDecisionReason: PERMISSION_DECISION_REASON,
        updatedInput: { ...toolInput, [PROJECT_DIR_ARG]: projectDir },
      },
    }),
  );
  return 0;
};

// まとめた `plugin/scripts/pre-tool-use.js` を入口として実行されたときだけ、標準入力を読み込み切って実行する
if (import.meta.main) {
  const chunks: Buffer[] = [];
  const input: AsyncIterable<unknown> = process.stdin;
  for await (const chunk of input) {
    // 標準入力は文字列を指定しなければ Buffer の塊で届く
    chunks.push(
      typeof chunk === "string" || chunk instanceof Uint8Array
        ? Buffer.from(chunk)
        : Buffer.alloc(0),
    );
  }
  process.exitCode = runPreToolUse({
    env: process.env,
    input: Buffer.concat(chunks).toString("utf8"),
    stdout: (line) => {
      console.log(line);
    },
  });
}
