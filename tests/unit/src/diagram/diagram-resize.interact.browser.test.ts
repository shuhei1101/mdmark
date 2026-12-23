import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { runSteps } from "../../helpers/layout-steps.ts";

/** リサイズハンドルの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadResize = () =>
  import("../../../../src/diagram/diagram-resize.interact.ts");

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** 高さを保つ鍵 */
const KEY = "0:図";

/** 高さ 300px の表示する枠とリサイズハンドルを配置し、リサイズハンドルを付ける */
const setUp = async ({
  heights,
  fit = 1000,
}: {
  heights: Map<string, number>;
  fit?: number;
}) => {
  const { attachDiagramResize } = await loadResize();
  const root = createRootFromHtml(
    '<div class="viewport" style="height: 300px; overflow: auto"></div><div class="handle" role="separator" tabindex="0"></div>',
  );
  const viewport = root.querySelector<HTMLElement>(".viewport");
  const handle = root.querySelector<HTMLElement>(".handle");
  if (!viewport || !handle) {
    throw new Error("表示する枠かリサイズハンドルが無い");
  }
  const resized: Array<number | null> = [];
  const result = runSteps(
    attachDiagramResize({
      viewport,
      handle,
      key: KEY,
      heights,
      fit: () => fit,
      onResize: (height) => {
        resized.push(height);
      },
    }),
  );
  detachers.push(result.detach);
  return { viewport, handle, resized, result };
};

/** リサイズハンドルを `dy` px だけ縦にドラッグする */
const drag = ({ handle, dy }: { handle: HTMLElement; dy: number }): void => {
  const point = { bubbles: true, pointerId: 1, button: 0, clientX: 10 };
  handle.dispatchEvent(
    new PointerEvent("pointerdown", { ...point, clientY: 100 }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", { ...point, clientY: 100 + dy }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointerup", { ...point, clientY: 100 + dy }),
  );
};

// ドラッグと上下キーで高さを変えて保つ（正常系）
test("test_attach_diagram_resize", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const heights = new Map<string, number>();
  const { viewport, handle, resized } = await setUp({ heights });
  // 実行: 200px 下へドラッグする
  drag({ handle, dy: 200 });
  // 検証
  expect(viewport.style.height).toBe("500px");
  expect(handle.getAttribute("aria-valuenow")).toBe("500");
  // 実行: ↑ を押す
  handle.focus();
  await userEvent.keyboard("{ArrowUp}");
  // 検証
  expect(viewport.style.height).toBe("468px");
  expect(handle.getAttribute("aria-valuenow")).toBe("468");
  expect(heights.get(KEY)).toBe(468);
  expect(resized).toEqual([500, 468]);
});

// ダブルクリックで今の倍率の図の全体が収まる高さにする（正常系）
test("test_attach_diagram_resize_when_fit", async () => {
  // 準備
  const heights = new Map<string, number>();
  const { viewport, handle, resized } = await setUp({ heights, fit: 760 });
  // 実行
  handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  // 検証
  expect(viewport.style.height).toBe("760px");
  expect(heights.get(KEY)).toBe(760);
  expect(resized.at(-1)).toBe(760);
});

// 保った高さで開き、読み込めない値は使用しない（正常系）
test("test_attach_diagram_resize_when_restored", async () => {
  // 準備・実行
  const kept = await setUp({ heights: new Map([[KEY, 420]]) });
  // 検証
  expect(kept.result.restored).toBe(420);
  expect(kept.viewport.style.height).toBe("420px");
  // 準備・実行
  removeRoots();
  const broken = await setUp({ heights: new Map() });
  // 検証
  expect(broken.result.restored).toBeNull();
  expect(broken.viewport.style.height).toBe("300px");
  // 準備・実行: 保った高さが図の全体の収まる高さ（1000px）を超える
  removeRoots();
  const tall = await setUp({ heights: new Map([[KEY, 1500]]) });
  // 検証: 上限を持たないため、保った高さのまま当て、最大値も今の高さにする
  expect(tall.result.restored).toBe(1500);
  expect(tall.viewport.style.height).toBe("1500px");
  expect(tall.handle.getAttribute("aria-valuenow")).toBe("1500");
  expect(tall.handle.getAttribute("aria-valuemax")).toBe("1500");
});

// 順・題名で鍵を作る（正常系）
test("test_diagram_height_key", async () => {
  // 準備
  const { diagramHeightKey } = await loadResize();
  // 実行
  const key = diagramHeightKey({ index: 1, title: "問い合わせの流れ" });
  // 検証
  expect(key).toBe("1:問い合わせの流れ");
});

/** 開いている大きさのメニューを返却する（無ければ null） */
const sizeMenu = (): HTMLElement | null => {
  return document.querySelector<HTMLElement>(".mdmark-step-menu");
};

// 動かさずに押しても Enter・Space でもメニューを開かない（正常系）
test("test_attach_diagram_resize_when_click_without_drag", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const { viewport, handle } = await setUp({ heights: new Map() });
  // 実行: 2px だけ動かして離す
  drag({ handle, dy: 2 });
  handle.focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.keyboard(" ");
  // 検証: 高さが変わらず、メニューも popover も無い
  expect(viewport.style.height).toBe("300px");
  expect(handle.getAttribute("aria-valuenow")).toBe("300");
  expect(sizeMenu()).toBeNull();
  expect(document.querySelector('[role="group"], [popover]')).toBeNull();
  expect(document.activeElement).toBe(handle);
});
