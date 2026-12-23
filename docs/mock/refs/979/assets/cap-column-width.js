// #979 の表の見本: 1 列の幅の上限（表の見える幅 × 割合）を超える列だけを、上限まで狭めてセルの中で折り返す。
// 配布物が決めた列の幅（--mdmark-auto-width・--mdmark-auto-table-width）のうち、上限を超える列の値だけを書き換える。
// ほかの列は配布物が決めた幅のまま変えない。表全体が見える幅を超える場合は、今と同じく表の中で横にスクロールする。
// 今の幅で収まる表は変えない。狭めた結果で表が収まる場合は、余った幅を狭めた列へ戻し、表を見える幅に合わせる。
//
// nowrap を記載した列（.mdmark-wide）は折り返せないため狭めない。
// つまみは、見える幅より広い範囲まで広げられる（上限は、見える幅と、折り返さずに中身が収まる幅の大きい方）。
// 狭めた列は、見出しの中身が収まる幅まで狭められる。
// 狭めた列のピン止めは、狭める前の幅で判定する。見える幅を超える列は留まらず、見える幅に収まる列は狭めた幅で留まる

/** 矢印キー 1 回で変える幅（px。配布物と同じ） */
const STEP = 16;

/** 選んだが留まっていない列のピン止めのボタンの名前の後ろに付ける文言（配布物の PIN_UNPINNED_SUFFIX と同じ） */
const UNPINNED_SUFFIX = "（表の幅に収まらないため留まっていません）";

/** セルの左右の余白と罫線の幅（px） */
const insetOf = (cell) => {
  const style = getComputedStyle(cell);
  return ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce(
    (sum, name) => sum + Number.parseFloat(style[name]),
    0,
  );
};

/** 列ごとの、折り返さずに中身が収まる幅（px） */
const measureContents = (table, heads) => {
  const rows = [...(table.tBodies[0]?.rows ?? [])].filter((row) => row.cells.length === heads.length).slice(0, 200);
  const probes = rows.map((row) =>
    [...row.cells].map((cell) => {
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;width:max-content;white-space:nowrap;text-wrap:nowrap";
      probe.textContent = cell.textContent;
      cell.append(probe);
      return probe;
    }),
  );
  const widths = probes.map((row) => row.map((probe) => probe.getBoundingClientRect().width));
  for (const probe of probes.flat()) probe.remove();
  return heads.map((head, column) => Math.ceil(Math.max(0, ...widths.map((row) => row[column])) + insetOf(head)));
};

/** 表 1 つに、列の幅の上限を当て続ける。ratio は表の見える幅に掛ける割合 */
const attach = (wrapper, ratio) => {
  const scroller = wrapper.querySelector(".mdmark-table-scroll");
  const table = scroller?.querySelector("table");
  if (!table?.tHead) return;
  const heads = [...[...table.tHead.rows].at(-1).cells];
  const contents = measureContents(table, heads);
  // 読者がつまみで変えた列の外側の幅（px）
  const resized = new Map();
  // 見える幅まで狭めている列と、留められない間にピン止めを押した列
  const cappedColumns = new Set();
  const waiting = new Map();
  const cellsOf = (column) => [...table.rows].flatMap((row) => (row.cells.length === heads.length ? [row.cells[column]] : []));
  const visible = () => scroller.clientWidth - 2;
  const limit = () => Math.floor(visible() * ratio);
  // 列ごとの、配布物が決めた幅と、見本が書き換えた幅（px）。今の値が書き換えた幅と違えば、配布物が決め直した値とみなす
  const decided = new Map();
  const written = new Map();
  const autoWidth = (head, column) => {
    const now = Number.parseFloat(head.style.getPropertyValue("--mdmark-auto-width")) || head.offsetWidth;
    if (now !== written.get(column)) decided.set(column, now);
    return decided.get(column);
  };

  const apply = () => {
    // 描かれていない間（幅 0）は決めない
    if (scroller.clientWidth === 0) return;
    const autos = heads.map(autoWidth);
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const overflowing = sum(autos) > visible();
    heads.forEach((head, column) => {
      const capped = overflowing && !head.classList.contains("mdmark-wide") && autos[column] > limit();
      if (capped) cappedColumns.add(column);
      else cappedColumns.delete(column);
      for (const cell of cellsOf(column)) cell.classList.toggle("mock-capped", capped);
    });
    const caps = autos.map((auto, column) => (cappedColumns.has(column) ? limit() : auto));
    // 狭めた結果で表が収まる場合は、余った幅を狭めた列へ均等に戻す
    const rest = Math.max(0, visible() - sum(caps));
    const widths = caps.map((cap, column) => {
      const width = cappedColumns.has(column)
        ? Math.min(autos[column], cap + Math.floor(rest / cappedColumns.size))
        : cap;
      if (width !== autos[column]) {
        written.set(column, width);
        heads[column].style.setProperty("--mdmark-auto-width", `${width}px`);
      } else if (written.has(column)) {
        written.delete(column);
        heads[column].style.setProperty("--mdmark-auto-width", `${width}px`);
      }
      return resized.get(column) ?? width;
    });
    const total = `${sum(widths)}px`;
    if (table.style.getPropertyValue("--mdmark-auto-table-width") !== total) {
      table.style.setProperty("--mdmark-auto-table-width", total);
    }
  };

  /** 留められない列のピン止めのボタンを、選んだが留まっていない外観にする・元に戻す */
  const markWaiting = (column, pin, on) => {
    if (on) waiting.set(column, pin.getAttribute("aria-label"));
    const label = on ? `${waiting.get(column)}${UNPINNED_SUFFIX}` : waiting.get(column);
    if (!on) waiting.delete(column);
    pin.classList.toggle("is-unpinned", on);
    pin.setAttribute("aria-pressed", String(on));
    pin.setAttribute("aria-label", label);
    if (on) pin.title = label;
    else pin.removeAttribute("title");
  };

  /** 狭める前の幅が見える幅を超えるため、留めない列か。つまみで幅を変えた列は、変えた幅で配布物が判定する */
  const isTooWide = (column) =>
    !resized.has(column) && cappedColumns.has(column) && decided.get(column) > visible();

  // 配布物のピン止めの処理へ、押下をそのまま渡している間か
  let passing = false;
  const passClick = (pin) => {
    passing = true;
    pin.click();
    passing = false;
  };

  heads.forEach((head, column) => {
    const pin = head.querySelector(".mdmark-pin");
    pin?.addEventListener(
      "click",
      (event) => {
        if (passing || !isTooWide(column)) return;
        event.stopImmediatePropagation();
        markWaiting(column, pin, !waiting.has(column));
      },
      { capture: true },
    );
  });

  /** 列の外側の幅を変える。undefined は描いた直後の幅に戻す */
  const resize = (column, width) => {
    const head = heads[column];
    if (width === undefined) {
      resized.delete(column);
      head.style.removeProperty("width");
    } else {
      const min = Number.parseFloat(head.style.getPropertyValue("--mdmark-column-head-width")) || 0;
      const next = Math.min(Math.max(width, min), Math.max(visible(), contents[column]));
      resized.set(column, next);
      head.style.width = `${next - insetOf(head)}px`;
    }
    for (const cell of cellsOf(column)) cell.classList.toggle("is-resized", width !== undefined);
    apply();
  };

  // 配布物のつまみは見える幅で止まるため、見本では操作を差し替える
  heads.forEach((head, column) => {
    const handle = head.querySelector(".mdmark-col-resize");
    if (!handle) return;
    let start;
    const own = (type, listener) =>
      handle.addEventListener(
        type,
        (event) => {
          if (listener(event) === false) return;
          event.stopImmediatePropagation();
          event.preventDefault();
        },
        { capture: true },
      );
    own("pointerdown", (event) => {
      handle.setPointerCapture(event.pointerId);
      start = { x: event.clientX, width: head.offsetWidth };
    });
    own("pointermove", (event) => {
      if (!start) return false;
      if (event.clientX !== start.x) resize(column, start.width + event.clientX - start.x);
    });
    own("pointerup", () => {
      start = undefined;
    });
    own("dblclick", () => resize(column, undefined));
    own("keydown", (event) => {
      if (event.key === "ArrowRight") resize(column, head.offsetWidth + STEP);
      else if (event.key === "ArrowLeft") resize(column, head.offsetWidth - STEP);
      else if (event.key === "Enter") resize(column, undefined);
      else return false;
    });
  });

  /** 見える幅が変わった後、押してあるピン止めを、見える幅を超える列では外し、収まるようになった列では留め直す */
  const updatePins = () => {
    heads.forEach((head, column) => {
      const pin = head.querySelector(".mdmark-pin");
      if (!pin || resized.has(column)) return;
      const tooWide = isTooWide(column);
      if (waiting.has(column) && !tooWide) {
        markWaiting(column, pin, false);
        passClick(pin);
      } else if (!waiting.has(column) && tooWide && pin.getAttribute("aria-pressed") === "true") {
        passClick(pin);
        markWaiting(column, pin, true);
      }
    });
  };

  apply();
  new MutationObserver(apply).observe(table, { attributes: true, subtree: true, attributeFilter: ["style"] });
  new ResizeObserver(() => {
    apply();
    updatePins();
  }).observe(scroller);
};

/** 描いた文書の全ての表に、列の幅の上限を当てる */
export const attachColumnCap = ({ root, ratio }) => {
  for (const wrapper of root.querySelectorAll(".mdmark-table")) attach(wrapper, ratio);
};
