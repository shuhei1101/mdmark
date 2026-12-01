import { expect, test } from "vitest";

/** ページの設定のマーカーの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPage = () => import("../../../../src/render/page.ts");

// 記載できるキーと値を読み込む（正常系）
test("test_read_page_settings", async () => {
  // 準備
  const { readPageSettings } = await loadPage();
  // 実行
  const settings = readPageSettings([
    { scheme: "dark", theme: "theme-slate", toc: { mode: "fixed" } },
  ]);
  // 検証
  expect(settings).toEqual({
    scheme: "dark",
    theme: "theme-slate",
    toc: "fixed",
  });
});

// 後に記載した値を使用する（正常系）
test("test_read_page_settings_when_repeated", async () => {
  // 準備
  const { readPageSettings } = await loadPage();
  // 実行
  const settings = readPageSettings([
    { scheme: "dark", toc: { mode: "fixed" } },
    { toc: { mode: "hover" } },
  ]);
  // 検証
  expect(settings).toEqual({ scheme: "dark", toc: "hover" });
});

// 動画の既定の幅を読み込む（正常系）
test("test_read_page_settings_when_media_width", async () => {
  // 準備
  const { readPageSettings } = await loadPage();
  // 実行
  const settings = readPageSettings([
    { media: { width: "80%" } },
    { scheme: "dark" },
  ]);
  // 検証
  expect(settings).toEqual({ mediaWidth: "80%", scheme: "dark" });
});

// 動画と画像の高さの上限を読み込み、後に記載した値を使用する（正常系）
test("test_read_page_settings_when_media_max_height", async () => {
  // 準備
  const { readPageSettings } = await loadPage();
  // 実行
  const settings = readPageSettings([
    { media: { width: "80%", "max-height": "60%" } },
    { media: { "max-height": "100%" } },
  ]);
  // 検証
  expect(settings).toEqual({ mediaWidth: "80%", mediaMaxHeight: "100%" });
});
