import type { DiagramHeightRecord } from "../diagram/diagram.interact.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import type { MapSide } from "./data.ts";

export type { MapSide } from "./data.ts";

/** 図の最初の見せ方の指定 */
export type MapSpec = {
  /** 最初に入るグループの指定（省いた場合は持たない） */
  focus?: string | undefined;
  /** 最初から閉じる ID */
  collapsed: string[];
};

// 項目を加える場合は、`readMapState` の読み取りにも加える。保存先は `mount` が渡す記録で、sessionStorage のキーをここで作らない
/** 図ごとに保つ状態 */
export type MapState = {
  collapsed: string[];
  entered: string | undefined;
  selected: string[];
  positions: Record<string, { x: number; y: number }>;
  /** 動かした線の区間のずらし。動かした順に並べ、自動配置の経路へ同じ順に適用する。count は、動かし始めたときの線（それまでのずらしを適用し、形状の輪郭につなぐ前）の点の数（1 つでも合わなければ、その線のずらしを全て使用しない） */
  wireShifts: Record<
    string,
    Array<{ segment: number; offset: number; count?: number }>
  >;
  attachments: Record<string, { from?: MapSide; to?: MapSide }>;
  order: string[] | undefined;
  /** 図を付けたときに記録にあった表示する枠の高さ。変えた高さは `mapHeightRecord` が記録へ入れる */
  height: number | undefined;
  /** 角で大きさを変えたグループの幅と高さ */
  groupSizes: Record<string, { w: number; h: number }>;
  /** 状態を保った時点の指定。状態の記録のみが持つ */
  spec?: MapSpec | undefined;
  /** 読者が外へ戻った状態か。状態の記録のみが持つ */
  left?: boolean | undefined;
};

/** クエリ文字列のキーの頭（`map-{図の番号}`） */
export const MAP_QUERY_PREFIX = "map-";

/** 状態の記録ごとの、図の番号から最後に描いた指定。値があれば、同じ `mount` か要素での再描画と分かる */
const drawnSpecs = new WeakMap<
  Map<string, Partial<MapState>>,
  Map<string, MapSpec>
>();

/** 指定した図の状態の記録。省いたときは付けるたびに空の記録を作る */
export const mapStatesOr = (
  states: Map<string, Partial<MapState>> | undefined,
): Map<string, Partial<MapState>> =>
  states ?? new Map<string, Partial<MapState>>();

/** 空の状態 */
export const emptyMapState = (): MapState => ({
  collapsed: [],
  entered: undefined,
  selected: [],
  positions: {},
  wireShifts: {},
  attachments: {},
  order: undefined,
  height: undefined,
  groupSizes: {},
});

/** 保った値がオブジェクトならその値、それ以外は空のオブジェクト */
const objectOr = <V>(
  value: Record<string, V> | undefined,
): Record<string, V> => (isRecord(value) ? value : {});

/** クエリ文字列 → 文書の状態の記録 → マーカーの focus の順に入るグループかブロックを決め、ほかの状態を記録から読む。読者が外へ戻った記録では focus を使用しない */
export const readMapState = ({
  states,
  index,
  ids,
  urlState,
  location,
  focus,
  collapsed,
}: {
  index: number;
  ids: Set<string>;
  urlState: boolean;
  focus: string | undefined;
  /** 補足の layout の collapsed が true のグループ。保った開閉の状態が無いときに閉じる */
  collapsed: string[];
  /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
  states: Map<string, Partial<MapState>>;
  location: Pick<Location, "search">;
}): MapState => {
  // 記録の値を複製して読み、図の状態と記録が同じオブジェクトを共有しないようにする
  const stored: Partial<MapState> = structuredClone(
    objectOr(states.get(String(index))),
  );
  const known = (id: unknown): id is string =>
    typeof id === "string" && ids.has(id);
  const list = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter(known) : [];
  const query = urlState
    ? new URLSearchParams(location.search).get(
        `${MAP_QUERY_PREFIX}${String(index)}`,
      )
    : null;
  const entered = [
    query ?? undefined,
    stored.entered,
    stored.left === true ? undefined : focus,
  ].find(known);
  return {
    ...emptyMapState(),
    collapsed: Array.isArray(stored.collapsed)
      ? list(stored.collapsed)
      : collapsed.filter(known),
    entered,
    selected: list(stored.selected),
    positions: objectOr(stored.positions),
    wireShifts: objectOr(stored.wireShifts),
    attachments: objectOr(stored.attachments),
    order: Array.isArray(stored.order)
      ? stored.order.filter((id): id is string => typeof id === "string")
      : undefined,
    height: typeof stored.height === "number" ? stored.height : undefined,
    groupSizes: objectOr(stored.groupSizes),
  };
};

/** 記録の図の番号の値から保った高さを読み、変えた高さを同じ値の `height` にだけ入れる読み書きを作る */
export const mapHeightRecord = ({
  index,
  states,
}: {
  index: number;
  /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
  states: Map<string, Partial<MapState>>;
}): DiagramHeightRecord => {
  const key = String(index);
  const height: unknown = states.get(key)?.height;
  return {
    kept: typeof height === "number" ? height : undefined,
    save: (next) => {
      states.set(key, { ...states.get(key), height: next });
    },
  };
};

/** 全画面のモーダルの図が元の図と共有する状態 */
const SHARED_KEYS = [
  "collapsed",
  "positions",
  "wireShifts",
  "attachments",
  "groupSizes",
] as const satisfies ReadonlyArray<keyof MapState>;

/** 中へ入ったグループかブロックを、history.replaceState でクエリ文字列に書く（無ければキーを削除する） */
const writeEnteredQuery = ({
  index,
  entered,
  location,
  history,
}: {
  index: number;
  entered: string | undefined;
  history: Pick<History, "replaceState" | "state">;
  location: Pick<Location, "pathname" | "search" | "hash">;
}): void => {
  const params = new URLSearchParams(location.search);
  const query = `${MAP_QUERY_PREFIX}${String(index)}`;
  if (entered === undefined) params.delete(query);
  else params.set(query, entered);
  const search = params.toString();
  const next = `${location.pathname}${search === "" ? "" : `?${search}`}${location.hash}`;
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (next !== current) history.replaceState(history.state, "", next);
};

/** 2 つの指定の、片方だけが閉じる ID */
const changedIds = ({ a, b }: { a: MapSpec; b: MapSpec }): string[] => [
  ...a.collapsed.filter((id) => !b.collapsed.includes(id)),
  ...b.collapsed.filter((id) => !a.collapsed.includes(id)),
];

/** 2 つの指定が同じか（閉じる ID の並びの順は問わない） */
const isSameSpec = ({ a, b }: { a: MapSpec; b: MapSpec }): boolean =>
  a.focus === b.focus && changedIds({ a, b }).length === 0;

/** 閉じる指定が変わった既知の ID だけを今の指定に合わせた開閉。変わった ID が無ければ `undefined` */
const collapsedBySpec = ({
  collapsed,
  specs,
  ids,
}: {
  collapsed: string[];
  specs: { before: MapSpec; now: MapSpec };
  ids: ReadonlySet<string>;
}): string[] | undefined => {
  const changed = changedIds({ a: specs.before, b: specs.now }).filter((id) =>
    ids.has(id),
  );
  if (changed.length === 0) return undefined;
  const next = new Set(collapsed);
  for (const id of changed) {
    if (specs.now.collapsed.includes(id)) next.add(id);
    else next.delete(id);
  }
  return [...next];
};

/** 変わった focus で、記録の中へ入った状態にする ID（変えなければ `undefined`）。変わった focus が既知の ID なら、その ID。再描画で focus を省いたときは、読者が操作せず前の focus の中にいる図だけ、前の focus */
const enteredBySpec = ({
  stored,
  specs,
  ids,
  redrawn,
}: {
  stored: Partial<MapState>;
  specs: { before: MapSpec; now: MapSpec };
  ids: ReadonlySet<string>;
  redrawn: boolean;
}): string | undefined => {
  const { before, now } = specs;
  if (now.focus === before.focus) return undefined;
  if (now.focus !== undefined)
    return ids.has(now.focus) ? now.focus : undefined;
  const operated = stored.entered !== undefined || stored.left === true;
  if (!redrawn || operated || before.focus === undefined) return undefined;
  return ids.has(before.focus) ? before.focus : undefined;
};

/** 変わった指定を記録に反映した値（変える所が無ければ `next` は `undefined`）と、中へ入る ID */
const respecified = ({
  stored,
  specs,
  ids,
  redrawn,
}: {
  stored: Partial<MapState>;
  specs: { before: MapSpec; now: MapSpec };
  ids: ReadonlySet<string>;
  redrawn: boolean;
}): { entered: string | undefined; next: Partial<MapState> | undefined } => {
  const entered = enteredBySpec({ stored, specs, ids, redrawn });
  const collapsed =
    stored.collapsed &&
    collapsedBySpec({ collapsed: stored.collapsed, specs, ids });
  const outdated =
    stored.spec !== undefined && !isSameSpec({ a: stored.spec, b: specs.now });
  if (entered === undefined && !collapsed && !outdated)
    return { entered, next: undefined };
  const { left, ...kept } = stored;
  return {
    entered,
    next: {
      ...kept,
      ...(entered === undefined ? { left } : { entered }),
      ...(collapsed ? { collapsed } : {}),
      spec: specs.now,
    },
  };
};

/** 前に描いた指定（同じ記録での再描画）か、記録に保った指定（同じ文書の描き始め）を返却し、今の指定を最後に描いた指定にする */
const takeBeforeSpec = ({
  states,
  key,
  spec,
}: {
  states: Map<string, Partial<MapState>>;
  key: string;
  spec: MapSpec;
}): { before: MapSpec | undefined; redrawn: boolean } => {
  const drawn = drawnSpecs.get(states) ?? new Map<string, MapSpec>();
  drawnSpecs.set(states, drawn);
  const before = drawn.get(key);
  drawn.set(key, structuredClone(spec));
  if (before) return { before, redrawn: true };
  return { before: states.get(key)?.spec, redrawn: false };
};

/** 前の描画から変わった focus と閉じる指定を状態の記録に反映し、focus を適用する描画かを返却する。readMapState の前に呼ぶ */
export const applyMapSpec = ({
  index,
  spec,
  ids,
  urlState,
  states,
  history,
  location,
}: {
  index: number;
  spec: MapSpec;
  ids: ReadonlySet<string>;
  urlState: boolean;
  /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
  states: Map<string, Partial<MapState>>;
  history: Pick<History, "replaceState" | "state">;
  location: Pick<Location, "pathname" | "search" | "hash">;
}): { focusChanged: boolean } => {
  const key = String(index);
  const { before, redrawn } = takeBeforeSpec({ states, key, spec });
  if (!before) return { focusChanged: true };
  const focusChanged = spec.focus !== before.focus;
  const { entered, next } = respecified({
    stored: states.get(key) ?? {},
    specs: { before, now: spec },
    ids,
    redrawn,
  });
  // readMapState がクエリ文字列を先に参照するため、再描画で入る ID はクエリ文字列にも書く
  if (entered !== undefined && entered === spec.focus && redrawn && urlState)
    writeEnteredQuery({ index, entered, location, history });
  if (next) states.set(key, structuredClone(next));
  return { focusChanged };
};

/** 文書の状態の記録に状態を書き、url_state が true なら入ったグループかブロックを history.replaceState でクエリ文字列に書く。scope が modal なら共有する状態だけを元の図の状態に重ねて書き、クエリ文字列は変えない。height は記録にある値を保つ。今の指定と、読者が外へ戻った状態かを一緒に入れる */
export const writeMapState = ({
  index,
  scope,
  states,
  state,
  spec,
  urlState,
  location,
  history,
}: {
  index: number;
  state: MapState;
  /** 今の指定（`applyMapSpec` に指定したもの） */
  spec: MapSpec;
  urlState: boolean;
  /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
  states: Map<string, Partial<MapState>>;
  history: Pick<History, "replaceState" | "state">;
  location: Pick<Location, "pathname" | "search" | "hash">;
  scope?: "page" | "modal";
}): void => {
  const key = String(index);
  const modal = scope === "modal";
  const stored = states.get(key);
  const value: Partial<MapState> = modal
    ? {
        ...stored,
        ...Object.fromEntries(SHARED_KEYS.map((name) => [name, state[name]])),
        spec: stored?.spec ?? spec,
      }
    : {
        ...state,
        height: stored?.height,
        spec,
        ...(state.entered === undefined ? { left: true } : {}),
      };
  // 複製して書き、図の状態を後から変えても記録が変わらないようにする
  states.set(key, structuredClone(value));
  if (!urlState || modal) return;
  writeEnteredQuery({ index, entered: state.entered, location, history });
};
