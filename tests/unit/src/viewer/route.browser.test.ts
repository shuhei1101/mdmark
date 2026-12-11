import { expect, test } from "vitest";

/** 描いた文書のリンクを書き換える処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRoute = () => import("../../../../src/viewer/route.ts");

// 文書間のリンク・見出しのアンカー・含まれないリンクを分けて記載する（正常系）
test("test_rewrite_links", async () => {
  // 準備
  const { rewriteLinks } = await loadRoute();
  const root = document.createElement("div");
  root.innerHTML = [
    '<a href="../リファレンス/api.md#mount">api</a>',
    '<a href="#描く">描く</a>',
    '<a href="../下書き/メモ.md">メモ</a>',
    '<a href="https://example.com/">外</a>',
  ].join("");
  const paths = new Set(["使い方/guide.md", "リファレンス/api.md"]);
  // 実行
  rewriteLinks({ root, docPath: "使い方/guide.md", paths });
  // 検証
  const links = [...root.querySelectorAll("a")];
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "#/リファレンス/api.md#mount",
    "#/使い方/guide.md#描く",
    "../下書き/メモ.md",
    "https://example.com/",
  ]);
  expect(links.map((link) => link.getAttribute("data-doc-path"))).toEqual([
    "リファレンス/api.md",
    null,
    null,
    null,
  ]);
});

const ENTRY = "README.md";
const PATHS: ReadonlySet<string> = new Set([ENTRY, "使い方/guide.md"]);

// 文書と見出しを読み込む（正常系）
test("test_resolve_route", async () => {
  // 準備
  const { resolveRoute } = await loadRoute();
  const hash = "#/%E4%BD%BF%E3%81%84%E6%96%B9/guide.md#%E6%8F%8F%E3%81%8F";
  // 実行
  const route = resolveRoute({ hash, paths: PATHS, entry: ENTRY });
  // 検証
  expect(route).toEqual({
    path: "使い方/guide.md",
    heading: "描く",
    missing: false,
  });
});

// # が無いと entry（正常系）
test("test_resolve_route_when_no_hash", async () => {
  // 準備
  const { resolveRoute } = await loadRoute();
  // 実行
  const route = resolveRoute({ hash: "", paths: PATHS, entry: ENTRY });
  // 検証
  expect(route).toEqual({ path: ENTRY, heading: null, missing: false });
});

// #/ で始まらない # は文書の指定にしない（正常系）
test("test_resolve_route_when_heading_only", async () => {
  // 準備
  const { resolveRoute } = await loadRoute();
  // 実行
  const route = resolveRoute({ hash: "#描く", paths: PATHS, entry: ENTRY });
  // 検証
  expect(route).toEqual({ path: ENTRY, heading: null, missing: false });
});

// 1 枚に無い文書は entry で missing（正常系）
test("test_resolve_route_when_missing_document", async () => {
  // 準備
  const { resolveRoute } = await loadRoute();
  // 実行
  const route = resolveRoute({
    hash: "#/下書き/メモ.md",
    paths: PATHS,
    entry: ENTRY,
  });
  // 検証
  expect(route).toEqual({ path: ENTRY, heading: null, missing: true });
});
