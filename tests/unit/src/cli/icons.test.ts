import { expect, test } from "vitest";

/** アイコンの形状を集める処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadIcons = () => import("../../../../src/cli/icons.ts");

// まとめていない名前の構造だけを取り出す（正常系）
test("test_collect_icon_nodes", async () => {
  // 準備
  const { collectIconNodes } = await loadIcons();
  const markdowns = [
    "`icon:sailboat` と `icon:flag`",
    "`icon:no-such-icon` と `icon:sailboat`",
  ];
  // 実行
  const result = collectIconNodes({ markdowns });
  // 検証
  expect(Object.keys(result.icons)).toEqual(["sailboat"]);
  expect(result.icons["sailboat"]?.[0]?.[0]).toBe("path");
  expect(result.missing).toEqual(["no-such-icon"]);
});

// map の図のアイコンと種類のアイコンも取り出す（正常系）
test("test_collect_icon_nodes_when_map", async () => {
  // 準備
  const { collectIconNodes } = await loadIcons();
  const markdown = [
    "<!-- map -->",
    "",
    "```mermaid",
    "flowchart LR",
    '  A@{ icon: "logos:aws-lambda", label: "関数" }',
    '  B@{ icon: "fa:no-such-icon", label: "外部" }',
    "  C{分岐}",
    "  A --> C",
    "  B --> C",
    "```",
    "",
    "<!-- /map -->",
    "",
    "```mermaid",
    "architecture-beta",
    "  service s(logos:aws-s3)[保存]",
    "```",
    "",
  ].join("\n");
  // 実行
  const result = collectIconNodes({
    markdowns: [markdown],
    mapKinds: {
      step: { label: "処理", icon: "cog" },
    },
  });
  // 検証
  expect(Object.keys(result.icons).sort()).toEqual(
    ["archive", "box", "cog", "zap"].sort(),
  );
  expect(result.icons["split"]).toBeUndefined();
  expect(result.missing).toEqual([]);
});
