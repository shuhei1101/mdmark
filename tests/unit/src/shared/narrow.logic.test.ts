import { expect, test } from "vitest";

/** 値を絞る処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadNarrow = () => import("../../../../src/shared/narrow.logic.ts");

// null でも undefined でもない値をそのまま返却する（正常系）
test("test_defined", async () => {
  // 準備
  const { defined } = await loadNarrow();
  const values = [0, "", false, { a: 1 }];
  // 実行
  const results = values.map((value) => defined(value));
  // 検証
  expect(results).toEqual([0, "", false, { a: 1 }]);
});

// null と undefined は例外を投げる（異常系）
test("test_defined_when_missing", async () => {
  // 準備
  const { defined } = await loadNarrow();
  // 実行・検証
  expect(() => defined(null)).toThrow("値がありません");
  expect(() => defined(undefined)).toThrow("値がありません");
});

// 配列と null を除くオブジェクトだけを真にする（正常系）
test("test_is_record", async () => {
  // 準備
  const { isRecord } = await loadNarrow();
  const values = [{}, { a: 1 }, [], null, "a", 1, undefined];
  // 実行
  const results = values.map((value) => isRecord(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false, false, false]);
});

// 並びにある値だけを真にする（正常系）
test("test_one_of", async () => {
  // 準備
  const { oneOf } = await loadNarrow();
  const isMode = oneOf(["hover", "fixed"] as const);
  const values = ["hover", "fixed", "Hover", "", 1, undefined];
  // 実行
  const results = values.map((value) => isMode(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false, false]);
});

// 自身のキーの値を返却し、無いキーと継承したキーは undefined にする（正常系）
test("test_entry_of", async () => {
  // 準備
  const { entryOf } = await loadNarrow();
  const table = { blue: "#00f", red: "#f00" };
  const keys = ["blue", "green", "toString", "__proto__"];
  // 実行
  const results = keys.map((key) => entryOf({ table, key }));
  // 検証
  expect(results).toEqual(["#00f", undefined, undefined, undefined]);
});

// 例外の code を返却し、オブジェクトでない例外は undefined にする（正常系）
test("test_error_code_of", async () => {
  // 準備
  const { errorCodeOf } = await loadNarrow();
  const notFound = Object.assign(new Error("x"), { code: "ENOENT" });
  const values = [notFound, new Error("x"), "ENOENT", null];
  // 実行
  const results = values.map((value) => errorCodeOf(value));
  // 検証
  expect(results).toEqual(["ENOENT", undefined, undefined, undefined]);
});
