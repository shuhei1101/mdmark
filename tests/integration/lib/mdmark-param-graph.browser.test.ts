import { afterEach, expect, inject, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { MdmarkParamChangeDetail } from "../../../src/index.ts";
import { recordAt } from "../../value-at.ts";
import { expectFocusAfter, placeAfter, selectIn } from "./focus-check.ts";
import { expectElementReadingKept } from "./reading-check.ts";

/** 操作できる部品のカスタム要素のプロパティ */
type ParamElement = HTMLElement & { definition?: unknown };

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

/** スライダー 1 つ（`rate`・0〜10・刻み 1・初期値 5）と、値ごとの点を持つ折れ線のグラフの定義 */
const rateDefinition = (): Record<string, unknown> => ({
  title: "反応の強さ",
  knob: { key: "rate", label: "強さ", min: 0, max: 10, step: 1, value: 5 },
  chart: {
    title: "強さごとの反応",
    scope: "経過 0〜2 秒",
    updated: "2026-11-24",
    x: { label: "経過（秒）", ticks: ["0", "1", "2"] },
    y: { label: "反応（%）", min: 0, max: 100, step: 25 },
  },
  table: Object.fromEntries(
    Array.from({ length: 11 }, (...[, value]) => [
      String(value),
      [0, value * 5, value * 10],
    ]),
  ),
});

/** 描いた <mdmark-param-graph> と、届いた値の変更の記録 */
const drawParam = async () => {
  await loadBuilt();
  const element = place<ParamElement>(
    document.createElement("mdmark-param-graph"),
  );
  const changes: MdmarkParamChangeDetail[] = [];
  element.addEventListener("mdmark-param-change", (event) => {
    changes.push(event.detail);
  });
  element.definition = rateDefinition();
  await vi.waitFor(() => {
    expect(element.querySelector('input[type="range"]')).not.toBeNull();
  });
  return { element, changes };
};

// 定義からスライダーとグラフを描き、スライダーを動かすとグラフを描き直して値の変更のイベントを送信する（正常系）
test("test_normal", async () => {
  // 準備
  const { element, changes } = await drawParam();
  const slider = element.querySelector<HTMLInputElement>('input[type="range"]');
  const stage = () =>
    element.querySelector(".mdmark-diagram-stage")?.innerHTML ?? "";
  // 検証: スライダー・今の値を写すボタン・グラフがあり、代入では送信しない
  expect(element.querySelector(".mdmark-param-copy")).not.toBeNull();
  expect(element.querySelector("figure.mdmark-diagram")).not.toBeNull();
  expect(changes).toEqual([]);
  const before = stage();
  // 実行: スライダーを 8 に動かす
  if (slider) {
    slider.value = "8";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // 検証
  expect(stage()).not.toBe(before);
  expect(changes).toEqual([{ key: "rate", value: 8 }]);
  // 実行: → キーで値を 1 つ変える
  slider?.focus();
  await userEvent.keyboard("{ArrowRight}");
  // 検証
  expect(changes).toHaveLength(2);
  expect(changes[1]).toEqual({ key: "rate", value: 9 });
});

// 定義が構造の確認に通らないと、例外を投げずに通知ブロックを配置する（異常系）
test("test_error_when_definition_invalid", async () => {
  // 準備
  await loadBuilt();
  const element = place<ParamElement>(
    document.createElement("mdmark-param-graph"),
  );
  const definition = rateDefinition();
  const table = { ...recordAt({ value: definition, path: ["table"] }) };
  delete table["10"];
  // 実行
  expect(() => {
    element.definition = { ...definition, table };
  }).not.toThrow();
  // 検証
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-notice")).not.toBeNull();
  });
  expect(element.querySelector(".mdmark-notice")?.textContent).toContain(
    "この図を表示できません",
  );
  expect(element.parentElement?.querySelector(".after")?.textContent).toBe(
    "後ろの段落",
  );
});

// 値の変更を受けて definition を代入し直しても、スライダーのフォーカスを保ち、矢印キーの操作を続けられる（正常系（定義を代入し直してもスライダーの操作を続ける））
test("test_normal_when_slider_operated_across_definition_assigned_across_browsers", async () => {
  // 準備
  const { element, changes } = await drawParam();
  const outside = placeAfter(element);
  const definitionAt = (value: number): Record<string, unknown> => {
    const definition = rateDefinition();
    const knob = recordAt({ value: definition, path: ["knob"] });
    return { ...definition, knob: { ...knob, value } };
  };
  element.addEventListener("mdmark-param-change", ({ detail }) => {
    element.definition = definitionAt(detail.value);
  });
  const at = selectIn(element);
  const slider = (): HTMLInputElement => {
    const input = element.querySelector<HTMLInputElement>(
      'input[type="range"]',
    );
    if (!input) {
      throw new Error("スライダーが無い");
    }
    return input;
  };
  const first = slider();
  first.focus();
  // 実行
  for (const value of ["6", "7"]) {
    await userEvent.keyboard("{ArrowRight}");
    // 検証
    await vi.waitFor(() => {
      expect(slider().value).toBe(value);
    });
    expect(document.activeElement).toBe(slider());
  }
  expect(first.isConnected).toBe(false);
  expect(changes).toEqual([
    { key: "rate", value: 6 },
    { key: "rate", value: 7 },
  ]);
  // 実行・検証: 同じ内容の代入と、要素の外
  for (const [label, target] of Object.entries({
    コピーのボタン: at(".mdmark-param-copy"),
    倍率のボタン: at('[data-tool="fit"]'),
    要素の外: () => outside,
  })) {
    await expectFocusAfter({
      label,
      from: target,
      assign: () => {
        element.definition = definitionAt(7);
      },
      to: target,
      replaced: slider,
      vertical: () => outside.getBoundingClientRect().top,
    });
  }
  expect(changes).toHaveLength(2);
});

// definition の代入の前後で、要素より後ろの読んでいる段落の画面上の位置を保つ（正常系（定義を代入し直しても読んでいる位置を保つ））
test("test_normal_when_reading_position_kept_across_browsers", async () => {
  // 準備
  await loadBuilt();
  // 実行・検証
  await expectElementReadingKept({
    create: () => {
      const element: ParamElement =
        document.createElement("mdmark-param-graph");
      element.definition = rateDefinition();
      return {
        element,
        drawn: () =>
          vi.waitFor(() => {
            expect(element.querySelector('input[type="range"]')).not.toBeNull();
          }),
      };
    },
    assigns: [
      {
        label: "同じ内容",
        assign: (element) => {
          Object.assign(element, { definition: rateDefinition() });
        },
      },
      {
        label: "折り返すタイトル",
        taller: true,
        assign: (element) => {
          Object.assign(element, {
            definition: {
              ...rateDefinition(),
              title: "折り返す長さのタイトル。".repeat(12),
            },
          });
        },
      },
    ],
  });
}, 60_000);
