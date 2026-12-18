import { expect, inject, test } from "vitest";
import { unchecked } from "../../unchecked.ts";

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string => {
  return `/@fs${inject("builtRoot")}/dist/${file}`;
};

// 配布物を読み込んだページで version() を呼ぶと、埋めたバージョンを返却し、CSS 変数も同じバージョンになる（正常系）
test("test_normal", async () => {
  // 準備
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = distUrl("index.css");
  const loaded = new Promise((...[resolve, reject]) => {
    link.onload = resolve;
    link.onerror = reject;
  });
  document.head.append(link);
  await loaded;
  const built: { version: () => string } = unchecked(
    await import(/* @vite-ignore */ distUrl("index.js")),
  );
  // 実行
  const version = built.version();
  // 検証
  expect(version).toBe("v0.0.1");
  expect(
    getComputedStyle(document.documentElement).getPropertyValue(
      "--mdmark-version",
    ),
  ).toBe('"v0.0.1"');
});
