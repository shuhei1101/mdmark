import { userEvent } from "vitest/browser";
import { defined } from "../../../src/shared/narrow.logic.ts";
import {
  renderTable,
  type TableOptions,
} from "../../../src/table/table.part.ts";
import { elementOf } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import { createRootFromHtml } from "./dom.ts";

/** 描いた行を押せない表 */
export type UnpressableTable = {
  root: HTMLElement;
  wrapper: HTMLElement;
  /** 本文の行のセル（行と列の位置は 0 始まり） */
  cellAt: (place: { row: number; column: number }) => HTMLTableCellElement;
  /** 本文の行 */
  rowAt: (row: number) => HTMLTableRowElement;
};

/** タイトル・状態・担当の列を持つ、行を押せない表を描く（行のキーは `R1` から。`editable` を省くと担当の列を編集できる） */
export const createUnpressableTable = ({
  count = 3,
  editable = [2],
  lockedRows = [],
  ...extra
}: Record<string, unknown> & {
  count?: number;
  editable?: number[];
  lockedRows?: number[];
} = {}): UnpressableTable => {
  const keys = Array.from(
    { length: count },
    (...[, index]) => `R${String(index + 1)}`,
  );
  const root = createRootFromHtml(
    renderTable(
      unchecked<TableOptions>({
        kind: "data",
        features: ["sort"],
        columns: ["タイトル", "状態", "担当"],
        columnKeys: ["title", "state", "owner"],
        rows: keys.map((key) => [key, "未着手", "佐藤"]),
        rowKeys: keys,
        pressable: false,
        editable,
        lockedRows,
        ...extra,
      }),
    ),
  );
  const rowAt = (row: number): HTMLTableRowElement =>
    defined(
      root.querySelectorAll<HTMLTableRowElement>("tbody tr[data-key]")[row],
    );
  return {
    root,
    wrapper: elementOf({
      value: root.querySelector(".mdmark-table"),
      type: HTMLElement,
    }),
    rowAt,
    cellAt: ({ row, column }) => defined(rowAt(row).cells[column]),
  };
};

/** 表の前か後ろに、押せるボタンを配置する */
export const addOutsideButton = ({
  root,
  place,
}: {
  root: HTMLElement;
  place: "before" | "after";
}): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = "表の外";
  root[place](button);
  outside.push(button);
  return button;
};

const outside: HTMLElement[] = [];

/** 表の外に配置したボタンを全て取り除く */
export const removeOutsideButtons = (): void => {
  for (const button of outside.splice(0)) {
    button.remove();
  }
};

/** `tabindex="0"` の本文のセルの位置（`{行のキー}-{列の位置}`） */
export const focusableCells = (root: HTMLElement): string[] =>
  [
    ...root.querySelectorAll<HTMLTableCellElement>('tbody td[tabindex="0"]'),
  ].map(
    (cell) =>
      `${cell.closest("tr")?.dataset["key"] ?? ""}-${String(cell.cellIndex)}`,
  );

/** 本物の Tab キーを、指定した要素へフォーカスが移るまで押す（上限は 20 回） */
export const tabUntil = async (target: Element): Promise<void> => {
  for (let count = 0; count < 20; count += 1) {
    if (document.activeElement === target) {
      return;
    }
    await userEvent.keyboard("{Tab}");
  }
  throw new Error("Tab キーでフォーカスが移りません");
};
