import { expect, test } from "vitest";
import type * as ShortenModule from "../../../../src/shared/shorten.logic.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 文字の省略の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadShorten = () =>
  loadSource(
    import.meta.glob<typeof ShortenModule>(
      "../../../../src/shared/shorten.logic.ts",
    ),
  );

// 上限を超えた分を省く（正常系）
test("test_shorten_text", async () => {
  // 準備
  const { shortenText } = await loadShorten();
  // 実行・検証
  expect(
    ["abc", "abcd", "ab😀d"].map((text) => shortenText({ text, max: 3 })),
  ).toEqual(["abc", "abc…", "ab😀…"]);
});
