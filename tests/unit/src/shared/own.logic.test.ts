import { expect, test } from "vitest";

/** マーカーを付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadOwn = () => import("../../../../src/shared/own.logic.ts");

// 全ての開始タグにマーカーを付け、閉じタグと文字はそのままにする（正常系）
test("test_mark_own", async () => {
  // 準備
  const { markOwn } = await loadOwn();
  const html = '<div class="a"><p>x &lt;y&gt;</p></div>';
  // 実行
  const marked = markOwn({ html, nonce: "n1" });
  // 検証
  expect(marked).toBe(
    '<div data-mdmark-own="n1" class="a"><p data-mdmark-own="n1">x &lt;y&gt;</p></div>',
  );
});

// 保留した HTML を、検査の後に番号の位置へ戻す（正常系）
test("test_hold_html", async () => {
  // 準備
  const { holdHtml, restoreHeld } = await loadOwn();
  const held: string[] = [];
  // 実行
  const marks = ["<b>1</b>", "<i>$&</i>"].map((html) =>
    holdHtml({ html, held, nonce: "n1" }),
  );
  const body = `<p>${String(marks[1])}と${String(marks[0])}</p>`;
  // 検証
  expect(held).toEqual(["<b>1</b>", "<i>$&</i>"]);
  expect(body).not.toMatch(/<[bi]>/);
  expect(restoreHeld({ html: body, held, nonce: "n1" })).toBe(
    "<p><i>$&</i>と<b>1</b></p>",
  );
});

// 値の異なるマーカーと、保留が無い HTML はそのまま返却する（正常系）
test("test_restore_held_when_not_held", async () => {
  // 準備
  const { holdHtml, restoreHeld } = await loadOwn();
  const other = holdHtml({ html: "<b>1</b>", held: [], nonce: "n2" });
  // 実行・検証
  expect(restoreHeld({ html: other, held: ["<i>2</i>"], nonce: "n1" })).toBe(
    other,
  );
  expect(restoreHeld({ html: "<p>a</p>", held: [], nonce: "n1" })).toBe(
    "<p>a</p>",
  );
});
