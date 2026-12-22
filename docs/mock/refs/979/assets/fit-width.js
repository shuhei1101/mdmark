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
// つまみで変えた列は、縮める計算に変える前の幅で入れ、決めた後に変えた幅へ置き換える（ほかの列は縮めない）

/** 長文の列を先に縮める幅（em） */
const READABLE_EM = 12;

/** 長文の列の今の最小の幅（em。設定 table.long_column_min の既定） */
const LONG_MIN_EM = 45;

/** 測る本文の行の数の上限（配布物と同じ） */
const MEASURE_ROWS = 200;

/** 測った幅に足す端数の幅（px） */
const SLACK = 2;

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
    let word = 0;
    const cells = rows.map((row) => row.cells[column]);
    if (cells.length > 0) {
      const padding = paddingOf(cells[0]) + SLACK;
      const lines = cells.map((cell) => ({ cell, text: cell.textContent }));
      const words = lines.flatMap(({ cell, text }) =>
        (text.match(/[\x21-\x7e]+/g) ?? []).map((part) => ({ cell, text: part })),
      );
      const widths = measureAll([...lines, ...words]);
      longest = Math.max(longest, ...widths.slice(0, lines.length).map((width) => width + padding));
      word = Math.max(0, ...widths.slice(lines.length).map((width) => width + padding));
    }
    const range = ranges.get(column);
    const nowrap = head.classList.contains("mdmark-wide");
    const wraps = !nowrap && (range !== undefined || long.has(column));
    const floor = Math.max(bare, word);
    const base = range?.min ? range.min * em : Math.min(longest, LONG_MIN_EM * em);
    const min = wraps ? Math.max(base, floor) : longest;
    return {
      head,
      min,
      longest,
      wraps,
      // 列に記載した nowrap と width.min は、縮めずに守る
      kept: nowrap || range?.min !== undefined,
      floor,
      // 横にはみ出す表は見出しにピン止めのボタンが出るため、その幅を足した下限にする
      floorWithPin: Math.max(withPin, word),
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
  const fits = (stage) => ({ widths: result, overflow: false, stage });
  if (sum(longs, "readable") + sum(shorts, "min") <= room) {
    put(as(shorts, "min"));
    put(share(longs, room - sum(shorts, "min"), (c) => c.readable, (c) => c.min));
    return fits(1);
  }
  if (sum(longs, "readable") + sum(shorts, "floor") <= room) {
    put(share([...longs, ...shorts], room, (c) => (c.wraps ? c.readable : c.floor), (c) => c.min));
    return fits(2);
  }
  if (plan === "a" && sum(longs, "floor") + sum(shorts, "floor") <= room) {
    put(as(shorts, "floor"));
    put(share(longs, room - sum(shorts, "floor"), (c) => c.floor, (c) => c.readable));
    return fits(3);
  }
  for (const column of longs) result.set(column, Math.max(column.readable, column.floorWithPin));
  put(as(shorts, "floorWithPin"));
  return { widths: result, overflow: true, stage: 4 };
};

/** 見出しにピン止めのボタンの幅を足した下限で先に決める。ボタンを除いた下限より縮める段が進むときは、除いた下限で決める */
const decideWithPin = (columns, available, plan) => {
  const originals = new Map();
  const padded = columns.map((column) => {
    const next = {
      ...column,
      min: Math.max(column.min, column.floorWithPin),
      floor: column.floorWithPin,
      readable: Math.max(column.readable, column.floorWithPin),
    };
    originals.set(next, column);
    return next;
  });
  const decided = decide(padded, available, plan);
  const bare = decide(columns, available, plan);
  if (!decided || !bare || decided.stage > bare.stage || decided.overflow) return bare;
  return {
    ...decided,
    widths: new Map([...decided.widths].map(([column, width]) => [originals.get(column), width])),
  };
};

/** 表 1 つに、縮めた幅を当て続ける */
const attach = (wrapper, plan) => {
  const scroller = wrapper.querySelector(".mdmark-table-scroll");
  const table = scroller?.querySelector("table");
  if (!table?.tHead) return;
  const heads = [...[...table.tHead.rows].at(-1).cells];
  const columns = measureTable(wrapper, table, heads);
  const apply = () => {
    // 描かれていない間（幅 0）は決めない
    if (scroller.clientWidth === 0) return;
    const available = scroller.clientWidth - 2 - columns.length;
    const decided = decideWithPin(columns, available, plan);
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
    let resized = false;
    for (const column of columns) {
      const fit = fits.get(column);
      if (column.head.classList.contains("is-resized")) {
        resized = true;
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
    const overflow = decided.overflow || (resized && width > scroller.clientWidth);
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
