import { afterEach, expect, test } from "vitest";
import type * as TableCodeWrapInteractModule from "../../../../src/table/table-code-wrap.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 表の中の長い行内のコードに折り返す位置を入れる処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCodeWrap = () =>
  loadSource(
    import.meta.glob<typeof TableCodeWrapInteractModule>(
      "../../../../src/table/table-code-wrap.interact.ts",
    ),
  );

afterEach(() => {
  removeRoots();
});

/** 記号を持たない半角の英数字を、指定の文字数だけ並べる */
const alnum = (count: number): string =>
  Array.from(
    { length: count },
    (...[_, i]) => "abcdefghij0123456789"[i % 20],
  ).join("");

/** `/` で区切った 120 文字のパス（`/` と `/` の間は 8〜12 文字） */
const PATH = [8, 12, 10, 9, 11, 8, 12, 10, 9, 11, 9, 11]
  .map((n) => `/${alnum(n - 1)}`)
  .join("");

/** セルに行内のコードを 1 つ持つ表の HTML */
const tableWith = (code: string): string =>
  `<table><tbody><tr><td><code>${code}</code></td></tr></tbody></table>`;

/** 区切った部分の `span` ごとのコードポイントの数 */
const partLengths = (root: HTMLElement): number[] =>
  [...root.querySelectorAll(".mdmark-code-wrap-part")].map(
    (part) => [...(part.textContent ?? "")].length,
  );

// 表のセルの長い行内のコードだけを区切る（正常系）
test("test_wrap_table_codes", async () => {
  // 準備
  const { wrapTableCodes } = await loadCodeWrap();
  const root = createRootFromHtml(
    `<table><tbody><tr><td><code>${PATH}</code></td><td><code>${alnum(10)}</code></td></tr></tbody></table><p><code>${alnum(120)}</code></p>`,
  );
  const [longCode, shortCode, paragraphCode] = [
    ...root.querySelectorAll("code"),
  ];
  // 実行
  wrapTableCodes(root);
  // 検証
  expect(longCode?.classList.contains("mdmark-code-wrap")).toBe(true);
  const children = [...(longCode?.children ?? [])];
  expect(children.length).toBeGreaterThan(1);
  children.forEach((...[child, i]) => {
    expect(
      i % 2 === 0
        ? child.matches("span.mdmark-code-wrap-part")
        : child.tagName === "WBR",
    ).toBe(true);
  });
  expect(children.at(-1)?.matches("span.mdmark-code-wrap-part")).toBe(true);
  expect(longCode?.textContent).toBe(PATH);
  expect(shortCode?.outerHTML).toBe(`<code>${alnum(10)}</code>`);
  expect(paragraphCode?.outerHTML).toBe(`<code>${alnum(120)}</code>`);
});

// CSS 変数の文字数で区切る（正常系）
test("test_wrap_table_codes_when_css_variables", async () => {
  // 準備
  const { wrapTableCodes } = await loadCodeWrap();
  const root = createRootFromHtml(tableWith(alnum(50)));
  root.style.setProperty("--mdmark-table-code-wrap-max", "20");
  root.style.setProperty("--mdmark-table-code-wrap-start", "10");
  // 実行
  wrapTableCodes(root);
  // 検証
  expect(partLengths(root)).toEqual([20, 20, 10]);
});

// 整数でない値と合わない組は既定の値で区切る（異常系）
test("test_wrap_table_codes_when_css_variables_invalid", async () => {
  // 準備
  const { wrapTableCodes } = await loadCodeWrap();
  const cases: Array<Record<string, string>> = [
    { "--mdmark-table-code-wrap-max": "abc" },
    { "--mdmark-table-code-wrap-start": "0" },
    {
      "--mdmark-table-code-wrap-max": "8",
      "--mdmark-table-code-wrap-start": "10",
    },
  ];
  for (const properties of cases) {
    const root = createRootFromHtml(tableWith(alnum(50)));
    for (const [name, value] of Object.entries(properties)) {
      root.style.setProperty(name, value);
    }
    // 実行
    wrapTableCodes(root);
    // 検証
    expect(partLengths(root)).toEqual([32, 18]);
  }
});
