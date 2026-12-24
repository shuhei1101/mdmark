import { type LayoutSteps, runLayoutSteps } from "./layout-steps.logic.ts";

/** 移動先を隠さない余白を決める、留めた見出し行と集計の行の高さの CSS カスタムプロパティの名前 */
const HEAD_HEIGHT = "--mdmark-table-head-height";
const FOOT_HEIGHT = "--mdmark-table-foot-height";

/** 表と、表を行の詳細に含む外側の表を、内側から順に返却する */
const enclosingTables = (element: Element): HTMLTableElement[] => {
  const tables: HTMLTableElement[] = [];
  for (
    let table = element.closest("table");
    table;
    table = table.parentElement?.closest("table") ?? null
  ) {
    tables.push(table);
  }
  return tables;
};

/** 表の行のまとまりの高さ（無ければ 0） */
const heightOf = (section: HTMLTableSectionElement | null): number =>
  section?.getBoundingClientRect().height ?? 0;

/** 表と外側の表で最も高い見出し行と集計の行の高さを、表の CSS 変数に入れる処理を、レイアウトの書き込みと読み取りの工程に区切って返却する（外側と内側の行は同じ端に重なって留まる） */
export const stickyHeightSteps = function* (
  table: HTMLTableElement,
): LayoutSteps<void> {
  yield "read";
  const tables = enclosingTables(table);
  const head = Math.max(...tables.map(({ tHead }) => heightOf(tHead)));
  const foot = Math.max(...tables.map(({ tFoot }) => heightOf(tFoot)));
  yield "write";
  table.style.setProperty(HEAD_HEIGHT, `${String(head)}px`);
  table.style.setProperty(FOOT_HEIGHT, `${String(foot)}px`);
};

/** 要素を囲む全ての表の高さの CSS 変数を、今の大きさに合わせる。閉じていた表は大きさの変化が届く前のため、スクロールする直前に呼ぶ */
export const updateStickyHeights = (element: Element): void => {
  runLayoutSteps(enclosingTables(element).map(stickyHeightSteps));
};

/** 高さの CSS 変数を取り除く */
export const clearStickyHeights = (table: HTMLTableElement): void => {
  table.style.removeProperty(HEAD_HEIGHT);
  table.style.removeProperty(FOOT_HEIGHT);
};
