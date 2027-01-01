import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { watchResize } from "../shared/resize-watch.interact.ts";
import { removeHiddenText } from "../shared/text.interact.ts";
import {
  columnBounds,
  type DistributedColumn,
  distributeColumnWidths,
} from "./table.logic.ts";
import {
  fillMinHeightSteps,
  fillScrollbarWidth,
  isFillScroller,
} from "./table-fill.interact.ts";
import { insetOf } from "./table-inset.interact.ts";
import { writeColumnWidth } from "./table-resize.interact.ts";

/** 列の幅を決めるときに測る本文の行の数の上限。表の先頭から数える */
export const MEASURE_ROWS = 200;

/** はみ出す表で、表のメニューのボタンのためにスクロールする要素の右に取る場所の幅（px）。`src/index.css` の `[data-menu-space]` の規則の幅と合わせる */
export const TABLE_MENU_SPACE = 32;

/** 表のメニューのボタンの場所を取っている表の囲みに付ける属性 */
export const MENU_SPACE_ATTRIBUTE = "data-menu-space";

/** 表のメニューのボタンの余白を取る見出しのセルの class */
const MENU_PADDING_CLASS = "mdmark-th-menu-space";

/** 見出しのセルに入れる、自動で決めた列の幅の変数 */
const AUTO_WIDTH_VARIABLE = "--mdmark-auto-width";

/** 表に入れる、自動で決めた列の幅の合計の変数 */
const AUTO_TABLE_WIDTH_VARIABLE = "--mdmark-auto-table-width";

/** 見出しのセルに入れる、見出しの中身が収まる外側の幅の変数（列の幅のつまみの最小幅） */
const HEAD_WIDTH_VARIABLE = "--mdmark-column-head-width";

/** 見出しのセルに入れる、列の中身が収まる外側の幅の変数（列の幅のつまみの最小幅） */
const CONTENT_WIDTH_VARIABLE = "--mdmark-column-content-width";

/** 見出しのセルに入れる、描いたときの幅の変数（狭める下限には数えない） */
const DRAWN_WIDTH_VARIABLE = "--mdmark-column-min-width";

/** 自動で決めた幅を当てた表の属性 */
const AUTO_WIDTH_ATTRIBUTE = "data-auto-width";

/** 1 列の幅の上限を超えるため、セルの中で折り返す列の全てのセルの class */
const CAPPED_CLASS = "is-capped";

/** 半角の英数字・記号の連なり（途中で折り返せない単語） */
const HALF_WIDTH_WORD = /[\x21-\x7e]+/g;

/** 測った幅に足す端数の幅（px） */
const MEASURE_SLACK_PX = 2;

/** 表示している列 1 つを測った結果 */
export type ColumnMeasure = {
  /** 元の列の位置 */
  column: number;
  /** 最も長い行の幅（px。セルの余白と罫線を含む） */
  longest: number;
  /** 最も長い半角の単語の幅（px。セルの余白と罫線を含む） */
  longestWord: number;
  /** 見出しのセルの文字の大きさ（px） */
  em: number;
  /** 見出しのセルの中身（列名とボタン）が収まる外側の幅（px。セルの余白と罫線を含む） */
  head: number;
  /** 見出しのセルの中身のうち、ピン止めのボタンを除いた中身が収まる外側の幅（px） */
  headBare: number;
  /** セルの中身が入力欄の列か */
  input: boolean;
};

/** 同じ親の要素に配置する計測用の要素のまとまり */
type ProbeGroup = {
  /** 計測用の要素を配置する要素 */
  parent: HTMLElement;
  /** 計測用の要素 */
  probes: HTMLElement[];
};

/** 行を分ける要素（この要素の後ろで行を変える） */
export const LINE_BREAK_SELECTOR = "br, li, p";

/** セルの 1 行に入る子のノード（行内のコード・バッジ・リンクなどの要素をそのまま持つ） */
type CellLine = Node[];

/** 折り返す行内のコードの複製に付ける印。`wordsOf` はこの印の `code` の文字を 1 つの単語にする */
const WRAP_PART_ATTRIBUTE = "data-mdmark-wrap-part";

/** 複製の中の折り返す行内のコードを、最も文字数の多い部分だけを持つ複製に替える */
const narrowWrappedCodes = (clone: HTMLElement): void => {
  for (const code of clone.querySelectorAll("code.mdmark-code-wrap")) {
    let longest = "";
    for (const part of code.querySelectorAll(".mdmark-code-wrap-part")) {
      const text = part.textContent;
      if (Array.from(text).length > Array.from(longest).length) {
        longest = text;
      }
    }
    code.classList.remove("mdmark-code-wrap");
    code.setAttribute(WRAP_PART_ATTRIBUTE, "");
    code.textContent = longest;
  }
};

/** セルを、セルの中で幅を取らない文字を除いて改行（`br`・`li`・`p`）で行に分け、行ごとの子のノードを返却する。描いたセルは書き換えない */
const linesOf = (cell: HTMLElement): CellLine[] => {
  const clone = cell.cloneNode(true) as HTMLElement;
  removeHiddenText(clone);
  narrowWrappedCodes(clone);
  const lines: CellLine[] = [];
  let current: CellLine = [];
  const close = (): void => {
    if (current.some((node) => node.textContent?.trim())) {
      lines.push(current);
    }
    current = [];
  };
  const walk = (parent: Node): void => {
    for (const node of [...parent.childNodes]) {
      if (!(node instanceof Element)) {
        current.push(node);
      } else if (node.matches("br")) {
        close();
      } else if (
        node.matches(LINE_BREAK_SELECTOR) ||
        node.querySelector(LINE_BREAK_SELECTOR)
      ) {
        // 行を分ける要素を持つ要素は、中の子のノードを行に分ける
        walk(node);
        if (node.matches(LINE_BREAK_SELECTOR)) {
          close();
        }
      } else {
        current.push(node);
      }
    }
  };
  walk(clone);
  close();
  return lines;
};

/** 行内のコードの中の半角の単語を、そのコードの要素の複製で返却する。折り返す部分の印を持つ複製は、文字全体を 1 つの単語にする */
const codeWordsOf = (code: Element): Element[] => {
  const text = code.textContent;
  const words = code.hasAttribute(WRAP_PART_ATTRIBUTE)
    ? [text]
    : (text.match(HALF_WIDTH_WORD) ?? []);
  return words.map((word) => {
    const clone = code.cloneNode(false) as Element;
    clone.removeAttribute(WRAP_PART_ATTRIBUTE);
    clone.textContent = word;
    return clone;
  });
};

/** 行の中の半角の単語。行内のコードの中の単語は、そのコードの要素の複製で返却する */
const wordsOf = (line: CellLine): Array<string | Element> => {
  const words: Array<string | Element> = [];
  let text = "";
  const walk = (nodes: Node[]): void => {
    for (const node of nodes) {
      if (node instanceof Element && node.matches("code")) {
        text += " ";
        words.push(...codeWordsOf(node));
      } else if (node instanceof Element) {
        walk([...node.childNodes]);
      } else {
        text += node.textContent ?? "";
      }
    }
  };
  walk(line);
  return [...words, ...(text.match(HALF_WIDTH_WORD) ?? [])];
};

/** セルの中に文字か要素を折り返さずに配置して幅を測る、計測用の要素 */
const probeOf = (content: string | Node | Node[]): HTMLElement => {
  const probe = document.createElement("span");
  probe.style.cssText =
    "position:absolute;visibility:hidden;white-space:nowrap";
  if (Array.isArray(content)) {
    probe.append(...content.map((node) => node.cloneNode(true)));
  } else {
    probe.append(content);
  }
  return probe;
};

/** 見出しのセルの中身（列名とボタン）を折り返さずに配置して幅を測る、計測用の要素。中身が無いセルは行ごとの要素にする。ピン止めのボタンは `withPin` のとき出し、そうでなければ除く */
const headProbes = ({
  cell,
  withPin,
}: {
  cell: HTMLElement;
  withPin: boolean;
}): HTMLElement[] => {
  const content = cell.querySelector<HTMLElement>(":scope > .mdmark-th");
  if (!content) {
    return linesOf(cell).map(probeOf);
  }
  const probe = content.cloneNode(true) as HTMLElement;
  removeHiddenText(probe);
  for (const pin of probe.querySelectorAll<HTMLElement>(".mdmark-pin")) {
    if (withPin) {
      pin.hidden = false;
    } else {
      pin.remove();
    }
  }
  probe.style.cssText =
    "position:absolute;visibility:hidden;white-space:nowrap;width:max-content";
  return [probe];
};

/** 全ての計測用の要素を配置してから幅をまとめて取得し、最後にまとめて取り除く。まとまりごとに幅（px）の並びを返却する */
const measureGroups = function* (
  groups: ProbeGroup[],
): LayoutSteps<number[][]> {
  yield "write";
  for (const { parent, probes } of groups) {
    parent.append(...probes);
  }
  yield "read";
  const widths = groups.map(({ probes }) =>
    probes.map((probe) => probe.getBoundingClientRect().width),
  );
  yield "write";
  for (const { probes } of groups) {
    for (const probe of probes) {
      probe.remove();
    }
  }
  return widths;
};

/** 測った幅のうち最も広いものに、余白と罫線と端数を加えて切り上げた幅（px）。幅が無ければ 0 */
const outerWidth = ({
  widths,
  padding,
}: {
  widths: number[];
  padding: number;
}): number =>
  widths.length === 0 ? 0 : Math.ceil(Math.max(...widths) + padding);

/** 見出しのセルの中身の幅（中身が無ければ 0）に、余白と罫線と端数を加えて切り上げた幅（px） */
const headOuterWidth = ({
  widths,
  padding,
}: {
  widths: number[];
  padding: number;
}): number => Math.ceil(Math.max(0, ...widths) + padding);

/** 入力欄・選択欄の値と選択肢の文字の並びと、入力欄の左右の余白と罫線の幅（入力欄が無ければ `undefined`） */
const controlTextsOf = (
  cell: HTMLElement,
): { texts: string[]; padding: number } | undefined => {
  const controls = [
    ...cell.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >("input, select, textarea"),
  ];
  if (controls.length === 0) {
    return undefined;
  }
  return {
    texts: controls.flatMap((control) =>
      control instanceof HTMLSelectElement
        ? [...control.options].map((option) => option.text)
        : [control.value],
    ),
    padding: Math.max(...controls.map(insetOf)),
  };
};

/** セル 1 つの測る行と単語と余白（入力欄のセルは値と選択肢の文字を行にし、入力欄の余白を足す） */
const cellMeasureOf = (
  cell: HTMLElement,
): {
  lines: Array<string | CellLine>;
  words: Array<string | Element>;
  padding: number;
  input: boolean;
} => {
  const padding = insetOf(cell) + MEASURE_SLACK_PX;
  const controls = controlTextsOf(cell);
  if (controls) {
    return {
      lines: controls.texts.filter((text) => text !== ""),
      words: [],
      padding: padding + controls.padding,
      input: true,
    };
  }
  const lines = linesOf(cell);
  return { lines, words: lines.flatMap(wordsOf), padding, input: false };
};

/** 本文の行のうち、列と 1 対 1 の行を先頭から `MEASURE_ROWS` 行まで返却する */
const measuredRows = ({
  table,
  columnCount,
}: {
  table: HTMLTableElement;
  columnCount: number;
}): HTMLTableRowElement[] =>
  [...(table.tBodies[0]?.rows ?? [])]
    .filter(
      (row) =>
        !row.classList.contains("mdmark-row-detail") &&
        !row.classList.contains("mdmark-table-empty") &&
        row.cells.length === columnCount,
    )
    .slice(0, MEASURE_ROWS);

/** 列を表示しているか（`hidden` でなく、狭い幅で隠していない） */
const isShownHead = (head: HTMLTableCellElement): boolean =>
  !head.hidden && !head.classList.contains("is-narrow-hidden");

/** 行の元の列の位置のセル（列を並べ替えた後もセルの `data-col` で参照する。無ければ今の並びの位置） */
export const cellOfColumn = ({
  row,
  column,
}: {
  row: HTMLTableRowElement;
  column: number;
}): HTMLTableCellElement | undefined => {
  const cell = row.cells[column];
  const numbered = (candidate: HTMLTableCellElement): boolean =>
    candidate.dataset["col"] === String(column);
  return cell && (cell.dataset["col"] === undefined || numbered(cell))
    ? cell
    : [...row.cells].find(numbered);
};

/** 表示している列ごとに、最も長い行の幅と最も長い半角の単語の幅と見出しの中身が収まる幅を測って返却する */
export const measureColumns = function* ({
  table,
  headCells,
  menuPadding,
}: {
  table: HTMLTableElement;
  headCells: HTMLTableCellElement[];
  /** 表のメニューのボタンの余白を付けた列の位置と、増えた余白の幅（px）。見出しの幅に含めない */
  menuPadding?: { column: number; width: number } | undefined;
}): LayoutSteps<ColumnMeasure[]> {
  yield "read";
  const rows = measuredRows({ table, columnCount: headCells.length });
  // 計測用の要素を配置する前に、行の分け方と余白・罫線・文字の大きさを全て取得する
  const columns = headCells.flatMap((...[head, column]) => {
    if (!isShownHead(head)) {
      return [];
    }
    const cells = rows.flatMap((row) => {
      const cell = cellOfColumn({ row, column });
      return cell ? [{ cell, ...cellMeasureOf(cell) }] : [];
    });
    return [
      {
        column,
        head,
        headPadding:
          insetOf(head) +
          MEASURE_SLACK_PX -
          (menuPadding?.column === column ? menuPadding.width : 0),
        em: Number.parseFloat(getComputedStyle(head).fontSize),
        cells,
      },
    ];
  });
  const groups = columns.flatMap(({ head, cells }) => [
    { parent: head, probes: headProbes({ cell: head, withPin: true }) },
    { parent: head, probes: headProbes({ cell: head, withPin: false }) },
    ...cells.flatMap(({ cell, lines, words }) => [
      { parent: cell, probes: lines.map((line) => probeOf(line)) },
      { parent: cell, probes: words.map(probeOf) },
    ]),
  ]);
  const widths = yield* measureGroups(groups);
  let next = 0;
  const take = (): number[] => widths[next++] ?? [];
  return columns.map(({ column, headPadding, em, cells }) => {
    const head = headOuterWidth({ widths: take(), padding: headPadding });
    const headBare = headOuterWidth({ widths: take(), padding: headPadding });
    let longest = headBare;
    let longestWord = 0;
    for (const { padding } of cells) {
      longest = Math.max(longest, outerWidth({ widths: take(), padding }));
      longestWord = Math.max(
        longestWord,
        outerWidth({ widths: take(), padding }),
      );
    }
    return {
      column,
      longest,
      longestWord,
      em,
      head,
      headBare,
      input: cells.some((cell) => cell.input),
    };
  });
};

/** 囲みの `data-width`（`{位置}:{min}-{max}` を空白で区切った並び）を列ごとの範囲にする */
const readWidthRanges = (
  value: string | undefined,
): Map<number, { min?: number; max?: number }> => {
  const ranges = new Map<number, { min?: number; max?: number }>();
  for (const item of (value ?? "").split(/\s+/).filter(Boolean)) {
    const [column, range] = item.split(":");
    const [min, max] = (range ?? "").split("-");
    ranges.set(Number(column), {
      ...(min ? { min: Number(min) } : {}),
      ...(max ? { max: Number(max) } : {}),
    });
  }
  return ranges;
};

/** 囲みの `data-long` を列の位置の集まりにする */
const readLongColumns = (value: string | undefined): Set<number> =>
  new Set(
    (value ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((item) => Number(item)),
  );

/** 見出しのセルごとの、描いたときの幅の変数を除いて測ったセルの最小の幅（外側の幅。px）と、`withMenu` が真なら、表のメニューのボタンの余白を付けたときに増える幅（px）。余白を取る class は全てのセルから取り除く */
const cellMinWidths = function* ({
  headCells,
  withMenu,
}: {
  headCells: HTMLTableCellElement[];
  withMenu: boolean;
}): LayoutSteps<{ minimums: number[]; menuPaddings: number[] }> {
  const drawn = headCells.map((head) =>
    head.style.getPropertyValue(DRAWN_WIDTH_VARIABLE),
  );
  for (const head of headCells) {
    head.style.removeProperty(DRAWN_WIDTH_VARIABLE);
    head.classList.toggle(MENU_PADDING_CLASS, withMenu);
  }
  yield "read";
  const measured = headCells.map((head) => ({
    minWidth: Number.parseFloat(getComputedStyle(head).minWidth) || 0,
    padding: insetOf(head),
  }));
  yield "write";
  headCells.forEach((...[head, column]) => {
    const value = drawn[column];
    if (value) {
      head.style.setProperty(DRAWN_WIDTH_VARIABLE, value);
    }
    head.classList.remove(MENU_PADDING_CLASS);
  });
  yield "read";
  const paddings = headCells.map(insetOf);
  return {
    minimums: measured.map(
      (...[{ minWidth }, column]) => minWidth + (paddings[column] ?? 0),
    ),
    menuPaddings: measured.map(
      (...[{ padding }, column]) => padding - (paddings[column] ?? 0),
    ),
  };
};

/** 列の幅を自動で決める処理の引数 */
export type AutoColumnWidthsOptions = {
  /** 表の囲み（`div.mdmark-table`） */
  wrapper: HTMLElement;
  /** 表を包む要素（`div.mdmark-table-scroll`） */
  scroller: HTMLElement;
  /** 列ごとの最下段の見出しのセル */
  headCells: HTMLTableCellElement[];
  /** 長文の列の最小の幅（em） */
  longColumnMin: number;
  /** 1 列の幅の上限を決める割合（表の見える幅に掛ける） */
  columnMaxRatio: number;
  /** 幅を入れた後に進める、工程に区切った処理を返却する */
  onApply?: () => LayoutSteps<void>;
  /** 列の幅を決めた（決め直した）後だけ、`onApply` の後に呼ぶ */
  onDecided?: () => LayoutSteps<void>;
  /** 表のメニューのボタンを持つ表の、最も右の見えている列の元の位置（ボタンの無い表は省くか `undefined`） */
  menuColumn?: () => number | undefined;
  /** 表のメニューのボタンの場所の有無を変えない間（つまみのドラッグ中）か */
  menuSpaceFixed?: () => boolean;
};

/** 表の見える幅のうち列に分ける幅と、1 列の幅の上限（px） */
type WidthSplit = { available: number; cap: number };

/** 表のメニューのボタンの場所を取らないときに表が使用できる幅と、表の左右の枠線の幅（px） */
type TableSpace = { inner: number; border: number };

/** 表のメニューのボタンの余白を取る列の位置と、余白の幅（px） */
type MenuTarget = { column: number; width: number };

/** 列の幅の計算と書き込みに使用する、測った値 */
type PlanInputs = {
  space: TableSpace;
  columns: ColumnMeasure[];
  menu: MenuTarget | undefined;
  /** つまみで変えた列の、元の列の位置ごとの幅（px） */
  resized: Map<number, number>;
};

/** 列の幅の計算の結果 */
type WidthPlan = {
  /** 表のメニューのボタンの場所を取った幅で計算したか */
  reserved: boolean;
  /** 見出しの下限にピン止めのボタンの幅を含めたか */
  withPin: boolean;
  bounds: DistributedColumn[];
} & ReturnType<typeof distributeColumnWidths>;

/** 列の幅を自動で決める処理の操作 */
export type AutoColumnWidths = {
  refresh: () => LayoutSteps<void>;
  columnsChanged: () => LayoutSteps<void>;
  /** 表示している列の幅を、今の見える幅で決め直す（狭い幅で隠す列が変わった後に呼ぶ） */
  redistribute: () => LayoutSteps<void>;
  /** 測った値を捨て、今のセルを測り直してから決め直す（本文の行を置き換えた後に呼ぶ） */
  remeasure: () => LayoutSteps<void>;
  /** 上限まで狭めた列の、狭める前の最小の幅（ほかの列は `undefined`） */
  uncappedWidth: (column: number) => number | undefined;
  /** 列の最も長い行の幅（測っていない列は `undefined`） */
  naturalWidth: (column: number) => number | undefined;
  detach: () => void;
};

/** 折りたたむ表の折り畳み */
type Fold = {
  details: HTMLDetailsElement;
  /** 折り畳みの枠線と中身の余白の幅（px）。閉じている間に呼ぶと、中身のレイアウトを計算させる */
  inset: () => number;
  /** 枠の状態（枠線を引いた幅と文字の大きさ）。閉じている間も、中身のレイアウトを計算させない */
  frame: () => string;
};

/** 折りたたむ表の折り畳み。折りたたまない表は `undefined` */
const foldOf = ({
  wrapper,
  scroller,
}: {
  wrapper: HTMLElement;
  scroller: HTMLElement;
}): Fold | undefined => {
  const body = scroller.parentElement;
  const details = body?.parentElement;
  const box = details?.parentElement;
  return body?.classList.contains("mdmark-fold-body") === true &&
    details instanceof HTMLDetailsElement &&
    box?.parentElement === wrapper
    ? {
        details,
        inset: () => insetOf(box) + insetOf(body),
        frame: () =>
          `${String(wrapper.clientWidth - insetOf(box))} ${getComputedStyle(box).fontSize}`,
      }
    : undefined;
};

// まず表のメニューのボタンの場所を取らずに計算し、はみ出す場合のみ、場所を取った幅で 1 回計算し直す。場所の有無と幅は、同じ書き込みの工程で書き込む
/** 列の中身の幅を測って列の幅を決め、見出しのセルと表の CSS 変数に入れる */
export const attachAutoColumnWidths = function* ({
  table,
  options,
}: {
  table: HTMLTableElement;
  options: AutoColumnWidthsOptions;
}): LayoutSteps<AutoColumnWidths> {
  const {
    wrapper,
    scroller,
    headCells,
    longColumnMin,
    columnMaxRatio,
    onApply,
    onDecided,
    menuColumn,
    menuSpaceFixed,
  } = options;
  const long = readLongColumns(wrapper.dataset["long"]);
  const ranges = readWidthRanges(wrapper.dataset["width"]);
  // 元の列の位置ごとの測った値。隠していて測れなかった列は、表示したときに測る
  const measures = new Map<number, ColumnMeasure>();
  // 元の列の位置ごとの、見出しの中身が収まる外側の幅（px）。列の最小の幅の下限にする
  const headMins = new Map<number, number>();
  // 元の列の位置ごとの、ピン止めのボタンを除いた見出しの中身が収まる外側の幅（px）。表がボタン無しで収まるときの最小の幅の下限にする
  const headBareMins = new Map<number, number>();
  // 元の列の位置ごとに自動で決めた幅（外側の幅。px）。つまみで変えた列は、戻したときのために前の幅を残す
  const assigned = new Map<number, number>();
  // 元の列の位置ごとの、つまみで幅を変える前のセルの最小の幅（外側の幅。px）。上限まで狭める列の下限にする
  const { minimums: cellMins, menuPaddings } = yield* cellMinWidths({
    headCells,
    withMenu: menuColumn?.() !== undefined,
  });
  // 上限まで狭めた列の、元の列の位置ごとの狭める前の最小の幅（px）
  const uncapped = new Map<number, number>();
  let lastWidth: number | undefined;
  // 要素の高さに収めた表の、列の幅を決めたときの縦のスクロールバーの幅と、包む要素と表の高さ（px）
  let scrollbar = 0;
  let fillHeights = { scroller: 0, table: 0 };
  const fold = foldOf({ wrapper, scroller });
  // 折りたたむ表の、折り畳みの中身の余白を読み取ったときの枠の状態と内側の幅（px）
  let lastInner: { frame: string; width: number } | undefined;

  /** 表のメニューのボタンの場所を取らないときに、表が使用できる幅（px）。折りたたむ表では、囲みの幅から折りたたみの枠線と余白を引く（折りたたみ自身の幅は、中の表の幅と開閉で変わる） */
  const innerWidth = (): number => {
    const outer = wrapper.clientWidth;
    if (outer === 0 || fold === undefined) {
      return outer;
    }
    const width = outer - fold.inset();
    lastInner = { frame: fold.frame(), width };
    return width;
  };

  /** 大きさの変化の通知で使用する内側の幅（px）。折りたたみが閉じていて、枠の状態が前に余白を読み取ったときと同じなら、余白を読み取らずに前の幅を返却する */
  const notifiedWidth = (): number =>
    fold?.details.open === false && lastInner?.frame === fold.frame()
      ? lastInner.width
      : innerWidth();

  /** 要素の高さに収めた表の、縦のスクロールバーの幅と、包む要素と表の高さを記録する（収めない表は何もしない） */
  const recordFillSteps = function* (): LayoutSteps<void> {
    if (!isFillScroller(scroller)) {
      return;
    }
    yield "read";
    // スクロールバーが無いものとして幅を決めてから、出る場合のみ、その幅を引いて決め直す。前の結果に依存させず、境目の幅で 2 つの幅を往復させない
    scrollbar = fillScrollbarWidth(scroller);
    fillHeights = {
      scroller: scroller.offsetHeight,
      table: table.offsetHeight,
    };
  };

  /** 要素の高さに収めた表で、縦のスクロールバーの有無が変わったか、スクロールバーを出さずに収まる可能性のある高さの変化があったか */
  const isFillChanged = (): boolean => {
    if (!isFillScroller(scroller) || menuSpaceFixed?.() === true) {
      return false;
    }
    return (
      fillScrollbarWidth(scroller) !== scrollbar ||
      (scrollbar > 0 &&
        (scroller.offsetHeight !== fillHeights.scroller ||
          table.offsetHeight !== fillHeights.table))
    );
  };

  /** 表のメニューのボタンの余白を取る列（ボタンの無い表は `undefined`） */
  const menuTarget = (): MenuTarget | undefined => {
    const column = menuColumn?.();
    return column === undefined
      ? undefined
      : { column, width: menuPaddings[column] ?? 0 };
  };

  /** 今、表のメニューのボタンの余白を付けている列 */
  const paddedTarget = (): MenuTarget | undefined => {
    const column = headCells.findIndex((head) =>
      head.classList.contains(MENU_PADDING_CLASS),
    );
    return column === -1
      ? undefined
      : { column, width: menuPaddings[column] ?? 0 };
  };

  /** 上限まで狭めた列の全てのセルに `is-capped` を付け、ほかの列から解除する */
  const markCapped = (): void => {
    for (const row of table.rows) {
      if (!row.querySelector(`.${CAPPED_CLASS}`) && uncapped.size === 0) {
        continue;
      }
      for (const [column, head] of headCells.entries()) {
        const cell =
          head.parentElement === row ? head : bodyCellOf({ row, column });
        cell?.classList.toggle(CAPPED_CLASS, uncapped.has(column));
      }
    }
  };

  /** 本文と集計の行のうち、列と 1 対 1 の行のその列のセル */
  const bodyCellOf = ({
    row,
    column,
  }: {
    row: HTMLTableRowElement;
    column: number;
  }): HTMLTableCellElement | undefined =>
    row.parentElement === table.tHead ||
    row.classList.contains("mdmark-row-detail") ||
    row.classList.contains("mdmark-table-empty")
      ? undefined
      : cellOfColumn({ row, column });

  /** 見出しのセルの中身が収まる外側の幅を、列の最小の幅の下限と `--mdmark-column-head-width` に入れる */
  const writeHeadWidth = ({
    column,
    width,
  }: {
    column: number;
    width: number;
  }): void => {
    headMins.set(column, width);
    headCells[column]?.style.setProperty(
      HEAD_WIDTH_VARIABLE,
      `${String(width)}px`,
    );
  };

  /** 表示している列の測った値を返却する。まだ測っていない列があれば測る */
  const shownMeasures = function* (): LayoutSteps<ColumnMeasure[]> {
    const shown = headCells.flatMap((...[head, column]) =>
      isShownHead(head) ? [column] : [],
    );
    if (shown.some((column) => !measures.has(column))) {
      for (const measure of yield* measureColumns({
        table,
        headCells,
        menuPadding: paddedTarget(),
      })) {
        if (!measures.has(measure.column)) {
          measures.set(measure.column, measure);
          writeHeadWidth({ column: measure.column, width: measure.head });
          headBareMins.set(measure.column, measure.headBare);
        }
      }
    }
    return shown.flatMap((column) => {
      const measure = measures.get(column);
      return measure ? [measure] : [];
    });
  };

  /** つまみで幅を変えた列の外側の幅（px）。`writeColumnWidth` が入れたインラインの `width` */
  const resizedWidth = (head: HTMLTableCellElement): number => {
    const width = Number.parseFloat(head.style.width);
    return Number.isNaN(width) ? head.offsetWidth : width;
  };

  /** 列の見出しの中身が収まる外側の幅（px）。`withPin` が偽のときは、ピン止めのボタンを除く */
  const headMinOf = ({
    column,
    withPin,
  }: {
    column: number;
    withPin: boolean;
  }): number => (withPin ? headMins : headBareMins).get(column) ?? 0;

  /** 幅を指定していない場合の、列ごとの最小の幅と望む幅を、測った値から決める。`withPin` が偽のときは、見出しの下限をピン止めのボタンを除いた幅にする。`menu` を指定すると、その列の見出しの下限に表のメニューのボタンの余白を加える */
  const naturalBoundsOf = ({
    columns,
    withPin = true,
    menu,
  }: {
    columns: ColumnMeasure[];
    withPin?: boolean;
    menu?: MenuTarget | undefined;
  }): DistributedColumn[] =>
    columns.map(({ column, longest, longestWord, em, input }) => {
      const nowrap =
        headCells[column]?.classList.contains("mdmark-wide") === true;
      const range = ranges.get(column);
      const bound = columnBounds({
        nowrap,
        long: long.has(column),
        ...(range ? { range } : {}),
        longest,
        longestWord,
        em,
        longColumnMin,
      });
      const padding = menu?.column === column ? menu.width : 0;
      const headMin = headMinOf({ column, withPin }) + padding;
      return {
        ...bound,
        min: Math.max(bound.min, headMin),
        wanted: Math.max(bound.wanted, headMin),
        cappable: !nowrap && !input,
        floor: Math.max(headMin, (cellMins[column] ?? 0) + padding),
      };
    });

  /** 読者がつまみで幅を変えた列か */
  const isResized = (column: number): boolean =>
    headCells[column]?.classList.contains("is-resized") === true;

  /** 列の中身が収まる幅（折り返さない列は最も長い行、折り返す列は最も長い半角の単語）を、つまみの最小幅として `--mdmark-column-content-width` に入れる。つまみで変えた列は前に入れた値を残し、上限まで狭めた列は中身の幅より狭くできるように解除する */
  const writeContentWidths = ({
    columns,
    bounds,
  }: {
    columns: ColumnMeasure[];
    bounds: DistributedColumn[];
  }): void => {
    columns.forEach((...[{ column, longest, longestWord }, index]) => {
      const bound = bounds[index];
      if (uncapped.has(column)) {
        headCells[column]?.style.removeProperty(CONTENT_WIDTH_VARIABLE);
      } else if (bound && !isResized(column)) {
        const width = bound.wraps ? longestWord : longest;
        headCells[column]?.style.setProperty(
          CONTENT_WIDTH_VARIABLE,
          `${String(Math.ceil(width))}px`,
        );
      }
    });
  };

  /** つまみで幅を変えた、表示している列の外側の幅（px） */
  const measureResized = (): Map<number, number> =>
    new Map(
      headCells.flatMap(
        (...[head, column]): Array<[number, number]> =>
          isShownHead(head) && head.classList.contains("is-resized")
            ? [[column, resizedWidth(head)]]
            : [],
      ),
    );

  /** 表示している列の幅（つまみで変えた列は `resized` の幅）の合計（px） */
  const shownTotal = (resized: Map<number, number>): number =>
    headCells.reduce((...[sum, head, column]) => {
      if (!isShownHead(head)) {
        return sum;
      }
      return sum + (resized.get(column) ?? assigned.get(column) ?? 0);
    }, 0);

  /** 表の幅を、表示している列の幅の合計にする */
  const writeTotal = (resized: Map<number, number>): void => {
    table.style.setProperty(
      AUTO_TABLE_WIDTH_VARIABLE,
      `${String(shownTotal(resized))}px`,
    );
  };

  /** 自動で決めた列の幅を記録し、見出しのセルの変数に入れる */
  const assignWidth = ({
    column,
    width,
  }: {
    column: number;
    width: number;
  }): void => {
    assigned.set(column, width);
    headCells[column]?.style.setProperty(
      AUTO_WIDTH_VARIABLE,
      `${String(width)}px`,
    );
  };

  /** 見出しのセルに表のメニューのボタンの余白を付けるか外し、見出しの中身が収まる幅に余白を加える */
  const writeMenuPadding = ({
    column,
    head,
    padded,
  }: {
    column: number;
    head: HTMLTableCellElement;
    padded: boolean;
  }): void => {
    const padding = menuPaddings[column] ?? 0;
    head.classList.toggle(MENU_PADDING_CLASS, padded);
    const headMin = headMins.get(column);
    if (headMin !== undefined) {
      head.style.setProperty(
        HEAD_WIDTH_VARIABLE,
        `${String(headMin + (padded ? padding : 0))}px`,
      );
    }
  };

  /** 表のメニューのボタンの場所の有無を囲みに、余白を見出しのセルに入れる */
  const writeMenuSpace = ({
    menu,
    reserved,
  }: {
    menu: MenuTarget;
    reserved: boolean;
  }): void => {
    wrapper.toggleAttribute(MENU_SPACE_ATTRIBUTE, reserved);
    for (const [column, head] of headCells.entries()) {
      writeMenuPadding({
        column,
        head,
        padded: !reserved && column === menu.column,
      });
    }
  };

  /** 表のメニューのボタンの場所を取らない表で、余白を取る列が見出しの中身と余白より狭ければ、収まる幅まで広げる */
  const widenMenuColumn = ({
    minimum,
    column,
    resized,
  }: {
    minimum: number;
    column: number;
    resized: Map<number, number>;
  }): void => {
    const current = resized.get(column);
    const head = headCells[column];
    if (current !== undefined && head && current < minimum) {
      writeColumnWidth({ cell: head, width: minimum });
      resized.set(column, minimum);
    }
    if ((assigned.get(column) ?? minimum) < minimum) {
      assignWidth({ column, width: Math.ceil(minimum) });
    }
  };

  /** 表が使用できる幅を、`count` 列に分ける幅と 1 列の幅の上限にする。`reserved` が真なら、表のメニューのボタンの場所を除く */
  const splitOf = ({
    space,
    count,
    reserved,
  }: {
    space: TableSpace;
    count: number;
    reserved: boolean;
  }): WidthSplit => {
    const visible = space.inner - (reserved ? TABLE_MENU_SPACE : 0);
    return {
      available: visible - space.border - count,
      cap: visible * columnMaxRatio,
    };
  };

  /** 場所を取るか取らないかを決めた幅で、列の幅を計算する。ピン止めのボタンを含む見出しの幅で収まらず、ボタンを除いた幅なら収まるときは、ボタンを除いた幅で計算する（表が収まるとボタンは出ないため）。つまみで変えた幅は数えない。`drawn` を指定すると、列の最小の幅を描かれた幅まで広げる */
  const planOf = ({
    space,
    columns,
    menu,
    reserved,
    drawn,
  }: {
    space: TableSpace;
    columns: ColumnMeasure[];
    menu: MenuTarget | undefined;
    reserved: boolean;
    drawn?: Map<number, number> | undefined;
  }): WidthPlan => {
    const split = splitOf({ space, count: columns.length, reserved });
    const planWith = (withPin: boolean): WidthPlan => {
      const natural = naturalBoundsOf({
        columns,
        withPin,
        menu: reserved ? undefined : menu,
      });
      const bounds = natural.map((...[bound, index]) => {
        const width = drawn?.get(columns[index]?.column ?? -1);
        return width === undefined
          ? bound
          : {
              ...bound,
              min: Math.max(bound.min, width),
              wanted: Math.max(bound.wanted, width),
              floor: Math.max(bound.floor ?? 0, width),
            };
      });
      return {
        reserved,
        withPin,
        bounds,
        ...distributeColumnWidths({ columns: bounds, ...split }),
      };
    };
    const pinned = planWith(true);
    if (!pinned.overflow) {
      return pinned;
    }
    const bare = planWith(false);
    return bare.overflow ? pinned : bare;
  };

  /** 表のメニューのボタンの場所が要るか。つまみで変えた列が無ければ、場所を取らない計算（`plain`）ではみ出すかで決め、あれば、変えた幅で描いた表がはみ出すかで決める */
  const needsMenuSpace = ({
    space,
    columns,
    menu,
    plain,
    resized,
  }: {
    space: TableSpace;
    columns: ColumnMeasure[];
    menu: MenuTarget;
    plain: WidthPlan;
    resized: Map<number, number>;
  }): boolean => {
    if (resized.size === 0 && plain.overflow) {
      return true;
    }
    const minimum = headMinOf({ ...menu, withPin: plain.withPin }) + menu.width;
    const totalOf = (
      widthOf: (item: { column: number; index: number }) => number,
    ): number =>
      columns.reduce((...[sum, { column }, index]) => {
        const width = resized.get(column) ?? widthOf({ column, index });
        return (
          sum + (column === menu.column ? Math.max(width, minimum) : width)
        );
      }, 0);
    const room = space.inner - space.border;
    return (
      totalOf(({ index }) => Math.ceil(plain.widths[index] ?? 0)) > room ||
      totalOf(({ column }) => assigned.get(column) ?? 0) > room
    );
  };

  /** 場所の有無を決めて入れ、場所を取らない表では余白を取る列を収まる幅にする */
  const settleMenuSpace = (args: {
    space: TableSpace;
    columns: ColumnMeasure[];
    menu: MenuTarget;
    plain: WidthPlan;
    resized: Map<number, number>;
  }): void => {
    const { menu, plain, resized } = args;
    const reserved = needsMenuSpace(args);
    writeMenuSpace({ menu, reserved });
    if (!reserved) {
      widenMenuColumn({
        column: menu.column,
        minimum: headMinOf({ ...menu, withPin: plain.withPin }) + menu.width,
        resized,
      });
    }
  };

  /** 計算した列の幅を見出しのセルに入れる。つまみで変えた列にも、幅の指定を解除したときのために入れる */
  const writeWidths = ({
    columns,
    plan,
  }: {
    columns: ColumnMeasure[];
    plan: WidthPlan;
  }): void => {
    columns.forEach((...[{ column }, index]) => {
      assignWidth({ column, width: Math.ceil(plan.widths[index] ?? 0) });
    });
  };

  /** 描いたピン止めのボタンを全て隠す（描かれた幅にボタンを数えないため） */
  const hidePins = (): void => {
    for (const head of headCells) {
      for (const pin of head.querySelectorAll<HTMLElement>(".mdmark-pin")) {
        pin.hidden = true;
      }
    }
  };

  /** 計算した列の幅と、上限まで狭めた列・つまみの最小幅を入れる */
  const commitPlan = ({
    columns,
    plan,
  }: {
    columns: ColumnMeasure[];
    plan: WidthPlan;
  }): void => {
    if (!plan.withPin) {
      hidePins();
    }
    writeWidths({ columns, plan });
    uncapped.clear();
    for (const index of plan.capped) {
      const column = columns[index]?.column;
      const bound = plan.bounds[index];
      if (column !== undefined && bound) {
        uncapped.set(column, bound.min);
      }
    }
    markCapped();
    writeContentWidths({ columns, bounds: plan.bounds });
  };

  /** 表が使用できる幅（縦のスクロールバーの幅 `bar` を除く）と、表の左右の枠線の幅を測る */
  const measureSpace = (bar: number): TableSpace => {
    const style = getComputedStyle(table);
    return {
      inner: Math.max(0, innerWidth() - bar),
      border:
        Number.parseFloat(style.borderLeftWidth) +
        Number.parseFloat(style.borderRightWidth),
    };
  };

  /** 入れた幅より広く描かれた列の、描かれた幅（つまみで変えた列を除く） */
  const measureWidened = (): Map<number, number> => {
    if (fold?.details.open === false) {
      // Chromium は、閉じた `details` の中の文字の大きさが変わった後の最初の読み取りで、幅を入れる前の値を返却する
      table.getBoundingClientRect();
    }
    return new Map(
      headCells.flatMap((...[head, column]): Array<[number, number]> => {
        const drawn = head.offsetWidth;
        return !isShownHead(head) ||
          isResized(column) ||
          drawn <= (assigned.get(column) ?? 0) + 1
          ? []
          : [[column, drawn]];
      }),
    );
  };

  /** 計算した列の幅を入れ、表のメニューのボタンの場所の有無を決めて、表の幅を入れる */
  const writePlan = ({
    used,
    ...args
  }: PlanInputs & { plain: WidthPlan; used: WidthPlan }): void => {
    const { columns, menu, resized } = args;
    commitPlan({ columns, plan: used });
    if (menu) {
      settleMenuSpace({ ...args, menu });
    }
    writeTotal(resized);
  };

  /** 入れた幅より広く描かれた列を、描かれた幅を最小の幅にして分け直す。場所を取らない表がこの計算で初めてはみ出したときは、場所を取る幅で計算し直す */
  const redistributeWidened = ({
    drawn,
    reserved,
    ...inputs
  }: PlanInputs & { drawn: Map<number, number>; reserved: boolean }): void => {
    const { columns, menu, resized } = inputs;
    const padded = paddedTarget();
    const bareDrawn = new Map(
      [...drawn].map(([column, width]): [number, number] => [
        column,
        width - (column === padded?.column ? padded.width : 0),
      ]),
    );
    const next = planOf({
      ...inputs,
      reserved,
      drawn: reserved ? bareDrawn : drawn,
    });
    if (menu && !reserved && next.overflow) {
      const used = planOf({ ...inputs, reserved: true, drawn: bareDrawn });
      writePlan({ ...inputs, plain: next, used });
    } else {
      writeWidths({ columns, plan: next });
      writeTotal(resized);
    }
  };

  /** 測った値で列の幅を決めて入れる。入れた幅より広く描かれた列（見出しのボタンの幅など）は、描かれた幅を最小の幅にして分け直す。表のメニューのボタンの場所は、場所を取らない幅で計算した表がはみ出すかで、列の幅と一緒に決める */
  const decideSteps = function* (inputs: PlanInputs): LayoutSteps<void> {
    const { menu } = inputs;
    yield "write";
    const plain = planOf({ ...inputs, reserved: false });
    const used =
      menu && plain.overflow ? planOf({ ...inputs, reserved: true }) : plain;
    table.setAttribute(AUTO_WIDTH_ATTRIBUTE, "");
    writePlan({ ...inputs, plain, used });
    yield "read";
    const drawn = measureWidened();
    if (drawn.size > 0) {
      yield "write";
      redistributeWidened({ ...inputs, drawn, reserved: used.reserved });
    }
  };

  /** 要素の高さに収めた表が縦のスクロールバーを出したら、その幅を除いて列の幅を決め直す（収めない表は何もしない） */
  const decideFillSteps = function* ({
    menu,
    columns,
  }: Pick<PlanInputs, "menu" | "columns">): LayoutSteps<void> {
    if (!isFillScroller(scroller)) {
      return;
    }
    yield* fillMinHeightSteps({ table, scroller });
    yield "read";
    const bar = fillScrollbarWidth(scroller);
    if (bar > 0) {
      const space = measureSpace(bar);
      const resized = measureResized();
      yield* decideSteps({ space, columns, menu, resized });
    }
  };

  /** 表示している列を測り、スクロールバーの無い幅で列の幅を決めてから、要素の高さに収めた表のスクロールバーの幅を除く */
  const applySteps = function* (): LayoutSteps<void> {
    yield "read";
    const menu = menuTarget();
    const space = measureSpace(0);
    if (space.inner === 0) {
      if (menu) {
        yield "write";
        writeMenuSpace({ menu, reserved: false });
      }
      return;
    }
    const resized = measureResized();
    const columns = yield* shownMeasures();
    yield* decideSteps({ space, columns, menu, resized });
    yield* decideFillSteps({ menu, columns });
    lastWidth = space.inner;
    if (onApply) {
      yield* onApply();
    }
    if (onDecided) {
      yield* onDecided();
    }
    yield* recordFillSteps();
  };

  /** 前に幅を決めていない列を、最小の幅にする。表が見える幅を超えるなら 1 列の幅の上限まで狭める */
  const assignFresh = ({
    space,
    columns,
    menu,
    resized,
  }: {
    space: TableSpace;
    columns: ColumnMeasure[];
    menu: MenuTarget | undefined;
    resized: Map<number, number>;
  }): void => {
    const fresh = columns.filter(
      ({ column }) => !assigned.has(column) && !isResized(column),
    );
    const bounds = naturalBoundsOf({ columns: fresh });
    const minimums = bounds.map((bound) => Math.ceil(bound.min));
    const total =
      shownTotal(resized) +
      minimums.reduce((...[sum, width]) => sum + width, 0);
    const { available } = splitOf({
      space,
      count: columns.length,
      reserved: false,
    });
    const over = total > available;
    const { cap } = splitOf({
      space,
      count: columns.length,
      reserved: over && menu !== undefined,
    });
    fresh.forEach((...[{ column }, index]) => {
      const bound = bounds[index];
      const minimum = minimums[index] ?? 0;
      if (over && bound?.cappable && minimum > cap) {
        uncapped.set(column, bound.min);
        assigned.set(
          column,
          Math.min(minimum, Math.ceil(Math.max(cap, bound.floor ?? 0))),
        );
      } else {
        assigned.set(column, minimum);
      }
    });
    if (fresh.some(({ column }) => uncapped.has(column))) {
      markCapped();
    }
    writeContentWidths({ columns: fresh, bounds });
  };

  /** 測り直さず、表示している列の幅を変えずに、表の幅を表示している列の幅の合計にする。つまみで変えた列はその幅、戻した列は前に自動で決めた幅、前に幅を決めていない列は測って最小の幅にする。表のメニューのボタンの場所の有無は、変えない間を除いて決め直す */
  const keepWidths = function* (): LayoutSteps<void> {
    const columns = yield* shownMeasures();
    yield "read";
    const menu = menuTarget();
    const space = measureSpace(scrollbar);
    const resized = measureResized();
    yield "write";
    assignFresh({ space, columns, menu, resized });
    if (menu && space.inner > 0 && menuSpaceFixed?.() !== true) {
      const plain = planOf({ space, columns, menu, reserved: false });
      settleMenuSpace({ space, columns, menu, plain, resized });
    }
    headCells.forEach((...[head, column]) => {
      const width = assigned.get(column);
      if (!isShownHead(head)) {
        return;
      }
      if (head.classList.contains("is-resized") || width === undefined) {
        head.style.removeProperty(AUTO_WIDTH_VARIABLE);
      } else {
        head.style.setProperty(AUTO_WIDTH_VARIABLE, `${String(width)}px`);
      }
    });
    writeTotal(resized);
    if (onApply) {
      yield* onApply();
    }
    yield* recordFillSteps();
  };

  /** 列の幅のつまみで幅を変えた後と戻した後に呼ぶ。まだ幅を決めていない表は決める */
  const refresh = function* (): LayoutSteps<void> {
    if (table.hasAttribute(AUTO_WIDTH_ATTRIBUTE)) {
      yield* keepWidths();
    } else {
      yield* applySteps();
    }
  };

  /** 列の表示か並びを変えた後に呼ぶ。まだ幅を決めていない表は何もしない */
  const columnsChanged = function* (): LayoutSteps<void> {
    if (table.hasAttribute(AUTO_WIDTH_ATTRIBUTE)) {
      yield* keepWidths();
    }
  };

  /** 測った値を捨て、今のセルを測り直してから決め直す */
  const remeasure = function* (): LayoutSteps<void> {
    measures.clear();
    yield* applySteps();
  };

  // 幅を決めた後に、表が見えなくなっているか
  let concealed = false;
  /** 内側の幅が前の計算と違うか、要素の高さに収めた表の縦のスクロールバーに関わる高さが変わったときだけ、列の幅を決め直す。同じ幅で再び見えた表は、列の幅を変えずに `onDecided` のみを進める */
  const resizeSteps = function* (): LayoutSteps<void> {
    yield "read";
    const width = notifiedWidth();
    if (width === 0) {
      concealed = lastWidth !== undefined;
      return;
    }
    const revealed = concealed;
    concealed = false;
    if (width === lastWidth && !isFillChanged()) {
      if (revealed && onDecided) {
        yield* onDecided();
      }
      return;
    }
    yield* applySteps();
  };
  const releases: Array<() => void> = [];
  let folded = fold?.details.open === false;
  /** 折りたたみを開いたとき、閉じている間に測ったボタンの位置・ピン止め・つまみの値を合わせる（列の幅は変えない） */
  const onToggle = (): void => {
    const opened = folded && fold?.details.open === true;
    folded = fold?.details.open === false;
    if (opened && table.hasAttribute(AUTO_WIDTH_ATTRIBUTE)) {
      runLayoutSteps(
        [onApply, onDecided].flatMap((steps) => (steps ? [steps()] : [])),
      );
    }
  };
  const detach = (): void => {
    for (const release of releases.splice(0)) {
      release();
    }
    fold?.details.removeEventListener("toggle", onToggle);
    uncapped.clear();
    markCapped();
    for (const head of headCells) {
      head.style.removeProperty(AUTO_WIDTH_VARIABLE);
      head.style.removeProperty(HEAD_WIDTH_VARIABLE);
      head.style.removeProperty(CONTENT_WIDTH_VARIABLE);
    }
    table.style.removeProperty(AUTO_TABLE_WIDTH_VARIABLE);
    table.removeAttribute(AUTO_WIDTH_ATTRIBUTE);
    if (menuColumn) {
      wrapper.removeAttribute(MENU_SPACE_ATTRIBUTE);
      for (const head of headCells) {
        head.classList.remove(MENU_PADDING_CLASS);
      }
    }
  };
  try {
    const update = () => [resizeSteps()];
    for (const target of isFillScroller(scroller)
      ? [wrapper, scroller, table]
      : [wrapper]) {
      releases.push(watchResize({ target, phase: "width", update }));
    }
    fold?.details.addEventListener("toggle", onToggle);
    yield* applySteps();
  } catch (error) {
    detach();
    throw error;
  }

  return {
    refresh,
    columnsChanged,
    redistribute: applySteps,
    remeasure,
    uncappedWidth: (column) => uncapped.get(column),
    naturalWidth: (column) => measures.get(column)?.longest,
    detach,
  };
};
