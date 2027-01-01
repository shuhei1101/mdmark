import type { TablePinMode } from "../config.ts";
import { renderCollapsible } from "../shared/collapsible.part.ts";
import type { ColorName } from "../shared/colors.logic.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";
import { renderTabs } from "../tabs/tabs.part.ts";
import {
  bottomHeadCells,
  compareCells,
  compareSortCells,
  computeTotal,
  DEFAULT_TABLE_PIN_MODE,
  type FilterKind,
  type FilterValue,
  findUnreadableTotals,
  matchesFilter,
  mergeSpans,
  TOTAL_CALCS,
  TOTAL_LABELS,
  type TotalCalc,
  tablePageRange,
} from "./table.logic.ts";
import {
  planTreeRows,
  splitKeyPath,
  type TreeRowPlan,
} from "./table-tree.logic.ts";

/** 表の種類 */
export type TableKind = "default" | "data" | "plain";

/** 表の機能 */
export type TableFeature =
  | "sort"
  | "pin"
  | "filter"
  | "resize"
  | "count"
  | "columns"
  | "reorder"
  | "total"
  | "copy"
  | "rowlink";

/** 集計する列 */
export type TableTotal = {
  /** 列の位置 */
  column: number;
  /** 計算 */
  calc: TotalCalc;
};

/** コピーのボタンの状態 */
export type CopyState = "idle" | "copied" | "failed";

/** コピーの形式 */
export type CopyFormat = "markdown" | "tsv";

/** 絞り込みを付ける列 */
export type TableFilter = {
  /** 列の位置 */
  column: number;
  /** 絞り込みの種類 */
  kind: FilterKind;
  /** 値の配列の列の、描いた直後の絞り込みの方法 */
  match?: "any" | "all";
  /** `select` の候補の並び */
  options?: readonly string[];
};

/** 開いている行の追加の入力行 */
export type TableAddInput = {
  /** 誤りの文言の要素の `id` の頭 */
  id: string;
  /** 行のキーの入力欄のラベル */
  keyTitle: string;
  /** 行のキーの入力欄の値 */
  key: string;
  /** 表示している列ごとのラベルと値 */
  fields: Array<{ label: string; value: string }>;
  /** 誤りの文言（空なら出さない） */
  error: string;
};

/** 表の部品の引数 */
export type TableOptions = {
  /** 表の種類（既定 `default`） */
  kind?: TableKind | undefined;
  /** 付ける機能 */
  features: string[];
  /** 列の見出しの HTML。`body` を指定するときは省く */
  columns?: string[] | undefined;
  /** 行ごとのセルの HTML。`body` を指定するときは省く */
  rows?: string[][] | undefined;
  /** 絞り込みを付ける列 */
  filters?: TableFilter[] | undefined;
  /** 折り畳みに入れるかと既定の開閉（既定 `none`） */
  collapse?: "none" | "closed" | "open" | undefined;
  /** 折り畳みの見出し（既定は `表（{本文の行の数} 行）`） */
  title?: string | undefined;
  /** `rows` を省いたときの本文の行の数。折り畳みの見出しに使用する */
  rowCount?: number | undefined;
  /** 並べ替えた列と向き */
  sort?: { column: number; direction: "ascending" | "descending" } | undefined;
  /** 表が幅からはみ出しているか。`true` のときだけピン止めのボタンを出す */
  overflow?: boolean | undefined;
  /** 表のメニューのボタンの場所を、スクロールする要素の右に取るか（省くと `overflow` と同じ値） */
  menuSpace?: boolean | undefined;
  /** 留める列の位置（小さい順。省くと `rowHeader` の全ての列） */
  pinned?: number[] | undefined;
  /** `pinned` のうち、表の見えている幅に収まらず留めない列の位置 */
  unpinned?: number[] | undefined;
  /** ピン止めの動き（既定 `each`）。ボタンの名前と押した状態にする列が変わる */
  pinMode?: TablePinMode | undefined;
  /** 開いた絞り込みのドロワーの列の位置 */
  openFilter?: number | undefined;
  /** 適用している絞り込み */
  filterValues?: FilterValue[] | undefined;
  /** 既定で隠す列の位置（`data-hide`。先頭の列は含まない） */
  hide?: number[] | undefined;
  /** 今隠している列の位置（既定は `hide`） */
  hiddenColumns?: number[] | undefined;
  /** 列の表示のメニューを開いているか */
  openColumns?: boolean | undefined;
  /** 表のメニューを開いているか */
  openMenu?: boolean | undefined;
  /** 集計する列（`data-total`） */
  totals?: TableTotal[] | undefined;
  /** コピーのボタンの状態（既定 `idle`） */
  copyState?: CopyState | undefined;
  /** 本文の行ごとの `id`。行に `id` と行へのリンクを付ける */
  rowIds?: string[] | undefined;
  /** URL の `#ID` が指す行の位置 */
  targetRow?: number | undefined;
  /** 出している集計の行の計算（既定は `totals` の全ての計算） */
  shownTotals?: TotalCalc[] | undefined;
  /** 集計のメニューを開いているか */
  openTotals?: boolean | undefined;
  /** コピーの形式のメニューを開いているか */
  openCopy?: boolean | undefined;
  /** クリップボードに書き込めなかったときに手でコピーさせるパネルの中身 */
  copyFallback?: { format: CopyFormat; text: string } | undefined;
  /** `targetRow` の行の URL をコピーした結果 */
  rowLinkNotice?: "copied" | "failed" | undefined;
  /** 長文の列の位置（`data-long`） */
  long?: number[] | undefined;
  /** 並べ替えを付けない列の位置（`data-no-sort`） */
  noSort?: number[] | undefined;
  /** 列の位置をキー、値と並べ替えの順の番号の組を値にしたオブジェクト（`data-sort-order`） */
  sortOrder?: Record<number, Record<string, number>> | undefined;
  /** 狭い幅で隠す列としきい値（`data-narrow-hide`。px） */
  narrowHide?: Array<{ column: number; maxWidth: number }> | undefined;
  /** 今、狭い幅で隠している列の位置 */
  narrowHidden?: number[] | undefined;
  /** 本文のセルの中身を行の上端に配置する列の位置（`data-valign-top`） */
  valignTop?: number[] | undefined;
  /** `width.min`・`width.max` を記載した列（`data-width`。em の数） */
  widthRanges?:
    | Array<{ column: number; min?: number; max?: number }>
    | undefined;
  /** `mount` が自動で決めた列の幅（見出しのセルの外側の幅の px） */
  autoWidths?: Array<{ column: number; width: number }> | undefined;
  /** 1 列の幅の上限を超えるため、セルの中で折り返す列の位置 */
  capped?: number[] | undefined;
  /** `mount` が印刷の前に測る、表の組みに必要な幅（px） */
  printWidth?: number | undefined;
  /** 印刷で折り返す列の位置。`printWidth` があるときだけ使用する */
  printBreak?: number[] | undefined;
  /** 表の代わりに配置する HTML（`SLOT_MARKER` を指定できる） */
  body?: string | undefined;
  /** ドロワーの `id` の頭（既定 `mdmark-table`）。ビューの中の表のように、文書の中に表が 2 つ以上あるときに重ならない値を指定する */
  id?: string | undefined;
  /** 強調する列の位置と色 */
  highlight?: Array<{ column: number; color: ColorName }> | undefined;
  /** 本文の行ごとの色（色を付けない行は `null`） */
  rowColors?: Array<ColorName | null> | undefined;
  /** `columns.{列名}.pinned` の `true` の列の位置（小さい順。`data-pin` に半角の空白で区切って写す） */
  pin?: number[] | undefined;
  /** `columns.{列名}.pinned` の `false` の列の位置（既定で留める列から除く。`data-unpin` に半角の空白で区切って写す） */
  unpin?: number[] | undefined;
  /** 幅を指定した列と、その列の外側の幅（px） */
  widths?: Array<{ column: number; width: number }> | undefined;
  /** つまみをドラッグしている列の位置 */
  resizing?: number | undefined;
  /** 折り返さずに広く取る列の位置 */
  wide?: number[] | undefined;
  /** 真偽値を ✓ と空欄で出す列の位置（`data-check`） */
  check?: number[] | undefined;
  /** 階層にするキーの列の位置（`data-tree`） */
  tree?: number | undefined;
  /** 今の列の順（元の列の位置の並び。ストーリーで使用する） */
  order?: number[] | undefined;
  /** ドラッグしている列と、落とす先の列と向き（ストーリーで使用する） */
  dragging?:
    | { column: number; target: number; side: "before" | "after" }
    | undefined;
  /** 階層の表の型の列の位置 */
  treeType?: number | undefined;
  /** 階層の表の必須の列の位置 */
  treeRequired?: number | undefined;
  /** 階層の表の既定の列の位置 */
  treeDefault?: number | undefined;
  /** 畳んだ行のパス（ストーリーで使用する） */
  collapsedPaths?: string[] | undefined;
  /** キーの列の絞り込みの単語（ストーリーで使用する） */
  treeFilter?: string | undefined;
  /** 選んだ行のパス（ストーリーで使用する） */
  selectedPath?: string | undefined;
  /** 表の下に配置する YAML の見本（ストーリーで使用する） */
  example?:
    | {
        heading: string;
        tabs: Array<{
          name: string;
          lines?: Array<{ text: string; path?: string }>;
        }>;
        active?: number;
        hidden?: boolean;
      }
    | undefined;
  /** 見出しの行ごとのセル。指定すると `columns` の代わりに見出しの行をこの行の並びで描く */
  headRows?: TableHeadCell[][] | undefined;
  /** 本文の各行で `<th scope="row">` にする先頭の列の数（既定 0） */
  rowHeader?: number | undefined;
  /** 表示している行の隣り合う同じ値を結合する列の位置（小さい順） */
  mergeColumns?: number[] | undefined;
  /** 言語 `csv` のコードブロックから作った表の、記載したとおりの CSV */
  rawCsv?: string | undefined;
  /** 元の CSV を出しているか（既定 `false`） */
  rawShown?: boolean | undefined;
  /** 列ごとの列のキー（最下段の `th` の `data-column-key`） */
  columnKeys?: string[] | undefined;
  /** 本文の行ごとの行のキー（`tr` の `data-key`） */
  rowKeys?: string[] | undefined;
  /** 行を押せる表か（行に `mdmark-row-pressable` と `tabindex` を付ける） */
  pressable?: boolean | undefined;
  /** `tabindex="0"` にする本文の行の位置（既定は先頭の行） */
  focusRow?: number | undefined;
  /** 行を押せない表で `tabindex="0"` にする編集できるセル（既定は表示している最初の編集できるセル） */
  focusCell?: { row: number; column: number } | undefined;
  /** 編集できる列の位置 */
  editable?: number[] | undefined;
  /** 編集しているセル（ストーリーで使用する） */
  editing?: { row: number; column: number; value: string } | undefined;
  /** 表の下の左端に `行追加` のボタンを配置するか */
  addRow?: boolean | undefined;
  /** 本文の行ごとに `tr` へ付ける class（空の文字は付けない） */
  rowClasses?: string[] | undefined;
  /** セルの `td` へ付ける class */
  cellClasses?:
    | Array<{ row: number; column: number; className: string }>
    | undefined;
  /** 編集できない本文の行の位置 */
  lockedRows?: number[] | undefined;
  /** 選択中の本文の行の位置 */
  selectedRow?: number | undefined;
  /** 開いている行の追加の入力行 */
  addInput?: TableAddInput | undefined;
  /** 表の下に配置するページの操作（今のページ・1 ページの行数・区切る前の行の数） */
  pager?: TablePager | undefined;
  /** 本文のセルが値の配列の列の位置 */
  arrayColumns?: number[] | undefined;
  /** 行ごとの、値の配列の列の位置をキーにした行の値の配列。`td` の `data-values` に入れ、`render` で中身を差し替えたセルでも、絞り込みの候補と照合に同じ値を使用する */
  arrayValues?: Array<Record<number, readonly string[]>> | undefined;
};

/** 元の CSV の右上に重ねる「表で表示」のボタンの HTML を返却する（元の CSV を出していなければ `hidden` を付ける） */
export const renderRawToggle = (shown: boolean): string =>
  `<button class="mdmark-raw-toggle" type="button" aria-label="表で表示" title="表で表示"${shown ? "" : " hidden"}>${iconSvg("table")}</button>`;

/** 多段の見出しのセル */
export type TableHeadCell = {
  /** セルの HTML */
  html: string;
  /** セルの左端の列の位置 */
  column: number;
  /** 覆う行の数（既定 1） */
  rowspan?: number;
  /** 覆う列の数（既定 1） */
  colspan?: number;
};

/** 見出しのボタンとドロワーを作る引数 */
export type TableToolsOptions = {
  /** ドロワーの id の頭 */
  id: string;
  /** 列の位置 */
  column: number;
  /** 列名 */
  label: string;
  /** 機能 */
  features: string[];
  /** 並べ替えのボタンにするか（既定 `true`。`false` なら `features` に `sort` があっても列名を文字のままにする） */
  sortable?: boolean | undefined;
  /** 絞り込み（`select` は候補の値。`match` は値の配列の列の絞り込みの方法） */
  filter?:
    | { kind: FilterKind; values: string[]; match?: "any" | "all" | undefined }
    | undefined;
  /** 絞り込みを適用しているか */
  active?: boolean | undefined;
  /** ドロワーを開いているか */
  open?: boolean | undefined;
  /** 適用している絞り込み */
  value?: FilterValue | undefined;
  /** ピン止めのボタンを出すか（既定 `false`。`mount` が幅を測って決める） */
  pinVisible?: boolean | undefined;
  /** ピン止めのボタンを押した状態にするか */
  pinPressed?: boolean | undefined;
  /** ピン止めのボタンを、表の見えている幅に収まらず留まっていない状態にするか */
  pinUnpinned?: boolean | undefined;
  /** ピン止めの動き（既定 `each`）。ボタンの名前が変わる */
  pinMode?: TablePinMode | undefined;
  /** 列の幅のつまみを描く時点の列の幅（px）。無ければ `自動` */
  width?: number | undefined;
};

/** 列の幅のつまみの、描いた時点の値の属性 */
const resizeValueAttributes = (width: number | undefined): string => {
  const value = width === undefined ? 0 : Math.round(width);
  const text = width === undefined ? "自動" : `${String(value)}px`;
  return ` aria-valuenow="${String(value)}" aria-valuetext="${text}" aria-valuemin="${String(value)}" aria-valuemax="${String(value)}"`;
};

/** タグを除き、文字参照を文字に戻して、画面に出る文字を取り出す */
const plainText = (html: string): string => {
  return html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
};

/** 絞り込みのドロワーの id */
const drawerId = ({ id, column }: { id: string; column: number }): string => {
  return `${id}-drawer-${String(column)}`;
};

/** 種類ごとの入力欄を作る */
const renderFilterFields = ({
  filter,
  value: valueOption,
  id,
  column,
  label,
  features,
  sortable,
  active,
  open,
  pinVisible,
  pinPressed,
  pinUnpinned,
  pinMode,
  width,
}: TableToolsOptions): string => {
  const value: Partial<FilterValue> = valueOption ?? {};
  if (filter?.kind === "text") {
    return `<label class="mdmark-filter-field">含む文字<input type="text" value="${escapeHtml(value.text ?? "")}"></label>`;
  }
  if (filter?.kind === "date") {
    return renderDateFields(value);
  }
  return `${filterMatchOf({ options: { filter, value: valueOption, id, column, label, features, sortable, active, open, pinVisible, pinPressed, pinUnpinned, pinMode, width }, value })}${renderValueFields({ candidates: filter?.values ?? [], value })}`;
};

/** 値の配列の列なら絞り込みの方法のボタンの組（ほかの列は空） */
const filterMatchOf = ({
  options,
  value,
}: {
  options: TableToolsOptions;
  value: Partial<FilterValue>;
}): string => {
  const match = options.filter?.match;
  return match === undefined
    ? ""
    : renderFilterMatch({ label: options.label, match: value.match ?? match });
};

/** 値の配列の列の絞り込みのドロワーの候補の上に配置する「どれかを含む」「全てを含む」のボタンの組の HTML を返却する */
export const renderFilterMatch = ({
  match: matchOption,
  label,
}: {
  label: string;
  match: "any" | "all";
}): string => {
  const button = ({
    match,
    text,
  }: {
    match: "any" | "all";
    text: string;
  }): string =>
    `<button class="mdmark-filter-match-button" type="button" data-match="${match}" aria-pressed="${String(matchOption === match)}">${text}</button>`;
  return `<div class="mdmark-filter-match" role="group" aria-label="${escapeHtml(label)}の絞り込みの方法">${button({ match: "any", text: "どれかを含む" })}${button({ match: "all", text: "全てを含む" })}</div>`;
};

/** 日付の絞り込みの開始日と終了日の入力欄を作る */
const renderDateFields = (value: Partial<FilterValue>): string => {
  return `<div class="mdmark-filter-range"><label class="mdmark-filter-field">開始日<input type="date" value="${escapeHtml(value.from ?? "")}"></label><label class="mdmark-filter-field">終了日<input type="date" value="${escapeHtml(value.to ?? "")}"></label></div>`;
};

/** `select` の絞り込みの候補の値を、チェックボックスを持つ `li` の並びの HTML にして返却する */
export const renderFilterOptions = ({
  candidates,
  checked,
}: {
  /** 候補の値の並び */
  candidates: string[];
  /** 選んでいる値 */
  checked: string[];
}): string => {
  const chosen = new Set(checked);
  return candidates
    .map(
      (candidate) =>
        `<li><label><input type="checkbox" value="${escapeHtml(candidate)}"${chosen.has(candidate) ? " checked" : ""}>${escapeHtml(candidate)}</label></li>`,
    )
    .join("");
};

/** 候補の値の絞り込みの検索欄とチェックボックスを作る */
const renderValueFields = ({
  value,
  candidates,
}: {
  candidates: string[];
  value: Partial<FilterValue>;
}): string => {
  const items = renderFilterOptions({
    candidates,
    checked: value.values ?? [],
  });
  return `<label class="mdmark-filter-field">候補を検索<input class="mdmark-filter-search" type="search"></label><ul class="mdmark-filter-options">${items}</ul><p class="mdmark-filter-none" hidden>一致する候補がありません</p>`;
};

/** 表の見えている幅に収まらず留まっていない列のピン止めのボタンの名前に付ける文言 */
export const PIN_UNPINNED_SUFFIX = "（表の幅に収まらないため留まっていません）";

/** ピン止めのボタンの名前（`aria-label`）を返却する。留まっていない列は `PIN_UNPINNED_SUFFIX` を付ける */
export const pinButtonLabel = ({
  label,
  mode,
  unpinned,
}: {
  /** 列名 */
  label: string;
  /** ピン止めの動き */
  mode: TablePinMode;
  /** 表の見えている幅に収まらず留まっていないか */
  unpinned: boolean;
}): string => {
  const base = `「${label}」${mode === "each" ? "の列をピン止め" : "の列までピン止め"}`;
  return unpinned ? `${base}${PIN_UNPINNED_SUFFIX}` : base;
};

/** 列 1 つの見出しの中身（並べ替え・絞り込み・ピン止めのボタンと、`resize` のときは列の幅のつまみ）と、その列の絞り込みのドロワーの HTML を返却する */
export const renderTableTools = ({
  id,
  column,
  label,
  features,
  filter,
  width,
  sortable,
  active,
  open,
  value,
  pinVisible,
  pinPressed,
  pinUnpinned,
  pinMode,
}: TableToolsOptions): {
  header: string;
  drawer: string;
} => {
  const escapedLabel = escapeHtml(label);
  const controls = escapeHtml(drawerId({ id, column }));
  const filterable = features.includes("filter") && filter !== undefined;
  const title = renderColumnTitle({
    options: {
      id,
      column,
      label,
      features,
      filter,
      width,
      sortable,
      active,
      open,
      value,
      pinVisible,
      pinPressed,
      pinUnpinned,
      pinMode,
    },
    escapedLabel,
  });
  const filterButton = filterable
    ? renderFilterButton({
        options: {
          id,
          column,
          label,
          features,
          filter,
          width,
          sortable,
          active,
          open,
          value,
          pinVisible,
          pinPressed,
          pinUnpinned,
          pinMode,
        },
        escapedLabel,
        controls,
      })
    : "";
  const pinButton = features.includes("pin")
    ? renderPinButton({
        options: {
          id,
          column,
          label,
          features,
          filter,
          width,
          sortable,
          active,
          open,
          value,
          pinVisible,
          pinPressed,
          pinUnpinned,
          pinMode,
        },
        escapedLabel,
      })
    : "";
  const tools =
    filterButton || pinButton
      ? `<span class="mdmark-th-tools">${filterButton}${pinButton}</span>`
      : "";
  const drawer = filterable
    ? renderFilterDrawer({
        options: {
          id,
          column,
          label,
          features,
          filter,
          width,
          sortable,
          active,
          open,
          value,
          pinVisible,
          pinPressed,
          pinUnpinned,
          pinMode,
        },
        kind: filter.kind,
        escapedLabel,
        controls,
      })
    : "";
  const resizeHandle = features.includes("resize")
    ? `<span class="mdmark-col-resize" role="separator" aria-orientation="vertical" tabindex="0" aria-label="「${escapedLabel}」の列の幅"${resizeValueAttributes(width)}></span>`
    : "";
  return {
    header: `<span class="mdmark-th">${title}${tools}</span>${resizeHandle}`,
    drawer,
  };
};

/** 列の見出しの列名（並べ替えるときはボタン）の HTML を返却する */
const renderColumnTitle = (parts: {
  options: TableToolsOptions;
  escapedLabel: string;
}): string => {
  const { options, escapedLabel } = parts;
  const sortable = options.sortable ?? true;
  return options.features.includes("sort") && sortable
    ? `<span class="mdmark-th-label is-sortable">${escapedLabel}</span><button class="mdmark-sort" type="button" aria-label="${escapedLabel}"></button>`
    : `<span class="mdmark-th-label">${escapedLabel}</span>`;
};

/** 列の見出しの絞り込みのボタンの HTML を返却する */
const renderFilterButton = (parts: {
  options: TableToolsOptions;
  escapedLabel: string;
  controls: string;
}): string => {
  const { options, escapedLabel, controls } = parts;
  const { active = false, open = false } = options;
  return `<button class="mdmark-filter${active ? " is-active" : ""}" type="button" aria-label="「${escapedLabel}」で絞り込む" aria-expanded="${String(open)}" aria-controls="${controls}"><span class="mdmark-visually-hidden">${active ? "（絞り込み中）" : ""}</span></button>`;
};

/** 列の見出しのピン止めのボタンの HTML を返却する */
const renderPinButton = (parts: {
  options: TableToolsOptions;
  escapedLabel: string;
}): string => {
  const { options, escapedLabel } = parts;
  const {
    pinVisible = false,
    pinPressed = false,
    pinUnpinned = false,
    pinMode = DEFAULT_TABLE_PIN_MODE,
  } = options;
  const pinLabel = pinButtonLabel({
    label: escapedLabel,
    mode: pinMode,
    unpinned: pinUnpinned,
  });
  return `<button class="mdmark-pin${pinUnpinned ? " is-unpinned" : ""}" type="button" aria-label="${pinLabel}"${pinUnpinned ? ` title="${pinLabel}"` : ""} aria-pressed="${String(pinPressed)}"${pinVisible ? "" : " hidden"}></button>`;
};

/** 列の絞り込みのドロワーの HTML を返却する */
const renderFilterDrawer = (parts: {
  options: TableToolsOptions;
  kind: FilterKind;
  escapedLabel: string;
  controls: string;
}): string => {
  const { options, kind, escapedLabel, controls } = parts;
  const open = options.open ?? false;
  return `<div class="mdmark-filter-drawer" id="${controls}" role="dialog" aria-label="「${escapedLabel}」で絞り込む" data-filter-kind="${kind}" data-column="${String(options.column)}"${open ? "" : " hidden"}><p class="mdmark-filter-title">「${escapedLabel}」で絞り込む</p>${renderFilterFields(options)}<button class="mdmark-filter-clear" type="button">絞り込みを解除</button></div>`;
};

/** 絞り込みを適用しているか（空の絞り込みは適用していない） */
const isActive = (value: FilterValue | undefined): boolean => {
  return Boolean(
    value?.values?.length || value?.text || value?.from || value?.to,
  );
};

/** 行を並べ替えた順の位置を返却する */
const sortedIndexes = ({
  rows: rowsOption,
  sort: sortOption,
  sortOrder,
  arrayColumns,
  kind,
  features,
  columns,
  filters,
  collapse,
  title,
  rowCount,
  overflow,
  menuSpace,
  pinned,
  unpinned,
  pinMode,
  openFilter,
  filterValues,
  hide,
  hiddenColumns,
  openColumns,
  openMenu,
  totals,
  copyState,
  rowIds,
  targetRow,
  shownTotals,
  openTotals,
  openCopy,
  copyFallback,
  rowLinkNotice,
  long,
  noSort,
  narrowHide,
  narrowHidden,
  valignTop,
  widthRanges,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  body,
  id,
  highlight,
  rowColors,
  pin,
  unpin,
  widths,
  resizing,
  wide,
  check,
  tree,
  order: orderOption,
  dragging,
  treeType,
  treeRequired,
  treeDefault,
  collapsedPaths,
  treeFilter,
  selectedPath,
  example,
  headRows,
  rowHeader,
  mergeColumns,
  rawCsv,
  rawShown,
  columnKeys,
  rowKeys,
  pressable,
  focusRow,
  focusCell,
  editable,
  editing,
  addRow,
  rowClasses,
  cellClasses,
  lockedRows,
  selectedRow,
  addInput,
  arrayValues,
}: TableOptions): number[] => {
  const rows = rowsOption ?? [];
  const indexes = rows.map((...[, index]) => index);
  const sort = sortOption;
  if (!sort) {
    return indexes;
  }
  const sign = sort.direction === "ascending" ? 1 : -1;
  const order = sortOrder?.[sort.column];
  const sortCell = (rowIndex: number) => {
    const text = plainText(rows[rowIndex]?.[sort.column] ?? "");
    const values = (arrayColumns ?? []).includes(sort.column)
      ? arrayValuesOf({
          options: {
            rows: rowsOption,
            sort: sortOption,
            sortOrder,
            arrayColumns,
            kind,
            features,
            columns,
            filters,
            collapse,
            title,
            rowCount,
            overflow,
            menuSpace,
            pinned,
            unpinned,
            pinMode,
            openFilter,
            filterValues,
            hide,
            hiddenColumns,
            openColumns,
            openMenu,
            totals,
            copyState,
            rowIds,
            targetRow,
            shownTotals,
            openTotals,
            openCopy,
            copyFallback,
            rowLinkNotice,
            long,
            noSort,
            narrowHide,
            narrowHidden,
            valignTop,
            widthRanges,
            autoWidths,
            capped,
            printWidth,
            printBreak,
            body,
            id,
            highlight,
            rowColors,
            pin,
            unpin,
            widths,
            resizing,
            wide,
            check,
            tree,
            order: orderOption,
            dragging,
            treeType,
            treeRequired,
            treeDefault,
            collapsedPaths,
            treeFilter,
            selectedPath,
            example,
            headRows,
            rowHeader,
            mergeColumns,
            rawCsv,
            rawShown,
            columnKeys,
            rowKeys,
            pressable,
            focusRow,
            focusCell,
            editable,
            editing,
            addRow,
            rowClasses,
            cellClasses,
            lockedRows,
            selectedRow,
            addInput,
            arrayValues,
          },
          place: { rowIndex, column: sort.column },
        })
      : undefined;
    return { text, values: values ? [...values] : [text] };
  };
  return indexes.sort((...[a, b]) =>
    compareSortCells({
      a: sortCell(a),
      b: sortCell(b),
      options: { direction: sign, order },
    }),
  );
};

/** コピーのボタンの状態ごとの文言とアイコン */
export const COPY_STATES = {
  idle: { label: "表をコピー", icon: "copy" },
  copied: { label: "コピーしました", icon: "check" },
  failed: { label: "コピーできませんでした", icon: "circle-alert" },
} as const;

/** コピーのボタンの中身（アイコンとスクリーンリーダー向けの名前）の HTML */
export const renderCopyButtonContent = (state: CopyState): string => {
  const { icon, label } = COPY_STATES[state];
  return `${iconSvg(icon)}<span class="mdmark-visually-hidden mdmark-copy-label">${label}</span>`;
};

/** コピーの形式の名前と用途 */
export const COPY_FORMATS = {
  markdown: {
    name: "Markdown の表",
    note: "文書に貼るとそのまま表になる",
  },
  tsv: { name: "TSV", note: "表計算ソフトに貼るとセルに分かれる" },
} as const;

/** テーブル設定のパネルの id */
const menuId = (id: string): string => {
  return `${id}-settings`;
};

/** 表のメニューの id */
const tableMenuId = (id: string): string => {
  return `${id}-menu`;
};

/** 集計のメニューの id */
const totalsMenuId = (id: string): string => {
  return `${id}-totals`;
};

/** コピーの形式のメニューの id */
const copyMenuId = (id: string): string => {
  return `${id}-copy`;
};

/** `renderTableMenu` の引数 */
export type TableMenuOptions = {
  /** メニューの id の頭 */
  id: string;
  /** 狭い幅で隠している列の位置 */
  narrowHidden?: number[] | undefined;
  /** 付ける機能 */
  features: string[];
  /** 列名 */
  labels: string[];
  /** 表示している行の数 */
  shown: number;
  /** 全ての行の数 */
  total: number;
  /** 隠している列の位置 */
  hiddenColumns: number[];
  /** 表のメニューを開いているか（既定 `false`） */
  openMenu?: boolean | undefined;
  /** テーブル設定のパネルを開いているか（既定 `false`） */
  openColumns?: boolean | undefined;
  /** 今の列の順（既定は元の列の順） */
  order?: number[] | undefined;
  /** 列ごとの結合した見出しの範囲（既定は全て範囲の外） */
  groups?: Array<string | undefined> | undefined;
  /** 結合した見出しの範囲ごとの見出しの文字 */
  groupLabels?: Record<string, string> | undefined;
  /** 留めている列の数（既定 0） */
  pinned?: number | undefined;
  /** ドラッグしている列と、落とす先の列と向き */
  dragging?:
    | { column: number; target: number; side: "before" | "after" }
    | undefined;
  /** コピーの結果（既定 `idle`） */
  copyState?: CopyState | undefined;
  /** 集計する計算 */
  totals?: TotalCalc[] | undefined;
  /** 出している集計の行の計算（既定は `totals` の全て） */
  shownTotals?: TotalCalc[] | undefined;
  /** 集計のメニューを開いているか（既定 `false`） */
  openTotals?: boolean | undefined;
  /** コピーの形式のメニューを開いているか（既定 `false`） */
  openCopy?: boolean | undefined;
  /** CSV の表か（「元の CSV を表示」を並べる） */
  raw?: boolean | undefined;
};

/** 表のメニューの出す機能と状態 */
type TableMenuState = {
  /** 集計する計算 */
  calcs: TotalCalc[];
  /** 出している集計の行の計算 */
  shownCalcs: Set<TotalCalc>;
  /** 件数を出すか */
  counting: boolean;
  /** テーブル設定を出すか */
  settings: boolean;
  /** 集計を出すか */
  totaling: boolean;
  /** コピーを出すか */
  copying: boolean;
  /** 元の CSV を表示を出すか */
  raw: boolean;
};

/** 表のメニューが持つ項目を決める引数 */
type MenuFeatures = Pick<
  TableMenuOptions,
  "features" | "totals" | "shownTotals" | "raw"
>;

/** 表のメニューに出す機能と状態を返却する */
const menuStateOf = ({
  features,
  totals,
  shownTotals,
  raw,
}: MenuFeatures): TableMenuState => {
  const calcs = TOTAL_CALCS.filter((calc) => totals?.includes(calc));
  return {
    calcs,
    shownCalcs: new Set(shownTotals ?? calcs),
    counting: features.includes("count"),
    settings: features.includes("columns") || features.includes("reorder"),
    totaling: features.includes("total") && calcs.length > 0,
    copying: features.includes("copy"),
    raw: raw === true,
  };
};

/** 表のメニューのボタンを持つか */
const hasTableMenu = (options: MenuFeatures): boolean => {
  const { counting, settings, totaling, copying, raw } = menuStateOf(options);
  return counting || settings || totaling || copying || raw;
};

/** 表のメニューのボタンのコピーの結果ごとのアイコン */
const MENU_ICONS = {
  idle: "ellipsis",
  copied: "check",
  failed: "circle-alert",
} as const;

/** 表のメニューの件数。`shown`（表示している行の数）は、アプリが行を処理する表では持たない */
export type TableMenuCount = { shown?: number; total: number };

/** 表のメニューのボタンのスクリーンリーダー向けの名前を返却する */
export const tableMenuLabel = ({
  count,
  hidden,
}: {
  /** 件数（`count` の機能が無ければ省く。`shown` が無ければ全体の件数だけを出す） */
  count?: TableMenuCount | undefined;
  /** 隠している列の数 */
  hidden: number;
}): string => {
  const name =
    hidden > 0 ? `表のメニュー・${String(hidden)} 列を非表示` : "表のメニュー";
  if (!count) {
    return name;
  }
  const shown = count.shown === undefined ? "" : `${String(count.shown)} / `;
  return `${name}（${shown}${String(count.total)} 件）`;
};

/** 表のメニューのボタンの中身（コピーの結果のアイコンと隠した列の数のバッジ）の HTML を返却する */
export const renderTableMenuButtonContent = ({
  copyState,
  hidden,
}: {
  copyState: CopyState;
  hidden: number;
}): string => {
  return `${iconSvg(MENU_ICONS[copyState])}<span class="mdmark-table-tool-badge" aria-hidden="true"${hidden > 0 ? "" : " hidden"}>${String(hidden)}</span>`;
};

/** 表のメニューのボタンと、表のメニュー（件数・項目・集計とコピーの形式のメニュー）・テーブル設定のパネルの HTML を返却する。件数・項目のどちらも無ければ両方とも空 */
export const renderTableMenu = ({
  openMenu,
  openTotals,
  openCopy,
  copyState: copyStateOption,
  id,
  narrowHidden,
  features,
  labels,
  shown,
  total,
  hiddenColumns,
  openColumns,
  order,
  groups,
  groupLabels,
  pinned,
  dragging,
  totals,
  shownTotals,
  raw: rawOption,
}: TableMenuOptions): {
  button: string;
  menus: string;
} => {
  const menuFeatures = { features, totals, shownTotals, raw: rawOption };
  const state = menuStateOf(menuFeatures);
  const { counting, settings } = state;
  if (!hasTableMenu(menuFeatures)) {
    return { button: "", menus: "" };
  }
  const expanded = [openMenu, openTotals, openCopy].some(
    (open) => open === true,
  );
  const button = renderMenuButton({
    options: {
      openMenu,
      openTotals,
      openCopy,
      copyState: copyStateOption,
      id,
      narrowHidden,
      features,
      labels,
      shown,
      total,
      hiddenColumns,
      openColumns,
      order,
      groups,
      groupLabels,
      pinned,
      dragging,
      totals,
      shownTotals,
      raw: rawOption,
    },
    state: { counting, expanded },
  });
  const live = counting
    ? '<span class="mdmark-visually-hidden mdmark-table-count-live" aria-live="polite"></span>'
    : "";
  const copyState = copyStateOption ?? "idle";
  const status = `<span class="mdmark-visually-hidden mdmark-table-status" role="status">${copyState === "idle" ? "" : COPY_STATES[copyState].label}</span>`;
  return {
    button,
    menus: `${renderMenuPanel({ options: { openMenu, openTotals, openCopy, copyState: copyStateOption, id, narrowHidden, features, labels, shown, total, hiddenColumns, openColumns, order, groups, groupLabels, pinned, dragging, totals, shownTotals, raw: rawOption }, state, open: expanded })}${settings ? renderSettingsPanel({ openMenu, openTotals, openCopy, copyState: copyStateOption, id, narrowHidden, features, labels, shown, total, hiddenColumns, openColumns, order, groups, groupLabels, pinned, dragging, totals, shownTotals, raw: rawOption }) : ""}${live}${status}`,
  };
};

/** 表のメニューのボタンの HTML を返却する */
const renderMenuButton = ({
  options,
  state,
}: {
  options: TableMenuOptions;
  state: { counting: boolean; expanded: boolean };
}): string => {
  const { id, shown, total } = options;
  const hidden = new Set(options.hiddenColumns).size;
  const copyState = options.copyState ?? "idle";
  const label = tableMenuLabel({
    count: state.counting ? { shown, total } : undefined,
    hidden,
  });
  return `<button class="mdmark-table-menu${hidden > 0 ? " is-active" : ""}" type="button" data-state="${copyState}" aria-expanded="${String(state.expanded)}" aria-controls="${escapeHtml(tableMenuId(id))}" title="表のメニュー" aria-label="${label}">${renderTableMenuButtonContent({ copyState, hidden })}</button>`;
};

/** 表のメニューの HTML を返却する */
const renderMenuPanel = ({
  options,
  state,
  open,
}: {
  options: TableMenuOptions;
  state: TableMenuState;
  open: boolean;
}): string => {
  const { id, shown, total } = options;
  const { calcs, shownCalcs, counting, settings, totaling, copying, raw } =
    state;
  const count = counting
    ? `<p class="mdmark-table-count">${String(shown)} / ${String(total)} 件を表示</p>`
    : "";
  const hiddenCalcs = calcs.filter((calc) => !shownCalcs.has(calc)).length;
  const items = [
    settings
      ? menuItem({
          action: "settings",
          icon: "settings-2",
          text: "テーブル設定",
          attributes: ` aria-controls="${escapeHtml(menuId(id))}"`,
        })
      : "",
    totaling
      ? `${menuItem({
          action: "totals",
          icon: "sigma",
          text: `集計<span class="mdmark-visually-hidden">${hiddenCalcs > 0 ? `（${String(hiddenCalcs)} 件を非表示にしています）` : ""}</span>`,
          attributes: ` aria-expanded="${String(options.openTotals === true)}" aria-controls="${escapeHtml(totalsMenuId(id))}"`,
          active: hiddenCalcs > 0,
        })}${renderTotalsMenu({ id, calcs, shownCalcs, open: options.openTotals })}`
      : "",
    copying
      ? `${menuItem({
          action: "copy",
          icon: "copy",
          text: "表をコピー",
          attributes: ` aria-expanded="${String(options.openCopy === true)}" aria-controls="${escapeHtml(copyMenuId(id))}"`,
        })}${renderCopyMenu({ id, open: options.openCopy })}`
      : "",
    raw
      ? menuItem({ action: "raw", icon: "code-xml", text: "元の CSV を表示" })
      : "",
  ].join("");
  const focusable = items === "" ? ' tabindex="-1"' : "";
  return `<div class="mdmark-table-menu-panel" id="${escapeHtml(tableMenuId(id))}" role="group" aria-label="表のメニュー"${focusable}${open ? "" : " hidden"}>${count}${items}</div>`;
};

/** 表のメニューの項目の HTML を返却する */
const menuItem = (item: {
  action: "settings" | "totals" | "copy" | "raw";
  icon: "settings-2" | "sigma" | "copy" | "code-xml";
  text: string;
  attributes?: string;
  active?: boolean;
}): string => {
  return `<button class="mdmark-table-menu-item${item.active === true ? " is-active" : ""}" type="button" data-action="${item.action}"${item.attributes ?? ""}>${iconSvg(item.icon)}<span>${item.text}</span></button>`;
};

/** テーブル設定のパネルの HTML を返却する（開いていなければ `hidden` を付ける） */
const renderSettingsPanel = ({
  id,
  features,
  labels,
  openColumns,
  order,
  hiddenColumns,
  groups,
  groupLabels,
  pinned,
  dragging,
  narrowHidden,
}: TableMenuOptions): string => {
  const open = openColumns ?? false;
  return renderTableSettings({
    id,
    columns: labels,
    order: order ?? labels.map((...[, index]) => index),
    hidden: [...new Set(hiddenColumns)],
    features: features.filter(
      (feature): feature is TableFeature =>
        feature === "columns" || feature === "reorder",
    ),
    groups: groups ?? labels.map(() => undefined),
    groupLabels,
    pinned: pinned ?? 0,
    dragging,
    narrowHidden,
  }).replace(/^<div /, `<div${open ? "" : " hidden"} `);
};

/** 表示する集計を選ぶメニューの HTML を返却する */
const renderTotalsMenu = ({
  id,
  calcs,
  shownCalcs,
  open,
}: {
  id: string;
  calcs: TotalCalc[];
  shownCalcs: Set<TotalCalc>;
  open: boolean | undefined;
}): string => {
  const totalItems = calcs
    .map(
      (calc) =>
        `<li><label><input type="checkbox" value="${calc}"${shownCalcs.has(calc) ? " checked" : ""}>${TOTAL_LABELS[calc]}</label></li>`,
    )
    .join("");
  return `<div class="mdmark-totals-menu mdmark-table-submenu" id="${escapeHtml(totalsMenuId(id))}" role="dialog" aria-label="表示する集計"${open ? "" : " hidden"}><p class="mdmark-totals-title">表示する集計</p><ul class="mdmark-totals-options">${totalItems}</ul></div>`;
};

/** コピーの形式を選ぶメニューの HTML を返却する */
const renderCopyMenu = ({
  id,
  open,
}: {
  id: string;
  open: boolean | undefined;
}): string => {
  const formats = (["markdown", "tsv"] as const)
    .map(
      (format) =>
        `<button class="mdmark-copy-format" type="button" data-format="${format}"><span class="mdmark-copy-format-name">${COPY_FORMATS[format].name}</span><span class="mdmark-copy-format-note">${COPY_FORMATS[format].note}</span></button>`,
    )
    .join("");
  return `<div class="mdmark-copy-menu mdmark-table-submenu" id="${escapeHtml(copyMenuId(id))}" role="dialog" aria-label="コピーの形式"${open ? "" : " hidden"}>${formats}</div>`;
};

/** 表のメニューのボタンの隠した列の数・`is-active`・スクリーンリーダー向けの名前を書き換える */
export const updateTableMenuButton = ({
  button,
  options,
}: {
  button: HTMLElement;
  options: {
    count?: TableMenuCount | undefined;
    hidden: number;
  };
}): void => {
  button.setAttribute("aria-label", tableMenuLabel(options));
  button.classList.toggle("is-active", options.hidden > 0);
  const badge = button.querySelector<HTMLElement>(".mdmark-table-tool-badge");
  if (badge) {
    badge.textContent = String(options.hidden);
    badge.hidden = options.hidden === 0;
  }
};

/** 一覧の項目が属するまとまりの鍵（ピン止めの列は `pinned`、範囲の外は空） */
const placeKey = ({
  column,
  groups,
  pinned,
}: {
  column: number;
  groups: Array<string | undefined>;
  pinned: number;
}): string => {
  return column < pinned ? "pinned" : (groups[column] ?? "");
};

/** `renderTableSettings` の引数 */
export type TableSettingsOptions = {
  /** パネルの id の頭 */
  id: string;
  /** 元の列の順の列名 */
  columns: string[];
  /** 今の列の順（元の列の位置の並び） */
  order: number[];
  /** 隠している列の位置 */
  hidden: number[];
  /** `columns`・`reorder` のうち付けた機能 */
  features: TableFeature[];
  /** 列ごとの結合した見出しの範囲 */
  groups: Array<string | undefined>;
  /** 結合した見出しの範囲ごとの見出しの文字 */
  groupLabels?: Record<string, string> | undefined;
  /** 留めている列の数 */
  pinned: number;
  /** ドラッグしている列と、落とす先の列と向き */
  dragging?:
    | { column: number; target: number; side: "before" | "after" }
    | undefined;
  /** 狭い幅で隠している列の位置 */
  narrowHidden?: number[] | undefined;
};

/** 狭い幅で隠している列があるときのテーブル設定の案内 */
export const NARROW_HIDDEN_NOTE =
  "幅が狭いため隠れている列は、表示を切り替えられません";

/** 狭い幅で隠している列の目のアイコンのスクリーンリーダー向けの名前 */
export const narrowHiddenEyeLabel = (name: string): string =>
  `「${name}」は幅が狭いため隠れています`;

/** テーブル設定の案内の、狭い幅で隠している列の文 */
export const renderNarrowHiddenNote = (): string =>
  `<span class="mdmark-table-settings-narrow-note">${NARROW_HIDDEN_NOTE}</span>`;

/** テーブル設定のパネル（タイトル・列名の一覧・案内）の HTML を返却する。`hidden` は付けない */
export const renderTableSettings = ({
  id,
  features,
  narrowHidden,
  columns,
  order,
  hidden,
  groups,
  groupLabels,
  pinned,
  dragging,
}: TableSettingsOptions): string => {
  const showing = features.includes("columns");
  const reordering = features.includes("reorder");
  const noteId = `${id}-settings-note`;
  const context = {
    options: {
      id,
      features,
      narrowHidden,
      columns,
      order,
      hidden,
      groups,
      groupLabels,
      pinned,
      dragging,
    },
    noteId,
    showing,
    reordering,
  };
  const items = renderSettingsItems(context);
  const note = [
    reordering ? "つまみをドラッグするか、↑・↓ キーで並べ替えます。" : "",
    showing ? "先頭の列は隠せません" : "",
    showing && (narrowHidden ?? []).length > 0 ? renderNarrowHiddenNote() : "",
  ].join("");
  return `<div class="mdmark-table-settings" id="${escapeHtml(menuId(id))}" role="dialog" aria-label="テーブル設定"><p class="mdmark-table-settings-title">${showing ? "表示と並び順" : "並び順"}</p><ul class="mdmark-table-settings-list">${items}</ul><p class="mdmark-table-settings-note" id="${escapeHtml(noteId)}">${note}</p></div>`;
};

/** テーブル設定の一覧の描き方 */
type SettingsListContext = {
  options: TableSettingsOptions;
  /** 案内の要素の id */
  noteId: string;
  /** 列の表示を切り替えるか */
  showing: boolean;
  /** 列を並べ替えるか */
  reordering: boolean;
};

/** テーブル設定の列名の一覧の項目（まとまりが 2 つ以上なら、まとまりの見出しを挟む）の HTML を返却する */
const renderSettingsItems = (context: SettingsListContext): string => {
  const { order, groups, pinned } = context.options;
  const keys = order.map((column) => placeKey({ column, groups, pinned }));
  const counts = new Map<string, number>();
  for (const key of keys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const split = counts.size > 1;
  const items: string[] = [];
  let previous: string | undefined;
  for (const [index, column] of order.entries()) {
    const key = keys[index] ?? "";
    if (split && key !== previous) {
      items.push(
        `<li class="mdmark-table-settings-group" aria-hidden="true">${escapeHtml(settingsGroupHeading({ key, groupLabels: context.options.groupLabels }))}</li>`,
      );
    }
    previous = key;
    const movable = (counts.get(key) ?? 0) > 1;
    const item = renderSettingsItem({
      context,
      item: { column, key, movable },
    });
    items.push(item);
  }
  return items.join("");
};

/** テーブル設定の一覧のまとまりの見出しを返却する */
const settingsGroupHeading = ({
  key,
  groupLabels,
}: {
  key: string;
  groupLabels: Record<string, string> | undefined;
}): string => {
  if (key === "pinned") {
    return "ピン止めの列";
  }
  if (key === "") {
    return "範囲の外の列";
  }
  return groupLabels?.[key] ?? "結合した見出しの範囲";
};

/** テーブル設定の一覧の列 1 つ（並べ替えのつまみ・列名・表示の切り替え）の HTML を返却する */
const renderSettingsItem = ({
  context,
  item,
}: {
  context: SettingsListContext;
  item: { column: number; key: string; movable: boolean };
}): string => {
  const { options, noteId, showing, reordering } = context;
  const { column, key, movable } = item;
  const name = options.columns[column] ?? "";
  const draggingClass = settingsDraggingClass({
    dragging: options.dragging,
    column,
  });
  const grip = reordering
    ? `<button class="mdmark-table-settings-grip" type="button" aria-label="「${escapeHtml(name)}」の列を並べ替える" aria-describedby="${escapeHtml(noteId)}"${movable ? ' draggable="true"' : " disabled"}>${iconSvg("grip-vertical")}</button>`
    : "";
  const isHidden = options.hidden.includes(column);
  const narrow = (options.narrowHidden ?? []).includes(column);
  const eye = !showing
    ? ""
    : narrow
      ? `<button class="mdmark-table-settings-eye" type="button" aria-label="${escapeHtml(narrowHiddenEyeLabel(name))}" disabled>${iconSvg("eye-off")}</button>`
      : `<button class="mdmark-table-settings-eye" type="button" aria-pressed="${String(isHidden)}" aria-label="「${escapeHtml(name)}」を${isHidden ? "表示" : "隠す"}"${column === 0 ? " disabled" : ""}>${iconSvg(isHidden ? "eye-off" : "eye")}</button>`;
  return `<li class="mdmark-table-settings-item${draggingClass}" data-column="${String(column)}" data-name="${escapeHtml(name)}" data-place="${escapeHtml(key)}">${grip}<span class="mdmark-table-settings-name">${escapeHtml(name)}</span>${eye}</li>`;
};

/** ドラッグしている列と落とす先の列に付けるクラスを返却する */
const settingsDraggingClass = ({
  dragging,
  column,
}: {
  dragging: TableSettingsOptions["dragging"];
  column: number;
}): string => {
  if (dragging?.column === column) {
    return " is-dragging";
  }
  return dragging?.target === column ? ` is-drop-${dragging.side}` : "";
};

/** 階層の表のキーのセルの中身（深さの数の縦線・末尾の名前・配列の `[]`・必須の *）の HTML を返却する */
export const renderTreeKeyCell = ({
  name,
  depth,
  required,
}: {
  /** `splitKeyPath` の末尾の名前 */
  name: string;
  /** 深さ */
  depth: number;
  /** 必須か */
  required: boolean;
}): string => {
  const array = name.endsWith("[]");
  const base = array ? name.slice(0, -2) : name;
  const guides =
    '<span class="mdmark-tree-guide" aria-hidden="true"></span>'.repeat(depth);
  return `<span class="mdmark-tree-cell">${guides}<span class="mdmark-tree-name" tabindex="0">${escapeHtml(base)}</span>${array ? '<span class="mdmark-tree-array">[]</span>' : ""}${required ? '<span class="mdmark-tree-required" aria-label="必須">*</span>' : ""}</span>`;
};

/** 型のセルの文字を、`a | b` の構造なら値ごとのチップ、それ以外はバッジにした HTML を返却する */
export const renderTypeCell = (text: string): string => {
  const value = text.trim();
  if (value === "") {
    return "";
  }
  const parts = value
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    return parts
      .map(
        (part) => `<span class="mdmark-type-chip">${escapeHtml(part)}</span>`,
      )
      .join(" ");
  }
  return `<span class="mdmark-type-badge" data-type="${escapeHtml(value)}">${escapeHtml(value)}</span>`;
};

/** 階層の行の開閉・パスのコピー・見本の表示を切り替えるボタンの HTML を返却する */
export const renderTreeTools = ({
  kind,
  path = "",
  expanded = true,
  controls = "",
}: {
  /** 返却するボタン */
  kind: "toggle" | "copy" | "example";
  /** 行のパス */
  path?: string;
  /** 開いているか */
  expanded?: boolean;
  /** 見本の `id` */
  controls?: string;
}): string => {
  switch (kind) {
    case "toggle": {
      const label = `${escapeHtml(path)} を${expanded ? "畳む" : "開く"}`;
      return `<button class="mdmark-tree-toggle mdmark-table-tree-toggle" type="button" aria-expanded="${String(expanded)}" aria-label="${label}" title="${label}">${iconSvg("chevron-down")}</button>`;
    }
    case "copy":
      return `<button class="mdmark-tree-copy" type="button" aria-label="全体のパスをコピー" title="全体のパスをコピー">${iconSvg("copy")}<span class="mdmark-tree-copy-status" role="status"></span></button>`;
    case "example":
      return `<button class="mdmark-tree-example-toggle" type="button" aria-expanded="${String(expanded)}" aria-controls="${escapeHtml(controls)}">${expanded ? "見本を隠す" : "見本を表示"}</button>`;
    default: {
      const unknown: never = kind;
      throw new Error(`知らないボタン: ${String(unknown)}`);
    }
  }
};

/** 集計の行（`<tfoot>`）の HTML を返却する。計算ごとに 1 行（`sum`・`avg`・`count` の順）で、列の数だけセルを持つ。先頭のセルに計算の名前、集計する列のセルに値を出し、隠している列のセルと出さない計算の行は隠す */
export const renderTotalRows = ({
  columns,
  totals,
  shown,
  hiddenColumns,
  labels,
  narrowHidden: narrowHiddenOption,
}: {
  /** 列の数 */
  columns: number;
  /** 集計する列と計算と整えた値 */
  totals: Array<TableTotal & { value: string }>;
  /** 出す計算（既定は全て） */
  shown?: TotalCalc[] | undefined;
  /** 隠している列の位置 */
  hiddenColumns: number[];
  /** 狭い幅で隠している列の位置 */
  narrowHidden?: number[] | undefined;
  /** 列名（`data-label`） */
  labels: string[];
}): string => {
  const narrowHidden = narrowHiddenOption ?? [];
  const rows = TOTAL_CALCS.filter((calc) =>
    totals.some((total) => total.calc === calc),
  ).map((calc) => {
    const own = totals.filter((total) => total.calc === calc);
    const cells = Array.from({ length: columns }, (...[, column]) => {
      const total = own.find((candidate) => candidate.column === column);
      const hidden = hiddenColumns.includes(column) ? " hidden" : "";
      const label = `${narrowHidden.includes(column) ? ' class="is-narrow-hidden"' : ""} data-label="${escapeHtml(labels[column] ?? "")}"`;
      const name =
        column === 0
          ? `<span class="mdmark-total-name">${TOTAL_LABELS[calc]}</span>`
          : "";
      if (!total) {
        return `<td${label}${hidden}>${name}</td>`;
      }
      return `<td${label} data-total="${calc}"${hidden}>${name}<span class="mdmark-total-value">${escapeHtml(total.value)}</span></td>`;
    });
    const rowHidden =
      shown !== undefined && !shown.includes(calc) ? " hidden" : "";
    return `<tr class="mdmark-table-total" data-total-kind="${calc}"${rowHidden}>${cells.join("")}</tr>`;
  });
  return `<tfoot>${rows.join("")}</tfoot>`;
};

/** 手でコピーさせるパネルの形式。`tree` はファイルツリーの元の罫線のテキスト、`document` は文書を変換した純粋な Markdown */
export type CopyPanelFormat = CopyFormat | "tree" | "document";

/** 形式ごとの、パネルの案内で選択している中身の名前 */
const copyPanelTarget = (format: CopyPanelFormat): string => {
  if (format === "tree") {
    return "ツリーのテキスト";
  }
  if (format === "document") {
    return "Markdown ";
  }
  return `「${COPY_FORMATS[format].name}」の中身`;
};

/** クリップボードに書き込めなかったときに、帯の直後へ配置する手でコピーさせるパネルの HTML を返却する */
export const renderCopyPanel = ({
  id,
  format,
  text,
  reason,
}: {
  /** タイトルの id の頭 */
  id: string;
  /** コピーの形式 */
  format: CopyPanelFormat;
  /** コピーする文字 */
  text: string;
  /** タイトルに添える理由 */
  reason?: string | undefined;
}): string => {
  const titleId = `${id}-title`;
  const noteId = `${id}-note`;
  const target = copyPanelTarget(format);
  const because =
    reason === undefined || reason === "" ? "" : `（${escapeHtml(reason)}）`;
  return `<div class="mdmark-copy-panel" role="group" aria-labelledby="${escapeHtml(titleId)}"><div class="mdmark-copy-panel-head"><p class="mdmark-copy-panel-title" id="${escapeHtml(titleId)}">${iconSvg("circle-alert")}クリップボードにコピーできませんでした${because}</p><button class="mdmark-copy-panel-close" type="button" aria-label="閉じる">${iconSvg("x")}</button></div><p class="mdmark-copy-panel-note" id="${escapeHtml(noteId)}">${target}を選択しています。Ctrl+C（Mac は ⌘C）でコピーしてください。</p><textarea class="mdmark-copy-panel-text" readonly rows="6" aria-labelledby="${escapeHtml(titleId)} ${escapeHtml(noteId)}">${escapeHtml(text)}</textarea></div>`;
};

/** 行へのリンクのマーカーを持つ先頭のセルの HTML を返却する。`content` は先頭のセルの中身（`SLOT_MARKER` を指定して前後に分けられる）。`notice` を指定すると、URL をコピーした結果をマーカーの横の通知に出す */
export const renderRowLink = ({
  content,
  id,
  label,
  notice,
}: {
  /** 先頭のセルの中身 */
  content: string;
  /** 行の id */
  id: string;
  /** 行の名前 */
  label: string;
  /** URL をコピーした結果 */
  notice?: "copied" | "failed" | undefined;
}): string => {
  const message =
    notice === "copied"
      ? `${iconSvg("check")}リンクをコピーしました`
      : notice === "failed"
        ? `${iconSvg("circle-alert")}リンクをコピーできませんでした`
        : "";
  const state = notice === undefined ? "" : ` data-state="${notice}"`;
  return `<span class="mdmark-row-link-cell"><span class="mdmark-label-text">${content}</span><a class="mdmark-row-anchor" href="#${escapeHtml(id)}" aria-label="「${escapeHtml(label)}」の行へのリンク">${iconSvg("link")}</a><span class="mdmark-row-link-notice" role="status"${state}>${message}</span></span>`;
};

/** 真偽値のセルの中身の HTML を返却する。`true` は ✓ のアイコン、`false` はスクリーンリーダー向けの `いいえ` */
export const renderCheckCell = (value: "true" | "false"): string => {
  return value === "true"
    ? `<span class="mdmark-check" role="img" aria-label="はい">${iconSvg("check")}</span>`
    : '<span class="mdmark-visually-hidden">いいえ</span>';
};

/** 編集中のセルの案内 */
export const CELL_EDITOR_HINT = "Enter で確定・Esc で取り消す";

/** 編集中のセルの中身（入力欄と案内）の HTML を返却する */
export const renderCellEditor = ({
  hintId: hintIdOption,
  value,
  label,
}: {
  /** 入力欄の文字 */
  value: string;
  /** 入力欄のスクリーンリーダー向けの名前 */
  label: string;
  /** 案内の `id` */
  hintId: string;
}): string => {
  const hintId = escapeHtml(hintIdOption);
  return `<input class="mdmark-cell-input" type="text" value="${escapeHtml(value)}" aria-label="${escapeHtml(label)}" aria-describedby="${hintId}"><span class="mdmark-cell-hint" id="${hintId}">${CELL_EDITOR_HINT}</span>`;
};

/** 開いている行の追加の入力行の HTML を返却する */
export const renderAddInput = ({
  id,
  error: errorArg,
  keyTitle,
  key,
  fields: fieldsArg,
}: TableAddInput): string => {
  const errorId = `${id}-error`;
  const invalid =
    errorArg === ""
      ? ""
      : ` aria-invalid="true" aria-describedby="${escapeHtml(errorId)}"`;
  const error =
    errorArg === ""
      ? ""
      : `<span class="mdmark-table-add-error" id="${escapeHtml(errorId)}">${escapeHtml(errorArg)}</span>`;
  const keyField = `<div class="mdmark-table-add-field mdmark-table-add-key-field"><label class="mdmark-table-add-label">${escapeHtml(keyTitle)}<input class="mdmark-table-add-key" type="text" value="${escapeHtml(key)}"${invalid}></label>${error}</div>`;
  const fields = fieldsArg
    .map(
      (...[field, index]) =>
        `<div class="mdmark-table-add-field"><label class="mdmark-table-add-label">${escapeHtml(field.label)}<input class="mdmark-table-add-value" type="text" data-field="${String(index)}" value="${escapeHtml(field.value)}"></label></div>`,
    )
    .join("");
  const actions = `<div class="mdmark-table-add-actions"><button class="mdmark-table-add-cancel" type="button" data-add-action="cancel">キャンセル</button><button class="mdmark-table-add-submit" type="button" data-add-action="submit">追加</button></div>`;
  return `<div class="mdmark-table-add-input" role="group" aria-label="行を追加する">${keyField}${fields}${actions}</div>`;
};

/** 行の追加のボタンか、開いている入力行の HTML（どちらも無ければ空） */
const addRowArea = ({ addInput, addRow }: TableOptions): string => {
  if (addInput) {
    return renderAddInput(addInput);
  }
  return addRow ? renderAddRow() : "";
};

/** 表の下に配置するページの操作の値 */
type TablePager = {
  /** 今のページ（1 始まり） */
  page: number;
  /** 1 ページの行数 */
  pageSize: number;
  /** 絞り込みを適用した後で、区切る前の行の数 */
  total: number;
};

/** 数を 3 桁ごとに `,` で区切る */
const groupDigits = (value: number): string => value.toLocaleString("en-US");

/** 表の下に配置するページの操作（件数と範囲・前へ・`{今} / {全}`・次へ）の HTML を返却する。1 つのページに表が複数並ぶため、ランドマーク（`nav`）ではなく `role="group"` にする */
export const renderTablePager = ({
  page,
  pageSize,
  total,
}: TablePager): string => {
  const range = tablePageRange({ total, pageSize, page });
  const rangeText =
    total === 0
      ? "0 件"
      : `${groupDigits(total)} 件中 ${groupDigits(range.first)}〜${groupDigits(range.last)} 件`;
  const current = groupDigits(range.page);
  const pages = groupDigits(range.pages);
  const prev = `<button class="mdmark-table-pager-button" type="button" data-action="prev" aria-disabled="${String(range.page <= 1)}">${iconSvg("chevron-left")}<span class="mdmark-table-pager-label">前へ</span><span class="mdmark-table-pager-tip" aria-hidden="true">前へ</span></button>`;
  const next = `<button class="mdmark-table-pager-button" type="button" data-action="next" aria-disabled="${String(range.page >= range.pages)}"><span class="mdmark-table-pager-label">次へ</span><span class="mdmark-table-pager-tip" aria-hidden="true">次へ</span>${iconSvg("chevron-right")}</button>`;
  const position = `<span class="mdmark-table-pager-page"><span aria-hidden="true">${current} / ${pages}</span><span class="mdmark-visually-hidden">${pages} ページ中 ${current} ページ目</span></span>`;
  return `<div class="mdmark-table-pager" role="group" aria-label="表のページ" data-page="${String(range.page)}" data-page-size="${String(pageSize)}"><p class="mdmark-table-pager-range" aria-live="polite">${rangeText}</p><div class="mdmark-table-pager-nav">${prev}${position}${next}</div></div>`;
};

/** 表の下の左端に配置する `行追加` のボタンの HTML を返却する */
export const renderAddRow = (): string => {
  return `<div class="mdmark-table-add"><button class="mdmark-table-add-button" type="button">${iconSvg("plus")}行追加</button></div>`;
};

/** 編集中のセルの入力欄の名前（`{列名}（{行の番号} 行目）を編集する`） */
export const cellEditorLabel = ({
  column,
  rowNumber,
}: {
  column: string;
  rowNumber: number;
}): string => {
  return `${column}（${String(rowNumber)} 行目）を編集する`;
};

/** セルの文字が真偽値か */
export const isCheckValue = (text: string): text is "true" | "false" => {
  return text === "true" || text === "false";
};

/** 列と行から表の HTML を作るときに繰り返し引く値 */
type BodyContext = PinState &
  ColumnState & {
    options: TableOptions;
    /** 要素の id の頭 */
    id: string;
    /** 列の見出しの HTML */
    columns: string[];
    /** 行ごとのセルの HTML */
    rows: string[][];
    /** 絞り込みを付ける列 */
    filters: TableFilter[];
    /** 適用している絞り込み */
    values: FilterValue[];
    /** 行の見出しにする列の数 */
    rowHeader: number;
    /** 画面に出る列名 */
    labels: string[];
    /** 同じ値を結合する列 */
    mergeColumns: number[];
    /** 表のメニューのボタンの余白を取る列（最も右の見えている列。ボタンが無いか、ボタンの場所を取る表では `undefined`） */
    menuColumn?: number | undefined;
    /** 行を押せない表で `tabindex="0"` にするセル（編集できるセルを表示していなければ `undefined`） */
    focusCell?: { row: number; column: number } | undefined;
  };

/** ピン止めの状態 */
type PinState = {
  /** ピン止めの動き */
  pinMode: TablePinMode;
  /** 選んだ列 */
  pinned: Set<number>;
  /** 選んだ列のうち、表の見えている幅に収まらず留めない列 */
  unpinned: Set<number>;
  /** 境の線を引く列（左端から続けて留めた列の最も右の列。無ければ -1） */
  pinnedEdge: number;
  /** 選んだ列の最も右の列（無ければ -1） */
  pinnedLast: number;
};

/** 列ごとの表示の状態 */
type ColumnState = {
  /** 隠している列 */
  hidden: Set<number>;
  /** 狭い幅で隠している列 */
  narrowHidden: Set<number>;
  /** 本文のセルを上揃えにする列 */
  valignTop: Set<number>;
  /** 真偽値の列 */
  checkColumns: Set<number>;
  /** 広く取る列 */
  wideColumns: Set<number>;
  /** 列の幅を変えた列の幅 */
  widthOf: Map<number, number>;
  /** 中身に合わせた列の幅 */
  autoWidthOf: Map<number, number>;
  /** 1 列の幅の上限を超えるため、セルの中で折り返す列の位置 */
  cappedColumns: Set<number>;
  /** 印刷の表の組みに必要な幅（px。測っていなければ `undefined`） */
  printWidth: number | undefined;
  /** 印刷で折り返す列 */
  printBreakColumns: Set<number>;
  /** 印刷の「列名: 値」の並びで行の幅いっぱいに広げる長文の列 */
  printLongColumns: Set<number>;
};

/** 表示している列の位置（表示の順） */
const shownColumnsOf = ({
  options,
  columns,
  hidden,
  narrowHidden,
}: BodyContext): number[] =>
  (options.order ?? columns.map((...[, index]) => index)).filter(
    (column) => !hidden.has(column) && !narrowHidden.has(column),
  );

/** 列と行から表の HTML を作る（Storybook 用。操作を付けた後の外観になる） */
const renderTableBody = ({
  options,
  id,
}: {
  options: TableOptions;
  id: string;
}): string => {
  const context = bodyContextOf({ options, id });
  const { columns, rows, hidden } = context;
  const menuParts = (shown: number) =>
    renderTableMenu(tableMenuOptionsOf({ context, shown }));
  if (menuParts(rows.length).button !== "" && !takesMenuSpace(options)) {
    context.menuColumn = lastShownColumn({
      order: options.order ?? columns.map((...[, index]) => index),
      hidden: new Set([...hidden, ...context.narrowHidden]),
    });
  }
  const drawers: string[] = [];
  /** 列の見出しのセル（ボタンを付けるときは、ドロワーを `drawers` に足す） */
  const headCell = ({
    column,
    index,
  }: {
    column: string;
    index: number;
  }): string => {
    const cell = renderHeadCell({ context, cell: { column, index } });
    drawers.push(cell.drawer);
    return cell.html;
  };
  const head = options.headRows
    ? renderHeadRows({
        headRows: options.headRows,
        columns,
        hidden: new Set([
          ...(options.hiddenColumns ?? []),
          ...(options.narrowHidden ?? []),
        ]),
        headCell,
      })
    : `<tr>${columns.map((...[column, index]) => headCell({ column, index })).join("")}</tr>`;
  const order = sortedIndexes(options);
  const shownOrder = order.filter((rowIndex) =>
    rowMatches({ context, row: rows[rowIndex] ?? [], rowIndex }),
  );
  const shownRows = shownOrder.map((rowIndex) => rows[rowIndex] ?? []);
  const spanOf = mergeSpanOf({ context, shownOrder });
  context.focusCell = focusCellOf({
    options,
    shown: { rows: shownOrder, columns: shownColumnsOf(context) },
  });
  const body = order
    .map((rowIndex) => renderBodyRow({ context, place: { rowIndex, spanOf } }))
    .join("");
  const empty = `<tr class="mdmark-table-empty"${shownRows.length > 0 ? " hidden" : ""}><td colspan="${String(columns.length - hidden.size)}">一致する行がありません</td></tr>`;
  const footer = renderBodyFooter({ context, shownRows });
  const { button, menus } = menuParts(shownRows.length);
  const panel = options.copyFallback
    ? renderCopyPanel({ id: `${id}-panel`, ...options.copyFallback })
    : "";
  const tableHtml = `<table tabindex="0" aria-label="表"${gridRoleAttribute(options)}${autoWidthAttribute(context.autoWidthOf)}${printWidthAttribute(context.printWidth)}><thead>${head}</thead><tbody>${body}${empty}</tbody>${footer}</table>`;
  return `${panel}<div ${scrollerAttributes(context.printWidth)}>${options.order ? reorderCellsHtml({ html: tableHtml, order: options.order }) : tableHtml}</div>${button}${addRowArea(options)}${menus}${drawers.join("")}`;
};

/** 列の順 `order` のうち、隠していない最も右の列（無ければ `undefined`） */
const lastShownColumn = ({
  order,
  hidden,
}: {
  order: number[];
  hidden: Set<number>;
}): number | undefined => {
  return order.filter((column) => !hidden.has(column)).at(-1);
};

/** 列と行から表の HTML を作るときに繰り返し引く値を返却する */
const bodyContextOf = ({
  options,
  id,
}: {
  options: TableOptions;
  id: string;
}): BodyContext => {
  const columns = options.columns ?? [];
  return {
    ...pinStateOf(options),
    ...columnStateOf(options),
    options,
    id,
    columns,
    rows: options.rows ?? [],
    filters: options.filters ?? [],
    values: options.filterValues ?? [],
    rowHeader: options.rowHeader ?? 0,
    labels: columns.map(plainText),
    mergeColumns: options.mergeColumns ?? [],
  };
};

/** ピン止めの状態を返却する。表が見えている幅に収まるときは、どの列も選ばない */
const pinStateOf = ({
  overflow,
  pinned: pinnedOption,
  rowHeader,
  unpinned: unpinnedOption,
  pinMode,
}: TableOptions): PinState => {
  const pinned = new Set(
    overflow
      ? (pinnedOption ??
          Array.from({ length: rowHeader ?? 0 }, (...[, index]) => index))
      : [],
  );
  const unpinned = new Set(overflow ? (unpinnedOption ?? []) : []);
  // 境の線は、左端から続けて留めた列の最も右の列に引く（描いた直後のスクロールの位置での見え方）
  let pinnedEdge = -1;
  while (pinned.has(pinnedEdge + 1) && !unpinned.has(pinnedEdge + 1)) {
    pinnedEdge += 1;
  }
  return {
    pinMode: pinMode ?? DEFAULT_TABLE_PIN_MODE,
    pinned,
    unpinned,
    pinnedEdge,
    pinnedLast: Math.max(-1, ...pinned),
  };
};

/** 列の位置の集まり（指定が無ければ空） */
const columnSet = (columns: number[] | undefined): Set<number> =>
  new Set(columns ?? []);

/** 列ごとの表示の状態を返却する */
const columnStateOf = ({
  features,
  hiddenColumns,
  hide,
  narrowHidden,
  valignTop,
  check,
  wide,
  widths,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  long,
}: TableOptions): ColumnState => {
  return {
    hidden: new Set(
      features.includes("columns") ? (hiddenColumns ?? hide ?? []) : [],
    ),
    narrowHidden: columnSet(narrowHidden),
    valignTop: columnSet(valignTop),
    checkColumns: columnSet(check),
    wideColumns: columnSet(wide),
    widthOf: new Map((widths ?? []).map((item) => [item.column, item.width])),
    autoWidthOf: new Map(
      (autoWidths ?? []).map((item) => [item.column, item.width]),
    ),
    cappedColumns: columnSet(capped),
    printWidth,
    printBreakColumns: columnSet(
      printWidth === undefined ? undefined : printBreak,
    ),
    printLongColumns: columnSet(printWidth === undefined ? undefined : long),
  };
};

/** 最下段の見出しのセルの列のキーの属性（列のキーが無ければ空） */
const columnKeyAttribute = ({
  options,
  column,
}: {
  options: TableOptions;
  column: number;
}): string => {
  const key = options.columnKeys?.[column];
  return key === undefined ? "" : ` data-column-key="${escapeHtml(key)}"`;
};

/** 本文の行の行のキー・押せる行・行の class・選択中の属性 */
const rowKeyAttributes = ({
  options,
  rowIndex,
}: {
  options: TableOptions;
  rowIndex: number;
}): string => {
  const key = options.rowKeys?.[rowIndex];
  const pressable = key !== undefined && options.pressable === true;
  const keyAttribute =
    key === undefined ? "" : ` data-key="${escapeHtml(key)}"`;
  const tabindex = pressable
    ? ` tabindex="${String(rowIndex === (options.focusRow ?? 0) ? 0 : -1)}"`
    : "";
  const selected =
    options.selectedRow === rowIndex ? ' aria-selected="true"' : "";
  return `${keyAttribute}${rowClassAttribute({ options, rowIndex, pressable })}${tabindex}${selected}`;
};

/** 本文の行の class 属性（押せる行の class と利用側の class。どちらも無ければ空） */
const rowClassAttribute = ({
  options,
  rowIndex,
  pressable,
}: {
  options: TableOptions;
  rowIndex: number;
  pressable: boolean;
}): string => {
  const classes = [
    ...(pressable ? ["mdmark-row-pressable"] : []),
    ...(options.rowClasses?.[rowIndex] ?? "").split(/\s+/).filter(Boolean),
  ];
  return classes.length > 0 ? ` class="${escapeHtml(classes.join(" "))}"` : "";
};

/** セルに付ける利用側の class */
const cellExtraClasses = ({
  options,
  cell,
}: {
  options: TableOptions;
  cell: { rowIndex: number | undefined; column: number };
}): string[] => {
  return (options.cellClasses ?? [])
    .filter((item) => item.row === cell.rowIndex && item.column === cell.column)
    .flatMap((item) => item.className.split(/\s+/).filter(Boolean));
};

/** 編集できる列のセルのクラス（編集できない行のセルは付けない） */
const editableClasses = ({
  options,
  cell,
}: {
  options: TableOptions;
  cell: { column: number; editing: boolean; rowIndex?: number | undefined };
}): string[] => {
  const { column, editing, rowIndex } = cell;
  if (
    !(options.editable ?? []).includes(column) ||
    (rowIndex !== undefined && (options.lockedRows ?? []).includes(rowIndex))
  ) {
    return [];
  }
  return editing
    ? ["mdmark-cell-editable", "mdmark-cell-editing"]
    : ["mdmark-cell-editable"];
};

/** 行を押せず、編集できる列を持つ表か（編集できるセルをフォーカスの対象にする） */
const hasCellFocus = ({ pressable, editable }: TableOptions): boolean =>
  pressable !== true && (editable ?? []).length > 0;

/** 編集できるセルをフォーカスの対象にする表の役割の属性（ほかの表は空） */
const gridRoleAttribute = (options: TableOptions): string =>
  hasCellFocus(options) ? ' role="grid"' : "";

/** 行を押せない表で `tabindex="0"` にするセル（指定が無ければ、表示している最初の編集できるセル） */
const focusCellOf = ({
  options,
  shown,
}: {
  options: TableOptions;
  /** 表示している行と列の位置（表示の順） */
  shown: { rows: number[]; columns: number[] };
}): { row: number; column: number } | undefined => {
  if (options.focusCell || !hasCellFocus(options)) {
    return options.focusCell;
  }
  const row = shown.rows.find(
    (index) => !(options.lockedRows ?? []).includes(index),
  );
  const column = shown.columns.find((index) =>
    (options.editable ?? []).includes(index),
  );
  return row === undefined || column === undefined
    ? undefined
    : { row, column };
};

/** 行を押せない表の本文のセルの、編集できるセルの `tabindex` か編集できないセルの `aria-readonly` の属性（ほかの表は空） */
const cellFocusAttribute = ({
  options,
  focusCell,
  cell,
}: {
  options: TableOptions;
  focusCell: { row: number; column: number } | undefined;
  cell: { rowIndex: number | undefined; column: number };
}): string => {
  if (!hasCellFocus(options)) {
    return "";
  }
  if (
    editableClasses({ options, cell: { ...cell, editing: false } }).length === 0
  ) {
    return ' aria-readonly="true"';
  }
  const focusable =
    focusCell?.row === cell.rowIndex && focusCell?.column === cell.column;
  return ` tabindex="${focusable ? "0" : "-1"}"`;
};

/** 編集しているセルなら入力欄の文字（編集していなければ `undefined`） */
const editingValue = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: { index: number; rowIndex?: number };
}): string | undefined => {
  const editing = context.options.editing;
  return editing &&
    editing.row === cell.rowIndex &&
    editing.column === cell.index
    ? editing.value
    : undefined;
};

/** 上揃えの列の本文のセル（行見出しを除く）のクラス */
const valignClasses = ({
  context,
  column,
}: {
  context: BodyContext;
  column: number;
}): string[] => {
  return column >= context.rowHeader && context.valignTop.has(column)
    ? ["mdmark-cell-top"]
    : [];
};

/** 列が留まっているか（選んだ列のうち、留めない列を除く） */
const isStuck = ({
  context,
  column,
}: {
  context: BodyContext;
  column: number;
}): boolean => {
  return context.pinned.has(column) && !context.unpinned.has(column);
};

/** 列の `hidden` の属性（隠している列だけ） */
const hiddenAttribute = ({
  context,
  column,
}: {
  context: BodyContext;
  column: number;
}): string => {
  return context.hidden.has(column) ? " hidden" : "";
};

/** 強調する列の色 */
const highlightOf = ({
  options,
  column,
}: {
  options: TableOptions;
  column: number;
}): ColorName | undefined => {
  return options.highlight?.find((item) => item.column === column)?.color;
};

/** ピン止めした列のクラス */
const pinnedClasses = ({
  context,
  column,
}: {
  context: BodyContext;
  column: number;
}): string[] => {
  if (!isStuck({ context, column })) {
    return [];
  }
  return column === context.pinnedEdge
    ? ["is-pinned-col", "is-pinned-edge"]
    : ["is-pinned-col"];
};

/** 印刷で折り返す列・長文の列のセルの class */
const printClasses = ({
  context,
  column,
}: {
  context: BodyContext;
  column: number;
}): string[] => {
  return [
    ...(context.printBreakColumns.has(column) ? ["is-print-break"] : []),
    ...(context.printLongColumns.has(column) ? ["is-print-long"] : []),
  ];
};

/** セルの class 属性（ピン止めした列・強調する列・広く取る列・真偽値の列・`extra`）と色 */
const cellClass = ({
  context,
  column,
  extra = [],
}: {
  context: BodyContext;
  column: number;
  extra?: string[];
}): string => {
  const color = highlightOf({ options: context.options, column });
  const names = [
    ...pinnedClasses({ context, column }),
    ...(color ? ["mdmark-col-highlight"] : []),
    ...(context.wideColumns.has(column) ? ["mdmark-wide"] : []),
    ...(context.checkColumns.has(column) ? ["mdmark-align-center"] : []),
    ...(context.widthOf.has(column) ? ["is-resized"] : []),
    ...(context.cappedColumns.has(column) ? ["is-capped"] : []),
    ...(context.narrowHidden.has(column) ? ["is-narrow-hidden"] : []),
    ...printClasses({ context, column }),
    ...extra,
  ];
  const colorAttribute = color ? ` data-color="${color}"` : "";
  return `${names.length > 0 ? ` class="${names.join(" ")}"` : ""}${colorAttribute}`;
};

/** 列の見出しにボタンを付ける機能 */
const HEAD_TOOL_FEATURES = ["sort", "filter", "pin", "resize"];

/** 列の見出しのセル（ボタンを付けるときはボタン）と、その列の絞り込みのドロワーの HTML を返却する */
const renderHeadCell = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: { column: string; index: number };
}): { html: string; drawer: string } => {
  const { options } = context;
  const { column, index } = cell;
  const tools = renderTableTools(headToolsOptions({ context, cell }));
  const sorted =
    options.sort?.column === index
      ? ` aria-sort="${options.sort.direction}"`
      : "";
  const header = HEAD_TOOL_FEATURES.some((feature) =>
    options.features.includes(feature),
  )
    ? tools.header
    : escapeHtml(plainText(column));
  const resizedHeader =
    options.resizing === index
      ? header.replace(
          'class="mdmark-col-resize"',
          'class="mdmark-col-resize is-dragging"',
        )
      : header;
  return {
    html: `<th${cellClass({ context, column: index, extra: context.menuColumn === index ? ["mdmark-th-menu-space"] : [] })}${columnKeyAttribute({ options, column: index })}${headWidthStyle({ context, index })}${sorted}${hiddenAttribute({ context, column: index })}>${resizedHeader}</th>`,
    drawer: tools.drawer,
  };
};

/** 列の見出しのボタンとドロワーの引数を返却する */
const headToolsOptions = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: { column: string; index: number };
}): TableToolsOptions => {
  const { options, filters, values, rows } = context;
  const { column, index } = cell;
  const filter = filters.find((candidate) => candidate.column === index);
  const value = values.find((candidate) => candidate.column === index);
  return {
    id: context.id,
    column: index,
    label: plainText(column),
    features: options.features,
    sortable: !(options.noSort ?? []).includes(index),
    filter: filter && {
      kind: filter.kind,
      values: orderFilterCandidates({
        values: [
          ...new Set(
            rows.flatMap((...[row, rowIndex]) =>
              cellFilterValues({
                context,
                cell: { row, rowIndex, column: index },
              }),
            ),
          ),
        ],
        options: filter.options,
      }),
      match: (options.arrayColumns ?? []).includes(index)
        ? (filter.match ?? "any")
        : undefined,
    },
    active: isActive(value),
    open: options.openFilter === index,
    value,
    pinVisible: options.overflow === true,
    ...pinToolState({ context, index }),
    ...widthOption({ context, index }),
  };
};

/** つまみを描く時点の列の幅。指定した幅、無ければ自動で決めた幅 */
const widthOption = ({
  context,
  index,
}: {
  context: BodyContext;
  index: number;
}): { width?: number } => {
  const width = context.widthOf.get(index) ?? context.autoWidthOf.get(index);
  return width === undefined ? {} : { width };
};

/** 列の見出しのピン止めのボタンの状態を返却する。`through` は選んだ列の最も右の列のボタンだけを押した状態にする */
const pinToolState = ({
  context,
  index,
}: {
  context: BodyContext;
  index: number;
}): { pinPressed: boolean; pinUnpinned: boolean; pinMode: TablePinMode } => {
  const { pinMode, pinned, unpinned, pinnedLast } = context;
  if (pinMode === "each") {
    return {
      pinPressed: pinned.has(index),
      pinUnpinned: unpinned.has(index),
      pinMode,
    };
  }
  return {
    pinPressed: index === pinnedLast,
    pinUnpinned: index === pinnedLast && unpinned.size > 0,
    pinMode,
  };
};

/** 列の見出しの幅の style 属性（幅を変えた列は固定の幅、中身に合わせた列は合わせた幅） */
const headWidthStyle = ({
  context,
  index,
}: {
  context: BodyContext;
  index: number;
}): string => {
  const width = context.widthOf.get(index);
  const autoWidth = context.autoWidthOf.get(index);
  const declarations = [
    ...(width === undefined
      ? []
      : [
          "box-sizing:border-box",
          `width:${String(width)}px`,
          `min-width:${String(width)}px`,
          `--mdmark-column-min-width:${String(width)}px`,
        ]),
    ...(autoWidth === undefined || width !== undefined
      ? []
      : [`--mdmark-auto-width:${String(autoWidth)}px`]),
  ];
  return declarations.length === 0 ? "" : ` style="${declarations.join(";")}"`;
};

/** 行の値の配列の列のセルの値（`arrayValues` に無ければ `undefined`） */
const arrayValuesOf = ({
  options,
  place,
}: {
  options: TableOptions;
  place: { rowIndex: number; column: number };
}): readonly string[] | undefined => {
  return options.arrayValues?.[place.rowIndex]?.[place.column];
};

/** 候補を `options` にある値をその順で先に、無い値を列の並べ替えと同じ昇順で後ろに並べる（`options` に無ければそのまま） */
export const orderFilterCandidates = ({
  values,
  options,
}: {
  values: string[];
  options?: readonly string[] | undefined;
}): string[] => {
  if (!options) {
    return [...values];
  }
  const present = new Set(values);
  const listed = options.filter((value) => present.has(value));
  const known = new Set(options);
  const rest = values
    .filter((value) => !known.has(value))
    .sort((...[a, b]) => compareCells({ a, b }));
  return [...new Set(listed), ...rest];
};

/** セルの絞り込みの値（値の配列の列は `arrayValues` かチップごとの文字、ほかはセルの文字 1 つ） */
const cellFilterValues = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: { row: string[]; rowIndex: number; column: number };
}): string[] => {
  const { row, rowIndex, column } = cell;
  const html = row[column] ?? "";
  if (!(context.options.arrayColumns ?? []).includes(column)) {
    return [plainText(html)];
  }
  const values = arrayValuesOf({
    options: context.options,
    place: { rowIndex, column },
  });
  if (values) {
    return [...values];
  }
  return [
    ...html.matchAll(/<span class="mdmark-cell-chip">([\s\S]*?)<\/span>/g),
  ].map((match) => plainText(match[1] ?? ""));
};

/** 本文の行が絞り込みに合うか */
const rowMatches = ({
  context,
  row,
  rowIndex,
}: {
  context: BodyContext;
  row: string[];
  rowIndex: number;
}): boolean => {
  return context.values.every((value) => {
    const filter = context.filters.find((c) => c.column === value.column);
    if (!filter) {
      return true;
    }
    if ((context.options.arrayColumns ?? []).includes(value.column)) {
      return matchesArrayFilter({
        chips: cellFilterValues({
          context,
          cell: { row, rowIndex, column: value.column },
        }),
        value,
      });
    }
    return matchesFilter({
      cell: plainText(row[value.column] ?? ""),
      kind: filter.kind,
      value,
    });
  });
};

/** 値の配列の行が絞り込みに合うか（`all` は選んだ全ての値、`any` はどれかを持つ） */
export const matchesArrayFilter = ({
  chips,
  value,
}: {
  chips: string[];
  value: FilterValue;
}): boolean => {
  const selected = value.values ?? [];
  if (selected.length === 0) {
    return true;
  }
  return value.match === "all"
    ? selected.every((item) => chips.includes(item))
    : selected.some((item) => chips.includes(item));
};

/** 表示する行の結合する列の `rowspan` を、行の位置ごとに返却する */
const mergeSpanOf = ({
  context,
  shownOrder,
}: {
  context: BodyContext;
  shownOrder: number[];
}): Map<number, number[]> => {
  const { rows, mergeColumns } = context;
  const spans = mergeSpans({
    values: shownOrder.map((rowIndex) =>
      mergeColumns.map((column) => plainText(rows[rowIndex]?.[column] ?? "")),
    ),
    columns: mergeColumns,
  });
  return new Map(
    shownOrder.map((...[rowIndex, position]) => [
      rowIndex,
      spans[position] ?? [],
    ]),
  );
};

/** 行へのリンク（行の id・リンクの先の行か・URL をコピーした結果） */
type RowLink = {
  rowId: string | undefined;
  targeted: boolean;
  notice: "copied" | "failed" | undefined;
};

/** 行へのリンクを返却する（`rowlink` が無ければ行の id を持たない） */
const rowLinkOf = ({
  context,
  rowIndex,
}: {
  context: BodyContext;
  rowIndex: number;
}): RowLink => {
  const { options } = context;
  if (!options.features.includes("rowlink")) {
    return { rowId: undefined, targeted: false, notice: undefined };
  }
  const targeted = options.targetRow === rowIndex;
  return {
    rowId: options.rowIds?.[rowIndex],
    targeted,
    notice: targeted ? options.rowLinkNotice : undefined,
  };
};

/** 本文の行 1 つの HTML を返却する。絞り込みに合わない行は `hidden` にする */
const renderBodyRow = ({
  context,
  place,
}: {
  context: BodyContext;
  place: { rowIndex: number; spanOf: Map<number, number[]> };
}): string => {
  const { rowIndex, spanOf } = place;
  const row = context.rows[rowIndex] ?? [];
  const link = rowLinkOf({ context, rowIndex });
  const spans = spanOf.get(rowIndex);
  const cells = row
    .map((...[text, index]) =>
      renderBodyCell({ context, cell: { text, index, link, spans, rowIndex } }),
    )
    .join("");
  const hidden = rowMatches({ context, row, rowIndex }) ? "" : " hidden";
  return `<tr${rowAttributes({ context, row: { rowIndex, link } })}${hidden}>${cells}</tr>`;
};

/** 本文の行の id・リンクの先・色の属性を返却する */
const rowAttributes = ({
  context,
  row,
}: {
  context: BodyContext;
  row: { rowIndex: number; link: RowLink };
}): string => {
  const { rowId, targeted } = row.link;
  const idAttribute = rowId === undefined ? "" : ` id="${escapeHtml(rowId)}"`;
  const target = targeted ? " data-target" : "";
  const rowColor = context.options.rowColors?.[row.rowIndex];
  const colorAttribute = rowColor ? ` data-color="${rowColor}"` : "";
  return `${idAttribute}${target}${colorAttribute}${rowKeyAttributes({ options: context.options, rowIndex: row.rowIndex })}`;
};

/** 本文のセル 1 つの HTML を返却する */
const renderBodyCell = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: {
    text: string;
    index: number;
    link: RowLink;
    spans: number[] | undefined;
    rowIndex?: number;
  };
}): string => {
  const { index } = cell;
  const editing = editingValue({ context, cell });
  const { content, valueAttribute } =
    editing === undefined
      ? bodyCellContent({ context, cell })
      : {
          content: renderCellEditor({
            value: editing,
            label: cellEditorLabel({
              column: context.labels[index] ?? "",
              rowNumber: (context.options.editing?.row ?? 0) + 1,
            }),
            hintId: `${context.id}-cell-hint`,
          }),
          valueAttribute: "",
        };
  const { spanAttribute, mergedHidden, mergedClasses } = mergeAttributes({
    context,
    cell,
  });
  const classes = cellClass({
    context,
    column: index,
    extra: [
      ...(spanAttribute ? ["is-merged"] : []),
      ...mergedClasses,
      ...editableClasses({
        options: context.options,
        cell: {
          column: index,
          editing: editing !== undefined,
          rowIndex: cell.rowIndex,
        },
      }),
      ...cellExtraClasses({
        options: context.options,
        cell: {
          rowIndex: cell.rowIndex,
          column: index,
        },
      }),
      ...valignClasses({ context, column: index }),
    ],
  });
  const tag = index < context.rowHeader ? "th" : "td";
  const scope = tag === "th" ? ' scope="row"' : "";
  const values = arrayValuesAttribute({
    options: context.options,
    place: {
      rowIndex: cell.rowIndex,
      column: index,
    },
  });
  const focus = cellFocusAttribute({
    options: context.options,
    focusCell: context.focusCell,
    cell: { rowIndex: cell.rowIndex, column: index },
  });
  return `<${tag}${scope}${classes}${focus}${spanAttribute}${valueAttribute}${values} data-label="${escapeHtml(context.labels[index] ?? "")}"${hiddenAttribute({ context, column: index })}${mergedHidden}>${content}</${tag}>`;
};

/** 値の配列の列のセルの `data-values` の属性を返却する（`arrayValues` に無ければ空） */
const arrayValuesAttribute = ({
  options,
  place,
}: {
  options: TableOptions;
  place: { rowIndex: number | undefined; column: number };
}): string => {
  if (place.rowIndex === undefined) {
    return "";
  }
  const values = arrayValuesOf({
    options,
    place: {
      rowIndex: place.rowIndex,
      column: place.column,
    },
  });
  return values ? ` data-values="${escapeHtml(JSON.stringify(values))}"` : "";
};

/** 本文のセルの中身（真偽値の列は ✓、先頭のセルは行へのリンク）と値の属性を返却する */
const bodyCellContent = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: { text: string; index: number; link: RowLink };
}): { content: string; valueAttribute: string } => {
  const { text, index, link } = cell;
  const checkValue =
    context.checkColumns.has(index) && isCheckValue(text) ? text : undefined;
  const content = checkValue ? renderCheckCell(checkValue) : text;
  const valueAttribute = checkValue ? ` data-value="${checkValue}"` : "";
  if (index !== 0 || link.rowId === undefined) {
    return { content, valueAttribute };
  }
  return {
    content: renderRowLink({
      content,
      id: link.rowId,
      label: plainText(content),
      notice: link.notice,
    }),
    valueAttribute,
  };
};

/** 結合する列のセルの `rowspan` と、上のセルに結合されて隠すときの `hidden` の属性・印刷の class を返却する */
const mergeAttributes = ({
  context,
  cell,
}: {
  context: BodyContext;
  cell: { index: number; spans: number[] | undefined };
}): {
  spanAttribute: string;
  mergedHidden: string;
  mergedClasses: string[];
} => {
  const { index, spans } = cell;
  const merge = context.mergeColumns.indexOf(index);
  const span = merge >= 0 ? spans?.[merge] : undefined;
  const merged = span === 0 && !context.hidden.has(index);
  return {
    spanAttribute:
      span !== undefined && span > 1 ? ` rowspan="${String(span)}"` : "",
    mergedHidden: merged ? " hidden" : "",
    mergedClasses:
      merged && context.printWidth !== undefined ? ["is-print-merged"] : [],
  };
};

/** 集計する列と計算（`total` が無ければ空） */
const totalsOf = ({ features, totals }: TableOptions): TableTotal[] => {
  return features.includes("total") ? (totals ?? []) : [];
};

/** 集計の行の HTML を返却する（集計が無ければ空）。読めない値を含む列の集計は空にする */
const renderBodyFooter = ({
  context,
  shownRows,
}: {
  context: BodyContext;
  shownRows: string[][];
}): string => {
  const { options, rows, hidden, columns, labels } = context;
  const totals = totalsOf(options);
  if (totals.length === 0) {
    return "";
  }
  const unreadable = findUnreadableTotals({
    rows: rows.map((row) => row.map(plainText)),
    totals,
  });
  return renderTotalRows({
    columns: columns.length,
    totals: totals.map((total) => ({
      ...total,
      value: unreadable.some(
        (item) => item.column === total.column && item.calc === total.calc,
      )
        ? ""
        : computeTotal({
            cells: shownRows.map((row) => plainText(row[total.column] ?? "")),
            calc: total.calc,
          }),
    })),
    shown: options.shownTotals,
    hiddenColumns: [...hidden],
    narrowHidden: [...context.narrowHidden],
    labels,
  });
};

/** 表のメニューの引数を返却する */
const tableMenuOptionsOf = ({
  context,
  shown,
}: {
  context: BodyContext;
  shown: number;
}): TableMenuOptions => {
  const { options, id, rows, hidden, labels } = context;
  return {
    id,
    features: options.features,
    labels,
    shown,
    total: rows.length,
    hiddenColumns: [...hidden],
    narrowHidden: [...context.narrowHidden],
    openColumns: options.openColumns ?? false,
    copyState: options.copyState ?? "idle",
    totals: totalsOf(options).map((total) => total.calc),
    shownTotals: options.shownTotals,
    openTotals: options.openTotals ?? false,
    openCopy: options.openCopy ?? false,
    order: options.order,
    ...headGroupOptions(options),
    pinned: throughPinnedOf(options),
    dragging: options.dragging,
    openMenu: options.openMenu ?? false,
    raw: options.rawCsv !== undefined,
  };
};

/** 結合した見出しの範囲と見出しの文字（結合した見出しが無ければ指定しない） */
const headGroupOptions = ({
  headRows,
}: TableOptions): Pick<TableMenuOptions, "groups" | "groupLabels"> => {
  if (!headRows) {
    return { groups: undefined, groupLabels: undefined };
  }
  return {
    groups: headGroupsOf(headRows),
    groupLabels: headGroupLabelsOf(headRows),
  };
};

/** `through` で留めている列の数（それ以外は 0） */
const throughPinnedOf = ({ pinMode, pin }: TableOptions): number => {
  return pinMode === "through" && pin !== undefined ? Math.max(...pin) + 1 : 0;
};

/** 中身に合わせた列の幅の合計を、表の属性にして返却する（無ければ空） */
const autoWidthAttribute = (autoWidthOf: Map<number, number>): string => {
  if (autoWidthOf.size === 0) {
    return "";
  }
  const autoTotal = [...autoWidthOf.values()].reduce(
    (...[sum, width]) => sum + width,
    0,
  );
  return ` data-auto-width style="--mdmark-auto-table-width:${String(autoTotal)}px"`;
};

/** 表を包む要素の class と、印刷に必要な幅の変数を返却する */
const scrollerAttributes = (printWidth: number | undefined): string => {
  return printWidth === undefined
    ? 'class="mdmark-table-scroll"'
    : `class="mdmark-table-scroll is-print-container" style="--mdmark-print-width:${String(printWidth)}px"`;
};

/** 印刷に必要な幅を、表の属性にして返却する（測っていなければ空） */
const printWidthAttribute = (printWidth: number | undefined): string => {
  return printWidth === undefined
    ? ""
    : ` data-print-width="${String(printWidth)}"`;
};

/** 表の HTML の各行のセルを、列の順 `order` にもう一度並べる（セルの数が列の数と同じ行だけ） */
const reorderCellsHtml = ({
  html,
  order,
}: {
  html: string;
  order: number[];
}): string => {
  return html.replace(
    /(<tr\b[^>]*>)([\s\S]*?)(<\/tr>)/g,
    (...[whole, ...groups]: [whole: string, ...groups: string[]]) => {
      const [open = "", inner = "", close = ""] = groups;
      const cells = inner.match(/<t([hd])\b[\s\S]*?<\/t\1>/g) ?? [];
      if (cells.length !== order.length) {
        return whole;
      }
      return `${open}${order.map((column) => cells[column] ?? "").join("")}${close}`;
    },
  );
};

/** 多段の見出しから、最下段の列ごとに、その列を覆う上の行の結合した見出しの `{行}:{位置}` を返却する */
const headGroupsOf = (
  headRows: TableHeadCell[][],
): Array<string | undefined> => {
  const bottom = headRows.length - 1;
  const columns = Math.max(
    ...headRows.flatMap((row) =>
      row.map((cell) => cell.column + (cell.colspan ?? 1)),
    ),
  );
  return Array.from({ length: columns }, (...[, column]) => {
    for (let row = bottom - 1; row >= 0; row -= 1) {
      const cell = headRows[row]?.find(
        (candidate) =>
          (candidate.colspan ?? 1) > 1 &&
          candidate.column <= column &&
          column < candidate.column + (candidate.colspan ?? 1) &&
          row + (candidate.rowspan ?? 1) - 1 < bottom,
      );
      if (cell) {
        return `${String(row)}:${String(cell.column)}`;
      }
    }
    return undefined;
  });
};

/** 多段の見出しの結合した見出しの `{行}:{位置}` から、見出しの文字を参照する表を返却する */
const headGroupLabelsOf = (
  headRows: TableHeadCell[][],
): Record<string, string> => {
  const labels: Record<string, string> = {};
  headRows.forEach((...[row, index]) => {
    for (const cell of row) {
      if ((cell.colspan ?? 1) > 1) {
        labels[`${String(index)}:${String(cell.column)}`] = plainText(
          cell.html,
        );
      }
    }
  });
  return labels;
};

/** 階層の表を描くときに繰り返し引く値 */
type TreeContext = {
  options: TableOptions;
  /** 行ごとのセルの HTML */
  rows: string[][];
  /** キーの列 */
  tree: number;
  /** 必須の列 */
  required: number | undefined;
  /** 行ごとの描き方 */
  plans: TreeRowPlan[];
  /** 畳んだ行のパス */
  collapsed: Set<string>;
  /** 絞り込みの語（小文字） */
  word: string;
  /** 選んだ行のパス */
  selected: string | undefined;
  /** 選んだ行の描き方 */
  selectedPlan: TreeRowPlan | undefined;
  /** 絞り込みの語を名前に含む行のパス */
  hits: Set<string>;
  /** 絞り込みで残す行のパス（含む行とその祖先） */
  keep: Set<string>;
  /** 出す列（必須の列を除く） */
  shownColumns: number[];
};

/** パスの祖先のパス */
const treeAncestorsOf = (path: string): string[] => {
  return splitKeyPath(path).parents;
};

/** 階層の表のストーリーの HTML（表・見本の表示を切り替えるボタン・見本）を返却する */
const renderTreeTable = ({
  options,
  id,
}: {
  options: TableOptions;
  id: string;
}): string => {
  const context = treeContextOf(options);
  const { plans, tree } = context;
  const columns = options.columns ?? [];
  const head = context.shownColumns
    .map((column) => `<th>${columns[column] ?? ""}</th>`)
    .join("");
  const rendered = plans.map((plan) => renderTreeRow({ context, plan }));
  const body = rendered.map((row) => row.html).join("");
  const shown = rendered.filter((row) => row.counted).length;
  const counted = plans.filter((plan) => !plan.virtual).length;
  const { button, menus } = renderTableMenu({
    id,
    features: options.features.filter((feature) => feature === "count"),
    labels: context.shownColumns.map((column) =>
      plainText(columns[column] ?? ""),
    ),
    shown,
    total: counted,
    hiddenColumns: [],
    openMenu: options.openMenu ?? false,
  });
  const reserved = button !== "" && takesMenuSpace(options);
  const spacedHead =
    button === "" || reserved
      ? head
      : head.replace(
          /<th>(?![\s\S]*<th>)/,
          '<th class="mdmark-th-menu-space">',
        );
  const table = `<div class="mdmark-table" data-kind="${options.kind ?? "default"}" data-features="${options.features.join(" ")}" data-tree="${String(tree)}"${reserved ? " data-menu-space" : ""}><div class="mdmark-table-scroll"><table tabindex="0" aria-label="表"><thead><tr>${spacedHead}</tr></thead><tbody>${body}</tbody></table></div>${button}${menus}</div>`;
  const example = options.example;
  if (!example) {
    return table;
  }
  return renderTreeExample({ example, id, table, selected: context.selected });
};

/** 階層の表を描くときに繰り返し引く値を返却する */
const treeContextOf = ({
  columns: columnsOption,
  rows: rowsOption,
  tree: treeOption,
  treeRequired,
  treeFilter,
  collapsedPaths,
  selectedPath,
  kind,
  features,
  filters,
  collapse,
  title,
  rowCount,
  sort,
  overflow,
  menuSpace,
  pinned,
  unpinned,
  pinMode,
  openFilter,
  filterValues,
  hide,
  hiddenColumns,
  openColumns,
  openMenu,
  totals,
  copyState,
  rowIds,
  targetRow,
  shownTotals,
  openTotals,
  openCopy,
  copyFallback,
  rowLinkNotice,
  long,
  noSort,
  sortOrder,
  narrowHide,
  narrowHidden,
  valignTop,
  widthRanges,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  body,
  id,
  highlight,
  rowColors,
  pin,
  unpin,
  widths,
  resizing,
  wide,
  check,
  order,
  dragging,
  treeType,
  treeDefault,
  example,
  headRows,
  rowHeader,
  mergeColumns,
  rawCsv,
  rawShown,
  columnKeys,
  rowKeys,
  pressable,
  focusRow,
  focusCell,
  editable,
  editing,
  addRow,
  rowClasses,
  cellClasses,
  lockedRows,
  selectedRow,
  addInput,
  arrayColumns,
  arrayValues,
}: TableOptions): TreeContext => {
  const columns = columnsOption ?? [];
  const rows = rowsOption ?? [];
  const tree = treeOption ?? 0;
  const required = treeRequired;
  const plans = planTreeRows(rows.map((row) => plainText(row[tree] ?? "")));
  const word = (treeFilter ?? "").trim().toLowerCase();
  const hits = treeHits({ plans, word });
  return {
    options: {
      columns: columnsOption,
      rows: rowsOption,
      tree: treeOption,
      treeRequired,
      treeFilter,
      collapsedPaths,
      selectedPath,
      kind,
      features,
      filters,
      collapse,
      title,
      rowCount,
      sort,
      overflow,
      menuSpace,
      pinned,
      unpinned,
      pinMode,
      openFilter,
      filterValues,
      hide,
      hiddenColumns,
      openColumns,
      openMenu,
      totals,
      copyState,
      rowIds,
      targetRow,
      shownTotals,
      openTotals,
      openCopy,
      copyFallback,
      rowLinkNotice,
      long,
      noSort,
      sortOrder,
      narrowHide,
      narrowHidden,
      valignTop,
      widthRanges,
      autoWidths,
      capped,
      printWidth,
      printBreak,
      body,
      id,
      highlight,
      rowColors,
      pin,
      unpin,
      widths,
      resizing,
      wide,
      check,
      order,
      dragging,
      treeType,
      treeDefault,
      example,
      headRows,
      rowHeader,
      mergeColumns,
      rawCsv,
      rawShown,
      columnKeys,
      rowKeys,
      pressable,
      focusRow,
      focusCell,
      editable,
      editing,
      addRow,
      rowClasses,
      cellClasses,
      lockedRows,
      selectedRow,
      addInput,
      arrayColumns,
      arrayValues,
    },
    rows,
    tree,
    required,
    plans,
    collapsed: new Set(collapsedPaths ?? []),
    word,
    selected: selectedPath,
    selectedPlan: plans.find((plan) => plan.path === selectedPath),
    hits,
    keep: new Set(
      [...hits].flatMap((path) => [path, ...treeAncestorsOf(path)]),
    ),
    shownColumns: columns.flatMap((...[, column]) =>
      column === required ? [] : [column],
    ),
  };
};

/** 絞り込みの語を名前に含む行のパスを返却する（語が空なら空） */
const treeHits = ({
  plans,
  word,
}: {
  plans: TreeRowPlan[];
  word: string;
}): Set<string> => {
  if (word === "") {
    return new Set();
  }
  return new Set(
    plans
      .filter((plan) => plan.name.toLowerCase().includes(word))
      .map((plan) => plan.path),
  );
};

/** パスが、選んだ行と同じ親を持つ行かその子孫か */
const inTreeScope = ({
  context,
  path,
}: {
  context: TreeContext;
  path: string;
}): boolean => {
  const { selectedPlan, plans } = context;
  if (!selectedPlan) {
    return false;
  }
  return plans.some(
    (plan) =>
      plan.parent === selectedPlan.parent &&
      (plan.path === path || path.startsWith(`${plan.path}.`)),
  );
};

/** 階層の表の行 1 つの HTML と、件数に数えるか（隠しておらず、仮の行でない）を返却する */
const renderTreeRow = ({
  context,
  plan,
}: {
  context: TreeContext;
  plan: TreeRowPlan;
}): { html: string; counted: boolean } => {
  const { rows, collapsed, word, keep, selected } = context;
  const row = plan.source === undefined ? undefined : rows[plan.source];
  const folded = treeAncestorsOf(plan.path).some((path) => collapsed.has(path));
  const hidden = word === "" ? folded : !keep.has(plan.path);
  const key = renderTreeRowKey({ context, item: { plan, row } });
  const cells = context.shownColumns
    .map((column) => renderTreeCell({ context, cell: { column, row, key } }))
    .join("");
  const classes = [
    "mdmark-tree-row",
    ...(plan.virtual ? ["is-virtual"] : []),
    ...(plan.hasChildren ? ["has-children"] : []),
  ].join(" ");
  return {
    html: `<tr class="${classes}" data-path="${escapeHtml(plan.path)}" data-parent="${escapeHtml(plan.parent)}" data-depth="${String(plan.depth)}" aria-selected="${String(plan.path === selected)}"${hidden ? " hidden" : ""}>${cells}</tr>`,
    counted: !hidden && !plan.virtual,
  };
};

/** 階層の表のキーのセルの中身（開閉のボタン・選んだ範囲の縦線・絞り込みの語の強調・パスのコピーのボタン）を返却する */
const renderTreeRowKey = ({
  context,
  item,
}: {
  context: TreeContext;
  item: { plan: TreeRowPlan; row: string[] | undefined };
}): string => {
  const { required, selectedPlan, hits, word, collapsed } = context;
  const { plan, row } = item;
  const isRequired =
    row !== undefined &&
    required !== undefined &&
    ["✓", "true"].includes(plainText(row[required] ?? "").trim());
  let key = renderTreeKeyCell({
    name: plan.name,
    depth: plan.depth,
    required: isRequired,
  });
  if (selectedPlan && inTreeScope({ context, path: plan.path })) {
    key = activateTreeGuide({ key, depth: selectedPlan.depth });
  }
  const tool = plan.hasChildren
    ? renderTreeTools({
        kind: "toggle",
        path: plan.path,
        expanded: !collapsed.has(plan.path),
      })
    : '<span class="mdmark-tree-spacer" aria-hidden="true"></span>';
  key = key.replace(
    '<span class="mdmark-tree-name"',
    `${tool}<span class="mdmark-tree-name"`,
  );
  if (hits.has(plan.path)) {
    key = markTreeHit({ key, word });
  }
  return key.replace(
    /<\/span>$/,
    `${renderTreeTools({ kind: "copy" })}</span>`,
  );
};

/** 深さ `depth` の縦線を、選んだ範囲の線にする */
const activateTreeGuide = ({
  key,
  depth,
}: {
  key: string;
  depth: number;
}): string => {
  let count = 0;
  return key.replace(/class="mdmark-tree-guide"/g, (match) => {
    count += 1;
    return count === depth ? 'class="mdmark-tree-guide is-active"' : match;
  });
};

/** キーの名前のうち、絞り込みの語に一致した部分を `mark` で囲む */
const markTreeHit = ({ key, word }: { key: string; word: string }): string => {
  return key.replace(
    /(<span class="mdmark-tree-name" tabindex="0">)([^<]*)(<\/span>)/,
    (...[, ...groups]: [_whole: string, ...groups: string[]]) => {
      const [open = "", text = "", close = ""] = groups;
      const at = text.toLowerCase().indexOf(word);
      return at < 0
        ? `${open}${text}${close}`
        : `${open}${text.slice(0, at)}<mark class="mdmark-tree-hit">${text.slice(at, at + word.length)}</mark>${text.slice(at + word.length)}${close}`;
    },
  );
};

/** 階層の表のセル 1 つ（キー・型・既定値・それ以外）の HTML を返却する */
const renderTreeCell = ({
  context,
  cell,
}: {
  context: TreeContext;
  cell: { column: number; row: string[] | undefined; key: string };
}): string => {
  const { column, row, key } = cell;
  const { options } = context;
  if (column === context.tree) {
    return `<td class="mdmark-tree-key">${key}</td>`;
  }
  const text = row?.[column] ?? "";
  if (column === options.treeType && text !== "") {
    return `<td>${renderTypeCell(plainText(text))}</td>`;
  }
  if (column === options.treeDefault && text !== "") {
    return `<td><span class="mdmark-tree-default">${text}</span></td>`;
  }
  return `<td>${row ? text : ""}</td>`;
};

/** 階層の表と見本（YAML のタブ）を並べた HTML を返却する */
const renderTreeExample = ({
  example,
  id,
  table,
  selected,
}: {
  example: NonNullable<TableOptions["example"]>;
  id: string;
  table: string;
  selected: string | undefined;
}): string => {
  const exampleId = `${id}-example`;
  const active = example.active ?? 0;
  const panels = example.tabs.map((...[tab, index]) => {
    const lines = (tab.lines ?? [])
      .map((line) => {
        const linked =
          index === active && line.path !== undefined && line.path === selected;
        const path = line.path ? ` data-path="${escapeHtml(line.path)}"` : "";
        return `<span class="mdmark-code-line mdmark-yaml-line${linked ? " is-linked" : ""}"${path}><span class="mdmark-code-text">${escapeHtml(line.text)}</span></span>`;
      })
      .join("\n");
    return `<div class="mdmark-code"><pre class="mdmark-code-lines"><code class="language-yaml">${lines}</code></pre></div>`;
  });
  const tabs = renderTabs({
    id: `${id}-tabs`,
    titles: example.tabs.map((tab) => escapeHtml(tab.name)),
    panels,
    selected: active,
  });
  const hidden = example.hidden === true;
  return `<div class="mdmark-tree-layout${hidden ? " is-example-hidden" : ""}"><div class="mdmark-tree-bar">${renderTreeTools({ kind: "example", expanded: !hidden, controls: exampleId })}</div>${table}<aside class="mdmark-tree-example" id="${exampleId}" aria-label="見本: ${escapeHtml(example.heading)}"${hidden ? " hidden" : ""}>${tabs}</aside></div>`;
};

/** 結合した見出しのセルの、またぐ列の属性。隠している列を除いた数を `colspan`、元の数を `data-colspan` にし、全て隠していれば `hidden` にする */
const groupHeadSpan = ({
  cell,
  hidden,
}: {
  cell: TableHeadCell;
  hidden: Set<number>;
}): string => {
  const span = cell.colspan ?? 1;
  if (span <= 1) {
    return "";
  }
  const shown = Array.from(
    { length: span },
    (...[, index]) => cell.column + index,
  ).filter((column) => !hidden.has(column)).length;
  if (shown === 0) {
    return ` colspan="${String(span)}" hidden`;
  }
  return shown === span
    ? ` colspan="${String(span)}"`
    : ` colspan="${String(shown)}" data-colspan="${String(span)}"`;
};

/** 多段の見出しの行を描く。`bottomHeadCells` で決めた列ごとの最下段のセルは `headCell` で、ほかのセルは文字だけで描く */
const renderHeadRows = ({
  headRows,
  columns,
  hidden,
  headCell,
}: {
  headRows: TableHeadCell[][];
  columns: string[];
  /** 隠している列の位置（狭い幅で隠している列を含む） */
  hidden: Set<number>;
  headCell: (args: { column: string; index: number }) => string;
}): string => {
  const bottom = bottomHeadCells(
    headRows.map((cells) =>
      cells.map((cell) => ({
        rowSpan: cell.rowspan ?? 1,
        colSpan: cell.colspan ?? 1,
      })),
    ),
  );
  return headRows
    .map((...[cells, row]) => {
      const html = cells
        .map((...[cell, index]) => {
          const column = bottom.findIndex(
            (item) => item?.row === row && item.cell === index,
          );
          const rowspan = cell.rowspan ?? 1;
          const colspan = cell.colspan ?? 1;
          const spans = `${rowspan > 1 ? ` rowspan="${String(rowspan)}"` : ""}${groupHeadSpan({ cell, hidden })}`;
          const scope = colspan > 1 ? "colgroup" : "col";
          if (column >= 0) {
            // 列のボタンを持つセルに、セルの結合の属性を追加する
            return headCell({
              column: columns[column] ?? cell.html,
              index: column,
            }).replace("<th", `<th${spans} scope="${scope}"`);
          }
          return `<th${spans} scope="${scope}">${escapeHtml(plainText(cell.html))}</th>`;
        })
        .join("");
      return `<tr>${html}</tr>`;
    })
    .join("");
};

/** 表を囲む HTML を返却する。`body` を指定すると囲みだけを作り、指定しなければ `columns`・`rows` から表を作る */
export const renderTable = ({
  tree,
  rows,
  id,
  kind: kindOption,
  rawCsv,
  features,
  columns,
  filters,
  collapse,
  title,
  rowCount,
  sort,
  overflow,
  menuSpace,
  pinned,
  unpinned,
  pinMode,
  openFilter,
  filterValues,
  hide,
  hiddenColumns,
  openColumns,
  openMenu,
  totals,
  copyState,
  rowIds,
  targetRow,
  shownTotals,
  openTotals,
  openCopy,
  copyFallback,
  rowLinkNotice,
  long,
  noSort,
  sortOrder,
  narrowHide,
  narrowHidden,
  valignTop,
  widthRanges,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  body,
  highlight,
  rowColors,
  pin,
  unpin,
  widths,
  resizing,
  wide,
  check,
  order,
  dragging,
  treeType,
  treeRequired,
  treeDefault,
  collapsedPaths,
  treeFilter,
  selectedPath,
  example,
  headRows,
  rowHeader,
  mergeColumns,
  rawShown,
  columnKeys,
  rowKeys,
  pressable,
  focusRow,
  focusCell,
  editable,
  editing,
  addRow,
  rowClasses,
  cellClasses,
  lockedRows,
  selectedRow,
  addInput,
  arrayColumns,
  arrayValues,
  pager,
}: TableOptions): string => {
  if (tree !== undefined && rows !== undefined) {
    return renderTreeTable({
      options: {
        tree,
        rows,
        id,
        kind: kindOption,
        rawCsv,
        features,
        columns,
        filters,
        collapse,
        title,
        rowCount,
        sort,
        overflow,
        menuSpace,
        pinned,
        unpinned,
        pinMode,
        openFilter,
        filterValues,
        hide,
        hiddenColumns,
        openColumns,
        openMenu,
        totals,
        copyState,
        rowIds,
        targetRow,
        shownTotals,
        openTotals,
        openCopy,
        copyFallback,
        rowLinkNotice,
        long,
        noSort,
        sortOrder,
        narrowHide,
        narrowHidden,
        valignTop,
        widthRanges,
        autoWidths,
        capped,
        printWidth,
        printBreak,
        body,
        highlight,
        rowColors,
        pin,
        unpin,
        widths,
        resizing,
        wide,
        check,
        order,
        dragging,
        treeType,
        treeRequired,
        treeDefault,
        collapsedPaths,
        treeFilter,
        selectedPath,
        example,
        headRows,
        rowHeader,
        mergeColumns,
        rawShown,
        columnKeys,
        rowKeys,
        pressable,
        focusRow,
        focusCell,
        editable,
        editing,
        addRow,
        rowClasses,
        cellClasses,
        lockedRows,
        selectedRow,
        addInput,
        arrayColumns,
        arrayValues,
      },
      id: id ?? "mdmark-table",
    });
  }
  const kind = kindOption ?? "default";
  const attributes = `${featureAttributes({ tree, rows, id, kind: kindOption, rawCsv, features, columns, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, valignTop, widthRanges, autoWidths, capped, printWidth, printBreak, body, highlight, rowColors, pin, unpin, widths, resizing, wide, check, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues })}${columnAttributes({ tree, rows, id, kind: kindOption, rawCsv, features, columns, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, valignTop, widthRanges, autoWidths, capped, printWidth, printBreak, body, highlight, rowColors, pin, unpin, widths, resizing, wide, check, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues })}`;
  const inner = wrapCollapse({
    options: {
      tree,
      rows,
      id,
      kind: kindOption,
      rawCsv,
      features,
      columns,
      filters,
      collapse,
      title,
      rowCount,
      sort,
      overflow,
      menuSpace,
      pinned,
      unpinned,
      pinMode,
      openFilter,
      filterValues,
      hide,
      hiddenColumns,
      openColumns,
      openMenu,
      totals,
      copyState,
      rowIds,
      targetRow,
      shownTotals,
      openTotals,
      openCopy,
      copyFallback,
      rowLinkNotice,
      long,
      noSort,
      sortOrder,
      narrowHide,
      narrowHidden,
      valignTop,
      widthRanges,
      autoWidths,
      capped,
      printWidth,
      printBreak,
      body,
      highlight,
      rowColors,
      pin,
      unpin,
      widths,
      resizing,
      wide,
      check,
      order,
      dragging,
      treeType,
      treeRequired,
      treeDefault,
      collapsedPaths,
      treeFilter,
      selectedPath,
      example,
      headRows,
      rowHeader,
      mergeColumns,
      rawShown,
      columnKeys,
      rowKeys,
      pressable,
      focusRow,
      focusCell,
      editable,
      editing,
      addRow,
      rowClasses,
      cellClasses,
      lockedRows,
      selectedRow,
      addInput,
      arrayColumns,
      arrayValues,
    },
    content: tableContent({
      tree,
      rows,
      id,
      kind: kindOption,
      rawCsv,
      features,
      columns,
      filters,
      collapse,
      title,
      rowCount,
      sort,
      overflow,
      menuSpace,
      pinned,
      unpinned,
      pinMode,
      openFilter,
      filterValues,
      hide,
      hiddenColumns,
      openColumns,
      openMenu,
      totals,
      copyState,
      rowIds,
      targetRow,
      shownTotals,
      openTotals,
      openCopy,
      copyFallback,
      rowLinkNotice,
      long,
      noSort,
      sortOrder,
      narrowHide,
      narrowHidden,
      valignTop,
      widthRanges,
      autoWidths,
      capped,
      printWidth,
      printBreak,
      body,
      highlight,
      rowColors,
      pin,
      unpin,
      widths,
      resizing,
      wide,
      check,
      order,
      dragging,
      treeType,
      treeRequired,
      treeDefault,
      collapsedPaths,
      treeFilter,
      selectedPath,
      example,
      headRows,
      rowHeader,
      mergeColumns,
      rawShown,
      columnKeys,
      rowKeys,
      pressable,
      focusRow,
      focusCell,
      editable,
      editing,
      addRow,
      rowClasses,
      cellClasses,
      lockedRows,
      selectedRow,
      addInput,
      arrayColumns,
      arrayValues,
      pager,
    }),
  });
  if (rawCsv === undefined) {
    return `<div class="mdmark-table" data-kind="${kind}" data-features="${features.join(" ")}"${attributes}>${inner}</div>`;
  }
  return renderCsvTable({
    options: {
      tree,
      rows,
      id,
      kind: kindOption,
      rawCsv,
      features,
      columns,
      filters,
      collapse,
      title,
      rowCount,
      sort,
      overflow,
      menuSpace,
      pinned,
      unpinned,
      pinMode,
      openFilter,
      filterValues,
      hide,
      hiddenColumns,
      openColumns,
      openMenu,
      totals,
      copyState,
      rowIds,
      targetRow,
      shownTotals,
      openTotals,
      openCopy,
      copyFallback,
      rowLinkNotice,
      long,
      noSort,
      sortOrder,
      narrowHide,
      narrowHidden,
      valignTop,
      widthRanges,
      autoWidths,
      capped,
      printWidth,
      printBreak,
      body,
      highlight,
      rowColors,
      pin,
      unpin,
      widths,
      resizing,
      wide,
      check,
      order,
      dragging,
      treeType,
      treeRequired,
      treeDefault,
      collapsedPaths,
      treeFilter,
      selectedPath,
      example,
      headRows,
      rowHeader,
      mergeColumns,
      rawShown,
      columnKeys,
      rowKeys,
      pressable,
      focusRow,
      focusCell,
      editable,
      editing,
      addRow,
      rowClasses,
      cellClasses,
      lockedRows,
      selectedRow,
      addInput,
      arrayColumns,
      arrayValues,
    },
    kind,
    attributes,
    inner,
    rawCsv,
  });
};

/** 値を空白で並べた `data-{name}` の属性を返却する（値が無ければ空） */
const listAttribute = ({
  name,
  values,
}: {
  name: string;
  values: Array<string | number>;
}): string => {
  return values.length ? ` data-${name}="${values.join(" ")}"` : "";
};

/** 候補の並びを持つ絞り込みの列の位置をキーにした `data-filter-options` の属性を返却する（無ければ空） */
const filterOptionsAttribute = (filters: TableFilter[]): string => {
  const entries = filters.flatMap((filter) =>
    filter.options ? [[String(filter.column), filter.options] as const] : [],
  );
  return entries.length
    ? ` data-filter-options="${escapeHtml(JSON.stringify(Object.fromEntries(entries)))}"`
    : "";
};

/** 値ごとの並べ替えの順の `data-sort-order` の属性（`sort` の機能が無い表と、並べ替えを付けない列は写さない） */
const sortOrderAttribute = ({
  features,
  noSort: noSortOption,
  sortOrder,
}: TableOptions): string => {
  if (!features.includes("sort")) {
    return "";
  }
  const noSort = new Set(noSortOption ?? []);
  const entries = Object.entries(sortOrder ?? {}).filter(
    ([column]) => !noSort.has(Number(column)),
  );
  return entries.length
    ? ` data-sort-order="${escapeHtml(JSON.stringify(Object.fromEntries(entries)))}"`
    : "";
};

/** 表のメニューのボタンの場所を、スクロールする要素の右に取るか */
const takesMenuSpace = ({
  menuSpace,
  overflow,
}: Pick<TableOptions, "menuSpace" | "overflow">): boolean =>
  menuSpace ?? overflow ?? false;

/** 表のメニューのボタンの場所を取る表の囲みに付ける属性（ほかの表は空） */
const menuSpaceAttribute = ({
  features,
  totals,
  rawCsv,
  menuSpace,
  overflow,
}: Pick<
  TableOptions,
  "features" | "totals" | "rawCsv" | "menuSpace" | "overflow"
>): string =>
  takesMenuSpace({ menuSpace, overflow }) &&
  hasTableMenu({
    features,
    totals: totals?.map((total) => total.calc),
    raw: rawCsv !== undefined,
  })
    ? " data-menu-space"
    : "";

/** 機能に付く属性（絞り込み・隠す列・集計・ピン止め・留めない列）を返却する */
const featureAttributes = ({
  features,
  filters: filtersOption,
  hide: hideOption,
  pin: pinOption,
  unpin: unpinOption,
  arrayColumns,
  kind,
  columns,
  rows,
  collapse,
  title,
  rowCount,
  sort,
  overflow,
  menuSpace,
  pinned,
  unpinned,
  pinMode,
  openFilter,
  filterValues,
  hiddenColumns,
  openColumns,
  openMenu,
  totals,
  copyState,
  rowIds,
  targetRow,
  shownTotals,
  openTotals,
  openCopy,
  copyFallback,
  rowLinkNotice,
  long,
  noSort,
  sortOrder,
  narrowHide,
  narrowHidden,
  valignTop,
  widthRanges,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  body,
  id,
  highlight,
  rowColors,
  widths,
  resizing,
  wide,
  check,
  tree,
  order,
  dragging,
  treeType,
  treeRequired,
  treeDefault,
  collapsedPaths,
  treeFilter,
  selectedPath,
  example,
  headRows,
  rowHeader,
  mergeColumns,
  rawCsv,
  rawShown,
  columnKeys,
  rowKeys,
  pressable,
  focusRow,
  focusCell,
  editable,
  editing,
  addRow,
  rowClasses,
  cellClasses,
  lockedRows,
  selectedRow,
  addInput,
  arrayValues,
}: TableOptions): string => {
  const has = (feature: string): boolean => features.includes(feature);
  const filters = has("filter") ? (filtersOption ?? []) : [];
  const hide = has("columns") ? (hideOption ?? []) : [];
  const pin =
    pinOption !== undefined && has("pin")
      ? ` data-pin="${pinOption.join(" ")}"`
      : "";
  const unpin = has("pin")
    ? listAttribute({ name: "unpin", values: unpinOption ?? [] })
    : "";
  return `${listAttribute({
    name: "filter",
    values: filters.map((filter) =>
      filter.match === undefined
        ? `${String(filter.column)}:${filter.kind}`
        : `${String(filter.column)}:${filter.kind}:${filter.match}`,
    ),
  })}${filterOptionsAttribute(filters)}${listAttribute({ name: "array-columns", values: arrayColumns ?? [] })}${listAttribute({ name: "hide", values: hide })}${listAttribute(
    {
      name: "total",
      values: totalsOf({
        features,
        filters: filtersOption,
        hide: hideOption,
        pin: pinOption,
        unpin: unpinOption,
        arrayColumns,
        kind,
        columns,
        rows,
        collapse,
        title,
        rowCount,
        sort,
        overflow,
        menuSpace,
        pinned,
        unpinned,
        pinMode,
        openFilter,
        filterValues,
        hiddenColumns,
        openColumns,
        openMenu,
        totals,
        copyState,
        rowIds,
        targetRow,
        shownTotals,
        openTotals,
        openCopy,
        copyFallback,
        rowLinkNotice,
        long,
        noSort,
        sortOrder,
        narrowHide,
        narrowHidden,
        valignTop,
        widthRanges,
        autoWidths,
        capped,
        printWidth,
        printBreak,
        body,
        id,
        highlight,
        rowColors,
        widths,
        resizing,
        wide,
        check,
        tree,
        order,
        dragging,
        treeType,
        treeRequired,
        treeDefault,
        collapsedPaths,
        treeFilter,
        selectedPath,
        example,
        headRows,
        rowHeader,
        mergeColumns,
        rawCsv,
        rawShown,
        columnKeys,
        rowKeys,
        pressable,
        focusRow,
        focusCell,
        editable,
        editing,
        addRow,
        rowClasses,
        cellClasses,
        lockedRows,
        selectedRow,
        addInput,
        arrayValues,
      }).map((total) => `${String(total.column)}:${total.calc}`),
    },
  )}${pin}${unpin}${sortOrderAttribute({ features, filters: filtersOption, hide: hideOption, pin: pinOption, unpin: unpinOption, arrayColumns, kind, columns, rows, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, valignTop, widthRanges, autoWidths, capped, printWidth, printBreak, body, id, highlight, rowColors, widths, resizing, wide, check, tree, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawCsv, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayValues })}${menuSpaceAttribute({ features, totals, rawCsv, menuSpace, overflow })}`;
};

/** 列に付く属性（真偽値の列・キーの列・結合する列・長い列・並べ替えない列・幅の範囲）を返却する */
const columnAttributes = ({
  widthRanges,
  tree: treeOption,
  check,
  mergeColumns,
  long,
  noSort,
  narrowHide,
  valignTop,
}: TableOptions): string => {
  const ranges = widthRanges ?? [];
  const tree =
    treeOption !== undefined ? ` data-tree="${String(treeOption)}"` : "";
  return `${listAttribute({ name: "check", values: check ?? [] })}${tree}${listAttribute(
    { name: "merge-columns", values: mergeColumns ?? [] },
  )}${listAttribute({ name: "long", values: long ?? [] })}${listAttribute({
    name: "no-sort",
    values: noSort ?? [],
  })}${listAttribute({
    name: "narrow-hide",
    values: (narrowHide ?? []).map(
      (item) => `${String(item.column)}:${String(item.maxWidth)}`,
    ),
  })}${listAttribute({ name: "valign-top", values: valignTop ?? [] })}${listAttribute(
    {
      name: "width",
      values: ranges.map(
        (range) =>
          `${String(range.column)}:${String(range.min ?? "")}-${String(range.max ?? "")}`,
      ),
    },
  )}`;
};

/** 表の中身（`body` を指定すれば、それをスクロールの要素で包む） */
const tableContent = ({
  body,
  id,
  kind,
  features,
  columns,
  rows,
  filters,
  collapse,
  title,
  rowCount,
  sort,
  overflow,
  menuSpace,
  pinned,
  unpinned,
  pinMode,
  openFilter,
  filterValues,
  hide,
  hiddenColumns,
  openColumns,
  openMenu,
  totals,
  copyState,
  rowIds,
  targetRow,
  shownTotals,
  openTotals,
  openCopy,
  copyFallback,
  rowLinkNotice,
  long,
  noSort,
  sortOrder,
  narrowHide,
  narrowHidden,
  valignTop,
  widthRanges,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  highlight,
  rowColors,
  pin,
  unpin,
  widths,
  resizing,
  wide,
  check,
  tree,
  order,
  dragging,
  treeType,
  treeRequired,
  treeDefault,
  collapsedPaths,
  treeFilter,
  selectedPath,
  example,
  headRows,
  rowHeader,
  mergeColumns,
  rawCsv,
  rawShown,
  columnKeys,
  rowKeys,
  pressable,
  focusRow,
  focusCell,
  editable,
  editing,
  addRow,
  rowClasses,
  cellClasses,
  lockedRows,
  selectedRow,
  addInput,
  arrayColumns,
  arrayValues,
  pager,
}: TableOptions): string => {
  const pagerHtml = pager ? renderTablePager(pager) : "";
  return body === undefined
    ? `${renderTableBody({
        options: {
          body,
          id,
          kind,
          features,
          columns,
          rows,
          filters,
          collapse,
          title,
          rowCount,
          sort,
          overflow,
          menuSpace,
          pinned,
          unpinned,
          pinMode,
          openFilter,
          filterValues,
          hide,
          hiddenColumns,
          openColumns,
          openMenu,
          totals,
          copyState,
          rowIds,
          targetRow,
          shownTotals,
          openTotals,
          openCopy,
          copyFallback,
          rowLinkNotice,
          long,
          noSort,
          sortOrder,
          narrowHide,
          narrowHidden,
          valignTop,
          widthRanges,
          autoWidths,
          capped,
          printWidth,
          printBreak,
          highlight,
          rowColors,
          pin,
          unpin,
          widths,
          resizing,
          wide,
          check,
          tree,
          order,
          dragging,
          treeType,
          treeRequired,
          treeDefault,
          collapsedPaths,
          treeFilter,
          selectedPath,
          example,
          headRows,
          rowHeader,
          mergeColumns,
          rawCsv,
          rawShown,
          columnKeys,
          rowKeys,
          pressable,
          focusRow,
          focusCell,
          editable,
          editing,
          addRow,
          rowClasses,
          cellClasses,
          lockedRows,
          selectedRow,
          addInput,
          arrayColumns,
          arrayValues,
        },
        id: id ?? "mdmark-table",
      })}${pagerHtml}`
    : `<div class="mdmark-table-scroll">${body}</div>${addRowArea({ body, id, kind, features, columns, rows, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, valignTop, widthRanges, autoWidths, capped, printWidth, printBreak, highlight, rowColors, pin, unpin, widths, resizing, wide, check, tree, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawCsv, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues })}${pagerHtml}`;
};

/** 表を畳むときは、表の中身を `details` で包む */
const wrapCollapse = ({
  options,
  content,
}: {
  options: TableOptions;
  content: string;
}): string => {
  const collapse = options.collapse ?? "none";
  if (collapse === "none") {
    return content;
  }
  const title =
    options.title ??
    `表（${String(options.rows?.length ?? options.rowCount ?? 0)} 行）`;
  return renderCollapsible({
    title: escapeHtml(title),
    open: collapse === "open",
    body: content,
    detailsClass: "mdmark-table-details",
  });
};

/** CSV の表: 表の後ろに元の CSV を配置する。帯の右端の RAW のボタンは、表を描いたとき（`body` を指定しないとき）だけ配置し、記法の表には `mount` が付ける */
const renderCsvTable = (parts: {
  options: TableOptions;
  kind: TableKind;
  attributes: string;
  inner: string;
  rawCsv: string;
}): string => {
  const { options, kind, attributes, inner, rawCsv } = parts;
  const shown = options.rawShown ?? false;
  const toggle = options.body === undefined ? renderRawToggle(shown) : "";
  const raw = `<pre class="mdmark-raw"${shown ? "" : " hidden"} tabindex="0" aria-label="元の CSV"><code class="language-csv">${escapeHtml(rawCsv)}</code></pre>`;
  const viewAttribute = shown ? ' data-view="raw"' : "";
  const shownInner = shown ? hideTableOf(inner) : inner;
  return `<div class="mdmark-table" data-kind="${kind}" data-features="${options.features.join(" ")}" data-source="csv"${viewAttribute}${attributes}>${shownInner}${raw}${toggle}</div>`;
};

/** 元の CSV を出しているときに、表を包む要素（無ければ表）と表のメニューのボタンを隠す */
const hideTableOf = (inner: string): string => {
  const hiddenTable = inner.includes('<div class="mdmark-table-scroll">')
    ? inner.replace(
        '<div class="mdmark-table-scroll">',
        '<div class="mdmark-table-scroll" hidden>',
      )
    : inner.replace(/^<table(?=[\s>])/, "<table hidden");
  return hiddenTable.replace(
    /<button class="mdmark-table-menu(?=[\s"])/,
    (tag) => tag.replace("<button", "<button hidden"),
  );
};

/** 列の見出しと行のセルの HTML から、記法の表と同じ構造の操作を付ける前の表の HTML を返却する（`<mdmark-table>` が `renderTable` の `body` に指定する） */
export const renderPlainTable = ({
  columns: columnsOption,
  rows,
  valignTop,
  kind,
  features,
  filters,
  collapse,
  title,
  rowCount,
  sort,
  overflow,
  menuSpace,
  pinned,
  unpinned,
  pinMode,
  openFilter,
  filterValues,
  hide,
  hiddenColumns,
  openColumns,
  openMenu,
  totals,
  copyState,
  rowIds,
  targetRow,
  shownTotals,
  openTotals,
  openCopy,
  copyFallback,
  rowLinkNotice,
  long,
  noSort,
  sortOrder,
  narrowHide,
  narrowHidden,
  widthRanges,
  autoWidths,
  capped,
  printWidth,
  printBreak,
  body: bodyOption,
  id,
  highlight,
  rowColors,
  pin,
  unpin,
  widths,
  resizing,
  wide,
  check,
  tree,
  order,
  dragging,
  treeType,
  treeRequired,
  treeDefault,
  collapsedPaths,
  treeFilter,
  selectedPath,
  example,
  headRows,
  rowHeader,
  mergeColumns,
  rawCsv,
  rawShown,
  columnKeys,
  rowKeys,
  pressable,
  focusRow,
  focusCell,
  editable,
  editing,
  addRow,
  rowClasses,
  cellClasses,
  lockedRows,
  selectedRow,
  addInput,
  arrayColumns,
  arrayValues,
}: TableOptions): string => {
  const columns = columnsOption ?? [];
  const labels = columns.map(plainText);
  const head = columns
    .map(
      (...[column, index]) =>
        `<th${columnKeyAttribute({ options: { columns: columnsOption, rows, valignTop, kind, features, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, widthRanges, autoWidths, capped, printWidth, printBreak, body: bodyOption, id, highlight, rowColors, pin, unpin, widths, resizing, wide, check, tree, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawCsv, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues }, column: index })}>${column}</th>`,
    )
    .join("");
  const gridOptions: TableOptions = {
    kind,
    features,
    pressable,
    editable,
    lockedRows,
    focusCell,
  };
  const focusCellOfPlain = focusCellOf({
    options: gridOptions,
    shown: {
      rows: (rows ?? []).map((...[, index]) => index),
      columns: columns.map((...[, index]) => index),
    },
  });
  const body = (rows ?? [])
    .map((...[row, rowIndex]) => {
      const cells = row
        .map((...[cell, index]) => {
          const classes = [
            ...editableClasses({
              options: {
                columns: columnsOption,
                rows,
                valignTop,
                kind,
                features,
                filters,
                collapse,
                title,
                rowCount,
                sort,
                overflow,
                menuSpace,
                pinned,
                unpinned,
                pinMode,
                openFilter,
                filterValues,
                hide,
                hiddenColumns,
                openColumns,
                openMenu,
                totals,
                copyState,
                rowIds,
                targetRow,
                shownTotals,
                openTotals,
                openCopy,
                copyFallback,
                rowLinkNotice,
                long,
                noSort,
                sortOrder,
                narrowHide,
                narrowHidden,
                widthRanges,
                autoWidths,
                capped,
                printWidth,
                printBreak,
                body: bodyOption,
                id,
                highlight,
                rowColors,
                pin,
                unpin,
                widths,
                resizing,
                wide,
                check,
                tree,
                order,
                dragging,
                treeType,
                treeRequired,
                treeDefault,
                collapsedPaths,
                treeFilter,
                selectedPath,
                example,
                headRows,
                rowHeader,
                mergeColumns,
                rawCsv,
                rawShown,
                columnKeys,
                rowKeys,
                pressable,
                focusRow,
                focusCell,
                editable,
                editing,
                addRow,
                rowClasses,
                cellClasses,
                lockedRows,
                selectedRow,
                addInput,
                arrayColumns,
                arrayValues,
              },
              cell: {
                column: index,
                editing: false,
                rowIndex,
              },
            }),
            ...cellExtraClasses({
              options: {
                columns: columnsOption,
                rows,
                valignTop,
                kind,
                features,
                filters,
                collapse,
                title,
                rowCount,
                sort,
                overflow,
                menuSpace,
                pinned,
                unpinned,
                pinMode,
                openFilter,
                filterValues,
                hide,
                hiddenColumns,
                openColumns,
                openMenu,
                totals,
                copyState,
                rowIds,
                targetRow,
                shownTotals,
                openTotals,
                openCopy,
                copyFallback,
                rowLinkNotice,
                long,
                noSort,
                sortOrder,
                narrowHide,
                narrowHidden,
                widthRanges,
                autoWidths,
                capped,
                printWidth,
                printBreak,
                body: bodyOption,
                id,
                highlight,
                rowColors,
                pin,
                unpin,
                widths,
                resizing,
                wide,
                check,
                tree,
                order,
                dragging,
                treeType,
                treeRequired,
                treeDefault,
                collapsedPaths,
                treeFilter,
                selectedPath,
                example,
                headRows,
                rowHeader,
                mergeColumns,
                rawCsv,
                rawShown,
                columnKeys,
                rowKeys,
                pressable,
                focusRow,
                focusCell,
                editable,
                editing,
                addRow,
                rowClasses,
                cellClasses,
                lockedRows,
                selectedRow,
                addInput,
                arrayColumns,
                arrayValues,
              },
              cell: { rowIndex, column: index },
            }),
            ...((valignTop ?? []).includes(index) ? ["mdmark-cell-top"] : []),
          ];
          const classAttribute =
            classes.length > 0 ? ` class="${classes.join(" ")}"` : "";
          const values = arrayValuesAttribute({
            options: {
              columns: columnsOption,
              rows,
              valignTop,
              kind,
              features,
              filters,
              collapse,
              title,
              rowCount,
              sort,
              overflow,
              menuSpace,
              pinned,
              unpinned,
              pinMode,
              openFilter,
              filterValues,
              hide,
              hiddenColumns,
              openColumns,
              openMenu,
              totals,
              copyState,
              rowIds,
              targetRow,
              shownTotals,
              openTotals,
              openCopy,
              copyFallback,
              rowLinkNotice,
              long,
              noSort,
              sortOrder,
              narrowHide,
              narrowHidden,
              widthRanges,
              autoWidths,
              capped,
              printWidth,
              printBreak,
              body: bodyOption,
              id,
              highlight,
              rowColors,
              pin,
              unpin,
              widths,
              resizing,
              wide,
              check,
              tree,
              order,
              dragging,
              treeType,
              treeRequired,
              treeDefault,
              collapsedPaths,
              treeFilter,
              selectedPath,
              example,
              headRows,
              rowHeader,
              mergeColumns,
              rawCsv,
              rawShown,
              columnKeys,
              rowKeys,
              pressable,
              focusRow,
              focusCell,
              editable,
              editing,
              addRow,
              rowClasses,
              cellClasses,
              lockedRows,
              selectedRow,
              addInput,
              arrayColumns,
              arrayValues,
            },
            place: {
              rowIndex,
              column: index,
            },
          });
          const focus = cellFocusAttribute({
            options: gridOptions,
            focusCell: focusCellOfPlain,
            cell: { rowIndex, column: index },
          });
          return `<td${classAttribute}${focus}${values} data-label="${escapeHtml(labels[index] ?? "")}">${cell}</td>`;
        })
        .join("");
      return `<tr${rowKeyAttributes({ options: { columns: columnsOption, rows, valignTop, kind, features, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, widthRanges, autoWidths, capped, printWidth, printBreak, body: bodyOption, id, highlight, rowColors, pin, unpin, widths, resizing, wide, check, tree, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawCsv, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues }, rowIndex })}>${cells}</tr>`;
    })
    .join("");
  return `<table tabindex="0" aria-label="表"${gridRoleAttribute(gridOptions)}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
};
