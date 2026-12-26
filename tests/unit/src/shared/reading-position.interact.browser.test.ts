import { afterEach, expect, test, vi } from "vitest";
import type * as ReadingPositionModule from "../../../../src/shared/reading-position.interact.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  appendReading,
  nextPaint,
  pageAnchor,
  topOf,
} from "../../helpers/reading.ts";

/** 表示位置の補正を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadReadingPosition = () =>
  loadSource(
    import.meta.glob<typeof ReadingPositionModule>(
      "../../../../src/shared/reading-position.interact.ts",
    ),
  );

const cleanups: Array<() => void> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  // 予約した補正を、次のテストへ持ち越さない
  await nextPaint();
  document.documentElement.style.removeProperty("overflow-anchor");
  window.scrollTo({ top: 0, behavior: "instant" });
  vi.restoreAllMocks();
});

/** 高さを指定した要素を作る */
const block = (height: number): HTMLElement => {
  const element = document.createElement("div");
  element.style.height = `${String(height)}px`;
  return element;
};

/** スクロールする場所 */
type Place = "page" | "box";

/** `heights` の高さの要素と、その後ろの段落を配置し、段落が上端に来るまでスクロールする */
const setUp = ({
  place = "page",
  heights,
  room,
  lead = 0,
}: {
  place?: Place;
  heights: number[];
  room?: number;
  /** 段落が、スクロールする場所の上端より下にある距離（px） */
  lead?: number;
}) => {
  const box = document.createElement("div");
  if (place === "box") {
    box.style.height = "300px";
    box.style.overflow = "auto";
  }
  document.body.append(box);
  cleanups.push(() => {
    box.remove();
  });
  const elements = heights.map(block);
  box.append(...elements);
  const { paragraph, remove } = appendReading({
    parent: box,
    ...(room === undefined ? {} : { room }),
  });
  cleanups.push(remove);
  const scroller = place === "box" ? box : document.documentElement;
  const edge = place === "box" ? topOf(box) : 0;
  scroller.scrollBy({
    top: topOf(paragraph) - edge - lead,
    behavior: "instant",
  });
  return { box, scroller, elements, paragraph };
};

/** 要素の高さを変える */
const resize = ({
  element,
  height,
}: {
  element: HTMLElement | undefined;
  height: number;
}): void => {
  if (element) element.style.height = `${String(height)}px`;
};

// 上にある要素の高さが変わっても、後ろの段落の位置を保つ（正常系）
test.each(["page", "box"] as const)(
  "test_keep_reading_position (%s)",
  async (place) => {
    // 準備
    const { keepReadingPosition } = await loadReadingPosition();
    const { elements, paragraph, scroller } = setUp({ place, heights: [300] });
    const [element] = elements;
    if (!element) throw new Error("要素が無い");
    const before = topOf(paragraph);
    for (const height of [500, 100]) {
      // 実行
      keepReadingPosition({
        element,
        timing: "sync",
        redraw: () => {
          resize({ element, height });
        },
      });
      // 検証
      expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
      expect(scroller.style.getPropertyValue("overflow-anchor")).toBe("");
    }
  },
);

// 次の画面の更新の前に補正を終える（正常系）
test("test_keep_reading_position_when_frame", async () => {
  // 準備
  const { keepReadingPosition } = await loadReadingPosition();
  const { elements, paragraph } = setUp({ heights: [300] });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const before = topOf(paragraph);
  // 実行
  keepReadingPosition({
    element,
    timing: "frame",
    redraw: () => {
      resize({ element, height: 0 });
      queueMicrotask(() => {
        resize({ element, height: 500 });
      });
    },
  });
  const waiting = pageAnchor();
  await nextPaint();
  // 検証
  expect(waiting).toBe("none");
  expect(pageAnchor()).toBe("");
  expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
});

// 重なる描き直しを 1 回にまとめ、後から加わる要素も最初の位置を基準にする（正常系）
test.each([
  { name: "上から", order: [0, 1] },
  { name: "下から", order: [1, 0] },
])("test_keep_reading_position_when_overlapped ($name)", async ({ order }) => {
  // 準備
  const { keepReadingPosition } = await loadReadingPosition();
  const { elements, paragraph } = setUp({ heights: [300, 200] });
  document.documentElement.style.setProperty("overflow-anchor", "auto");
  const before = topOf(paragraph);
  const scroll = vi.spyOn(document.documentElement, "scrollTo");
  const added = [200, 100];
  // 実行（1 つずつ高くし、続けて 1 つ目をさらに高くする）
  for (const index of order) {
    const element = elements[index];
    if (!element) throw new Error("要素が無い");
    keepReadingPosition({
      element,
      timing: "frame",
      redraw: () => {
        resize({ element, height: element.offsetHeight + (added[index] ?? 0) });
      },
    });
  }
  const [first] = elements;
  if (!first) throw new Error("要素が無い");
  keepReadingPosition({
    element: first,
    timing: "sync",
    redraw: () => {
      resize({ element: first, height: first.offsetHeight + 50 });
    },
  });
  await nextPaint();
  // 検証
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
  expect(pageAnchor()).toBe("auto");
});

// 描き直しの途中で中身が短くなり、スクロールの位置が詰められた分を戻す（正常系）
test("test_keep_reading_position_when_shrunk", async () => {
  // 準備（段落の後ろは画面の高さだけにし、ページの末尾の近くを読む）
  const { keepReadingPosition } = await loadReadingPosition();
  const { elements, paragraph } = setUp({
    heights: [800],
    room: window.innerHeight,
  });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const before = topOf(paragraph);
  // 実行
  keepReadingPosition({
    element,
    timing: "sync",
    redraw: () => {
      resize({ element, height: 0 });
      expect(document.documentElement.scrollHeight).toBeGreaterThan(0);
      expect(window.scrollY).toBeGreaterThanOrEqual(0);
      resize({ element, height: 800 });
    },
  });
  // 検証
  expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
});

// 補正を待つ間に続けて描く処理の途中で、スクロールの位置が詰められた分を戻す（正常系）
test("test_continue_reading_position", async () => {
  // 準備（段落の後ろは画面の高さだけにし、ページの末尾の近くを読む）
  const { continueReadingPosition, keepReadingPosition } =
    await loadReadingPosition();
  const { elements, paragraph } = setUp({
    heights: [800],
    room: window.innerHeight,
  });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const before = topOf(paragraph);
  const redraw = (): string => {
    const top = window.scrollY;
    resize({ element, height: 0 });
    expect(window.scrollY).toBeLessThan(top);
    resize({ element, height: 800 });
    return "描いた結果";
  };
  // 実行
  keepReadingPosition({ element, timing: "frame", redraw: () => {} });
  await Promise.resolve();
  expect(continueReadingPosition({ element, redraw })).toBe("描いた結果");
  await nextPaint();
  // 検証
  expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
});

// 待つ補正が無ければ、処理を呼ぶのみで、スクロールの位置と overflow-anchor を変えない（正常系）
test("test_continue_reading_position_when_not_waiting", async () => {
  // 準備
  const { continueReadingPosition } = await loadReadingPosition();
  const { elements } = setUp({ heights: [300] });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const before = window.scrollY;
  // 実行
  const result = continueReadingPosition({
    element,
    redraw: () => {
      resize({ element, height: 500 });
      return 1;
    },
  });
  // 検証
  expect(result).toBe(1);
  expect(pageAnchor()).toBe("");
  await nextPaint();
  expect(window.scrollY).toBe(before);
});

// 補正を待つ間に読者がスクロールした分を保つ（正常系）
test("test_keep_reading_position_when_user_scrolled", async () => {
  // 準備
  const { keepReadingPosition } = await loadReadingPosition();
  const { elements, paragraph } = setUp({ heights: [300] });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const before = topOf(paragraph);
  // 実行
  keepReadingPosition({
    element,
    timing: "frame",
    redraw: () => {
      resize({ element, height: 500 });
    },
  });
  window.scrollBy({ top: 120, behavior: "instant" });
  await nextPaint();
  // 検証
  expect(Math.abs(topOf(paragraph) - (before - 120))).toBeLessThanOrEqual(1);
});

// 画面の中にある要素の描き直しではスクロールの位置を変えない（正常系）
test("test_keep_reading_position_when_inside", async () => {
  // 準備（要素の下端が、上端の 100px 下にある）
  const { keepReadingPosition } = await loadReadingPosition();
  const { elements } = setUp({ heights: [300], lead: 100 });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const before = window.scrollY;
  // 実行
  keepReadingPosition({
    element,
    timing: "sync",
    redraw: () => {
      resize({ element, height: 500 });
    },
  });
  // 検証
  expect(before).toBeGreaterThan(0);
  expect(window.scrollY).toBe(before);
});

// 補正を待つ間に取り除かれた要素を計算から外し、元の値へ戻す（正常系）
test("test_keep_reading_position_when_removed", async () => {
  // 準備
  const { keepReadingPosition } = await loadReadingPosition();
  const page = setUp({ heights: [300, 300] });
  const [element] = page.elements;
  if (!element) throw new Error("要素が無い");
  // 実行・検証（要素を取り除く）
  keepReadingPosition({
    element,
    timing: "frame",
    redraw: () => {
      resize({ element, height: 500 });
    },
  });
  element.remove();
  const before = window.scrollY;
  await nextPaint();
  expect(window.scrollY).toBe(before);
  expect(pageAnchor()).toBe("");
  // 実行・検証（スクロールする場所を取り除く）
  const boxed = setUp({ place: "box", heights: [300] });
  const [inner] = boxed.elements;
  if (!inner) throw new Error("要素が無い");
  keepReadingPosition({
    element: inner,
    timing: "frame",
    redraw: () => {
      resize({ element: inner, height: 500 });
    },
  });
  expect(boxed.box.style.getPropertyValue("overflow-anchor")).toBe("none");
  boxed.box.remove();
  await nextPaint();
  expect(boxed.box.style.getPropertyValue("overflow-anchor")).toBe("");
});

// 描き直しが例外を投げても、元の値へ戻す（異常系）
test.each(["sync", "frame"] as const)(
  "test_keep_reading_position_when_redraw_throws (%s)",
  async (timing) => {
    // 準備
    const { keepReadingPosition } = await loadReadingPosition();
    const { elements } = setUp({ heights: [300] });
    const [element] = elements;
    if (!element) throw new Error("要素が無い");
    const error = new Error("描けない");
    // 実行・検証
    expect(() => {
      keepReadingPosition({
        element,
        timing,
        redraw: () => {
          throw error;
        },
      });
    }).toThrow(error);
    if (timing === "frame") await nextPaint();
    expect(pageAnchor()).toBe("");
  },
);

// 片付けた要素の高さの分を補正しない（正常系）
test("test_drop_reading_position", async () => {
  // 準備
  const { dropReadingPosition, keepReadingPosition } =
    await loadReadingPosition();
  const { elements } = setUp({ heights: [300] });
  const [element] = elements;
  if (!element) throw new Error("要素が無い");
  const scroll = vi.spyOn(document.documentElement, "scrollTo");
  // 実行
  keepReadingPosition({
    element,
    timing: "frame",
    redraw: () => {
      resize({ element, height: 500 });
    },
  });
  dropReadingPosition(element);
  resize({ element, height: 0 });
  const before = window.scrollY;
  await nextPaint();
  // 検証
  expect(pageAnchor()).toBe("");
  expect(window.scrollY).toBe(before);
  for (const [options] of scroll.mock.calls)
    expect(options).toMatchObject({ top: before });
});
