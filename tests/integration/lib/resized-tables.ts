import { expect } from "vitest";
import { cdp } from "vitest/browser";
import { defined } from "../../../src/shared/narrow.logic.ts";

/** 描いた長さの誤差（px） */
const TOLERANCE_PX = 1;

/** 見出し行と集計の行を留める CSS 変数と、移動先を隠さない余白に使用する行の高さの CSS 変数（アニメーションの名前を除く） */
const STICKY_VARIABLES = [
  "--mdmark-sticky-head-start",
  "--mdmark-sticky-head-max",
  "--mdmark-sticky-foot-max",
  "--mdmark-sticky-foot-end",
  "--mdmark-sticky-head-shift",
  "--mdmark-sticky-foot-shift",
  "--mdmark-sticky-foot-reach",
  "--mdmark-table-head-height",
  "--mdmark-table-foot-height",
];

/** 大きさを変えた後の 1 つの表の状態。`lengths` は誤差を許して比べる長さ、`flags` は一致を確認する表示 */
type TableState = {
  lengths: Record<string, number | null>;
  flags: { pins: Array<boolean | null>; overflows: boolean };
};

/** 表の列の幅・ピン止めのボタンの表示・`origin` の左上からメニューのボタンの左上までの距離・留める CSS 変数の値・横スクロールの有無 */
export const tableStateOf = ({
  table,
  origin,
}: {
  table: HTMLTableElement;
  origin: Element;
}): TableState => {
  const heads = [
    ...table.querySelectorAll<HTMLElement>(":scope > thead > tr > th"),
  ];
  const scroller = defined(table.closest<HTMLElement>(".mdmark-table-scroll"));
  // 件数・設定・集計のどれも無い表は、メニューのボタンを持たない
  const menu = origin
    .querySelector("button.mdmark-table-menu")
    ?.getBoundingClientRect();
  const { left, top } = origin.getBoundingClientRect();
  const variables = STICKY_VARIABLES.map((name): [string, number | null] => {
    const value = table.style.getPropertyValue(name);
    return [name, value === "" ? null : Number.parseFloat(value)];
  });
  return {
    lengths: {
      ...Object.fromEntries(
        heads.map((...[head, column]) => [
          `${String(column + 1)} 列目の幅`,
          head.offsetWidth,
        ]),
      ),
      メニューのボタンの左: menu ? menu.left - left : null,
      メニューのボタンの上: menu ? menu.top - top : null,
      ...Object.fromEntries(variables),
    },
    flags: {
      pins: heads.map((head) => {
        const pin = head.querySelector("button.mdmark-pin");
        return pin && !pin.hasAttribute("hidden");
      }),
      overflows: scroller.scrollWidth > scroller.clientWidth,
    },
  };
};

/** 全ての表の状態が、1 個のみの表の状態と同じことを確認する（長さは 1px 以内の差を許す） */
export const expectSameStates = ({
  actual,
  expected,
  label,
}: {
  actual: TableState[];
  expected: TableState;
  label: string;
}): void => {
  // 変数の名前が変わった場合に、どちらにも無い値の一致で合格させない
  for (const name of [
    "--mdmark-sticky-head-max",
    "--mdmark-table-head-height",
  ]) {
    expect(expected.lengths[name], `${label}の${name}`).not.toBeNull();
  }
  actual.forEach((...[state, index]) => {
    const name = `${label}・${String(index + 1)} つ目の表`;
    expect(state.flags, name).toEqual(expected.flags);
    expect(Object.keys(state.lengths), name).toEqual(
      Object.keys(expected.lengths),
    );
    for (const [key, length] of Object.entries(expected.lengths)) {
      const value = state.lengths[key];
      if (length === null) {
        expect(value, `${name}の${key}`).toBeNull();
      } else {
        expect(
          Math.abs((value ?? Number.NaN) - length),
          `${name}の${key}`,
        ).toBeLessThanOrEqual(TOLERANCE_PX);
      }
    }
  });
};

/** `ResizeObserver` の通知と描画を待つ */
const waitFrames = async (count: number): Promise<void> => {
  for (let frame = 0; frame < count; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** ページが実行したレイアウトの計算の回数の累計 */
export const layoutCount = async (): Promise<number> => {
  await cdp().send("Performance.enable");
  const { metrics } = await cdp().send("Performance.getMetrics");
  return defined(metrics.find(({ name }) => name === "LayoutCount")).value;
};

/** 操作の後の再計算を終えるまでに増えた、レイアウトの計算の回数を返却する */
export const countLayoutsDuring = async (
  run: () => void | Promise<void>,
): Promise<number> => {
  await waitFrames(2);
  const before = await layoutCount();
  await run();
  await waitFrames(4);
  return (await layoutCount()) - before;
};

/** 要素を非表示にし、2 フレーム後に再び表示する */
export const hideAndShow = async (element: HTMLElement): Promise<void> => {
  element.style.display = "none";
  await waitFrames(2);
  element.style.display = "";
};

/** 要素の幅を変え、再計算を終えるまで待つ */
export const resizeTo = async ({
  element,
  width,
}: {
  element: HTMLElement;
  width: number;
}): Promise<void> => {
  element.style.width = `${String(width)}px`;
  await waitFrames(4);
};

/** `window` の `error` イベントの `error` を記録する配列と、記録を止める関数を返却する */
export const recordErrors = (): { errors: unknown[]; stop: () => void } => {
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    // ブラウザが送信する ResizeObserver の知らせは、投げた値を持たない
    if (event.error instanceof Error) {
      errors.push(event.error);
    }
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  return {
    errors,
    stop: () => {
      window.removeEventListener("error", onError);
    },
  };
};

/** 表の再計算を失敗させ、投げる例外と、差し替えを元に戻す関数を返却する。`width` は列の幅の再計算、`sticky` は留める位置の再計算で失敗する */
export const failRecalculation = ({
  table,
  kind,
}: {
  table: HTMLTableElement;
  kind: "width" | "sticky";
}): { error: Error; restore: () => void } => {
  const error = new Error(`${kind} の再計算の失敗`);
  const fail = (): never => {
    throw error;
  };
  const [target, key, descriptor] =
    kind === "width"
      ? ([
          defined(table.closest(".mdmark-table")),
          "clientWidth",
          { configurable: true, get: fail },
        ] as const)
      : ([
          defined(table.tHead),
          "getBoundingClientRect",
          { configurable: true, value: fail },
        ] as const);
  Object.defineProperty(target, key, descriptor);
  return {
    error,
    restore: () => {
      Reflect.deleteProperty(target, key);
    },
  };
};
