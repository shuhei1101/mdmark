import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { textAt, valueAt } from "../../../value-at.ts";

/** PreToolUse のフックを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPreToolUse = () => import("../../../../src/plugin/pre-tool-use.ts");

/** ツールの一覧を読み込む */
const loadTools = () => import("../../../../src/plugin/tools.ts");

/** フックの標準入力に指定する JSON を作る */
const createInput = (toolInput: Record<string, unknown>): string => {
  return JSON.stringify({
    hook_event_name: "PreToolUse",
    tool_name: "mcp__plugin_mdmark_mdmark__check",
    tool_input: toolInput,
  });
};

// project_dir を入れた updatedInput を allow と一緒に記載する（正常系）
test("test_run_pre_tool_use", async () => {
  // 準備
  const { PERMISSION_DECISION_REASON, runPreToolUse } = await loadPreToolUse();
  const stdout: string[] = [];
  // 実行
  const code = runPreToolUse({
    env: { CLAUDE_PROJECT_DIR: "/work" },
    input: createInput({ config: "a.yaml" }),
    stdout: (line) => stdout.push(line),
  });
  // 検証
  expect(code).toBe(0);
  expect(stdout).toHaveLength(1);
  const output: unknown = JSON.parse(stdout[0] ?? "");
  expect(
    valueAt({ value: output, path: ["hookSpecificOutput", "hookEventName"] }),
  ).toBe("PreToolUse");
  expect(
    valueAt({
      value: output,
      path: ["hookSpecificOutput", "permissionDecision"],
    }),
  ).toBe("allow");
  expect(
    valueAt({
      value: output,
      path: ["hookSpecificOutput", "permissionDecisionReason"],
    }),
  ).toBe(PERMISSION_DECISION_REASON);
  expect(
    valueAt({ value: output, path: ["hookSpecificOutput", "updatedInput"] }),
  ).toEqual({
    config: "a.yaml",
    project_dir: "/work",
  });
});

// エージェントが記載した project_dir を上書きする（正常系）
test("test_run_pre_tool_use_when_project_dir_given", async () => {
  // 準備
  const { runPreToolUse } = await loadPreToolUse();
  const stdout: string[] = [];
  // 実行
  runPreToolUse({
    env: { CLAUDE_PROJECT_DIR: "/work" },
    input: createInput({ project_dir: "/other" }),
    stdout: (line) => stdout.push(line),
  });
  // 検証
  const output: unknown = JSON.parse(stdout[0] ?? "");
  expect(
    valueAt({
      value: output,
      path: ["hookSpecificOutput", "updatedInput", "project_dir"],
    }),
  ).toBe("/work");
});

// 環境変数が無ければ何も書き込まない（正常系）
test("test_run_pre_tool_use_when_project_dir_unknown", async () => {
  // 準備
  const { runPreToolUse } = await loadPreToolUse();
  const stdout: string[] = [];
  // 実行
  const code = runPreToolUse({
    env: {},
    input: createInput({ config: "a.yaml" }),
    stdout: (line) => stdout.push(line),
  });
  // 検証
  expect(code).toBe(0);
  expect(stdout).toEqual([]);
});

// hooks.json の matcher が `PROJECT_DIR_TOOLS` のツールだけに該当する（正常系）
test("test_run_pre_tool_use_when_matcher", async () => {
  // 準備
  const { PROJECT_DIR_TOOLS, TOOL_NAME_PREFIX } = await loadPreToolUse();
  const { TOOLS } = await loadTools();
  const hooks: unknown = JSON.parse(
    await readFile(
      join(process.cwd(), "plugin", "hooks", "hooks.json"),
      "utf8",
    ),
  );
  // 実行
  const matcher = textAt({
    value: hooks,
    path: ["hooks", "PreToolUse", 0, "matcher"],
  });
  // 検証
  expect(matcher).toBe(
    PROJECT_DIR_TOOLS.map((name) => `${TOOL_NAME_PREFIX}${name}`).join("|"),
  );
  for (const name of PROJECT_DIR_TOOLS) {
    expect(new RegExp(matcher).test(`${TOOL_NAME_PREFIX}${name}`)).toBe(true);
  }
  expect([...PROJECT_DIR_TOOLS].sort()).toEqual([
    "add_template",
    "apply_template",
    "build_site",
    "check",
    "export_html",
    "export_markdown",
    "list_templates",
  ]);
  expect([...PROJECT_DIR_TOOLS].sort()).toEqual(
    TOOLS.map((tool) => tool.name).sort(),
  );
});
