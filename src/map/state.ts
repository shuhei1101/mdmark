import type { DiagramHeightRecord } from "../diagram/diagram.interact.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import type { MapSide } from "./data.ts";

export type { MapSide } from "./data.ts";

/** 図ごとに保つ状態 */
export type MapState = {
  collapsed: string[];
  entered: string | undefined;
  selected: string[];
  positions: Record<string, { x: number; y: number }>;
  /** 動かした線の区間のずらし。count は動かしたときの線の点の数（配置し直して変わったら捨てる） */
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
};

/** クエリ文字列のキーの頭（`map-{図の番号}`） */
export const MAP_QUERY_PREFIX = "map-";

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

/** クエリ文字列 → 文書の状態の記録 → マーカーの focus の順に入るグループかブロックを決め、ほかの状態を記録から読む */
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
  const entered = [query ?? undefined, stored.entered, focus].find(known);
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

/** 文書の状態の記録に状態を書き、url_state が true なら入ったグループかブロックを history.replaceState でクエリ文字列に書く。scope が modal なら共有する状態だけを元の図の状態に重ねて書き、クエリ文字列は変えない。height は記録にある値を保つ */
export const writeMapState = ({
  index,
  scope,
  states,
  state,
  urlState,
  location,
  history,
}: {
  index: number;
  state: MapState;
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
      }
    : { ...state, height: stored?.height };
  // 複製して書き、図の状態を後から変えても記録が変わらないようにする
  states.set(key, structuredClone(value));
  if (!urlState || modal) return;
  const params = new URLSearchParams(location.search);
  const query = `${MAP_QUERY_PREFIX}${String(index)}`;
  if (state.entered === undefined) params.delete(query);
  else params.set(query, state.entered);
  const search = params.toString();
  const next = `${location.pathname}${search === "" ? "" : `?${search}`}${location.hash}`;
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (next !== current) history.replaceState(history.state, "", next);
};
