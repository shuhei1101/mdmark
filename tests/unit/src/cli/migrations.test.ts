import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse, parseDocument } from "yaml";
import type {
  MigrationStep,
  MigrationTarget,
  MigrationVersion,
} from "../../../../src/cli/migrations.ts";
import { errorOf } from "../../../checked.ts";
import { valueAt } from "../../../value-at.ts";
import { useTempDirs, writeFiles } from "../../helpers/cli.ts";
import { LONG_LIMIT } from "../../helpers/limits.ts";
import { placeStubbornCommand } from "../../helpers/stalled.ts";

/** 移行の手順の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadModule = () => import("../../../../src/cli/migrations.ts");

/** CLI の誤りを読み込む */
const loadMain = () => import("../../../../src/cli/main.ts");

const createTempDir = useTempDirs();

/** 設定の `legacy` を `renamed` に改める手順 */
const RENAME_STEP: MigrationStep = {
  op: "rename_key",
  description: "legacy を renamed に改める",
  file: "config",
  from: "legacy",
  to: "renamed",
};

/** `steps.yaml` の本文を作る（手順は 1 つ） */
const stepsYaml = (lines: string[]): string => {
  return ["steps:", ...lines, ""].join("\n");
};

/** 一時フォルダのパッケージに `migrations/{バージョン}/` のファイルを配置する */
const writeMigrations = async ({
  packageDir,
  files,
}: {
  packageDir: string;
  files: Record<string, string>;
}): Promise<void> => {
  const prefixed = Object.fromEntries(
    Object.entries(files).map(([path, text]) => [`migrations/${path}`, text]),
  );
  await writeFiles({ root: packageDir, files: prefixed });
};

/** 設定だけを持つ当て先と、設定ファイルの絶対パスを作る */
const createTarget = async ({
  config,
  overrides,
}: {
  config: string;
  overrides?: Partial<MigrationTarget>;
}): Promise<{ dir: string; target: MigrationTarget }> => {
  const dir = await createTempDir();
  await writeFiles({ root: dir, files: { "mdmark.config.yaml": config } });
  return {
    dir,
    target: {
      configPath: join(dir, "mdmark.config.yaml"),
      indexPath: undefined,
      documents: [],
      answers: new Map(),
      commandLimit: LONG_LIMIT,
      ...overrides,
    },
  };
};

/** バージョンと手順だけを持つ適用するバージョンを作る */
const createVersion = ({
  steps,
  version = "v0.5.0",
  dir = "/package/migrations/v0.5.0",
}: {
  steps: MigrationStep[];
  version?: string;
  dir?: string;
}): MigrationVersion => {
  return { version, dir, steps };
};

// 5 つの種類の手順をそのまま返却する（正常系）
test("test_validate_steps", async () => {
  // 準備
  const { validateSteps } = await loadModule();
  const raw = {
    steps: [
      {
        op: "rename_key",
        description: "a を b に改める",
        file: "config",
        from: "a",
        to: "b",
      },
      {
        op: "set_default",
        description: "diff を追加する",
        file: "config",
        key: "features.diff",
        value: true,
      },
      {
        op: "map_values",
        description: "出力先を解釈する",
        file: "config",
        key: "build.out",
        mapping: { "dist/docs.html": "dist/index.html" },
      },
      {
        op: "replace_mark",
        description: "マーカーを書き換える",
        from: "<!-- note -->",
        to: "<!-- callout -->",
      },
      {
        op: "call",
        description: "用語を移す",
        script: "move-terms.mjs",
        files: ["index"],
      },
    ],
  };
  // 実行
  const { steps, problems } = validateSteps({
    raw,
    file: "migrations/v0.5.0/steps.yaml",
  });
  // 検証
  expect(problems).toEqual([]);
  expect(steps).toHaveLength(5);
  expect(steps).toMatchObject(raw.steps);
});

// op の必須のプロパティが無いと合わないところを返却する（異常系）
test("test_validate_steps_when_required_missing", async () => {
  // 準備
  const { validateSteps } = await loadModule();
  const raw = {
    steps: [
      {
        op: "replace_mark",
        description: "マーカーを書き換える",
        from: "<!-- note -->",
      },
    ],
  };
  // 実行
  const { problems } = validateSteps({
    raw,
    file: "migrations/v0.5.0/steps.yaml",
  });
  // 検証
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("migrations/v0.5.0/steps.yaml");
  expect(problems[0]).toContain("steps[0].to");
});

// もう一度適用すると結果が変わる手順を拒む（異常系）
test("test_validate_steps_when_not_reapplicable", async () => {
  // 準備
  const { validateSteps } = await loadModule();
  const raw = {
    steps: [
      {
        op: "replace_mark",
        description: "マーカーを書き換える",
        from: "<!-- note -->",
        to: "<!-- note --> 追記",
      },
      {
        op: "map_values",
        description: "出力先を解釈する",
        file: "config",
        key: "build.out",
        mapping: { a: "b", b: "c" },
      },
    ],
  };
  // 実行
  const { problems } = validateSteps({
    raw,
    file: "migrations/v0.5.0/steps.yaml",
  });
  // 検証
  expect(problems).toHaveLength(2);
});

// 拡張子 .ts のスクリプトを拒む（異常系）
test("test_validate_steps_when_script_ts", async () => {
  // 準備
  const { validateSteps } = await loadModule();
  const raw = {
    steps: [
      {
        op: "call",
        description: "用語を移す",
        script: "move.ts",
        files: ["config"],
      },
    ],
  };
  // 実行
  const { problems } = validateSteps({
    raw,
    file: "migrations/v0.5.0/steps.yaml",
  });
  // 検証
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("steps[0].script");
});

// 範囲のバージョンだけを昇順に返却する（正常系）
test("test_load_migration_versions", async () => {
  // 準備
  const { loadMigrationVersions } = await loadModule();
  const packageDir = await createTempDir();
  const body = stepsYaml([
    "  - op: rename_key",
    "    description: legacy を renamed に改める",
    "    file: config",
    "    from: legacy",
    "    to: renamed",
  ]);
  await writeMigrations({
    packageDir,
    files: {
      "v0.3.0/steps.yaml": body,
      "v0.4.0/steps.yaml": body,
      "v0.10.0/steps.yaml": body,
      "next/steps.yaml": body,
      "no-steps.yaml": "entries: []\n",
    },
  });
  // 実行
  const versions = await loadMigrationVersions({
    packageDir,
    from: "v0.3.0",
    to: "v0.10.0",
  });
  // 検証
  expect(versions.map((item) => item.version)).toEqual(["v0.4.0", "v0.10.0"]);
  expect(versions[0]?.dir).toBe(join(packageDir, "migrations", "v0.4.0"));
  expect(versions[0]?.steps).toHaveLength(1);
});

// 構造の合わないバージョンがあれば CliError（異常系）
test("test_load_migration_versions_when_steps_invalid", async () => {
  // 準備
  const { loadMigrationVersions } = await loadModule();
  const { CliError } = await loadMain();
  const packageDir = await createTempDir();
  await writeMigrations({
    packageDir,
    files: {
      "v0.4.0/steps.yaml": stepsYaml([
        "  - description: op が無い",
        "    file: config",
        "    from: legacy",
        "    to: renamed",
      ]),
    },
  });
  // 実行
  const result = loadMigrationVersions({
    packageDir,
    from: "v0.3.0",
    to: "v0.5.0",
  });
  // 検証
  await expect(result).rejects.toBeInstanceOf(CliError);
  await expect(result).rejects.toThrow("migrations/v0.4.0/steps.yaml");
  await expect(result).rejects.toThrow("steps[0].op");
});

// バージョンのフォルダの外を指すスクリプトを拒む（異常系）
test("test_load_migration_versions_when_script_outside", async () => {
  // 準備
  const { loadMigrationVersions } = await loadModule();
  const { CliError } = await loadMain();
  const packageDir = await createTempDir();
  await writeMigrations({
    packageDir,
    files: {
      "v0.4.0/steps.yaml": stepsYaml([
        "  - op: call",
        "    description: 外のスクリプトを実行する",
        "    script: ../x.mjs",
        "    files: [config]",
      ]),
      "x.mjs": "process.exit(0);\n",
    },
  });
  // 実行
  const result = loadMigrationVersions({
    packageDir,
    from: "v0.3.0",
    to: "v0.5.0",
  });
  // 検証
  await expect(result).rejects.toBeInstanceOf(CliError);
});

// 同じ親の下で名前を変え、位置とコメントを保つ（正常系）
test("test_rename_key", async () => {
  // 準備
  const { renameKey } = await loadModule();
  const doc = parseDocument(
    [
      "build:",
      "  # 書き出す先",
      "  out: dist/docs.html",
      "  include: a.md",
      "",
    ].join("\n"),
  );
  // 実行
  const changed = renameKey({ doc, from: "build.out", to: "build.output" });
  // 検証
  expect(changed).toBe(true);
  expect(String(doc)).toBe(
    [
      "build:",
      "  # 書き出す先",
      "  output: dist/docs.html",
      "  include: a.md",
      "",
    ].join("\n"),
  );
});

// 新しいキーがあれば何もしない（正常系）
test("test_rename_key_when_already_renamed", async () => {
  // 準備
  const { renameKey } = await loadModule();
  const text = "build:\n  output: dist/docs.html\n";
  const doc = parseDocument(text);
  // 実行
  const changed = renameKey({ doc, from: "build.out", to: "build.output" });
  // 検証
  expect(changed).toBe(false);
  expect(String(doc)).toBe(text);
});

// 無いキーを追加する（正常系）
test("test_set_default", async () => {
  // 準備
  const { setDefault } = await loadModule();
  const doc = parseDocument("features:\n  print: true\n");
  // 実行
  const changed = setDefault({ doc, key: "features.diff", value: true });
  // 検証
  expect(changed).toBe(true);
  expect(doc.getIn(["features", "diff"])).toBe(true);
});

// あるキーは変えない（正常系）
test("test_set_default_when_present", async () => {
  // 準備
  const { setDefault } = await loadModule();
  const doc = parseDocument("features:\n  diff: false\n");
  // 実行
  const changed = setDefault({ doc, key: "features.diff", value: true });
  // 検証
  expect(changed).toBe(false);
  expect(doc.getIn(["features", "diff"])).toBe(false);
});

// 表にある値を替え、無い値は残す（正常系）
test("test_map_values", async () => {
  // 準備
  const { mapValues } = await loadModule();
  const doc = parseDocument(
    ["build:", "  include:", "    - docs/**/*.md", "    - a.md", ""].join("\n"),
  );
  // 実行
  const changed = mapValues({
    doc,
    key: "build.include",
    mapping: {
      "docs/**/*.md": "**/*.md",
    },
  });
  // 検証
  expect(changed).toBe(true);
  expect(doc.toJS()).toEqual({ build: { include: ["**/*.md", "a.md"] } });
});

// もう一度適用しても変わらない（正常系）
test("test_map_values_when_no_match", async () => {
  // 準備
  const { mapValues } = await loadModule();
  const mapping = { "docs/**/*.md": "**/*.md" };
  const doc = parseDocument("build:\n  include:\n    - docs/**/*.md\n");
  mapValues({ doc, key: "build.include", mapping });
  // 実行
  const changed = mapValues({ doc, key: "build.include", mapping });
  // 検証
  expect(changed).toBe(false);
});

// 全てのマーカーを書き換える（正常系）
test("test_replace_mark", async () => {
  // 準備
  const { replaceMark } = await loadModule();
  const text = "前\n<!-- note -->\n中\n<!-- note -->\n後\n";
  // 実行
  const replaced = replaceMark({
    text,
    from: "<!-- note -->",
    to: "<!-- callout -->",
  });
  // 検証
  expect(replaced).toBe("前\n<!-- callout -->\n中\n<!-- callout -->\n後\n");
});

// 設定・索引・文書を重なりなく返却する（正常系）
test("test_step_files", async () => {
  // 準備
  const { stepFiles } = await loadModule();
  const root = "/work";
  const target: MigrationTarget = {
    configPath: join(root, "mdmark.config.yaml"),
    indexPath: join(root, "docs", "index.yaml"),
    documents: [join(root, "docs", "a.md"), join(root, "docs", "b.md")],
    answers: new Map(),
    commandLimit: LONG_LIMIT,
  };
  const versions = [
    createVersion({
      steps: [
        {
          op: "rename_key",
          description: "索引のキーを改める",
          file: "index",
          from: "a",
          to: "b",
        },
        {
          op: "replace_mark",
          description: "マーカーを書き換える",
          from: "<!-- note -->",
          to: "<!-- callout -->",
        },
        {
          op: "call",
          description: "索引と文書を書き換える",
          script: "move.mjs",
          files: ["index", "documents"],
        },
      ],
    }),
  ];
  // 実行
  const files = stepFiles({ versions, target });
  // 検証
  expect(files).toHaveLength(4);
  expect(files[0]).toBe(target.configPath);
  expect(new Set(files)).toEqual(
    new Set([target.configPath, target.indexPath, ...target.documents]),
  );
});

// 索引が無ければ追加しない（正常系）
test("test_step_files_when_no_index", async () => {
  // 準備
  const { stepFiles } = await loadModule();
  const target: MigrationTarget = {
    configPath: "/work/mdmark.config.yaml",
    indexPath: undefined,
    documents: [],
    answers: new Map(),
    commandLimit: LONG_LIMIT,
  };
  const versions = [
    createVersion({
      steps: [
        {
          op: "rename_key",
          description: "索引のキーを改める",
          file: "index",
          from: "a",
          to: "b",
        },
      ],
    }),
  ];
  // 実行
  const files = stepFiles({ versions, target });
  // 検証
  expect(files).toEqual(["/work/mdmark.config.yaml"]);
});

// rename_key で設定のキーの名前を変えて書き込んで戻す（正常系）
test("test_apply_step", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const { dir, target } = await createTarget({
    config: "legacy: 1\ntitle: タイトル\n",
  });
  const version = createVersion({ steps: [RENAME_STEP] });
  // 実行
  await applyStep({ step: RENAME_STEP, version, target });
  // 検証
  const config: unknown = parse(
    await readFile(join(dir, "mdmark.config.yaml"), "utf8"),
  );
  expect(config).toEqual({ renamed: 1, title: "タイトル" });
});

// 手順が触らないフロー形式の並びの記載方法を残す（正常系）
test("test_apply_step_keeps_flow_style", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const { dir, target } = await createTarget({
    config: 'legacy: 1\nbuild:\n  include: ["**/*.md"]\n',
  });
  const version = createVersion({ steps: [RENAME_STEP] });
  // 実行
  await applyStep({ step: RENAME_STEP, version, target });
  // 検証
  const text = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  expect(text).toContain('include: ["**/*.md"]');
  expect(text).toContain("renamed: 1");
});

// ask の回答を YAML の値として追加する（正常系）
test("test_apply_step_when_asked", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const step: MigrationStep = {
    op: "set_default",
    description: "count を追加する",
    file: "config",
    key: "count",
    ask: "件数を入れてください",
  };
  const { dir, target } = await createTarget({
    config: "title: タイトル\n",
    overrides: {
      answers: new Map([[step, "3"]]),
      commandLimit: LONG_LIMIT,
    },
  });
  const version = createVersion({ steps: [step] });
  // 実行
  await applyStep({ step, version, target });
  // 検証
  const config: unknown = parse(
    await readFile(join(dir, "mdmark.config.yaml"), "utf8"),
  );
  expect(valueAt({ value: config, path: ["count"] })).toBe(3);
});

// 索引が無ければ file: index の手順は何もしない（正常系）
test("test_apply_step_when_index_missing", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const step: MigrationStep = {
    op: "rename_key",
    description: "索引のキーを改める",
    file: "index",
    from: "a",
    to: "b",
  };
  const { dir, target } = await createTarget({ config: "title: タイトル\n" });
  const version = createVersion({ steps: [step] });
  // 実行
  const result = applyStep({ step, version, target });
  // 検証
  await expect(result).resolves.toEqual([]);
  expect(await readFile(join(dir, "mdmark.config.yaml"), "utf8")).toBe(
    "title: タイトル\n",
  );
});

// スクリプトが 0 以外で終わると CliError（異常系）
test("test_apply_step_when_script_fails", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const { CliError } = await loadMain();
  const scriptDir = await createTempDir();
  await writeFiles({
    root: scriptDir,
    files: { "fail.mjs": "process.exit(1);\n" },
  });
  const step: MigrationStep = {
    op: "call",
    description: "設定をスクリプトで修正する",
    script: "fail.mjs",
    files: ["config"],
  };
  const { target } = await createTarget({ config: "title: タイトル\n" });
  const version = createVersion({
    steps: [step],
    version: "v0.5.0",
    dir: scriptDir,
  });
  // 実行
  const result = applyStep({ step, version, target });
  // 検証
  await expect(result).rejects.toBeInstanceOf(CliError);
  await expect(result).rejects.toThrow("v0.5.0");
  await expect(result).rejects.toThrow("設定をスクリプトで修正する");
  await expect(result).rejects.toThrow("1");
});

// call のスクリプトの標準出力の行を返却する（正常系）
test("test_apply_step_when_script_prints", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const scriptDir = await createTempDir();
  await writeFiles({
    root: scriptDir,
    files: {
      "print.mjs": 'process.stdout.write("a\\n\\nb\\n");\n',
    },
  });
  const step: MigrationStep = {
    op: "call",
    description: "設定をスクリプトで修正する",
    script: "print.mjs",
    files: ["config"],
  };
  const { target } = await createTarget({ config: "title: タイトル\n" });
  const version = createVersion({
    steps: [step],
    version: "v0.5.0",
    dir: scriptDir,
  });
  // 実行
  const lines = await applyStep({ step, version, target });
  // 検証
  expect(lines).toEqual(["a", "b"]);
});

// call のスクリプトの標準エラーの行を CliError のメッセージに続ける（異常系）
test("test_apply_step_when_script_fails_with_stderr", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const { CliError } = await loadMain();
  const scriptDir = await createTempDir();
  await writeFiles({
    root: scriptDir,
    files: {
      "fail.mjs":
        'process.stderr.write("行を分けてください\\n");\nprocess.exit(1);\n',
    },
  });
  const step: MigrationStep = {
    op: "call",
    description: "設定をスクリプトで修正する",
    script: "fail.mjs",
    files: ["config"],
  };
  const { target } = await createTarget({ config: "title: タイトル\n" });
  const version = createVersion({
    steps: [step],
    version: "v0.5.0",
    dir: scriptDir,
  });
  // 実行
  const error = await applyStep({ step, version, target }).catch(
    (caught: unknown) => caught,
  );
  // 検証
  expect(error).toBeInstanceOf(CliError);
  expect(errorOf(error).message.split("\n")[1]).toBe("行を分けてください");
});

// 終わらないスクリプトを強制終了し、上限と設定のキーを返却する（異常系）
test("test_apply_step_when_script_timed_out", async () => {
  // 準備
  const { applyStep } = await loadModule();
  const { CliError } = await loadMain();
  const scriptDir = await createTempDir();
  const command = await placeStubbornCommand({
    path: join(scriptDir, "stubborn.mjs"),
  });
  const step: MigrationStep = {
    op: "call",
    description: "設定をスクリプトで修正する",
    script: "stubborn.mjs",
    files: ["config"],
  };
  const { target } = await createTarget({
    config: "title: タイトル\n",
    overrides: { commandLimit: { sec: 1, key: "設定 timeouts.commandSec" } },
  });
  const version = createVersion({
    steps: [step],
    version: "v0.5.0",
    dir: scriptDir,
  });
  // 実行
  const error = await applyStep({ step, version, target }).catch(
    (caught: unknown) => caught,
  );
  // 検証
  expect(error).toBeInstanceOf(CliError);
  for (const expected of [
    "v0.5.0",
    "設定をスクリプトで修正する",
    "1 秒",
    "timeouts.commandSec",
  ]) {
    expect(errorOf(error).message).toContain(expected);
  }
  await command.waitGone();
});
