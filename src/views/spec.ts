import { isRecord, oneOf } from "../shared/narrow.logic.ts";
import { checkScrollPosition } from "../shared/scroll-position.logic.ts";
import {
  FILTER_KINDS,
  type FilterKind,
  isSortOrder,
} from "../table/table.logic.ts";

/** ボードの列の見出しに使用できるアイコンの名前 */
export const VIEW_ICON_NAMES = [
  "circle",
  "circle-dashed",
  "circle-dot",
  "circle-pause",
  "circle-check",
  "circle-x",
  "inbox",
  "archive",
  "clock",
  "flag",
  "star",
  "bug",
  "eye",
  "lock",
  "zap",
  "ban",
] as const;

/** ボードの列の見出しに使用できるアイコンの名前 */
export type ViewIconName = (typeof VIEW_ICON_NAMES)[number];

/** ボードの列の値から参照する既定のアイコン。無い値は `FALLBACK_VALUE_ICON` */
export const DEFAULT_VALUE_ICONS: Readonly<Record<string, ViewIconName>> = {
  未着手: "circle-dashed",
  進行中: "circle-dot",
  保留: "circle-pause",
  完了: "circle-check",
  中止: "circle-x",
};

/** 既定の対応にも `icons` にも無い値のアイコン */
export const FALLBACK_VALUE_ICON: ViewIconName = "circle";

/** `mountView` に指定する項目と表示の指定 */
export type MdmarkViewOptions = {
  /** 列名。表形式の列の並びと、ボードの項目に出す値の並び */
  columns: string[];
  /** 列名をキーにした項目の値。並びは表の行の順 */
  items: Record<string, string>[];
  /** ボードで列に分ける列名 */
  group?: string | undefined;
  /** 描いた直後に出すビュー */
  default?: "board" | "table" | undefined;
  /** 表形式で絞り込みを付ける列と種類 */
  filter?: Record<string, FilterKind> | undefined;
  /** 表形式で値ごとの並べ替えの順を指定する列と、値をキー・整数の番号を値にした対応。ボードの列と項目の並びには使用しない */
  sortOrder?: Record<string, Record<string, number>> | undefined;
  /** ボードの列の見出しの値からアイコンの名前を参照する対応。既定の対応に重ねる */
  icons?: Record<string, ViewIconName> | undefined;
};

/** `mountView` の Promise の値 */
export type MdmarkViewHandle = {
  /** 要素の中を空にし、ビューの操作と `document` の受け取りを解除する。2 回目以降は何もしない */
  destroy: () => void;
};

/** `render` が `div.mdmark-view` の `data-view` に JSON で記載し、`attachView` が読み込む指定 */
export type ViewSpec = {
  /** ボードで分ける列の位置。`group=` が無いか表に無ければ `null` */
  group: number | null;
  /** 描いた直後に出すビュー */
  mode: "board" | "table";
  /** `group=` の列が表に無いときの記載の警告の `id`。それ以外は空 */
  boardDisabled: string;
  /** `icons=` の読み込めた対応 */
  icons: Record<string, ViewIconName>;
};

/** `data-view` に埋めた値が `ViewSpec` の構造か */
export const isViewSpec = (value: unknown): value is ViewSpec =>
  isRecord(value) &&
  (value["group"] === null || typeof value["group"] === "number") &&
  (value["mode"] === "board" || value["mode"] === "table") &&
  typeof value["boardDisabled"] === "string" &&
  isRecord(value["icons"]) &&
  Object.values(value["icons"]).every(
    (icon) => typeof icon === "string" && isViewIconName(icon),
  );

/** アイコンの名前として使用できるか */
export const isViewIconName = (name: string): name is ViewIconName => {
  return oneOf(VIEW_ICON_NAMES)(name);
};

/** 空でなく重ならない文字列を 1 つ以上並べた配列か */
const isColumnList = (columns: unknown): columns is string[] => {
  return (
    Array.isArray(columns) &&
    columns.length > 0 &&
    columns.every((column) => typeof column === "string" && column !== "") &&
    new Set(columns).size === columns.length
  );
};

/** 文字列の値だけを持つオブジェクトの配列か */
const isItemList = (items: unknown): boolean => {
  return (
    Array.isArray(items) &&
    items.every(
      (item) =>
        isRecord(item) &&
        Object.values(item).every((v) => typeof v === "string"),
    )
  );
};

/** 列名のどれかか（省略を含む） */
const isGroupOption = ({
  group,
  names,
}: {
  group: unknown;
  names: string[];
}): boolean => {
  return (
    group === undefined || (typeof group === "string" && names.includes(group))
  );
};

/** 列名をキーに絞り込みの種類を値にしたオブジェクトか（省略を含む） */
const isFilterOption = ({
  filter,
  names,
}: {
  filter: unknown;
  names: string[];
}): boolean => {
  return (
    filter === undefined ||
    (isRecord(filter) &&
      Object.entries(filter).every(
        ([name, kind]) => names.includes(name) && oneOf(FILTER_KINDS)(kind),
      ))
  );
};

/** `board` か `table`（`board` は `group` があるときだけ）か（省略を含む） */
const isModeOption = ({
  mode,
  group,
}: {
  mode: unknown;
  group: unknown;
}): boolean => {
  if (mode === undefined || mode === "table") {
    return true;
  }
  return mode === "board" && group !== undefined;
};

/** 値からアイコンの名前を参照するオブジェクトか（省略を含む） */
const isIconsOption = (icons: unknown): boolean => {
  return (
    icons === undefined ||
    (isRecord(icons) &&
      Object.values(icons).every(
        (name) => typeof name === "string" && isViewIconName(name),
      ))
  );
};

/** 列名をキーに値ごとの並べ替えの順の組を値にしたオブジェクトか（省略を含む） */
const isSortOrderOption = ({
  sortOrder,
  names,
}: {
  sortOrder: unknown;
  names: string[];
}): boolean => {
  return (
    sortOrder === undefined ||
    (isRecord(sortOrder) &&
      Object.entries(sortOrder).every(
        ([name, order]) => names.includes(name) && isSortOrder(order),
      ))
  );
};

/** `mountView` の引数がインターフェース定義のとおりかを確認し、合わなければ誤った引数の名前を含む `TypeError` を投げる */
export const checkViewOptions: (
  options: unknown,
) => asserts options is MdmarkViewOptions & { el: HTMLElement } = (options) => {
  if (!isRecord(options)) {
    throw new TypeError("引数はオブジェクトで指定してください");
  }
  const { el, ...opts } = options;
  if (!(el instanceof HTMLElement)) {
    throw new TypeError("el は HTMLElement で指定してください");
  }
  const { columns, items, group, filter, icons } = opts;
  if (!isColumnList(columns)) {
    throw new TypeError(
      "columns は、空でなく重ならない文字列を 1 つ以上並べた配列で指定してください",
    );
  }
  if (!isItemList(items)) {
    throw new TypeError(
      "items は、列名をキーに文字列の値を持つオブジェクトの配列で指定してください",
    );
  }
  if (!isGroupOption({ group, names: columns })) {
    throw new TypeError("group は columns のどれかで指定してください");
  }
  if (!isFilterOption({ filter, names: columns })) {
    throw new TypeError(
      `filter は、columns のどれかをキーに ${FILTER_KINDS.join("・")} のどれかを値にしたオブジェクトで指定してください`,
    );
  }
  if (!isModeOption({ mode: opts["default"], group })) {
    throw new TypeError(
      "default は board か table で指定してください（board は group があるときだけ）",
    );
  }
  if (!isIconsOption(icons)) {
    throw new TypeError(
      `icons は、値からアイコンの名前を参照するオブジェクトで指定してください。使用できるアイコンは ${VIEW_ICON_NAMES.join("・")} です`,
    );
  }
  if (!isSortOrderOption({ sortOrder: opts["sortOrder"], names: columns })) {
    throw new TypeError(
      "sortOrder は、columns のどれかをキーに、値をキー・整数の番号を値にしたオブジェクトを値にしたオブジェクトで指定してください",
    );
  }
};

/** `<mdmark-view>` の `boardColumns` の、ボードの列 1 つの指定 */
export type MdmarkViewBoardColumn = {
  /** 列の見出しに、カードの数の代わりに出す件数（0 以上の整数） */
  count?: number | undefined;
  /** 列の、カードの一覧か 0 件の表示の後に配置する要素。複製せず、描き直しでも同じ要素を配置する */
  footer?: HTMLElement | undefined;
};

/** ビューのカスタム要素だけの指定 */
type ViewElementOptions = {
  order: unknown;
  columnEmptyText: unknown;
  boardColumns: unknown;
  viewSwitch: unknown;
  filterDrawer: unknown;
  stackMaxWidth: unknown;
  dragScroll: unknown;
  fill: unknown;
  scrollPosition: unknown;
};

/** 誤りの指定の名前と内容 */
type ViewOptionIssue = { name: string; reason: string };

/** `order` の誤り */
const orderIssue = (order: unknown): ViewOptionIssue | undefined => {
  if (order === undefined) {
    return undefined;
  }
  if (!Array.isArray(order)) {
    return {
      name: "order",
      reason: "order は group の列の値を並べた文字列の配列で指定してください",
    };
  }
  const index = order.findIndex((value) => typeof value !== "string");
  return index >= 0
    ? {
        name: `order[${String(index)}]`,
        reason: `order[${String(index)}] は group の列の値を文字列で指定してください`,
      }
    : undefined;
};

/** `columnEmptyText` の誤り */
const columnEmptyTextIssue = (
  columnEmptyText: unknown,
): ViewOptionIssue | undefined =>
  columnEmptyText === undefined ||
  (isRecord(columnEmptyText) &&
    Object.values(columnEmptyText).every((text) => typeof text === "string"))
    ? undefined
    : {
        name: "columnEmptyText",
        reason:
          "columnEmptyText は group の列の値をキーに、0 件のときの文言を値にしたオブジェクトで指定してください",
      };

/** 0 以上の整数か */
const isCount = (value: unknown): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** 要素か。`HTMLElement` の無い環境（Node）では、どの値も要素にしない */
const isHtmlElement = (value: unknown): value is HTMLElement =>
  typeof HTMLElement !== "undefined" && value instanceof HTMLElement;

/** `boardColumns` の列 1 つの指定の誤り。`used` は、先に確認した列の末尾の要素 */
const boardColumnIssue = ({
  name,
  column,
  used,
}: {
  name: string;
  column: unknown;
  used: Set<unknown>;
}): ViewOptionIssue | undefined => {
  if (column === undefined) {
    return undefined;
  }
  if (!isRecord(column)) {
    return {
      name,
      reason: `${name} は count と footer を持つオブジェクトで指定してください`,
    };
  }
  const { count, footer, ...others } = column;
  const [unknownKey] = Object.keys(others);
  if (unknownKey !== undefined) {
    return {
      name: `${name}.${unknownKey}`,
      reason: `${name}.${unknownKey} は指定できません。count と footer を指定してください`,
    };
  }
  if (count !== undefined && !isCount(count)) {
    return {
      name: `${name}.count`,
      reason: `${name}.count は 0 以上の整数で指定してください`,
    };
  }
  if (footer === undefined) {
    return undefined;
  }
  if (!isHtmlElement(footer)) {
    return {
      name: `${name}.footer`,
      reason: `${name}.footer は HTMLElement で指定してください`,
    };
  }
  if (used.has(footer)) {
    return {
      name: `${name}.footer`,
      reason: `${name}.footer がほかの列と同じ要素です。列ごとに別の要素を指定してください`,
    };
  }
  used.add(footer);
  return undefined;
};

/** `boardColumns` の誤り */
const boardColumnsIssue = (
  boardColumns: unknown,
): ViewOptionIssue | undefined => {
  if (boardColumns === undefined) {
    return undefined;
  }
  if (!isRecord(boardColumns)) {
    return {
      name: "boardColumns",
      reason:
        "boardColumns は group の列の値をキーに、列ごとの指定を値にしたオブジェクトで指定してください",
    };
  }
  const used = new Set<unknown>();
  for (const [value, column] of Object.entries(boardColumns)) {
    const issue = boardColumnIssue({
      name: `boardColumns.${value}`,
      column,
      used,
    });
    if (issue) {
      return issue;
    }
  }
  return undefined;
};

/** `stackMaxWidth` の誤り */
const stackMaxWidthIssue = (
  stackMaxWidth: unknown,
): ViewOptionIssue | undefined =>
  stackMaxWidth === undefined ||
  (typeof stackMaxWidth === "number" &&
    Number.isInteger(stackMaxWidth) &&
    stackMaxWidth >= 1)
    ? undefined
    : {
        name: "stackMaxWidth",
        reason: "stackMaxWidth は 1 以上の整数（px）で指定してください",
      };

/** `order`・`columnEmptyText`・`boardColumns`・`viewSwitch`・`filterDrawer`・`stackMaxWidth`・`dragScroll`・`fill`・`scrollPosition` を確認し、最初に見つけた誤りの指定の名前と内容を返却する */
export const checkViewElementOptions = ({
  order,
  columnEmptyText,
  boardColumns,
  viewSwitch,
  filterDrawer,
  dragScroll,
  fill,
  scrollPosition,
  stackMaxWidth,
}: ViewElementOptions): ViewOptionIssue | undefined => {
  const issue =
    orderIssue(order) ??
    columnEmptyTextIssue(columnEmptyText) ??
    boardColumnsIssue(boardColumns);
  if (issue) {
    return issue;
  }
  const flags = [
    ["viewSwitch", viewSwitch],
    ["filterDrawer", filterDrawer],
    ["dragScroll", dragScroll],
    ["fill", fill],
  ] as const;
  for (const [name, value] of flags) {
    if (value !== undefined && typeof value !== "boolean") {
      return { name, reason: `${name} は true か false で指定してください` };
    }
  }
  return (
    stackMaxWidthIssue(stackMaxWidth) ?? checkScrollPosition(scrollPosition)
  );
};
