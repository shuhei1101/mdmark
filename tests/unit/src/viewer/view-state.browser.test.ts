import { afterEach, expect, test, vi } from "vitest";
import { mount } from "../../../../src/mount.ts";

/** 表示の状態の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadViewState = () => import("../../../../src/viewer/view-state.ts");

// 閉じた表（details）・開いたセクション・group= の無いタブ群・group=os のタブ群を持つ文書（h1 もセクションの開閉を持つため置かない）
const MARKDOWN = [
  '<!-- table: {"kind": "data", "collapse": {"open": false}} -->',
  "",
  "| 名前 | 値 |",
  "| --- | --- |",
  "| りんご | 10 |",
  "",
  "<!-- /table -->",
  "",
  "## 導入",
  "",
  "<!-- tabs -->",
  "",
  "### 一つ目",
  "",
  "一つ目の中身",
  "",
  "### 二つ目",
  "",
  "二つ目の中身",
  "",
  "<!-- /tabs -->",
  "",
  '<!-- tabs: {"group": "os"} -->',
  "",
  "### Windows",
  "",
  "Windows の中身",
  "",
  "### macOS",
  "",
  "macOS の中身",
  "",
  "<!-- /tabs -->",
  "",
  ...Array.from(
    { length: 200 },
    (...[_, index]) => `段落 ${String(index + 1)}\n`,
  ),
].join("\n");

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  window.scrollTo(0, 0);
});

/** 文書を新しい要素に描き、その要素を返す */
const drawDocument = (markdown: string): HTMLElement => {
  const view = document.createElement("main");
  document.body.append(view);
  mount({ el: view, markdown });
  return view;
};

// ID が無ければ振り、2 回目は同じ ID を返す（正常系）
test("test_ensure_entry_id", async () => {
  // 準備
  const { ensureEntryId } = await loadViewState();
  history.replaceState({ other: 1 }, "");
  // 実行
  const first = ensureEntryId(window);
  const second = ensureEntryId(window);
  // 検証
  expect(first).not.toBe("");
  expect(second).toBe(first);
  expect(history.state).toEqual({ other: 1, mdmarkEntry: first });
});

// パスとスクロール位置を取り出す（正常系）
test("test_capture_view_state", async () => {
  // 準備
  const { captureViewState } = await loadViewState();
  const view = drawDocument(MARKDOWN);
  window.scrollTo(0, 1200);
  // 実行
  const state = captureViewState({ view, path: "a.md" });
  // 検証
  expect(state).toEqual({ path: "a.md", x: 0, y: window.scrollY });
  expect(Math.abs(state.y - 1200)).toBeLessThanOrEqual(1);
  expect("folds" in state).toBe(false);
  expect("tabs" in state).toBe(false);
});

/** 先頭の段落の高さを `px` だけ増やす */
const growFirstParagraph = ({
  view,
  px,
}: {
  view: HTMLElement;
  px: number;
}): void => {
  const paragraph = view.querySelector<HTMLElement>("p");
  if (paragraph === null) {
    throw new Error("段落が無い");
  }
  paragraph.style.paddingTop = `${String(px)}px`;
};

/** ResizeObserver の呼び出しを待つ */
const nextFrames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        resolve();
      }),
    ),
  );

// 位置へスクロールし、描いた後に高さが変わっても位置へ合わせる（正常系）
test("test_apply_view_state", async () => {
  // 準備
  const { applyViewState } = await loadViewState();
  const view = drawDocument(MARKDOWN);
  // 実行
  const stop = applyViewState({ view, state: { path: "a.md", x: 0, y: 1200 } });
  const first = window.scrollY;
  growFirstParagraph({ view, px: 300 });
  await nextFrames();
  const after = window.scrollY;
  stop();
  // 検証
  expect(Math.abs(first - 1200)).toBeLessThanOrEqual(1);
  expect(Math.abs(after - 1200)).toBeLessThanOrEqual(1);
});

// 読み取る人がスクロールしたら再調整を止める（正常系）
test("test_apply_view_state_when_user_scrolls", async () => {
  // 準備
  const { applyViewState } = await loadViewState();
  const view = drawDocument(MARKDOWN);
  // ブラウザのスクロールのアンカーで位置が動かないようにし、合わせ直しの有無だけを見る
  document.documentElement.style.overflowAnchor = "none";
  const stop = applyViewState({ view, state: { path: "a.md", x: 0, y: 1200 } });
  // 実行
  window.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  window.scrollTo(0, 500);
  growFirstParagraph({ view, px: 300 });
  await nextFrames();
  const after = window.scrollY;
  stop();
  document.documentElement.style.removeProperty("overflow-anchor");
  // 検証
  expect(Math.abs(after - 500)).toBeLessThanOrEqual(1);
});

// 保存した値を読み込める（正常系）
test("test_write_view_state", async () => {
  // 準備
  const { readViewState, writeViewState } = await loadViewState();
  const state = { path: "a.md", x: 0, y: 3000 };
  // 実行
  writeViewState({ win: window, id: "e1", state });
  // 検証
  expect(readViewState({ win: window, id: "e1" })).toEqual(state);
});

// 書き込めないと警告して続ける（異常系）
test("test_write_view_state_when_quota_exceeded", async () => {
  // 準備
  const { writeViewState } = await loadViewState();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("いっぱい", "QuotaExceededError");
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  // 実行
  writeViewState({
    win: window,
    id: "e1",
    state: { path: "a.md", x: 0, y: 0 },
  });
  // 検証
  expect(warn).toHaveBeenCalledTimes(1);
});

// 壊れた値は使わない（異常系）
test("test_read_view_state_when_broken", async () => {
  // 準備
  const { readViewState, VIEW_STATE_KEY_PREFIX } = await loadViewState();
  sessionStorage.setItem(`${VIEW_STATE_KEY_PREFIX}e1`, "{");
  // 実行
  const state = readViewState({ win: window, id: "e1" });
  // 検証
  expect(state).toBeUndefined();
});

// sessionStorage を取り出せないと警告して使わない（異常系）
test("test_read_view_state_when_storage_unavailable", async () => {
  // 準備
  const { readViewState } = await loadViewState();
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("使えない", "SecurityError");
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  // 実行
  const state = readViewState({ win: window, id: "e1" });
  // 検証
  expect(state).toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(1);
});
