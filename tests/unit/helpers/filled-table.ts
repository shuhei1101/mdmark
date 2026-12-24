import { defined } from "../../../src/shared/narrow.logic.ts";
import {
  type MdmarkTableColumn,
  type MdmarkTableRow,
  toTableOptions,
} from "../../../src/table/mdmark-table.logic.ts";
import {
  renderPlainTable,
  renderTable,
  type TableOptions,
} from "../../../src/table/table.part.ts";

const hosts: HTMLElement[] = [];

/** 列の数だけの列の定義（`min` は列の最小の幅。em） */
export const wideColumns = ({
  count,
  min = 10,
}: {
  count: number;
  min?: number;
}): MdmarkTableColumn[] =>
  Array.from({ length: count }, (...[, index]) => ({
    key: `c${String(index)}`,
    title: `列${String(index)}`,
    width: { min },
  }));

/** `columns` の全ての列に値を持つ、`count` 行の行のデータ */
export const filledRows = ({
  count,
  columns,
  from = 1,
  text = ({ row, column }) => `${column}-${String(row)}`,
}: {
  count: number;
  columns: MdmarkTableColumn[];
  from?: number;
  text?: (cell: { row: number; column: string }) => string;
}): MdmarkTableRow[] =>
  Array.from({ length: count }, (...[, index]) => ({
    key: `R${String(from + index)}`,
    values: Object.fromEntries(
      columns.map(({ key }) => [key, text({ row: from + index, column: key })]),
    ),
  }));

/** 表の部品の引数 */
const optionsOf = (
  args: Omit<Parameters<typeof toTableOptions>[0], "spec"> & {
    columns: MdmarkTableColumn[];
    rows: MdmarkTableRow[];
  },
): TableOptions => {
  const { columns, rows, ...rest } = args;
  return toTableOptions({
    spec: { columns, rows, features: { count: {} } },
    ...rest,
  });
};

/** 行のデータの本文の行の HTML */
export const rowsHtmlOf = (args: Parameters<typeof optionsOf>[0]): string => {
  const template = document.createElement("template");
  template.innerHTML = renderPlainTable(optionsOf(args));
  return defined(template.content.querySelector("tbody")).innerHTML;
};

/** 登録していない `mdmark-table` の要素の中に、`<mdmark-table>` と同じ構成の表を描いてページに配置する。`fill` が偽なら `data-fill` を付けない */
export const createFilledTable = ({
  height,
  width = 600,
  fill = true,
  ...args
}: Parameters<typeof optionsOf>[0] & {
  height?: number;
  width?: number;
  fill?: boolean;
}) => {
  const host = document.createElement("mdmark-table");
  host.toggleAttribute("data-fill", fill);
  host.style.width = `${String(width)}px`;
  const setHeight = (value: number): void => {
    host.style.height = `${String(value)}px`;
  };
  if (height !== undefined) {
    setHeight(height);
  }
  const options = optionsOf(args);
  const root = document.createElement("div");
  root.className = "mdmark";
  root.innerHTML = renderTable({ ...options, body: renderPlainTable(options) });
  host.append(root);
  document.body.append(host);
  hosts.push(host);
  return {
    host,
    root,
    setHeight,
    wrapper: defined(root.querySelector<HTMLElement>(".mdmark-table")),
    scroller: defined(root.querySelector<HTMLElement>(".mdmark-table-scroll")),
    table: defined(root.querySelector("table")),
  };
};

/** 配置した要素を全て取り除く */
export const removeFilledTables = (): void => {
  for (const host of hosts.splice(0)) {
    host.remove();
  }
};
