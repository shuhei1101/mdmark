import { afterEach, expect, test } from "vitest";

/** 始め方の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBoot = () =>
  import(
    "../../../../../../../../vscode/src/webview/features/preview/panel/boot.ts"
  );

const placed: HTMLElement[] = [];

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
});

/** `data-*` を持つ要素を配置する */
const element = (dataset: Record<string, string>): HTMLElement => {
  const root = document.createElement("div");
  Object.assign(root.dataset, dataset);
  document.body.append(root);
  placed.push(root);
  return root;
};

// data-* を読み込み、知らない status と配列でない data-extensions は持たない（正常系）
test("test_read_boot", async () => {
  // 準備
  const { readBoot } = await loadBoot();
  const full = element({
    distJs:
      "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.7.0/dist/index.js",
    version: "v0.7.0",
    configPath: "docs/mdmark.config.yaml",
    extensions: '["web:/w/e.js"]',
    test: "",
  });
  const other = element({ status: "other", extensions: "x" });
  // 実行
  const first = readBoot(full);
  const second = readBoot(other);
  // 検証
  expect(first).toEqual({
    root: full,
    distJs:
      "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.7.0/dist/index.js",
    version: "v0.7.0",
    status: undefined,
    configPath: "docs/mdmark.config.yaml",
    extensions: ["web:/w/e.js"],
    test: true,
  });
  expect(second.status).toBeUndefined();
  expect(second.configPath).toBe("");
  expect(second.extensions).toEqual([]);
  expect(second.test).toBe(false);
});

// line が数で uri が文字列のときだけ返却する（正常系）
test("test_saved_state_from", async () => {
  // 準備
  const { savedStateFrom } = await loadBoot();
  // 実行・検証
  expect(savedStateFrom({ line: 20.5, uri: "file:///a.md" })).toEqual({
    line: 20.5,
    uri: "file:///a.md",
  });
  expect(savedStateFrom({ line: 20.5 })).toBeUndefined();
  expect(savedStateFrom({ line: "20", uri: "file:///a.md" })).toBeUndefined();
  expect(savedStateFrom(undefined)).toBeUndefined();
  expect(savedStateFrom(null)).toBeUndefined();
});
