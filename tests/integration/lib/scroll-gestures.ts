import { expect, onTestFinished, vi } from "vitest";
import { cdp, commands, page, server } from "vitest/browser";
import { centerOf, toPagePoint } from "../../page-point.ts";
import { moveMouseTo } from "../pointer.ts";

/** 端のスクロールの確認の画面の大きさ（px） */
const VIEWPORT = { width: 1280, height: 800 };
/** 確認する要素の上と下に取る余白の高さ（px） */
const SPACE = { before: 300, after: 2000 };
/** 1 回のホイールの量（px） */
const WHEEL_STEP = 150;
/** 1 回のスワイプで、指を動かす途中の位置（px） */
const SWIPE_DISTANCES = [30, 60, 90, 120, 150];
/** スクロールが動き終わるまで待つ時間（ms）。動かないことを確認する前に待つ */
const SETTLE_MS = 250;

/** 要素の中央で、`direction` が 1 なら下、-1 なら上へスクロールする操作 */
type Gesture = (args: { target: Element; direction: 1 | -1 }) => Promise<void>;

/** 決めた時間だけ待つ */
const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** 本物のマウスのホイールを動かす */
const wheel: Gesture = async ({ target, direction }) => {
  await moveMouseTo(target);
  await commands.mouseWheel(WHEEL_STEP * direction);
  await wait(SETTLE_MS);
};

/** 指を `start` から上へ `distances`（px。負の値は下）の順に動かし、慣性のスクロールを付けないように止めてから離す（CDP で送信するため、Chromium のみ） */
export const dragFinger = async ({
  start,
  distances,
}: {
  start: { x: number; y: number };
  distances: number[];
}): Promise<void> => {
  const send = async ({
    type,
    distance,
  }: {
    type: "touchStart" | "touchMove";
    distance: number;
  }): Promise<void> => {
    await cdp().send("Input.dispatchTouchEvent", {
      type,
      touchPoints: [
        { ...toPagePoint({ x: start.x, y: start.y - distance }), id: 0 },
      ],
    });
  };
  await send({ type: "touchStart", distance: 0 });
  for (const distance of distances) {
    await send({ type: "touchMove", distance });
  }
  await wait(SETTLE_MS);
  await send({ type: "touchMove", distance: distances.at(-1) ?? 0 });
  await cdp().send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
};

/** 要素の中央から指を縦に動かす */
const swipe: Gesture = async ({ target, direction }) => {
  await dragFinger({
    start: centerOf(target),
    distances: SWIPE_DISTANCES.map((distance) => distance * direction),
  });
  await wait(SETTLE_MS);
};

/** 今のブラウザで再現できる、名前とスクロールの操作の組 */
export const scrollGestures = (): Array<{ name: string; gesture: Gesture }> => [
  { name: "ホイール", gesture: wheel },
  ...(server.browser === "chromium"
    ? [{ name: "スワイプ", gesture: swipe }]
    : []),
];

/** 画面を 1280x800 にし、`elements` を持つ配置済みの並びの上と下に余白を取る。テストの終わりに戻す */
export const prepareScrollPage = async (
  elements: HTMLElement[],
): Promise<void> => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(VIEWPORT.width, VIEWPORT.height);
  const [before, after] = [SPACE.before, SPACE.after].map((height) => {
    const spacer = document.createElement("div");
    spacer.style.height = `${String(height)}px`;
    return spacer;
  });
  if (before && after) {
    elements.at(0)?.before(before);
    elements.at(-1)?.after(after);
  }
  onTestFinished(async () => {
    before?.remove();
    after?.remove();
    window.scrollTo(0, 0);
    await page.viewport(original.width, original.height);
  });
};

/** 要素を画面の中央に入れ、ページが上にも下にもスクロールできる状態にする */
const showInPage = (target: Element): void => {
  target.scrollIntoView({ block: "center", behavior: "instant" });
  const rest = document.documentElement.scrollHeight - window.innerHeight;
  expect(window.scrollY).toBeGreaterThan(0);
  expect(window.scrollY).toBeLessThan(rest);
};

/** 下端と上端のどちらでも、達した後に続けてスクロールしても、ページと `scroller` が動かないことを確認する */
export const expectHeldAtEnds = async ({
  scroller,
  gesture,
  label,
}: {
  scroller: () => HTMLElement;
  gesture: Gesture;
  label: string;
}): Promise<void> => {
  for (const direction of [1, -1] as const) {
    showInPage(scroller());
    const end = scroller().scrollHeight - scroller().clientHeight;
    expect(end, label).toBeGreaterThan(0);
    scroller().scrollTop = direction === 1 ? end : 0;
    const place = () => [window.scrollY, scroller().scrollTop];
    const before = place();
    for (let count = 0; count < 3; count += 1) {
      await gesture({ target: scroller(), direction });
    }
    expect(place(), `${label}・${direction === 1 ? "下端" : "上端"}`).toEqual(
      before,
    );
  }
};

/** 要素の上でスクロールすると、ページが下へ動くことを確認する */
export const expectPageScrolled = async ({
  target,
  gesture,
  label,
}: {
  target: HTMLElement;
  gesture: Gesture;
  label: string;
}): Promise<void> => {
  showInPage(target);
  const before = window.scrollY;
  await gesture({ target, direction: 1 });
  await vi.waitFor(() => {
    expect(window.scrollY, label).toBeGreaterThan(before);
  });
};
