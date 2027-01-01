import { afterEach, expect, test, vi } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type { ColumnResizeOptions } from "../../../../src/table/table-resize.interact.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { runSteps } from "../../helpers/layout-steps.ts";

/** `attachColumnResize` の引数。通知の関数は工程に区切らない関数で指定する（`onChange` は省くと何もせず、`isDrawable` は省くと全ての列を描ける） */
type AttachParams = {
  table: HTMLTableElement;
  options: Omit<
    ColumnResizeOptions,
    "onResize" | "onWidthWritten" | "schedule" | "onChange" | "isDrawable"
  > &
    Partial<Pick<ColumnResizeOptions, "onChange" | "isDrawable">> & {
      onResize: (column: number) => void;
      onWidthWritten?: () => void;
    };
};

/** 列の幅のつまみの操作を、工程に区切った処理を最後まで進める関数にして返却する（実装が無い間は各テストが個別に失敗する） */
const loadResize = async () => {
  const { attachColumnResize, ...rest } = await import(
    "../../../../src/table/table-resize.interact.ts"
  );
  return {
    ...rest,
    attachColumnResize: ({
      table,
      options: { onResize, onWidthWritten, ...options },
    }: AttachParams) => {
      const attached = runSteps(
        attachColumnResize({
          table,
          options: {
            onChange: () => undefined,
            isDrawable: () => true,
            ...options,
            onResize: function* (column) {
              yield "write";
              onResize(column);
            },
            ...(onWidthWritten
              ? {
                  onWidthWritten: function* () {
                    yield "write";
                    onWidthWritten();
                  },
                }
              : {}),
            schedule: (steps) => {
              runSteps(steps);
            },
          },
        }),
      );
      return {
        ...attached,
        refreshValues: () => {
          runSteps(attached.refreshValues());
        },
        restoreWidth: (params: { column: number; width: number }) => {
          runSteps(attached.restoreWidth(params));
        },
        drawPending: () => {
          runSteps(attached.drawPending());
        },
      };
    },
  };
};

const detachers: Array<() => void> = [];

/** 利用側のページが全ての要素に `box-sizing` を指定した状態にする */
const setPageBoxSizing = (value: "border-box" | "content-box"): void => {
  const style = document.createElement("style");
  style.textContent = `* { box-sizing: ${value} }`;
  document.head.append(style);
  detachers.push(() => {
    style.remove();
  });
};

/** 付けた操作の `detach` をテストの終わりに呼ぶ一覧へ登録し、付けた操作をそのまま返却する */
const track = <T extends { detach: () => void }>(attached: T): T => {
  detachers.push(attached.detach);
  return attached;
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** つまみが今の幅と範囲を示す属性 */
const ARIA_VALUES = ["aria-valuenow", "aria-valuemin", "aria-valuemax"];

/** 描いたときの見出しのセルの `--mdmark-column-min-width`（描く処理が入れる値の代わり） */
const INITIAL_MIN_WIDTH = "90px";

/** 名前・説明・更新日の 3 列で、各列の見出しの右端につまみを持つ表を配置し、表と見出しのセルとつまみを返却する */
const resizableTable = (): {
  table: HTMLTableElement;
  headCells: HTMLTableCellElement[];
  handles: HTMLElement[];
} => {
  const names = ["名前", "説明", "更新日"];
  const head = names
    .map(
      (...[name, column]) =>
        `<th scope="col" data-col="${String(column)}" style="--mdmark-column-min-width: ${INITIAL_MIN_WIDTH}"><span class="mdmark-th"><span class="mdmark-th-label">${name}</span></span><span class="mdmark-col-resize" role="separator" aria-orientation="vertical" tabindex="0" aria-label="「${name}」の列の幅" data-col="${String(column)}"></span></th>`,
    )
    .join("");
  const body = ["りんご", "描画を速くする", "2026-10-01"]
    .map(
      (...[value, column]) => `<td data-col="${String(column)}">${value}</td>`,
    )
    .join("");
  const root = createRootFromHtml(
    `<div class="mdmark-table" data-kind="data" data-features="sort pin filter resize"><div class="mdmark-table-scroll"><table><thead><tr>${head}</tr></thead><tbody><tr>${body}</tr></tbody></table></div></div>`,
  );
  const table = root.querySelector("table");
  if (!table) {
    throw new Error("表が無い");
  }
  const headCells = [...table.querySelectorAll<HTMLTableCellElement>("th")];
  const handles = [
    ...table.querySelectorAll<HTMLElement>(".mdmark-col-resize"),
  ];
  return { table, headCells, handles };
};

/** つまみに `pointerdown` から `pointerup` までを送信する（`dx` は横の移動量の px） */
const drag = ({
  handle,
  dx,
  pointerType = "mouse",
}: {
  handle: HTMLElement;
  dx: number;
  pointerType?: "mouse" | "touch";
}): void => {
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const init = { bubbles: true, cancelable: true, pointerId: 1, pointerType };
  handle.dispatchEvent(
    new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", { ...init, clientX: x + dx, clientY: y }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointerup", { ...init, clientX: x + dx, clientY: y }),
  );
};

/** つまみにキーを送信する */
const press = ({ handle, key }: { handle: HTMLElement; key: string }): void => {
  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
};

/** 合成したポインターは捕まえられないので、捕まえる処理だけを止める */
const stubPointerCapture = (): void => {
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    () => undefined,
  );
};

// ドラッグで列の幅だけを変え、ダブルクリックで戻す（正常系）
test("test_attach_column_resize_when_dragged", async () => {
  // 準備
  addStyles();
  stubPointerCapture();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const onResize = vi.fn();
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize,
      },
    }),
  );
  const before = headCells.map((cell) => cell.offsetWidth);
  // 実行: 1 列目のつまみを右へ 80px 動かす
  drag({ handle: defined(handles[0]), dx: 80 });
  // 検証
  expect(defined(headCells[0]).offsetWidth).toBe(defined(before[0]) + 80);
  expect(defined(headCells[1]).offsetWidth).toBe(before[1]);
  expect(defined(headCells[2]).offsetWidth).toBe(before[2]);
  expect(onResize).toHaveBeenCalledWith(0);
  // 実行・検証: ダブルクリックで付けた直後の幅に戻る
  defined(handles[0]).dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
  );
  expect(defined(headCells[0]).offsetWidth).toBe(before[0]);
  expect(
    defined(headCells[0]).style.getPropertyValue("--mdmark-column-min-width"),
  ).toBe(INITIAL_MIN_WIDTH);
});

// 自動で列の幅を決めた表では、ほかの列の幅を止めず、幅を入れた後に onWidthWritten を呼ぶ（正常系）
test("test_attach_column_resize_when_auto_width", async () => {
  // 準備
  addStyles();
  stubPointerCapture();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  table.setAttribute("data-auto-width", "");
  const calls: string[] = [];
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => calls.push("resize"),
        onWidthWritten: () => calls.push("written"),
      },
    }),
  );
  // 実行: 1 列目のつまみを右へ 80px 動かす
  drag({ handle: defined(handles[0]), dx: 80 });
  // 検証: ほかの列にインラインの幅が入らず、幅を入れるたびに onResize の前に onWidthWritten が呼ばれる
  expect(defined(headCells[1]).style.width).toBe("");
  expect(defined(headCells[2]).style.width).toBe("");
  expect(calls[0]).toBe("written");
  expect(calls.at(-1)).toBe("resize");
  expect(calls.indexOf("written")).toBeLessThan(calls.indexOf("resize"));
});

// ←→ キーで 16px ずつ変え、Enter で戻し、つまみの値を書き換える（正常系）
test("test_attach_column_resize_when_key", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => undefined,
      },
    }),
  );
  const before = defined(headCells[0]).offsetWidth;
  // 実行: → を 2 回
  press({ handle: defined(handles[0]), key: "ArrowRight" });
  press({ handle: defined(handles[0]), key: "ArrowRight" });
  // 検証
  const widened = defined(headCells[0]).offsetWidth;
  expect(widened).toBe(before + 32);
  expect(defined(handles[0]).getAttribute("aria-valuenow")).toBe(
    String(widened),
  );
  expect(defined(handles[0]).getAttribute("aria-valuetext")).toBe(
    `${String(widened)}px`,
  );
  // 実行・検証: ← を 1 回
  press({ handle: defined(handles[0]), key: "ArrowLeft" });
  expect(defined(headCells[0]).offsetWidth).toBe(before + 16);
  // 実行・検証: Enter で付けた直後の幅に戻る
  press({ handle: defined(handles[0]), key: "Enter" });
  expect(defined(headCells[0]).offsetWidth).toBe(before);
});

// 列の最小幅と上限で止める（正常系）
test("test_attach_column_resize_when_clamped", async () => {
  // 準備
  addStyles();
  stubPointerCapture();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  // 1 列目の見出しに並べ替え・ピン止めのボタンを並べ、収まる外側の幅を `--mdmark-column-head-width` に入れる
  const first = defined(headCells[0]);
  first
    .querySelector(".mdmark-th")
    ?.insertAdjacentHTML(
      "beforeend",
      '<span class="mdmark-sort-icon" style="display:inline-block;width:1em"></span><button class="mdmark-pin" type="button" aria-pressed="false" style="width:1.5em"></button>',
    );
  const label = first.querySelector<HTMLElement>(".mdmark-th-label");
  if (label) {
    label.textContent = "更新した日時の列";
  }
  const content = first.querySelector<HTMLElement>(".mdmark-th");
  const style = getComputedStyle(first);
  const inset =
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight) +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth);
  const probe = content?.cloneNode(true) as HTMLElement;
  probe.style.cssText =
    "position:absolute;visibility:hidden;white-space:nowrap;width:max-content";
  first.append(probe);
  const headWidth = Math.ceil(probe.getBoundingClientRect().width + inset);
  probe.remove();
  expect(headWidth).toBeGreaterThan(
    6 * Number.parseFloat(style.fontSize) + inset,
  );
  first.style.setProperty(
    "--mdmark-column-head-width",
    `${String(headWidth)}px`,
  );
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 200,
        onResize: () => undefined,
      },
    }),
  );
  // 実行: 右へ 2000px
  drag({ handle: defined(handles[0]), dx: 2000 });
  // 検証
  expect(defined(headCells[0]).offsetWidth).toBe(200);
  expect(defined(handles[0]).getAttribute("aria-valuemax")).toBe("200");
  // 実行: 左へ 2000px
  drag({ handle: defined(handles[0]), dx: -2000 });
  // 検証
  expect(String(defined(headCells[0]).offsetWidth)).toBe(
    defined(handles[0]).getAttribute("aria-valuemin"),
  );
  expect(defined(headCells[0]).offsetWidth).toBeGreaterThanOrEqual(headWidth);
});

// タッチの 2 回のタップの間隔でダブルタップを見分け、ドラッグの終わりはタップに数えない（正常系）
test("test_attach_column_resize_when_double_tap", async () => {
  // 準備: タップの時刻は performance.now() で測る
  addStyles();
  stubPointerCapture();
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => undefined,
      },
    }),
  );
  const before = defined(headCells[0]).offsetWidth;
  // 実行・検証: 100ms の間隔の 2 回のタップで戻る
  drag({ handle: defined(handles[0]), dx: 60, pointerType: "touch" });
  now += 1000;
  drag({ handle: defined(handles[0]), dx: 0, pointerType: "touch" });
  now += 100;
  drag({ handle: defined(handles[0]), dx: 0, pointerType: "touch" });
  expect(defined(headCells[0]).offsetWidth).toBe(before);
  // 実行・検証: 400ms の間隔の 2 回のタップでは戻らない
  now += 1000;
  drag({ handle: defined(handles[0]), dx: 60, pointerType: "touch" });
  now += 1000;
  drag({ handle: defined(handles[0]), dx: 0, pointerType: "touch" });
  now += 400;
  drag({ handle: defined(handles[0]), dx: 0, pointerType: "touch" });
  expect(defined(headCells[0]).offsetWidth).toBe(before + 60);
  // 実行・検証: ドラッグの直後 100ms 以内の 1 回のタップでは戻らない
  now += 1000;
  drag({ handle: defined(handles[0]), dx: 60, pointerType: "touch" });
  now += 100;
  drag({ handle: defined(handles[0]), dx: 0, pointerType: "touch" });
  expect(defined(headCells[0]).offsetWidth).toBe(before + 120);
});

// 削除する関数で受け取りと幅の指定を解除する（正常系）
test("test_attach_column_resize_when_detached", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const { detach } = attachColumnResize({
    table,
    options: {
      headCells,
      maxWidth: () => 2000,
      onResize: () => undefined,
    },
  });
  const before = defined(headCells[0]).offsetWidth;
  press({ handle: defined(handles[0]), key: "ArrowRight" });
  // 実行
  detach();
  press({ handle: defined(handles[0]), key: "ArrowRight" });
  // 検証
  expect(defined(headCells[0]).style.width).toBe("");
  expect(defined(headCells[0]).style.minWidth).toBe("");
  expect(defined(headCells[0]).offsetWidth).toBe(before);
});

// 上限が今の幅より小さい列でも、aria-valuemax を今の幅にして大小の順を保つ（正常系）
test("test_attach_column_resize_when_max_below_width", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const width = defined(headCells[0]).offsetWidth;
  // 実行
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => width - 40,
        onResize: () => undefined,
      },
    }),
  );
  // 検証
  const now = Number(defined(handles[0]).getAttribute("aria-valuenow"));
  expect(now).toBe(width);
  expect(Number(defined(handles[0]).getAttribute("aria-valuemax"))).toBe(now);
  expect(
    Number(defined(handles[0]).getAttribute("aria-valuemin")),
  ).toBeLessThanOrEqual(now);
});

// 配置の前で今の幅が 0 のときも、aria-valuemin を今の幅にして大小の順を保つ（正常系）
test("test_attach_column_resize_when_not_laid_out", async () => {
  // 準備: 表を display: none の要素の中に配置し、見出しのセルの offsetWidth を 0 にする
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const root = table.closest<HTMLElement>(".mdmark");
  if (!root) {
    throw new Error("描く先の要素が無い");
  }
  root.style.display = "none";
  // 実行
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => table.parentElement?.clientWidth ?? 0,
        onResize: () => undefined,
      },
    }),
  );
  // 検証
  for (const handle of handles) {
    expect(handle.getAttribute("aria-valuenow")).toBe("0");
    expect(handle.getAttribute("aria-valuemin")).toBe("0");
    expect(Number(handle.getAttribute("aria-valuemax"))).toBeGreaterThanOrEqual(
      0,
    );
    for (const name of ARIA_VALUES) {
      expect(Number.isNaN(Number(handle.getAttribute(name)))).toBe(false);
    }
  }
});

// 列の最小幅に、列の中身が収まる幅を含める（正常系）
test("test_attach_column_resize_when_content_width", async () => {
  // 準備
  addStyles();
  stubPointerCapture();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  headCells[0]?.style.setProperty("--mdmark-column-content-width", "320px");
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => undefined,
      },
    }),
  );
  // 実行
  drag({ handle: defined(handles[0]), dx: 400 });
  drag({ handle: defined(handles[0]), dx: -400 });
  // 検証
  expect(headCells[0]?.offsetWidth).toBe(320);
  expect(handles[0]?.getAttribute("aria-valuemin")).toBe("320");
});

// 上限まで狭めた列は、最も長い半角の単語の幅に止められず、見出しの中身の幅まで狭められる（正常系）
test("test_attach_column_resize_when_capped", async () => {
  // 準備
  addStyles();
  stubPointerCapture();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const [head] = headCells;
  const cell = defined(table.tBodies[0]?.rows[0]?.cells[0]);
  cell.textContent = `https://example.com/${"a".repeat(60)}`;
  table.setAttribute("data-auto-width", "");
  for (const target of [defined(head), cell]) {
    target.classList.add("is-capped");
  }
  head?.style.setProperty("--mdmark-column-head-width", "120px");
  head?.style.setProperty("--mdmark-column-min-width", "6em");
  const lineHeight = Number.parseFloat(getComputedStyle(cell).lineHeight);
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => undefined,
      },
    }),
  );
  // 実行
  drag({ handle: defined(handles[0]), dx: 400 });
  drag({ handle: defined(handles[0]), dx: -900 });
  // 検証
  const style = getComputedStyle(defined(head));
  const sixEm =
    6 * Number.parseFloat(style.fontSize) +
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight) +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth);
  const narrowest = Math.max(120, sixEm);
  expect(Math.abs((head?.offsetWidth ?? 0) - narrowest)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(Number(handles[0]?.getAttribute("aria-valuemin")) - narrowest),
  ).toBeLessThanOrEqual(1);
  expect(cell.scrollWidth).toBeLessThanOrEqual(cell.offsetWidth);
  expect(cell.offsetHeight).toBeGreaterThan(lineHeight * 2);
});

// document に取り付ける前に付けた表でも NaN を入れず、取り付けた後の refreshValues で全ての列の値を書き換える（正常系）
test("test_attach_column_resize_when_attached_after", async () => {
  // 準備: 表を描いた要素を document から外す
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const root = table.closest<HTMLElement>(".mdmark");
  if (!root) {
    throw new Error("描く先の要素が無い");
  }
  root.remove();
  const { refreshValues } = track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 400,
        onResize: () => undefined,
      },
    }),
  );
  // 検証: 取り付ける前も NaN でない整数
  for (const handle of handles) {
    for (const name of ARIA_VALUES) {
      expect(Number.isInteger(Number(handle.getAttribute(name)))).toBe(true);
    }
  }
  // 実行
  document.body.append(root);
  refreshValues();
  // 検証
  handles.forEach((...[handle, column]) => {
    const width = headCells[column]?.offsetWidth ?? 0;
    expect(width).toBeGreaterThan(0);
    expect(handle.getAttribute("aria-valuenow")).toBe(String(width));
    expect(handle.getAttribute("aria-valuetext")).toBe(`${String(width)}px`);
    expect(handle.getAttribute("aria-valuemax")).toBe("400");
    expect(Number(handle.getAttribute("aria-valuemin"))).toBeLessThanOrEqual(
      width,
    );
  });
});

// 上限が変わった後の refreshValues で、操作していない列の aria-valuemax も書き換える（正常系）
test("test_attach_column_resize_when_refreshed_after_max_changed", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  let limit = 800;
  const { refreshValues } = track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => limit,
        onResize: () => undefined,
      },
    }),
  );
  for (const handle of handles) {
    expect(handle.getAttribute("aria-valuemax")).toBe("800");
  }
  // 実行
  limit = 500;
  refreshValues();
  // 検証
  handles.forEach((...[handle, column]) => {
    const width = headCells[column]?.offsetWidth ?? 0;
    expect(handle.getAttribute("aria-valuemax")).toBe(
      String(Math.max(500, width)),
    );
  });
  expect(handles).not.toContain(document.activeElement);
});

// 付ける途中で例外が起きたら、付けた受け取りと属性を取り除き、描いたときの変数に戻して投げる（異常系）
test("test_attach_column_resize_when_failed", async () => {
  // 準備: 最小幅を測るために変数を解除している間に失敗させる
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const error = new Error("最小幅の計測の失敗");
  const original = window.getComputedStyle.bind(window);
  const minWidthOf = (cell: HTMLElement): string =>
    cell.style.getPropertyValue("--mdmark-column-min-width");
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
    if (element === headCells[1] && minWidthOf(headCells[1]) === "") {
      throw error;
    }
    return original(element);
  });
  // 実行・検証
  expect(() =>
    attachColumnResize({
      table,
      options: { headCells, maxWidth: () => 2000, onResize: () => undefined },
    }),
  ).toThrow(error);
  expect(headCells.map(minWidthOf)).toEqual(
    headCells.map(() => INITIAL_MIN_WIDTH),
  );
  const width = defined(headCells[0]).offsetWidth;
  press({ handle: defined(handles[0]), key: "ArrowRight" });
  expect(defined(headCells[0]).offsetWidth).toBe(width);
  for (const handle of handles) {
    expect(ARIA_VALUES.map((name) => handle.getAttribute(name))).toEqual(
      ARIA_VALUES.map(() => null),
    );
  }
});

// 利用側が余白を幅に含める指定をしても、操作した列のみを、動かした分だけ変える（正常系）
test("test_attach_column_resize_when_border_box", async () => {
  // 準備
  addStyles();
  setPageBoxSizing("border-box");
  stubPointerCapture();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => undefined,
      },
    }),
  );
  const widths = () => headCells.map((cell) => cell.offsetWidth);
  const [first = 0, ...others] = widths();
  // 実行
  drag({ handle: defined(handles[0]), dx: 80 });
  const dragged = widths();
  press({ handle: defined(handles[0]), key: "ArrowRight" });
  const pressed = widths();
  // 検証
  [first + 80, ...others].forEach((...[width, column]) => {
    expect(Math.abs((dragged[column] ?? 0) - width)).toBeLessThanOrEqual(1);
  });
  [first + 96, ...others].forEach((...[width, column]) => {
    expect(Math.abs((pressed[column] ?? 0) - width)).toBeLessThanOrEqual(1);
  });
});

// restoreWidth は通知せずに範囲に収めて描き、指定された幅を保持する（正常系）
test("test_attach_column_resize_when_restored", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const onChange = vi.fn();
  const { restoreWidth, widths } = track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 200,
        onResize: () => undefined,
        onChange,
      },
    }),
  );
  // 実行
  restoreWidth({ column: 0, width: 180 });
  restoreWidth({ column: 1, width: 400 });
  // 検証
  expect(headCells[0]?.offsetWidth).toBe(180);
  expect(headCells[1]?.offsetWidth).toBe(200);
  expect(widths()).toEqual([
    { column: 0, width: 180 },
    { column: 1, width: 400 },
  ]);
  expect(onChange).not.toHaveBeenCalled();
  // 実行: 読者の操作で狭める
  press({ handle: defined(handles[1]), key: "ArrowLeft" });
  // 検証
  expect(headCells[1]?.offsetWidth).toBe(184);
  expect(widths()).toEqual([
    { column: 0, width: 180 },
    { column: 1, width: 184 },
  ]);
  expect(onChange).toHaveBeenCalledTimes(1);
});

// 描けない列の幅は保持のみし、描けるようになった後の drawPending で 1 回描く（正常系）
test("test_attach_column_resize_when_pending", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells } = resizableTable();
  const head = defined(headCells[0]);
  const onResize = vi.fn();
  let drawable = false;
  const { restoreWidth, drawPending, widths } = track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize,
        isDrawable: () => drawable,
      },
    }),
  );
  // 実行
  restoreWidth({ column: 0, width: 180 });
  drawPending();
  // 検証
  expect(widths()).toEqual([{ column: 0, width: 180 }]);
  expect(head.classList.contains("is-resized")).toBe(false);
  expect(head.style.width).toBe("");
  // 実行
  drawable = true;
  drawPending();
  drawPending();
  // 検証
  expect(head.offsetWidth).toBe(180);
  expect(onResize).toHaveBeenCalledTimes(1);
});

// 幅の指定を解除した列は、保持した幅を破棄する（正常系）
test("test_attach_column_resize_when_width_reset", async () => {
  // 準備
  addStyles();
  const { attachColumnResize } = await loadResize();
  const { table, headCells, handles } = resizableTable();
  const head = defined(headCells[0]);
  const onChange = vi.fn();
  const { restoreWidth, widths } = track(
    attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: () => 2000,
        onResize: () => undefined,
        onChange,
      },
    }),
  );
  const before = head.offsetWidth;
  restoreWidth({ column: 0, width: before + 80 });
  // 実行
  defined(handles[0]).dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
  );
  // 検証
  expect(widths()).toEqual([]);
  expect(head.offsetWidth).toBe(before);
  expect(onChange).toHaveBeenCalledTimes(1);
});

// 余白と利用側の指定によらず、外側の幅を指定した幅にする（正常系）
test.each(["content-box", "border-box"] as const)(
  "test_write_column_width (%s)",
  async (boxSizing) => {
    // 準備
    setPageBoxSizing(boxSizing);
    const { writeColumnWidth } = await loadResize();
    const root = createRootFromHtml(
      '<table style="table-layout: fixed; width: 200px; border-spacing: 0"><thead><tr><th style="padding: 0 56px 0 12px">名前</th></tr></thead></table>',
    );
    const cell = defined(root.querySelector("th"));
    // 実行
    writeColumnWidth({ cell, width: 200 });
    const written = cell.offsetWidth;
    defined(root.querySelector("table")).style.width = "auto";
    cell.style.paddingRight = "24px";
    // 検証
    expect(written).toBe(200);
    expect(cell.offsetWidth).toBe(200);
  },
);
