import { afterEach, expect, test } from "vitest";
import type * as TableInsetModule from "../../../../src/table/table-inset.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 余白と罫線の幅の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadInset = () =>
  loadSource(
    import.meta.glob<typeof TableInsetModule>(
      "../../../../src/table/table-inset.interact.ts",
    ),
  );

afterEach(() => {
  removeRoots();
});

// 左右の余白と罫線の幅のみを合計する（正常系）
test("test_inset_of", async () => {
  // 準備
  const { insetOf } = await loadInset();
  const element = createRootFromHtml("");
  element.style.cssText =
    "padding: 50px 5px 50px 3px; border: 0 solid; border-width: 40px 2px 40px 1px";
  // 実行・検証
  expect(insetOf(element)).toBe(11);
});

// ページに無い要素の数にならない値は 0 として数える（正常系）
test("test_inset_of_when_disconnected", async () => {
  // 準備
  const { insetOf } = await loadInset();
  const element = document.createElement("div");
  element.style.cssText = "padding: 0 5px; border: 1px solid";
  // 実行・検証
  expect(insetOf(element)).toBe(0);
});
