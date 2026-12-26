import { afterEach, expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as ViewScopeModule from "../../../../src/views/view-scope.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** ビューの要素の範囲の判定を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadScope = () =>
  loadSource(
    import.meta.glob<typeof ViewScopeModule>(
      "../../../../src/views/view-scope.interact.ts",
    ),
  );

afterEach(() => {
  removeRoots();
});

/** 列の末尾の要素の中に、末尾の要素を持つ別のビューを配置した要素 */
const nestedViews = () => {
  const root = createRootFromHtml(
    `<div id="outer"><p class="item" id="outer-item"></p><div class="mdmark-view-column-footer"><div id="footer"><div id="inner"><p class="item" id="inner-item"></p><div class="mdmark-view-column-footer"><p class="item" id="inner-footer-item"></p></div></div></div></div></div>`,
  );
  return (id: string): HTMLElement =>
    defined(root.querySelector<HTMLElement>(`#${id}`));
};

// 自分のビューの末尾の要素の中のみを真にする（正常系）
test("test_is_in_column_footer", async () => {
  // 準備
  const { isInColumnFooter } = await loadScope();
  const find = nestedViews();
  const ids = ["outer-item", "footer", "inner-item", "inner-footer-item"];
  /** 要素ごとの判定 */
  const judge = (root: HTMLElement): boolean[] =>
    ids.map((id) => isInColumnFooter({ root, element: find(id) }));
  // 実行・検証
  expect(judge(find("outer"))).toEqual([false, true, true, true]);
  expect(judge(find("inner"))).toEqual([false, false, false, true]);
});

// 末尾の要素の中を除いて、該当する要素を選ぶ（正常系）
test("test_view_elements", async () => {
  // 準備
  const { viewElements } = await loadScope();
  const find = nestedViews();
  /** 選んだ要素の `id` */
  const idsIn = (root: HTMLElement): string[] =>
    viewElements({ root, selector: ".item" }).map(({ id }) => id);
  // 実行・検証
  expect(idsIn(find("outer"))).toEqual(["outer-item"]);
  expect(idsIn(find("inner"))).toEqual(["inner-item"]);
});
