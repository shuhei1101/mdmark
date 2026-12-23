import { removeHiddenText } from "../shared/text.interact.ts";
import { type LayoutSteps, runLayoutSteps } from "./layout-steps.logic.ts";
import {
  columnBounds,
  type DistributedColumn,
  distributeColumnWidths,
} from "./table.logic.ts";

/** 列の幅を決めるときに測る本文の行の数の上限。表の先頭から数える */
export const MEASURE_ROWS = 200;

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

/** セルの左右の余白と罫線の幅（px） */
const paddingOf = (cell: HTMLElement): number => {
  const style = getComputedStyle(cell);
  return (
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight) +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth)
  );
};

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
    padding: Math.max(...controls.map(paddingOf)),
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
  const padding = paddingOf(cell) + MEASURE_SLACK_PX;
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
}: {
  table: HTMLTableElement;
  headCells: HTMLTableCellElement[];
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
        headPadding: paddingOf(head) + MEASURE_SLACK_PX,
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

/** 見出しのセルごとの、描いたときの幅の変数を除いて測ったセルの最小の幅（外側の幅。px） */
const cellMinWidths = function* (
  headCells: HTMLTableCellElement[],
): LayoutSteps<number[]> {
  const drawn = headCells.map((head) =>
    head.style.getPropertyValue(DRAWN_WIDTH_VARIABLE),
  );
  for (const head of headCells) {
    head.style.removeProperty(DRAWN_WIDTH_VARIABLE);
  }
  yield "read";
  const widths = headCells.map(
    (head) =>
      (Number.parseFloat(getComputedStyle(head).minWidth) || 0) +
      paddingOf(head),
  );
  yield "write";
  headCells.forEach((...[head, column]) => {
    const value = drawn[column];
    if (value) {
      head.style.setProperty(DRAWN_WIDTH_VARIABLE, value);
    }
  });
  return widths;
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
  onDecided?: () => void;
};

/** 今の見える幅のうち列に分ける幅と、1 列の幅の上限（px） */
type WidthSplit = { available: number; cap: number };

/** 列の幅を自動で決める処理の操作 */
export type AutoColumnWidths = {
  refresh: () => void;
  columnsChanged: () => void;
  /** 表示している列の幅を、今の見える幅で決め直す（狭い幅で隠す列が変わった後に呼ぶ） */
  redistribute: () => void;
  /** 測った値を捨て、今のセルを測り直してから決め直す（本文の行を置き換えた後に呼ぶ） */
  remeasure: () => void;
  /** 上限まで狭めた列の、狭める前の最小の幅（ほかの列は `undefined`） */
  uncappedWidth: (column: number) => number | undefined;
  /** 列の最も長い行の幅（測っていない列は `undefined`） */
  naturalWidth: (column: number) => number | undefined;
  detach: () => void;
};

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
  const cellMins = yield* cellMinWidths(headCells);
  // 上限まで狭めた列の、元の列の位置ごとの狭める前の最小の幅（px）
  const uncapped = new Map<number, number>();
  let lastWidth: number | undefined;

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
      for (const measure of yield* measureColumns({ table, headCells })) {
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

  /** つまみで幅を変えた列の外側の幅（px）。インラインの `width`（中身の幅）に余白と罫線を足す */
  const resizedWidth = (head: HTMLTableCellElement): number => {
    const width = Number.parseFloat(head.style.width);
    return Number.isNaN(width) ? head.offsetWidth : width + paddingOf(head);
  };

  /** 幅を指定していない場合の、列ごとの最小の幅と望む幅を、測った値から決める。`withPin` が偽のときは、見出しの下限をピン止めのボタンを除いた幅にする */
  const naturalBoundsOf = ({
    columns,
    withPin = true,
  }: {
    columns: ColumnMeasure[];
    withPin?: boolean;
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
      const headMin =
        (withPin ? headMins.get(column) : headBareMins.get(column)) ?? 0;
      return {
        ...bound,
        min: Math.max(bound.min, headMin),
        wanted: Math.max(bound.wanted, headMin),
        cappable: !nowrap && !input,
        floor: Math.max(headMin, cellMins[column] ?? 0),
      };
    });

  /** つまみで幅を変えた列を、その幅のまま分けない列にする */
  const fixResized = ({
    columns,
    bounds,
  }: {
    columns: ColumnMeasure[];
    bounds: DistributedColumn[];
  }): DistributedColumn[] =>
    bounds.map((...[bound, index]) => {
      const head = headCells[columns[index]?.column ?? -1];
      if (!head?.classList.contains("is-resized")) {
        return bound;
      }
      const width = resizedWidth(head);
      return {
        ...bound,
        wraps: false,
        min: width,
        wanted: width,
        fixed: true,
        natural: bound.min,
      };
    });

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
      } else if (bound && !bound.fixed) {
        const width = bound.wraps ? longestWord : longest;
        headCells[column]?.style.setProperty(
          CONTENT_WIDTH_VARIABLE,
          `${String(Math.ceil(width))}px`,
        );
      }
    });
  };

  /** 表示している列の幅（つまみで変えた列はその幅）の合計（px） */
  const shownTotal = (): number =>
    headCells.reduce((...[sum, head, column]) => {
      if (!isShownHead(head)) {
        return sum;
      }
      return (
        sum +
        (head.classList.contains("is-resized")
          ? resizedWidth(head)
          : (assigned.get(column) ?? 0))
      );
    }, 0);

  /** 表の幅を、表示している列の幅の合計にする */
  const writeTotal = (): void => {
    table.style.setProperty(
      AUTO_TABLE_WIDTH_VARIABLE,
      `${String(shownTotal())}px`,
    );
  };

  /** 列ごとの幅（外側の幅）を見出しのセルに入れ、表の幅を入れ直す。つまみで変えた列は、幅の指定を解除したときのために、幅を指定していない場合の幅を入れる */
  const write = ({
    columns,
    bounds,
    split,
  }: {
    columns: ColumnMeasure[];
    /** 幅を指定していない場合の境界と、つまみで変えた列をその幅で止めた境界 */
    bounds: { natural: DistributedColumn[]; fixed: DistributedColumn[] };
    split: WidthSplit;
  }): { widths: number[]; capped: number[] } => {
    const decided = distributeColumnWidths({
      columns: bounds.fixed,
      ...split,
    });
    const unspecified = bounds.fixed.some((bound) => bound.fixed)
      ? distributeColumnWidths({ columns: bounds.natural, ...split }).widths
      : decided.widths;
    columns.forEach((...[{ column }, index]) => {
      const widths = bounds.fixed[index]?.fixed ? unspecified : decided.widths;
      const width = Math.ceil(widths[index] ?? 0);
      assigned.set(column, width);
      headCells[column]?.style.setProperty(
        AUTO_WIDTH_VARIABLE,
        `${String(width)}px`,
      );
    });
    writeTotal();
    return decided;
  };

  /** ピン止めのボタンを含む見出しの幅で収まらず、ボタンを除いた幅なら収まるときは、ボタンを除いた幅の境界を返却する（表が収まるとボタンは出ないため）。そのときは描いたボタンを先に隠し、描かれた幅にボタンを数えない */
  const fittingBounds = ({
    columns,
    split,
  }: {
    columns: ColumnMeasure[];
    split: WidthSplit;
  }): DistributedColumn[] => {
    const overflows = (bounds: DistributedColumn[]): boolean =>
      distributeColumnWidths({
        columns: fixResized({ columns, bounds }),
        ...split,
      }).overflow;
    const withPin = naturalBoundsOf({ columns });
    if (!overflows(withPin)) {
      return withPin;
    }
    const bare = naturalBoundsOf({ columns, withPin: false });
    if (overflows(bare)) {
      return withPin;
    }
    for (const head of headCells) {
      for (const pin of head.querySelectorAll<HTMLElement>(".mdmark-pin")) {
        pin.hidden = true;
      }
    }
    return bare;
  };

  /** 今の見える幅で、列の数の 1px を引く前の、列に分ける幅と 1 列の幅の上限（px） */
  const measureSplit = (): WidthSplit => {
    const visible = scroller.clientWidth;
    const style = getComputedStyle(table);
    return {
      available:
        visible -
        Number.parseFloat(style.borderLeftWidth) -
        Number.parseFloat(style.borderRightWidth),
      cap: visible * columnMaxRatio,
    };
  };

  /** `count` 列に分ける幅と 1 列の幅の上限（px） */
  const splitOf = ({
    space,
    count,
  }: {
    space: WidthSplit;
    count: number;
  }): WidthSplit => ({ ...space, available: space.available - count });

  /** 表示している列を測った値で列の幅を決めて入れる。入れた幅より広く描かれた列（見出しのボタンの幅など）は、描かれた幅を最小の幅にして分け直す */
  const applySteps = function* (): LayoutSteps<void> {
    yield "read";
    const visible = scroller.clientWidth;
    if (visible === 0) {
      return;
    }
    const space = measureSplit();
    const columns = yield* shownMeasures();
    yield "write";
    const split = splitOf({ space, count: columns.length });
    const natural = fittingBounds({ columns, split });
    const bounds = fixResized({ columns, bounds: natural });
    table.setAttribute(AUTO_WIDTH_ATTRIBUTE, "");
    const first = write({ columns, bounds: { natural, fixed: bounds }, split });
    uncapped.clear();
    for (const index of first.capped) {
      const column = columns[index]?.column;
      const bound = natural[index];
      if (column !== undefined && bound) {
        uncapped.set(column, bound.min);
      }
    }
    markCapped();
    writeContentWidths({ columns, bounds });
    yield "read";
    const adjusted = bounds.map((...[bound, index]) => {
      const head = headCells[columns[index]?.column ?? -1];
      const drawn = head?.offsetWidth ?? 0;
      if (bound.fixed || drawn <= Math.ceil(first.widths[index] ?? 0) + 1) {
        return bound;
      }
      return {
        ...bound,
        min: Math.max(bound.min, drawn),
        wanted: Math.max(bound.wanted, drawn),
        floor: Math.max(bound.floor ?? 0, drawn),
      };
    });
    const widened = adjusted.some(
      (...[bound, index]) => bound !== bounds[index],
    );
    if (widened) {
      yield "write";
      write({ columns, bounds: { natural, fixed: adjusted }, split });
    }
    lastWidth = visible;
    if (onApply) {
      yield* onApply();
    }
    onDecided?.();
  };

  /** 列の幅をすぐに決めて入れる */
  const apply = (): void => {
    runLayoutSteps([applySteps()]);
  };

  /** 測り直さず、表示している列の幅を変えずに、表の幅を表示している列の幅の合計にする。つまみで変えた列はその幅、戻した列は前に自動で決めた幅、前に幅を決めていない列は測って最小の幅にする */
  const keepWidths = (): void => {
    const [measured = []] = runLayoutSteps([shownMeasures()]);
    const fresh = measured.filter(
      ({ column }) =>
        !assigned.has(column) &&
        headCells[column]?.classList.contains("is-resized") !== true,
    );
    const bounds = naturalBoundsOf({ columns: fresh });
    const minimums = bounds.map((bound) => Math.ceil(bound.min));
    const shown = headCells.filter(isShownHead);
    const { available, cap } = splitOf({
      space: measureSplit(),
      count: shown.length,
    });
    const total =
      shownTotal() + minimums.reduce((...[sum, width]) => sum + width, 0);
    // 後から表示した列も、表が見える幅を超えるなら 1 列の幅の上限まで狭める
    fresh.forEach((...[{ column }, index]) => {
      const bound = bounds[index];
      const minimum = minimums[index] ?? 0;
      if (total > available && bound?.cappable && minimum > cap) {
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
    writeTotal();
    if (onApply) {
      runLayoutSteps([onApply()]);
    }
  };

  /** 列の幅のつまみで幅を変えた後と戻した後に呼ぶ。まだ幅を決めていない表は決める */
  const refresh = (): void => {
    if (table.hasAttribute(AUTO_WIDTH_ATTRIBUTE)) {
      keepWidths();
    } else {
      apply();
    }
  };

  /** 列の表示を切り替えた後に呼ぶ。まだ幅を決めていない表は何もしない */
  const columnsChanged = (): void => {
    if (table.hasAttribute(AUTO_WIDTH_ATTRIBUTE)) {
      keepWidths();
    }
  };

  /** 測った値を捨て、今のセルを測り直してから決め直す */
  const remeasure = (): void => {
    measures.clear();
    apply();
  };

  const observer = new ResizeObserver(() => {
    const width = scroller.clientWidth;
    if (width === 0 || width === lastWidth) {
      return;
    }
    apply();
  });
  observer.observe(scroller);
  yield* applySteps();

  return {
    refresh,
    columnsChanged,
    redistribute: apply,
    remeasure,
    uncappedWidth: (column) => uncapped.get(column),
    naturalWidth: (column) => measures.get(column)?.longest,
    detach: () => {
      observer.disconnect();
      uncapped.clear();
      markCapped();
      for (const head of headCells) {
        head.style.removeProperty(AUTO_WIDTH_VARIABLE);
        head.style.removeProperty(HEAD_WIDTH_VARIABLE);
        head.style.removeProperty(CONTENT_WIDTH_VARIABLE);
      }
      table.style.removeProperty(AUTO_TABLE_WIDTH_VARIABLE);
      table.removeAttribute(AUTO_WIDTH_ATTRIBUTE);
    },
  };
};
