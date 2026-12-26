import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as TableStickyInteractModule from "../../../../src/table/table-sticky.interact.ts";
import { elementOf, itemsOf } from "../../../checked.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import {
  createFilledTable,
  filledRows,
  removeFilledTables,
  wideColumns,
} from "../../helpers/filled-table.ts";
import { countLayouts, runSteps } from "../../helpers/layout-steps.ts";
import { nextFrames } from "../../helpers/long-table.ts";
import {
  addOutsideButton,
  removeOutsideButtons,
} from "../../helpers/unpressable-table.ts";

/** 見出し行と集計の行を留める処理を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadSticky = (): Promise<typeof TableStickyInteractModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/table/table-sticky.interact.ts",
      import.meta.url,
    ).href
  );

/** 集計の行を配置する表の操作を読み込む */
const loadTables = () => import("../../../../src/table/table.interact.ts");

const detachers: Array<() => void> = [];

/** 行の数と集計の行を持つ data の表の文書 */
const longTable = (rows: number): string => {
  return [
    '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "sum"}]}}} -->',
    "",
    "| 番号 | 数量 |",
    "| --- | --- |",
    ...Array.from(
      { length: rows },
      (...[, i]) => `| ${String(i + 1)} | ${String(i + 1)} |`,
    ),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 次の描画の更新を待つ */
const nextFrame = (): Promise<void> => {
  return new Promise((resolve) =>
    requestAnimationFrame(() => {
      resolve();
    }),
  );
};

/** 表の囲みか表自身に入れた CSS 変数の値を返却する（入れていなければ空） */
const stickyVar = ({
  root,
  name,
}: {
  root: HTMLElement;
  name: string;
}): string => {
  const elements = root.querySelectorAll<HTMLElement>(
    ".mdmark-table, .mdmark-table table",
  );
  for (const element of elements) {
    const value = element.style.getPropertyValue(name);
    if (value) {
      return value;
    }
  }
  return "";
};

/** 留め方の属性を、描く先の要素かその中の要素から探して値を返却する */
const stickyMode = (root: HTMLElement): string | null => {
  return (
    root.getAttribute("data-mdmark-sticky") ??
    root
      .querySelector("[data-mdmark-sticky]")
      ?.getAttribute("data-mdmark-sticky") ??
    null
  );
};

/** 表を包む横のスクロールの要素の留め方の属性を返却する（包む要素が無ければ null） */
const wrapperMode = (root: HTMLElement): string | null => {
  return (
    root
      .querySelector(".mdmark-table-scroll")
      ?.getAttribute("data-mdmark-sticky") ?? null
  );
};

/** 表の部品で包まない、行の数だけ本文の行を持つ表の HTML */
const bareTable = (rows: number): string => {
  const body = Array.from(
    { length: rows },
    (...[, i]) => `<tr><td>${String(i + 1)}</td><td>${String(i + 1)}</td></tr>`,
  ).join("");
  return `<table><thead><tr><th>番号</th><th>数量</th></tr></thead><tbody>${body}</tbody></table>`;
};

/** 表の見出し行の最初のセルを返却する */
const headCell = (root: HTMLElement): HTMLElement => {
  const cell = root.querySelector<HTMLElement>("thead th");
  if (!cell) {
    throw new Error("見出し行が無い");
  }
  return cell;
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeOutsideButtons();
  removeRoots();
  removeFilledTables();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.scrollTo(0, 0);
});

// animation-timeline を持つブラウザでは動く範囲を CSS 変数に入れる（正常系）
test("test_attach_sticky_rows_when_timeline", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(true);
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root } = createRoot(longTable(30));
  detachers.push(attachTables({ root }));
  // 実行
  const detach = attachStickyRows(root);
  // 検証: 付けた後は表を包む要素が属性を持ち、動く範囲が入る
  expect(wrapperMode(root)).toBe("timeline");
  expect(root.hasAttribute("data-mdmark-sticky")).toBe(false);
  expect(
    Number.parseFloat(stickyVar({ root, name: "--mdmark-sticky-head-max" })),
  ).toBeGreaterThan(0);
  expect(
    Number.parseFloat(stickyVar({ root, name: "--mdmark-sticky-foot-max" })),
  ).toBeGreaterThan(0);
  // 実行・検証: 削除すると属性と CSS 変数が無くなる
  detach();
  expect(stickyMode(root)).toBeNull();
  expect(stickyVar({ root, name: "--mdmark-sticky-head-max" })).toBe("");
  expect(stickyVar({ root, name: "--mdmark-sticky-foot-max" })).toBe("");
});

// animation-timeline を持たないブラウザではスクロールに合わせてずらす量を入れる（正常系）
test("test_attach_sticky_rows_when_script", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root } = createRoot(longTable(60));
  detachers.push(attachTables({ root }));
  const head = headCell(root);
  const headTop = head.getBoundingClientRect().top + window.scrollY;
  detachers.push(attachStickyRows(root));
  // 実行: 見出し行の上端が画面の上端より 300px 上になるまでスクロールする
  window.scrollTo(0, headTop + 300);
  await nextFrame();
  // 検証
  expect(wrapperMode(root)).toBe("script");
  expect(root.hasAttribute("data-mdmark-sticky")).toBe(false);
  await vi.waitFor(() => {
    expect(stickyVar({ root, name: "--mdmark-sticky-head-shift" })).toBe(
      "300px",
    );
  });
  expect(stickyVar({ root, name: "--mdmark-sticky-foot-reach" })).toBe("2px");
  expect(Math.round(head.getBoundingClientRect().top)).toBe(0);
  const foot = root.querySelector<HTMLElement>("tfoot td");
  expect(Math.round(foot?.getBoundingClientRect().bottom ?? 0)).toBe(
    document.documentElement.clientHeight,
  );
});

// 削除した後はスクロールしても書き換えない（正常系）
test("test_attach_sticky_rows_when_detached", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root } = createRoot(longTable(60));
  detachers.push(attachTables({ root }));
  const headTop = headCell(root).getBoundingClientRect().top + window.scrollY;
  const detach = attachStickyRows(root);
  detach();
  // 実行
  window.scrollTo(0, headTop + 300);
  await nextFrame();
  await nextFrame();
  // 検証
  expect(stickyMode(root)).toBeNull();
  expect(stickyVar({ root, name: "--mdmark-sticky-head-shift" })).toBe("");
});

// スクロールする区画の中の表は、区画の上端からずれの分だけ下・区画の下端を基準にずらす量を入れる（正常系）
test("test_attach_sticky_rows_when_in_scroller", async () => {
  // 準備: 上端が画面の 100px の位置にある高さ 400px のスクロールする区画の中に表を描く
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root } = createRoot(longTable(60));
  const scroller = document.createElement("div");
  scroller.style.cssText =
    "position: fixed; top: 100px; left: 0; width: 800px; height: 400px; overflow: auto; --mdmark-sticky-top: 40px";
  document.body.append(scroller);
  scroller.append(root);
  detachers.push(() => {
    scroller.remove();
  });
  detachers.push(attachTables({ root }));
  const head = headCell(root);
  const headOffset =
    head.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop;
  detachers.push(attachStickyRows(root));
  // 実行: 見出し行の上端が区画の上端より 300px 上になるまで区画をスクロールする
  scroller.scrollTop = headOffset + 300;
  scroller.dispatchEvent(new Event("scroll"));
  await nextFrame();
  // 検証: 見出し行は区画の上端 + 40px、集計の行は区画の下端に留まる
  await vi.waitFor(() => {
    expect(
      Math.abs(head.getBoundingClientRect().top - 140),
    ).toBeLessThanOrEqual(1);
  });
  const foot = root.querySelector<HTMLElement>("tfoot td");
  expect(
    Math.abs((foot?.getBoundingClientRect().bottom ?? 0) - 500),
  ).toBeLessThanOrEqual(1);
});

// 表の部品で包まない表も、table に属性を付けて留める（正常系）
test("test_attach_sticky_rows_when_unwrapped", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRows } = await loadSticky();
  const root = createRootFromHtml(bareTable(60));
  const table = root.querySelector<HTMLTableElement>("table");
  if (!table) {
    throw new Error("表が無い");
  }
  const headTop = headCell(root).getBoundingClientRect().top + window.scrollY;
  detachers.push(attachStickyRows(root));
  // 実行: 見出し行の上端が画面の上端より 300px 上になるまでスクロールする
  window.scrollTo(0, headTop + 300);
  await nextFrame();
  // 検証
  expect(table.getAttribute("data-mdmark-sticky")).toBe("script");
  await vi.waitFor(() => {
    expect(table.style.getPropertyValue("--mdmark-sticky-head-shift")).toBe(
      "300px",
    );
  });
});

// px 以外の長さの留める位置も JS でずらす量に換算する（正常系）
test("test_attach_sticky_rows_when_sticky_top_calc", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRows } = await loadSticky();
  const root = createRootFromHtml(bareTable(60));
  root.style.setProperty("--mdmark-sticky-top", "calc(.25rem * 24)");
  const headTop = headCell(root).getBoundingClientRect().top + window.scrollY;
  detachers.push(attachStickyRows(root));
  // 実行: 見出し行の上端が画面の上端より 300px 上になるまでスクロールする
  window.scrollTo(0, headTop + 300);
  await nextFrame();
  // 検証
  await vi.waitFor(() => {
    expect(
      Math.abs(headCell(root).getBoundingClientRect().top - 96),
    ).toBeLessThanOrEqual(1);
  });
});

// 横にだけスクロールする要素の中の表は、画面を基準にし、animation-timeline を持つブラウザでも JS でずらす（正常系）
test("test_attach_sticky_rows_when_in_wide_range", async () => {
  // 準備: 横にだけスクロールする要素（縦にははみ出さない）の中に表を描く
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(true);
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root } = createRoot(longTable(60));
  const range = document.createElement("div");
  range.style.overflowX = "auto";
  range.append(...root.childNodes);
  root.append(range);
  detachers.push(attachTables({ root }));
  const head = headCell(root);
  const headTop = head.getBoundingClientRect().top + window.scrollY;
  detachers.push(attachStickyRows(root));
  // 実行: 見出し行の上端が画面の上端より 300px 上になるまでページをスクロールする
  window.scrollTo(0, headTop + 300);
  await nextFrame();
  // 検証
  expect(wrapperMode(root)).toBe("script");
  await vi.waitFor(() => {
    expect(stickyVar({ root, name: "--mdmark-sticky-head-shift" })).toBe(
      "300px",
    );
  });
  expect(Math.abs(head.getBoundingClientRect().top)).toBeLessThanOrEqual(1);
});

/** `columns` の機能と集計の行を持ち、本文の行の数だけ行を持つ表の文書 */
const menuTable = (rows: number): string => {
  return longTable(rows).replace(
    '"kind": "data", ',
    '"kind": "data", "features": {"columns": {}}, ',
  );
};

/** セレクタの要素の上端がボタンの下端の直下（±4px）にあり、矩形が画面の中に入っていることを確かめる */
const expectBelowButton = ({
  root,
  selector,
  button,
}: {
  root: HTMLElement;
  selector: string;
  button: HTMLElement;
}): void => {
  const element = root.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`要素が無い: ${selector}`);
  }
  const rect = element.getBoundingClientRect();
  expect(
    Math.abs(rect.top - button.getBoundingClientRect().bottom),
  ).toBeLessThanOrEqual(4);
  expect(inViewport(rect)).toBe(true);
};

/** 矩形が画面の中に入っているか */
const inViewport = (rect: DOMRect): boolean => {
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= document.documentElement.clientHeight &&
    rect.right <= document.documentElement.clientWidth
  );
};

// 表のメニューのボタンを見出し行と同じだけ下へずらす（正常系）
test.each([false, true])(
  "test_attach_sticky_rows_when_table_menu (CSS.supports: %s)",
  async (supports) => {
    // 準備
    addStyles();
    vi.spyOn(CSS, "supports").mockReturnValue(supports);
    const { attachStickyRows } = await loadSticky();
    const { attachTables } = await loadTables();
    const { root } = createRoot(menuTable(60));
    detachers.push(attachTables({ root }));
    const head = headCell(root);
    const button = root.querySelector<HTMLButtonElement>(
      "button.mdmark-table-menu",
    );
    if (!button) {
      throw new Error("表のメニューのボタンが無い");
    }
    const offset =
      button.getBoundingClientRect().top - head.getBoundingClientRect().top;
    const headTop = head.getBoundingClientRect().top + window.scrollY;
    detachers.push(attachStickyRows(root));
    // 実行: 見出し行の上端が画面の上端より 300px 上になるまでスクロールする
    window.scrollTo(0, headTop + 300);
    await nextFrame();
    // 検証: ボタンが見出し行と同じだけずれる
    if (!supports) {
      await vi.waitFor(() => {
        expect(stickyVar({ root, name: "--mdmark-sticky-head-shift" })).toBe(
          "300px",
        );
      });
    }
    // スクロール連動のアニメーションは数フレーム後に進むため、見出し行が上端に留まるまで待つ
    await vi.waitFor(() => {
      expect(Math.abs(head.getBoundingClientRect().top)).toBeLessThanOrEqual(1);
      const now =
        button.getBoundingClientRect().top - head.getBoundingClientRect().top;
      expect(Math.abs(now - offset)).toBeLessThanOrEqual(1);
    });
    // 実行・検証: 開いた表のメニューがボタンの直下で画面の中にある
    button.click();
    expectBelowButton({ root, selector: ".mdmark-table-menu-panel", button });
    // 実行・検証: テーブル設定のパネルもボタンの直下で画面の中にある
    root
      .querySelector<HTMLButtonElement>(
        'button.mdmark-table-menu-item[data-action="settings"]',
      )
      ?.click();
    expectBelowButton({ root, selector: ".mdmark-table-settings", button });
  },
);

/** 折りたたみに入れた、表のメニューのボタンと集計の行を持つ表の文書 */
const foldedTable = ({
  open,
  rows = 5,
}: {
  open: boolean;
  rows?: number;
}): string => {
  return menuTable(rows).replace(
    '"kind": "data", ',
    `"kind": "data", "collapse": {"open": ${String(open)}}, `,
  );
};

/** 表の上端から見出し行・表のメニューのボタンの上端までの距離と、表の下端から集計の行の下端までの距離 */
const stickyOffsets = (root: HTMLElement) => {
  const rectOf = (selector: string): DOMRect =>
    elementOf({
      value: root.querySelector(selector),
      type: HTMLElement,
    }).getBoundingClientRect();
  const table = rectOf(".mdmark-table-scroll");
  return {
    head: rectOf("thead th").top - table.top,
    menu: rectOf("button.mdmark-table-menu").top - table.top,
    foot: rectOf("tfoot td").bottom - table.bottom,
  };
};

// 折りたたむ表でも、表のメニューのボタンが見出し行と一緒に動く（正常系）
test.each([false, true])(
  "test_attach_sticky_rows_when_table_menu_folded (CSS.supports: %s)",
  async (supports) => {
    // 準備
    addStyles();
    vi.spyOn(CSS, "supports").mockReturnValue(supports);
    const { attachStickyRows } = await loadSticky();
    const { attachTables } = await loadTables();
    const { root } = createRoot(foldedTable({ open: true, rows: 60 }));
    expect(root.querySelector(".mdmark-fold-body thead")).not.toBeNull();
    detachers.push(attachTables({ root }));
    const head = headCell(root);
    const button = elementOf({
      value: root.querySelector("button.mdmark-table-menu"),
      type: HTMLButtonElement,
    });
    const offsetOf = (): number =>
      button.getBoundingClientRect().top - head.getBoundingClientRect().top;
    const offset = offsetOf();
    const headTop = head.getBoundingClientRect().top + window.scrollY;
    detachers.push(attachStickyRows(root));
    // 実行: 見出し行の上端が画面の上端より 300px 上になるまでスクロールする
    window.scrollTo(0, headTop + 300);
    await nextFrame();
    // 検証
    await vi.waitFor(() => {
      expect(Math.abs(head.getBoundingClientRect().top)).toBeLessThanOrEqual(1);
      expect(Math.abs(offsetOf() - offset)).toBeLessThanOrEqual(1);
    });
  },
);

// 閉じた折りたたみの中の表を開くと、見出し行・集計の行・表のメニューのボタンが、開いた状態で付けた表と同じ位置にある（正常系）
test("test_attach_sticky_rows_when_closed_details", async () => {
  // 準備
  addStyles();
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root: opened } = createRoot(foldedTable({ open: true }));
  const { root: closed } = createRoot(foldedTable({ open: false }));
  for (const root of [opened, closed]) {
    detachers.push(attachTables({ root }));
    detachers.push(attachStickyRows(root));
  }
  // 準備: 閉じている間にレイアウトを計算させる
  for (let frame = 0; frame < 3; frame += 1) {
    stickyOffsets(closed);
    await nextFrame();
  }
  const closedAnimation = getComputedStyle(headCell(closed)).animationName;
  // 実行
  elementOf({
    value: closed.querySelector("details"),
    type: HTMLDetailsElement,
  }).open = true;
  await nextFrame();
  // 検証
  const expected = stickyOffsets(opened);
  const actual = stickyOffsets(closed);
  expect(Math.abs(actual.head - expected.head)).toBeLessThanOrEqual(1);
  expect(Math.abs(actual.menu - expected.menu)).toBeLessThanOrEqual(1);
  expect(Math.abs(actual.foot - expected.foot)).toBeLessThanOrEqual(1);
  expect(closedAnimation).toBe("none");
  expect(getComputedStyle(headCell(closed)).animationName).toBe(
    "mdmark-table-head",
  );
});

/** 表ごとの留め方の属性と、留める位置の CSS 変数 */
const stickyStates = (roots: HTMLElement[]) =>
  roots.map((root) => ({
    mode: wrapperMode(root),
    variables: [
      "--mdmark-sticky-head-max",
      "--mdmark-sticky-foot-max",
      "--mdmark-sticky-head-shift",
      "--mdmark-sticky-foot-shift",
      "--mdmark-sticky-foot-reach",
    ].map((name) => stickyVar({ root, name })),
  }));

/** 処理をまとめて進め、続くフレームのスクロール連動と通知の計算を終えるまでに増えた、レイアウトの計算の回数を返却する */
const attachCounted = (steps: Array<LayoutSteps<() => void>>) =>
  countLayouts(async () => {
    const attached = runLayoutSteps(steps);
    for (let frame = 0; frame < 3; frame += 1) {
      await nextFrame();
    }
    return attached;
  });

// 要素の数によらず、レイアウトの計算の回数を同じにする（正常系）
test.each([true, false])(
  "test_attach_sticky_rows_steps_when_many_roots (CSS.supports: %s)",
  async (supports) => {
    // 準備
    addStyles();
    vi.spyOn(CSS, "supports").mockReturnValue(supports);
    // 付けた後のフレームで届く通知の再計算を、回数に含めない（スクロール連動の計算は含める）
    vi.stubGlobal(
      "ResizeObserver",
      vi.fn(function observer() {
        return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
      }),
    );
    const { attachStickyRows, attachStickyRowsSteps } = await loadSticky();
    const { attachTables } = await loadTables();
    // 要素の数によらず、ページがスクロールする高さにする
    const spacer = document.createElement("div");
    spacer.style.height = "4000px";
    document.body.append(spacer);
    /** 表を 1 つずつ持つ要素を並べ、1 個ずつ付けた値と、まとめて付けた値と回数を返却する */
    const attachMany = async (count: number) => {
      const roots = Array.from(
        { length: count },
        () => createRoot(longTable(5)).root,
      );
      for (const root of roots) {
        detachers.push(attachTables({ root }));
      }
      const singles = roots.map((root) => attachStickyRows(root));
      const expected = stickyStates(roots);
      for (const detach of singles) {
        detach();
      }
      const { result, layouts } = await attachCounted(
        roots.map((root) => attachStickyRowsSteps(root)),
      );
      detachers.push(...result);
      const states = stickyStates(roots);
      for (const detach of detachers.splice(0)) {
        detach();
      }
      removeRoots();
      return { layouts, states, expected };
    };
    // 実行
    const two = await attachMany(2);
    const six = await attachMany(6);
    spacer.remove();
    // 検証
    expect(six.layouts).toBe(two.layouts);
    expect(six.states).toEqual(six.expected);
    expect(six.states.map(({ mode }) => mode)).toEqual(
      Array.from({ length: 6 }, () => (supports ? "timeline" : "script")),
    );
  },
);

// 工程の途中で例外が起きたら、付けた監視と属性を取り除いて投げる（異常系）
test("test_attach_sticky_rows_steps_when_failed", async () => {
  // 準備: 縦にスクロールする区画の中に表を描く
  addStyles();
  const { attachStickyRowsSteps } = await loadSticky();
  const { root } = createRoot(longTable(60));
  const scroller = document.createElement("div");
  scroller.style.cssText = "height: 400px; overflow: auto";
  document.body.append(scroller);
  scroller.append(root);
  detachers.push(() => {
    scroller.remove();
  });
  const observed = new Set<Element>();
  const history: Element[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    vi.fn(function observer() {
      const targets: Element[] = [];
      return {
        observe: (target: Element): void => {
          targets.push(target);
          observed.add(target);
          history.push(target);
        },
        unobserve: (target: Element): void => {
          observed.delete(target);
        },
        disconnect: (): void => {
          for (const target of targets.splice(0)) {
            observed.delete(target);
          }
        },
      };
    }),
  );
  const error = new Error("計測の失敗");
  const head = elementOf({
    value: root.querySelector("thead"),
    type: HTMLElement,
  });
  head.getBoundingClientRect = () => {
    throw error;
  };
  // 実行・検証
  expect(() => runSteps(attachStickyRowsSteps(root))).toThrow(error);
  expect(history).toContain(root.querySelector("table"));
  expect(history).toContain(scroller);
  expect([...observed]).toEqual([]);
  expect(stickyMode(root)).toBeNull();
});

// 付けた後のフレームの通知でも、レイアウトの計算の回数を要素の数によらず同じにする（正常系）
test("test_attach_sticky_rows_steps_when_notified_together", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRowsSteps } = await loadSticky();
  // 要素の数によらず、ページがスクロールする高さにする
  const spacer = document.createElement("div");
  spacer.style.height = "4000px";
  document.body.append(spacer);
  /** 要素を並べて付け、続くフレームの通知を終えるまでの回数を返却する */
  const attachMany = async (count: number): Promise<number> => {
    const roots = Array.from({ length: count }, () =>
      createRootFromHtml(bareTable(5)),
    );
    const { result, layouts } = await attachCounted(
      roots.map((root) => attachStickyRowsSteps(root)),
    );
    for (const detach of result) {
      detach();
    }
    removeRoots();
    return layouts;
  };
  // 実行
  const two = await attachMany(2);
  const six = await attachMany(6);
  spacer.remove();
  // 検証
  expect(six).toBe(two);
});

// 1 つの要素を解除しても、ほかの要素の大きさの変化に追従する（正常系）
test("test_attach_sticky_rows_steps_when_one_detached", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(true);
  const { attachStickyRowsSteps } = await loadSticky();
  const roots = [1, 2].map(() => createRootFromHtml(bareTable(5)));
  const attached = runLayoutSteps(
    roots.map((root) => attachStickyRowsSteps(root)),
  );
  detachers.push(...attached);
  const rangeOf = (index: number): string =>
    defined(roots[index]?.querySelector("table")).style.getPropertyValue(
      "--mdmark-sticky-head-max",
    );
  const before = rangeOf(1);
  // 実行
  defined(attached[0])();
  for (const root of roots) {
    const row = defined(root.querySelector("tbody tr"));
    row.after(row.cloneNode(true));
  }
  // 検証
  await vi.waitFor(() => {
    expect(Number.parseFloat(rangeOf(1))).toBeGreaterThan(
      Number.parseFloat(before),
    );
  });
  expect(rangeOf(0)).toBe("");
});

/** `window` の `error` イベントで届いた、投げた値を記録する配列を返却する */
const recordErrors = (): unknown[] => {
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    // ブラウザが送信する ResizeObserver の知らせは、投げた値を持たない
    if (event.error instanceof Error) {
      errors.push(event.error);
    }
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  detachers.push(() => {
    window.removeEventListener("error", onError);
  });
  return errors;
};

// 1 つの表の再計算が失敗しても、ほかの表の再計算を続け、例外を通知する（異常系）
test("test_attach_sticky_rows_steps_when_notification_failed", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(true);
  const { attachStickyRowsSteps } = await loadSticky();
  const roots = [1, 2].map(() => createRootFromHtml(bareTable(5)));
  detachers.push(
    ...runLayoutSteps(roots.map((root) => attachStickyRowsSteps(root))),
  );
  await nextFrame();
  await nextFrame();
  const rangeOf = (root: HTMLElement): number =>
    Number.parseFloat(
      defined(root.querySelector("table")).style.getPropertyValue(
        "--mdmark-sticky-head-max",
      ),
    );
  const [failing, other] = itemsOf({ list: roots, count: 2 });
  const before = rangeOf(other);
  const error = new Error("計測の失敗");
  defined(failing.querySelector("thead")).getBoundingClientRect = () => {
    throw error;
  };
  const errors = recordErrors();
  // 実行
  for (const root of roots) {
    const row = defined(root.querySelector("tbody tr"));
    row.after(row.cloneNode(true));
  }
  // 検証
  await vi.waitFor(() => {
    expect(rangeOf(other)).toBeGreaterThan(before);
  });
  expect(errors).toEqual([error]);
});

// 1 つの表の再計算が失敗しても、同じ要素の中のほかの表の再計算を続ける（異常系）
test("test_attach_sticky_rows_steps_when_table_failed", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(true);
  const { attachStickyRowsSteps } = await loadSticky();
  const root = createRootFromHtml(`${bareTable(5)}${bareTable(5)}`);
  detachers.push(runSteps(attachStickyRowsSteps(root)));
  await nextFrames();
  const [failing, other] = itemsOf({
    list: [...root.querySelectorAll("table")],
    count: 2,
  });
  const rangeOf = (table: HTMLTableElement): number =>
    Number.parseFloat(table.style.getPropertyValue("--mdmark-sticky-head-max"));
  const before = rangeOf(other);
  const error = new Error("計測の失敗");
  defined(failing.querySelector("thead")).getBoundingClientRect = () => {
    throw error;
  };
  const errors = recordErrors();
  // 実行
  for (const table of [failing, other]) {
    const row = defined(table.querySelector("tbody tr"));
    row.after(row.cloneNode(true));
  }
  // 検証
  await vi.waitFor(() => {
    expect(rangeOf(other)).toBeGreaterThan(before);
  });
  expect(new Set(errors)).toEqual(new Set([error]));
});

/** 表の集計の行の最初のセルを返却する */
const footCell = (table: ParentNode): HTMLElement =>
  elementOf({ value: table.querySelector("tfoot td"), type: HTMLElement });

/** 集計の行のセルの下端と、画面の下端との差 */
const footGap = (table: ParentNode): number =>
  Math.abs(
    footCell(table).getBoundingClientRect().bottom -
      document.documentElement.clientHeight,
  );

/** 集計の行のアニメーションの名前の計算値 */
const footAnimation = (table: ParentNode): string =>
  getComputedStyle(footCell(table)).animationName;

/** 集計の行を持つ本文 60 行の表を描き、見出し行と集計の行を留める */
const attachLongTable = async (): Promise<HTMLElement> => {
  addStyles();
  const { attachStickyRows } = await loadSticky();
  const { attachTables } = await loadTables();
  const { root } = createRoot(longTable(60));
  detachers.push(attachTables({ root }));
  detachers.push(attachStickyRows(root));
  await nextFrames(3);
  return root;
};

// 表の高さが変わると、集計の行のアニメーションを作り直して画面の下端に留める（正常系）
test("test_attach_sticky_rows_when_range_changed", async () => {
  // 準備
  const root = await attachLongTable();
  const hiddenRows = [...root.querySelectorAll<HTMLElement>("tbody tr")].slice(
    40,
  );
  // 実行・検証: 非表示にして再び表示する
  root.style.display = "none";
  await nextFrames();
  const hiddenAnimation = footAnimation(root);
  root.style.display = "";
  await nextFrames();
  expect(footGap(root)).toBeLessThanOrEqual(1);
  expect(footAnimation(root)).not.toBe(hiddenAnimation);
  // 実行・検証: 行を隠し、再び表示する
  for (const hidden of [true, false]) {
    for (const row of hiddenRows) {
      row.hidden = hidden;
    }
    await nextFrames();
    expect(footGap(root)).toBeLessThanOrEqual(1);
  }
});

// 動ける範囲が変わらなければ、アニメーションを作り直さない（正常系）
test("test_attach_sticky_rows_when_range_unchanged", async () => {
  // 準備
  const root = await attachLongTable();
  const table = elementOf({
    value: root.querySelector("table"),
    type: HTMLTableElement,
  });
  const before = footAnimation(root);
  const height = table.offsetHeight;
  // 実行
  root.style.width = `${String(root.offsetWidth - 10)}px`;
  await nextFrames();
  // 検証
  expect(table.offsetHeight).toBe(height);
  expect(table.style.getPropertyValue("--mdmark-sticky-foot-animation")).toBe(
    before,
  );
  expect(footAnimation(root)).toBe(before);
});

// 見出し行と集計の行の高さを入れ、大きさの変化に合わせて更新する（正常系）
test.each([true, false])(
  "test_attach_sticky_rows_when_heights_set (CSS.supports: %s)",
  async (supports) => {
    // 準備
    addStyles();
    vi.spyOn(CSS, "supports").mockReturnValue(supports);
    const { attachStickyRows } = await loadSticky();
    const root = createRootFromHtml(
      `<table><thead><tr><th style="white-space: normal">折り返す長さの見出しの文字</th></tr></thead><tbody><tr><td>1</td></tr></tbody><tfoot><tr><td>合計</td></tr></tfoot></table>`,
    );
    const table = elementOf({
      value: root.querySelector("table"),
      type: HTMLTableElement,
    });
    const actual = (): string[] =>
      ["head", "foot"].map((name) =>
        table.style.getPropertyValue(`--mdmark-table-${name}-height`),
      );
    const expected = (): string[] =>
      [table.tHead, table.tFoot].map(
        (section) =>
          `${String(defined(section).getBoundingClientRect().height)}px`,
      );
    root.style.width = "400px";
    // 実行・検証: 付ける
    const detach = attachStickyRows(root);
    const wide = expected();
    expect(actual()).toEqual(wide);
    // 実行・検証: 見出しの文字が折り返す幅へ狭める
    root.style.width = "120px";
    await nextFrames();
    expect(expected()).not.toEqual(wide);
    expect(actual()).toEqual(expected());
    // 実行・検証: 削除する
    detach();
    expect(actual()).toEqual(["", ""]);
  },
);

// Tab キーで入力欄へ移った場合のみスクロールする（正常系）
test("test_attach_sticky_rows_when_tab_to_input", async () => {
  // 準備
  const { attachStickyRows } = await loadSticky();
  const root = createRootFromHtml(
    `<table><thead><tr><th>名前</th></tr></thead><tbody><tr><td><input><a href="#a">リンク</a></td></tr>${"<tr><td><input></td></tr>".repeat(3)}</tbody></table>`,
  );
  const [first, pressed, focused, last] = itemsOf({
    list: root.querySelectorAll("input"),
    count: 4,
  });
  const detach = attachStickyRows(root);
  detachers.push(detach);
  addOutsideButton({ root, place: "before" }).focus();
  const scrollIntoView = vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => {});
  // 実行
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(first);
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(root.querySelector("a"));
  await userEvent.click(pressed);
  expect(document.activeElement).toBe(pressed);
  focused.focus({ preventScroll: true });
  detach();
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement).toBe(last);
  // 検証
  expect(scrollIntoView.mock.calls).toEqual([
    [{ block: "nearest", inline: "nearest" }],
  ]);
  expect(scrollIntoView.mock.contexts[0]).toBe(first);
});

/** 集計の行を持つ本文 60 行の、横のスクロールの要素で包まない表の HTML（1 行目の後ろに `detail` の行を配置する） */
const nestableTable = (detail = ""): string => {
  const [first = "", ...rest] = Array.from(
    { length: 60 },
    (...[, index]) => `<tr><td>${String(index + 1)}</td></tr>`,
  );
  return `<table style="overflow: visible"><thead><tr><th>番号</th></tr></thead><tbody>${first}${detail}${rest.join("")}</tbody><tfoot><tr><td>合計</td></tr></tfoot></table>`;
};

// 外側の表の名前を切り替えた後も、内側の表は自身の名前から切り替えて、集計の行を画面の下端に留める（正常系）
test("test_attach_sticky_rows_when_nested_range_changed", async () => {
  // 準備
  addStyles();
  const { attachStickyRows } = await loadSticky();
  const root = createRootFromHtml(
    nestableTable(
      `<tr class="mdmark-row-detail"><td>${nestableTable()}</td></tr>`,
    ),
  );
  const [outer, inner] = itemsOf({
    list: root.querySelectorAll("table"),
    count: 2,
  });
  const names = (): string[] =>
    [outer, inner].map((table) =>
      table.style.getPropertyValue("--mdmark-sticky-foot-animation"),
    );
  /** 表の本文の行のうち、`from` 行目から後ろを隠す */
  const hideFrom = ({
    table,
    from,
  }: {
    table: HTMLTableElement;
    from: number;
  }): void => {
    const rows = [...defined(table.tBodies[0]).rows].filter(
      (row) => !row.matches(".mdmark-row-detail"),
    );
    for (const row of rows.slice(from - 1)) {
      row.hidden = true;
    }
  };
  // 実行・検証: 付ける
  const detach = attachStickyRows(root);
  detachers.push(detach);
  expect(
    [outer, inner].map((table) => table.getAttribute("data-mdmark-sticky")),
  ).toEqual(["timeline", "timeline"]);
  expect(names()).toEqual(["mdmark-table-foot", "mdmark-table-foot"]);
  await nextFrames(3);
  // 実行: 外側、続けて内側の行を隠す
  hideFrom({ table: outer, from: 41 });
  await nextFrames();
  const before = footAnimation(inner);
  hideFrom({ table: inner, from: 46 });
  await nextFrames();
  // 検証
  expect(footAnimation(inner)).not.toBe(before);
  expect(footGap(inner)).toBeLessThanOrEqual(1);
  // 実行・検証: 削除する
  detach();
  expect(names()).toEqual(["", ""]);
});

/** 高さと行の数を指定した、`mdmark-table` の中の表 */
const filledTable = ({
  rows,
  ...options
}: {
  rows: number;
  height?: number;
  fill?: boolean;
}) => {
  const columns = wideColumns({ count: 2 });
  return createFilledTable({
    columns,
    rows: filledRows({ count: rows, columns }),
    ...options,
  });
};

/** 要素の上端の、画面の中の位置 */
const topOf = (element: Element | null): number =>
  defined(element).getBoundingClientRect().top;

// 収めた表が縦にはみ出す場合は、包む要素の上端に留め、ずらす値を入れない（正常系）
test.each([true, false])(
  "test_attach_sticky_rows_steps_when_filled (CSS.supports: %s)",
  async (supports) => {
    // 準備
    addStyles();
    vi.spyOn(CSS, "supports").mockReturnValue(supports);
    const { attachStickyRowsSteps } = await loadSticky();
    const { attachTables } = await loadTables();
    const { host, root, wrapper, scroller, table } = filledTable({
      rows: 20,
      height: 240,
    });
    host.style.setProperty("--mdmark-sticky-top", "48px");
    detachers.push(attachTables({ root }));
    const button = root.querySelector("button.mdmark-table-menu");
    // 実行
    detachers.push(runSteps(attachStickyRowsSteps(root)));
    const before = topOf(button);
    scroller.scrollTop = 200;
    await nextFrames();
    // 検証
    expect(scroller.scrollTop).toBe(200);
    expect(scroller.getAttribute("data-mdmark-sticky")).toBe("self");
    expect(wrapper.getAttribute("data-mdmark-sticky-menu")).toBe("self");
    for (const name of ["head-shift", "head-max"]) {
      expect(stickyVar({ root, name: `--mdmark-sticky-${name}` })).toBe("");
    }
    expect(
      Math.abs(topOf(headCell(root)) - topOf(scroller)),
    ).toBeLessThanOrEqual(1);
    expect(topOf(button)).toBe(before);
    expect(table.style.getPropertyValue("--mdmark-table-head-height")).toBe(
      `${String(defined(table.tHead).getBoundingClientRect().height)}px`,
    );
  },
);

// 要素の高さの変化で、留め方を再判定する（正常系）
test("test_attach_sticky_rows_steps_when_fill_height_changed", async () => {
  // 準備
  addStyles();
  vi.spyOn(CSS, "supports").mockReturnValue(false);
  const { attachStickyRowsSteps } = await loadSticky();
  const { root, setHeight } = filledTable({ rows: 20, height: 240 });
  detachers.push(runSteps(attachStickyRowsSteps(root)));
  const modes = [stickyMode(root)];
  // 実行
  for (const height of [2000, 240]) {
    setHeight(height);
    await nextFrames();
    modes.push(stickyMode(root));
  }
  // 検証
  expect(modes).toEqual(["self", "script", "self"]);
  expect(stickyVar({ root, name: "--mdmark-sticky-head-shift" })).toBe("");
});

// 収めた表が縦にはみ出さない場合は、ページのスクロールで見出し行を留める（正常系）
test.each([true, false])(
  "test_attach_sticky_rows_steps_when_filled_few_rows (CSS.supports: %s)",
  async (supports) => {
    // 準備
    addStyles();
    vi.spyOn(CSS, "supports").mockReturnValue(supports);
    const { attachStickyRowsSteps } = await loadSticky();
    const tables = [
      filledTable({ rows: 5, height: 400 }),
      filledTable({ rows: 5, fill: false }),
    ];
    const spacer = document.createElement("div");
    spacer.style.height = "3000px";
    document.body.append(spacer);
    for (const { root } of tables) {
      detachers.push(runSteps(attachStickyRowsSteps(root)));
    }
    await nextFrames();
    for (const { root, scroller } of tables) {
      // 実行
      window.scrollBy(0, topOf(scroller) + 40);
      await nextFrames();
      // 検証
      expect(topOf(scroller)).toBeCloseTo(-40, 0);
      expect(stickyMode(root)).not.toBe("self");
      expect(Math.abs(topOf(headCell(root)))).toBeLessThanOrEqual(1);
    }
    spacer.remove();
  },
);

// 収めた表を解除すると、留め方の属性と縮めても残す高さを取り除く（正常系）
test("test_attach_sticky_rows_steps_when_filled_detached", async () => {
  // 準備
  addStyles();
  const { attachStickyRowsSteps } = await loadSticky();
  const { root, scroller } = filledTable({ rows: 20, height: 240 });
  const marks = () => [
    scroller.getAttribute("data-mdmark-sticky") ?? "",
    scroller.style.getPropertyValue("--mdmark-table-fill-min"),
  ];
  const detach = runSteps(attachStickyRowsSteps(root));
  const before = marks();
  // 実行
  detach();
  // 検証
  expect(before).not.toContain("");
  expect(marks()).toEqual(["", ""]);
});

// 表を縮めても収まらなくなっても、通知を次のフレームに残さない（正常系）
test("test_attach_sticky_rows_steps_when_filled_area_overflows", async () => {
  // 準備
  addStyles();
  const { attachStickyRowsSteps } = await loadSticky();
  const { root, wrapper } = filledTable({ rows: 20, height: 240 });
  detachers.push(runSteps(attachStickyRowsSteps(root)));
  await nextFrames();
  const messages: string[] = [];
  const onError = (event: ErrorEvent): void => {
    messages.push(event.message);
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("error", onError, { capture: true });
  const input = document.createElement("div");
  input.style.cssText = "width: 100px; height: 600px";
  // 実行
  wrapper.append(input);
  await nextFrames(3);
  window.removeEventListener("error", onError, { capture: true });
  // 検証
  expect(root.scrollHeight).toBeGreaterThan(root.clientHeight);
  expect(messages).toEqual([]);
});
