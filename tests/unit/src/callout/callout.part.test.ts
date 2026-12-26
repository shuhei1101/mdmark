import { expect, test } from "vitest";
import { innerHtml } from "../../helpers/html.ts";

/** 注意書きの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCallout = () => import("../../../../src/callout/callout.part.ts");

// 種類の class とタイトルを出す（正常系）
test("test_render_callout", async () => {
  // 準備
  const { renderCallout } = await loadCallout();
  // 実行
  const html = renderCallout({ kind: "warning", body: "<p>本文</p>" });
  // 検証
  expect(html).toContain(
    '<div class="markdown-alert markdown-alert-warning"><p class="markdown-alert-title"><span class="mdmark-label-text">警告</span></p>',
  );
});

// 折り畳みは details にする（正常系）
test("test_render_callout_when_collapsed", async () => {
  // 準備
  const { renderCallout } = await loadCallout();
  // 実行
  const html = renderCallout({
    kind: "note",
    collapsed: true,
    body: "<p>本文</p>",
  });
  // 検証
  expect(
    html.startsWith(
      '<div class="markdown-alert markdown-alert-note mdmark-fold"><p class="markdown-alert-title mdmark-fold-title"><span class="mdmark-label-text">補足</span></p><details class="mdmark-alert-details"><summary aria-label="補足"></summary>',
    ),
  ).toBe(true);
});

// タイトルの頭にスクリーンリーダー向けの種類の名前を配置する（正常系）
test("test_render_callout_when_titled", async () => {
  // 準備
  const { renderCallout } = await loadCallout();
  // 実行
  const html = renderCallout({
    kind: "tip",
    title: "設定を先に確認する",
    body: "<p>本文</p>",
  });
  // 検証
  expect(html).toContain(
    '<p class="markdown-alert-title"><span class="mdmark-label-text"><span class="mdmark-visually-hidden">ヒント: </span>設定を先に確認する</span></p>',
  );
});

// 開いた状態の折り畳みにする（正常系）
test("test_render_callout_when_open", async () => {
  // 準備
  const { renderCallout } = await loadCallout();
  // 実行
  const html = renderCallout({
    kind: "warning",
    collapsed: true,
    open: true,
    body: "<p>本文</p>",
  });
  // 検証
  expect(html).toContain('<details class="mdmark-alert-details" open>');
});

// 折り畳みの開閉の名前に、種類の名前とタイトルの文字を使用する（正常系）
test("test_render_callout_when_title_text", async () => {
  // 準備
  const { renderCallout } = await loadCallout();
  const reference =
    '<sup class="mdmark-fn-ref"><a class="mdmark-fn-link" href="#fn-1">1</a></sup>';
  // 実行
  const html = renderCallout({
    kind: "warning",
    collapsed: true,
    title: `古い設定${reference}`,
    titleText: "古い設定",
    body: "<p>本文</p>",
  });
  // 検証
  expect(html).toContain('<summary aria-label="警告: 古い設定"></summary>');
  expect(innerHtml({ html, needle: "mdmark-label-text" })).toContain(reference);
});
