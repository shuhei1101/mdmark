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
  expect(() => {
    defined(undefined);
  }).toThrow("値がありません");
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

// 文字だけを真にする（正常系）
test("test_is_string", async () => {
  // 準備
  const { isString } = await loadNarrow();
  const values = ["a", "", 1, null, ["a"]];
  // 実行
  const results = values.map((value) => isString(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// NaN を除く数だけを真にする（正常系）
test("test_is_number", async () => {
  // 準備
  const { isNumber } = await loadNarrow();
  const values = [0, 1.5, Number.NaN, "1", null];
  // 実行
  const results = values.map((value) => isNumber(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// 真偽値だけを真にする（正常系）
test("test_is_boolean", async () => {
  // 準備
  const { isBoolean } = await loadNarrow();
  const values = [true, false, "true", 0, undefined];
  // 実行
  const results = values.map((value) => isBoolean(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// 全ての要素が判定を満たす配列だけを真にする（正常系）
test("test_array_of", async () => {
  // 準備
  const { arrayOf, isString } = await loadNarrow();
  const isStrings = arrayOf(isString);
  const values = [["a", "b"], [], ["a", 1], "a", { 0: "a" }];
  // 実行
  const results = values.map((value) => isStrings(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// 全ての値が判定を満たすオブジェクトだけを真にする（正常系）
test("test_record_of", async () => {
  // 準備
  const { recordOf, isString } = await loadNarrow();
  const isStringRecord = recordOf(isString);
  const values = [{ a: "x" }, {}, { a: 1 }, ["x"], null];
  // 実行
  const results = values.map((value) => isStringRecord(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// undefined と判定を満たす値だけを真にする（正常系）
test("test_or_undefined", async () => {
  // 準備
  const { orUndefined, isString } = await loadNarrow();
  const isOptionalString = orUndefined(isString);
  const values = [undefined, "a", null, 1];
  // 実行
  const results = values.map((value) => isOptionalString(value));
  // 検証
  expect(results).toEqual([true, true, false, false]);
});

// 必ず持つキーと省略できるキーの値を確認する（正常系）
test("test_object_of", async () => {
  // 準備
  const { objectOf, isString, isNumber, orUndefined } = await loadNarrow();
  const isEntry = objectOf({
    required: { id: isString },
    optional: { n: isNumber, m: orUndefined(isNumber) },
  });
  const values = [
    { id: "a" },
    { id: "a", n: 1 },
    { id: "a", n: undefined },
    { id: "a", m: undefined },
    { id: "a", n: "1" },
    { n: 1 },
    { id: 1 },
    ["a"],
  ];
  // 実行
  const results = values.map((value) => isEntry(value));
  // 検証
  expect(results).toEqual([
    true,
    true,
    false,
    true,
    false,
    false,
    false,
    false,
  ]);
});
