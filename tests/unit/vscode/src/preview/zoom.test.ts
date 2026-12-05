import { expect, test } from "vitest";

/** プレビューの倍率の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadZoom = () => import("../../../../../vscode/src/preview/zoom.ts");

// 1 段階ずつ移し、reset は既定に戻す（正常系）
test("test_next_zoom", async () => {
  // 準備
  const { nextZoom } = await loadZoom();
  // 実行
  const zoomIn = nextZoom({ level: 1, action: "in" });
  const zoomOut = nextZoom({ level: 1, action: "out" });
  const reset = nextZoom({ level: 2.5, action: "reset" });
  // 検証
  expect([zoomIn, zoomOut, reset]).toEqual([1.1, 0.9, 1]);
});

// 上限で拡大・下限で縮小すると移さない（正常系）
test("test_next_zoom_when_at_limit", async () => {
  // 準備
  const { nextZoom } = await loadZoom();
  // 実行
  const atMax = nextZoom({ level: 3, action: "in" });
  const atMin = nextZoom({ level: 0.5, action: "out" });
  // 検証
  expect(atMax).toBeUndefined();
  expect(atMin).toBeUndefined();
});

// 段階の間の倍率からは隣の段階へ移す（正常系）
test("test_next_zoom_when_between_levels", async () => {
  // 準備
  const { nextZoom } = await loadZoom();
  // 実行
  const zoomIn = nextZoom({ level: 1.05, action: "in" });
  const zoomOut = nextZoom({ level: 1.05, action: "out" });
  // 検証
  expect([zoomIn, zoomOut]).toEqual([1.1, 1]);
});

// 段階にある値だけをそのまま使用する（正常系）
test("test_normalize_zoom", async () => {
  // 準備
  const { normalizeZoom } = await loadZoom();
  // 実行
  const results = [1.25, 1.3, "1.25", undefined].map((value) =>
    normalizeZoom(value),
  );
  // 検証
  expect(results).toEqual([1.25, 1, 1, 1]);
});
