import { expect, vi } from "vitest";
import { stubClipboard } from "./clipboard.ts";

// 書き込みが終わるまでの時間（ミリ秒）。すぐに終わると、2 つ目の処理の前にボタンが差し替わり、二重の書き込みを検出できない
const WRITE_MS = 50;

/** `selector` に該当する最初のボタンを返却する。無い場合はテストを失敗させる */
const buttonIn = ({
  scope,
  selector,
}: {
  scope: ParentNode;
  selector: string;
}): HTMLButtonElement => {
  const button = scope.querySelector<HTMLButtonElement>(selector);
  if (button === null) {
    throw new Error(`ボタンが無い: ${selector}`);
  }
  return button;
};

/** ボタンを 1 回押し、開いたダイアログの数を返却する。開いたダイアログは全て閉じる */
const countOpened = async (button: HTMLButtonElement): Promise<number> => {
  button.click();
  const dialogs = [
    ...document.querySelectorAll<HTMLDialogElement>("dialog[open]"),
  ];
  for (const dialog of dialogs) {
    dialog.close();
  }
  await vi.waitFor(() => {
    expect(document.querySelector("dialog")).toBeNull();
  });
  return dialogs.length;
};

/** 再生のボタンを 1 回押して開いた、ダイアログの数を返却する */
export const countMediaDialogs = (scope: ParentNode): Promise<number> =>
  countOpened(buttonIn({ scope, selector: "button.mdmark-media-open" }));

/** 画像を 1 回押して開いた、ダイアログの数を返却する */
export const countImageDialogs = (scope: ParentNode): Promise<number> =>
  countOpened(buttonIn({ scope, selector: "button.mdmark-image-open" }));

/** コードブロックのコピーのボタンを 1 回押し、クリップボードへ書き込んだ回数を返却する。差し替えたクリップボードは、呼ぶ側が `restoreClipboard` で戻す */
export const countCopies = async (scope: ParentNode): Promise<number> => {
  const writeText = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, WRITE_MS);
      }),
  );
  stubClipboard(writeText);
  buttonIn({ scope, selector: "button.mdmark-code-copy" }).click();
  await new Promise((resolve) => {
    setTimeout(resolve, WRITE_MS * 2);
  });
  return writeText.mock.calls.length;
};
