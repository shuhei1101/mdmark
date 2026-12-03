import { afterEach, beforeEach, expect, test, vi } from "vitest";

/** コメントの引数とコメントの構造の検査を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSpec = () => import("../../../../src/comments/spec.ts");

beforeEach(() => {
  // Node には要素が無いため、`instanceof HTMLElement` で通る代役を配置する
  vi.stubGlobal("HTMLElement", class FakeElement {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// 合わない引数ごとに名前を含めて投げる（異常系）
test("test_check_comment_options_when_invalid", async () => {
  // 準備
  const { checkCommentOptions } = await loadSpec();
  const el = new HTMLElement();
  const store = { load: async () => [], save: async () => ({}) };
  const cases: Array<{ el: unknown; opts: unknown; name: string }> = [
    { el: {}, opts: { store, docId: "panel-setup" }, name: "el" },
    {
      el,
      opts: { store: { load: async () => [] }, docId: "panel-setup" },
      name: "opts.store",
    },
    { el, opts: { store, docId: "" }, name: "opts.docId" },
  ];
  // 実行・検証
  for (const { el: target, opts, name } of cases) {
    expect(() => checkCommentOptions(target, opts)).toThrow(TypeError);
    expect(() => checkCommentOptions(target, opts)).toThrow(name);
  }
});

// matchIgnore を省くか文字列で指定すれば投げない（正常系）
test("test_check_comment_options_when_match_ignore", async () => {
  // 準備
  const { checkCommentOptions } = await loadSpec();
  const el = new HTMLElement();
  const store = { load: async () => [], save: async () => ({}) };
  const cases: unknown[] = [
    { store, docId: "panel-setup" },
    { store, docId: "panel-setup", matchIgnore: "「」" },
    { store, docId: "panel-setup", matchIgnore: "" },
  ];
  // 実行・検証
  for (const opts of cases) {
    expect(() => checkCommentOptions(el, opts)).not.toThrow();
  }
});

// 文字列でない matchIgnore は名前を含めて投げる（異常系）
test("test_check_comment_options_when_match_ignore_invalid", async () => {
  // 準備
  const { checkCommentOptions } = await loadSpec();
  const el = new HTMLElement();
  const store = { load: async () => [], save: async () => ({}) };
  const opts = { store, docId: "panel-setup", matchIgnore: 1 };
  // 実行・検証
  expect(() => checkCommentOptions(el, opts)).toThrow(TypeError);
  expect(() => checkCommentOptions(el, opts)).toThrow("opts.matchIgnore");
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
  expect(() => checkCommentStore(minimal, "commentStore")).not.toThrow();
  expect(() => checkCommentStore(editable, "commentStore")).not.toThrow();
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
    expect(() => checkCommentStore(store, "commentStore")).toThrow(TypeError);
    expect(() => checkCommentStore(store, "commentStore")).toThrow(
      "commentStore",
    );
  }
});
