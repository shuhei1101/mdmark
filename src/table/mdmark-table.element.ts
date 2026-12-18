import { renderNotice } from "../shared/notice.part.ts";
import {
  applyCellRenderers,
  attachTableRows,
  focusRowByKey,
  type MdmarkTableCellEditDetail,
  renderCellContent,
  type TableRowAddResult,
} from "./mdmark-table.interact.ts";
import {
  checkNewRowKey,
  checkTableSpec,
  type MdmarkTableColumn,
  type MdmarkTableEditCaret,
  type MdmarkTableFeatures,
  type MdmarkTableRow,
  type MdmarkTableState,
  type MdmarkTableValue,
  type TableSpec,
  toInternalState,
  toPublicState,
  toTableOptions,
} from "./mdmark-table.logic.ts";
import {
  attachTables,
  captureTableState,
  restoreTableState,
  type TableState,
} from "./table.interact.ts";
import { DEFAULT_TABLE_PIN_MODE } from "./table.logic.ts";
import {
  renderPlainTable,
  renderTable,
  type TableOptions,
} from "./table.part.ts";
import { attachStickyRows } from "./table-sticky.interact.ts";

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
] as const;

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

/** 列の定義と行のデータを代入すると、次のマイクロタスクで表か通知ブロックを描くカスタム要素 */
export class MdmarkTableElement extends BaseElement {
  #columns: MdmarkTableColumn[] | undefined;
  #rows: MdmarkTableRow[] | undefined;
  #features: MdmarkTableFeatures | undefined;
  #pending = false;
  #detach: (() => void) | undefined;
  #edits = new Map<string, string>();
  /** 代入されて、まだ表に当てていない表の状態 */
  #assignedState: MdmarkTableState | undefined;
  #editCaret: MdmarkTableEditCaret | undefined;
  #pageSize: number | null | undefined;
  /** 前の描画で使用した `pageSize`（指定し直したかを判定する） */
  #renderedPageSize: number | null | undefined;

  /** 1 ページの行数。`undefined`・`null` は区切らない */
  get pageSize(): number | null | undefined {
    return this.#pageSize;
  }

  set pageSize(value: number | null | undefined) {
    this.#pageSize = value;
    this.scheduleRender();
  }

  /** 編集を始めたときの入力位置（列の `editCaret` が優先。既定 `select`） */
  get editCaret(): MdmarkTableEditCaret | undefined {
    return this.#editCaret;
  }

  set editCaret(value: MdmarkTableEditCaret | undefined) {
    this.#editCaret = value;
    this.scheduleRender();
  }

  /** 列の定義 */
  get columns(): MdmarkTableColumn[] | undefined {
    return this.#columns;
  }

  set columns(value: MdmarkTableColumn[] | undefined) {
    this.#columns = value;
    this.scheduleRender();
  }

  /** 行のデータ */
  get rows(): MdmarkTableRow[] | undefined {
    return this.#rows;
  }

  set rows(value: MdmarkTableRow[] | undefined) {
    this.#rows = value;
    this.#edits.clear();
    this.scheduleRender();
  }

  /** 表の機能 */
  get features(): MdmarkTableFeatures | undefined {
    return this.#features;
  }

  set features(value: MdmarkTableFeatures | undefined) {
    this.#features = value;
    this.scheduleRender();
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
    this.scheduleRender();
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
    this.#detach?.();
    this.#detach = undefined;
  }

  /** 描画を次のマイクロタスクに 1 回だけ予約する */
  scheduleRender(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    queueMicrotask(() => {
      this.renderNow();
    });
  }

  /** 描いた後に当てる状態。代入した `state` があれば内部の状態にし、無ければ描いていた表の状態を記録する（`pageSize` を指定し直したときは 1 ページ目にする）。描いていた表から記録したときは、そのページを `previousPage` に添える */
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
    const state = captureTableState(previous);
    return {
      state:
        this.#pageSize === this.#renderedPageSize
          ? state
          : { ...state, page: 1 },
      previousPage: state.page,
    };
  }

  /** 指定を確認して、表か通知ブロックを描く */
  renderNow(): void {
    this.#pending = false;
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
    });
    const { state, previousPage } = this.#stateToApply({
      columns: this.#columns,
      valid: issue === undefined,
    });
    this.#detach?.();
    this.#detach = undefined;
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
    const spec: TableSpec = {
      columns: this.#columns,
      rows: this.#editedRows(this.#rows),
      features: this.#features,
    };
    const options = withColumnsFeature({
      options: toTableOptions({
        spec,
        pinned: state?.pinned,
        pageSize: this.#pageSize ?? undefined,
      }),
      state,
    });
    const root = this.#container(
      renderTable({ ...options, body: renderPlainTable(options) }),
    );
    this.replaceChildren(root);
    const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
    if (!wrapper) {
      return;
    }
    applyCellRenderers({ wrapper, spec });
    const detachers = [
      attachTables({
        root,
        options: {
          pinMode: DEFAULT_TABLE_PIN_MODE,
          onStateChange: () => {
            this.#sendState(wrapper);
          },
          narrowTarget: this,
        },
      }),
      attachStickyRows(root),
      attachTableRows({ wrapper, handlers: this.#handlers(spec) }),
    ];
    if (state) {
      restoreTableState({ wrapper, state });
    }
    this.#afterRender({ wrapper, previousPage });
    this.#detach = () => {
      for (const detach of detachers.reverse()) {
        detach();
      }
    };
  }

  /** 描いた後に、代入した状態と使用した `pageSize` を記録し、描いていた表から戻して今のページが変わったら `mdmark-table-state` を送信する */
  #afterRender({
    wrapper,
    previousPage,
  }: {
    wrapper: HTMLElement;
    previousPage: number | undefined;
  }): void {
    this.#assignedState = undefined;
    this.#renderedPageSize = this.#pageSize;
    if (
      previousPage !== undefined &&
      captureTableState(wrapper).page !== previousPage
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
  #addInput(spec: TableSpec) {
    const add = spec.features?.add;
    if (!add?.keyTitle) {
      return undefined;
    }
    return {
      id: `${TABLE_ELEMENT_NAME}-add-${String(++addInputCounter)}`,
      keyTitle: add.keyTitle,
      fields: shownFields(spec),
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
            rows: spec.rows,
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
  #handlers(spec: TableSpec) {
    const rowOf = new Map(spec.rows.map((row) => [row.key, row]));
    const readValue = ({
      key,
      column,
    }: {
      key: string;
      column: number;
    }): MdmarkTableValue | string[] => {
      const columnKey = spec.columns[column]?.key ?? "";
      const edited = this.#edits.get(editKey({ row: key, column: columnKey }));
      return edited ?? rowOf.get(key)?.values[columnKey] ?? null;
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
        if (accepted) {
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
      addInput: this.#addInput(spec),
      renderCell: ({
        cell,
        key,
        column,
      }: {
        cell: HTMLTableCellElement;
        key: string;
        column: number;
      }) => {
        const definition = spec.columns[column];
        const row = rowOf.get(key);
        if (definition?.render && row) {
          const value = readValue({ key, column });
          renderCellContent({
            cell,
            column: definition,
            row: { key, values: { ...row.values, [definition.key]: value } },
            value,
          });
        }
      },
      valueOf: readValue,
      editCaretOf: (column: number) =>
        spec.columns[column]?.editCaret ?? this.#editCaret ?? "select",
    };
  }
}

/** 表示している列のうち、行の追加の入力行に欄を配置する列のキーと列名 */
const shownFields = (spec: TableSpec): Array<{ key: string; title: string }> =>
  spec.columns
    .filter((column) => column.hidden !== true && column.addInput !== false)
    .map((column) => ({ key: column.key, title: column.title }));

/** 登録先に `mdmark-table` が登録されていなければ `MdmarkTableElement` を登録する */
export const defineTableElement = (registry: CustomElementRegistry): void => {
  if (registry.get(TABLE_ELEMENT_NAME) === undefined) {
    registry.define(TABLE_ELEMENT_NAME, MdmarkTableElement);
  }
};

/** 状態で列を隠すときは、隠す操作を持たない表でもテーブル設定の機能を付ける */
const withColumnsFeature = ({
  options,
  state,
}: {
  options: TableOptions;
  state: TableState | undefined;
}): TableOptions =>
  state && state.hidden.length > 0 && !options.features.includes("columns")
    ? { ...options, features: [...options.features, "columns"] }
    : options;
