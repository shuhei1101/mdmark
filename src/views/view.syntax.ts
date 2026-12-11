import type { StateCore, Token } from "markdown-it";
import type { WarningItem } from "../extensions.ts";
import type { Mark } from "../render/marks.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { oneOf } from "../shared/narrow.logic.ts";
import {
  pushWarning,
  type SyntaxWarning,
  unclosedWarning,
} from "../shared/syntax-warning.syntax.ts";
import {
  envOf,
  featureOn,
  findClose,
  markOf,
  ownBlock,
} from "../shared/tokens.syntax.ts";
import {
  FILTER_KINDS,
  type FilterKind,
  isSortOrder,
} from "../table/table.logic.ts";
import type { TableFilter } from "../table/table.part.ts";
import {
  bodyCellsOf,
  codes,
  headersOf,
  type TableSpec,
  warningsOf,
} from "../table/table.syntax.ts";
import { isViewIconName, type ViewIconName, type ViewSpec } from "./spec.ts";

/** 値がオブジェクト（配列を除く）か */
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** ビューのマーカーを読み込んだ結果 */
type ViewReading = {
  /** 表の部品の指定 */
  tableSpec: TableSpec;
  /** `data-view` に記載する指定 */
  viewSpec: ViewSpec;
  /** 表に照らして読み込めなかった設定の警告（範囲の前に差し込む） */
  warnings: SyntaxWarning[];
};

/** ボードで分ける列の位置（列が表に無ければ、警告を足して `null`） */
const readGroupColumn = ({
  state,
  context,
}: {
  state: StateCore;
  context: {
    mark: Mark;
    headers: string[];
    groupName: unknown;
    warnings: SyntaxWarning[];
  };
}): { group: number | null; boardDisabled: string } => {
  const { mark, headers, groupName, warnings } = context;
  if (typeof groupName !== "string") {
    return { group: null, boardDisabled: "" };
  }
  const group = headers.indexOf(groupName);
  if (group >= 0) {
    return { group, boardDisabled: "" };
  }
  const env = envOf(state);
  env.viewCount = (env.viewCount ?? 0) + 1;
  const boardDisabled = `mdmark-view-warning-${env.nonce.slice(0, 8)}-${env.viewCount}`;
  warnings.push({
    mark: mark.raw,
    message: `の列 \`${groupName}\` は表にありません。表の列は ${codes(headers)} です。ボードにせず、表で描いています。`,
    id: boardDisabled,
  });
  return { group: null, boardDisabled };
};

/** ボードの列の見出しのアイコンの上書き（列に無い値は読み込めない項目にする） */
const readIcons = (context: {
  column: number;
  cells: string[][];
  values: Record<string, unknown>;
  groupName: unknown;
  items: WarningItem[];
}): Record<string, ViewIconName> => {
  const { column, cells, values, groupName, items } = context;
  const icons: Record<string, ViewIconName> = {};
  const present = [...new Set(cells.map((row) => (row[column] ?? "").trim()))];
  for (const [value, settings] of Object.entries(values)) {
    const icon = isObject(settings) ? settings.icon : undefined;
    if (!present.includes(value)) {
      items.push({
        label: `board.values.${value}`,
        message: `\`${value}\` は \`${String(groupName)}\` の列にありません。列の値は ${codes(present)} です。当てずに描いています。`,
      });
    } else if (typeof icon === "string" && isViewIconName(icon)) {
      icons[value] = icon;
    }
  }
  return icons;
};

/** 表形式で絞り込みを付ける列（表に無い列名は読み込めない項目にする） */
const readViewFilters = (context: {
  mark: Mark;
  headers: string[];
  items: WarningItem[];
}): TableFilter[] => {
  const { mark, headers, items } = context;
  const filters: TableFilter[] = [];
  const columns = isObject(mark.options.columns) ? mark.options.columns : {};
  for (const [name, settings] of Object.entries(columns)) {
    const column = headers.indexOf(name);
    if (column < 0) {
      items.push({
        label: `columns.${name}`,
        message: `の列 \`${name}\` は表にありません。表の列は ${codes(headers)} です。列名を修正してください。当てずに描いています。`,
      });
      continue;
    }
    const filter = isObject(settings) ? settings.filter : undefined;
    if (!isObject(filter)) {
      continue;
    }
    filters.push({
      column,
      kind: oneOf(FILTER_KINDS)(filter.type) ? filter.type : "select",
    });
  }
  return filters;
};

/** 表形式で並べ替えを付け外しする列（`columns.{列名}.sort`。表に無い列名は `readViewFilters` が警告にする） */
const readViewSorts = (context: {
  mark: Mark;
  headers: string[];
}): TableSpec["sorts"] => {
  const { mark, headers } = context;
  const sorts: TableSpec["sorts"] = [];
  const columns = isObject(mark.options.columns) ? mark.options.columns : {};
  for (const [name, settings] of Object.entries(columns)) {
    const sort = isObject(settings) ? settings.sort : undefined;
    const column = headers.indexOf(name);
    if (typeof sort === "boolean" && column >= 0) {
      sorts.push({ column, sort });
    }
  }
  return sorts;
};

/** 表形式の値ごとの並べ替えの順の列と組（`columns.{列名}.sort_order`。読み込めない組は `validateMarkOptions` が警告にして取り除き、表に無い列名は `readViewFilters` が警告にする） */
const readViewSortOrders = (context: {
  mark: Mark;
  headers: string[];
}): TableSpec["sortOrders"] => {
  const { mark, headers } = context;
  const sortOrders: TableSpec["sortOrders"] = [];
  const columns = isObject(mark.options.columns) ? mark.options.columns : {};
  for (const [name, settings] of Object.entries(columns)) {
    const order = isObject(settings) ? settings.sort_order : undefined;
    const column = headers.indexOf(name);
    if (isSortOrder(order) && column >= 0) {
      sortOrders.push({ column, order });
    }
  }
  return sortOrders;
};

/** ビューの表の指定（件数・列の表示の切り替え・集計を付けない） */
const viewTableSpec = ({
  filters,
  sorts,
  sortOrders,
}: {
  filters: TableFilter[];
  sorts: TableSpec["sorts"];
  sortOrders: TableSpec["sortOrders"];
}): TableSpec => {
  return {
    kind: "data",
    features: filters.length > 0 ? ["sort", "filter"] : ["sort"],
    filters,
    hide: [],
    totals: [],
    unpinned: [],
    widths: [],
    check: [],
    sorts,
    sortOrders,
    collapse: "none",
    warnings: [],
    headRows: 1,
    rowHeader: 0,
  };
};

/** ビューのマーカーの設定（マーカーの JSON Schema に通した後のもの）と表の見出しとセルから、表の指定・`data-view` の指定・警告を作る */
const readView = (options: {
  state: StateCore;
  mark: Mark;
  headers: string[];
  cells: string[][];
}): ViewReading => {
  const { state, mark, headers, cells } = options;
  const items: WarningItem[] = [];
  const warnings: SyntaxWarning[] = [];
  const board = isObject(mark.options.board) ? mark.options.board : undefined;
  const groupName = isObject(board?.group) ? board.group.column : undefined;
  const { group, boardDisabled } = readGroupColumn({
    state,
    context: {
      mark,
      headers,
      groupName,
      warnings,
    },
  });
  const icons =
    group === null
      ? {}
      : readIcons({
          column: group,
          cells,
          values: isObject(board?.values) ? board.values : {},
          groupName,
          items,
        });
  const filters = readViewFilters({ mark, headers, items });
  const sorts = readViewSorts({ mark, headers });
  const mode =
    group !== null && mark.options.initial !== "table" ? "board" : "table";
  warnings.push(...warningsOf({ mark: mark.raw, warnings: items }));
  return {
    tableSpec: viewTableSpec({
      filters,
      sorts,
      sortOrders: readViewSortOrders({ mark, headers }),
    }),
    viewSpec: { group, mode, boardDisabled, icons },
    warnings,
  };
};

/** 範囲の中の最初の表の位置を返却する。無ければ `-1` */
const firstTable = ({
  tokens,
  from,
  to,
}: {
  tokens: Token[];
  from: number;
  to: number;
}): number => {
  for (let index = from; index < to; index++) {
    if (tokens[index]?.type === "table_open") {
      return index;
    }
  }
  return -1;
};

/** 範囲の最初の表に表の部品の指定を当て、範囲を `div.mdmark-view` の囲みにし、警告を返却する（表が無ければ警告だけ） */
const wrapView = ({
  state,
  range,
}: {
  state: StateCore;
  range: { open: number; end: number; mark: Mark };
}): SyntaxWarning[] => {
  const { open, end, mark } = range;
  const tokens = state.tokens;
  const table = firstTable({ tokens, from: open + 1, to: end });
  const tableOpen = tokens[table];
  if (tableOpen === undefined) {
    return [
      {
        mark: mark.raw,
        message:
          "の範囲に、項目にする表がありません。範囲の中に Markdown の表を記載してください。範囲の中身はそのまま描いています。",
      },
    ];
  }
  const reading = readView({
    state,
    mark,
    headers: headersOf({ tokens, tableOpen: table }),
    cells: bodyCellsOf({ tokens, tableOpen: table }),
  });
  tableOpen.meta = { ...(tableOpen.meta ?? {}), tableSpec: reading.tableSpec };
  const wrapper = `<div class="mdmark-view" data-view="${escapeHtml(JSON.stringify(reading.viewSpec))}">`;
  tokens.splice(end, 0, ownBlock({ state, html: "</div>" }));
  tokens.splice(open + 1, 0, ownBlock({ state, html: wrapper }));
  return reading.warnings;
};

/** `views` がオンのとき、`<!-- view: {…} -->` の範囲を `div.mdmark-view` の囲みにし、範囲の最初の表に表の部品の指定を当て、記載方法の誤りを警告にする */
export const buildViews = (state: StateCore): void => {
  if (!featureOn({ state, name: "views" })) {
    return;
  }
  const tokens = state.tokens;
  // 差し込みで位置がずれないよう、後ろのマーカーから処理する
  for (let open = tokens.length - 1; open >= 0; open--) {
    const mark = markOf(tokens[open]);
    if (mark?.name !== "view" || mark.closing) {
      continue;
    }
    const close = findClose({ tokens, openIndex: open, name: "view" });
    const end = close < 0 ? tokens.length : close;
    const warnings: SyntaxWarning[] = [];
    if (close < 0) {
      warnings.push(unclosedWarning(mark));
    }
    warnings.unshift(...wrapView({ state, range: { open, end, mark } }));
    // 警告は、範囲の前（マーカーの位置）に差し込む。閉じのマーカーが無い警告は、読み込めない指定の警告の後に並べる
    const source = tokens[open];
    for (const [offset, warning] of warnings.entries()) {
      pushWarning({
        state,
        index: open + offset,
        warning: { ...warning, source },
      });
    }
  }
};
