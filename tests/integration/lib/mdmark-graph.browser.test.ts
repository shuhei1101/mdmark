import { afterEach, expect, inject, test, vi } from "vitest";
import {
  expectFocusAfter,
  type FocusCase,
  placeAfter,
  selectIn,
} from "./focus-check.ts";
import { expectElementReadingKept } from "./reading-check.ts";

/** グラフのカスタム要素のプロパティ */
type GraphElement = HTMLElement & { definition?: unknown };

const placed: HTMLElement[] = [];
let built: Promise<unknown> | undefined;
let stylesheetLoaded: Promise<void> | undefined;

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
  window.getSelection()?.removeAllRanges();
  sessionStorage.clear();
});

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string =>
  `/@fs${inject("builtRoot")}/dist/${file}`;

/** ビルドした CSS と JS を 1 度だけ読み込み、部品のカスタム要素を登録した状態にする */
const loadBuilt = async (): Promise<void> => {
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
  await stylesheetLoaded;
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await built;
};

/** 要素をページに配置し、後ろに文字 `後ろの段落` の `p` を続ける */
const place = <T extends HTMLElement>(element: T): T => {
  const wrapper = document.createElement("div");
  const after = document.createElement("p");
  after.className = "after";
  after.textContent = "後ろの段落";
  wrapper.append(element, after);
  document.body.append(wrapper);
  placed.push(wrapper);
  return element;
};

/** 折れ線・系列 1 つ・項目 `count` 個のグラフの定義（タイトルは HTML の文字） */
const lineDefinition = (count: number): Record<string, unknown> => ({
  type: "line",
  title: "<script>alert(1)</script>推移",
  scope: "Sprint 1〜6",
  updated: "2026-11-24",
  x: {
    label: "Sprint",
    ticks: Array.from({ length: count }, (...[, index]) => String(index + 1)),
  },
  y: { label: "pt" },
  series: [
    {
      name: "pt",
      points: Array.from({ length: count }, (...[, index]) => index + 2),
    },
  ],
});

/** 折れ線の点の数 */
const pointCount = (element: HTMLElement): number =>
  element.querySelectorAll(
    ".mdmark-diagram-stage [data-point], .mdmark-diagram-stage circle",
  ).length;

// 定義から図の枠とグラフを描き、定義を指定し直すと描き直す（正常系）
test("test_normal", async () => {
  // 準備
  await loadBuilt();
  const element = place<GraphElement>(document.createElement("mdmark-graph"));
  // 実行
  element.definition = lineDefinition(5);
  await vi.waitFor(() => {
    expect(element.querySelector("figure.mdmark-diagram")).not.toBeNull();
  });
  // 検証: 図の枠（タイトル・表示する枠・凡例・ボタンのパネル）と 5 つの点
  const figure = element.querySelector("figure.mdmark-diagram");
  expect(element.querySelectorAll(":scope > .mdmark")).toHaveLength(1);
  expect(figure?.querySelector(".mdmark-diagram-title")?.textContent).toContain(
    "<script>alert(1)</script>推移",
  );
  expect(element.querySelector("script")).toBeNull();
  expect(figure?.querySelector(".mdmark-diagram-viewport")).not.toBeNull();
  expect(figure?.querySelector(".mdmark-diagram-legend")).not.toBeNull();
  expect(figure?.querySelector(".mdmark-diagram-tools")).not.toBeNull();
  const fivePoints = pointCount(element);
  expect(fivePoints).toBeGreaterThanOrEqual(5);
  // 実行: 項目を 6 つにした定義を指定し直す
  element.definition = lineDefinition(6);
  await vi.waitFor(() => {
    expect(pointCount(element)).toBeGreaterThan(fivePoints);
  });
  // 検証: 図の枠は 1 つのまま
  expect(element.querySelectorAll("figure.mdmark-diagram")).toHaveLength(1);
});

// 定義が構造の確認に通らないと、例外を投げずに通知ブロックを配置する（異常系）
test("test_error_when_definition_invalid", async () => {
  // 準備
  await loadBuilt();
  const { title: _title, ...withoutTitle } = lineDefinition(3);
  const cases: unknown[] = [
    { ...lineDefinition(3), type: "area3d" },
    withoutTitle,
  ];
  for (const definition of cases) {
    const element = place<GraphElement>(document.createElement("mdmark-graph"));
    // 実行
    expect(() => {
      element.definition = definition;
    }).not.toThrow();
    // 検証
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice")).not.toBeNull();
    });
    const notice = element.querySelector(".mdmark-notice");
    expect(notice?.textContent).toContain("この図を表示できません");
    expect(notice?.innerHTML).toContain("<code>definition</code>");
    expect(element.parentElement?.querySelector(".after")?.textContent).toBe(
      "後ろの段落",
    );
  }
});

/** 系列を 2 つにした、折れ線のグラフの定義 */
const twoSeriesDefinition = (count: number): Record<string, unknown> => ({
  ...lineDefinition(count),
  series: ["計画", "実績"].map((...[name, offset]) => ({
    name,
    points: Array.from({ length: count }, (...[, index]) => index + offset + 2),
  })),
});

// definition の代入の前後で、図の枠の操作の要素とグラフの項目のフォーカスを保つ（正常系（定義を代入し直してもフォーカスを保つ））
test("test_normal_when_focus_kept_on_definition_assigned_across_browsers", async () => {
  // 準備
  await loadBuilt();
  const element = place<GraphElement>(document.createElement("mdmark-graph"));
  const outside = placeAfter(element);
  element.definition = twoSeriesDefinition(5);
  await vi.waitFor(() => {
    expect(element.querySelector("figure.mdmark-diagram")).not.toBeNull();
  });
  const at = selectIn(element);
  const tool = (name: string) => at(`[data-tool="${name}"]`);
  /** 系列のグラフの項目（`position` は `Array.prototype.at` の位置） */
  const item =
    ({ series, position }: { series: number; position: number }) =>
    (): SVGElement => {
      const found = [
        ...element.querySelectorAll<SVGElement>(
          `g[data-series="${String(series)}"] [data-tip-owner^="item:"]`,
        ),
      ].at(position);
      if (!found) {
        throw new Error("グラフの項目が無い");
      }
      return found;
    };
  const check = (
    focusCase: Omit<FocusCase, "assign" | "replaced"> & {
      definition?: unknown;
    },
  ): Promise<void> => {
    const { definition = twoSeriesDefinition(5), ...rest } = focusCase;
    return expectFocusAfter({
      ...rest,
      assign: () => {
        element.definition = definition;
      },
      replaced: at("figure.mdmark-diagram"),
      vertical: () => outside.getBoundingClientRect().top,
    });
  };
  // 実行・検証: 同じ内容
  for (const [label, target] of Object.entries({
    倍率のボタン: tool("fit"),
    パネルを開くボタン: tool("more"),
    表示する枠: at(".mdmark-diagram-viewport"),
    リサイズハンドル: at(".mdmark-diagram-resize"),
    グラフの項目: item({ series: 1, position: 2 }),
  })) {
    await check({ label, from: target, to: target });
  }
  // 実行・検証: パネルを開いた間のみ出るボタン
  const press = (name: string): void => {
    tool(name)().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };
  press("more");
  await check({ label: "拡大", from: tool("in"), to: tool("more") });
  expect(tool("more")().getAttribute("aria-expanded")).toBe("false");
  // 実行・検証: 全画面のモーダル
  press("more");
  press("fullscreen");
  expect(document.querySelector("dialog[open]")).not.toBeNull();
  await check({ label: "全画面", to: tool("more") });
  expect(document.querySelector("dialog")).toBeNull();
  // 実行・検証: 減った項目と系列
  await check({
    label: "項目を減らす",
    from: item({ series: 2, position: -1 }),
    definition: twoSeriesDefinition(4),
    to: item({ series: 2, position: 3 }),
  });
  await check({
    label: "系列を減らす",
    from: item({ series: 2, position: 1 }),
    definition: lineDefinition(4),
    to: item({ series: 1, position: 1 }),
  });
  // 実行・検証: 要素の外
  await check({ label: "要素の外", from: () => outside, to: () => outside });
});

// definition の代入の前後で、要素より後ろの読んでいる段落の画面上の位置を保つ（正常系（定義を代入し直しても読んでいる位置を保つ））
test("test_normal_when_reading_position_kept_across_browsers", async () => {
  // 準備
  await loadBuilt();
  const definition = lineDefinition(5);
  // 実行・検証
  await expectElementReadingKept({
    create: () => {
      const element: GraphElement = document.createElement("mdmark-graph");
      element.definition = definition;
      return {
        element,
        drawn: () =>
          vi.waitFor(() => {
            expect(
              element.querySelector("figure.mdmark-diagram"),
            ).not.toBeNull();
          }),
      };
    },
    assigns: [
      {
        label: "同じ内容",
        assign: (element) => {
          Object.assign(element, { definition: lineDefinition(5) });
        },
      },
      {
        label: "折り返すタイトル",
        taller: true,
        assign: (element) => {
          Object.assign(element, {
            definition: {
              ...definition,
              title: "折り返す長さのタイトル。".repeat(12),
            },
          });
        },
      },
    ],
  });
}, 60_000);
