import { expect, test } from "vitest";
import type * as TableFocusLogicModule from "../../../../src/table/mdmark-table-focus.logic.ts";

/** フォーカスを戻す先の決め方を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadFocusLogic = (): Promise<typeof TableFocusLogicModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/table/mdmark-table-focus.logic.ts",
      import.meta.url,
    ).href
  );

/** 同じタグ名の要素の並び（名前ごとに 1 つ） */
const buttons = (...names: string[]) =>
  names.map((name) => ({ tag: "button", name }));

// 同じキー、後ろ、前の順に並べ、残っていないキーを除く（正常系）
test("test_nearest_keys", async () => {
  // 準備
  const { nearestKeys } = await loadFocusLogic();
  const before = ["R1", "R2", "R3", "R4", "R5"];
  const cases = [
    ["R5", "R4", "R3", "R1"],
    ["R1", "R2", "R5"],
    ["R2", "R1", "X"],
    ["X", "Y"],
    [],
  ];
  // 実行
  const results = cases.map((after) =>
    nearestKeys({ key: "R3", before, after }),
  );
  // 検証
  expect(results).toEqual([
    ["R3", "R4", "R5", "R1"],
    ["R5", "R2", "R1"],
    ["R2", "R1"],
    [],
    [],
  ]);
});

// 前の並びに無いキーは、今の並びにある場合のみ返却する（正常系）
test("test_nearest_keys_when_key_not_in_before", async () => {
  // 準備
  const { nearestKeys } = await loadFocusLogic();
  const before = ["R1", "R2"];
  // 実行
  const results = [
    ["R1", "R9"],
    ["R1", "R2"],
  ].map((after) => nearestKeys({ key: "R9", before, after }));
  // 検証
  expect(results).toEqual([["R9"], []]);
});

// タグ名と名前が同じ要素を、並びが変わっても返却する（正常系）
test("test_matching_item_index_when_same_name", async () => {
  // 準備
  const { matchingItemIndex } = await loadFocusLogic();
  const link = { tag: "a", name: "詳細" };
  const button = { tag: "button", name: "詳細" };
  // 実行
  const results = [
    {
      before: buttons("着手", "削除"),
      index: 0,
      after: buttons("削除", "着手"),
    },
    {
      before: buttons("削除", "削除"),
      index: 1,
      after: buttons("削除", "削除"),
    },
    { before: [link, button], index: 0, after: [button, link] },
  ].map(matchingItemIndex);
  // 検証
  expect(results).toEqual([1, 1, 1]);
});

// 数が同じで名前のみが変わった要素は、同じ順番で返却する（正常系）
test("test_matching_item_index_when_renamed", async () => {
  // 準備
  const { matchingItemIndex } = await loadFocusLogic();
  const inputs = [
    { tag: "input", name: "" },
    { tag: "input", name: "" },
  ];
  // 実行
  const results = [
    {
      before: buttons("開く", "削除"),
      index: 0,
      after: buttons("閉じる", "削除"),
    },
    {
      before: buttons("設計を削除"),
      index: 0,
      after: buttons("実装を削除"),
    },
    { before: inputs, index: 1, after: inputs },
  ].map(matchingItemIndex);
  // 検証
  expect(results).toEqual([0, 0, 1]);
});

// 別の操作の要素しか無ければ undefined にする（正常系）
test("test_matching_item_index_when_other_operation", async () => {
  // 準備
  const { matchingItemIndex } = await loadFocusLogic();
  const before = buttons("着手", "削除");
  // 実行
  const results = [
    { before, index: 0, after: buttons("削除") },
    { before, index: 0, after: buttons("削除", "復元") },
    { before, index: 0, after: [] },
    { before: buttons("", ""), index: 0, after: buttons("") },
    {
      before: buttons("開く"),
      index: 0,
      after: [{ tag: "a", name: "閉じる" }],
    },
  ].map(matchingItemIndex);
  // 検証
  expect(results).toEqual(Array.from({ length: 5 }, () => undefined));
});
