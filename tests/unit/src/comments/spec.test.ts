import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type * as CommentSpec from "../../../../src/comments/spec.ts";

/** コメントの引数とコメントの構造の検査を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSpec = () => import("../../../../src/comments/spec.ts");

beforeEach(() => {
  // Node には要素が無いため、`instanceof HTMLElement` で通る代役を配置する
  vi.stubGlobal("HTMLElement", function FakeElement() {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// 合わない引数ごとに名前を含めて投げる（異常系）
test("test_check_comment_options_when_invalid", async () => {
  // 準備
  const checkCommentOptions: typeof CommentSpec.checkCommentOptions = (
    await loadSpec()
  ).checkCommentOptions;
  const el = new HTMLElement();
  const store = { load: async () => [], save: async () => ({}) };
  const cases: Array<{
    el: unknown;
    opts: Record<string, unknown>;
    name: string;
  }> = [
    { el: {}, opts: { store, docId: "panel-setup" }, name: "el" },
    {
      el,
      opts: { store: { load: async () => [] }, docId: "panel-setup" },
      name: "store",
    },
    { el, opts: { store, docId: "" }, name: "docId" },
  ];
  // 実行・検証
  for (const { el: target, opts, name } of cases) {
    const options = { el: target, ...opts };
    expect(() => {
      checkCommentOptions(options);
    }).toThrow(TypeError);
    expect(() => {
      checkCommentOptions(options);
    }).toThrow(name);
  }
});

// matchIgnore を省くか文字列で指定すれば投げない（正常系）
test("test_check_comment_options_when_match_ignore", async () => {
  // 準備
  const checkCommentOptions: typeof CommentSpec.checkCommentOptions = (
    await loadSpec()
  ).checkCommentOptions;
  const el = new HTMLElement();
  const store = { load: async () => [], save: async () => ({}) };
  const cases: Record<string, unknown>[] = [
    { store, docId: "panel-setup" },
    { store, docId: "panel-setup", matchIgnore: "「」" },
    { store, docId: "panel-setup", matchIgnore: "" },
  ];
  // 実行・検証
  for (const opts of cases) {
    expect(() => {
      checkCommentOptions({ el, ...opts });
    }).not.toThrow();
  }
});

// 文字列でない matchIgnore は名前を含めて投げる（異常系）
test("test_check_comment_options_when_match_ignore_invalid", async () => {
  // 準備
  const checkCommentOptions: typeof CommentSpec.checkCommentOptions = (
    await loadSpec()
  ).checkCommentOptions;
  const el = new HTMLElement();
  const store = { load: async () => [], save: async () => ({}) };
  const opts = { store, docId: "panel-setup", matchIgnore: 1 };
  // 実行・検証
  expect(() => {
    checkCommentOptions({ el, ...opts });
  }).toThrow(TypeError);
  expect(() => {
    checkCommentOptions({ el, ...opts });
  }).toThrow("matchIgnore");
});

// 構造の合う値と合わない値を見分ける（正常系）
test("test_is_comment", async () => {
  // 準備
  const { isComment } = await loadSpec();
  const complete = {
    id: "c1",
    quote: "導入の手順",
    prefix: "",
    suffix: "を整える。",
    body: "手順の数を 3 にする",
  };
  const withoutId = {
    quote: "導入の手順",
    prefix: "",
    suffix: "を整える。",
    body: "手順の数を 3 にする",
  };
  const numberBody = { ...complete, body: 3 };
  // 実行
  const results = [complete, withoutId, numberBody].map((value) =>
    isComment(value),
  );
  // 検証
  expect(results).toEqual([true, false, false]);
});

// update・remove を持たないか関数で持てば経由する（正常系）
test("test_check_comment_store", async () => {
  // 準備
  const { checkCommentStore } = await loadSpec();
  const minimal = { load: async () => [], save: async () => ({}) };
  const editable = {
    ...minimal,
    update: async () => {},
    remove: async () => {},
  };
  // 実行・検証
  expect(() => {
    checkCommentStore({ store: minimal, name: "commentStore" });
  }).not.toThrow();
  expect(() => {
    checkCommentStore({ store: editable, name: "commentStore" });
  }).not.toThrow();
});

// 合わない関数ごとに名前を含めて投げる（異常系）
test("test_check_comment_store_when_invalid", async () => {
  // 準備
  const { checkCommentStore } = await loadSpec();
  const minimal = { load: async () => [], save: async () => ({}) };
  const cases: unknown[] = [
    { load: async () => [] },
    { ...minimal, update: 1 },
    { ...minimal, remove: "x" },
  ];
  // 実行・検証
  for (const store of cases) {
    expect(() => {
      checkCommentStore({ store, name: "commentStore" });
    }).toThrow(TypeError);
    expect(() => {
      checkCommentStore({ store, name: "commentStore" });
    }).toThrow("commentStore");
  }
});

/** 選んだ箇所のボタンの指定の 1 件 */
const action = ({ id, label = id }: { id: string; label?: string }) => ({
  id,
  label,
  icon: "message-circle-question",
});

// 正しい指定をそのまま返却する（正常系）
test("test_check_selection_actions", async () => {
  // 準備
  const { checkSelectionActions } = await loadSpec();
  // 実行
  const result = checkSelectionActions([
    action({ id: "ask" }),
    action({ id: "translate" }),
  ]);
  // 検証
  expect(result.actions.map(({ id, index }) => ({ id, index }))).toEqual([
    { id: "ask", index: 0 },
    { id: "translate", index: 1 },
  ]);
  expect(result).not.toHaveProperty("error");
});

// 配列でない値は誤りの名前を返却する（異常系）
test("test_check_selection_actions_when_not_array", async () => {
  // 準備
  const { checkSelectionActions } = await loadSpec();
  // 実行
  const result = checkSelectionActions("ask");
  // 検証
  expect(result).toEqual({ actions: [], error: "selectionActions" });
});

// 合わない要素を除き、最初の誤りの名前を返却する（異常系）
test("test_check_selection_actions_when_invalid_item", async () => {
  // 準備
  const { checkSelectionActions } = await loadSpec();
  const value = [
    { label: "質問", icon: "message-circle-question" },
    action({ id: "ask" }),
    { ...action({ id: "translate" }), label: "" },
    null,
  ];
  // 実行
  const result = checkSelectionActions(value);
  // 検証
  expect(result.actions).toEqual([{ ...action({ id: "ask" }), index: 1 }]);
  expect(result.error).toBe("selectionActions[0].id");
});

// 重なる id の後ろの要素を除く（異常系）
test("test_check_selection_actions_when_duplicated", async () => {
  // 準備
  const { checkSelectionActions } = await loadSpec();
  // 実行
  const result = checkSelectionActions([
    action({ id: "ask", label: "質問" }),
    action({ id: "ask", label: "もう 1 つ" }),
  ]);
  // 検証
  expect(result.actions).toEqual([
    { ...action({ id: "ask", label: "質問" }), index: 0 },
  ]);
  expect(result.error).toBe("selectionActions[1].id");
});
