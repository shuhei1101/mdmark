import {
  guardSteps,
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { attachOverscrollContain } from "../shared/overscroll.interact.ts";
import type { MdmarkScrollPosition } from "../shared/scroll-position.logic.ts";
import {
  applyCellRenderers,
  attachTableRows,
  cancelTableEdit,
  editedCellIn,
  focusRowByKey,
  type MdmarkTableCellEditDetail,
  renderCellContent,
  resumeCellEdit,
  type TableRowAddResult,
} from "./mdmark-table.interact.ts";
import {
  checkNewRowKey,
  checkTableSpec,
  hasSameColumnTools,
  type MdmarkTableColumn,
  type MdmarkTableEditCaret,
  type MdmarkTableFeatures,
  type MdmarkTableRow,
  type MdmarkTableRowProcessing,
  type MdmarkTableState,
  type MdmarkTableValue,
  type TableSpec,
  toInternalState,
  toPublicState,
  toTableOptions,
  withAddedColumns,
} from "./mdmark-table.logic.ts";
import {
  focusableCellsOf,
  setFocusCell,
} from "./mdmark-table-cells.interact.ts";
import {
  captureTableFocus,
  restoreTableFocus,
} from "./mdmark-table-focus.interact.ts";
import {
  afterCellPress,
  isCellPressPending,
} from "./mdmark-table-press.interact.ts";
import {
  attachTablesSteps,
  captureTableState,
  currentPageOf,
  hideNarrowColumnsSteps,
  replaceTableRows,
  restoreTableStateSteps,
  type TableState,
} from "./table.interact.ts";
import { DEFAULT_TABLE_PIN_MODE } from "./table.logic.ts";
import {
  renderPlainTable,
  renderTable,
  type TableOptions,
} from "./table.part.ts";
import { resetFillScroll } from "./table-fill.interact.ts";
import { attachTablePrint } from "./table-print.interact.ts";
import { attachStickyRowsSteps } from "./table-sticky.interact.ts";

export type { MdmarkTableCellEditDetail };

/** 行の押下のイベントの値 */
export type MdmarkTableRowClickDetail = {
  /** 押した行の行のキー */
  key: string;
};

/** 行の追加のイベントの値（`features.add.keyTitle` を持たないときは空のオブジェクト） */
export type MdmarkTableRowAddDetail = {
  /** 入力した行のキー */
  key?: string;
  /** 列のキーごとの入力欄の文字 */
  values?: Record<string, string>;
};

/** カスタム要素の名前 */
export const TABLE_ELEMENT_NAME = "mdmark-table";

/** 代入を受け取るプロパティ */
const PROPERTIES = [
  "columns",
  "rows",
  "features",
  "state",
  "editCaret",
  "pageSize",
  "rowProcessing",
  "totalRows",
  "fill",
  "scrollPosition",
] as const;

/** `fill` の描き直しでスクロールの位置を保つ要素: 表を縮めても収まらない場合の中身全体と、表を包む要素 */
const FILL_ROOT_SELECTOR = ":scope > .mdmark";
const FILL_TABLE_SELECTOR = ".mdmark-table-scroll";

/** 描き直しの前後で保つ、要素 1 つのスクロールの位置 */
type ScrollPosition = { selector: string; top: number; left: number };

/** `fill` の描き直しの前の、スクロールの位置と、表示していた行を決める状態と、縦の位置を先頭へ戻すか */
type FillScroll = {
  positions: ScrollPosition[];
  rowsKey: string;
  resets: boolean;
};

/** 作り直さずに行を置き換える表の囲みと、代入された行の指定と表の部品の引数 */
type RowReplacement = {
  wrapper: HTMLElement;
  spec: TableSpec;
  options: TableOptions;
};

/** 表示する行を決める状態（並べ替え・絞り込み・今のページ）を比べる文字列 */
const rowsKeyOf = (wrapper: HTMLElement): string => {
  const { sort, filters, page } = captureTableState(wrapper);
  return JSON.stringify([sort, filters, page]);
};

/** 編集した値の上書きのキー */
const editKey = ({ row, column }: { row: string; column: string }): string =>
  `${row}\u0000${column}`;

/** 入力行の誤りの文言の要素の id を重ならせないための通し番号 */
let addInputCounter = 0;

/** `extends` に渡せる関数かを確認する。HTMLElement の無い環境（Node）の基底に使用する */
const isElementClass = (value: unknown): value is typeof HTMLElement =>
  typeof value === "function";

/** HTMLElement の無い環境（Node）で `extends` に渡す空の関数 */
const emptyBase: unknown = function emptyBase() {};

/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement === "undefined" && isElementClass(emptyBase)
    ? emptyBase
    : HTMLElement;

/** 描画を予約した要素（予約した順） */
const reserved = new Set<MdmarkTableElement>();

/** 予約した全ての要素をまとめて描き、描く処理が投げた例外を `window` の `error` イベントで通知する */
const renderReserved = (): void => {
  const elements = [...reserved];
  reserved.clear();
  const failures: unknown[] = [];
  runLayoutSteps(
    elements.map((element) =>
      guardSteps({
        steps: element.renderNow(),
        onError: (error) => {
          element.discard();
          failures.push(error);
        },
      }),
    ),
  );
  for (const error of failures) {
    reportError(error);
  }
};

/** 要素が描いている表の囲み */
const tableOf = (element: HTMLElement): HTMLElement | null =>
  element.querySelector<HTMLElement>(".mdmark-table");

/** 予約した全ての要素を描き、押した操作で始まった編集を、描いた表で続ける */
const renderAfterPress = (): void => {
  const edits = [...reserved].map((element) => {
    const wrapper = tableOf(element);
    return { element, edit: wrapper && editedCellIn(wrapper) };
  });
  renderReserved();
  for (const { element, edit } of edits) {
    const wrapper = tableOf(element);
    if (wrapper && edit) {
      resumeCellEdit({ wrapper, edit });
    }
  }
};

/** 次のマイクロタスクでまとめて描く要素に加える（セルの編集中に押した操作の処理が終わるのを待っている間は、終わった後に描く） */
const reserveRender = (element: MdmarkTableElement): void => {
  if (reserved.size === 0) {
    if (isCellPressPending()) {
      afterCellPress(renderAfterPress);
    } else {
      queueMicrotask(renderReserved);
    }
  }
  reserved.add(element);
};

/** 列の定義と行のデータを代入すると、次のマイクロタスクで表か通知ブロックを描くカスタム要素 */
export class MdmarkTableElement extends BaseElement {
  #columns: MdmarkTableColumn[] | undefined;
  #rows: MdmarkTableRow[] | undefined;
  #features: MdmarkTableFeatures | undefined;
  #pending = false;
  #detach: (() => void) | undefined;
  #edits = new Map<string, string>();
  /** 代入されて、まだ描いていない行があるか（描く前に確定した編集の値を、代入された行に重ねない） */
  #hasUndrawnRows = false;
  /** 代入されて、まだ表に当てていない表の状態 */
  #assignedState: MdmarkTableState | undefined;
  #editCaret: MdmarkTableEditCaret | undefined;
  #pageSize: number | null | undefined;
  /** 前の描画で使用した `pageSize`（指定し直したかを判定する） */
  #renderedPageSize: number | null | undefined;
  #rowProcessing: MdmarkTableRowProcessing | undefined;
  #totalRows: number | undefined;
  #fill: boolean | undefined;
  #scrollPosition: MdmarkScrollPosition | undefined;
  /** 前の描画で使用した `scrollPosition.resetKey`（縦の位置を先頭へ戻すかを判定する） */
  #renderedResetKey: string | undefined;
  /** 前の描画の後に、行か全体の件数を代入したか（`scrollPosition` のみの代入かの判定に使用する） */
  #contentChanged = true;
  /** 前の描画の後に、行と全体の件数のほかを代入したか（行だけを置き換えるかの判定に使用する） */
  #structureChanged = true;
  /** 描いている表の部品の引数（行だけを置き換えられるかの判定に使用する。通知ブロックでは `undefined`） */
  #renderedOptions: TableOptions | undefined;
  /** 描いている途中でページから外れたか */
  #left = false;
  /** 描いた表が、隠した列があることにより `columns` の機能を付けた表か */
  #keepsColumnsFeature = false;
  /** 描いている途中の、適用している `state`（描く処理が例外を投げたら、次の描画のために戻す） */
  #renderingState: MdmarkTableState | undefined;

  /** 並べ替え・絞り込み・ページ分けの担当（既定 `element`）。`app` は、アプリが処理した 1 ページ分の行を `rows` に、全てのページの行の数を `totalRows` に指定する */
  get rowProcessing(): MdmarkTableRowProcessing | undefined {
    return this.#rowProcessing;
  }

  set rowProcessing(value: MdmarkTableRowProcessing | undefined) {
    this.#rowProcessing = value;
    this.#changeStructure();
  }

  /** アプリが行を処理する表の、絞り込んだ後の全てのページの行の数 */
  get totalRows(): number | undefined {
    return this.#totalRows;
  }

  set totalRows(value: number | undefined) {
    this.#totalRows = value;
    this.#contentChanged = true;
    this.scheduleRender();
  }

  /** 表を要素の高さに収め、表の中で縦と横にスクロールさせるか（既定 `false`） */
  get fill(): boolean | undefined {
    return this.#fill;
  }

  set fill(value: boolean | undefined) {
    this.#fill = value;
    this.#changeStructure();
  }

  /** スクロール位置の扱い（`fill` の表のみ参照する）。`resetKey` が前に描いた値と違うと、縦の位置を先頭へ戻す */
  get scrollPosition(): MdmarkScrollPosition | undefined {
    return this.#scrollPosition;
  }

  set scrollPosition(value: MdmarkScrollPosition | undefined) {
    this.#scrollPosition = value;
    this.scheduleRender();
  }

  /** 1 ページの行数。`undefined`・`null` は区切らない */
  get pageSize(): number | null | undefined {
    return this.#pageSize;
  }

  set pageSize(value: number | null | undefined) {
    this.#pageSize = value;
    this.#changeStructure();
  }

  /** 編集を始めたときの入力位置（列の `editCaret` が優先。既定 `select`） */
  get editCaret(): MdmarkTableEditCaret | undefined {
    return this.#editCaret;
  }

  set editCaret(value: MdmarkTableEditCaret | undefined) {
    this.#editCaret = value;
    this.#changeStructure();
  }

  /** 列の定義 */
  get columns(): MdmarkTableColumn[] | undefined {
    return this.#columns;
  }

  set columns(value: MdmarkTableColumn[] | undefined) {
    this.#columns = value;
    this.#changeStructure();
  }

  /** 行のデータ */
  get rows(): MdmarkTableRow[] | undefined {
    return this.#rows;
  }

  set rows(value: MdmarkTableRow[] | undefined) {
    this.#rows = value;
    this.#edits.clear();
    this.#hasUndrawnRows = true;
    this.#contentChanged = true;
    this.scheduleRender();
  }

  /** 表の機能 */
  get features(): MdmarkTableFeatures | undefined {
    return this.#features;
  }

  set features(value: MdmarkTableFeatures | undefined) {
    this.#features = value;
    this.#changeStructure();
  }

  /** 表の状態。代入するとその状態で描き直し、読み取ると今の状態を全てのキーで返却する（返却する値はコピー） */
  get state(): MdmarkTableState | undefined {
    if (this.#assignedState) {
      return structuredClone(this.#assignedState);
    }
    const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
    return wrapper
      ? toPublicState({ state: captureTableState(wrapper), emPx: this.#emPx() })
      : undefined;
  }

  set state(value: MdmarkTableState | undefined) {
    this.#assignedState =
      value === undefined ? undefined : structuredClone(value);
    this.#changeStructure();
  }

  /** その行を画面に入れてフォーカスを移す。表を描いていないときと無いキーは何もしない */
  focusRow(key: string): void {
    const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
    if (wrapper) {
      focusRowByKey({ wrapper, key });
    }
  }

  /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、描画を予約する */
  connectedCallback(): void {
    for (const name of PROPERTIES) {
      if (Object.hasOwn(this, name)) {
        const value: unknown = Reflect.get(this, name);
        Reflect.deleteProperty(this, name);
        Reflect.set(this, name, value);
      }
    }
    this.scheduleRender();
  }

  /** 操作を解除する（要素の中身とプロパティは残す） */
  disconnectedCallback(): void {
    this.#structureChanged = true;
    this.#left = true;
    // 描いている途中で外れた場合に、続けて付けた操作も解除できるよう、解除する関数は残す（2 回呼んでも 1 回だけ解除する）
    this.#detach?.();
  }

  /** 次の描画で表を作り直すことにして、描画を予約する */
  #changeStructure(): void {
    this.#structureChanged = true;
    this.scheduleRender();
  }

  /** 描画を次のマイクロタスクに 1 回だけ予約する */
  scheduleRender(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    reserveRender(this);
  }

  /** 描き直す直前の表が、隠した列があることにより `columns` の機能を付けた表か（表が無ければ `false`） */
  #keepsColumnsFeatureOf(previous: HTMLElement | null): boolean {
    return (
      previous !== null &&
      (this.#keepsColumnsFeature ||
        captureTableState(previous).hidden.length > 0)
    );
  }

  /** 描いた後に当てる状態。代入した `state` があれば内部の状態にし、無ければ描いていた表の状態を記録して、その表に無かった列の定義を加える（`pageSize` を指定し直したときは 1 ページ目にする）。描いていた表から記録したときは、そのページを `previousPage` に添える */
  #stateToApply({
    columns,
    valid,
  }: {
    columns: MdmarkTableColumn[];
    valid: boolean;
  }): { state: TableState | undefined; previousPage?: number } {
    const previous = this.querySelector<HTMLElement>(".mdmark-table");
    if (this.#assignedState && valid) {
      return {
        state: toInternalState({
          state: this.#assignedState,
          columns,
          emPx: this.#emPx(),
        }),
      };
    }
    if (!previous) {
      return { state: undefined };
    }
    const captured = captureTableState(previous);
    // 誤りのある指定では、`columns` が配列とは限らない
    const state = valid
      ? withAddedColumns({ state: captured, columns })
      : captured;
    return {
      state:
        this.#pageSize === this.#renderedPageSize
          ? state
          : { ...state, page: 1 },
      previousPage: state.page,
    };
  }

  /** 描く処理が例外を投げた後に、付けた操作を解除して中を空にし、適用していた `state` を次の描画に残す */
  discard(): void {
    this.#detach?.();
    this.#detach = undefined;
    this.#structureChanged = true;
    this.replaceChildren();
    // 描く間に代入された値があれば、その値を優先する
    this.#assignedState ??= this.#renderingState;
    this.#renderingState = undefined;
  }

  /** ほかの要素を描く間に、代入し直されたか、ページから外れたか（描かずに終え、次の描画に任せる） */
  #isSuperseded(): boolean {
    return this.#pending || !this.isConnected;
  }

  /** 描いている途中でページから外れたか */
  #hasLeft(): boolean {
    return this.#left;
  }

  /** 指定を確認して、表か通知ブロックを描く処理を、レイアウトの書き込みと読み取りの工程に区切って返却する */
  *renderNow(): LayoutSteps<void> {
    this.#pending = false;
    yield "read";
    if (
      !this.isConnected ||
      this.#columns === undefined ||
      this.#rows === undefined
    ) {
      return;
    }
    const issue = checkTableSpec({
      columns: this.#columns,
      rows: this.#rows,
      features: this.#features,
      state: this.#assignedState,
      editCaret: this.#editCaret,
      pageSize: this.#pageSize,
      rowProcessing: this.#rowProcessing,
      totalRows: this.#totalRows,
      fill: this.#fill,
      scrollPosition: this.#scrollPosition,
    });
    const valid = issue === undefined;
    const resets = this.#resetsScroll();
    if (yield* this.#updateKept({ valid, resets })) {
      return;
    }
    const { state, previousPage } = this.#stateToApply({
      columns: this.#columns,
      valid,
    });
    const keepsColumnsFeature = this.#keepsColumnsFeatureOf(
      this.querySelector<HTMLElement>(".mdmark-table"),
    );
    const fillScroll = this.#captureFillScroll(resets);
    yield "write";
    if (this.#isSuperseded()) {
      return;
    }
    this.#recordResetKey();
    const restoreFocus = this.#captureFocus(valid);
    this.#detach?.();
    this.#detach = undefined;
    this.#renderedOptions = undefined;
    this.toggleAttribute("data-fill", valid && this.#fill === true);
    if (issue) {
      this.replaceChildren(
        this.#container(
          renderNotice({
            name: issue.path,
            source: "table-data",
            reason: issue.reason,
          }),
        ),
      );
      return;
    }
    yield* this.#drawTable({ state, previousPage, keepsColumnsFeature });
    yield* this.#hideNarrowColumns(fillScroll);
    yield "write";
    restoreFocus();
    this.#restoreFillScroll(fillScroll);
  }

  /** 縦のスクロールの位置を先頭へ戻すか（`resetKey` が前の描画と違うか） */
  #resetsScroll(): boolean {
    return this.#scrollPosition?.resetKey !== this.#renderedResetKey;
  }

  /** 今の `resetKey` を、描いた値として記録する */
  #recordResetKey(): void {
    this.#renderedResetKey = this.#scrollPosition?.resetKey;
  }

  /** 表を作り直さずに済む代入なら、行の置き換えか縦のスクロールの位置の更新のみをして、済ませたかを返却する */
  *#updateKept({
    valid,
    resets,
  }: {
    valid: boolean;
    resets: boolean;
  }): LayoutSteps<boolean> {
    const wrapper = this.#keptWrapper(valid);
    if (!wrapper) {
      return false;
    }
    if (!this.#contentChanged) {
      yield* this.#resetScroll({ wrapper, resets });
      return true;
    }
    const replacement = this.#replacementOf(wrapper);
    if (replacement) {
      yield* this.#replaceRows({ ...replacement, resetScroll: resets });
    }
    return replacement !== undefined;
  }

  /** スクロールの位置を戻す表の、狭い幅で隠す列を今の幅で隠し、行の高さを決める（位置を戻す前に進める） */
  *#hideNarrowColumns(scroll: FillScroll | undefined): LayoutSteps<void> {
    const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
    if (scroll && wrapper) {
      yield* hideNarrowColumnsSteps(wrapper);
    }
  }

  /** 描き直す前の表の編集中のセルを取り消してフォーカスの場所を記録し、描いた後に戻す関数を返却する（前の表が無いか、指定に誤りがあれば何もしない） */
  #captureFocus(valid: boolean): () => void {
    const previous = this.querySelector<HTMLElement>(".mdmark-table");
    if (!valid || !previous) {
      return () => {};
    }
    cancelTableEdit({ wrapper: previous });
    const record = captureTableFocus(previous);
    return () => {
      const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
      if (wrapper) {
        restoreTableFocus({ wrapper, record });
      }
    };
  }

  /** `fill` を続ける描き直しの、スクロールの位置と表示している行の状態を記録する（`pageSize` を指定し直した場合は、行が替わったものとして扱う） */
  #captureFillScroll(resets: boolean): FillScroll | undefined {
    const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
    if (!wrapper || this.#fill !== true || !this.hasAttribute("data-fill")) {
      return undefined;
    }
    const positions = [FILL_ROOT_SELECTOR, FILL_TABLE_SELECTOR].flatMap(
      (selector) => {
        const area = this.querySelector<HTMLElement>(selector);
        return area
          ? [{ selector, top: area.scrollTop, left: area.scrollLeft }]
          : [];
      },
    );
    return {
      positions,
      rowsKey:
        this.#pageSize === this.#renderedPageSize ? rowsKeyOf(wrapper) : "",
      resets,
    };
  }

  /** 記録したスクロールの位置を戻す。並べ替え・絞り込み・今のページが変わった表と、縦の位置を先頭へ戻す表は、縦を先頭のままにする */
  #restoreFillScroll(scroll: FillScroll | undefined): void {
    const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
    if (!scroll || !wrapper) {
      return;
    }
    const keepsTop = !scroll.resets && rowsKeyOf(wrapper) === scroll.rowsKey;
    for (const { selector, top, left } of scroll.positions) {
      this.querySelector<HTMLElement>(selector)?.scrollTo({
        top: selector === FILL_TABLE_SELECTOR && !keepsTop ? 0 : top,
        left,
        behavior: "instant",
      });
    }
  }

  /** 要素の中に表を描いて操作を付け、状態を戻す */
  *#drawTable({
    state,
    previousPage,
    keepsColumnsFeature,
  }: {
    state: TableState | undefined;
    previousPage: number | undefined;
    /** 描き直す直前の表が、隠した列があることにより `columns` の機能を付けた表か */
    keepsColumnsFeature: boolean;
  }): LayoutSteps<void> {
    // 描く間に代入された値を次の描画で使用するため、描く前に記録を移す
    this.#renderingState = this.#assignedState;
    this.#assignedState = undefined;
    this.#renderedPageSize = this.#pageSize;
    this.#structureChanged = false;
    this.#contentChanged = false;
    this.#hasUndrawnRows = false;
    this.#left = false;
    const spec = this.#spec();
    const options = withColumnsFeature({
      options: this.#tableOptions({
        spec,
        pinned: state?.pinned,
        hidden: state?.hidden,
      }),
      state,
      keepsColumnsFeature,
    });
    this.#renderedOptions = options;
    this.#keepsColumnsFeature =
      keepsColumnsFeature ||
      (options.features.includes("columns") && hidesColumns(options));
    const root = this.#container(
      renderTable({ ...options, body: renderPlainTable(options) }),
    );
    this.replaceChildren(root);
    const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
    if (!wrapper) {
      return;
    }
    applyCellRenderers({ wrapper, spec });
    const detachers: Array<() => void> = [];
    const detachAll = (): void => {
      for (const detach of detachers.splice(0).reverse()) {
        detach();
      }
    };
    this.#detach = detachAll;
    detachers.push(
      yield* attachTablesSteps({
        root,
        options: {
          pinMode: DEFAULT_TABLE_PIN_MODE,
          onStateChange: () => {
            this.#sendState(wrapper);
          },
          narrowTarget: this,
          rowProcessing: this.#rowProcessing,
          totalRows: this.#totalRows,
        },
      }),
    );
    detachers.push(attachTableRows({ wrapper, handlers: this.#handlers() }));
    detachers.push(attachTablePrint(root));
    if (state) {
      yield* restoreTableStateSteps({ wrapper, state });
      // 状態を戻すと行と列の並びが変わるため、表示している最初のセルを選び直す
      const [first] = focusableCellsOf(wrapper);
      if (first) {
        setFocusCell({ wrapper, target: first });
      }
    }
    detachers.push(yield* attachStickyRowsSteps(root));
    detachers.push(this.#attachOverscroll({ root, wrapper }));
    this.#renderingState = undefined;
    if (this.#hasLeft()) {
      detachAll();
      this.#detach = undefined;
      return;
    }
    this.#sendMovedPage({ wrapper, previousPage });
  }

  /** `fill` の表の端に達した後のスクロールを、外側へ伝えないようにする（セルの中に描いた別の表は対象にしない）。解除する関数を返却する */
  #attachOverscroll({
    root,
    wrapper,
  }: {
    root: HTMLElement;
    wrapper: HTMLElement;
  }): () => void {
    const scroller = wrapper.querySelector<HTMLElement>(FILL_TABLE_SELECTOR);
    return this.#fill === true && scroller
      ? attachOverscrollContain([root, scroller])
      : () => {};
  }

  /** 今の列の定義・確定した編集を重ねた行・機能 */
  #spec(): TableSpec {
    return {
      columns: this.#columns ?? [],
      rows: this.#editedRows(this.#rows ?? []),
      features: this.#features,
    };
  }

  /** 表の部品の引数 */
  #tableOptions({
    spec,
    pinned,
    hidden,
  }: {
    spec: TableSpec;
    pinned?: string[] | undefined;
    hidden?: string[] | undefined;
  }): TableOptions {
    return toTableOptions({
      spec,
      pinned,
      hidden,
      pageSize: this.#pageSize ?? undefined,
      rowProcessing: this.#rowProcessing,
      totalRows: this.#totalRows,
    });
  }

  /** 行・全体の件数・`scrollPosition` のほかが代入し直されていなければ、作り直さずに残せる表の囲みを返却する */
  #keptWrapper(valid: boolean): HTMLElement | undefined {
    return valid && !this.#structureChanged && this.#detach
      ? (this.querySelector<HTMLElement>(".mdmark-table") ?? undefined)
      : undefined;
  }

  /** 行を置き換えずに、`resets` が真なら縦のスクロールの位置のみを先頭へ戻す */
  *#resetScroll({
    wrapper,
    resets,
  }: {
    wrapper: HTMLElement;
    resets: boolean;
  }): LayoutSteps<void> {
    yield "write";
    if (this.#isSuperseded()) {
      return;
    }
    this.#recordResetKey();
    const scroller = wrapper.querySelector<HTMLElement>(FILL_TABLE_SELECTOR);
    if (resets && scroller) {
      resetFillScroll(scroller);
    }
  }

  /** 列の操作の構成が変わらなければ、作り直さずに行を置き換える表の囲みと、その行の指定を返却する */
  #replacementOf(wrapper: HTMLElement): RowReplacement | undefined {
    if (!this.#renderedOptions) {
      return undefined;
    }
    const spec = this.#spec();
    const options = this.#tableOptions({ spec });
    const isSame = hasSameColumnTools({
      before: this.#renderedOptions,
      after: options,
      rowProcessing: this.#rowProcessing,
    });
    return isSame ? { wrapper, spec, options } : undefined;
  }

  /** 表を作り直さずに、本文の行と全体の件数を置き換える */
  *#replaceRows({
    wrapper,
    spec,
    options,
    resetScroll,
  }: RowReplacement & { resetScroll: boolean }): LayoutSteps<void> {
    yield "write";
    if (this.#isSuperseded()) {
      return;
    }
    this.#recordResetKey();
    this.#contentChanged = false;
    this.#hasUndrawnRows = false;
    cancelTableEdit({ wrapper });
    const record = captureTableFocus(wrapper);
    const template = document.createElement("template");
    template.innerHTML = renderPlainTable(options);
    yield* replaceTableRows({
      wrapper,
      rowsHtml: template.content.querySelector("tbody")?.innerHTML ?? "",
      totalRows: this.#totalRows ?? 0,
      beforeMeasure: () => {
        applyCellRenderers({ wrapper, spec });
      },
      restoreFocus: () => {
        restoreTableFocus({ wrapper, record });
      },
      resetScroll,
    });
  }

  /** 描いていた表から戻して今のページが変わったら `mdmark-table-state` を送信する（アプリが行を処理する表は、`attachTables` の通知だけが送信する） */
  #sendMovedPage({
    wrapper,
    previousPage,
  }: {
    wrapper: HTMLElement;
    previousPage: number | undefined;
  }): void {
    if (
      this.#rowProcessing !== "app" &&
      previousPage !== undefined &&
      currentPageOf(wrapper) !== previousPage
    ) {
      this.#sendState(wrapper);
    }
  }

  /** 要素の 1em の px */
  #emPx(): number {
    return Number.parseFloat(getComputedStyle(this).fontSize) || 16;
  }

  /** 今の表の状態を `mdmark-table-state` で送信する */
  #sendState(wrapper: HTMLElement): void {
    this.dispatchEvent(
      new CustomEvent<MdmarkTableState>("mdmark-table-state", {
        detail: toPublicState({
          state: captureTableState(wrapper),
          emPx: this.#emPx(),
        }),
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** class `mdmark` の要素に HTML を入れて返却する */
  #container(html: string): HTMLElement {
    const root = document.createElement("div");
    root.className = "mdmark";
    root.innerHTML = html;
    return root;
  }

  /** 確定した編集の値を重ねた行のデータ */
  #editedRows(rows: MdmarkTableRow[]): MdmarkTableRow[] {
    if (this.#edits.size === 0) {
      return rows;
    }
    return rows.map((row) => {
      const values = { ...row.values };
      for (const [key, value] of this.#edits) {
        const [rowKey, column] = key.split("\u0000");
        if (rowKey === row.key && column !== undefined) {
          values[column] = value;
        }
      }
      return { ...row, values };
    });
  }

  /** 行のキーの入力行の指定（`features.add.keyTitle` を持たなければ `undefined`） */
  #addInput() {
    const add = this.#features?.add;
    if (!add?.keyTitle) {
      return undefined;
    }
    return {
      id: `${TABLE_ELEMENT_NAME}-add-${String(++addInputCounter)}`,
      keyTitle: add.keyTitle,
      fields: () => {
        const wrapper = this.querySelector<HTMLElement>(".mdmark-table");
        return shownFields({
          columns: this.#columns ?? [],
          hidden: wrapper ? captureTableState(wrapper).hidden : [],
        });
      },
      onSubmit: ({
        key,
        values,
      }: {
        key: string;
        values: Record<string, string>;
      }): TableRowAddResult => {
        let message: string | null;
        try {
          message = checkNewRowKey({
            key,
            values,
            rows: this.#rows ?? [],
            validateKey: add.validateKey,
            emptyKeyMessage: add.emptyKeyMessage,
            duplicateKeyMessage: add.duplicateKeyMessage,
          });
        } catch (error) {
          console.error(error);
          return { kind: "kept" };
        }
        if (message !== null) {
          return { kind: "error", message };
        }
        const accepted = this.dispatchEvent(
          new CustomEvent<MdmarkTableRowAddDetail>("mdmark-row-add", {
            detail: { key, values },
            bubbles: true,
            composed: true,
            cancelable: true,
          }),
        );
        return { kind: accepted ? "added" : "kept" };
      },
    };
  }

  /** 行とセルの操作の通知先（要素のイベントを送信する） */
  #handlers() {
    // 行だけを代入し直した後も今の行を参照するよう、呼ぶたびに引く
    const rowOf = (key: string): MdmarkTableRow | undefined =>
      this.#rows?.find((row) => row.key === key);
    const readValue = ({
      key,
      column,
    }: {
      key: string;
      column: number;
    }): MdmarkTableValue | string[] => {
      const columnKey = this.#columns?.[column]?.key ?? "";
      const edited = this.#edits.get(editKey({ row: key, column: columnKey }));
      return edited ?? rowOf(key)?.values[columnKey] ?? null;
    };
    return {
      onRowClick: (key: string) => {
        this.dispatchEvent(
          new CustomEvent<MdmarkTableRowClickDetail>("mdmark-row-click", {
            detail: { key },
            bubbles: true,
            composed: true,
          }),
        );
      },
      onCellEdit: (detail: MdmarkTableCellEditDetail): boolean => {
        const accepted = this.dispatchEvent(
          new CustomEvent<MdmarkTableCellEditDetail>("mdmark-cell-edit", {
            detail,
            bubbles: true,
            composed: true,
            cancelable: true,
          }),
        );
        if (accepted && !this.#hasUndrawnRows) {
          this.#edits.set(
            editKey({ row: detail.key, column: detail.column }),
            detail.value,
          );
        }
        return accepted;
      },
      onRowAdd: () => {
        this.dispatchEvent(
          new CustomEvent<MdmarkTableRowAddDetail>("mdmark-row-add", {
            detail: {},
            bubbles: true,
            composed: true,
          }),
        );
      },
      addInput: this.#addInput(),
      renderCell: ({
        cell,
        key,
        column,
      }: {
        cell: HTMLTableCellElement;
        key: string;
        column: number;
      }) => {
        const definition = this.#columns?.[column];
        const row = rowOf(key);
        if (definition?.render && row) {
          const value = readValue({ key, column });
          renderCellContent({
            cell,
            column: definition,
            row: this.#editedRows([row])[0] ?? row,
            value,
          });
        }
      },
      valueOf: readValue,
      editCaretOf: (column: number) =>
        this.#columns?.[column]?.editCaret ?? this.#editCaret ?? "select",
    };
  }
}

/** 隠していない列のうち、行の追加の入力行に欄を配置する列のキーと列名 */
const shownFields = ({
  columns,
  hidden,
}: {
  columns: MdmarkTableColumn[];
  /** 隠している列のキー */
  hidden: string[];
}): Array<{ key: string; title: string }> =>
  columns
    .filter(
      (column) => !hidden.includes(column.key) && column.addInput !== false,
    )
    .map((column) => ({ key: column.key, title: column.title }));

/** 登録先に `mdmark-table` が登録されていなければ `MdmarkTableElement` を登録する */
export const defineTableElement = (registry: CustomElementRegistry): void => {
  if (registry.get(TABLE_ELEMENT_NAME) === undefined) {
    registry.define(TABLE_ELEMENT_NAME, MdmarkTableElement);
  }
};

/** 最初から隠す列を持つ引数か（先頭の列と無い列は `hide` に含まれない） */
const hidesColumns = ({ hide }: TableOptions): boolean =>
  (hide?.length ?? 0) > 0;

/** 状態で列を隠す場合と、隠した列があることにより機能を付けた表から描き直す場合は、隠す操作を持たない表でもテーブル設定の機能を付ける */
const withColumnsFeature = ({
  options,
  state,
  keepsColumnsFeature,
}: {
  options: TableOptions;
  state: TableState | undefined;
  keepsColumnsFeature: boolean;
}): TableOptions =>
  (keepsColumnsFeature || (state !== undefined && hidesColumns(options))) &&
  !options.features.includes("columns")
    ? { ...options, features: [...options.features, "columns"] }
    : options;
