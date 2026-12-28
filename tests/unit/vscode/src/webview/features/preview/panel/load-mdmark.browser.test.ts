import { HttpResponse, http } from "msw";
import { afterEach, expect } from "vitest";
import { test } from "../../../msw-test.ts";

/** 配布物の読み込みを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLoadMdmark = () =>
  import(
    "../../../../../../../../vscode/src/webview/features/preview/panel/load-mdmark.ts"
  );

/** 配布物の CSS の URL */
const DIST_CSS =
  "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@9.9.9/dist/index.css";

/** 配布物の CSS の `link` */
const distLinks = (): HTMLLinkElement[] => [
  ...document.head.querySelectorAll<HTMLLinkElement>(
    `link[href="${DIST_CSS}"]`,
  ),
];

const placed: Element[] = [];

afterEach(() => {
  for (const element of [...placed.splice(0), ...distLinks()]) {
    element.remove();
  }
});

// 既にある CSS より前に配置し、適用されてから解決する（正常系）
test("test_load_stylesheet", async ({ worker }) => {
  // 準備
  worker.use(
    http.get(DIST_CSS, () =>
      HttpResponse.text(".dist-css-probe { color: rgb(1, 2, 3); }", {
        headers: { "Content-Type": "text/css" },
      }),
    ),
  );
  const { loadStylesheet } = await loadLoadMdmark();
  const theme = document.createElement("link");
  theme.rel = "stylesheet";
  theme.href = "data:text/css,";
  const probe = document.createElement("div");
  probe.className = "dist-css-probe";
  document.head.prepend(theme);
  document.body.append(probe);
  placed.push(theme, probe);
  // 実行
  await loadStylesheet(DIST_CSS);
  // 検証
  expect(getComputedStyle(probe).color).toBe("rgb(1, 2, 3)");
  expect(distLinks()).toHaveLength(1);
  expect(distLinks()[0]?.nextElementSibling).toBe(theme);
});

// 読み込めない CSS でも解決する（正常系）
test("test_load_stylesheet_when_failed", async ({ worker }) => {
  // 準備
  worker.use(http.get(DIST_CSS, () => HttpResponse.error()));
  const { loadStylesheet } = await loadLoadMdmark();
  // 実行・検証
  await expect(loadStylesheet(DIST_CSS)).resolves.toBeUndefined();
});
