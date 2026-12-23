import { expect, inject, test } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import { stripSourceLine } from "../../unit/helpers/source-line.ts";
import {
  ALIAS_EXPECTED_HTML,
  ALIAS_MARKDOWN,
  ALIASES,
  AVOID_DOC_ID,
  AVOID_EXPECTED_HTML,
  AVOID_INDEX,
  AVOID_MARKDOWN,
  DOC_ID,
  EXPECTED_HTML,
  INDEX,
  MARKDOWN,
  REFERENCES,
} from "./index-render.ts";
import {
  expectBodyCellsFit,
  expectFits,
  LONG_TEXT_MARKDOWN,
  showPaper,
  tablesIn,
  withPrintPage,
} from "./print-tables.ts";

type Built = typeof IndexModule;

let built: Promise<Built> | undefined;

/** ビルドした配布物の JS を 1 度だけ、テスト用の開発サーバーが配る URL から読み込む */
const loadBuilt = (): Promise<Built> => {
  built ??= import(
    /* @vite-ignore */ `/@fs${inject("builtRoot")}/dist/index.js`
  );
  return built;
};

// 索引と参照の表を指定した文書を、Node と同じ HTML 文字列にする（正常系）
test("test_normal_when_index", async () => {
  // 準備
  const { render } = await loadBuilt();
  // 実行
  const html = render({
    markdown: MARKDOWN,
    index: INDEX,
    docId: DOC_ID,
    references: REFERENCES,
  });
  // 検証
  expect(stripSourceLine(html)).toBe(EXPECTED_HTML);
});

// やめた言い方が出る文書を、Node と同じ HTML 文字列にする（正常系）
test("test_normal_when_avoided_term", async () => {
  // 準備
  const { render } = await loadBuilt();
  // 実行
  const html = render({
    markdown: AVOID_MARKDOWN,
    index: AVOID_INDEX,
    docId: AVOID_DOC_ID,
  });
  // 検証
  expect(stripSourceLine(html)).toBe(AVOID_EXPECTED_HTML);
});

// エイリアスを指定した文書を、Node と同じ HTML 文字列にする（正常系）
test("test_normal_when_aliases", async () => {
  // 準備
  const { render } = await loadBuilt();
  // 実行
  const html = render({ markdown: ALIAS_MARKDOWN, aliases: ALIASES });
  // 検証
  expect(stripSourceLine(html)).toBe(ALIAS_EXPECTED_HTML);
});

/** ビルドした CSS を読み込み終えるまで待つ */
const loadStylesheet = (): Promise<void> =>
  new Promise((...[resolve, reject]) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `/@fs${inject("builtRoot")}/dist/index.css`;
    link.onload = () => {
      resolve();
    };
    link.onerror = reject;
    document.head.append(link);
  });

// HTML 文字列を配置したページの印刷でも、文字数の多い表を紙の幅に収める（正常系（文字数の多い表を印刷する））
test("test_normal_when_long_text_table_printed", async () => {
  await withPrintPage(async () => {
    // 準備
    const { render } = await loadBuilt();
    await loadStylesheet();
    const el = document.createElement("div");
    el.className = "mdmark";
    // 実行
    el.innerHTML = render({ markdown: LONG_TEXT_MARKDOWN });
    document.body.append(el);
    const tables = tablesIn(el);
    try {
      for (const width of [718, 600]) {
        await showPaper(width);
        // 検証
        expect(tables).toHaveLength(4);
        await expectFits(tables);
        expectBodyCellsFit(tables);
      }
    } finally {
      el.remove();
    }
  });
});
