import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { buildSite } from "../cli/build.ts";
import {
  collectCheckIssues,
  importBundledCode,
  validateSourceArgs,
} from "../cli/check.ts";
import { findConfigFile, requireConfig } from "../cli/config.ts";
import { CliError } from "../cli/errors.ts";
import { exportDocument } from "../cli/export.ts";
import {
  exportMarkdownFiles,
  markdownOutDir,
  writeMarkdownFiles,
} from "../cli/export-markdown.ts";
import { checkMarkdownSource } from "../cli/markdown-check.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import { checkArguments, type ToolInputSchema } from "./arguments.ts";
import {
  addTemplate,
  applyTemplate,
  listTemplates,
  resolveTemplatesDir,
} from "./templates.ts";

/** `mdmark serve` を起動したパッケージの直下から決める、配布物のフォルダ */
export type ServerRoots = {
  /** 書き出しに埋める配布物のフォルダ（`{パッケージの直下}/dist`） */
  distDir: string;
};

/** ツールの処理が使用する、呼び出しの作業のフォルダとサーバーが読み込む配布物の場所 */
export type ToolContext = ServerRoots & {
  /** 引数の `project_dir`。相対パスの引数と設定ファイルの探索の基準 */
  projectDir: string;
};

/** ツールの処理が返却する、JSON にする値 */
export type ToolOutput = {
  /** JSON の文字列にして 1 つのテキストで返却する値 */
  json: Record<string, unknown>;
};

/** ツール 1 つの名前・説明・引数の構造・処理 */
export type ToolDefinition = {
  name:
    | "export_html"
    | "export_markdown"
    | "build_site"
    | "check"
    | "list_templates"
    | "add_template"
    | "apply_template";
  /** 引数の構造。`tools/list` に JSON Schema として出し、引数を検査するものにも使用する */
  inputSchema: ToolInputSchema;
  /** 検査を通った引数で処理し、結果を返却する。利用者に見せる誤りは `CliError` を投げる */
  run: (args: {
    args: Record<string, unknown>;
    context: ToolContext;
  }) => Promise<ToolOutput>;
  /** `tools/list` に出すツールの annotations。インターフェース定義の `read_only`・`destructive` から導く */
  annotations:
    | { readOnlyHint: true }
    | { readOnlyHint: false; destructiveHint: boolean };
};

/** PreToolUse のフックが作業のフォルダの絶対パスを入れる引数の名前 */
export const PROJECT_DIR_ARG = "project_dir";

/** `project_dir` が無い・絶対パスでない・そのフォルダが無いときのツールのエラーの文 */
export const PROJECT_DIR_ERROR_MESSAGE =
  "引数 project_dir が無いか、ある作業のフォルダの絶対パスではありません。mdmark のプラグインを入れた Claude Code のセッションから呼んでください。";

/** 隠さない書き出しの引数の説明 */
const KEEP_TRACES_DESCRIPTION =
  "true のとき、開発用に mdmark の名前・HTML のコメント・バージョンを残して書き出す。省くと mdmark を使用していることを隠して書き出す";

/** 設定ファイルの引数の説明 */
const CONFIG_DESCRIPTION =
  "使用する設定ファイルのパス。省くと、セッションのフォルダから上へ mdmark.config.yaml を探す";

/** 文書を HTML に書き出す: 作業のフォルダを基準に `mdmark export` と同じ処理で書き出し、絶対パスと警告を返却する */
export const runExportHtml = async ({
  args,
  context,
}: {
  args: {
    file: string;
    out?: string | undefined;
    config?: string | undefined;
    keep_traces?: boolean | undefined;
  };
  context: ToolContext;
}): Promise<ToolOutput> => {
  const { out, warnings } = await exportDocument({
    cwd: context.projectDir,
    file: args.file,
    out: args.out,
    config: args.config,
    distDir: context.distDir,
    keepTraces: args.keep_traces,
  });
  return { json: { out, warnings } };
};

/** 文書を Markdown に書き出す: 作業のフォルダを基準に `mdmark export-markdown` と同じ処理で書き出し、Markdown と SVG の絶対パスと警告を返却する */
export const runExportMarkdown = async ({
  args,
  context,
}: {
  args: { file: string; out?: string | undefined; config?: string | undefined };
  context: ToolContext;
}): Promise<ToolOutput> => {
  const loaded = await requireConfig({
    cwd: context.projectDir,
    explicit: args.config,
  });
  const file = resolve(context.projectDir, args.file);
  try {
    await readFile(file);
  } catch {
    throw new CliError(
      `文書が無い: ${args.file} が見つかりません。文書のパスを修正してください。`,
    );
  }
  const defaults = markdownOutDir(file);
  const { markdown, images, warnings } = await exportMarkdownFiles({
    file,
    loaded,
    distDir: context.distDir,
  });
  const written = await writeMarkdownFiles({
    dir:
      args.out === undefined
        ? defaults.dir
        : resolve(context.projectDir, args.out),
    name: defaults.name,
    markdown,
    images,
  });
  return {
    json: { out: written.markdown, images: written.images, warnings },
  };
};

/** 複数の文書を 1 枚にまとめる: 作業のフォルダを基準に `mdmark build` と同じ処理でまとめ、絶対パス・文書の数・警告を返却する */
export const runBuildSite = async ({
  args,
  context,
}: {
  args: { config?: string | undefined; keep_traces?: boolean | undefined };
  context: ToolContext;
}): Promise<ToolOutput> => {
  const { out, docs, warnings } = await buildSite({
    cwd: context.projectDir,
    config: args.config,
    distDir: context.distDir,
    keepTraces: args.keep_traces,
  });
  return { json: { out, docs, warnings } };
};

/** 点検する: 作業のフォルダから設定ファイルを探し、`mdmark check` と同じずれの一覧を返却する。`base` を指定すると `change_together` の修正漏れも返却する。`text` か `file` と `key` を指定すると、`mdmark check --text`・`--file --key` と同じく指定した Markdown の記法だけを点検する */
export const runCheckTool = async ({
  args,
  context,
}: {
  args: {
    config?: string | undefined;
    base?: string | undefined;
    text?: string | undefined;
    file?: string | undefined;
    key?: string | undefined;
  };
  context: ToolContext;
}): Promise<ToolOutput> => {
  validateSourceArgs(args);
  if (args.text !== undefined || args.file !== undefined) {
    const issues = await checkMarkdownSource({
      cwd: context.projectDir,
      config: args.config,
      text: args.text,
      file: args.file,
      key: args.key,
      importCode: importBundledCode,
    });
    return { json: { issues } };
  }
  const path = await findConfigFile({
    cwd: context.projectDir,
    explicit: args.config,
  });
  const issues = await collectCheckIssues({
    path,
    options: {
      cwd: context.projectDir,
      explicit: args.config !== undefined,
      ...(args.base === undefined ? {} : { base: args.base }),
    },
  });
  return { json: { issues } };
};

/** `mdmark serve` のプロセスの環境変数から、テンプレートのフォルダを決める */
const templatesDir = (): string =>
  resolveTemplatesDir({ env: process.env, home: homedir() });

/** CSS のテンプレートの一覧を返却する: テンプレートのフォルダの索引の行を、CSS の絶対パスを付けて返却する */
export const runListTemplates = async (): Promise<ToolOutput> => {
  return { json: { templates: await listTemplates(templatesDir()) } };
};

/** CSS のテンプレートを登録する: `file` を作業のフォルダから解決し、テンプレートに登録する */
export const runAddTemplate = async ({
  args,
  context,
}: {
  args: {
    file: string;
    name: string;
    description: string;
    tags?: string[] | undefined;
    overwrite?: boolean | undefined;
  };
  context: ToolContext;
}): Promise<ToolOutput> => {
  const result = await addTemplate({
    dir: templatesDir(),
    source: resolve(context.projectDir, args.file),
    name: args.name,
    description: args.description,
    tags: args.tags ?? [],
    overwrite: args.overwrite ?? false,
  });
  return { json: result };
};

/** CSS のテンプレートを配置する: `dir` を作業のフォルダから解決し、テンプレートを配置する */
export const runApplyTemplate = async ({
  args,
  context,
}: {
  args: {
    name: string;
    dir?: string | undefined;
    overwrite?: boolean | undefined;
  };
  context: ToolContext;
}): Promise<ToolOutput> => {
  const result = await applyTemplate({
    dir: templatesDir(),
    name: args.name,
    cwd: context.projectDir,
    target:
      args.dir === undefined
        ? undefined
        : resolve(context.projectDir, args.dir),
    overwrite: args.overwrite ?? false,
  });
  return { json: result };
};

/** 検査を通った引数の文字列の値（無ければ `undefined`） */
const optionalText = ({
  args,
  key,
}: {
  args: Record<string, unknown>;
  key: string;
}): string | undefined => {
  const value = args[key];
  return typeof value === "string" ? value : undefined;
};

/** 検査を通った引数の必須の文字列の値 */
const requiredText = ({
  args,
  key,
}: {
  args: Record<string, unknown>;
  key: string;
}): string => {
  const value = args[key];
  if (typeof value !== "string") {
    throw new CliError(`引数 ${key} を文字列で指定してください。`);
  }
  return value;
};

/** 検査を通った引数の真偽の値（無ければ `undefined`） */
const optionalFlag = ({
  args,
  key,
}: {
  args: Record<string, unknown>;
  key: string;
}): boolean | undefined => {
  const value = args[key];
  return typeof value === "boolean" ? value : undefined;
};

/** 検査を通った引数の文字列の並び（無ければ `undefined`） */
const optionalTexts = ({
  args,
  key,
}: {
  args: Record<string, unknown>;
  key: string;
}): string[] | undefined => {
  const value = args[key];
  return Array.isArray(value)
    ? value.filter((item) => typeof item === "string")
    : undefined;
};

// CLI と同じ処理は、コマンドごとのファイルから呼ぶ。`src/cli/main.ts` は MCP サーバーを起動する側のため、import しない
/** 登録するツールの定義（どのツールも引数の `project_dir` を必須にし、`project_dir` は `inputSchema` に含めない） */
export const TOOLS: ToolDefinition[] = [
  {
    name: "export_html",
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        file: {
          type: "string",
          minLength: 1,
          description: "書き出す Markdown のパス",
        },
        out: { type: "string", description: "書き出す HTML のパス" },
        config: { type: "string", description: CONFIG_DESCRIPTION },
        keep_traces: { type: "boolean", description: KEEP_TRACES_DESCRIPTION },
      },
      required: ["file"],
      additionalProperties: false,
    },
    run: ({ args, context }) =>
      runExportHtml({
        args: {
          file: requiredText({ args, key: "file" }),
          out: optionalText({ args, key: "out" }),
          config: optionalText({ args, key: "config" }),
          keep_traces: optionalFlag({ args, key: "keep_traces" }),
        },
        context,
      }),
  },
  {
    name: "export_markdown",
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        file: {
          type: "string",
          minLength: 1,
          description: "書き出す Markdown のパス",
        },
        out: { type: "string", description: "出力のフォルダのパス" },
        config: { type: "string", description: CONFIG_DESCRIPTION },
      },
      required: ["file"],
      additionalProperties: false,
    },
    run: ({ args, context }) =>
      runExportMarkdown({
        args: {
          file: requiredText({ args, key: "file" }),
          out: optionalText({ args, key: "out" }),
          config: optionalText({ args, key: "config" }),
        },
        context,
      }),
  },
  {
    name: "build_site",
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        config: { type: "string", description: CONFIG_DESCRIPTION },
        keep_traces: { type: "boolean", description: KEEP_TRACES_DESCRIPTION },
      },
      required: [],
      additionalProperties: false,
    },
    run: ({ args, context }) =>
      runBuildSite({
        args: {
          config: optionalText({ args, key: "config" }),
          keep_traces: optionalFlag({ args, key: "keep_traces" }),
        },
        context,
      }),
  },
  {
    name: "check",
    inputSchema: {
      type: "object",
      properties: {
        config: { type: "string", description: CONFIG_DESCRIPTION },
        base: {
          type: "string",
          description:
            "修正漏れの検査に比べる基準の git の ref。省くと修正漏れを検査しない",
        },
        text: {
          type: "string",
          description:
            "点検する Markdown の文字列。base・file・key と一緒に指定できない",
        },
        file: {
          type: "string",
          minLength: 1,
          description:
            "Markdown をキーの値に持つ YAML のファイルのパス（project_dir からの相対パスか絶対パス）。key と一緒に指定する",
        },
        key: {
          type: "string",
          minLength: 1,
          description:
            "file の YAML の中で点検する文字列の値のキーのパス。. でキーを、[位置] で配列の要素をたどる（例 items[0].body）",
        },
      },
      required: [],
      additionalProperties: false,
    },
    run: ({ args, context }) =>
      runCheckTool({
        args: {
          config: optionalText({ args, key: "config" }),
          base: optionalText({ args, key: "base" }),
          text: optionalText({ args, key: "text" }),
          file: optionalText({ args, key: "file" }),
          key: optionalText({ args, key: "key" }),
        },
        context,
      }),
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_templates",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    run: () => runListTemplates(),
    annotations: { readOnlyHint: true },
  },
  {
    name: "add_template",
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        file: {
          type: "string",
          minLength: 1,
          description:
            "登録する CSS のパス（project_dir からの相対パスか絶対パス）",
        },
        name: {
          type: "string",
          minLength: 1,
          description:
            "テンプレートの名前。英小文字・数字・- の 1〜64 文字で、英小文字か数字で始まる",
        },
        description: {
          type: "string",
          minLength: 1,
          description: "どんな外観にする CSS か・どんな文書に向くか",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "探すときの単語。省くと空",
        },
        overwrite: {
          type: "boolean",
          description: "同じ名前のテンプレートを置き換えるか。既定は false",
        },
      },
      required: ["file", "name", "description"],
      additionalProperties: false,
    },
    run: ({ args, context }) =>
      runAddTemplate({
        args: {
          file: requiredText({ args, key: "file" }),
          name: requiredText({ args, key: "name" }),
          description: requiredText({ args, key: "description" }),
          tags: optionalTexts({ args, key: "tags" }),
          overwrite: optionalFlag({ args, key: "overwrite" }),
        },
        context,
      }),
  },
  {
    name: "apply_template",
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          minLength: 1,
          description: "配置するテンプレートの名前",
        },
        dir: {
          type: "string",
          minLength: 1,
          description:
            "配置先のフォルダ（project_dir からの相対パスか絶対パス）。省くと最も近い mdmark.config.yaml のフォルダ",
        },
        overwrite: {
          type: "boolean",
          description: "配置先の同じ名前のファイルを置き換えるか。既定は false",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
    run: ({ args, context }) =>
      runApplyTemplate({
        args: {
          name: requiredText({ args, key: "name" }),
          dir: optionalText({ args, key: "dir" }),
          overwrite: optionalFlag({ args, key: "overwrite" }),
        },
        context,
      }),
  },
];

/** `project_dir` の値が、あるフォルダの絶対パスか */
const isProjectDir = (value: unknown): value is string => {
  return (
    typeof value === "string" &&
    isAbsolute(value) &&
    statSync(value, { throwIfNoEntry: false })?.isDirectory() === true
  );
};

/** 引数を検査してツールの処理を呼び、結果か誤りを MCP のツールの結果にする。どの誤りでもサーバーを止めず、その呼び出しだけを `isError` にする */
export const callTool = async ({
  tool,
  roots,
  stderr,
  args: argsOption,
}: {
  /** 呼ぶツール */
  tool: ToolDefinition;
  /** 指定された引数 */
  args: unknown;
  /** サーバーの読み込む場所 */
  roots: ServerRoots;
  /** 標準エラーへ 1 行書く */
  stderr: (line: string) => void;
}): Promise<CallToolResult> => {
  const failure = (text: string): CallToolResult => ({
    content: [{ type: "text", text }],
    isError: true,
  });
  // 作業のフォルダは引数から取り出して前提に入れ、ツールの引数の検査には指定しない
  if (!isRecord(argsOption)) {
    return failure(PROJECT_DIR_ERROR_MESSAGE);
  }
  const { [PROJECT_DIR_ARG]: projectDir, ...args } = argsOption;
  if (!isProjectDir(projectDir)) {
    return failure(PROJECT_DIR_ERROR_MESSAGE);
  }
  const mismatch = checkArguments({ schema: tool.inputSchema, args });
  if (mismatch !== undefined) {
    return failure(mismatch);
  }
  try {
    const output = await tool.run({ args, context: { ...roots, projectDir } });
    return { content: [{ type: "text", text: JSON.stringify(output.json) }] };
  } catch (error) {
    if (error instanceof CliError) {
      return failure(error.message);
    }
    const message = error instanceof Error ? error.message : String(error);
    stderr(
      `[error] ${tool.name}: ${message}\n${error instanceof Error ? (error.stack ?? "") : ""}`,
    );
    return failure(message);
  }
};
