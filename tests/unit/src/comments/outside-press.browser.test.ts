import { afterEach, expect, test, vi } from "vitest";
import type * as OutsidePressModule from "../../../../src/comments/outside-press.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 外側の押下の受け取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadOutsidePress = () =>
  loadSource(
    import.meta.glob<typeof OutsidePressModule>(
      "../../../../src/comments/outside-press.ts",
    ),
  );

const cleanups: Array<() => void> = [];

/** 開いている枠・外側のボタンとリンク・コメントのマーカー・余白のマーカーをページに配置する */
const createPage = () => {
  const root = document.createElement("div");
  root.innerHTML = `
    <div class="popover"><textarea></textarea><button type="button">保存</button></div>
    <button type="button" class="outside">外側</button>
    <a class="link" href="#outside">リンク</a>
    <mark class="mdmark-comment-mark" tabindex="0">箇所</mark>
    <button type="button" class="mdmark-comment-marker">1</button>`;
  document.body.append(root);
  cleanups.push(() => {
    root.remove();
  });
  const find = (selector: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`要素が無い: ${selector}`);
    return element;
  };
  return {
    popover: find(".popover"),
    field: find("textarea"),
    inner: find(".popover button"),
    outside: find(".outside"),
    link: find(".link"),
    mark: find(".mdmark-comment-mark"),
    marker: find(".mdmark-comment-marker"),
  };
};

/** ポインターのイベントを送信する */
const send = ({ element, type }: { element: Element; type: string }): void => {
  element.dispatchEvent(new PointerEvent(type, { bubbles: true }));
};

/** `click` のみを送信し、送信したイベントを返却する */
const click = (element: Element): MouseEvent => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
};

/** `pointerdown` と `click` を送信し、`click` のイベントを返却する */
const press = (element: Element): MouseEvent => {
  send({ element, type: "pointerdown" });
  return click(element);
};

/** 要素に届いた `click` を記録する */
const listen = (element: Element) => {
  const onClick = vi.fn();
  element.addEventListener("click", onClick);
  return onClick;
};

/** 指定した状態の対象に、外側の押下の受け取りを付ける */
const attach = async ({
  state,
  leaves,
}: {
  state: "clean" | "dirty" | "busy";
  leaves: boolean;
}) => {
  const { attachOutsidePress } = await loadOutsidePress();
  const page = createPage();
  const targetOf = (value: typeof state) => ({
    contains: (node: Node) => page.popover.contains(node),
    element: page.popover,
    state: value,
  });
  const opened: { target: ReturnType<typeof targetOf> | undefined } = {
    target: targetOf(state),
  };
  const calls: string[] = [];
  const close = vi.fn(() => {
    calls.push("close");
    opened.target = undefined;
  });
  const confirmLeave = vi.fn(() => {
    calls.push("confirm");
    return leaves;
  });
  cleanups.push(
    attachOutsidePress({ current: () => opened.target, close, confirmLeave }),
  );
  return { page, opened, targetOf, calls, close, confirmLeave };
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  vi.restoreAllMocks();
});

// 確認が不要なら pointerdown で閉じる（正常系）
test("test_attach_outside_press_when_clean", async () => {
  // 準備
  const { page, opened, targetOf, close, confirmLeave } = await attach({
    state: "clean",
    leaves: true,
  });
  const onClick = listen(page.outside);
  // 実行・検証: 内側
  press(page.inner);
  expect(close).not.toHaveBeenCalled();
  // 実行・検証: 外側
  send({ element: page.outside, type: "pointerdown" });
  expect(close).toHaveBeenCalledTimes(1);
  opened.target = targetOf("clean");
  click(page.outside);
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  expect(confirmLeave).not.toHaveBeenCalled();
});

// 破棄すると閉じてから押した先を実行する（正常系）
test("test_attach_outside_press_when_dirty_discarded", async () => {
  // 準備
  const { page, calls } = await attach({ state: "dirty", leaves: true });
  page.outside.addEventListener("click", () => calls.push("click"));
  // 実行・検証
  send({ element: page.outside, type: "pointerdown" });
  expect(calls).toEqual([]);
  click(page.outside);
  expect(calls).toEqual(["confirm", "close", "click"]);
});

// 破棄しないと押した先を実行しない（正常系）
test("test_attach_outside_press_when_dirty_kept", async () => {
  // 準備
  const { page, close, confirmLeave } = await attach({
    state: "dirty",
    leaves: false,
  });
  const onClick = listen(page.outside);
  // 実行
  const linked = press(page.link);
  press(page.outside);
  // 検証
  expect(linked.defaultPrevented).toBe(true);
  expect(onClick).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(confirmLeave).toHaveBeenCalledTimes(2);
});

// 待つ間は閉じず、マーカーのみを無効にする（正常系）
test("test_attach_outside_press_when_busy", async () => {
  // 準備
  const { page, close, confirmLeave } = await attach({
    state: "busy",
    leaves: true,
  });
  const onOutside = listen(page.outside);
  const onMark = listen(page.mark);
  const onMarker = listen(page.marker);
  // 実行
  for (const element of [page.outside, page.mark, page.marker]) press(element);
  // 検証
  expect(close).not.toHaveBeenCalled();
  expect(confirmLeave).not.toHaveBeenCalled();
  expect(onOutside).toHaveBeenCalledTimes(1);
  expect(onMark).not.toHaveBeenCalled();
  expect(onMarker).not.toHaveBeenCalled();
});

// スクロールと、本文の欄から外側への文字の選択では確認を出さない（正常系）
test("test_attach_outside_press_when_scrolled_or_selected", async () => {
  // 準備
  const { page, confirmLeave } = await attach({ state: "dirty", leaves: true });
  // 実行: スクロール
  send({ element: page.outside, type: "pointerdown" });
  send({ element: page.outside, type: "pointercancel" });
  // 実行: 本文の欄から外側への選択
  send({ element: page.field, type: "pointerdown" });
  click(page.outside);
  // 検証
  expect(confirmLeave).not.toHaveBeenCalled();
});

// 外側の押下の後に、内側のボタンをキーボードで押しても確認を出さない（正常系）
test("test_attach_outside_press_when_saved_by_keyboard", async () => {
  // 準備
  const { page, confirmLeave } = await attach({
    state: "dirty",
    leaves: false,
  });
  const onSave = listen(page.inner);
  // 実行・検証: 外側を押して破棄しなかった後
  press(page.outside);
  expect(confirmLeave).toHaveBeenCalledTimes(1);
  click(page.inner);
  expect(confirmLeave).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledTimes(1);
  // 実行・検証: 外側をスクロールした後
  send({ element: page.outside, type: "pointerdown" });
  send({ element: page.outside, type: "pointercancel" });
  click(page.inner);
  expect(confirmLeave).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledTimes(2);
});

// 前の対象の記録を、次に開いた対象へ引き継がない（正常系）
test("test_attach_outside_press_when_reopened", async () => {
  // 準備
  const { page, opened, targetOf, confirmLeave } = await attach({
    state: "dirty",
    leaves: true,
  });
  press(page.outside);
  expect(opened.target).toBeUndefined();
  // 実行: 対象が無い間にボタンを押し、別の対象を開く
  press(page.outside);
  opened.target = targetOf("dirty");
  click(page.outside);
  // 検証
  expect(confirmLeave).toHaveBeenCalledTimes(1);
});
