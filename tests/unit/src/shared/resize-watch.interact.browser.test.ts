import { afterEach, expect, test, vi } from "vitest";
import type { LayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as ResizeWatchModule from "../../../../src/shared/resize-watch.interact.ts";
import { itemsOf } from "../../../checked.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { nextFrames } from "../../helpers/long-table.ts";

/** 大きさの変化を監視する処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadResizeWatch = () =>
  loadSource(
    import.meta.glob<typeof ResizeWatchModule>(
      "../../../../src/shared/resize-watch.interact.ts",
    ),
  );

const releases: Array<() => void> = [];

afterEach(() => {
  for (const release of releases.splice(0)) {
    release();
  }
  removeRoots();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** 幅 200px の要素を、指定した数だけ配置する */
const createTargets = (count: number): HTMLElement[] =>
  Array.from({ length: count }, () => {
    const target = createRootFromHtml("");
    target.style.cssText = "width: 200px; height: 20px; padding: 0";
    return target;
  });

/** 全ての要素の幅を同時に変えて、通知を待つ */
const resizeAll = async ({
  targets,
  width,
}: {
  targets: HTMLElement[];
  width: number;
}): Promise<void> => {
  for (const target of targets) {
    target.style.width = `${String(width)}px`;
  }
  await nextFrames();
};

/** 工程ごとに名前と番号を `records` に記録する、書き込み・読み取り・書き込みの処理 */
const recordSteps = function* ({
  name,
  records,
}: {
  name: string;
  records: string[];
}): LayoutSteps<void> {
  records.push(`${name}1`);
  yield "read";
  records.push(`${name}2`);
  yield "write";
  records.push(`${name}3`);
};

// 同時に大きさが変わった要素の処理を、工程をまたいでまとめて進める（正常系）
test("test_watch_resize", async () => {
  // 準備
  const { watchResize } = await loadResizeWatch();
  const targets = createTargets(2);
  const records: string[] = [];
  for (const [index, target] of targets.entries()) {
    const name = defined(["a", "b"][index]);
    releases.push(
      watchResize({
        target,
        phase: "layout",
        update: () => [recordSteps({ name, records })],
      }),
    );
  }
  await nextFrames();
  records.length = 0;
  // 実行
  await resizeAll({ targets, width: 300 });
  // 検証
  expect(records).toEqual(["a1", "b1", "a2", "b2", "a3", "b3"]);
});

// 監視を始めた順によらず、種類の順に進め、前の種類の書き込みの後に計測する（正常系）
test("test_watch_resize_when_phases", async () => {
  // 準備
  const { RESIZE_PHASES, watchResize } = await loadResizeWatch();
  const outer = createRootFromHtml('<div style="height: 20px"></div>');
  outer.style.cssText = "width: 200px; padding: 0";
  const target = defined(outer.querySelector("div"));
  const heights: Array<{ phase: string; height: number }> = [];
  let written = 20;
  for (const phase of [...RESIZE_PHASES].reverse()) {
    releases.push(
      watchResize({
        target,
        phase,
        update: () => [
          (function* (): LayoutSteps<void> {
            if (phase === "width") {
              target.style.height = `${String(written)}px`;
            }
            yield "read";
            heights.push({ phase, height: target.offsetHeight });
          })(),
        ],
      }),
    );
  }
  await nextFrames();
  heights.length = 0;
  written = 50;
  // 実行
  await resizeAll({ targets: [outer], width: 300 });
  // 検証
  expect(heights.slice(0, 5)).toEqual(
    ["width", "hide", "layout", "sticky", "overscroll"].map((phase) => ({
      phase,
      height: 50,
    })),
  );
});

// 複数の要素に付けた同じ処理を、1 回のみ進める（正常系）
test("test_watch_resize_when_shared_update", async () => {
  // 準備
  const { watchResize } = await loadResizeWatch();
  const targets = createTargets(2);
  const update = vi.fn(() => []);
  for (const target of targets) {
    releases.push(watchResize({ target, phase: "layout", update }));
  }
  await nextFrames();
  update.mockClear();
  // 実行
  await resizeAll({ targets, width: 300 });
  // 検証
  expect(update).toHaveBeenCalledTimes(1);
});

// 監視中の要素に処理を加えても、記録済みの処理を再度進めない（正常系）
test("test_watch_resize_when_added", async () => {
  // 準備
  const { watchResize } = await loadResizeWatch();
  const targets = createTargets(1);
  const [target] = itemsOf({ list: targets, count: 1 });
  const widths: Record<string, number[]> = { first: [], second: [] };
  const add = (name: string): void => {
    releases.push(
      watchResize({
        target,
        phase: "sticky",
        update: ({ contentRect }) => {
          defined(widths[name]).push(contentRect.width);
          return [];
        },
      }),
    );
  };
  add("first");
  await nextFrames();
  expect(widths).toEqual({ first: [200], second: [] });
  // 実行・検証: 大きさを変えずに加える
  add("second");
  await nextFrames();
  expect(widths).toEqual({ first: [200], second: [] });
  // 実行・検証: 幅を変える
  await resizeAll({ targets, width: 300 });
  expect(widths).toEqual({ first: [200, 300], second: [300] });
});

// 監視を止めた処理のみを取り除き、全て止めたら監視を解除する（正常系）
test("test_watch_resize_when_released", async () => {
  // 準備
  const { RESIZE_PHASES, watchResize } = await loadResizeWatch();
  const disconnect = vi.spyOn(ResizeObserver.prototype, "disconnect");
  const targets = createTargets(1);
  const [target] = itemsOf({ list: targets, count: 1 });
  const first = vi.fn(() => []);
  const second = vi.fn(() => []);
  const releaseFirst = watchResize({ target, phase: "width", update: first });
  const releaseSecond = watchResize({ target, phase: "width", update: second });
  releases.push(releaseFirst, releaseSecond);
  await nextFrames();
  first.mockClear();
  second.mockClear();
  // 実行・検証: 1 つ目のみを止める
  releaseFirst();
  await resizeAll({ targets, width: 300 });
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
  expect(disconnect).not.toHaveBeenCalled();
  // 実行・検証: 2 つ目も止め、もう一度止める
  releaseSecond();
  releaseSecond();
  releaseFirst();
  await resizeAll({ targets, width: 400 });
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
  expect(disconnect).toHaveBeenCalledTimes(RESIZE_PHASES.length);
  expect(new Set(disconnect.mock.contexts).size).toBe(RESIZE_PHASES.length);
});

// 1 つの処理が例外を投げても、ほかの処理を最後まで進めて通知する（異常系）
test("test_watch_resize_when_failed", async () => {
  // 準備
  const { watchResize } = await loadResizeWatch();
  const targets = createTargets(2);
  const [failing, other] = itemsOf({ list: targets, count: 2 });
  const records: string[] = [];
  const error = new Error("計測の失敗");
  const failSteps = function* (): LayoutSteps<void> {
    yield "read";
    throw error;
  };
  releases.push(
    watchResize({
      target: failing,
      phase: "layout",
      update: () => [failSteps(), recordSteps({ name: "a", records })],
    }),
    watchResize({
      target: other,
      phase: "layout",
      update: () => [recordSteps({ name: "b", records })],
    }),
  );
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  releases.push(() => {
    window.removeEventListener("error", onError);
  });
  await nextFrames();
  records.length = 0;
  errors.length = 0;
  // 実行
  await resizeAll({ targets, width: 300 });
  // 検証
  expect(records).toEqual(["a1", "b1", "a2", "b2", "a3", "b3"]);
  expect(errors).toEqual([error]);
});

// 監視を始められない場合は、記録と `ResizeObserver` を残さずに投げる（異常系）
test("test_watch_resize_when_observe_failed", async () => {
  // 準備
  const { RESIZE_PHASES, watchResize } = await loadResizeWatch();
  const [target] = itemsOf({ list: createTargets(1), count: 1 });
  const error = new Error("監視の失敗");
  /** 全ての種類の `ResizeObserver` の、同じ呼び出しの回数 */
  const counts = (value: number) => RESIZE_PHASES.map(() => value);
  const observe = vi.fn().mockImplementationOnce(() => {
    throw error;
  });
  const disconnects: Array<ReturnType<typeof vi.fn>> = [];
  vi.stubGlobal(
    "ResizeObserver",
    vi.fn(function observer() {
      const disconnect = vi.fn();
      disconnects.push(disconnect);
      return { observe, unobserve: vi.fn(), disconnect };
    }),
  );
  const watch = () => watchResize({ target, phase: "width", update: () => [] });
  const disconnectCounts = (): number[] =>
    disconnects.map((disconnect) => disconnect.mock.calls.length);
  // 実行・検証: 1 回目は失敗する
  expect(watch).toThrow(error);
  expect(disconnectCounts()).toEqual(counts(1));
  // 実行・検証: 2 回目は別の ResizeObserver で監視する
  const release = watch();
  expect(disconnectCounts()).toEqual([...counts(1), ...counts(0)]);
  release();
  expect(disconnectCounts()).toEqual([...counts(1), ...counts(1)]);
});
