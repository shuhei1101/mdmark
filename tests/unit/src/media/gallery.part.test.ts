import { expect, test } from "vitest";
import { innerHtml } from "../../helpers/html.ts";

/** ギャラリーの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadGallery = () => import("../../../../src/media/gallery.part.ts");

/** 中身の差し込みインターフェースの処理を読み込む */
const loadOwn = () => import("../../../../src/shared/own.logic.ts");

// 列の数を style に配置し、中身を格子に入れる（正常系）
test("test_render_gallery", async () => {
  // 準備
  const { renderGallery } = await loadGallery();
  const { SLOT_MARKER } = await loadOwn();
  // 実行
  const html = renderGallery({ cols: 3, body: SLOT_MARKER });
  // 検証
  expect(
    html.startsWith(
      '<div class="mdmark-gallery" style="--mdmark-gallery-cols: 3"><div class="mdmark-gallery-grid">',
    ),
  ).toBe(true);
  expect(innerHtml({ html, needle: 'class="mdmark-gallery-grid"' })).toBe(
    SLOT_MARKER,
  );
});
