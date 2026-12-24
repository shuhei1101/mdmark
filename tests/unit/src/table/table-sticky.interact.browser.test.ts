import { afterEach, expect, test, vi } from "vitest";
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
import { countLayouts, runSteps } from "../../helpers/layout-steps.ts";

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
  removeRoots();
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
const foldedTable = ({ open }: { open: boolean }): string => {
  return menuTable(5).replace(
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
