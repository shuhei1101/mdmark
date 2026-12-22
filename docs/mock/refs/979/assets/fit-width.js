// #979 の表の見本: 全ての列の最小の幅の合計が表の見える幅を超えるとき、列を縮めて本文の幅に収める。
// 配布物が決めた列の幅（--mdmark-auto-width・--mdmark-auto-table-width）を、描いた直後・見える幅が変わった後・
// つまみで幅を変えた後に、縮めた幅へ書き換える。最小の幅の合計が収まる表は、配布物が決めた幅のまま変えない。
//
// 縮める順（合計が見える幅に収まった段で止める）
// 1. 長文の列を、読みやすい幅（READABLE_EM）まで縮める
// 2. ほかの列も、見出しの中身と最も長い半角の単語が収まる幅まで縮め、セルの中で折り返す。
//    幅は中身の量の比で全ての列に配り、長文の列へ多く割り当てる
// 3. 案 A だけ: 長文の列を、見出しの中身と最も長い半角の単語が収まる幅まで縮める
// どの段でも収まらない表は、2 の幅で描いて表の中で横にスクロールする
//
// 32 文字より長い半角の単語（URL など）は、縮めた表でのみ行内のコードと同じ決まりで折り返し、折り返した部分の幅を下限に数える。
// ピン止めのボタンの幅は、横にはみ出す表でのみ数える
//
// つまみで変えた列は、縮める計算に変える前の幅で入れ、決めた後に変えた幅へ置き換える（ほかの列は縮めない）

/** 長文の列を先に縮める幅（em） */
const READABLE_EM = 12;

/** 長文の列の今の最小の幅（em。設定 table.long_column_min の既定） */
const LONG_MIN_EM = 45;

/** 測る本文の行の数の上限（配布物と同じ） */
const MEASURE_ROWS = 200;

/** 測った幅に足す端数の幅（px） */
const SLACK = 2;

/** 折り返す半角の単語の文字数（配布物の行内のコードの CODE_WRAP_DEFAULTS・CODE_WRAP_SEPARATORS と同じ） */
const WORD_WRAP = { start: 16, max: 32, separators: "/._-:?&=," };

/** 半角の単語を、最大の文字数ごとに区切りの記号の後ろか最大の文字数で区切る（配布物の codeWrapParts と同じ） */
const wordParts = (word) => {
  const { start, max, separators } = WORD_WRAP;
  const parts = [];
  let rest = word;
  while (rest.length > max) {
    let end = max;
    for (let i = max - 1; i >= start - 1; i -= 1) {
      if (separators.includes(rest[i])) {
        end = i + 1;
        break;
      }
    }
    parts.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return [...parts, rest];
};

/** 本文のセルの長い半角の単語に、折り返す位置の wbr を入れる（縮めていない表では CSS が wbr を無効にする） */
const markLongWords = (table) => {
  const long = new RegExp(`[\\x21-\\x7e]{${WORD_WRAP.max + 1},}`, "g");
  for (const cell of table.querySelectorAll("tbody :is(th, td):not(.mdmark-wide)")) {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (node.parentElement.closest("code") || node.data.search(long) < 0) continue;
      const pieces = [];
      let from = 0;
      for (const match of node.data.matchAll(long)) {
        pieces.push(node.data.slice(from, match.index));
        wordParts(match[0]).forEach((part, index) => {
          const span = document.createElement("span");
          span.className = "mock-word-part";
          span.textContent = part;
          if (index > 0) pieces.push(document.createElement("wbr"));
          pieces.push(span);
        });
        from = match.index + match[0].length;
      }
      node.replaceWith(...pieces, node.data.slice(from));
    }
  }
};

/** セルごとの文字を、折り返さずに置いたときの幅（px）。測る要素を全て置いてから幅をまとめて読む */
const measureAll = (items) => {
  const probes = items.map(({ cell, text }) => {
    const probe = document.createElement("span");
    probe.style.cssText =
      "position:absolute;visibility:hidden;width:max-content;white-space:nowrap;text-wrap:nowrap";
    probe.textContent = text;
    cell.append(probe);
    return probe;
  });
  const widths = probes.map((probe) => probe.getBoundingClientRect().width);
  for (const probe of probes) probe.remove();
  return widths;
};

/** セルの左右の余白と罫線の幅（px） */
const paddingOf = (cell) => {
  const style = getComputedStyle(cell);
  return ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce(
    (sum, name) => sum + Number.parseFloat(style[name]),
    0,
  );
};

/** ピン止めのボタンの幅（px）。隠していても押せる範囲の大きさで数える */
const PIN_WIDTH = 24;

/** 表 1 つの列ごとの測った値と、縮める下限を返す */
const measureTable = (wrapper, table, heads) => {
  const long = new Set((wrapper.dataset.long ?? "").split(/\s+/).filter(Boolean).map(Number));
  const ranges = new Map(
    (wrapper.dataset.width ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((item) => {
        const [column, range] = item.split(":");
        const [min, max] = range.split("-");
        return [Number(column), { min: Number(min) || undefined, max: Number(max) || undefined }];
      }),
  );
  const rows = [...(table.tBodies[0]?.rows ?? [])]
    .filter((row) => row.cells.length === heads.length)
    .slice(0, MEASURE_ROWS);
  return heads.map((head, column) => {
    const em = Number.parseFloat(getComputedStyle(head).fontSize);
    const withPin = Number.parseFloat(head.style.getPropertyValue("--mdmark-column-head-width")) || 0;
    const bare = head.querySelector(".mdmark-pin") ? withPin - PIN_WIDTH : withPin;
    let longest = bare;
    // 今の最小の幅に数える最も長い半角の単語と、縮める下限に数える折り返した後の単語
    let word = 0;
    let part = 0;
    const cells = rows.map((row) => row.cells[column]);
    if (cells.length > 0) {
      const padding = paddingOf(cells[0]) + SLACK;
      const lines = cells.map((cell) => ({ cell, text: cell.textContent }));
      const words = lines.flatMap(({ cell, text }) =>
        (text.match(/[\x21-\x7e]+/g) ?? []).map((found) => ({ cell, text: found })),
      );
      const parts = words.flatMap(({ cell, text }) => wordParts(text).map((piece) => ({ cell, text: piece })));
      const widths = measureAll([...lines, ...words, ...parts]);
      longest = Math.max(longest, ...widths.slice(0, lines.length).map((width) => width + padding));
      const wordsEnd = lines.length + words.length;
      word = Math.max(0, ...widths.slice(lines.length, wordsEnd).map((width) => width + padding));
      part = Math.max(0, ...widths.slice(wordsEnd).map((width) => width + padding));
    }
    const range = ranges.get(column);
    const nowrap = head.classList.contains("mdmark-wide");
    const wraps = !nowrap && (range !== undefined || long.has(column));
    const floor = Math.max(bare, part);
    const base = range?.min ? range.min * em : Math.min(longest, LONG_MIN_EM * em);
    const min = wraps ? Math.max(base, bare, word) : longest;
    return {
      head,
      min,
      longest,
      wraps,
      // 列に記載した nowrap と width.min は、縮めずに守る
      kept: nowrap || range?.min !== undefined,
      floor,
      // 横にはみ出す表は見出しにピン止めのボタンが出るため、その幅を足した下限にする
      floorWithPin: Math.max(withPin, part),
      readable: Math.min(min, Math.max(READABLE_EM * em, floor)),
    };
  });
};

const total = (values) => values.reduce((sum, value) => sum + value, 0);

/** rest を、列の量（longest）の比で分ける。下限（low）を下回る列は下限で止め、残りを分け直す */
const share = (columns, rest, low, high) => {
  const widths = new Map();
  let open = [...columns];
  let left = rest;
  for (;;) {
    const amount = total(open.map((column) => column.longest));
    const at = (column) => (left * column.longest) / amount;
    const stopped = open.filter((column) => at(column) < low(column) || at(column) > high(column));
    if (stopped.length === 0) {
      for (const column of open) widths.set(column, at(column));
      return widths;
    }
    // 下限で止める列を先に決め、無ければ上限で止める列を決める
    const under = stopped.filter((column) => at(column) < low(column));
    for (const column of under.length > 0 ? under : stopped) {
      const width = under.length > 0 ? low(column) : high(column);
      widths.set(column, width);
      left -= width;
      open = open.filter((item) => item !== column);
    }
    if (open.length === 0) return widths;
  }
};

/** 縮めた列の幅を決める。最小の幅の合計が収まる表は undefined（配布物の幅のまま） */
const decide = (columns, available, plan) => {
  if (total(columns.map((column) => column.min)) <= available) return undefined;
  const fixed = columns.filter((column) => column.kept);
  const longs = columns.filter((column) => !column.kept && column.wraps);
  const shorts = columns.filter((column) => !column.kept && !column.wraps);
  const sum = (items, key) => total(items.map((column) => column[key]));
  const room = available - sum(fixed, "min");
  const result = new Map(fixed.map((column) => [column, column.min]));
  const put = (widths) => {
    for (const [column, width] of widths) result.set(column, width);
  };
  const as = (items, key) => new Map(items.map((column) => [column, column[key]]));
  const fits = () => ({ widths: result, overflow: false });
  if (sum(longs, "readable") + sum(shorts, "min") <= room) {
    put(as(shorts, "min"));
    put(share(longs, room - sum(shorts, "min"), (c) => c.readable, (c) => c.min));
    return fits();
  }
  if (sum(longs, "readable") + sum(shorts, "floor") <= room) {
    put(share([...longs, ...shorts], room, (c) => (c.wraps ? c.readable : c.floor), (c) => c.min));
    return fits();
  }
  if (plan === "a" && sum(longs, "floor") + sum(shorts, "floor") <= room) {
    put(as(shorts, "floor"));
    put(share(longs, room - sum(shorts, "floor"), (c) => c.floor, (c) => c.readable));
    return fits();
  }
  for (const column of longs) result.set(column, Math.max(column.readable, column.floorWithPin));
  put(as(shorts, "floorWithPin"));
  return { widths: result, overflow: true };
};

/** 表 1 つに、縮めた幅を当て続ける */
const attach = (wrapper, plan) => {
  const scroller = wrapper.querySelector(".mdmark-table-scroll");
  const table = scroller?.querySelector("table");
  if (!table?.tHead) return;
  const heads = [...[...table.tHead.rows].at(-1).cells];
  const columns = measureTable(wrapper, table, heads);
  markLongWords(table);
  const apply = () => {
    // 描かれていない間（幅 0）は決めない
    if (scroller.clientWidth === 0) return;
    const available = scroller.clientWidth - 2 - columns.length;
    const decided = decide(columns, available, plan);
    if (!decided) {
      delete wrapper.dataset.mockFit;
      return;
    }
    const fits = new Map([...decided.widths].map(([column, value]) => [column, Math.ceil(value)]));
    if (!decided.overflow) {
      // 切り上げで余った端数を最も広い列へ足し、表の右端を本文の右端にそろえる
      const widest = [...fits].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
      fits.set(widest, fits.get(widest) + scroller.clientWidth - 2 - total([...fits.values()]));
    }
    let width = 0;
    for (const column of columns) {
      const fit = fits.get(column);
      if (column.head.classList.contains("is-resized")) {
        width += Math.round(Number.parseFloat(column.head.style.width) + paddingOf(column.head));
        continue;
      }
      width += fit;
      if (column.head.style.getPropertyValue("--mdmark-auto-width") !== `${fit}px`) {
        column.head.style.setProperty("--mdmark-auto-width", `${fit}px`);
      }
    }
    if (table.style.getPropertyValue("--mdmark-auto-table-width") !== `${width}px`) {
      table.style.setProperty("--mdmark-auto-table-width", `${width}px`);
    }
    wrapper.dataset.mockFit = "";
    // ピン止めのボタンは、表がはみ出すときだけ出す
    const overflow = width > scroller.clientWidth;
    for (const pin of table.tHead.querySelectorAll(".mdmark-pin")) {
      if (pin.hidden === overflow) pin.hidden = !overflow;
    }
  };
  apply();
  new MutationObserver(apply).observe(table, {
    attributes: true,
    subtree: true,
    attributeFilter: ["style", "class", "hidden"],
  });
  new ResizeObserver(apply).observe(scroller);
};

/** 描いた文書の全ての表に、案（"a"・"b"）の縮め方を当てる */
export const attachFitWidth = ({ root, plan }) => {
  for (const wrapper of root.querySelectorAll(".mdmark-table")) attach(wrapper, plan);
};
