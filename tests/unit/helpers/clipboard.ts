/** `navigator.clipboard.writeText` を差し替える（`undefined` を指定するとクリップボードが無い状態にする） */
export const stubClipboard = (
  writeText: ((text: string) => Promise<void>) | undefined,
): void => {
  Object.defineProperty(navigator, "clipboard", {
    value: writeText === undefined ? undefined : { writeText },
    configurable: true,
  });
};

/** 差し替えたクリップボードを元に戻す */
export const restoreClipboard = (): void => {
  Reflect.deleteProperty(navigator, "clipboard");
};
