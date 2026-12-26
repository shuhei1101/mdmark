import { expect, test } from "vitest";

/** 索引のパスの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPaths = () => import("../../../../src/knowledge/paths.ts");

// 符号化・?・# を持つ相対リンクを解く（正常系）
test("test_resolve_link", async () => {
  // 準備
  const { resolveLink } = await loadPaths();
  // 実行
  const encoded = resolveLink({
    fromPath: "使い方/guide.md",
    href: "../%E8%A8%AD%E8%A8%88/arch.md?v=1#top",
  });
  const sibling = resolveLink({ fromPath: "使い方/guide.md", href: "./x.md" });
  // 検証
  expect(encoded).toBe("設計/arch.md");
  expect(sibling).toBe("使い方/x.md");
});

// 索引の外・URL・# だけは参照にしない（正常系）
test("test_resolve_link_when_outside", async () => {
  // 準備
  const { resolveLink } = await loadPaths();
  const hrefs = ["../../a.md", "https://example.com/a.md", "#top", "/a.md"];
  // 実行・検証
  for (const href of hrefs) {
    expect(resolveLink({ fromPath: "使い方/guide.md", href })).toBeUndefined();
  }
});

// 別のフォルダの文書への相対パスを作る（正常系）
test("test_relative_href", async () => {
  // 準備
  const { relativeHref } = await loadPaths();
  // 実行
  const cases = [
    relativeHref({ fromPath: "設計/arch.md", toPath: "api.md" }),
    relativeHref({ fromPath: "設計/arch.md", toPath: "使い方/guide.md" }),
    relativeHref({ fromPath: "設計/arch.md", toPath: "設計/b.md" }),
    relativeHref({ fromPath: undefined, toPath: "api.md" }),
  ];
  // 検証
  expect(cases).toEqual(["../api.md", "../使い方/guide.md", "b.md", "api.md"]);
});

// .mark.md で終わるパスだけを mdmark の文書とする（正常系）
test("test_is_mark_markdown", async () => {
  // 準備
  const { isMarkMarkdown } = await loadPaths();
  // 実行
  const results = [
    "docs/a.mark.md",
    "C:\\w\\b.mark.md",
    "a.md",
    "a.mark.md.bak",
    "amark.md",
  ].map((path) => isMarkMarkdown(path));
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// . と空の要素を除く（正常系）
test("test_normalize_path", async () => {
  // 準備
  const { normalizePath } = await loadPaths();
  // 実行
  const paths = ["./a//b.md", "a/./b.md", "a.md"].map(normalizePath);
  // 検証
  expect(paths).toEqual(["a/b.md", "a/b.md", "a.md"]);
});

// フォルダと最後の拡張子を除く（正常系）
test("test_file_title", async () => {
  // 準備
  const { fileTitle } = await loadPaths();
  // 実行
  const titles = ["使い方/guide.md", "a.mark.md", ".env", "README"].map(
    fileTitle,
  );
  // 検証
  expect(titles).toEqual(["guide", "a.mark", ".env", "README"]);
});

// 基準の文書と描く文書のフォルダの違いを補う（正常系）
test("test_rebase_href", async () => {
  // 準備
  const { rebaseHref } = await loadPaths();
  const hrefs = ["./steps.md?v=1#top", "../README.md", "img/"];
  const rebase = (basePath: string | undefined): string[] =>
    hrefs.map((href) =>
      rebaseHref({ href, basePath, ownPath: "docs/guide.md" }),
    );
  // 実行・検証
  expect(rebase(undefined)).toEqual([
    "../steps.md?v=1#top",
    "../../README.md",
    "../img/",
  ]);
  expect(rebase("ref/glossary.md")).toEqual([
    "../ref/steps.md?v=1#top",
    "../README.md",
    "../ref/img/",
  ]);
});

// # のみのリンク先に基準の文書のパスを補う（正常系）
test("test_rebase_href_when_hash_only", async () => {
  // 準備
  const { rebaseHref } = await loadPaths();
  // 実行
  const results = [undefined, "docs/guide.md", "ref/glossary.md"].map(
    (basePath) =>
      rebaseHref({ href: "#top", basePath, ownPath: "docs/guide.md" }),
  );
  // 検証
  expect(results).toEqual(["#top", "#top", "../ref/glossary.md#top"]);
});

// URL と / で始まるパスを変えない（正常系）
test("test_rebase_href_when_absolute", async () => {
  // 準備
  const { rebaseHref } = await loadPaths();
  const hrefs = [
    "https://example.com/a",
    "mailto:a@example.com",
    "/a.md",
    "//example.com/a",
  ];
  // 実行・検証
  for (const href of hrefs) {
    expect(
      rebaseHref({ href, basePath: "ref/a.md", ownPath: "docs/guide.md" }),
    ).toBe(href);
  }
});
