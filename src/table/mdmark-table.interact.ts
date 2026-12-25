import { updateStickyHeights } from "../shared/sticky-heights.interact.ts";
import {
  cellText,
  type MdmarkTableColumn,
  type MdmarkTableEditCaret,
  type MdmarkTableRow,
  type MdmarkTableValue,
} from "./mdmark-table.logic.ts";
import {
  cellAfterKey,
  focusTableCell,
  keepFocusCell,
  revealCell,
  setFocusCell,
  showTableRow,
} from "./mdmark-table-cells.interact.ts";
import {
  type CellPressWatch,
  watchCellPress,
} from "./mdmark-table-press.interact.ts";
import { columnKeyAt, revealTableRow } from "./table.interact.ts";
import {
  cellEditorLabel,
  renderAddInput,
  renderAddRow,
  renderCellEditor,
} from "./table.part.ts";
import { cellOfColumn } from "./table-width.interact.ts";

/** セルの編集のイベントの値 */
export type MdmarkTableCellEditDetail = {
  /** 行のキー */
  key: string;
  /** 列のキー */
  column: string;
  /** 編集する前の値 */
  oldValue: MdmarkTableValue;
  /** 確定した入力欄の文字列 */
  value: string;
};

/** 行とセルの操作の通知先 */
export type TableRowHandlers = {
  /** 行の押下 */
  onRowClick: (key: string) => void;
  /** セルの編集の確定。`false` を返却するとセルを前の値に戻す */
  onCellEdit: (detail: MdmarkTableCellEditDetail) => boolean;
  /** 行の追加 */
  onRowAdd: () => void;
  /** 編集を確定したセルをもう一度描く */
  renderCell: (args: {
    cell: HTMLTableCellElement;
    key: string;
    column: number;
  }) => void;
  /** 編集する前の値 */
  valueOf: (args: {
    key: string;
    column: number;
  }) => MdmarkTableValue | string[];
  /** 行のキーを入力して行を追加するときだけ指定する。あると「行追加」は入力行を開き、「追加」か Enter で `onSubmit` を呼ぶ */
  addInput?:
    | {
        id: string;
        keyTitle: string;
        /** 入力行に欄を配置する列（入力行を開く時にのみ呼ぶ） */
        fields: () => Array<{ key: string; title: string }>;
        onSubmit: (input: {
          key: string;
          values: Record<string, string>;
        }) => TableRowAddResult;
      }
    | undefined;
  /** 列の番号の入力位置（省くと `select`） */
  editCaretOf?: ((column: number) => MdmarkTableEditCaret) | undefined;
};

/** 行のキーの入力行の確定の結果（`error` は誤りを出し、`kept` は入力行を残し、`added` は閉じる） */
export type TableRowAddResult = {
  kind: "error" | "kept" | "added";
  message?: string | undefined;
};

/** 押しても行の押下にしない要素 */
const INTERACTIVE = "button, input, a, select, textarea, label";

/** 編集中のセル */
type Editing = {
  cell: HTMLTableCellElement;
  row: HTMLTableRowElement;
  column: number;
  before: string;
  input: HTMLInputElement;
  /** 入力欄の外の押下の監視 */
  watch: CellPressWatch;
};

/** 描き直した後に編集を続けるための、編集中のセルの場所 */
export type TableCellEdit = {
  /** 行のキー */
  row: string;
  /** 列のキー */
  column: string;
  /** 入力欄の入力位置 */
  offset: number;
};

/** 編集中のセルを、編集を始める前の中身に戻す */
const restoreCell = ({ cell, before }: Editing): void => {
  cell.classList.remove("mdmark-cell-editing");
  cell.innerHTML = before;
};

/** 行のキーを持つ本文の行 */
export const keyedRows = (wrapper: HTMLElement): HTMLTableRowElement[] => [
  ...wrapper.querySelectorAll<HTMLTableRowElement>("tbody tr[data-key]"),
];

/** 押せる行か */
export const isPressable = (row: Element | null): boolean =>
  row?.classList.contains("mdmark-row-pressable") ?? false;

/** 要素が、行を押せない表の編集できるセルか */
const isFocusableCell = (
  target: EventTarget | null,
): target is HTMLTableCellElement =>
  target instanceof HTMLTableCellElement &&
  target.matches("tbody tr[data-key] > .mdmark-cell-editable") &&
  !isPressable(target.parentElement);

/** 表示している本文の行（絞り込みで隠れた行と今のページの外の行を除く） */
export const shownRows = (wrapper: HTMLElement): HTMLTableRowElement[] =>
  keyedRows(wrapper).filter(
    (row) => !row.hidden && !row.classList.contains("is-page-hidden"),
  );

/** `tabindex="0"` にする行を 1 つにする */
export const setFocusRow = ({
  wrapper,
  target,
}: {
  wrapper: HTMLElement;
  target: HTMLTableRowElement;
}): void => {
  for (const row of wrapper.querySelectorAll<HTMLTableRowElement>(
    "tbody tr.mdmark-row-pressable",
  )) {
    row.tabIndex = row === target ? 0 : -1;
  }
};

/** `tabindex="0"` の行が表示されていなければ、表示している最初の行へ移す */
const keepFocusRow = (wrapper: HTMLElement): void => {
  const rows = shownRows(wrapper);
  if (rows.some((row) => row.tabIndex === 0)) {
    return;
  }
  const first = rows[0];
  if (first) {
    setFocusRow({ wrapper, target: first });
  }
};

/** 編集を始めたセルか、その行を `tabindex="0"` にする */
const setFocusTarget = ({
  wrapper,
  row,
  cell,
}: {
  wrapper: HTMLElement;
  row: HTMLTableRowElement;
  cell: HTMLTableCellElement;
}): void => {
  if (isPressable(row)) {
    setFocusRow({ wrapper, target: row });
  } else {
    setFocusCell({ wrapper, target: cell });
  }
};

/** 行を押せる表の行へフォーカスを移し、行の全体が、留めた見出し行に隠れずに見える位置までスクロールする */
const focusTableRow = (row: HTMLTableRowElement): void => {
  row.focus({ preventScroll: true });
  updateStickyHeights(row);
  row.scrollIntoView({ block: "nearest", inline: "nearest" });
};

/** 編集を終えたセルの行（行を押せない表ではセル）へフォーカスを戻す */
const focusEdited = ({
  wrapper,
  row,
  cell,
}: {
  wrapper: HTMLElement;
  row: HTMLTableRowElement;
  cell: HTMLTableCellElement;
}): void => {
  if (isPressable(row)) {
    focusTableRow(row);
  } else {
    focusTableCell({ wrapper, cell });
  }
};

/** セルの今の並びの位置（行の子の順番） */
const positionOf = (cell: HTMLTableCellElement): number =>
  [...(cell.parentElement?.children ?? [])].indexOf(cell);

/** セルの記載した順の列の位置（列を並べ替えた後も `data-col` で引く。無ければ今の並びの位置） */
const columnOf = (cell: HTMLTableCellElement): number =>
  cell.dataset["col"] === undefined
    ? positionOf(cell)
    : Number(cell.dataset["col"]);

/** 最下段の見出しの列のキーと列名 */
const headOf = ({
  wrapper,
  column,
}: {
  wrapper: HTMLElement;
  column: number;
}): { key: string; label: string } => {
  const head = wrapper.querySelectorAll<HTMLTableCellElement>(
    "thead tr:last-child th",
  )[column];
  const label =
    head?.querySelector(".mdmark-sort, .mdmark-th-label")?.textContent ??
    head?.textContent ??
    "";
  return {
    key: columnKeyAt({ wrapper, position: column }),
    label: label.trim(),
  };
};

/** フォーカスが移る途中の、移る先の要素（どの表へ移る場合も参照するため、ページで 1 つにする） */
let movingTarget: EventTarget | null = null;

/** フォーカスが外れるたびに、移る先の要素を次のタスクまで記録する */
const recordMovingTarget = (event: FocusEvent): void => {
  const target = event.relatedTarget;
  movingTarget = target;
  setTimeout(() => {
    if (movingTarget === target) {
      movingTarget = null;
    }
  });
};

/** 表の中でフォーカスを持つ要素か、フォーカスが移る途中の移る先の要素を返却する（表の中に無ければ `undefined`） */
export const focusTargetIn = (
  wrapper: HTMLElement,
): HTMLElement | undefined => {
  const active = document.activeElement;
  const target = active === document.body ? movingTarget : active;
  return target instanceof HTMLElement && wrapper.contains(target)
    ? target
    : undefined;
};

/** 表の外から呼ぶ、セルの編集の操作 */
type CellEditor = {
  /** 編集中のセルを通知せずに取り消し、取り消したかを返却する */
  cancel: () => boolean;
  /** 編集中のセルの場所 */
  edited: () => TableCellEdit | undefined;
  /** 同じ場所のセルの編集を始める */
  resume: (edit: TableCellEdit) => void;
};

/** セルの編集の操作（`div.mdmark-table` ごと） */
const cellEditors = new WeakMap<HTMLElement, CellEditor>();

/** `attachTableRows` を付けた表の編集中のセルを、編集を通知せずに前の中身へ戻す。取り消したかを返却する */
export const cancelTableEdit = ({
  wrapper,
}: {
  wrapper: HTMLElement;
}): boolean => cellEditors.get(wrapper)?.cancel() ?? false;

/** `attachTableRows` を付けた表の編集中のセルの、行と列のキーと入力位置 */
export const editedCellIn = (wrapper: HTMLElement): TableCellEdit | undefined =>
  cellEditors.get(wrapper)?.edited();

/** 描き直した表で、同じ行のキー・同じ列のセルの編集を今の値で始め、入力位置を戻す。そのセルが無いか、表示していないか、編集できなければ何もしない */
export const resumeCellEdit = ({
  wrapper,
  edit,
}: {
  wrapper: HTMLElement;
  edit: TableCellEdit;
}): void => {
  cellEditors.get(wrapper)?.resume(edit);
};

/** 表示している行の、行と列のキーのセル（編集できなければ `undefined`） */
const editableCellAt = ({
  wrapper,
  edit,
}: {
  wrapper: HTMLElement;
  edit: TableCellEdit;
}): HTMLTableCellElement | undefined => {
  const row = shownRows(wrapper).find(
    (candidate) => candidate.dataset["key"] === edit.row,
  );
  return [...(row?.cells ?? [])].find(
    (cell) =>
      cell.matches(".mdmark-cell-editable") &&
      columnKeyAt({ wrapper, position: cell.cellIndex }) === edit.column &&
      cell.getClientRects().length > 0,
  );
};

/** 行とセルの操作を付け、受け取りを解除して編集中のセルを取り消す（押した操作の確定を待っていれば確定する）関数を返却する */
export const attachTableRows = ({
  wrapper,
  handlers,
}: {
  wrapper: HTMLElement;
  handlers: TableRowHandlers;
}): (() => void) => {
  let editing: Editing | undefined;
  /** Tab キーでフォーカスを移している間か */
  let isTabbing = false;
  /** 行を押せる表か（行が無い表は、後から入る行が押せない場合があるため `false`） */
  const hasPressableRows = keyedRows(wrapper).some(isPressable);

  /** `tabindex="0"` の行かセルが表示されていなければ、表示しているものへ移す */
  const keepFocusTarget = (): void => {
    keepFocusRow(wrapper);
    keepFocusCell(wrapper);
  };
  keepFocusTarget();

  /** 編集の状態を解除し、編集中だったセルを返却する */
  const endEdit = (): Editing | undefined => {
    const current = editing;
    editing = undefined;
    current?.watch.stop();
    return current;
  };

  /** 編集中のセルを記録した中身に戻す */
  const restore = (): void => {
    const current = endEdit();
    if (current) {
      restoreCell(current);
    }
  };

  /** 編集中のセルを通知せずに取り消し、フォーカスを行かセルへ移す */
  const cancel = (): boolean => {
    const hadFocus = document.activeElement === editing?.input;
    // 入力欄を削除して起きる `focusout` で確定しないよう、先に編集の状態を解除する
    const current = endEdit();
    if (!current) {
      return false;
    }
    const { row, cell } = current;
    if (hadFocus) {
      setFocusTarget({ wrapper, row, cell });
      (isPressable(row) ? row : cell).focus({ preventScroll: true });
    }
    restoreCell(current);
    return true;
  };

  /** 編集を確定する。値が変わっていれば通知し、拒まれたら戻す */
  const commit = (restoresFocus: boolean): void => {
    if (!editing) {
      return;
    }
    const current = editing;
    const key = current.row.dataset["key"] ?? "";
    const oldValue = handlers.valueOf({ key, column: current.column });
    const value = current.input.value;
    if (value === cellText(oldValue)) {
      restore();
    } else {
      const accepted = handlers.onCellEdit({
        key,
        column: headOf({ wrapper, column: positionOf(current.cell) }).key,
        oldValue: Array.isArray(oldValue) ? cellText(oldValue) : oldValue,
        value,
      });
      if (accepted) {
        endEdit();
        current.cell.classList.remove("mdmark-cell-editing");
        current.cell.dataset["value"] = value;
        current.cell.textContent = value;
        handlers.renderCell({
          cell: current.cell,
          key,
          column: current.column,
        });
      } else {
        restore();
      }
    }
    if (restoresFocus) {
      focusEdited({ wrapper, ...current });
    }
  };

  /** セルの編集を始める（`point` は押して始めたときの座標、`offset` は続ける編集の入力位置） */
  const startEdit = ({
    cell,
    point,
    offset: resumedOffset,
  }: {
    cell: HTMLTableCellElement;
    point?: { x: number; y: number };
    offset?: number;
  }): void => {
    const row = cell.parentElement;
    if (!(row instanceof HTMLTableRowElement)) {
      return;
    }
    if (editing?.cell === cell) {
      return;
    }
    commit(false);
    const column = columnOf(cell);
    const key = row.dataset["key"] ?? "";
    const rows = shownRows(wrapper);
    const before = cell.innerHTML;
    const mode = handlers.editCaretOf?.(column) ?? "select";
    const offset = resumedOffset ?? pointerOffset({ cell, mode, point });
    cell.classList.add("mdmark-cell-editing");
    cell.innerHTML = renderCellEditor({
      value: cellText(handlers.valueOf({ key, column })),
      label: cellEditorLabel({
        column: headOf({ wrapper, column: positionOf(cell) }).label,
        rowNumber: rows.indexOf(row) + 1,
      }),
      hintId: `mdmark-cell-hint-${key}-${String(column)}`,
    });
    const input = cell.querySelector<HTMLInputElement>("input");
    if (!input) {
      return;
    }
    const watch = watchCellPress({
      cell,
      commit: () => {
        commit(false);
      },
    });
    editing = { cell, row, column, before, input, watch };
    setFocusTarget({ wrapper, row, cell });
    input.focus();
    placeCaret({ input, mode, ...(offset === undefined ? {} : { offset }) });
  };

  cellEditors.set(wrapper, {
    cancel,
    edited: () =>
      editing && {
        row: editing.row.dataset["key"] ?? "",
        column: headOf({ wrapper, column: positionOf(editing.cell) }).key,
        offset: editing.input.selectionStart ?? 0,
      },
    resume: (edit) => {
      const cell = editableCellAt({ wrapper, edit });
      if (cell) {
        startEdit({ cell, offset: edit.offset });
      }
    },
  });

  /** 入力行を開いた時の、欄を配置した列 */
  let addFields: ReturnType<
    NonNullable<TableRowHandlers["addInput"]>["fields"]
  > = [];

  /** 開いている入力行（無ければ `null`） */
  const addInputOf = (): HTMLElement | null =>
    wrapper.querySelector<HTMLElement>(".mdmark-table-add-input");

  /** 入力行を、行のキーと値と誤りの文言で描き直す（`focus` の要素へフォーカスを戻す） */
  const drawAddInput = ({
    key,
    values,
    error,
    focus,
  }: {
    key: string;
    values: string[];
    error: string;
    focus: "key" | number | undefined;
  }): void => {
    const config = handlers.addInput;
    const area =
      addInputOf() ?? wrapper.querySelector<HTMLElement>(".mdmark-table-add");
    if (!config || !area) {
      return;
    }
    const html = renderAddInput({
      id: config.id,
      keyTitle: config.keyTitle,
      key,
      fields: addFields.map((...[field, index]) => ({
        label: field.title,
        value: values[index] ?? "",
      })),
      error,
    });
    area.insertAdjacentHTML("afterend", html);
    area.remove();
    const target =
      focus === "key"
        ? addInputOf()?.querySelector<HTMLInputElement>(".mdmark-table-add-key")
        : focus === undefined
          ? undefined
          : addInputOf()?.querySelector<HTMLInputElement>(
              `input[data-field="${String(focus)}"]`,
            );
    target?.focus();
  };

  /** 入力行の今の値 */
  const readAddInput = (): {
    key: string;
    values: string[];
    focus: "key" | number | undefined;
  } => {
    const input = addInputOf();
    const active = document.activeElement;
    const field =
      active instanceof HTMLInputElement && input?.contains(active)
        ? active.dataset["field"]
        : undefined;
    return {
      key:
        input?.querySelector<HTMLInputElement>(".mdmark-table-add-key")
          ?.value ?? "",
      values: [
        ...(input?.querySelectorAll<HTMLInputElement>("input[data-field]") ??
          []),
      ].map((element) => element.value),
      focus: field === undefined ? "key" : Number(field),
    };
  };

  /** 入力行を閉じ、「行追加」のボタンを戻す（`focus` が真ならボタンへフォーカスを移す） */
  const closeAddInput = (focus: boolean): void => {
    const input = addInputOf();
    if (!input) {
      return;
    }
    input.insertAdjacentHTML("afterend", renderAddRow());
    input.remove();
    if (focus) {
      wrapper
        .querySelector<HTMLButtonElement>(".mdmark-table-add-button")
        ?.focus();
    }
  };

  /** 入力行の値で確定し、結果で誤り・残す・閉じるを切り替える */
  const submitAddInput = (): void => {
    const config = handlers.addInput;
    if (!config) {
      return;
    }
    const state = readAddInput();
    const result = config.onSubmit({
      key: state.key,
      values: Object.fromEntries(
        addFields.map((...[field, index]) => [
          field.key,
          state.values[index] ?? "",
        ]),
      ),
    });
    if (result.kind === "added") {
      closeAddInput(false);
      return;
    }
    drawAddInput({
      ...state,
      error: result.kind === "error" ? (result.message ?? "") : "",
    });
  };

  /** 行追加のボタンと入力行の「追加」「キャンセル」の押下を処理し、処理したかを返却する */
  const onAddClick = (target: Element): boolean => {
    if (target.closest(".mdmark-table-add-button")) {
      if (handlers.addInput) {
        addFields = handlers.addInput.fields();
        drawAddInput({ key: "", values: [], error: "", focus: "key" });
      } else {
        handlers.onRowAdd();
      }
      return true;
    }
    const addAction = target.closest<HTMLElement>("[data-add-action]");
    if (!addAction || !addInputOf()?.contains(addAction)) {
      return false;
    }
    if (addAction.dataset["addAction"] === "submit") {
      submitAddInput();
    } else {
      closeAddInput(true);
    }
    return true;
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element) || onAddClick(target)) {
      return;
    }
    if (target.closest(INTERACTIVE)) {
      return;
    }
    const cell = target.closest<HTMLTableCellElement>("tbody td, tbody th");
    const row = cell?.closest<HTMLTableRowElement>("tr[data-key]");
    if (!cell || !row) {
      return;
    }
    if (cell.classList.contains("mdmark-cell-editable")) {
      startEdit({ cell, point: { x: event.clientX, y: event.clientY } });
      return;
    }
    commit(false);
    if (!isPressable(row)) {
      return;
    }
    setFocusRow({ wrapper, target: row });
    handlers.onRowClick(row.dataset["key"] ?? "");
  };

  /** 入力欄のキー */
  const onInputKey = (event: KeyboardEvent): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      const current = editing;
      restore();
      if (current) {
        focusEdited({ wrapper, ...current });
      }
    }
    event.stopPropagation();
  };

  /** 行のキー */
  const onRowKey = ({
    event,
    row,
  }: {
    event: KeyboardEvent;
    row: HTMLTableRowElement;
  }): void => {
    const rows = shownRows(wrapper);
    const position = rows.indexOf(row);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const next = rows[position + (event.key === "ArrowDown" ? 1 : -1)];
      event.preventDefault();
      if (next) {
        setFocusRow({ wrapper, target: next });
        focusTableRow(next);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      handlers.onRowClick(row.dataset["key"] ?? "");
    } else if (event.key === "F2") {
      event.preventDefault();
      const cell = row.querySelector<HTMLTableCellElement>(
        "td.mdmark-cell-editable, th.mdmark-cell-editable",
      );
      if (cell) {
        startEdit({ cell });
      }
    }
  };

  /** 行を押せない表の編集できるセルのキー */
  const onCellKey = ({
    event,
    cell,
  }: {
    event: KeyboardEvent;
    cell: HTMLTableCellElement;
  }): void => {
    const next = cellAfterKey({ wrapper, cell, event });
    if (next) {
      event.preventDefault();
      focusTableCell({ wrapper, cell: next });
      return;
    }
    const isModified =
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (!isModified && (event.key === "Enter" || event.key === "F2")) {
      event.preventDefault();
      startEdit({ cell });
    }
  };

  /** 入力行の中のキーで Esc は閉じ、入力欄の Enter は確定し、入力行の中のキーだったかを返却する */
  const onAddKey = (event: KeyboardEvent): boolean => {
    const target = event.target;
    const input = addInputOf();
    if (!input || !(target instanceof Node) || !input.contains(target)) {
      return false;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeAddInput(true);
    } else if (event.key === "Enter" && target instanceof HTMLInputElement) {
      event.preventDefault();
      submitAddInput();
    }
    return true;
  };

  const onKeydown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (onAddKey(event)) {
      return;
    }
    if (editing && target === editing.input) {
      onInputKey(event);
      return;
    }
    if (
      target instanceof HTMLTableRowElement &&
      target.matches(".mdmark-row-pressable")
    ) {
      onRowKey({ event, row: target });
    } else if (isFocusableCell(target)) {
      onCellKey({ event, cell: target });
    }
  };

  /** Tab キーで移るフォーカスを、ポインターとスクリプトで移すフォーカスと見分ける */
  const onDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Tab") {
      isTabbing = true;
      setTimeout(() => {
        isTabbing = false;
      });
    }
  };

  /** 移る先の要素を記録する（ほかの表の受け取りと別に解除できるよう、表ごとの関数にする） */
  const onDocumentBlur = (event: FocusEvent): void => {
    recordMovingTarget(event);
  };

  /** 入力欄からフォーカスが外れた編集を確定する（入力欄の外を押している間は、押下の監視が確定する） */
  const commitOnLeave = (): void => {
    if (editing?.watch.defer() !== true) {
      commit(false);
    }
  };

  const onFocusout = (event: FocusEvent): void => {
    if (!editing || event.target !== editing.input) {
      return;
    }
    const next = event.relatedTarget;
    if (next instanceof Node && editing.cell.contains(next)) {
      return;
    }
    commitOnLeave();
  };

  const onFocusin = (event: FocusEvent): void => {
    if (
      editing &&
      event.target instanceof Node &&
      !editing.cell.contains(event.target)
    ) {
      commitOnLeave();
    }
    if (isTabbing && isFocusableCell(event.target)) {
      revealCell({ wrapper, cell: event.target });
    }
  };

  const tbody = wrapper.querySelector("tbody");
  const observer = new MutationObserver(keepFocusTarget);
  if (tbody) {
    observer.observe(tbody, {
      attributes: true,
      attributeFilter: ["hidden", "class"],
      subtree: true,
      childList: true,
    });
  }
  wrapper.addEventListener("click", onClick);
  wrapper.addEventListener("keydown", onKeydown);
  wrapper.addEventListener("focusout", onFocusout);
  wrapper.addEventListener("focusin", onFocusin);
  document.addEventListener("blur", onDocumentBlur, { capture: true });
  if (!hasPressableRows) {
    document.addEventListener("keydown", onDocumentKeydown, { capture: true });
  }
  return () => {
    // 押した操作の確定を待っている編集は、取り消さずに確定する
    editing?.watch.settle();
    observer.disconnect();
    wrapper.removeEventListener("click", onClick);
    wrapper.removeEventListener("keydown", onKeydown);
    wrapper.removeEventListener("focusout", onFocusout);
    wrapper.removeEventListener("focusin", onFocusin);
    document.removeEventListener("blur", onDocumentBlur, { capture: true });
    document.removeEventListener("keydown", onDocumentKeydown, {
      capture: true,
    });
    cellEditors.delete(wrapper);
    restore();
  };
};

/** `data-key` が `key` の行をその行のページへ移してからフォーカスを移し、画面に入るまでスクロールする。行を押せない表では、フォーカスを移さない。行を出したかを返却する（無いキーと絞り込みで隠れた行は何もしない） */
export const focusRowByKey = ({
  wrapper,
  key,
}: {
  wrapper: HTMLElement;
  key: string;
}): boolean => {
  const row = keyedRows(wrapper).find(
    (candidate) => candidate.dataset["key"] === key,
  );
  if (!row || !revealTableRow({ wrapper, row })) {
    return false;
  }
  if (!isPressable(row)) {
    showTableRow({ wrapper, row });
    return true;
  }
  setFocusRow({ wrapper, target: row });
  focusTableRow(row);
  return true;
};

/** セル 1 つの中身を `render({ value, row })` の返却値に置き換える（例外のときは値を文字で出す） */
export const renderCellContent = ({
  cell,
  column,
  row,
  value,
}: {
  cell: HTMLTableCellElement;
  column: MdmarkTableColumn;
  row: MdmarkTableRow;
  value: MdmarkTableValue | string[];
}): void => {
  const text = cellText(value);
  cell.dataset["value"] = text;
  if (!column.render) {
    return;
  }
  try {
    const content = column.render({
      value: Array.isArray(value) ? text : value,
      row,
    });
    if (content instanceof Node) {
      cell.replaceChildren(content);
    } else if (typeof content === "string") {
      cell.textContent = content;
    } else {
      cell.textContent = text;
      console.error(
        "[mdmark] セルの中身の描き方が Node か文字列でない値を返却しました",
        content,
      );
    }
  } catch (error) {
    cell.textContent = text;
    console.error("[mdmark] セルの中身の描き方が例外を投げました", error);
  }
};

/** `render` を持つ列のセルに `data-value` を付け、中身を `render({ value, row })` の返却値に置き換える */
export const applyCellRenderers = ({
  wrapper,
  spec,
}: {
  wrapper: HTMLElement;
  spec: { columns: MdmarkTableColumn[]; rows: MdmarkTableRow[] };
}): void => {
  const rowOf = new Map(spec.rows.map((row) => [row.key, row]));
  for (const tr of wrapper.querySelectorAll<HTMLTableRowElement>(
    "tbody tr[data-key]",
  )) {
    const row = rowOf.get(tr.dataset["key"] ?? "");
    if (!row) {
      continue;
    }
    for (const [index, column] of spec.columns.entries()) {
      // 行だけを置き換える表は、読者が並べ替えた順にセルが並ぶ
      const cell = cellOfColumn({ row: tr, column: index });
      if (column.render && cell) {
        renderCellContent({
          cell,
          column,
          row,
          value: row.values[column.key] ?? null,
        });
      }
    }
  }
};

/** `pointer` で押して始めたときだけ、押した位置の文字の番号を返却する */
const pointerOffset = ({
  cell,
  mode,
  point,
}: {
  cell: HTMLTableCellElement;
  mode: MdmarkTableEditCaret;
  point: { x: number; y: number } | undefined;
}): number | undefined => {
  return mode === "pointer" && point
    ? caretOffsetAt({ cell, ...point })
    : undefined;
};

/** 編集を始めた入力欄に、`select` なら全てを選び、`pointer` なら押した位置の文字の間か末尾に入力位置を配置する */
export const placeCaret = ({
  input,
  mode,
  offset: offsetOption,
}: {
  input: HTMLInputElement;
  mode: MdmarkTableEditCaret;
  offset?: number;
}): void => {
  if (mode === "select") {
    input.select();
    return;
  }
  const length = input.value.length;
  const offset = Math.min(Math.max(offsetOption ?? length, 0), length);
  input.setSelectionRange(offset, offset);
};

/** 座標の文字の位置（ノードと、その中の文字の番号） */
type CaretPoint = { node: Node; offset: number };

/** `caretPositionFromPoint`（無いブラウザは `caretRangeFromPoint`）で座標の文字の位置を求める */
const caretPointAt = ({
  x,
  y,
}: {
  x: number;
  y: number;
}): CaretPoint | undefined => {
  // 対応ブラウザの下限（Chrome 99・Safari 16.4）は `caretPositionFromPoint` を持たず、非推奨の `caretRangeFromPoint` だけを持つ
  const doc: {
    caretPositionFromPoint?: (
      ...args: [x: number, y: number]
    ) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (...args: [x: number, y: number]) => Range | null;
  } = document;
  if (typeof doc.caretPositionFromPoint === "function") {
    const position = doc.caretPositionFromPoint(x, y);
    return position
      ? { node: position.offsetNode, offset: position.offset }
      : undefined;
  }
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(x, y);
    return range
      ? { node: range.startContainer, offset: range.startOffset }
      : undefined;
  }
  return undefined;
};

/** 文字のノードの中の `offset` 文字目の前後の文字が、座標の横の位置を含むか */
const isOverText = ({
  text,
  offset,
  x,
}: {
  text: Text;
  offset: number;
  x: number;
}): boolean => {
  const range = document.createRange();
  for (const [start, end] of [
    [offset - 1, offset],
    [offset, offset + 1],
  ] as const) {
    if (start < 0 || end > text.length) {
      continue;
    }
    range.setStart(text, start);
    range.setEnd(text, end);
    const rect = range.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right) {
      return true;
    }
  }
  return false;
};

/** 編集を始める前のセルで、押した座標がセルの文字の何文字目の後ろかを返却する。文字の上でないときは `undefined` */
export const caretOffsetAt = ({
  cell,
  x,
  y,
}: {
  cell: HTMLTableCellElement;
  x: number;
  y: number;
}): number | undefined => {
  const point = caretPointAt({ x, y });
  if (
    !point ||
    !(point.node instanceof Text) ||
    !cell.contains(point.node) ||
    !isOverText({ text: point.node, offset: point.offset, x })
  ) {
    return undefined;
  }
  let offset = point.offset;
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  for (
    let node = walker.nextNode();
    node && node !== point.node;
    node = walker.nextNode()
  ) {
    offset += node.textContent?.length ?? 0;
  }
  return offset;
};
