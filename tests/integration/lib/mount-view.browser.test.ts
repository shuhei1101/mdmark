import { afterEach, expect, inject, test, vi } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import type { MdmarkViewHandle, MountHandle } from "../../../src/index.ts";
import {
  arrayOf,
  isString,
  objectOf,
  oneOf,
  recordOf,
} from "../../../src/shared/narrow.logic.ts";
import { VIEW_ICON_PATHS } from "../../../src/views/view.part.ts";
import { checked } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";

type Built = typeof IndexModule;

/** タイトル・状態・担当の列名 */
const COLUMNS = ["タイトル", "状態", "担当"];

/** 状態が上から未着手・進行中・未着手・完了・進行中、担当が佐藤・鈴木・佐藤・田中・鈴木の 5 件。1 件目のタイトルは `script` を含む */
const ITEMS = [
  { タイトル: "<script>alert(1)</script>設計", 状態: "未着手", 担当: "佐藤" },
  { タイトル: "余白の変数を決める", 状態: "進行中", 担当: "鈴木" },
  { タイトル: "印刷の見え方を確認する", 状態: "未着手", 担当: "佐藤" },
  { タイトル: "配色を修正する", 状態: "完了", 担当: "田中" },
  { タイトル: "表を絞り込む", 状態: "進行中", 担当: "鈴木" },
];

const elements: HTMLElement[] = [];
const handles: Array<{ destroy: () => void }> = [];
let stylesheetLoaded: Promise<void> | undefined;
let built: Promise<Built> | undefined;

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string => {
  return `/@fs${inject("builtRoot")}/dist/${file}`;
};

/** 部品のモジュールを 404 にして配る、ビルドした配布物のファイルの URL にする */
const blockedDistUrl = (file: string): string => {
  return `/fixtures/dist/blocked${inject("builtRoot")}/dist/${file}`;
};

/** ビルドした CSS を 1 度だけ読み込む */
const loadStylesheet = (): Promise<void> => {
  stylesheetLoaded ??= new Promise((...[resolve, reject]) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = distUrl("index.css");
    link.onload = () => {
      resolve();
    };
    link.onerror = reject;
    document.head.append(link);
  });
  return stylesheetLoaded;
};

/** ビルドした JS を 1 度だけ読み込み、CSS と合わせて使用できる状態にする */
const loadBuilt = async (): Promise<Built> => {
  await loadStylesheet();
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  // 描くときに読み込む部品のモジュールを先に読み込み、表示の待ちに読み込みの時間を含めない
  await import(/* @vite-ignore */ distUrl("view.js"));
  return built;
};

/** 描く先の要素を作り、ページに配置する */
const createElement = (): HTMLElement => {
  const el = document.createElement("div");
  document.body.append(el);
  elements.push(el);
  return el;
};

/** ビューを描き、後始末のために戻り値を記録する */
const mountViewTracked = async ({
  el,
  opts,
}: {
  el: HTMLElement;
  opts: Omit<Parameters<Built["mountView"]>[0], "el">;
}): Promise<MdmarkViewHandle> => {
  const { mountView } = await loadBuilt();
  const handle = await mountView({ el, ...opts });
  handles.push(handle);
  return handle;
};

/** ボードの列の見出しの値を、並びの順に返却する */
const columnNames = (el: Element): string[] => {
  return [...el.querySelectorAll(".mdmark-view-column-name")].map(
    (name) => name.textContent,
  );
};

/** ボードの列の見出しの項目の数を、並びの順に返却する */
const columnCounts = (el: Element): string[] => {
  return [...el.querySelectorAll(".mdmark-view-column-count")].map(
    (count) => count.textContent,
  );
};

/** ボードの列の見出しのアイコンの形状を、並びの順に返却する */
const columnIcons = (el: Element): string[] => {
  return [...el.querySelectorAll(".mdmark-view-column-head svg")].map(
    (icon) => icon.innerHTML,
  );
};

/** 切り替えのボタンを返却する */
const switchButton = ({
  el,
  mode,
}: {
  el: Element;
  mode: "board" | "table";
}): HTMLButtonElement => {
  const button = el.querySelector<HTMLButtonElement>(
    `.mdmark-view-switch button[data-mode="${mode}"]`,
  );
  if (!button) {
    throw new Error(`切り替えのボタンが無い: ${mode}`);
  }
  return button;
};

/** 表形式の本文の行のうち、隠れていない行の数 */
const visibleRows = (el: Element): number => {
  return [...el.querySelectorAll<HTMLElement>(".mdmark-view-table tbody tr")]
    .filter((row) => !row.classList.contains("mdmark-table-empty"))
    .filter((row) => !row.hidden).length;
};

/** 絞り込みのボタンで担当の列のドロワーを開き、ラベルの文字に合う候補を選ぶ */
const chooseOption = ({ el, text }: { el: Element; text: string }): void => {
  el.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const label = [...el.querySelectorAll("label")].find((candidate) =>
    candidate.textContent.includes(text),
  );
  (label?.control as HTMLInputElement | null)?.click();
};

/** `document` に付けた受け取りの数（付けた数から解除した数を減算した値）を、種類ごとに数える */
const trackDocumentListeners = (): { balance: (type: string) => number } => {
  const counts = new Map<string, number>();
  const add = document.addEventListener.bind(document);
  const remove = document.removeEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation(
    (
      ...[type, listener, options]: [
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ]
    ) => {
      counts.set(type, (counts.get(type) ?? 0) + 1);
      add(type, listener, options);
    },
  );
  vi.spyOn(document, "removeEventListener").mockImplementation(
    (
      ...[type, listener, options]: [
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ]
    ) => {
      counts.set(type, (counts.get(type) ?? 0) - 1);
      remove(type, listener, options);
    },
  );
  return { balance: (type) => counts.get(type) ?? 0 };
};

afterEach(() => {
  for (const handle of handles.splice(0)) {
    handle.destroy();
  }
  for (const el of elements.splice(0)) {
    el.remove();
  }
  vi.restoreAllMocks();
});

// 列名と項目の値からボード表示を描き、表形式に切り替え、片付ける（正常系）
test("test_normal", async () => {
  // 準備
  const el = createElement();
  // 実行
  const handle = await mountViewTracked({
    el,
    opts: {
      columns: COLUMNS,
      items: ITEMS,
      group: "状態",
    },
  });
  // 検証
  expect(el.querySelectorAll(":scope > .mdmark > .mdmark-view")).toHaveLength(
    1,
  );
  expect(columnNames(el)).toEqual(["未着手", "進行中", "完了"]);
  expect(columnCounts(el)).toEqual(["2", "2", "1"]);
  expect(el.textContent).toContain("<script>alert(1)</script>設計");
  expect(el.querySelector("script")).toBeNull();
  // 実行
  const tableButton = switchButton({ el, mode: "table" });
  tableButton.click();
  // 検証
  expect(visibleRows(el)).toBe(5);
  const heads = [...el.querySelectorAll(".mdmark-view-table thead th")].map(
    (head) => head.textContent,
  );
  expect(heads).toHaveLength(COLUMNS.length);
  for (const [index, name] of COLUMNS.entries()) {
    expect(heads[index]).toContain(name);
  }
  expect(el.querySelector<HTMLElement>(".mdmark-view-board")?.hidden).toBe(
    true,
  );
  expect(tableButton.getAttribute("aria-pressed")).toBe("true");
  // 実行
  handle.destroy();
  tableButton.click();
  // 検証
  expect(el.childNodes).toHaveLength(0);
});

// filter で指定した列にだけ絞り込みを付け、ボードには適用しない（正常系）
test("test_normal_when_filtered", async () => {
  // 準備
  const el = createElement();
  await mountViewTracked({
    el,
    opts: {
      columns: COLUMNS,
      items: ITEMS,
      group: "状態",
      default: "table",
      filter: { 担当: "select" },
    },
  });
  // 検証
  const buttons = el.querySelectorAll("thead th button.mdmark-filter");
  expect(buttons).toHaveLength(1);
  expect(buttons[0]?.closest("th")?.cellIndex).toBe(2);
  // 実行
  chooseOption({ el, text: "佐藤" });
  // 検証
  expect(visibleRows(el)).toBe(2);
  expect(el.querySelector("button.mdmark-filter")?.className).toContain(
    "is-active",
  );
  // 実行
  switchButton({ el, mode: "board" }).click();
  // 検証
  expect(el.querySelectorAll(".mdmark-view-card")).toHaveLength(5);
  expect(columnCounts(el)).toEqual(["2", "2", "1"]);
  // 実行
  switchButton({ el, mode: "table" }).click();
  // 検証
  expect(visibleRows(el)).toBe(2);
});

// 既定の対応に icons を重ね、列の見出しのアイコンを値ごとに上書きする（正常系）
test("test_normal_when_icons_overridden", async () => {
  // 準備
  const el = createElement();
  // 実行
  await mountViewTracked({
    el,
    opts: {
      columns: COLUMNS,
      items: [...ITEMS, { タイトル: "受付の確認", 状態: "受付", 担当: "佐藤" }],
      group: "状態",
      icons: { 未着手: "inbox", 完了: "archive" },
    },
  });
  // 検証
  expect(columnNames(el)).toEqual(["未着手", "進行中", "完了", "受付"]);
  expect(columnIcons(el)).toEqual([
    VIEW_ICON_PATHS["inbox"],
    VIEW_ICON_PATHS["circle-dot"],
    VIEW_ICON_PATHS["archive"],
    VIEW_ICON_PATHS["circle"],
  ]);
  for (const icon of el.querySelectorAll(".mdmark-view-column-head svg")) {
    expect(icon.getAttribute("aria-hidden")).toBe("true");
  }
  const heads = [...el.querySelectorAll(".mdmark-view-column-head")].map(
    (head) => head.textContent,
  );
  expect(heads).toEqual(["未着手2", "進行中2", "完了1", "受付1"]);
});

// 拡張の draw から mountView を呼び、マーカーの場所に描いて、mount の destroy で片付く（正常系）
test("test_normal_when_called_from_extension", async () => {
  // 準備
  const built = await loadBuilt();
  const el = createElement();
  built.registerExtension({
    name: "tasks",
    directive: "tasks",
    load: () =>
      Promise.resolve({
        draw: async ({ slot, value }) => {
          const definition = checked({
            value: value.definition,
            is: objectOf({
              required: {
                columns: arrayOf(isString),
                items: arrayOf(recordOf(isString)),
                group: isString,
                filter: recordOf(oneOf(["select"] as const)),
              },
            }),
          });
          await built.mountView({ el: slot, ...definition });
        },
      }),
  });
  const definition = {
    columns: COLUMNS,
    items: ITEMS.slice(0, 3),
    group: "状態",
    filter: { 担当: "select" },
  };
  const markdown = [
    "<!-- tasks -->",
    "",
    "```json",
    JSON.stringify(definition),
    "```",
    "",
    "<!-- /tasks -->",
    "",
  ].join("\n");
  const listeners = trackDocumentListeners();
  // 実行
  const handle: MountHandle = built.mount({ el, markdown });
  await vi.waitFor(() => {
    expect(el.querySelector(".mdmark-view")).not.toBeNull();
  });
  // 検証
  expect(el.querySelectorAll(".mdmark-view-card")).toHaveLength(3);
  // 実行
  switchButton({ el, mode: "table" }).click();
  chooseOption({ el, text: "鈴木" });
  // 検証
  expect(visibleRows(el)).toBe(1);
  // 実行
  handle.destroy();
  // 検証
  expect(el.querySelector(".mdmark-view")).toBeNull();
  expect(listeners.balance("pointerdown")).toBe(0);
  expect(listeners.balance("keydown")).toBe(0);
});

// 項目の値が配列でないときと、group が列名に無いときに、el を書き換えずに TypeError を投げる（異常系）
test("test_error_when_arguments_invalid", async () => {
  // 準備
  const { mountView } = await loadBuilt();
  const el = createElement();
  el.textContent = "前の中身";
  // 実行・検証
  expect(() =>
    mountView({ el, columns: COLUMNS, items: unchecked<never>("なし") }),
  ).toThrow(TypeError);
  expect(() =>
    mountView({ el, columns: COLUMNS, items: unchecked<never>("なし") }),
  ).toThrow("items");
  expect(() =>
    mountView({ el, columns: COLUMNS, items: ITEMS, group: "優先度" }),
  ).toThrow(TypeError);
  expect(() =>
    mountView({ el, columns: COLUMNS, items: ITEMS, group: "優先度" }),
  ).toThrow("group");
  expect(el.textContent).toBe("前の中身");
});

// ビューの部品のモジュールを読み込めないと、el に通知ブロックを配置して reject する（異常系）
test("test_error_when_module_unavailable", async () => {
  // 準備
  await loadStylesheet();
  const blocked: Built = unchecked(
    await import(/* @vite-ignore */ blockedDistUrl("index.js")),
  );
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const el = createElement();
  // 実行
  const mounting = blocked.mountView({
    el,
    columns: COLUMNS,
    items: ITEMS,
    group: "状態",
  });
  // 検証
  await expect(mounting).rejects.toBeDefined();
  const notice = el.querySelector(".mdmark .mdmark-notice");
  expect(notice?.getAttribute("role")).toBe("status");
  expect(notice?.querySelector(".mdmark-notice-title")?.textContent).toBe(
    "この箇所を表示できません",
  );
  expect(el.querySelector(".mdmark-view")).toBeNull();
  expect(spy).toHaveBeenCalled();
});

// opts.sortOrder の列を、表形式のビューで番号の順に並べ、ボードの列の並びは変えない（正常系（値ごとの並べ替えの順））
test("test_normal_when_sort_order_specified", async () => {
  // 準備
  const el = createElement();
  await mountViewTracked({
    el,
    opts: {
      columns: COLUMNS,
      items: ITEMS,
      group: "状態",
      default: "table",
      sortOrder: { 状態: { 未着手: 1, 進行中: 2, 完了: 3 } },
    },
  });
  const stateHead = el.querySelectorAll<HTMLElement>(
    ".mdmark-view-table thead th",
  )[1];
  const sortButton =
    stateHead?.querySelector<HTMLButtonElement>("button.mdmark-sort");
  if (!stateHead || !sortButton) {
    throw new Error("状態の列の並べ替えのボタンが無い");
  }
  // 実行
  sortButton.click();
  // 検証
  expect(stateHead.getAttribute("aria-sort")).toBe("descending");
  const states = [
    ...el.querySelectorAll(".mdmark-view-table tbody tr td:nth-child(2)"),
  ].map((cell) => cell.textContent.trim());
  expect(states).toEqual(["完了", "進行中", "進行中", "未着手", "未着手"]);
  // 実行
  switchButton({ el, mode: "board" }).click();
  // 検証
  expect(columnNames(el)).toEqual(["未着手", "進行中", "完了"]);
});
