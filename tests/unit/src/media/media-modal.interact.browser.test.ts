import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";

/** 再生のダイアログの操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMediaModal = () =>
  import("../../../../src/media/media-modal.interact.ts");

const detachers: Array<() => void> = [];

/** `play`・`pause` の呼び出しの記録 */
const calls = { play: 0, pause: 0 };

beforeAll(() => {
  addStyles();
});

beforeEach(() => {
  calls.play = 0;
  calls.pause = 0;
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => {
    calls.play += 1;
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
    calls.pause += 1;
  });
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** `render` が出す再生のボタン */
const openerHtml = ({ src, label }: { src: string; label: string }): string => {
  return `<button class="mdmark-media-open" type="button" aria-haspopup="dialog" data-media-kind="video" data-media-src="${src}"><span class="mdmark-media-open-label">${label}</span></button>`;
};

/** 再生のボタン 2 つを描いた要素に操作を付けて返却する。`mediaAutoplay` を指定するとそのまま操作へ指定する */
const setup = async (
  mediaAutoplay?: () => boolean,
): Promise<{
  root: HTMLElement;
  buttons: HTMLButtonElement[];
  detach: () => void;
}> => {
  const { attachMediaModal } = await loadMediaModal();
  const root = createRootFromHtml(
    `<p>${openerHtml({ src: "m1.mp4", label: "素材 1" })}</p><p>${openerHtml({ src: "m2.mp4", label: "素材 2" })}</p>`,
  );
  const detach =
    mediaAutoplay === undefined
      ? attachMediaModal({ root })
      : attachMediaModal({ root, mediaAutoplay });
  detachers.push(detach);
  const buttons = [
    ...root.querySelectorAll<HTMLButtonElement>("button.mdmark-media-open"),
  ];
  return { root, buttons, detach };
};

/** 開いている再生のダイアログを返却する */
const openDialog = (root: ParentNode): HTMLDialogElement => {
  const dialog = root.querySelector<HTMLDialogElement>(
    "dialog.mdmark-media-modal[open]",
  );
  if (!dialog) {
    throw new Error("開いた再生のダイアログが無い");
  }
  return dialog;
};

// ボタンで開いて再生し、Esc で閉じて止める（正常系）
test("test_attach_media_modal", async () => {
  // 準備
  const { root, buttons } = await setup();
  const scrollY = window.scrollY;
  // 実行
  await userEvent.click(defined(buttons[0]));
  const dialog = openDialog(root);
  const playedAfterOpen = calls.play;
  await userEvent.keyboard("{Escape}");
  // 検証
  expect(dialog.querySelector("video")?.getAttribute("src")).toBe("m1.mp4");
  expect(playedAfterOpen).toBe(1);
  await vi.waitFor(() => {
    expect(root.querySelector("dialog.mdmark-media-modal")).toBeNull();
  });
  expect(calls.pause).toBe(1);
  expect(document.activeElement).toBe(buttons[0]);
  expect(window.scrollY).toBe(scrollY);
});

// 閉じるボタンと背景で閉じる（正常系）
test("test_attach_media_modal_when_closed", async () => {
  // 準備
  const { root, buttons } = await setup();
  // 実行（閉じるボタン）
  await userEvent.click(defined(buttons[0]));
  const closeButton = openDialog(root).querySelector<HTMLButtonElement>(
    'button[data-tool="close"]',
  );
  if (!closeButton) {
    throw new Error("閉じるボタンが無い");
  }
  await userEvent.click(closeButton);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector("dialog.mdmark-media-modal")).toBeNull();
  });
  expect(document.activeElement).toBe(buttons[0]);
  // 実行（dialog 自身を押す）
  await userEvent.click(defined(buttons[1]));
  const dialog = openDialog(root);
  dialog.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  dialog.close();
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector("dialog.mdmark-media-modal")).toBeNull();
  });
  expect(document.activeElement).toBe(buttons[1]);
});

// 矢印キーで切り替えない（正常系）
test("test_attach_media_modal_when_arrow", async () => {
  // 準備
  const { root, buttons } = await setup();
  // 実行
  await userEvent.click(defined(buttons[0]));
  await userEvent.keyboard("{ArrowRight}");
  // 検証
  const dialogs = root.querySelectorAll("dialog.mdmark-media-modal");
  expect(dialogs).toHaveLength(1);
  expect(openDialog(root).querySelector("video")?.getAttribute("src")).toBe(
    "m1.mp4",
  );
});

// 削除すると開いたダイアログを閉じ、押しても開かない（正常系）
test("test_attach_media_modal_when_cleaned_up", async () => {
  // 準備
  const { root, buttons, detach } = await setup();
  await userEvent.click(defined(buttons[0]));
  openDialog(root);
  // 実行
  detach();
  await userEvent.click(defined(buttons[0]));
  // 検証
  expect(root.querySelector("dialog.mdmark-media-modal")).toBeNull();
});

// 戻り値が false の間は再生を始めず、true に切り替えた後は再生する（正常系）
test("test_attach_media_modal_when_autoplay_off", async () => {
  // 準備
  let allow = false;
  let asked = 0;
  const { root, buttons } = await setup(() => {
    asked += 1;
    return allow;
  });
  // 実行（指定したまま開く）
  await userEvent.click(defined(buttons[0]));
  const firstVideo = openDialog(root).querySelector("video");
  const playedFirst = calls.play;
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() => {
    expect(root.querySelector("dialog.mdmark-media-modal")).toBeNull();
  });
  // 実行（指定を解除して開く）
  allow = true;
  await userEvent.click(defined(buttons[0]));
  const secondVideo = openDialog(root).querySelector("video");
  // 検証
  expect(firstVideo?.hasAttribute("autoplay")).toBe(false);
  expect(playedFirst).toBe(0);
  expect(secondVideo?.hasAttribute("autoplay")).toBe(true);
  expect(calls.play).toBe(1);
  expect(asked).toBe(2);
});

// 再生の開始の指定が例外を投げると再生を始めずに開き、console.error に出す（異常系）
test("test_attach_media_modal_when_autoplay_throws", async () => {
  // 準備
  const error = new Error("boom");
  const logged: unknown[][] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    logged.push(args);
  });
  const uncaught: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    uncaught.push(event.error);
  };
  window.addEventListener("error", onError);
  const { root, buttons } = await setup(() => {
    throw error;
  });
  // 実行
  try {
    await userEvent.click(defined(buttons[0]));
  } finally {
    window.removeEventListener("error", onError);
  }
  // 検証
  const video = openDialog(root).querySelector("video");
  expect(video?.hasAttribute("autoplay")).toBe(false);
  expect(calls.play).toBe(0);
  expect(logged).toHaveLength(1);
  expect(logged[0]).toContain("mediaAutoplay");
  expect(logged[0]).toContain(error);
  expect(uncaught).toEqual([]);
});
