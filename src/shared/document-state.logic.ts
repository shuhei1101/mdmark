import type { MapState } from "../map/state.ts";
import type { SectionStates } from "../section/section.interact.ts";
import type { TableSortFilterStates } from "../table/table.interact.ts";
import type { TabStates } from "../tabs/tabs.interact.ts";
import { isRecord } from "./narrow.logic.ts";
import type { PartStates } from "./part-states.interact.ts";

/** 文書ごとの状態を記載する sessionStorage のキーの頭 */
export const DOCUMENT_STATE_KEY_PREFIX = "mdmark-document-state:";

/** 状態を書き込んだ文書のキーを、書き込んだ順に並べた JSON の配列を記載する sessionStorage のキー */
export const DOCUMENT_STATE_ORDER_KEY = "mdmark-document-state-order";

/** 状態を保つ文書のキーの数の上限。超えたら最も前に書き込んだキーから削除する。sessionStorage の上限 5 MiB の 20% を割り当て、最も大きい記録の約 90 KB と安全率 20% から求めた値 */
export const DOCUMENT_STATE_LIMIT = 9;

/** 開閉の記録の値 */
type OpenState = { open: boolean; marker: string };

/** 表の並べ替えと絞り込みの記録の値 */
type TableSortFilterState =
  TableSortFilterStates extends Map<string, infer Value> ? Value : never;

// 状態を保つ部品を追加する場合は、部品ごとに別の sessionStorage・localStorage のキーを作らず、次のとおりにする
// - `DocumentState` と `DocumentStates` に、部品の状態のキーと記録を加える
// - `readDocumentState` に値の確認、`documentStateOf` に記録から状態への変換を加える
// - `mount` が、加えた記録を部品へ渡す
// - `DOCUMENT_STATE_LIMIT` の見積もりを見直す
/** sessionStorage に JSON で記載する、1 つの文書の読者が変えた部品の状態 */
export type DocumentState = {
  /** セクションの開閉 */
  sections: Record<string, OpenState>;
  /** 部品の開閉のうち、種類が `details`・`tree`・`code`・`row-detail`・`table-tree` のもの */
  parts: Record<string, OpenState>;
  /** 組の無いタブの選んだタブ名 */
  tabs: Record<string, { name: string; marker: string }>;
  /** 表の並べ替え・絞り込み・読者が変えた列の幅 */
  tables: Record<string, TableSortFilterState>;
  /** map の図の状態（図の番号ごと） */
  maps: Record<string, Partial<MapState>>;
  /** 図の表示する枠の高さ（`diagramHeightKey` の鍵ごと。px） */
  diagramHeights: Record<string, number>;
  /** 動画の幅（`mediaWidthKey` の鍵ごと。px） */
  mediaWidths: Record<string, number>;
};

/** 各部品の操作へ指定する記録の組 */
export type DocumentStates = {
  /** セクションの開閉の記録 */
  sectionStates: SectionStates;
  /** 部品の開閉の記録 */
  partStates: PartStates;
  /** 組の無いタブの選択の記録 */
  tabStates: TabStates;
  /** 表の並べ替えと絞り込みの記録 */
  tableStates: TableSortFilterStates;
  /** map の図の状態の記録（図の番号ごと） */
  mapStates: Map<string, Partial<MapState>>;
  /** 図の表示する枠の高さの記録 */
  diagramHeights: Map<string, number>;
  /** 動画の幅の記録 */
  mediaWidths: Map<string, number>;
  /** 保留した通知があればその場で `onChange` を呼ぶ関数 */
  flush: () => void;
};

/** 保つ部品の開閉の種類 */
const KEPT_PART_KINDS = new Set([
  "details",
  "tree",
  "code",
  "row-detail",
  "table-tree",
]);

/** 同じページの同じ文書のキーだけが同じになる sessionStorage のキー */
export const documentStateKey = ({
  pathname,
  documentKey,
}: {
  /** ページの `location.pathname` */
  pathname: string;
  /** `mount` の `documentKey` */
  documentKey: string;
}): string =>
  `${DOCUMENT_STATE_KEY_PREFIX}${JSON.stringify([pathname, documentKey])}`;

/** オブジェクトの値のうち `accept` に合うものだけを残す */
const pickEntries = <Value>({
  record,
  accept,
}: {
  record: Record<string, unknown>;
  accept: (value: Record<string, unknown>) => Value | undefined;
}): Record<string, Value> => {
  const picked: Record<string, Value> = {};
  for (const [key, value] of Object.entries(record)) {
    const accepted = isRecord(value) ? accept(value) : undefined;
    if (accepted !== undefined) {
      picked[key] = accepted;
    }
  }
  return picked;
};

/** 開閉の記録の値として読み込む */
const toOpenState = (value: Record<string, unknown>): OpenState | undefined =>
  typeof value["open"] === "boolean" && typeof value["marker"] === "string"
    ? { open: value["open"], marker: value["marker"] }
    : undefined;

/** タブの選択の記録の値として読み込む */
const toTabState = (
  value: Record<string, unknown>,
): { name: string; marker: string } | undefined =>
  typeof value["name"] === "string" && typeof value["marker"] === "string"
    ? { name: value["name"], marker: value["marker"] }
    : undefined;

/** 列の幅の並びとして読み込む。配列でない値（幅を持たない前の記録を含む）は空にし、列の位置か幅が合わない要素を除く */
const toColumnWidths = (value: unknown): TableSortFilterState["widths"] =>
  Array.isArray(value)
    ? value.flatMap((item: unknown) => {
        if (!isRecord(item)) {
          return [];
        }
        const { column, width } = item;
        return typeof column === "number" &&
          Number.isInteger(column) &&
          column >= 0 &&
          typeof width === "number" &&
          Number.isFinite(width) &&
          width > 0
          ? [{ column, width }]
          : [];
      })
    : [];

/** 表の並べ替え・絞り込み・列の幅の記録の値として読み込む */
const toTableState = (
  value: Record<string, unknown>,
): TableSortFilterState | undefined =>
  isTableState(value)
    ? {
        sort: value.sort,
        filters: value.filters,
        widths: toColumnWidths(value["widths"]),
        marker: value.marker,
      }
    : undefined;

/** 表の並べ替えと絞り込みの記録の構造か（`marker` が文字列・`filters` が配列・`sort` が無いかオブジェクト） */
const isTableState = (
  value: Record<string, unknown>,
): value is Record<string, unknown> & Omit<TableSortFilterState, "widths"> =>
  typeof value["marker"] === "string" &&
  Array.isArray(value["filters"]) &&
  (value["sort"] === undefined || isRecord(value["sort"]));

/** `storage` の `key` を JSON として読み込み、`DocumentState` の構造なら返却する */
export const readDocumentState = ({
  storage,
  key,
}: {
  /** 保つ先 */
  storage: Storage | null;
  /** `documentStateKey` のキー */
  key: string;
}): DocumentState | undefined => {
  if (storage === null) {
    return undefined;
  }
  let text: string | null;
  try {
    text = storage.getItem(key);
  } catch (error) {
    console.warn("mdmark: 文書の状態を読み込めない", error);
    return undefined;
  }
  if (text === null) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (
    !isRecord(parsed) ||
    !isRecord(parsed["sections"]) ||
    !isRecord(parsed["parts"]) ||
    !isRecord(parsed["tabs"]) ||
    !isRecord(parsed["tables"])
  ) {
    return undefined;
  }
  return {
    sections: pickEntries({ record: parsed["sections"], accept: toOpenState }),
    parts: pickEntries({ record: parsed["parts"], accept: toOpenState }),
    tabs: pickEntries({ record: parsed["tabs"], accept: toTabState }),
    tables: pickEntries({ record: parsed["tables"], accept: toTableState }),
    ...readOptionalRecords(parsed),
  };
};

/** 無くてもよい図の状態・図の高さ・動画の幅を読む（オブジェクトでなければ空の記録） */
const readOptionalRecords = (
  parsed: Record<string, unknown>,
): Pick<DocumentState, "maps" | "diagramHeights" | "mediaWidths"> => ({
  maps: pickEntries({ record: recordOr(parsed["maps"]), accept: toMapState }),
  diagramHeights: pickSizes(recordOr(parsed["diagramHeights"])),
  mediaWidths: pickSizes(recordOr(parsed["mediaWidths"])),
});

/** 配列でないオブジェクトならその値、ほかは空のオブジェクト */
const recordOr = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

/** オブジェクトの図の状態 */
const toMapState = (value: Record<string, unknown>): Partial<MapState> =>
  value satisfies Partial<MapState>;

/** 値が正の整数の要素だけを残す */
const pickSizes = (record: Record<string, unknown>): Record<string, number> =>
  Object.fromEntries(
    Object.entries(record).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" &&
        Number.isInteger(entry[1]) &&
        entry[1] > 0,
    ),
  );

/** 書き込んだ順のキーの配列を読み込む（読み込めなければ空の配列） */
const readOrder = (storage: Storage): string[] => {
  try {
    const parsed: unknown = JSON.parse(
      storage.getItem(DOCUMENT_STATE_ORDER_KEY) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};

/** `storage` の `key` に状態の JSON を記載し、書き込んだ順を更新して上限を超えた分を前に書き込んだキーから削除する */
export const writeDocumentState = ({
  storage,
  key,
  state,
  limit,
}: {
  /** 保つ先 */
  storage: Storage | null;
  /** `documentStateKey` のキー */
  key: string;
  /** 保つ状態 */
  state: DocumentState;
  /** 保つ文書の数の上限 */
  limit: number;
}): void => {
  if (storage === null) {
    return;
  }
  try {
    storage.setItem(key, JSON.stringify(state));
    const order = [...readOrder(storage).filter((item) => item !== key), key];
    for (const removed of order.splice(0, Math.max(0, order.length - limit))) {
      storage.removeItem(removed);
    }
    storage.setItem(DOCUMENT_STATE_ORDER_KEY, JSON.stringify(order));
  } catch (error) {
    console.warn("mdmark: 文書の状態を記載できない", error);
  }
};

/** `set`・`delete`・`clear` の後に `notify` を呼ぶ `Map` */
const notifyingMap = <Value>({
  entries,
  notify,
}: {
  entries: Record<string, Value>;
  notify: () => void;
}): Map<string, Value> => {
  const map = new Map<string, Value>(Object.entries(entries));
  const set = map.set.bind(map);
  const remove = map.delete.bind(map);
  const clear = map.clear.bind(map);
  map.set = (...[key, value]) => {
    set(key, value);
    notify();
    return map;
  };
  map.delete = (key) => {
    const deleted = remove(key);
    notify();
    return deleted;
  };
  map.clear = () => {
    clear();
    notify();
  };
  return map;
};

/** 読み込んだ状態が無いときの空の状態 */
const EMPTY_DOCUMENT_STATE: DocumentState = {
  sections: {},
  parts: {},
  tabs: {},
  tables: {},
  maps: {},
  diagramHeights: {},
  mediaWidths: {},
};

/** 読み込んだ状態を入れた 7 つの記録を作り、同じタスクの中の記録の変更をまとめて `onChange` を 1 回呼ぶ */
export const createDocumentStates = ({
  stored,
  onChange,
}: {
  /** 読み込んだ状態（無ければ空の記録） */
  stored: DocumentState | undefined;
  /** 記録が変わったときに呼ぶ関数 */
  onChange: () => void;
}): DocumentStates => {
  let pending = false;
  const run = () => {
    if (!pending) {
      return;
    }
    pending = false;
    onChange();
  };
  const notify = () => {
    if (pending) {
      return;
    }
    pending = true;
    queueMicrotask(run);
  };
  const state = stored ?? EMPTY_DOCUMENT_STATE;
  return {
    sectionStates: notifyingMap({ entries: state.sections, notify }),
    partStates: notifyingMap({ entries: state.parts, notify }),
    tabStates: notifyingMap({ entries: state.tabs, notify }),
    tableStates: notifyingMap({ entries: state.tables, notify }),
    mapStates: notifyingMap({ entries: state.maps, notify }),
    diagramHeights: notifyingMap({ entries: state.diagramHeights, notify }),
    mediaWidths: notifyingMap({ entries: state.mediaWidths, notify }),
    flush: run,
  };
};

/** 記録の組を保つ状態にする。部品の開閉は種類が `details`・`tree`・`code`・`row-detail`・`table-tree` のものだけを入れる */
export const documentStateOf = (states: DocumentStates): DocumentState => ({
  sections: Object.fromEntries(states.sectionStates),
  parts: Object.fromEntries(
    [...states.partStates].filter(([key]) =>
      KEPT_PART_KINDS.has(key.slice(0, key.indexOf("|"))),
    ),
  ),
  tabs: Object.fromEntries(states.tabStates),
  tables: Object.fromEntries(states.tableStates),
  maps: Object.fromEntries(states.mapStates),
  diagramHeights: Object.fromEntries(states.diagramHeights),
  mediaWidths: Object.fromEntries(states.mediaWidths),
});
