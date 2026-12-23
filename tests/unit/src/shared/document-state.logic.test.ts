import { afterEach, expect, test, vi } from "vitest";
import { memoryStorage } from "../../helpers/storage.ts";

/** 文書の状態の保持の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDocumentState = () =>
  import("../../../../src/shared/document-state.logic.ts");

/** 書き込んだ順のキー */
const ORDER_KEY = "mdmark-document-state-order";

/** 全てのキーを持つ状態 */
const STATE = {
  sections: { 概要: { open: false, marker: "open" } },
  parts: { "details|s|0": { open: true, marker: "closed" } },
  tabs: { "tabs||0": { name: "Windows", marker: '["macOS","Windows"]' } },
  tables: {
    "table||0": {
      sort: { key: "値", direction: "descending" as const },
      filters: [],
      widths: [{ column: 0, width: 180 }],
      marker: '["名前","値"]',
    },
  },
  maps: { "1": { collapsed: ["store"] } },
  diagramHeights: { "0:流れ": 420 },
  mediaWidths: { "0:clip.mp4": 360 },
};

/** 空の状態 */
const EMPTY = {
  sections: {},
  parts: {},
  tabs: {},
  tables: {},
  maps: {},
  diagramHeights: {},
  mediaWidths: {},
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** マイクロタスクを 1 回待つ */
const flushMicrotasks = () =>
  new Promise<void>((resolve) => {
    queueMicrotask(resolve);
  });

// ページと文書のキーでキーを作る（正常系）
test("test_document_state_key", async () => {
  // 準備
  const { documentStateKey } = await loadDocumentState();
  // 実行
  const plain = documentStateKey({
    pathname: "/docs/a.html",
    documentKey: "guide/表.md",
  });
  const tricky = documentStateKey({
    pathname: "/docs/a.html",
    documentKey: 'guide/"]表.md',
  });
  // 検証
  expect(plain).toBe('mdmark-document-state:["/docs/a.html","guide/表.md"]');
  expect(tricky).not.toBe(plain);
  expect(JSON.parse(tricky.slice("mdmark-document-state:".length))).toEqual([
    "/docs/a.html",
    'guide/"]表.md',
  ]);
});

// 記載した状態を読み込む（正常系）
test("test_read_document_state", async () => {
  // 準備
  const { readDocumentState } = await loadDocumentState();
  const storage = memoryStorage({ k: JSON.stringify(STATE) });
  // 実行・検証
  expect(readDocumentState({ storage, key: "k" })).toEqual(STATE);
});

// 読み込めない値は使用しない（異常系）
test("test_read_document_state_when_invalid", async () => {
  // 準備
  const { readDocumentState } = await loadDocumentState();
  // 実行・検証
  for (const value of ["abc", "[]", '{"sections":1}']) {
    expect(
      readDocumentState({ storage: memoryStorage({ k: value }), key: "k" }),
    ).toBeUndefined();
  }
  expect(readDocumentState({ storage: null, key: "k" })).toBeUndefined();
});

// 図の状態と大きさを読み込み、合わない値を除く（正常系）
test("test_read_document_state_when_map_and_sizes", async () => {
  // 準備
  const { readDocumentState } = await loadDocumentState();
  const base = { sections: {}, parts: {}, tabs: {}, tables: {} };
  const withSizes = {
    ...base,
    maps: { "1": { collapsed: ["store"] }, "2": 3 },
    diagramHeights: { "0:流れ": 420, "1:表": "abc" },
    mediaWidths: { "0:clip.mp4": -5 },
  };
  // 実行
  const read = readDocumentState({
    storage: memoryStorage({ k: JSON.stringify(withSizes) }),
    key: "k",
  });
  const old = readDocumentState({
    storage: memoryStorage({ k: JSON.stringify(base) }),
    key: "k",
  });
  // 検証
  expect(read?.maps).toEqual({ "1": { collapsed: ["store"] } });
  expect(read?.diagramHeights).toEqual({ "0:流れ": 420 });
  expect(read?.mediaWidths).toEqual({});
  expect(old).toMatchObject({ maps: {}, diagramHeights: {}, mediaWidths: {} });
});

// 表の列の幅を読み込み、型の合わない幅を除き、幅を持たない前の記録も読み込む（正常系）
test("test_read_document_state_when_table_widths", async () => {
  // 準備
  const { readDocumentState } = await loadDocumentState();
  const table = {
    sort: { key: "値", direction: "descending" },
    filters: [{ key: "状態", value: { values: ["完了"] } }],
    marker: '["名前"]',
  };
  const widths = [
    { column: 0, width: 180 },
    { column: "名前", width: 90 },
    { column: 1.5, width: 90 },
    { column: 2, width: -4 },
  ];
  const state = {
    sections: {},
    parts: {},
    tabs: {},
    tables: {
      kept: { ...table, widths },
      old: table,
      broken: { ...table, widths: "wide" },
    },
  };
  // 実行
  const read = readDocumentState({
    storage: memoryStorage({ k: JSON.stringify(state) }),
    key: "k",
  });
  // 検証
  expect(read?.tables).toEqual({
    kept: { ...table, widths: [{ column: 0, width: 180 }] },
    old: { ...table, widths: [] },
    broken: { ...table, widths: [] },
  });
});

// 読み込みの例外は警告にする（異常系）
test("test_read_document_state_when_storage_throws", async () => {
  // 準備
  const { readDocumentState } = await loadDocumentState();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const storage = memoryStorage();
  storage.getItem = () => {
    throw new DOMException("denied", "SecurityError");
  };
  // 実行・検証
  expect(readDocumentState({ storage, key: "k" })).toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(1);
});

// 状態を記載し、書き込んだ順の末尾へ移す（正常系）
test("test_write_document_state", async () => {
  // 準備
  const { writeDocumentState } = await loadDocumentState();
  const storage = memoryStorage();
  // 実行
  writeDocumentState({ storage, key: "a", state: STATE, limit: 12 });
  writeDocumentState({ storage, key: "b", state: EMPTY, limit: 12 });
  writeDocumentState({ storage, key: "a", state: STATE, limit: 12 });
  // 検証
  expect(JSON.parse(storage.getItem("a") ?? "null")).toEqual(STATE);
  expect(JSON.parse(storage.getItem("b") ?? "null")).toEqual(EMPTY);
  expect(JSON.parse(storage.getItem(ORDER_KEY) ?? "null")).toEqual(["b", "a"]);
});

// 上限を超えたら最も前に書き込んだキーを削除する（正常系）
test("test_write_document_state_when_over_limit", async () => {
  // 準備
  const { writeDocumentState } = await loadDocumentState();
  const storage = memoryStorage();
  // 実行
  for (const key of ["a", "b", "c"]) {
    writeDocumentState({ storage, key, state: EMPTY, limit: 2 });
  }
  // 検証
  expect(storage.getItem("a")).toBeNull();
  expect(storage.getItem("b")).not.toBeNull();
  expect(storage.getItem("c")).not.toBeNull();
  expect(JSON.parse(storage.getItem(ORDER_KEY) ?? "null")).toEqual(["b", "c"]);
});

// 記載できなければ警告にして続ける（異常系）
test("test_write_document_state_when_storage_throws", async () => {
  // 準備
  const { writeDocumentState } = await loadDocumentState();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const storage = memoryStorage();
  storage.setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  // 実行・検証
  expect(() => {
    writeDocumentState({ storage, key: "a", state: STATE, limit: 12 });
  }).not.toThrow();
  expect(warn).toHaveBeenCalled();
});

// 読み込んだ状態を入れ、変わったときだけ通知する（正常系）
test("test_create_document_states", async () => {
  // 準備
  const { createDocumentStates } = await loadDocumentState();
  const onChange = vi.fn();
  // 実行
  const states = createDocumentStates({
    stored: { ...EMPTY, sections: STATE.sections, tabs: STATE.tabs },
    onChange,
  });
  // 検証
  expect(states.sectionStates.size).toBe(1);
  expect(states.tabStates.size).toBe(1);
  expect(onChange).toHaveBeenCalledTimes(0);
  // 実行
  states.partStates.set("details|s|0", { open: true, marker: "closed" });
  states.tabStates.clear();
  // 検証
  expect(onChange).toHaveBeenCalledTimes(0);
  await flushMicrotasks();
  expect(onChange).toHaveBeenCalledTimes(1);
});

// 保留した通知を flush でその場で呼ぶ（正常系）
test("test_create_document_states_when_flushed", async () => {
  // 準備
  const { createDocumentStates } = await loadDocumentState();
  const onChange = vi.fn();
  const states = createDocumentStates({ stored: undefined, onChange });
  // 実行
  states.sectionStates.set("概要", { open: false, marker: "open" });
  states.flush();
  // 検証
  expect(onChange).toHaveBeenCalledTimes(1);
  await flushMicrotasks();
  expect(onChange).toHaveBeenCalledTimes(1);
});

// 保たない種類の部品の開閉を除く（正常系）
test("test_document_state_of", async () => {
  // 準備
  const { createDocumentStates, documentStateOf } = await loadDocumentState();
  const states = createDocumentStates({
    stored: undefined,
    onChange: () => undefined,
  });
  for (const key of [
    "details|s|0",
    "tree|s|0|app",
    "code|s|0|3",
    "row-detail|s|0|a",
    "callout|s|0",
    "frontmatter||0",
    "table-tree|s|0|a",
    "table-tree|s|0|#example",
  ]) {
    states.partStates.set(key, { open: true, marker: "closed" });
  }
  states.mapStates.set("1", { collapsed: ["store"] });
  states.diagramHeights.set("0:流れ", 420);
  // 実行
  const state = documentStateOf(states);
  // 検証
  expect(Object.keys(state.parts)).toEqual([
    "details|s|0",
    "tree|s|0|app",
    "code|s|0|3",
    "row-detail|s|0|a",
    "table-tree|s|0|a",
    "table-tree|s|0|#example",
  ]);
  expect(state.maps).toEqual({ "1": { collapsed: ["store"] } });
  expect(state.diagramHeights).toEqual({ "0:流れ": 420 });
  expect(state.mediaWidths).toEqual({});
});
