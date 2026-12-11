import { join } from "node:path";
import { expect, test } from "vitest";
import type * as AliasesModule from "../../../../src/cli/aliases.ts";
import type { LoadedConfig } from "../../../../src/cli/config.ts";
import { unchecked } from "../../../unchecked.ts";
import { useTempDirs, writeFiles } from "../../helpers/cli.ts";

/** 設定の aliases の YAML を読み込む処理を読み込む（ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む。実装が無い間は各テストが個別に失敗する） */
const loadAliasesModule = (): Promise<typeof AliasesModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/cli/aliases.ts",
      import.meta.url,
    ).href
  );

const createTempDir = useTempDirs();

/** `command` の種類の行 */
const row = ({
  paths,
  extra = {},
}: {
  paths: string[];
  extra?: Record<string, unknown>;
}): Record<string, unknown> => {
  return {
    id: "records",
    paths,
    alias_type: "command",
    ...extra,
  };
};

/** 読み込んだ設定を作る */
const createLoaded = ({
  dir,
  config,
}: {
  dir: string;
  config: Record<string, unknown>;
}) => {
  return unchecked<LoadedConfig>({
    path: join(dir, "mdmark.config.yaml"),
    dir,
    config,
  });
};

// 行の paths の YAML を読み込んでエイリアスを作る（正常系）
test("test_load_aliases", async () => {
  // 準備
  const { loadAliases } = await loadAliasesModule();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "aliases/commands.yaml": [
        "items:",
        "  - id: run-test",
        "    name: テストを実行する",
        "    command: npm test",
        "",
      ].join("\n"),
      "aliases/servers.yaml": [
        "items:",
        "  - id: dev-server",
        "    name: 開発サーバー",
        "    url: http://127.0.0.1:8767/",
        "",
      ].join("\n"),
    },
  });
  const loaded = createLoaded({
    dir,
    config: {
      aliases: [
        row({ paths: ["aliases/commands.yaml"], extra: { records: "items" } }),
        row({
          paths: ["aliases/servers.yaml"],
          extra: {
            id: "servers",
            alias_type: "env",
            records: "items",
          },
        }),
      ],
    },
  });
  // 実行
  const result = await loadAliases(loaded);
  // 検証
  expect(result.issues).toEqual([]);
  expect(result.aliases).toHaveLength(1);
  expect(result.aliases?.[0]).toMatchObject({
    alias_type: "command",
    id: "run-test",
  });
  expect(result.files).toEqual([
    join(dir, "aliases/commands.yaml"),
    join(dir, "aliases/servers.yaml"),
  ]);
});

// 該当するファイルが無い行を alias_no_files にする（異常系）
test("test_load_aliases_when_no_files", async () => {
  // 準備
  const { loadAliases } = await loadAliasesModule();
  const dir = await createTempDir();
  const loaded = createLoaded({
    dir,
    config: { aliases: [row({ paths: ["missing/*.yaml"] })] },
  });
  // 実行
  const result = await loadAliases(loaded);
  // 検証
  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]?.kind).toBe("alias_no_files");
  expect(result.issues[0]?.where).toBe("aliases[0].paths");
  expect(result.issues[0]?.message).toContain("missing/*.yaml");
});

// YAML として読み込めないファイルを alias_unreadable にして使用しない（異常系）
test("test_load_aliases_when_unreadable", async () => {
  // 準備
  const { loadAliases } = await loadAliasesModule();
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "aliases/a.yaml": "items: [1, 2\n",
      "aliases/b.yaml": "id: run-test\nname: テストを流す\ncommand: npm test\n",
    },
  });
  const loaded = createLoaded({
    dir,
    config: { aliases: [row({ paths: ["aliases/*.yaml"] })] },
  });
  // 実行
  const result = await loadAliases(loaded);
  // 検証
  const unreadable = result.issues.filter(
    (issue) => issue.kind === "alias_unreadable",
  );
  expect(unreadable).toHaveLength(1);
  expect(unreadable[0]?.file).toBe("aliases/a.yaml");
  expect(result.aliases?.map((alias) => alias.id)).toEqual(["run-test"]);
  expect(result.files).toEqual([
    join(dir, "aliases/a.yaml"),
    join(dir, "aliases/b.yaml"),
  ]);
});

// enabled が false の行と null の行は読み込まない（正常系）
test("test_load_aliases_when_disabled_or_null", async () => {
  // 準備
  const { loadAliases } = await loadAliasesModule();
  const dir = await createTempDir();
  const loaded = createLoaded({
    dir,
    config: {
      aliases: [
        row({ paths: ["none/*.yaml"], extra: { enabled: false } }),
        null,
      ],
    },
  });
  // 実行
  const result = await loadAliases(loaded);
  // 検証
  expect(result.issues).toEqual([]);
  expect(result.aliases).toEqual([]);
});

// 設定に aliases が無ければ何も読み込まない（正常系）
test("test_load_aliases_when_no_aliases", async () => {
  // 準備
  const { loadAliases } = await loadAliasesModule();
  const dir = await createTempDir();
  const loaded = createLoaded({ dir, config: {} });
  // 実行
  const result = await loadAliases(loaded);
  // 検証
  expect(result.aliases).toBeUndefined();
  expect(result.issues).toEqual([]);
  expect(result.files).toEqual([]);
});
