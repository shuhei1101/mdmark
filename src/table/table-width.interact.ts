import { removeHiddenText } from "../shared/text.interact.ts";
import {
  type ColumnBounds,
  columnBounds,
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

/** 自動で決めた幅を当てた表の属性 */
const AUTO_WIDTH_ATTRIBUTE = "data-auto-width";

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
};

/** 同じ親の要素に配置する計測用の要素のまとまり */
type ProbeGroup = {
  /** 計測用の要素を配置する要素 */
  parent: HTMLElement;
  /** 計測用の要素 */
  probes: HTMLElement[];
};

/** 行を分ける要素（この要素の後ろで行を変える） */
const LINE_BREAK_SELECTOR = "br, li, p";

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
const measureGroups = (groups: ProbeGroup[]): number[][] => {
  for (const { parent, probes } of groups) {
    parent.append(...probes);
  }
  const widths = groups.map(({ probes }) =>
    probes.map((probe) => probe.getBoundingClientRect().width),
  );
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
} => {
  const padding = paddingOf(cell) + MEASURE_SLACK_PX;
  const controls = controlTextsOf(cell);
  if (controls) {
    return {
      lines: controls.texts.filter((text) => text !== ""),
      words: [],
      padding: padding + controls.padding,
    };
  }
  const lines = linesOf(cell);
  return { lines, words: lines.flatMap(wordsOf), padding };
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

/** 表示している列ごとに、最も長い行の幅と最も長い半角の単語の幅と見出しの中身が収まる幅を測って返却する */
export const measureColumns = ({
  table,
  headCells,
}: {
  table: HTMLTableElement;
  headCells: HTMLTableCellElement[];
}): ColumnMeasure[] => {
  const rows = measuredRows({ table, columnCount: headCells.length });
  // 計測用の要素を配置する前に、行の分け方と余白・罫線・文字の大きさを全て取得する
  const columns = headCells.flatMap((...[head, column]) => {
    if (!isShownHead(head)) {
      return [];
    }
    const cells = rows.flatMap((row) => {
      const cell = row.cells[column];
      if (!cell) {
        return [];
      }
      return [{ cell, ...cellMeasureOf(cell) }];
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
  const widths = measureGroups(groups);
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
    return { column, longest, longestWord, em, head, headBare };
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
  /** 幅を入れた後に呼ぶ */
  onApply?: () => void;
  /** 列の幅を決めた（決め直した）後だけ、`onApply` の後に呼ぶ */
  onDecided?: () => void;
};

/** 列の中身の幅を測って列の幅を決め、見出しのセルと表の CSS 変数に入れる */
export const attachAutoColumnWidths = ({
  table,
  options,
}: {
  table: HTMLTableElement;
  options: AutoColumnWidthsOptions;
}): {
  refresh: () => void;
  columnsChanged: () => void;
  /** 表示している列の幅を、今の見える幅で決め直す（狭い幅で隠す列が変わった後に呼ぶ） */
  redistribute: () => void;
  detach: () => void;
} => {
  const { wrapper, scroller, headCells, longColumnMin, onApply, onDecided } =
    options;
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
  let lastWidth: number | undefined;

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
  const shownMeasures = (): ColumnMeasure[] => {
    const shown = headCells.flatMap((...[head, column]) =>
      isShownHead(head) ? [column] : [],
    );
    if (shown.some((column) => !measures.has(column))) {
      for (const measure of measureColumns({ table, headCells })) {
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

  /** 列ごとの最小の幅と望む幅を、測った値から決める。`withPin` が偽のときは、見出しの下限をピン止めのボタンを除いた幅にする */
  const boundsOf = ({
    columns,
    withPin = true,
  }: {
    columns: ColumnMeasure[];
    withPin?: boolean;
  }): Array<ColumnBounds & { fixed?: boolean }> =>
    columns.map(({ column, longest, longestWord, em }) => {
      const head = headCells[column];
      if (head?.classList.contains("is-resized")) {
        const width = resizedWidth(head);
        return { wraps: false, min: width, wanted: width, fixed: true };
      }
      const range = ranges.get(column);
      const bound = columnBounds({
        nowrap: head?.classList.contains("mdmark-wide") === true,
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
      };
    });

  /** 列の中身が収まる幅（折り返さない列は最も長い行、折り返す列は最も長い半角の単語）を、つまみの最小幅として `--mdmark-column-content-width` に入れる。つまみで変えた列は前に入れた値を残す */
  const writeContentWidths = ({
    columns,
    bounds,
  }: {
    columns: ColumnMeasure[];
    bounds: Array<ColumnBounds & { fixed?: boolean }>;
  }): void => {
    columns.forEach((...[{ column, longest, longestWord }, index]) => {
      const bound = bounds[index];
      if (bound && !bound.fixed) {
        const width = bound.wraps ? longestWord : longest;
        headCells[column]?.style.setProperty(
          CONTENT_WIDTH_VARIABLE,
          `${String(Math.ceil(width))}px`,
        );
      }
    });
  };

  /** 表の幅を、表示している列の幅（つまみで変えた列はその幅）の合計にする */
  const writeTotal = (): void => {
    const total = headCells.reduce((...[sum, head, column]) => {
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
    table.style.setProperty(AUTO_TABLE_WIDTH_VARIABLE, `${String(total)}px`);
  };

  /** 列ごとの幅（外側の幅）を見出しのセルに入れ、表の幅を入れ直す */
  const write = ({
    columns,
    bounds,
    widths,
  }: {
    columns: ColumnMeasure[];
    bounds: Array<ColumnBounds & { fixed?: boolean }>;
    widths: number[];
  }): void => {
    columns.forEach((...[{ column }, index]) => {
      const head = headCells[column];
      const width = Math.ceil(widths[index] ?? 0);
      if (bounds[index]?.fixed) {
        head?.style.removeProperty(AUTO_WIDTH_VARIABLE);
      } else {
        assigned.set(column, width);
        head?.style.setProperty(AUTO_WIDTH_VARIABLE, `${String(width)}px`);
      }
    });
    writeTotal();
  };

  /** ピン止めのボタンを含む見出しの幅で収まらず、ボタンを除いた幅なら収まるときは、ボタンを除いた幅の境界を返却する（表が収まるとボタンは出ないため）。そのときは描いたボタンを先に隠し、描かれた幅にボタンを数えない */
  const fittingBounds = ({
    columns,
    available,
  }: {
    columns: ColumnMeasure[];
    available: number;
  }): Array<ColumnBounds & { fixed?: boolean }> => {
    const withPin = boundsOf({ columns });
    const minTotal = (bounds: ColumnBounds[]): number =>
      bounds.reduce((...[sum, bound]) => sum + bound.min, 0);
    if (minTotal(withPin) <= available) {
      return withPin;
    }
    const bare = boundsOf({ columns, withPin: false });
    if (minTotal(bare) > available) {
      return withPin;
    }
    for (const head of headCells) {
      for (const pin of head.querySelectorAll<HTMLElement>(".mdmark-pin")) {
        pin.hidden = true;
      }
    }
    return bare;
  };

  /** 表示している列を測った値で列の幅を決めて入れる。入れた幅より広く描かれた列（見出しのボタンの幅など）は、描かれた幅を最小の幅にして分け直す */
  const apply = (): void => {
    const visible = scroller.clientWidth;
    if (visible === 0) {
      return;
    }
    const columns = shownMeasures();
    const tableStyle = getComputedStyle(table);
    const available =
      visible -
      Number.parseFloat(tableStyle.borderLeftWidth) -
      Number.parseFloat(tableStyle.borderRightWidth) -
      columns.length;
    const bounds = fittingBounds({ columns, available });
    writeContentWidths({ columns, bounds });
    const first = distributeColumnWidths({ columns: bounds, available });
    table.setAttribute(AUTO_WIDTH_ATTRIBUTE, "");
    write({ columns, bounds, widths: first.widths });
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
      };
    });
    const widened = adjusted.some(
      (...[bound, index]) => bound !== bounds[index],
    );
    if (widened) {
      write({
        columns,
        bounds: adjusted,
        widths: distributeColumnWidths({ columns: adjusted, available }).widths,
      });
    }
    lastWidth = visible;
    onApply?.();
    onDecided?.();
  };

  /** 測り直さず、表示している列の幅を変えずに、表の幅を表示している列の幅の合計にする。つまみで変えた列はその幅、戻した列は前に自動で決めた幅、前に幅を決めていない列は測って最小の幅にする */
  const keepWidths = (): void => {
    const fresh = shownMeasures().filter(
      ({ column }) =>
        !assigned.has(column) &&
        headCells[column]?.classList.contains("is-resized") !== true,
    );
    const bounds = boundsOf({ columns: fresh });
    writeContentWidths({ columns: fresh, bounds });
    fresh.forEach((...[{ column }, index]) => {
      assigned.set(column, Math.ceil(bounds[index]?.min ?? 0));
    });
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
    onApply?.();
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

  const observer = new ResizeObserver(() => {
    const width = scroller.clientWidth;
    if (width === 0 || width === lastWidth) {
      return;
    }
    apply();
  });
  observer.observe(scroller);
  apply();

  return {
    refresh,
    columnsChanged,
    redistribute: apply,
    detach: () => {
      observer.disconnect();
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
