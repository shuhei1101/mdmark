import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 図のマーカーの外部ライブラリを読み込めない通知ブロックは、タイトルが「この図を表示できません」になる（異常系（Figure））
test("test_figure", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--figure" });
  // 検証
  const notice = page.locator(".mdmark-notice");
  await expect(notice.getAttribute("role")).resolves.toBe("status");
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "この図を表示できません",
  );
  await expect(notice.locator("p code").innerText()).resolves.toBe("chart");
  await expect(notice.locator("p").innerText()).resolves.toBe(
    "表示に使用するライブラリ（chart）を読み込めませんでした。ネットワークにつながっているかを確認して、ページを再読み込みしてください。",
  );
});

// 図でないマーカーの通知ブロックは、タイトルが「この箇所を表示できません」になる（異常系（Block））
test("test_block", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--block" });
  // 検証
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "この箇所を表示できません",
  );
  await expect(page.locator(".mdmark-notice p code").innerText()).resolves.toBe(
    "tabs",
  );
});

// マーカーの名前が枠の幅を超えても、名前が枠の中で折り返し、横スクロールが出ない（異常系（LongName））
test("test_long_name", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--long-name" });
  // 検証
  const layout = await page.evaluate(() => {
    const notice = document.querySelector(".mdmark-notice");
    const code = document.querySelector(".mdmark-notice code");
    if (!notice || !code) {
      throw new Error("通知ブロックが描かれていない");
    }
    const noticeBox = notice.getBoundingClientRect();
    const codeBoxes = [...code.getClientRects()];
    return {
      codeLines: codeBoxes.length,
      codeOutside: codeBoxes.some(
        (box) => box.right > noticeBox.right || box.left < noticeBox.left,
      ),
      pageOverflows:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    };
  });
  expect(layout.codeLines).toBeGreaterThan(1);
  expect(layout.codeOutside).toBe(false);
  expect(layout.pageOverflows).toBe(false);
});

// 拡張のモジュールを読み込めない通知ブロックは、本文が「表示に使用する拡張（greet）」で始まる（異常系（Extension））
test("test_extension", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--extension" });
  // 検証
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "この図を表示できません",
  );
  await expect(page.locator(".mdmark-notice p code").innerText()).resolves.toBe(
    "greet",
  );
  await expect(page.locator(".mdmark-notice p").innerText()).resolves.toBe(
    "表示に使用する拡張（greet）を読み込めませんでした。ネットワークにつながっているかを確認して、ページを再読み込みしてください。",
  );
});

// 差分の取り出し元がリビジョンの一覧を返却できない通知ブロックは、タイトルが「変更の履歴を表示できません」になる（異常系（DiffRevisions））
test("test_diff_revisions", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--diff-revisions" });
  // 検証
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "変更の履歴を表示できません",
  );
  await expect(page.locator(".mdmark-notice p").innerText()).resolves.toBe(
    "リビジョンの一覧を取り出せませんでした。時間をおいて、変更をもう一度開いてください。",
  );
  await expect(page.locator(".mdmark-notice code").count()).resolves.toBe(0);
});

// 1 つのリビジョンの本文を返却できない通知ブロックは、タイトルが「このリビジョンの本文を表示できません」になる（異常系（DiffContent））
test("test_diff_content", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--diff-content" });
  // 検証
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "このリビジョンの本文を表示できません",
  );
  await expect(page.locator(".mdmark-notice p").innerText()).resolves.toBe(
    "「2026/10/18 09:12 初版（佐藤）」の本文を取り出せませんでした。別のリビジョンを選んでください。",
  );
});

// 描いた文書のブロックを色分けできない通知ブロックは、タイトルが「変更を表示できません」になる（異常系（DiffBlocks））
test("test_diff_blocks", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--diff-blocks" });
  // 検証
  const notice = page.locator(".mdmark-notice");
  await expect(notice.getAttribute("role")).resolves.toBe("status");
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "変更を表示できません",
  );
  await expect(page.locator(".mdmark-notice p").innerText()).resolves.toBe(
    "比べるリビジョンの本文を取り出せませんでした。色分けせずに表示しています。",
  );
  await expect(page.locator(".mdmark-notice code").count()).resolves.toBe(0);
});

// まとめていないアイコンを読み込めない通知ブロックは、タイトルが「アイコンを表示できません」になる（異常系（Icons））
test("test_icons", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-notice--icons" });
  // 検証
  await expect(
    page.locator(".mdmark-notice").getAttribute("role"),
  ).resolves.toBe("status");
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "アイコンを表示できません",
  );
  await expect(page.locator(".mdmark-notice p").innerText()).resolves.toContain(
    "Lucide のアイコンを読み込めませんでした",
  );
});

// <mdmark-comments> の selectionActions の誤りの通知ブロックは、タイトルが「選んだ箇所のボタンを表示できません」で、誤りの名前を code で持つ（異常系（SelectionActions））
test("test_selection_actions", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-notice--selection-actions",
  });
  // 検証
  await expect(
    page.locator(".mdmark-notice").getAttribute("role"),
  ).resolves.toBe("status");
  await expect(page.locator(".mdmark-notice-title").innerText()).resolves.toBe(
    "選んだ箇所のボタンを表示できません",
  );
  await expect(page.locator(".mdmark-notice p code").innerText()).resolves.toBe(
    "selectionActions[0].id",
  );
  await expect(page.locator(".mdmark-notice p").innerText()).resolves.toBe(
    "selectionActions[0].id の指定が正しくありません。selectionActions は、id・label・icon を空でない文字列で持つ要素の配列にし、id を重ねないでください。",
  );
});
