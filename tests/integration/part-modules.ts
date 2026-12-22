import { inject } from "vitest";

/** 描くときに `index.js` が読み込む部品の配布ファイル */
type PartFile = "map.js" | "view.js" | "comments.js";

/** ビルドした部品のモジュールを先に読み込み、描くときの読み込みの時間を表示の待ちに含めない。`index.js` が読み込む URL と一致させるため、Vite が `?import` を付けない絶対 URL で読み込む */
export const preloadParts = async (
  files: readonly PartFile[],
): Promise<void> => {
  await Promise.all(
    files.map((file) => {
      const path = `/@fs${inject("builtRoot")}/dist/${file}`;
      return import(/* @vite-ignore */ new URL(path, location.href).href);
    }),
  );
};
