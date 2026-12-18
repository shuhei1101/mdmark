/** 段組みの HTML を返却する。列ごとの中身は `SLOT_MARKER` を指定できる */
export const renderLayoutColumns = ({
  columns: columnsOption,
}: {
  /** 列ごとの中身の HTML */
  columns: string[];
}): string => {
  const columns = columnsOption
    .map((column) => `<div class="mdmark-layout-column">${column}</div>`)
    .join("");
  return `<div class="mdmark-layout-columns" data-count="${String(columnsOption.length)}">${columns}</div>`;
};
