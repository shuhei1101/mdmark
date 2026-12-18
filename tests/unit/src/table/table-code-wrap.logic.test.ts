import { expect, test } from "vitest";
import type * as TableCodeWrapLogicModule from "../../../../src/table/table-code-wrap.logic.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 行内のコードを区切る処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadWrap = () =>
  loadSource(
    import.meta.glob<typeof TableCodeWrapLogicModule>(
      "../../../../src/table/table-code-wrap.logic.ts",
    ),
  );

/** 部分ごとのコードポイントの数 */
const lengths = (parts: string[]) =>
  parts.map((part) => Array.from(part).length);

/** 記号を持たない半角の英数字を、指定の文字数だけ並べる */
const alnum = (count: number) =>
  Array.from(
    { length: count },
    (...[, i]) => "abcdefghij0123456789"[i % 20],
  ).join("");

// 区切りの記号の後ろで区切る（正常系）
test("test_code_wrap_parts", async () => {
  // 準備
  const { codeWrapParts } = await loadWrap();
  const segments = [8, 12, 10, 9, 11, 8, 12, 10, 9, 11, 9, 11];
  const text = segments.map((n) => `/${alnum(n - 1)}`).join("");
  // 実行
  const parts = codeWrapParts({ text, start: 16, max: 32 });
  // 検証
  expect(text.length).toBe(120);
  expect(parts.join("")).toBe(text);
  for (const part of parts.slice(0, -1)) {
    expect(part.endsWith("/")).toBe(true);
    expect(part.length).toBeGreaterThanOrEqual(16);
    expect(part.length).toBeLessThanOrEqual(32);
  }
  expect(parts.at(-1)?.length).toBeLessThanOrEqual(32);
});

// 記号が無ければ最大の文字数で区切る（正常系）
test("test_code_wrap_parts_when_no_separator", async () => {
  // 準備
  const { codeWrapParts } = await loadWrap();
  const text = alnum(120);
  // 実行
  const parts = codeWrapParts({ text, start: 16, max: 32 });
  // 検証
  expect(lengths(parts)).toEqual([32, 32, 32, 24]);
  expect(parts.join("")).toBe(text);
});

// 開始の文字数より前の記号では区切らない（正常系）
test("test_code_wrap_parts_when_separator_before_start", async () => {
  // 準備
  const { codeWrapParts } = await loadWrap();
  const text = `${alnum(4)}/${alnum(35)}`;
  // 実行
  const parts = codeWrapParts({ text, start: 16, max: 32 });
  // 検証
  expect(lengths(parts)).toEqual([32, 8]);
});

// 最大の文字数以下は区切らない（正常系）
test("test_code_wrap_parts_when_short", async () => {
  // 準備
  const { codeWrapParts } = await loadWrap();
  const text = alnum(32);
  // 実行
  const parts = codeWrapParts({ text, start: 16, max: 32 });
  // 検証
  expect(parts).toEqual([text]);
});

// 文字数をコードポイントで数える（正常系）
test("test_code_wrap_parts_when_code_points", async () => {
  // 準備
  const { codeWrapParts } = await loadWrap();
  const text = Array.from({ length: 40 }, (...[, i]) =>
    i % 3 === 0 ? "😀" : "表",
  ).join("");
  // 実行
  const parts = codeWrapParts({ text, start: 16, max: 32 });
  // 検証
  expect(lengths(parts)).toEqual([32, 8]);
  expect(parts.join("")).toBe(text);
});
