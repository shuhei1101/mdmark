// #979 の表の見本: 表の見える幅を超える列だけを、見える幅まで狭めてセルの中で折り返す。
// 配布物が決めた列の幅（--mdmark-auto-width・--mdmark-auto-table-width）のうち、見える幅を超える列の値だけを書き換える。
// ほかの列は配布物が決めた幅のまま変えない。表全体が見える幅を超える場合は、今と同じく表の中で横にスクロールする。
//
// nowrap を記載した列（.mdmark-wide）は折り返せないため狭めない。
// つまみは、見える幅より広い範囲まで広げられる（上限は、見える幅と、折り返さずに中身が収まる幅の大きい方）

/** 矢印キー 1 回で変える幅（px。配布物と同じ） */
const STEP = 16;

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

/** 表 1 つに、列の幅の上限を当て続ける */
const attach = (wrapper) => {
  const scroller = wrapper.querySelector(".mdmark-table-scroll");
  const table = scroller?.querySelector("table");
  if (!table?.tHead) return;
  const heads = [...[...table.tHead.rows].at(-1).cells];
  const contents = measureContents(table, heads);
  // 読者がつまみで変えた列の外側の幅（px）
  const resized = new Map();
  const cellsOf = (column) => [...table.rows].flatMap((row) => (row.cells.length === heads.length ? [row.cells[column]] : []));
  const limit = () => scroller.clientWidth - 2;
  const autoWidth = (head) => Number.parseFloat(head.style.getPropertyValue("--mdmark-auto-width")) || head.offsetWidth;

  const apply = () => {
    // 描かれていない間（幅 0）は決めない
    if (scroller.clientWidth === 0) return;
    const widths = heads.map((head, column) => {
      const auto = autoWidth(head);
      const capped = !head.classList.contains("mdmark-wide") && auto > limit();
      if (capped) head.style.setProperty("--mdmark-auto-width", `${limit()}px`);
      if (capped) for (const cell of cellsOf(column)) cell.classList.add("mock-capped");
      return resized.get(column) ?? (capped ? limit() : auto);
    });
    const total = `${widths.reduce((sum, width) => sum + width, 0)}px`;
    if (table.style.getPropertyValue("--mdmark-auto-table-width") !== total) {
      table.style.setProperty("--mdmark-auto-table-width", total);
    }
  };

  /** 列の外側の幅を変える。undefined は描いた直後の幅に戻す */
  const resize = (column, width) => {
    const head = heads[column];
    if (width === undefined) {
      resized.delete(column);
      head.style.removeProperty("width");
    } else {
      const min = Number.parseFloat(head.style.getPropertyValue("--mdmark-column-head-width")) || 0;
      const next = Math.min(Math.max(width, min), Math.max(limit(), contents[column]));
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

  apply();
  new MutationObserver(apply).observe(table, { attributes: true, subtree: true, attributeFilter: ["style"] });
  new ResizeObserver(apply).observe(scroller);
};

/** 描いた文書の全ての表に、列の幅の上限を当てる */
export const attachColumnCap = ({ root }) => {
  for (const wrapper of root.querySelectorAll(".mdmark-table")) attach(wrapper);
};
