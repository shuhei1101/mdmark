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
