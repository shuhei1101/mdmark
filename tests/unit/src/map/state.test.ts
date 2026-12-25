import { expect, test, vi } from "vitest";
import { unchecked } from "../../../unchecked.ts";

/** 図の状態の読み書きを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadState = () => import("../../../../src/map/state.ts");

const IDS = new Set(["lib", "read", "place", "store"]);
const KEY = "1";

/** 検索文字列を持つ Location の代わり */
const at = (search: string) =>
  unchecked<Location>({ pathname: "/a.html", search, hash: "" });

/** 図の状態の記録（鍵は図の番号の文字） */
type States = Map<string, Record<string, unknown>>;

/** 図の番号 1 に状態を入れた記録 */
const stored = (state: object): States => {
  return new Map([[KEY, { ...state }]]);
};

/** 空の記録 */
const empty = (): States => new Map();

/** replaceState の呼び出しを記録する History の代わり */
const recordingHistory = () => {
  const calls: string[] = [];
  const history = unchecked<History>({
    length: 1,
    state: null,
    replaceState: (
      ...[, , url]: [_state: unknown, _title: string, url: string]
    ) => calls.push(url),
  });
  return { history, calls };
};

// クエリ文字列を先に読む（正常系）
test("test_read_map_state_when_query", async () => {
  // 準備
  const { readMapState } = await loadState();
  // 実行
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: true,
    focus: undefined,
    collapsed: [],
    states: stored({ entered: "place" }),
    location: at("?map-1=read"),
  });
  // 検証
  expect(state.entered).toBe("read");
});

// url_state が false（正常系）
test("test_read_map_state_when_url_state_off", async () => {
  // 準備
  const { readMapState } = await loadState();
  // 実行
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: false,
    focus: undefined,
    collapsed: [],
    states: stored({ entered: "place" }),
    location: at("?map-1=read"),
  });
  // 検証
  expect(state.entered).toBe("place");
});

// 知らない ID（正常系）
test("test_read_map_state_when_unknown_id", async () => {
  // 準備
  const { readMapState } = await loadState();
  // 実行
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: true,
    focus: undefined,
    collapsed: [],
    states: empty(),
    location: at("?map-1=ghost"),
  });
  // 検証
  expect(state.entered).toBeUndefined();
});

// 状態の記録が空（正常系）
test("test_read_map_state_when_empty_states", async () => {
  // 準備
  const { readMapState } = await loadState();
  // 実行
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: true,
    focus: undefined,
    collapsed: [],
    states: empty(),
    location: at(""),
  });
  // 検証
  expect(state).toMatchObject({
    collapsed: [],
    entered: undefined,
    selected: [],
  });
});

// focus だけ（正常系）
test("test_read_map_state_when_focus", async () => {
  // 準備
  const { readMapState } = await loadState();
  // 実行
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: true,
    focus: "read",
    collapsed: [],
    states: empty(),
    location: at(""),
  });
  // 検証
  expect(state.entered).toBe("read");
});

// 保った状態を優先（正常系）
test("test_read_map_state_when_saved_over_focus", async () => {
  // 準備
  const { readMapState } = await loadState();
  // 実行
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: true,
    focus: "read",
    collapsed: [],
    states: stored({ entered: "place" }),
    location: at(""),
  });
  // 検証
  expect(state.entered).toBe("place");
});

// 中へ入る（正常系）
// 補足で最初に閉じる（正常系）
test("test_read_map_state_when_layout_collapsed", async () => {
  // 準備
  const { readMapState } = await loadState();
  const options = {
    index: 1,
    ids: IDS,
    urlState: true,
    focus: undefined,
    collapsed: ["store"],
    location: at(""),
  };
  // 実行
  const blank = readMapState({ ...options, states: empty() });
  const saved = readMapState({
    ...options,
    states: stored({ collapsed: [] }),
  });
  // 検証
  expect(blank.collapsed).toEqual(["store"]);
  expect(saved.collapsed).toEqual([]);
});

test("test_write_map_state", async () => {
  // 準備
  const { writeMapState, readMapState } = await loadState();
  const states = empty();
  const { history, calls } = recordingHistory();
  const state = {
    ...readMapState({
      index: 1,
      ids: IDS,
      urlState: true,
      focus: undefined,
      collapsed: [],
      states,
      location: at(""),
    }),
    entered: "read",
  };
  // 実行
  writeMapState({
    index: 1,
    state,
    urlState: true,
    states,
    history,
    location: at("?x=1"),
  });
  // 検証
  expect(states.get(KEY)?.["entered"]).toBe("read");
  expect(calls).toEqual(["/a.html?x=1&map-1=read"]);
  expect(history.length).toBe(1);
});

// url_state が false（正常系）
test("test_write_map_state_when_url_state_off", async () => {
  // 準備
  const { writeMapState, readMapState } = await loadState();
  const states = empty();
  const { history, calls } = recordingHistory();
  const state = {
    ...readMapState({
      index: 1,
      ids: IDS,
      urlState: false,
      focus: undefined,
      collapsed: [],
      states,
      location: at(""),
    }),
    entered: "read",
  };
  // 実行
  writeMapState({
    index: 1,
    state,
    urlState: false,
    states,
    history,
    location: at(""),
  });
  // 検証
  expect(calls).toEqual([]);
});

// 全体に戻る（正常系）
test("test_write_map_state_when_left", async () => {
  // 準備
  const { writeMapState, readMapState } = await loadState();
  const states = empty();
  const { history, calls } = recordingHistory();
  const state = {
    ...readMapState({
      index: 1,
      ids: IDS,
      urlState: true,
      focus: undefined,
      collapsed: [],
      states,
      location: at(""),
    }),
    entered: undefined,
  };
  // 実行
  writeMapState({
    index: 1,
    state,
    urlState: true,
    states,
    history,
    location: at("?map-1=read"),
  });
  // 検証
  expect(calls).toEqual(["/a.html"]);
});

// 全画面のモーダルの図は共有する状態だけを書く（正常系）
test("test_write_map_state_when_modal", async () => {
  // 準備
  const { writeMapState, readMapState } = await loadState();
  const states = stored({ entered: "read", selected: ["lib"] });
  const { history, calls } = recordingHistory();
  const state = {
    ...readMapState({
      index: 1,
      ids: IDS,
      urlState: true,
      focus: undefined,
      collapsed: [],
      states: empty(),
      location: at(""),
    }),
    entered: "place",
    selected: ["store"],
    collapsed: ["store"],
    groupSizes: { place: { w: 336, h: 274 } },
  };
  // 実行
  writeMapState({
    index: 1,
    state,
    urlState: true,
    states,
    history,
    location: at(""),
    scope: "modal",
  });
  // 検証
  const saved = states.get(KEY) ?? {};
  expect(saved["collapsed"]).toEqual(["store"]);
  expect(saved["groupSizes"]).toEqual({ place: { w: 336, h: 274 } });
  expect(saved["entered"]).toBe("read");
  expect(saved["selected"]).toEqual(["lib"]);
  expect(calls).toEqual([]);
});

// 読んだ状態を変えても記録は変わらない（正常系）
test("test_read_map_state_when_result_changed", async () => {
  // 準備
  const { readMapState } = await loadState();
  const states = stored({
    collapsed: ["read"],
    positions: { lib: { x: 1, y: 2 } },
  });
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: false,
    focus: undefined,
    collapsed: [],
    states,
    location: at(""),
  });
  // 実行
  state.collapsed.push("lib");
  const lib = state.positions["lib"];
  if (lib) lib.x = 99;
  // 検証
  expect(states.get(KEY)?.["collapsed"]).toEqual(["read"]);
  expect(states.get(KEY)?.["positions"]).toEqual({ lib: { x: 1, y: 2 } });
});

// 書いた後に図の状態を変えても記録は変わらない（正常系）
test("test_write_map_state_when_state_changed_after", async () => {
  // 準備
  const { writeMapState, readMapState } = await loadState();
  const states = empty();
  const { history } = recordingHistory();
  const state = {
    ...readMapState({
      index: 1,
      ids: IDS,
      urlState: false,
      focus: undefined,
      collapsed: [],
      states,
      location: at(""),
    }),
    collapsed: ["read"],
  };
  writeMapState({
    index: 1,
    state,
    urlState: false,
    states,
    history,
    location: at(""),
  });
  // 実行
  state.collapsed.push("lib");
  // 検証
  expect(states.get(KEY)?.["collapsed"]).toEqual(["read"]);
});

// 保った高さを図の状態の値で上書きしない（正常系）
test("test_write_map_state_when_height_saved", async () => {
  // 準備
  const { emptyMapState, writeMapState } = await loadState();
  const states = stored({ height: 420 });
  const { history } = recordingHistory();
  // 実行
  writeMapState({
    index: 1,
    state: { ...emptyMapState(), collapsed: ["read"], height: undefined },
    urlState: false,
    states,
    history,
    location: at(""),
  });
  // 検証
  expect(states.get(KEY)?.["collapsed"]).toEqual(["read"]);
  expect(states.get(KEY)?.["height"]).toBe(420);
});

// 変えた高さのみを入れ、もう一度作ると読み込む（正常系）
test("test_map_height_record", async () => {
  // 準備
  const { mapHeightRecord } = await loadState();
  const states = stored({ collapsed: ["read"], entered: "read" });
  const set = vi.spyOn(states, "set");
  const first = mapHeightRecord({ index: 1, states });
  // 実行
  first.save(420);
  // 検証
  expect(first.kept).toBeUndefined();
  expect(set).toHaveBeenCalledTimes(1);
  expect(mapHeightRecord({ index: 1, states }).kept).toBe(420);
  expect(states.get(KEY)?.["collapsed"]).toEqual(["read"]);
  expect(states.get(KEY)?.["entered"]).toBe("read");
});

// 図の番号ごとに分ける（正常系）
test("test_map_height_record_when_other_index", async () => {
  // 準備
  const { mapHeightRecord } = await loadState();
  const states = empty();
  // 実行
  mapHeightRecord({ index: 1, states }).save(420);
  mapHeightRecord({ index: 2, states }).save(500);
  // 検証
  expect(mapHeightRecord({ index: 1, states }).kept).toBe(420);
  expect(mapHeightRecord({ index: 2, states }).kept).toBe(500);
});

// 高さのみを保った図は、補足で最初に閉じるグループを閉じる（正常系）
test("test_map_height_record_when_only_height", async () => {
  // 準備
  const { mapHeightRecord, readMapState } = await loadState();
  const states = empty();
  // 実行
  mapHeightRecord({ index: 1, states }).save(420);
  const state = readMapState({
    index: 1,
    ids: IDS,
    urlState: false,
    focus: undefined,
    collapsed: ["store"],
    states,
    location: at(""),
  });
  // 検証
  expect(state.collapsed).toEqual(["store"]);
  expect(state.height).toBe(420);
});

// 数値でない高さを使用しない（正常系）
test("test_map_height_record_when_not_number", async () => {
  // 準備
  const { mapHeightRecord } = await loadState();
  // 実行
  const record = mapHeightRecord({
    index: 1,
    states: stored({ height: "420" }),
  });
  // 検証
  expect(record.kept).toBeUndefined();
});
