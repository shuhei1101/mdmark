import { escapeHtml } from "../shared/escape.logic.ts";
import { checkScrollPosition } from "../shared/scroll-position.logic.ts";
import type { TableState } from "./table.interact.ts";
import {
  type ColumnLines,
  defaultFilterKind,
  type FilterKind,
  findLongColumns,
  findNoSortColumns,
  isSortOrder,
} from "./table.logic.ts";
import type { TableFilter, TableOptions } from "./table.part.ts";

/** 行の値の型 */
export type MdmarkTableValue = string | number | null;

/** 列の定義（`<mdmark-table>` の `columns` の要素） */
export type MdmarkTableColumn = {
  /** 列のキー */
  key: string;
  /** 列名 */
  title: string;
  /** 描いた直後にピン止めする */
  pinned?: boolean;
  /** 描いた直後に隠す */
  hidden?: boolean;
  /** 絞り込み（`match` は値の配列の列の描いた直後の絞り込みの方法、`options` は `select` の候補の並び） */
  filter?: { type?: FilterKind; match?: "any" | "all"; options?: string[] };
  /** 列の幅。意味は表のマーカーの設定の `columns.{列名}.width` */
  width?:
    | { mode?: "auto" | "wrap" | "nowrap"; min?: number; max?: number }
    | undefined;
  /** 編集できる列 */
  editable?: boolean;
  /** セルの中身の描き方 */
  render?: (args: {
    value: MdmarkTableValue;
    row: MdmarkTableRow;
  }) => Node | string;
  /** 要素の幅がこの値（px）以下のとき、その列の見出しとセルを隠す */
  hideMaxWidth?: number;
  /** `false` の列は並べ替えのボタンを出さず、その列で並べ替えない */
  sortable?: boolean;
  /** 値ごとの並べ替えの順。セルの値をキー、順の番号（整数）を値にする */
  sortOrder?: Record<string, number> | undefined;
  /** 本文のセルの中身の縦の位置 */
  verticalAlign?: "top" | "middle";
  /** `false` の列は行の追加の入力行に欄を配置せず、`mdmark-row-add` の `values` に含めない */
  addInput?: boolean;
  /** 編集を始めたときの入力位置（省くと要素の `editCaret`） */
  editCaret?: MdmarkTableEditCaret;
  /** `true` の列は、行の値によらず値の配列の列にする（値ごとのチップと、どれかを含む・全てを含むの絞り込み） */
  multiValue?: boolean;
};

/** 並べ替え・絞り込み・ページ分けの担当（`element` は表の部品が全ての行を処理し、`app` はアプリが処理した 1 ページ分の行を指定する） */
export type MdmarkTableRowProcessing = "element" | "app";

/** 編集を始めたときの入力位置（`select` は値を全て選ぶ、`pointer` は押した位置の文字の間に置く） */
export type MdmarkTableEditCaret = "select" | "pointer";

/** 入力位置の指定が `select`・`pointer` か（省略を含む） */
const isOptionalEditCaret = (value: unknown): boolean =>
  value === undefined || value === "select" || value === "pointer";

/** 行のデータ（`<mdmark-table>` の `rows` の要素） */
export type MdmarkTableRow = {
  /** 行のキー */
  key: string;
  /** 列のキーごとの値 */
  values: Record<string, MdmarkTableValue | string[]>;
  /** `false` の行は編集できる列のセルでも編集を始めない */
  editable?: boolean;
  /** 行の `tr` に付ける class */
  className?: string;
  /** 列のキーごとのセルの `td` に付ける class */
  cellClassNames?: Record<string, string>;
};

/** 受け付ける機能（`add`・`rowpress` は表の部品の機能に含めず、行の追加のボタンと行を押せるかの指定に変換する） */
export const TABLE_ELEMENT_FEATURES = [
  "sort",
  "pin",
  "filter",
  "resize",
  "count",
  "columns",
  "reorder",
  "add",
  "rowpress",
] as const;

/** 機能の名前 */
export type MdmarkTableFeatureName = (typeof TABLE_ELEMENT_FEATURES)[number];

/** 入力した行のキーと入力欄の値を受け、誤りの文言か `null` を返却する */
export type MdmarkTableValidateKey = (args: {
  key: string;
  values: Record<string, string>;
}) => string | null;

/** 行の追加の指定（`features.add`） */
export type MdmarkTableAddFeature = {
  /** `false` で機能を除く */
  enabled?: boolean;
  /** 行のキーの入力欄のラベル。あると「行追加」で入力行を開く */
  keyTitle?: string;
  /** 入力した行のキーの検査 */
  validateKey?: MdmarkTableValidateKey;
  /** 空のキーの誤りの文言（省くと部品の文言） */
  emptyKeyMessage?: string;
  /** 重なるキーの誤りの文言。`{key}` を入力したキーに置き換える（省くと部品の文言） */
  duplicateKeyMessage?: string;
};

/** 表の機能（`<mdmark-table>` の `features`） */
export type MdmarkTableFeatures = Partial<
  Record<Exclude<MdmarkTableFeatureName, "add">, { enabled?: boolean }>
> & { add?: MdmarkTableAddFeature };

/** 列 1 つの絞り込みの値（`select` は配列、`text` は文字列、`date` は `from`・`to`、値の配列の列は `values` と `match`） */
export type MdmarkTableFilterValue =
  | string[]
  | string
  | { from?: string; to?: string }
  | { values: string[]; match: "any" | "all" };

/** 表の状態（`state` と `mdmark-table-state` の `detail`） */
export type MdmarkTableState = {
  /** 並べ替えている列と向き。`null` は並べ替えていない */
  sort?: { key: string; direction: "asc" | "desc" } | null;
  /** 列のキーごとの絞り込みの値 */
  filters?: Record<string, MdmarkTableFilterValue>;
  /** ピン止めしている列のキー */
  pinned?: string[];
  /** 隠している列のキー */
  hidden?: string[];
  /** 今の列の並び */
  order?: string[];
  /** 利用者が変えた列の幅（em） */
  widths?: Record<string, number>;
  /** 今のページ（1 始まり）。`pageSize` を持つ表だけが参照する */
  page?: number;
};

/** 行のキーが空のときに入力欄の下に出す誤りの文言 */
export const EMPTY_ROW_KEY_MESSAGE =
  "行のキーが空のため追加できませんでした。行のキーを入力してください。";

/** 指定の誤り */
export type TableSpecIssue = {
  /** 誤った指定の名前 */
  path: string;
  /** 誤りの内容と修正方法 */
  reason: string;
};

/** 確認済みの指定 */
export type TableSpec = {
  columns: MdmarkTableColumn[];
  rows: MdmarkTableRow[];
  features: MdmarkTableFeatures | undefined;
};

/** 種類 `data` の既定の機能 */
const DATA_FEATURES = ["sort", "pin", "filter", "resize"];

/** 絞り込みの種類 */
const FILTER_KINDS: readonly string[] = ["select", "text", "date"];

/** オブジェクト（配列と null を除く）か */
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 空でない文字列か */
const isFilledText = (value: unknown): value is string =>
  typeof value === "string" && value !== "";

/** 省いたか真偽値か */
const isOptionalBoolean = (value: unknown): boolean =>
  value === undefined || typeof value === "boolean";

/** 行の値に指定できる値か */
const isTableValue = (value: unknown): boolean =>
  value === null ||
  typeof value === "string" ||
  (typeof value === "number" && Number.isFinite(value)) ||
  isTextArray(value);

/** 文字列の配列か */
const isTextArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

/** 絞り込みの方法の値か */
const isMatch = (value: unknown): boolean => value === "any" || value === "all";

/** 誤りを作る */
const issueOf = ({
  path,
  reason,
}: {
  path: string;
  reason: string;
}): TableSpecIssue => ({
  path,
  reason,
});

/** 列の幅の指定の誤り */
const widthIssue = ({
  width,
  path,
}: {
  width: unknown;
  path: string;
}): TableSpecIssue | undefined => {
  if (width === undefined) {
    return undefined;
  }
  if (!isObject(width)) {
    return issueOf({
      path,
      reason:
        " にオブジェクトでない値が指定されています。`{ min, max }` のオブジェクトで指定してください。",
    });
  }
  for (const side of ["min", "max"] as const) {
    const value = width[side];
    if (value !== undefined && !(typeof value === "number" && value > 0)) {
      return issueOf({
        path: `${path}.${side}`,
        reason:
          " に正の数でない値が指定されています。em の数を正の数で指定してください。",
      });
    }
  }
  return undefined;
};

/** 列のキーと列名の誤り（重なりを `seen` に記録する） */
const identityIssue = ({
  column,
  path,
  seen,
}: {
  column: Record<string, unknown>;
  path: string;
  seen: { keys: Set<string>; titles: Set<string> };
}): TableSpecIssue | undefined => {
  for (const name of ["key", "title"] as const) {
    const value = column[name];
    const set = name === "key" ? seen.keys : seen.titles;
    if (!isFilledText(value)) {
      return issueOf({
        path: `${path}.${name}`,
        reason: " に空でない文字列を指定してください。",
      });
    }
    if (set.has(value)) {
      return issueOf({
        path: `${path}.${name}`,
        reason:
          " がほかの列と重なっています。列の定義の中で重ならない値を指定してください。",
      });
    }
    set.add(value);
  }
  return undefined;
};

/** 真偽値の指定（ピン止め・最初から隠す・編集できる列）の誤り */
const flagsIssue = ({
  column,
  path,
  index,
}: {
  column: Record<string, unknown>;
  path: string;
  index: number;
}): TableSpecIssue | undefined => {
  const name = (["pinned", "hidden", "editable"] as const).find(
    (flag) => !isOptionalBoolean(column[flag]),
  );
  if (name) {
    return issueOf({
      path: `${path}.${name}`,
      reason: " に真偽値を指定してください。",
    });
  }
  return index === 0 && column["hidden"] === true
    ? issueOf({
        path: `${path}.hidden`,
        reason: " は先頭の列に指定できません。先頭の列は隠せません。",
      })
    : undefined;
};

/** 狭い幅で隠すしきい値の指定の誤り */
const hideMaxWidthIssue = ({
  hideMaxWidth,
  path,
  index,
}: {
  hideMaxWidth: unknown;
  path: string;
  index: number;
}): TableSpecIssue | undefined => {
  if (hideMaxWidth === undefined) {
    return undefined;
  }
  if (
    !(
      typeof hideMaxWidth === "number" &&
      Number.isInteger(hideMaxWidth) &&
      hideMaxWidth >= 1
    )
  ) {
    return issueOf({
      path: `${path}.hideMaxWidth`,
      reason: " に 1 以上の整数（px）を指定してください。",
    });
  }
  if (index === 0) {
    return issueOf({
      path: `${path}.hideMaxWidth`,
      reason: " は先頭の列に指定できません。先頭の列は隠せません。",
    });
  }
  return undefined;
};

/** 狭い幅で隠すしきい値・並べ替え・縦の位置・行の追加の入力欄の指定の誤り */
const displayIssue = ({
  column,
  path,
  index,
}: {
  column: Record<string, unknown>;
  path: string;
  index: number;
}): TableSpecIssue | undefined => {
  const { hideMaxWidth, sortable, verticalAlign, addInput, editCaret } = column;
  const hideIssue = hideMaxWidthIssue({ hideMaxWidth, path, index });
  if (hideIssue) {
    return hideIssue;
  }
  if (!isOptionalBoolean(sortable)) {
    return issueOf({
      path: `${path}.sortable`,
      reason: " に真偽値を指定してください。",
    });
  }
  if (column["sortOrder"] !== undefined && !isSortOrder(column["sortOrder"])) {
    return issueOf({
      path: `${path}.sortOrder`,
      reason:
        " に、セルの値をキー、整数の番号を値にしたオブジェクトを指定してください。",
    });
  }
  if (
    verticalAlign !== undefined &&
    verticalAlign !== "top" &&
    verticalAlign !== "middle"
  ) {
    return issueOf({
      path: `${path}.verticalAlign`,
      reason: " に `top` か `middle` を指定してください。",
    });
  }
  if (!isOptionalBoolean(addInput)) {
    return issueOf({
      path: `${path}.addInput`,
      reason: " に真偽値を指定してください。",
    });
  }
  if (!isOptionalEditCaret(editCaret)) {
    return issueOf({
      path: `${path}.editCaret`,
      reason: " に `select` か `pointer` を指定してください。",
    });
  }
  return undefined;
};

/** 絞り込みの指定の誤り */
const filterIssue = ({
  filter,
  path,
}: {
  filter: unknown;
  path: string;
}): TableSpecIssue | undefined => {
  if (filter === undefined) {
    return undefined;
  }
  if (!isObject(filter)) {
    return issueOf({
      path,
      reason:
        " にオブジェクトでない値が指定されています。`{}` か `{ type }` で指定してください。",
    });
  }
  if (
    filter["type"] !== undefined &&
    !FILTER_KINDS.some((kind) => kind === filter["type"])
  ) {
    return issueOf({
      path: `${path}.type`,
      reason: " に `select`・`text`・`date` のどれかを指定してください。",
    });
  }
  if (
    filter["options"] !== undefined &&
    !(
      Array.isArray(filter["options"]) &&
      filter["options"].every((value) => typeof value === "string")
    )
  ) {
    return issueOf({
      path: `${path}.options`,
      reason: " に文字列の配列を指定してください。",
    });
  }
  return filter["match"] !== undefined && !isMatch(filter["match"])
    ? issueOf({
        path: `${path}.match`,
        reason: " に `any`・`all` のどちらかを指定してください。",
      })
    : undefined;
};

/** セルの中身の描き方と値の配列の列の指定の誤り */
const contentIssue = ({
  column,
  path,
}: {
  column: Record<string, unknown>;
  path: string;
}): TableSpecIssue | undefined => {
  if (!isOptionalBoolean(column["multiValue"])) {
    return issueOf({
      path: `${path}.multiValue`,
      reason: " に真偽値を指定してください。",
    });
  }
  return column["render"] !== undefined &&
    typeof column["render"] !== "function"
    ? issueOf({
        path: `${path}.render`,
        reason: " に関数を指定してください。",
      })
    : undefined;
};

/** 列の定義 1 つの誤り */
const columnIssue = ({
  column,
  index,
  seen,
}: {
  column: unknown;
  index: number;
  seen: { keys: Set<string>; titles: Set<string> };
}): TableSpecIssue | undefined => {
  const path = `columns[${String(index)}]`;
  if (!isObject(column)) {
    return issueOf({
      path,
      reason:
        " にオブジェクトでない値が指定されています。列の定義をオブジェクトで指定してください。",
    });
  }
  return (
    identityIssue({ column, path, seen }) ??
    flagsIssue({ column, path, index }) ??
    displayIssue({ column, path, index }) ??
    filterIssue({ filter: column["filter"], path: `${path}.filter` }) ??
    contentIssue({ column, path }) ??
    widthIssue({ width: column["width"], path: `${path}.width` })
  );
};

/** 列の定義の誤り */
const columnsIssue = (columns: unknown): TableSpecIssue | undefined => {
  if (!Array.isArray(columns) || columns.length === 0) {
    return issueOf({
      path: "columns",
      reason: " に列の定義の配列（1 つ以上）を指定してください。",
    });
  }
  const seen = { keys: new Set<string>(), titles: new Set<string>() };
  for (const [index, column] of columns.entries()) {
    const issue = columnIssue({ column, index, seen });
    if (issue) {
      return issue;
    }
  }
  return undefined;
};

/** 行のデータの誤り */
const rowsIssue = (rows: unknown): TableSpecIssue | undefined => {
  if (!Array.isArray(rows)) {
    return issueOf({
      path: "rows",
      reason:
        " に配列でない値が指定されています。行のデータを、行ごとのオブジェクトの配列で指定してください。",
    });
  }
  const keys = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const path = `rows[${String(index)}]`;
    if (!isObject(row)) {
      return issueOf({
        path,
        reason:
          " にオブジェクトでない値が指定されています。`{ key, values }` で指定してください。",
      });
    }
    if (typeof row["key"] !== "string") {
      return issueOf({
        path: `${path}.key`,
        reason: " に文字列を指定してください。",
      });
    }
    if (keys.has(row["key"])) {
      return issueOf({
        path: `${path}.key`,
        reason:
          " がほかの行と重なっています。行のデータの中で重ならない値を指定してください。",
      });
    }
    keys.add(row["key"]);
    const issue =
      rowValuesIssue({ values: row["values"], path }) ??
      rowOptionsIssue({ row, path });
    if (issue) {
      return issue;
    }
  }
  return undefined;
};

/** 行の `values` の誤り */
const rowValuesIssue = ({
  values,
  path,
}: {
  values: unknown;
  path: string;
}): TableSpecIssue | undefined => {
  if (!isObject(values)) {
    return issueOf({
      path: `${path}.values`,
      reason: " に列のキーごとの値のオブジェクトを指定してください。",
    });
  }
  const invalid = Object.entries(values).find(
    ([, value]) => !isTableValue(value),
  );
  return invalid === undefined
    ? undefined
    : issueOf({
        path: `${path}.values.${invalid[0]}`,
        reason:
          " に文字列・有限の数値・`null`・文字列の配列のどれかを指定してください。",
      });
};

/** 行ごとの指定（編集の可否・行とセルの class）の誤り */
const rowOptionsIssue = ({
  row,
  path,
}: {
  row: Record<string, unknown>;
  path: string;
}): TableSpecIssue | undefined => {
  if (!isOptionalBoolean(row["editable"])) {
    return issueOf({
      path: `${path}.editable`,
      reason: " に真偽値を指定してください。",
    });
  }
  if (row["className"] !== undefined && typeof row["className"] !== "string") {
    return issueOf({
      path: `${path}.className`,
      reason: " に文字列を指定してください。",
    });
  }
  const cells = row["cellClassNames"];
  if (
    cells !== undefined &&
    !(
      isObject(cells) &&
      Object.values(cells).every((value) => typeof value === "string")
    )
  ) {
    return issueOf({
      path: `${path}.cellClassNames`,
      reason:
        " に列のキーごとの class の文字列のオブジェクトを指定してください。",
    });
  }
  return undefined;
};

/** 行の追加の指定（`features.add`）の誤り */
const addFeatureIssue = (
  add: Record<string, unknown>,
): TableSpecIssue | undefined => {
  if (add["keyTitle"] !== undefined && !isFilledText(add["keyTitle"])) {
    return issueOf({
      path: "features.add.keyTitle",
      reason: " に空でない文字列を指定してください。",
    });
  }
  if (
    add["validateKey"] !== undefined &&
    typeof add["validateKey"] !== "function"
  ) {
    return issueOf({
      path: "features.add.validateKey",
      reason: " に関数を指定してください。",
    });
  }
  for (const name of ["emptyKeyMessage", "duplicateKeyMessage"] as const) {
    if (add[name] !== undefined && !isFilledText(add[name])) {
      return issueOf({
        path: `features.add.${name}`,
        reason: " に空でない文字列を指定してください。",
      });
    }
  }
  return undefined;
};

/** 表の機能の誤り */
const featuresIssue = (features: unknown): TableSpecIssue | undefined => {
  if (features === undefined) {
    return undefined;
  }
  if (!isObject(features)) {
    return issueOf({
      path: "features",
      reason:
        " にオブジェクトでない値が指定されています。機能の名前をキーにしたオブジェクトで指定してください。",
    });
  }
  const names: readonly string[] = TABLE_ELEMENT_FEATURES;
  for (const [name, value] of Object.entries(features)) {
    if (!names.includes(name)) {
      return issueOf({
        path: `features.${name}`,
        reason: ` は受け付けない機能です。${TABLE_ELEMENT_FEATURES.join("・")} のどれかを指定してください。`,
      });
    }
    if (!isObject(value)) {
      return issueOf({
        path: `features.${name}`,
        reason: " に `{}` か `{ enabled }` を指定してください。",
      });
    }
    if (!isOptionalBoolean(value["enabled"])) {
      return issueOf({
        path: `features.${name}.enabled`,
        reason: " に真偽値を指定してください。",
      });
    }
    const addIssue = name === "add" ? addFeatureIssue(value) : undefined;
    if (addIssue) {
      return addIssue;
    }
  }
  return undefined;
};

/** 状態の誤り */
const stateIssue = (path: string): TableSpecIssue =>
  issueOf({
    path,
    reason:
      " の指定が表の状態として読み込めません。`state` の書式で指定してください。",
  });

/** 絞り込みの値 1 つが状態として読み込めるか */
const isFilterStateValue = (value: unknown): boolean => {
  if (typeof value === "string" || isTextArray(value)) {
    return true;
  }
  if (!isObject(value)) {
    return false;
  }
  if (value["values"] !== undefined) {
    return isTextArray(value["values"]) && isMatch(value["match"]);
  }
  return (
    (value["from"] === undefined || typeof value["from"] === "string") &&
    (value["to"] === undefined || typeof value["to"] === "string")
  );
};

/** 並べ替えの状態の誤り */
const sortStateIssue = (sort: unknown): TableSpecIssue | undefined => {
  if (sort === undefined || sort === null) {
    return undefined;
  }
  if (!isObject(sort) || typeof sort["key"] !== "string") {
    return stateIssue("state.sort");
  }
  return sort["direction"] === "asc" || sort["direction"] === "desc"
    ? undefined
    : issueOf({
        path: "state.sort.direction",
        reason: " に `asc`・`desc` のどちらかを指定してください。",
      });
};

/** 列の幅の状態の誤り */
const widthsStateIssue = (widths: unknown): TableSpecIssue | undefined => {
  if (widths === undefined) {
    return undefined;
  }
  if (!isObject(widths)) {
    return stateIssue("state.widths");
  }
  const bad = Object.entries(widths).find(
    ([, width]) =>
      !(typeof width === "number" && Number.isFinite(width) && width >= 0),
  );
  return bad
    ? issueOf({
        path: `state.widths.${bad[0]}`,
        reason: " に 0 以上の数（em）を指定してください。",
      })
    : undefined;
};

/** 1 以上の整数か */
const isPositiveInteger = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1;

/** `state.page` を確認する（省いた値は誤りにしない） */
const pageStateIssue = (page: unknown): TableSpecIssue | undefined =>
  page === undefined || isPositiveInteger(page)
    ? undefined
    : issueOf({
        path: "state.page",
        reason: " に 1 以上の整数を指定してください。",
      });

/** `state` の構造を確認し、最初に見つけた誤りを返却する。無い列のキーは誤りにしない */
export const checkTableState = (state: unknown): TableSpecIssue | undefined => {
  if (state === undefined) {
    return undefined;
  }
  if (!isObject(state)) {
    return stateIssue("state");
  }
  const sortIssue =
    sortStateIssue(state["sort"]) ?? pageStateIssue(state["page"]);
  if (sortIssue) {
    return sortIssue;
  }
  const list = (["pinned", "hidden", "order"] as const).find(
    (name) => state[name] !== undefined && !isTextArray(state[name]),
  );
  if (list) {
    return issueOf({
      path: `state.${list}`,
      reason: " に列のキーの配列を指定してください。",
    });
  }
  const widthIssue = widthsStateIssue(state["widths"]);
  if (widthIssue) {
    return widthIssue;
  }
  if (state["filters"] === undefined) {
    return undefined;
  }
  if (!isObject(state["filters"])) {
    return stateIssue("state.filters");
  }
  const bad = Object.entries(state["filters"]).find(
    ([, value]) => !isFilterStateValue(value),
  );
  return bad ? stateIssue(`state.filters.${bad[0]}`) : undefined;
};

/** アプリが行を処理する表の、絞り込みの候補を持たない列の誤り（候補は行の値から作れない） */
const appOptionsIssue = (columns: unknown[]): TableSpecIssue | undefined => {
  const index = columns.findIndex((column) => {
    const filter = isObject(column) ? column["filter"] : undefined;
    return (
      isObject(column) &&
      isObject(filter) &&
      (filter["type"] === "select" || column["multiValue"] === true) &&
      filter["options"] === undefined
    );
  });
  return index < 0
    ? undefined
    : issueOf({
        path: `columns[${String(index)}].filter.options`,
        reason:
          " に絞り込みの候補を文字列の配列で指定してください。`rowProcessing` が `app` の表は、行の値から候補を作りません。",
      });
};

/** アプリが行を処理する表の、文字列の配列の値を持つのに `multiValue` が `true` でない列の誤り */
const appMultiValueIssue = ({
  columns,
  rows,
}: {
  columns: unknown[];
  rows: unknown[];
}): TableSpecIssue | undefined => {
  const index = columns.findIndex(
    (column) =>
      isObject(column) &&
      column["multiValue"] !== true &&
      rows.some(
        (row) =>
          isObject(row) &&
          isObject(row["values"]) &&
          Array.isArray(row["values"][String(column["key"])]),
      ),
  );
  return index < 0
    ? undefined
    : issueOf({
        path: `columns[${String(index)}].multiValue`,
        reason:
          " に `true` を指定してください。値が文字列の配列の行があります。",
      });
};

/** 行の処理の担当と、アプリが行を処理する表だけに要る指定の誤り */
const rowProcessingIssue = ({
  columns,
  rows,
  rowProcessing,
  totalRows,
}: {
  columns: unknown;
  rows: unknown;
  rowProcessing?: unknown;
  totalRows?: unknown;
}): TableSpecIssue | undefined => {
  if (rowProcessing === undefined || rowProcessing === "element") {
    return undefined;
  }
  if (rowProcessing !== "app") {
    return issueOf({
      path: "rowProcessing",
      reason: " に `element` か `app` を指定してください。",
    });
  }
  if (!Number.isInteger(totalRows) || Number(totalRows) < 0) {
    return issueOf({
      path: "totalRows",
      reason:
        " に、絞り込んだ後の全てのページの行の数を 0 以上の整数で指定してください。",
    });
  }
  return Array.isArray(columns) && Array.isArray(rows)
    ? (appOptionsIssue(columns) ?? appMultiValueIssue({ columns, rows }))
    : undefined;
};

/** 編集を始めたときの入力位置と 1 ページの行数の誤り */
const editAndPageIssue = ({
  editCaret,
  pageSize,
}: {
  editCaret?: unknown;
  pageSize?: unknown;
}): TableSpecIssue | undefined => {
  if (!isOptionalEditCaret(editCaret)) {
    return issueOf({
      path: "editCaret",
      reason: " に `select` か `pointer` を指定してください。",
    });
  }
  return pageSize === undefined ||
    pageSize === null ||
    isPositiveInteger(pageSize)
    ? undefined
    : issueOf({
        path: "pageSize",
        reason: " に 1 以上の整数を指定してください。",
      });
};

/** 表を要素の高さに収める指定の誤り */
const fillIssue = (fill: unknown): TableSpecIssue | undefined =>
  fill === undefined || typeof fill === "boolean"
    ? undefined
    : issueOf({
        path: "fill",
        reason: " に `true` か `false` を指定してください。",
      });

/** スクロール位置の扱いの指定の誤り */
const scrollPositionIssue = (
  scrollPosition: unknown,
): TableSpecIssue | undefined => {
  const issue = checkScrollPosition(scrollPosition);
  return issue && issueOf({ path: issue.name, reason: issue.reason });
};

/** `columns`・`rows`・`features` を確認し、最初に見つけた誤りを返却する（誤りが無ければ `undefined`） */
export const checkTableSpec = (spec: {
  columns: unknown;
  rows: unknown;
  features: unknown;
  state?: unknown;
  editCaret?: unknown;
  pageSize?: unknown;
  rowProcessing?: unknown;
  totalRows?: unknown;
  fill?: unknown;
  scrollPosition?: unknown;
}): TableSpecIssue | undefined =>
  columnsIssue(spec.columns) ??
  rowsIssue(spec.rows) ??
  featuresIssue(spec.features) ??
  checkTableState(spec.state) ??
  editAndPageIssue(spec) ??
  rowProcessingIssue(spec) ??
  fillIssue(spec.fill) ??
  scrollPositionIssue(spec.scrollPosition);

/** 行の値をセルに出す文字にする（文字列の配列は `, ` でつなぐ） */
export const cellText = (
  value: MdmarkTableValue | string[] | undefined,
): string =>
  value === null || value === undefined
    ? ""
    : Array.isArray(value)
      ? value.join(", ")
      : String(value);

/** 行の値をセルの HTML にする。文字列の配列は値ごとのチップを並べる */
export const cellHtml = (
  value: MdmarkTableValue | string[] | undefined,
): string =>
  Array.isArray(value)
    ? value
        .map(
          (item) => `<span class="mdmark-cell-chip">${escapeHtml(item)}</span>`,
        )
        .join("")
    : escapeHtml(cellText(value));

/** 入力した行のキーを、空・既にある・`validateKey` の順に検査し、誤りの文言か `null` を返却する（`validateKey` の例外はそのまま投げる） */
export const checkNewRowKey = ({
  key,
  values,
  rows,
  validateKey,
  emptyKeyMessage,
  duplicateKeyMessage,
}: {
  key: string;
  values: Record<string, string>;
  rows: MdmarkTableRow[];
  validateKey?: MdmarkTableValidateKey | undefined;
  emptyKeyMessage?: string | undefined;
  duplicateKeyMessage?: string | undefined;
}): string | null => {
  if (key === "") {
    return emptyKeyMessage ?? EMPTY_ROW_KEY_MESSAGE;
  }
  if (rows.some((row) => row.key === key)) {
    const template =
      duplicateKeyMessage ??
      "行のキー {key} は既にあるため追加できませんでした。別のキーを入力してください。";
    // 置換に関数を指定し、キーの `$` を置換の記号として解釈しない
    return template.replaceAll("{key}", () => key);
  }
  return validateKey ? validateKey({ key, values }) : null;
};

/** 公開の絞り込みの値を、操作の状態の絞り込みの値にする */
const toInternalFilter = (
  value: MdmarkTableFilterValue,
): TableState["filters"][number]["value"] => {
  if (typeof value === "string") {
    return { text: value };
  }
  if (Array.isArray(value)) {
    return { values: [...value] };
  }
  if ("values" in value) {
    return { values: [...value.values], match: value.match };
  }
  return {
    ...(value.from === undefined ? {} : { from: value.from }),
    ...(value.to === undefined ? {} : { to: value.to }),
  };
};

/** 公開の `MdmarkTableState` を、`restoreTableState` が受ける `TableState` にする。無い列のキー・絞り込みを持たない列の絞り込みを除く */
export const toInternalState = ({
  state,
  columns,
  emPx,
}: {
  state: MdmarkTableState;
  columns: MdmarkTableColumn[];
  emPx: number;
}): TableState => {
  const keys = columns.map((column) => column.key);
  const known = (key: string): boolean => keys.includes(key);
  const filterable = new Set(
    columns
      .filter((column) => column.filter !== undefined)
      .map((column) => column.key),
  );
  const order = (state.order ?? keys).filter(known);
  return {
    sort:
      state.sort && known(state.sort.key)
        ? {
            key: state.sort.key,
            direction:
              state.sort.direction === "asc" ? "ascending" : "descending",
          }
        : undefined,
    filters: Object.entries(state.filters ?? {})
      .filter(([key]) => filterable.has(key))
      .map(([key, value]) => ({ key, value: toInternalFilter(value) })),
    hidden: (
      state.hidden ??
      columns
        .filter((column) => column.hidden === true)
        .map((column) => column.key)
    ).filter(known),
    order: [...order, ...keys.filter((key) => !order.includes(key))],
    widths: Object.entries(state.widths ?? {})
      .filter(([key, width]) => known(key) && width > 0)
      .map(([key, width]) => ({ key, width: width * emPx })),
    pinned: (
      state.pinned ??
      columns
        .filter((column) => column.pinned === true)
        .map((column) => column.key)
    ).filter(known),
    page: state.page ?? 1,
  };
};

/** 描いていた表から記録した状態に、その表に無かった列の `hidden`・`pinned` の指定を加える（`state` は書き換えない） */
export const withAddedColumns = ({
  state,
  columns,
}: {
  state: TableState;
  columns: MdmarkTableColumn[];
}): TableState => {
  const added = columns.filter((column) => !state.order.includes(column.key));
  const keysOf = (name: "hidden" | "pinned"): string[] =>
    added.filter((column) => column[name] === true).map((column) => column.key);
  return {
    ...state,
    hidden: [...state.hidden, ...keysOf("hidden")],
    pinned: [...state.pinned, ...keysOf("pinned")],
  };
};

/** 操作の状態の絞り込みの値を、公開の絞り込みの値にする */
const toPublicFilter = (
  value: TableState["filters"][number]["value"],
): MdmarkTableFilterValue => {
  if (value.match !== undefined) {
    return { values: [...(value.values ?? [])], match: value.match };
  }
  if (value.values !== undefined) {
    return [...value.values];
  }
  if (value.text !== undefined) {
    return value.text;
  }
  return {
    ...(value.from === undefined ? {} : { from: value.from }),
    ...(value.to === undefined ? {} : { to: value.to }),
  };
};

/** `captureTableState` の `TableState` を、全てのキーを持つ `MdmarkTableState` にする（幅は小数第 2 位で丸めた em） */
export const toPublicState = ({
  state,
  emPx,
}: {
  state: TableState;
  emPx: number;
}): Required<MdmarkTableState> => {
  return {
    sort: state.sort
      ? {
          key: state.sort.key,
          direction: state.sort.direction === "ascending" ? "asc" : "desc",
        }
      : null,
    filters: Object.fromEntries(
      state.filters.map((filter) => [filter.key, toPublicFilter(filter.value)]),
    ),
    pinned: [...state.pinned],
    hidden: [...state.hidden],
    order: [...state.order],
    widths: Object.fromEntries(
      state.widths.map((entry) => [
        entry.key,
        Math.round((entry.width / emPx) * 100) / 100,
      ]),
    ),
    page: state.page,
  };
};

/** 条件に合う列の位置 */
const positionsOf = ({
  columns,
  match,
}: {
  columns: MdmarkTableColumn[];
  match: (column: MdmarkTableColumn) => boolean;
}): number[] =>
  columns.flatMap((...[column, index]) => (match(column) ? [index] : []));

/** 行を押せる表か（`features.rowpress` の `enabled` が `false` の表のみ押せない） */
const isRowPressable = ({ features }: TableSpec): boolean =>
  features?.rowpress?.enabled !== false;

/** 付ける機能の並び（`pinned` は戻す状態のピン止めする列のキー） */
const featuresOf = ({
  spec,
  pinned,
}: {
  spec: TableSpec;
  pinned?: string[] | undefined;
}): string[] => {
  const { columns } = spec;
  // 利用側の JavaScript は値に `undefined` を入れられる
  const requested: Array<
    [string, { enabled?: boolean | undefined } | undefined]
  > = Object.entries(spec.features ?? {});
  const removed = new Set(
    requested
      .filter(([, value]) => value?.enabled === false)
      .map(([name]) => name),
  );
  const added = requested
    .filter(
      ([name, value]) =>
        name !== "add" && name !== "rowpress" && value?.enabled !== false,
    )
    .map(([name]) => name);
  const implied = [
    ...(columns.some((column) => column.pinned) || (pinned?.length ?? 0) > 0
      ? ["pin"]
      : []),
    ...(columns.some((column) => column.filter) ? ["filter"] : []),
    ...(columns.some((column) => column.hidden) ? ["columns"] : []),
  ];
  return [...new Set([...DATA_FEATURES, ...added, ...implied])].filter(
    (name) => !removed.has(name),
  );
};

/** 長文の列を決める列ごとの行 */
const columnLinesOf = (spec: TableSpec): ColumnLines[] =>
  spec.columns.map((column) => ({
    head: column.title.split("\n"),
    cells: spec.rows.map((row) => ({
      lines: cellText(row.values[column.key]).split("\n"),
      compact: false,
    })),
  }));

/** 値ごとの並べ替えの順の引数（`sort` の機能が無い表と、組を持つ列が無い表は持たない） */
const sortOrderOptionsOf = ({
  columns,
  features,
}: {
  columns: MdmarkTableColumn[];
  features: string[];
}): Pick<TableOptions, "sortOrder"> => {
  if (!features.includes("sort")) {
    return {};
  }
  const entries = columns.flatMap((...[column, index]) =>
    column.sortOrder ? [[index, column.sortOrder] as const] : [],
  );
  return entries.length > 0 ? { sortOrder: Object.fromEntries(entries) } : {};
};

/** 狭い幅で隠す列と上揃えの列の引数（どちらも無ければ持たない） */
const narrowOptionsOf = (
  columns: MdmarkTableColumn[],
): Pick<TableOptions, "narrowHide" | "valignTop"> => {
  const narrowHide = columns.flatMap((...[column, index]) =>
    column.hideMaxWidth === undefined
      ? []
      : [{ column: index, maxWidth: column.hideMaxWidth }],
  );
  const valignTop = positionsOf({
    columns,
    match: (column) => column.verticalAlign === "top",
  });
  return {
    ...(narrowHide.length > 0 ? { narrowHide } : {}),
    ...(valignTop.length > 0 ? { valignTop } : {}),
  };
};

/** 値の配列の列の行の値を文字列の配列にする（配列でない値は文字にした 1 つ、`null`・空文字は空） */
const arrayValueOf = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (value === null || value === undefined || value === "") {
    return [];
  }
  return [
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
      ? String(value)
      : JSON.stringify(value),
  ];
};

/** 列ごとの絞り込みの種類・候補・値の配列の絞り込みの方法 */
const filtersOf = ({
  columns,
  arrayColumns,
  long,
  isApp,
}: {
  columns: MdmarkTableColumn[];
  /** 値の配列の列の位置 */
  arrayColumns: number[];
  /** 長文の列の位置 */
  long: number[];
  /** アプリが行を処理する表か */
  isApp: boolean;
}): TableFilter[] =>
  columns.flatMap((...[column, index]) => {
    if (!column.filter) {
      return [];
    }
    const { options } = column.filter;
    if (arrayColumns.includes(index)) {
      return [
        {
          column: index,
          kind: "select" as const,
          match: column.filter.match ?? "any",
          ...(options ? { options } : {}),
        },
      ];
    }
    const kind =
      column.filter.type ??
      defaultFilterKind(isApp ? options === undefined : long.includes(index));
    return [
      {
        column: index,
        kind,
        ...(options && kind === "select" ? { options } : {}),
      },
    ];
  });

/** 並べ替えを付けない列の位置。アプリが並べ替える表は、長文の列にも並べ替えのボタンを出す */
const noSortOf = ({
  columns,
  features,
  long,
  isApp,
}: {
  columns: MdmarkTableColumn[];
  features: string[];
  long: number[];
  isApp: boolean;
}): number[] => {
  if (!features.includes("sort")) {
    return [];
  }
  const unsortable = positionsOf({
    columns,
    match: (column) => column.sortable === false,
  });
  return [
    ...new Set([
      ...(isApp ? [] : findNoSortColumns({ long, sorts: [] })),
      ...unsortable,
    ]),
  ].sort((...[a, b]) => a - b);
};

/** 確認済みの指定を `renderTable` の引数にする。`pinned`（戻す状態のピン止めする列のキー）を指定すると、列の定義の `pinned` の代わりにその列だけを留める。`hidden`（戻す状態の隠す列のキー）を指定すると、列の定義の `hidden` の代わりにその列のみを隠す */
export const toTableOptions = ({
  spec,
  pinned,
  hidden,
  pageSize,
  rowProcessing,
  totalRows,
}: {
  spec: TableSpec;
  pinned?: string[] | undefined;
  hidden?: string[] | undefined;
  /** 1 ページの行数（省くと区切らない） */
  pageSize?: number | undefined;
  /** 並べ替え・絞り込み・ページ分けの担当（省くと `element`） */
  rowProcessing?: MdmarkTableRowProcessing | undefined;
  /** アプリが行を処理する表の、全てのページの行の数 */
  totalRows?: number | undefined;
}): TableOptions => {
  const isApp = rowProcessing === "app";
  const { columns, rows } = spec;
  const features = featuresOf({ spec, pinned });
  const long = findLongColumns(columnLinesOf(spec));
  const arrayColumns = positionsOf({
    columns,
    match: (column) =>
      column.multiValue === true ||
      (!isApp && rows.some((row) => Array.isArray(row.values[column.key]))),
  });
  const filters = filtersOf({ columns, arrayColumns, long, isApp });
  const arrayValues = arrayColumns.length
    ? {
        arrayValues: rows.map((row) =>
          Object.fromEntries(
            arrayColumns.map((index) => [
              index,
              arrayValueOf(row.values[columns[index]?.key ?? ""]),
            ]),
          ),
        ),
      }
    : {};
  const pin = positionsOf({
    columns,
    match: (column) =>
      pinned === undefined
        ? column.pinned === true
        : pinned.includes(column.key),
  });
  const keys = columns.map((column) => column.key);
  return {
    kind: "data",
    features,
    columns: columns.map((column) => escapeHtml(column.title)),
    columnKeys: columns.map((column) => column.key),
    rows: rows.map((row) =>
      columns.map((column) => {
        const value = row.values[column.key];
        return cellHtml(column.multiValue ? arrayValueOf(value) : value);
      }),
    ),
    rowKeys: rows.map((row) => row.key),
    filters,
    ...arrayValues,
    long,
    noSort: noSortOf({ columns, features, long, isApp }),
    ...(isApp ? {} : sortOrderOptionsOf({ columns, features })),
    ...narrowOptionsOf(columns),
    ...(pin.length > 0 ? { pin } : {}),
    // 先頭の列は隠せない
    hide: positionsOf({
      columns,
      match: (column) => hidden?.includes(column.key) ?? column.hidden === true,
    }).filter((index) => index > 0),
    widthRanges: columns.flatMap((...[column, index]) =>
      column.width &&
      (column.width.min !== undefined || column.width.max !== undefined)
        ? [
            {
              column: index,
              ...(column.width.min === undefined
                ? {}
                : { min: column.width.min }),
              ...(column.width.max === undefined
                ? {}
                : { max: column.width.max }),
            },
          ]
        : [],
    ),
    wide: positionsOf({
      columns,
      match: (column) => column.width?.mode === "nowrap",
    }),
    editable: positionsOf({
      columns,
      match: (column) => column.editable === true,
    }).filter((index) => !arrayColumns.includes(index)),
    pressable: isRowPressable(spec),
    addRow:
      spec.features?.add !== undefined && spec.features.add.enabled !== false,
    ...(arrayColumns.length > 0 ? { arrayColumns } : {}),
    rowClasses: rows.map((row) => row.className ?? ""),
    cellClasses: rows.flatMap((...[row, rowIndex]) =>
      Object.entries(row.cellClassNames ?? {}).flatMap(([key, className]) => {
        const column = keys.indexOf(key);
        return column < 0 ? [] : [{ row: rowIndex, column, className }];
      }),
    ),
    lockedRows: rows.flatMap((...[row, index]) =>
      row.editable === false ? [index] : [],
    ),
    ...(pageSize === undefined
      ? {}
      : {
          pager: {
            page: 1,
            pageSize,
            total: isApp ? (totalRows ?? 0) : rows.length,
          },
        }),
  };
};

/** 行の値から決まる列の操作の構成を比べる文字列（アプリが行を処理する表は、行の値が影響しない長文の列を含めない） */
const columnToolsKey = ({
  options,
  rowProcessing,
}: {
  options: TableOptions;
  rowProcessing: MdmarkTableRowProcessing | undefined;
}): string =>
  JSON.stringify([
    options.noSort ?? [],
    (options.filters ?? []).map(({ column, kind }) => [column, kind]),
    options.arrayColumns ?? [],
    rowProcessing === "app" ? [] : (options.long ?? []),
  ]);

/** 2 つの表の部品の引数で、行の値から決まる列の操作が同じかを返却する */
export const hasSameColumnTools = ({
  before,
  after,
  rowProcessing,
}: {
  /** 描いている表の引数 */
  before: TableOptions;
  /** 代入された行の引数 */
  after: TableOptions;
  /** 行の処理の担当 */
  rowProcessing: MdmarkTableRowProcessing | undefined;
}): boolean =>
  columnToolsKey({ options: before, rowProcessing }) ===
  columnToolsKey({ options: after, rowProcessing });
