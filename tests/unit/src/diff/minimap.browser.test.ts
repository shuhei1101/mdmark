import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { checked, isScrollToOptions } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import { addStyles } from "../../helpers/dom.ts";

/** ミニマップを付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMinimap = () => import("../../../../src/diff/minimap.ts");

// 1 行の高さ（px）。画面に収まらない長さにするために使用する
const LINE_HEIGHT = 30;

const elements: HTMLElement[] = [];
const detaches: (() => void)[] = [];
const originalMatchMedia = window.matchMedia.bind(window);

/** 差分の行の並びを作り、`kinds` の位置の行を削除した行・追加した行にする */
const createLines = ({
  count,
  kinds,
}: {
  count: number;
  kinds: Record<number, "del" | "add">;
}): HTMLElement => {
  const lines = document.createElement("div");
  lines.className = "mdmark-diff-lines";
  for (let index = 0; index < count; index += 1) {
    const line = document.createElement("div");
    line.className = "mdmark-diff-line";
    line.dataset["kind"] = kinds[index] ?? "same";
    line.style.height = `${String(LINE_HEIGHT)}px`;
    line.textContent = `行 ${String(index)}`;
    lines.append(line);
  }
  return lines;
};

/** 要素をページの末尾に配置する */
const place = <T extends HTMLElement>({
  element,
  parent,
}: {
  element: T;
  parent?: HTMLElement;
}): T => {
  (parent ?? document.body).append(element);
  elements.push(element);
  return element;
};

/** ミニマップを付け、後始末のために削除する関数を記録する */
const attachTracked = async (lines: HTMLElement): Promise<() => void> => {
  const { attachMinimap } = await loadMinimap();
  const detach = attachMinimap(lines);
  detaches.push(detach);
  return detach;
};

/** `document.body` の直下にある帯を返却する */
const findBands = (): HTMLElement[] => {
  return [
    ...document.body.querySelectorAll<HTMLElement>(
      ":scope > .mdmark-diff-minimap",
    ),
  ];
};

/** 帯のマーカーを種類ごとに数える */
const countMarks = ({
  band,
  kind,
}: {
  band: HTMLElement;
  kind: "del" | "add";
}): number => {
  return band.querySelectorAll(`.mdmark-diff-minimap-mark[data-kind="${kind}"]`)
    .length;
};

/** 帯の上の位置（上端からの割合）でポインターを押したことにする */
const pressBand = ({
  band,
  ratio,
}: {
  band: HTMLElement;
  ratio: number;
}): void => {
  // 合成したイベントには押されているポインターが無いため、捕まえる操作は偽物に替える
  band.setPointerCapture = vi.fn();
  band.hasPointerCapture = vi.fn(() => true);
  const rect = band.getBoundingClientRect();
  band.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height * ratio,
    }),
  );
};

beforeEach(() => {
  // 帯の `position: fixed` と幅は mdmark の CSS で決まる
  addStyles();
});

afterEach(() => {
  window.scrollTo(0, 0);
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
  for (const detach of detaches.splice(0)) {
    detach();
  }
  for (const element of elements.splice(0)) {
    element.remove();
  }
  for (const band of findBands()) {
    band.remove();
  }
});

// 画面の右端に帯を配置し、削除した行と追加した行のマーカーを並べる（正常系）
test("test_attach_minimap", async () => {
  // 準備
  const lines = place({
    element: createLines({ count: 200, kinds: { 10: "del", 150: "add" } }),
  });
  // 実行
  await attachTracked(lines);
  // 検証
  await vi.waitFor(() => {
    expect(findBands()).toHaveLength(1);
    const [band] = findBands();
    expect(band && countMarks({ band, kind: "del" })).toBe(1);
    expect(band && countMarks({ band, kind: "add" })).toBe(1);
  });
  const [band] = findBands();
  expect(band?.getAttribute("aria-hidden")).toBe("true");
  expect(getComputedStyle(band as HTMLElement).position).toBe("fixed");
});

// 帯を押すとその位置へスクロールする（正常系）
test("test_attach_minimap_when_pressed", async () => {
  // 準備
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const lines = place({
    element: createLines({ count: 200, kinds: { 10: "del", 150: "add" } }),
  });
  await attachTracked(lines);
  await vi.waitFor(() => {
    expect(findBands()).toHaveLength(1);
  });
  const [band] = findBands();
  // 実行
  pressBand({ band: band as HTMLElement, ratio: 0.8 });
  // 検証
  expect(scrollTo).toHaveBeenCalled();
  const options = checked({
    value: scrollTo.mock.calls.at(-1)?.[0],
    is: isScrollToOptions,
  });
  const total = document.documentElement.scrollHeight;
  expect(options.top).toBeGreaterThan(total / 2);
  expect(options.top).toBeLessThan(total);
});

// 同じスクロール先の 2 つの差分で帯を 1 本にまとめる（正常系）
test("test_attach_minimap_when_two_diffs", async () => {
  // 準備
  const first = place({
    element: createLines({ count: 100, kinds: { 10: "del" } }),
  });
  const second = place({
    element: createLines({ count: 100, kinds: { 30: "add" } }),
  });
  // 実行
  const detachFirst = await attachTracked(first);
  const detachSecond = await attachTracked(second);
  // 検証
  await vi.waitFor(() => {
    expect(findBands()).toHaveLength(1);
    const [band] = findBands();
    expect(band && countMarks({ band, kind: "del" })).toBe(1);
    expect(band && countMarks({ band, kind: "add" })).toBe(1);
  });
  detachFirst();
  await vi.waitFor(() => {
    const [band] = findBands();
    expect(findBands()).toHaveLength(1);
    expect(band && countMarks({ band, kind: "del" })).toBe(0);
    expect(band && countMarks({ band, kind: "add" })).toBe(1);
  });
  detachSecond();
  expect(findBands()).toHaveLength(0);
});

// スクロールする枠の中の差分は、枠の右端に配置し、枠をスクロールする（正常系）
test("test_attach_minimap_when_scroll_container", async () => {
  // 準備
  const container = place({ element: document.createElement("div") });
  container.style.cssText =
    "height: 300px; width: 240px; overflow-y: auto; margin-left: 40px;";
  const lines = place({
    element: createLines({ count: 100, kinds: { 5: "del", 90: "add" } }),
    parent: container,
  });
  await attachTracked(lines);
  await vi.waitFor(() => {
    expect(findBands()).toHaveLength(1);
  });
  const [band] = findBands();
  // 検証: 枠の右端に、枠の高さで配置する
  const bandRect = (band as HTMLElement).getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  expect(Math.abs(bandRect.right - containerRect.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(bandRect.height - containerRect.height)).toBeLessThanOrEqual(
    1,
  );
  // 実行: 帯の下寄りを押すと枠が送信される
  expect(container.scrollTop).toBe(0);
  pressBand({ band: band as HTMLElement, ratio: 0.9 });
  // 検証
  await vi.waitFor(() => {
    expect(container.scrollTop).toBeGreaterThan(0);
  });
});

// 利用側が `.mdmark` に記載した変数の上書きを帯にコピーし、配色が切り替わるともう一度コピーする（正常系）
test("test_attach_minimap_when_theme_overridden", async () => {
  // 準備
  const listeners = new Set<EventListener>();
  const fakeQuery = {
    matches: false,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (
      ...[type, listener]: [type: string, listener: EventListener]
    ) => {
      if (type === "change") {
        listeners.add(listener);
      }
    },
    removeEventListener: (
      ...[type, listener]: [type: string, listener: EventListener]
    ) => {
      if (type === "change") {
        listeners.delete(listener);
      }
    },
  };
  window.matchMedia = vi.fn(() => unchecked<MediaQueryList>(fakeQuery));
  const style = place({
    element: document.createElement("style"),
    parent: document.head,
  });
  style.textContent =
    ".mdmark { --mdmark-color-diff-del-sign: #000; --mdmark-diff-minimap-z-index: 50; }";
  const root = place({ element: document.createElement("div") });
  root.className = "mdmark";
  const lines = place({
    element: createLines({ count: 200, kinds: { 10: "del", 150: "add" } }),
    parent: root,
  });
  await attachTracked(lines);
  await vi.waitFor(() => {
    expect(findBands()).toHaveLength(1);
  });
  const [band] = findBands();
  const read = (name: string) =>
    (band as HTMLElement).style.getPropertyValue(name).trim();
  // 検証: 上書きした値が帯に写っている
  await vi.waitFor(() => {
    expect(read("--mdmark-color-diff-del-sign")).toBe("#000");
  });
  expect(read("--mdmark-diff-minimap-z-index")).toBe("50");
  // 実行: 上書きを変えて、配色の切り替えを送信する
  style.textContent =
    ".mdmark { --mdmark-color-diff-del-sign: #111; --mdmark-diff-minimap-z-index: 50; }";
  for (const listener of listeners) {
    listener(new Event("change"));
  }
  // 検証
  await vi.waitFor(() => {
    expect(read("--mdmark-color-diff-del-sign")).toBe("#111");
  });
});

// 祖先の class で配色が切り替わると帯にもう一度コピーする（正常系）
test("test_attach_minimap_when_class_changed", async () => {
  // 準備
  document.body.classList.add("vscode-light");
  const root = place({ element: document.createElement("div") });
  root.className = "mdmark";
  const lines = place({
    element: createLines({ count: 200, kinds: { 10: "del", 150: "add" } }),
    parent: root,
  });
  try {
    await attachTracked(lines);
    await vi.waitFor(() => {
      expect(findBands()).toHaveLength(1);
    });
    const [band] = findBands();
    const read = (name: string) =>
      (band as HTMLElement).style.getPropertyValue(name).trim();
    await vi.waitFor(() => {
      expect(read("--mdmark-color-diff-del-sign")).toBe("#b91c1c");
    });
    // 実行: body の class を替える
    document.body.classList.replace("vscode-light", "vscode-dark");
    // 検証
    await vi.waitFor(() => {
      expect(read("--mdmark-color-diff-del-sign")).toBe("#f87171");
    });
  } finally {
    document.body.classList.remove("vscode-light", "vscode-dark");
  }
});

// スクロールする枠の外で画面がスクロールすると、帯を枠の右端にもう一度配置する（正常系）
test("test_attach_minimap_when_page_scrolled", async () => {
  // 準備
  const spacer = place({ element: document.createElement("div") });
  spacer.style.height = "600px";
  const container = place({ element: document.createElement("div") });
  container.style.cssText =
    "height: 300px; width: 240px; overflow-y: auto; margin-bottom: 2000px;";
  const lines = place({
    element: createLines({ count: 100, kinds: { 5: "del", 90: "add" } }),
    parent: container,
  });
  await attachTracked(lines);
  await vi.waitFor(() => {
    expect(findBands()).toHaveLength(1);
  });
  const [band] = findBands();
  // 大きさの監視の最初の通知が来て、帯が枠の位置に配置されるのを待つ
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  const before = container.getBoundingClientRect().top;
  expect(
    Math.abs((band as HTMLElement).getBoundingClientRect().top - before),
  ).toBeLessThanOrEqual(1);
  // 実行: 枠の外の画面をスクロールする
  window.scrollTo(0, 300);
  // 検証: 枠の位置が動いても、帯の上端と高さが枠と同じ
  await vi.waitFor(() => {
    const bandRect = (band as HTMLElement).getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    expect(containerRect.top).toBeLessThan(before);
    expect(Math.abs(bandRect.top - containerRect.top)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(bandRect.height - containerRect.height),
    ).toBeLessThanOrEqual(1);
  });
});
