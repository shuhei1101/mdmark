import { expect, test, vi } from "vitest";
import type { MapSpec, MapState } from "../../../../src/map/state.ts";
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

// 中へ入ったグループを、保存先と URL のクエリに記載する（正常系）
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
    spec: { collapsed: [] },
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
    spec: { collapsed: [] },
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
    spec: { collapsed: [] },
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
    spec: { collapsed: [] },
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
    spec: { collapsed: [] },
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
    spec: { collapsed: [] },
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

// 外へ戻った状態では focus に入らない（正常系）
test("test_read_map_state_when_left", async () => {
  // 準備
  const { readMapState } = await loadState();
  const spec = { focus: "read", collapsed: [] };
  const enteredOf = (record: object) =>
    readMapState({
      index: 1,
      ids: IDS,
      urlState: true,
      focus: "read",
      collapsed: [],
      states: stored({ spec, ...record }),
      location: at(""),
    }).entered;
  // 実行・検証
  expect(enteredOf({ left: true })).toBeUndefined();
  expect(enteredOf({ entered: "ghost" })).toBe("read");
  expect(enteredOf({})).toBe("read");
});

// 今の指定と、外へ戻った状態かを一緒に保つ（正常系）
test("test_write_map_state_when_spec", async () => {
  // 準備
  const { emptyMapState, writeMapState } = await loadState();
  const states = empty();
  const { history } = recordingHistory();
  const first = { focus: "read", collapsed: ["store"] };
  const other = { focus: "place", collapsed: [] };
  const write = ({
    target,
    ...options
  }: {
    target: States;
    spec: MapSpec;
    entered: string | undefined;
    scope?: "modal";
  }) => {
    const { entered, ...rest } = options;
    writeMapState({
      index: 1,
      state: { ...emptyMapState(), entered },
      urlState: false,
      states: target,
      history,
      location: at(""),
      ...rest,
    });
    return target.get(KEY);
  };
  // 実行・検証（外へ戻った状態を書く）
  expect(
    write({ target: states, spec: first, entered: undefined }),
  ).toMatchObject({ spec: first, left: true });
  // 実行・検証（全画面の図は、元の図の指定と外へ戻った状態を保つ）
  expect(
    write({ target: states, spec: other, entered: undefined, scope: "modal" }),
  ).toMatchObject({ spec: first, left: true });
  // 実行・検証（中へ入った状態を書く）
  const entered = write({ target: states, spec: first, entered: "lib" });
  expect(entered).toMatchObject({ spec: first, entered: "lib" });
  expect(entered?.["left"]).toBeUndefined();
  // 実行・検証（空の記録に全画面の図の状態を書く）
  const modal = write({
    target: empty(),
    spec: other,
    entered: undefined,
    scope: "modal",
  });
  expect(modal?.["spec"]).toEqual(other);
  expect(modal?.["left"]).toBeUndefined();
  expect(modal?.["entered"]).toBeUndefined();
});

/** 図の番号 1 に、変わった指定を反映する */
const applySpec = async ({
  states,
  spec,
  search = "",
  urlState = true,
}: {
  states: Map<string, Partial<MapState>>;
  spec: MapSpec;
  search?: string;
  urlState?: boolean;
}) => {
  const { applyMapSpec, readMapState } = await loadState();
  const { history, calls } = recordingHistory();
  const result = applyMapSpec({
    index: 1,
    spec,
    ids: new Set([...IDS, "added"]),
    urlState,
    states,
    history,
    location: at(search),
  });
  const url = calls.at(-1);
  return {
    ...result,
    url,
    record: states.get(KEY),
    // 書き換えた後の URL で読み取った、入るグループ
    entered: readMapState({
      index: 1,
      ids: IDS,
      urlState,
      focus: spec.focus,
      collapsed: spec.collapsed,
      states,
      location: at(url === undefined ? search : url.replace("/a.html", "")),
    }).entered,
  };
};

// 指定が同じなら記録を変えない（正常系）
test("test_apply_map_spec_when_unchanged", async () => {
  // 準備
  const spec = { focus: "read", collapsed: ["store"] };
  const states = stored({ collapsed: [], entered: "read", spec });
  const set = vi.spyOn(states, "set");
  // 実行
  const { focusChanged, url } = await applySpec({
    states,
    spec: { focus: "read", collapsed: ["store"] },
  });
  // 検証
  expect(set).not.toHaveBeenCalled();
  expect(url).toBeUndefined();
  expect(focusChanged).toBe(false);
});

// 変わった ID のみ、指定の開閉にする（正常系）
test("test_apply_map_spec_when_collapsed_changed", async () => {
  // 準備
  const states = stored({
    collapsed: ["lib", "store"],
    entered: "read",
    spec: { collapsed: ["store"] },
  });
  const spec = { collapsed: ["place", "added"] };
  // 実行
  const { record } = await applySpec({ states, spec });
  // 検証
  expect(new Set(record?.collapsed)).toEqual(
    new Set(["lib", "place", "added"]),
  );
  expect(record?.spec).toEqual(spec);
});

// 再描画で変わった focus に入り、クエリ文字列を書き換える（正常系）
test.each([
  { urlState: true, url: "/a.html?map-1=place" },
  { urlState: false, url: undefined },
])(
  "test_apply_map_spec_when_focus_changed ($urlState)",
  async ({ urlState, url }) => {
    // 準備
    const states: Map<string, Partial<MapState>> = new Map();
    await applySpec({
      states,
      spec: { focus: "read", collapsed: [] },
      urlState,
    });
    states.set(KEY, {
      entered: "lib",
      collapsed: [],
      spec: { focus: "read", collapsed: [] },
    });
    // 実行
    const result = await applySpec({
      states,
      spec: { focus: "place", collapsed: [] },
      search: "?map-1=lib",
      urlState,
    });
    // 検証
    expect(result.record?.entered).toBe("place");
    expect(result.focusChanged).toBe(true);
    expect(result.url).toBe(url);
  },
);

// 読者が操作していない図でも、再描画で変わった focus をクエリ文字列より優先する（正常系）
test("test_apply_map_spec_when_not_operated", async () => {
  // 準備
  const states: Map<string, Partial<MapState>> = new Map();
  const search = "?map-1=lib";
  const spec = { focus: "read", collapsed: [] };
  await applySpec({ states, spec, search });
  // 実行・検証（同じ指定）
  const same = await applySpec({ states, spec, search });
  expect(same.entered).toBe("lib");
  expect(same.url).toBeUndefined();
  expect(states.size).toBe(0);
  // 実行・検証（変わった focus）
  const changed = await applySpec({
    states,
    spec: { focus: "place", collapsed: [] },
    search,
  });
  expect(changed.entered).toBe("place");
  expect(changed.url).toBe("/a.html?map-1=place");
  expect(changed.record?.spec?.focus).toBe("place");
});

// 保存した状態で描き始めた場合は、クエリ文字列を書き換えない（正常系）
test.each([
  { search: "?map-1=lib", entered: "lib" },
  { search: "", entered: "place" },
])(
  "test_apply_map_spec_when_restored ($search)",
  async ({ search, entered }) => {
    // 準備
    const states = stored({
      entered: "lib",
      collapsed: [],
      spec: { focus: "read", collapsed: [] },
    });
    // 実行
    const result = await applySpec({
      states,
      spec: { focus: "place", collapsed: [] },
      search,
    });
    // 検証
    expect(result.record?.entered).toBe("place");
    expect(result.url).toBeUndefined();
    expect(result.entered).toBe(entered);
  },
);

// 省いた値に変わった場合は今の状態を保ち、同じ focus をもう一度指定すると入る（正常系）
test("test_apply_map_spec_when_focus_omitted", async () => {
  // 準備（外へ戻った図と、操作していない図）
  const read = { focus: "read", collapsed: [] };
  const omitted = { collapsed: [] };
  const left: Map<string, Partial<MapState>> = stored({
    left: true,
    collapsed: [],
    spec: read,
  });
  const untouched: Map<string, Partial<MapState>> = new Map();
  await applySpec({ states: left, spec: read });
  await applySpec({ states: untouched, spec: read });
  // 実行・検証（外へ戻った図）
  const stayed = await applySpec({ states: left, spec: omitted });
  expect(stayed.record?.entered).toBeUndefined();
  expect(stayed.record?.spec?.focus).toBeUndefined();
  const entered = await applySpec({ states: left, spec: read });
  expect(entered.record?.entered).toBe("read");
  expect(entered.record?.left).toBeUndefined();
  // 実行・検証（操作していない図）
  const kept = await applySpec({ states: untouched, spec: omitted });
  expect(kept.entered).toBe("read");
  const again = await applySpec({ states: untouched, spec: read });
  expect(again.entered).toBe("read");
});

// 前の指定が無い図では、記録に何も書かない（正常系）
test.each([
  { name: "空の記録", states: () => empty() },
  { name: "高さだけの記録", states: () => stored({ height: 320 }) },
])("test_apply_map_spec_when_not_saved ($name)", async ({ states }) => {
  // 準備
  const target = states();
  const set = vi.spyOn(target, "set");
  // 実行
  const { focusChanged } = await applySpec({
    states: target,
    spec: { focus: "read", collapsed: ["store"] },
  });
  // 検証
  expect(set).not.toHaveBeenCalled();
  expect(focusChanged).toBe(true);
});

// 操作していない図の記録でも、別の mount で描き始めた時に変わった指定を反映する（正常系）
test("test_apply_map_spec_when_restored_after_update", async () => {
  // 準備
  const { emptyMapState, writeMapState } = await loadState();
  const read = { focus: "read", collapsed: [] };
  const lib = { focus: "lib", collapsed: [] };
  const recordAfter = async (specs: MapSpec[]) => {
    const states: Map<string, Partial<MapState>> = new Map();
    for (const spec of specs) await applySpec({ states, spec });
    return new Map(states);
  };
  const changed = await recordAfter([read, { focus: "place", collapsed: [] }]);
  const omitted = await recordAfter([read, { collapsed: [] }]);
  const folded: Map<string, Partial<MapState>> = new Map();
  writeMapState({
    index: 1,
    spec: { collapsed: [] },
    state: { ...emptyMapState(), collapsed: ["store"] },
    urlState: false,
    states: folded,
    history: recordingHistory().history,
    location: at(""),
    scope: "modal",
  });
  // 実行
  const results = [
    await applySpec({ states: changed, spec: lib }),
    await applySpec({ states: omitted, spec: lib }),
    await applySpec({
      states: new Map(folded),
      spec: { collapsed: ["place"] },
    }),
  ];
  // 検証
  expect(results[0]?.record?.entered).toBe("lib");
  expect(results[1]?.record?.entered).toBe("lib");
  expect(results[2]?.record?.collapsed).toEqual(["store", "place"]);
});
