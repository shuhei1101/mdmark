import {
  Archive,
  Ban,
  Bug,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  CircleX,
  Clock,
  Eye,
  Flag,
  type IconNode,
  Inbox,
  Lock,
  SquareKanban,
  Star,
  Table,
  Zap,
} from "lucide";
import { escapeHtml } from "../shared/escape.logic.ts";
import { iconNodeBody, iconSvgOf } from "../shared/icon-node.logic.ts";
import type { FilterValue } from "../table/table.logic.ts";
import {
  renderTable,
  type TableFilter,
  type TableOptions,
} from "../table/table.part.ts";
import {
  DEFAULT_VALUE_ICONS,
  FALLBACK_VALUE_ICON,
  type ViewIconName,
} from "./spec.ts";

/** アイコンの名前から lucide のアイコンの形状を参照する */
const ICON_NODES: Record<ViewIconName | "board" | "table", IconNode> = {
  circle: Circle,
  "circle-dashed": CircleDashed,
  "circle-dot": CircleDot,
  "circle-pause": CirclePause,
  "circle-check": CircleCheck,
  "circle-x": CircleX,
  inbox: Inbox,
  archive: Archive,
  clock: Clock,
  flag: Flag,
  star: Star,
  bug: Bug,
  eye: Eye,
  lock: Lock,
  zap: Zap,
  ban: Ban,
  board: SquareKanban,
  table: Table,
};

/** 使用できるアイコンと切り替えの `board`・`table` の、24 の格子の lucide の svg の中身 */
export const VIEW_ICON_PATHS: Readonly<Record<string, string>> =
  Object.fromEntries(
    Object.entries(ICON_NODES).map(([name, node]) => [
      name,
      iconNodeBody(node),
    ]),
  );

/** 名前のアイコンの svg を返却する。知らない名前は既定のアイコンにする */
const viewIcon = (name: string): string => {
  const body = Object.hasOwn(VIEW_ICON_PATHS, name)
    ? VIEW_ICON_PATHS[name]
    : VIEW_ICON_PATHS[FALLBACK_VALUE_ICON];
  return iconSvgOf(body ?? "");
};

/** 切り替えのボタン 1 つの HTML を返却する */
const switchButton = ({
  mode,
  label,
  current,
  disabledBy,
}: {
  mode: "board" | "table";
  label: string;
  current: "board" | "table";
  disabledBy?: string | undefined;
}): string => {
  const disabled = disabledBy
    ? ` disabled aria-describedby="${escapeHtml(disabledBy)}"`
    : "";
  return `<button class="mdmark-view-switch-item" type="button" data-mode="${mode}" aria-pressed="${String(mode === current)}"${disabled}>${viewIcon(mode)}${label}</button>`;
};

/** 「ボード」「表」の切り替えの HTML を返却する */
export const renderViewSwitch = ({
  mode,
  boardDisabled,
}: {
  /** 出すビュー */
  mode: "board" | "table";
  /** ボードにできない理由の記載の警告の `id` */
  boardDisabled?: string | undefined;
}): string => {
  return `<div class="mdmark-view-switch" role="group" aria-label="ビューの表示">${switchButton({ mode: "board", label: "ボード", current: mode, disabledBy: boardDisabled })}${switchButton({ mode: "table", label: "表", current: mode })}</div>`;
};

/** ボードの項目の残りの列（先頭の列・`group` の列・空の値を除く）の列名と値の組（無ければ空） */
const cardFields = ({
  columns,
  row,
  group,
}: {
  columns: string[];
  row: string[];
  group: number;
}): string => {
  const fields = columns
    .map((...[name, index]) => ({ name, value: row[index] ?? "", index }))
    .filter(
      ({ index, value }) => index !== 0 && index !== group && value !== "",
    )
    .map(
      ({ name, value }) =>
        `<div><dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd></div>`,
    )
    .join("");
  return fields ? `<dl class="mdmark-view-fields">${fields}</dl>` : "";
};

/** ボードの項目 1 つの HTML を返却する: 先頭の列の値をタイトルにし、`group` の列と空の値を除いた列を列名と値の組で並べる */
const renderCard = ({
  columns,
  row,
  group,
  key,
  first = false,
  cardSlots = false,
  selected = false,
}: {
  columns: string[];
  row: string[];
  group: number;
  /** 項目のキー。あれば `data-key` と `tabindex` を付けて押せる項目にする */
  key?: string | undefined;
  /** 押せる項目のうち、Tab でフォーカスが入る項目か */
  first?: boolean;
  /** 中身を描かず、差し込む場所だけを持つか */
  cardSlots?: boolean;
  /** 選択中の項目か */
  selected?: boolean;
}): string => {
  const pressable =
    key === undefined
      ? ""
      : ` data-key="${escapeHtml(key)}" tabindex="${String(first ? 0 : -1)}"`;
  const selectedAttribute = selected ? ' aria-current="true"' : "";
  const content =
    cardSlots && key !== undefined
      ? `<div class="mdmark-view-card-body" data-key="${escapeHtml(key)}"></div>`
      : `<p class="mdmark-view-card-title">${escapeHtml(row[0] ?? "")}</p>${cardFields({ columns, row, group })}`;
  return `<li class="mdmark-view-card"${pressable}${selectedAttribute}>${content}</li>`;
};

/** ボードの列 1 つの指定 */
type ViewBoardColumn = {
  /** 列の見出しに、項目の数の代わりに出す件数 */
  count?: number | undefined;
  /** 列の末尾に、要素を差し込む空の場所を持たせるか */
  footer?: boolean | undefined;
};

/** ボードの列の見出しの HTML（値のアイコン・値・件数） */
const columnHead = ({
  value,
  count,
  icons,
}: {
  value: string;
  count: number;
  icons: Record<string, string>;
}): string => {
  const iconName = Object.hasOwn(icons, value)
    ? icons[value]
    : Object.hasOwn(DEFAULT_VALUE_ICONS, value)
      ? DEFAULT_VALUE_ICONS[value]
      : FALLBACK_VALUE_ICON;
  return `<p class="mdmark-view-column-head">${viewIcon(iconName ?? FALLBACK_VALUE_ICON)}<span class="mdmark-view-column-name">${escapeHtml(value)}</span><span class="mdmark-view-column-count">${count.toLocaleString("ja-JP")}</span></p>`;
};

/** 項目が 0 件の列の、文言を持つ枠の HTML */
const emptyColumn = ({
  value,
  columnEmptyText,
}: {
  value: string;
  columnEmptyText: Record<string, string>;
}): string =>
  `<p class="mdmark-view-column-empty">${Object.hasOwn(columnEmptyText, value) ? escapeHtml(columnEmptyText[value] ?? "") : ""}</p>`;

/** 列の末尾の要素を差し込む、空の場所の HTML（指定の無い列は空の文字） */
const columnFooter = ({
  value,
  column,
}: {
  value: string;
  column: ViewBoardColumn | undefined;
}): string =>
  column?.footer
    ? `<div class="mdmark-view-column-footer" data-column="${escapeHtml(value)}"></div>`
    : "";

/** ボードの開始タグ */
const boardOpenTag = ({
  stacked,
  dragScroll,
  hidden,
}: {
  stacked: boolean | undefined;
  dragScroll: boolean | undefined;
  hidden: boolean;
}): string => {
  const classes = stacked
    ? "mdmark-view-board is-stacked"
    : "mdmark-view-board";
  const drag = dragScroll ? " data-drag-scroll" : "";
  return `<div class="${classes}" role="group" aria-label="ボード" tabindex="0"${drag}${hidden ? " hidden" : ""}>`;
};

/** 値ごとの列に項目を並べたボードの HTML を返却する。`group` が列の位置でなければ空のボード */
export const renderViewBoard = ({
  columns,
  items,
  group,
  icons,
  hidden = false,
  keys,
  cardSlots = false,
  selected,
  order = [],
  columnEmptyText = {},
  boardColumns,
  stacked,
  dragScroll,
}: {
  /** 列名 */
  columns: string[];
  /** 項目ごとの値（`columns` と同じ並び） */
  items: string[][];
  /** 分ける列の位置 */
  group: number;
  /** 値からアイコンの名前を参照する上書きの対応 */
  icons: Record<string, string>;
  /** 隠すか（既定 `false`） */
  hidden?: boolean;
  /** 項目ごとのキー（`items` と同じ並び）。あれば項目を押せるようにする */
  keys?: string[] | undefined;
  /** カードの中身を描かず、差し込む場所だけを持たせるか */
  cardSlots?: boolean | undefined;
  /** 選択中の項目のキー */
  selected?: string | undefined;
  /** 列の値の並び（無い値は後ろに出た順で並べ、`order` にだけある値は 0 件の列にする） */
  order?: string[] | undefined;
  /** 0 件の列に出す、値ごとの文言 */
  columnEmptyText?: Record<string, string> | undefined;
  /** 列の値ごとの、見出しに出す件数と、末尾の要素を差し込む場所を持たせるか */
  boardColumns?: Record<string, ViewBoardColumn> | undefined;
  /** 列を縦に並べるか */
  stacked?: boolean | undefined;
  /** 背景のドラッグで横にスクロールするか */
  dragScroll?: boolean | undefined;
}): string => {
  const open = boardOpenTag({ stacked, dragScroll, hidden });
  if (group < 0 || group >= columns.length) {
    return `${open}</div>`;
  }
  // order の値を配列の順に、続けて order に無い値を表に出た順に並べる
  const values = [
    ...new Set([...order, ...items.map((row) => row[group] ?? "")]),
  ];
  const firstValue = values.find((value) =>
    items.some((row) => (row[group] ?? "") === value),
  );
  const columnSpecs = new Map(Object.entries(boardColumns ?? {}));
  const columnsHtml = values.map((value) => {
    const indexes = items
      .map((...[row, index]) => ({ row, index }))
      .filter(({ row }) => (row[group] ?? "") === value);
    const cards = indexes
      .map((...[{ row, index }, position]) =>
        renderCard({
          columns,
          row,
          group,
          key: keys?.[index],
          first: value === firstValue && position === 0,
          cardSlots,
          selected: selected !== undefined && keys?.[index] === selected,
        }),
      )
      .join("");
    const body =
      indexes.length === 0
        ? emptyColumn({ value, columnEmptyText })
        : `<ul class="mdmark-view-cards" aria-label="${escapeHtml(value)}">${cards}</ul>`;
    const column = columnSpecs.get(value);
    const head = columnHead({
      value,
      count: column?.count ?? indexes.length,
      icons,
    });
    return `<div class="mdmark-view-column">${head}${body}${columnFooter({ value, column })}</div>`;
  });
  return `${open}${columnsHtml.join("")}</div>`;
};

/** 表形式に渡す絞り込みの状態を返却する */
const tableFilterState = ({
  filterValues,
  openFilter,
}: {
  filterValues?: FilterValue[] | undefined;
  openFilter?: number | undefined;
}): { filterValues: FilterValue[]; openFilter?: number } => {
  return {
    filterValues: filterValues ?? [],
    ...(openFilter === undefined ? {} : { openFilter }),
  };
};

/** `keys` にある選択中の項目のキー（無ければ `undefined`） */
const selectedKeyOf = ({
  selected,
  keys,
}: {
  selected: string | undefined;
  keys: string[] | undefined;
}): string | undefined => {
  return selected !== undefined && keys?.includes(selected)
    ? selected
    : undefined;
};

/** 表形式の行のキー・押せる行・選択中の行の指定（`keys` が無ければ空） */
const tableKeyOptions = ({
  columns,
  keys,
  selected,
}: {
  columns: string[];
  keys: string[] | undefined;
  selected: string | undefined;
}): Partial<TableOptions> => {
  if (keys === undefined) {
    return {};
  }
  return {
    rowKeys: keys,
    pressable: true,
    columnKeys: columns,
    ...(selected === undefined ? {} : { selectedRow: keys.indexOf(selected) }),
  };
};

/** 切り替えとボードの HTML */
const viewHead = ({
  props,
  mode,
  groupIndex,
  selected,
}: {
  props: Parameters<typeof renderView>[0];
  mode: "board" | "table";
  groupIndex: number;
  selected: string | undefined;
}): string => {
  const viewSwitch =
    props.viewSwitch === false
      ? ""
      : renderViewSwitch({ mode, boardDisabled: props.boardDisabled });
  return (
    viewSwitch +
    renderViewBoard({
      columns: props.columns,
      items: props.items,
      group: groupIndex,
      icons: props.icons ?? {},
      hidden: mode !== "board",
      keys: props.keys,
      cardSlots: props.cardSlots,
      selected,
      order: props.order,
      columnEmptyText: props.columnEmptyText,
      boardColumns: props.boardColumns,
      stacked: props.stacked,
      dragScroll: props.dragScroll,
    })
  );
};

/** 列名をキーにした値ごとの並べ替えの順を、表の部品の列の位置をキーにした `sortOrder` にする（列名に無いキーは除く。空ならキーを持たない） */
const tableSortOrder = ({
  columns,
  sortOrder,
}: {
  columns: string[];
  sortOrder: Record<string, Record<string, number>> | undefined;
}): { sortOrder?: Record<number, Record<string, number>> } => {
  const entries = Object.entries(sortOrder ?? {})
    .map(([name, order]) => [columns.indexOf(name), order] as const)
    .filter(([column]) => column >= 0);
  return entries.length > 0 ? { sortOrder: Object.fromEntries(entries) } : {};
};

/** 項目の表を、`group` の列の値ごとに並べたボードと、表形式で切り替えて出す HTML を返却する */
export const renderView = ({
  columns,
  items,
  group,
  id,
  keys,
  filterDrawer,
  filters: filtersProp,
  selected: selectedProp,
  boardDisabled,
  mode: modeProp,
  sortOrder,
  filterValues,
  openFilter,
  icons,
  cardSlots,
  order,
  columnEmptyText,
  boardColumns,
  viewSwitch,
  stacked,
  dragScroll,
}: {
  /** 列名 */
  columns: string[];
  /** 項目ごとの値（`columns` と同じ並び） */
  items: string[][];
  /** ボードで分ける列名。無ければ切り替えを配置せず、表形式だけを出す */
  group?: string | undefined;
  /** 出しているビュー（既定は `group` があればボード） */
  mode?: "board" | "table" | undefined;
  /** 表形式で絞り込みを付ける列 */
  filters?: TableFilter[] | undefined;
  /** 表形式に適用している絞り込み */
  filterValues?: FilterValue[] | undefined;
  /** 開いた絞り込みのドロワーの列の位置 */
  openFilter?: number | undefined;
  /** ボードの列の見出しのアイコンの上書き */
  icons?: Record<string, string> | undefined;
  /** ボードにできない理由の記載の警告の `id` */
  boardDisabled?: string | undefined;
  /** 項目ごとのキー（`items` と同じ並び）。あればボードの項目と表形式の行を押せるようにする */
  keys?: string[] | undefined;
  /** ボードのカードの中身を描かず、差し込む場所だけを持たせるか */
  cardSlots?: boolean | undefined;
  /** 選択中の項目のキー（`keys` に無いキーは選択中を出さない） */
  selected?: string | undefined;
  /** ビューの要素の `id` の頭 */
  id: string;
  /** ボードの列の値の並び */
  order?: string[] | undefined;
  /** ボードの 0 件の列に出す、値ごとの文言 */
  columnEmptyText?: Record<string, string> | undefined;
  /** 列の値ごとの、見出しに出す件数と、末尾の要素を差し込む場所を持たせるか */
  boardColumns?: Record<string, ViewBoardColumn> | undefined;
  /** `false` のときはボードと表形式の切り替えを出さない */
  viewSwitch?: boolean | undefined;
  /** `false` のときは表形式の絞り込みを出さない */
  filterDrawer?: boolean | undefined;
  /** ボードの列を縦に並べるか */
  stacked?: boolean | undefined;
  /** ボードの背景のドラッグで横にスクロールするか */
  dragScroll?: boolean | undefined;
  /** 表形式で値ごとの並べ替えの順を指定する列名と、値と順の番号の組 */
  sortOrder?: Record<string, Record<string, number>> | undefined;
}): string => {
  const drawer = filterDrawer !== false;
  const filters = drawer ? (filtersProp ?? []) : [];
  const selected = selectedKeyOf({ selected: selectedProp, keys });
  const groupIndex = group === undefined ? -1 : columns.indexOf(group);
  const boardUsable = groupIndex >= 0 && !boardDisabled;
  const mode = boardUsable ? (modeProp ?? "board") : "table";
  const hiddenIf = (hide: boolean): string => (hide ? " hidden" : "");
  const head =
    group === undefined
      ? ""
      : viewHead({
          props: {
            columns,
            items,
            group,
            id,
            keys,
            filterDrawer,
            filters: filtersProp,
            selected: selectedProp,
            boardDisabled,
            mode: modeProp,
            sortOrder,
            filterValues,
            openFilter,
            icons,
            cardSlots,
            order,
            columnEmptyText,
            boardColumns,
            viewSwitch,
            stacked,
            dragScroll,
          },
          mode,
          groupIndex,
          selected,
        });
  const table = renderTable({
    kind: "data",
    features: filters.length > 0 ? ["sort", "filter"] : ["sort"],
    columns: columns.map(escapeHtml),
    rows: items.map((row) => row.map(escapeHtml)),
    filters,
    ...(drawer
      ? tableFilterState({ filterValues, openFilter })
      : { filterValues: [] }),
    ...tableKeyOptions({ columns, keys, selected }),
    ...tableSortOrder({ columns, sortOrder }),
    id: `${id}-table`,
  });
  return `<div class="mdmark-view">${head}<div class="mdmark-view-table"${hiddenIf(mode !== "table")}>${table}</div></div>`;
};
