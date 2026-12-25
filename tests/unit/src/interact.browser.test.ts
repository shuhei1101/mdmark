import { afterEach, expect, test, vi } from "vitest";
import { resolveConfig } from "../../../src/config.ts";
import type * as MediaLoadModule from "../../../src/media/media-load.interact.ts";
import { renderDocument } from "../../../src/render/index.ts";
import type { PartStates } from "../../../src/shared/part-states.interact.ts";
import type { TableSortFilterStates } from "../../../src/table/table.interact.ts";
import { wrapHtml } from "../helpers/charts.ts";
import { restoreClipboard } from "../helpers/clipboard.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../helpers/dom.ts";
import { INTERACTION_SETTINGS } from "../helpers/interact.ts";
import { loadSource } from "../helpers/lazy.ts";
import {
  countCopies,
  countImageDialogs,
  countMediaDialogs,
} from "../helpers/operate-once.ts";
import { widenViewport } from "../helpers/viewport.ts";

/** 操作を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadInteract = () => import("../../../src/interact.ts");

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  restoreClipboard();
  vi.restoreAllMocks();
  history.replaceState(null, "", location.pathname);
});

// オフの記法には操作を付けない（正常系）
test("test_attach_interactions", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createRoot(
    [
      "<!-- tabs -->",
      "",
      "### A",
      "",
      "a",
      "",
      "### B",
      "",
      "b",
      "",
      "<!-- /tabs -->",
      "",
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| a | 1 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features: { ...features, tabs: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 検証
  expect(root.querySelector('[role="tablist"]')).toBeNull();
  expect(root.querySelector("thead th button")).not.toBeNull();
});

// 閉じたセクションの中の行へは、セクションを開いてから送信する（正常系）
test("test_attach_interactions_when_row_in_closed_section", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createRoot(
    [
      "## 親",
      "",
      '<!-- section: {"open": false} -->',
      "",
      '<!-- table: {"kind": "data", "features": {"rowlink": {}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| ぶどう | 1 |",
      "| もも | 2 |",
      "| なし | 3 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  const body = root.querySelector<HTMLElement>('[id="section-親"]');
  const row = root.querySelector<HTMLElement>('tr[id="もも"]');
  const toggle = root.querySelector<HTMLButtonElement>(
    '[aria-controls="section-親"]',
  );
  // セクションの中身が隠れているかを、行へ送信された時点で記録する
  const hiddenWhenScrolled: boolean[] = [];
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
    this: Element,
  ) {
    if (this.id === "もも") {
      hiddenWhenScrolled.push(body?.hasAttribute("hidden") ?? true);
    }
  });
  // 実行・検証: #ID のまま付ける
  history.replaceState(null, "", "#もも");
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  expect(hiddenWhenScrolled).toEqual([false]);
  expect(row?.hasAttribute("data-target")).toBe(true);
  // 実行・検証: セクションをもう一度閉じ、まとめた HTML の # の構造に変えて hashchange を送信する
  toggle?.click();
  row?.removeAttribute("data-target");
  hiddenWhenScrolled.length = 0;
  location.hash = "#/a.md#もも";
  await vi.waitFor(() => {
    expect(hiddenWhenScrolled).toEqual([false]);
  });
  expect(row?.hasAttribute("data-target")).toBe(true);
});

// hints がオフなら埋め込んだ HTML にツールチップの操作を付けない（正常系）
test("test_attach_interactions_when_hints_off", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const markdown = wrapHtml({ html: '<div data-hint="説明">本文</div>' });
  const on = createRoot(markdown);
  const off = createRoot(markdown);
  detachers.push(
    attachInteractions({
      root: on.root,
      features: { ...on.features, hints: true },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
    attachInteractions({
      root: off.root,
      features: { ...off.features, hints: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  const onMark = on.root.querySelector<HTMLElement>(".mdmark-hint-mark");
  const offMark = off.root.querySelector<HTMLElement>(".mdmark-hint-mark");
  if (!onMark || !offMark) {
    throw new Error("ヒントのマーカーが描かれていない");
  }
  const onTip = on.root.querySelector<HTMLElement>('[role="tooltip"]');
  const offTip = off.root.querySelector<HTMLElement>('[role="tooltip"]');
  // 実行・検証: オンではマーカーにフォーカスすると開く
  onMark.focus();
  expect(onTip?.hidden).toBe(false);
  // 実行・検証: オフではマーカーにフォーカスしても閉じたまま
  offMark.focus();
  expect(offTip?.hidden).toBe(true);
});

/** 要素かその中に行を留める方法の属性があるか */
const hasStickyMode = (root: HTMLElement): boolean => {
  return (
    root.hasAttribute("data-mdmark-sticky") ||
    root.querySelector("[data-mdmark-sticky]") !== null
  );
};

// code がオフならコードブロックにコピーのボタンを付けず、table がオフでも行を留める（正常系）
test("test_attach_interactions_when_code_off", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const markdown = [
    "```ts",
    "const a = 1;",
    "```",
    "",
    '<!-- table: {"kind": "data", "columns": {"値": {"total": [{"calc": "sum"}]}}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  const on = createRoot(markdown);
  const off = createRoot(markdown);
  // 実行
  detachers.push(
    attachInteractions({
      root: on.root,
      features: on.features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
    attachInteractions({
      root: off.root,
      features: { ...off.features, code: false, table: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 検証: オンではコピーのボタンを付け、行を留める
  expect(on.root.querySelector(".mdmark-code-copy")).not.toBeNull();
  expect(hasStickyMode(on.root)).toBe(true);
  // 検証: オフではコピーのボタンを付けず、行は留める
  expect(off.root.querySelector(".mdmark-code-copy")).toBeNull();
  expect(hasStickyMode(off.root)).toBe(true);
});

// tree がオフならファイルツリーに開閉とコピーを付けない（正常系）
test("test_attach_interactions_when_tree_off", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createRoot(
    ["```tree", "app/", "└── src/", "    └── index.ts", "```", ""].join("\n"),
  );
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features: { ...features, tree: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 検証
  expect(root.querySelector(".mdmark-tree-bar")).toBeNull();
  expect(root.querySelector(".mdmark-tree-toggle")).toBeNull();
});

// lightbox がオフなら画像を包まず、gif がオフならボタンを付けない（正常系）
test("test_attach_interactions_when_lightbox_off", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createRoot(
    ["![グラフ](chart.png)", "", "![ビルド](build.gif)", ""].join("\n"),
  );
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features: { ...features, lightbox: false, gif: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 検証
  expect(root.querySelector("img[data-gif]")).not.toBeNull();
  expect(root.querySelector("button.mdmark-image-open")).toBeNull();
  expect(root.querySelector("button.mdmark-gif-toggle")).toBeNull();
});

// 部品の開閉の記録を各部品の操作へ指定する（正常系）
test("test_attach_interactions_when_part_states", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const markdown = [
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "| b | 2 |",
    "",
    '<!-- row-detail: {"at": 2} -->',
    "",
    "詳細の段落",
    "",
    "<!-- /row-detail -->",
    "",
    "```tree",
    "app/",
    "└── src/",
    "    └── index.ts",
    "```",
    "",
    '<!-- details: {"title": "手順"} -->',
    "",
    "手順の段落",
    "",
    "<!-- /details -->",
    "",
  ].join("\n");
  const partStates: PartStates = new Map();
  const first = createRoot(markdown);
  const detachFirst = attachInteractions({
    root: first.root,
    features: first.features,
    ...INTERACTION_SETTINGS,
    placement: "top",
    partStates,
  });
  first.root
    .querySelector<HTMLButtonElement>("button.mdmark-row-toggle")
    ?.click();
  [
    ...first.root.querySelectorAll<HTMLButtonElement>(
      "button.mdmark-tree-toggle",
    ),
  ]
    .find((button) => button.textContent.trim().startsWith("src/"))
    ?.click();
  const firstDetails = first.root.querySelector<HTMLDetailsElement>(
    "details.mdmark-collapsible",
  );
  firstDetails?.querySelector("summary")?.click();
  await new Promise((resolve) =>
    firstDetails?.addEventListener("toggle", resolve, { once: true }),
  );
  detachFirst();
  first.root.remove();
  const { root, features } = createRoot(markdown);
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
      partStates,
    }),
  );
  // 検証
  expect(
    root
      .querySelector("button.mdmark-row-toggle")
      ?.getAttribute("aria-expanded"),
  ).toBe("true");
  expect(
    [...root.querySelectorAll("button.mdmark-tree-toggle")]
      .find((button) => button.textContent.trim().startsWith("src/"))
      ?.getAttribute("aria-expanded"),
  ).toBe("false");
  expect(
    root.querySelector<HTMLDetailsElement>("details.mdmark-collapsible")?.open,
  ).toBe(true);
});

// media がオフなら再生のダイアログを開かない（正常系）
test("test_attach_interactions_when_media_off", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createRoot("![操作](demo.mp4){modal}\n");
  detachers.push(
    attachInteractions({
      root,
      features: { ...features, media: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 実行
  root.querySelector<HTMLButtonElement>("button.mdmark-media-open")?.click();
  // 検証
  expect(root.querySelector("dialog.mdmark-media-modal")).toBeNull();
});

// 再生の開始の指定を再生のダイアログへ指定する（正常系）
test("test_attach_interactions_when_media_autoplay", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() =>
    Promise.resolve(),
  );
  const { root, features } = createRoot("![操作](demo.mp4){modal}\n");
  detachers.push(
    attachInteractions({
      root,
      features: { ...features, media: true },
      ...INTERACTION_SETTINGS,
      placement: "top",
      mediaAutoplay: () => false,
    }),
  );
  // 実行
  root.querySelector<HTMLButtonElement>("button.mdmark-media-open")?.click();
  // 検証
  const video = root.querySelector("dialog.mdmark-media-modal video");
  expect(video).not.toBeNull();
  expect(video?.hasAttribute("autoplay")).toBe(false);
});

// コードブロックとファイルツリーに折り返しのボタンを付ける（正常系）
test("test_attach_interactions_when_code_wrap", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const markdown = [
    "```ts",
    "const a = 1;",
    "```",
    "",
    "```tree",
    "app/",
    "└── src/",
    "```",
    "",
  ].join("\n");
  const on = createRoot(markdown);
  const off = createRoot(markdown);
  // 実行
  detachers.push(
    attachInteractions({
      root: on.root,
      features: on.features,
      ...INTERACTION_SETTINGS,
      placement: "top",
      codeWrap: true,
    } satisfies Parameters<typeof attachInteractions>[0]),
    attachInteractions({
      root: off.root,
      features: { ...off.features, code: false, tree: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
      codeWrap: true,
    } satisfies Parameters<typeof attachInteractions>[0]),
  );
  // 検証: オンではどの帯にもボタンがあり押した状態
  const bars = on.root.querySelectorAll(".mdmark-code-bar");
  const toggles = on.root.querySelectorAll(".mdmark-code-wrap-toggle");
  expect(bars.length).toBe(2);
  expect(toggles).toHaveLength(2);
  expect(
    [...toggles].map((toggle) => toggle.getAttribute("aria-pressed")),
  ).toEqual(["true", "true"]);
  // 検証: オフではボタンが無い
  expect(off.root.querySelector(".mdmark-code-wrap-toggle")).toBeNull();
});

// 画像か動画がオンなら縦横の比を付ける（正常系）
test("test_attach_interactions_when_media_ratio", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const markdown =
    "![a](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHABvqgf5gNwAKAAAAABJRU5ErkJggg==){width=400}\n";
  const on = createRoot(markdown);
  detachers.push(
    attachInteractions({
      root: on.root,
      features: on.features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  const off = createRoot(markdown);
  detachers.push(
    attachInteractions({
      root: off.root,
      features: { ...off.features, images: false, media: false },
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 実行・検証: オンでは比が入る
  await vi.waitFor(() => {
    expect(
      on.root
        .querySelector<HTMLElement>("figure[data-fixed-width]")
        ?.style.getPropertyValue("--mdmark-media-ratio"),
    ).toBe("2");
  });
  // 検証: オフでは比が入らない
  for (const figure of off.root.querySelectorAll<HTMLElement>("figure")) {
    expect(figure.style.getPropertyValue("--mdmark-media-ratio")).toBe("");
  }
});

// 動画と音声がオンなら、近づいた時の読み込みを付ける（正常系）
test("test_attach_interactions_when_media_loads", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const createVideo = (features: Record<string, boolean>) => {
    const created = createRoot("![操作](demo.mp4)\n");
    const video = created.root.querySelector("video");
    video?.setAttribute("preload", "none");
    detachers.push(
      attachInteractions({
        root: created.root,
        features: { ...created.features, ...features },
        ...INTERACTION_SETTINGS,
        placement: "top",
      }),
    );
    return video;
  };
  // 実行
  const resizable = createVideo({ media: true, "media-resize": true });
  const fixed = createVideo({ media: true, "media-resize": false });
  const off = createVideo({ media: false });
  // 検証
  await vi.waitFor(() => {
    expect(resizable?.getAttribute("preload")).toBe("metadata");
    expect(fixed?.getAttribute("preload")).toBe("metadata");
  });
  expect(off?.getAttribute("preload")).toBe("none");
});

// 比べる範囲の中の動画を、描き直した後も読み込む（正常系）
test("test_attach_interactions_when_compare_has_media", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { deferMediaLoads } = await loadSource(
    import.meta.glob<typeof MediaLoadModule>(
      "../../../src/media/media-load.interact.ts",
    ),
  );
  // 見せ方の切り替えは元の行番号で文を対応させるため、行番号を持つ HTML を描く
  const { html, features } = renderDocument({
    markdown: [
      "<!-- compare -->",
      "",
      "### 変更前",
      "",
      "![前](before.mp4){autoplay}",
      "",
      "### 変更後",
      "",
      "![後](after.mp4){autoplay}",
      "",
      "<!-- /compare -->",
      "",
    ].join("\n"),
    config: resolveConfig({}),
  });
  const root = createRootFromHtml(html);
  root.style.width = "1280px";
  deferMediaLoads(root);
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  // 実行
  [...root.querySelectorAll<HTMLButtonElement>("button")]
    .find((button) => button.textContent.trim() === "横並び")
    ?.click();
  // 検証
  await vi.waitFor(() => {
    const videos = [...root.querySelectorAll(".mdmark-diff-pair video")];
    expect(videos).toHaveLength(2);
    for (const video of videos) {
      expect(video.getAttribute("preload")).toBe("metadata");
      expect(video.hasAttribute("autoplay")).toBe(true);
    }
  });
});

// タブの選択と表の並べ替えの記録を各部品の操作へ指定する（正常系）
test("test_attach_interactions_when_document_states", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const markdown = [
    "<!-- tabs -->",
    "",
    "### A",
    "",
    "a",
    "",
    "### B",
    "",
    "b",
    "",
    "<!-- /tabs -->",
    "",
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 10 |",
    "| b | 2 |",
    "| c | 33 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  const tabStates = new Map<string, { name: string; marker: string }>();
  const tableStates: TableSortFilterStates = new Map();
  const first = createRoot(markdown);
  const detachFirst = attachInteractions({
    root: first.root,
    features: first.features,
    ...INTERACTION_SETTINGS,
    placement: "top",
    tabStates,
    tableStates,
  });
  [...first.root.querySelectorAll<HTMLElement>('[role="tab"]')]
    .find((tab) => tab.textContent === "B")
    ?.click();
  first.root
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  detachFirst();
  first.root.remove();
  const { root, features } = createRoot(markdown);
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
      tabStates,
      tableStates,
    }),
  );
  // 検証
  expect(
    root.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
  ).toBe("B");
  expect(
    [...root.querySelectorAll("tbody tr")].map(
      (row) => row.querySelectorAll("td")[1]?.textContent,
    ),
  ).toEqual(["33", "10", "2"]);
});

// 比べる範囲の中身の操作は、範囲が付けた 1 回だけにする（正常系）
test("test_attach_interactions_when_compare_has_code_fold", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createRoot(
    [
      "<!-- compare -->",
      "",
      "### 変更前",
      "",
      '<!-- code: {"fold": [1]} -->',
      "",
      "```yaml",
      "a:",
      "  b: 1",
      "  c: 2",
      "```",
      "",
      "### 変更後",
      "",
      "a",
      "",
      "<!-- /compare -->",
      "",
    ].join("\n"),
  );
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  const lines = [
    ...root.querySelectorAll<HTMLElement>(
      ".mdmark-compare-body .mdmark-code-line",
    ),
  ];
  const toggles = lines[0]?.querySelectorAll<HTMLButtonElement>(
    "button.mdmark-code-fold",
  );
  const hidden = () =>
    lines.flatMap((...[line, index]) => (line.hidden ? [index + 1] : []));
  const folded = hidden();
  toggles?.[0]?.click();
  // 検証: 畳んだ行を 1 回の押下で開く
  expect(toggles?.length).toBe(1);
  expect(
    root.querySelectorAll(".mdmark-compare-body .mdmark-code-meta"),
  ).toHaveLength(1);
  expect(folded).toEqual([2, 3]);
  expect(hidden()).toEqual([]);
});

// 再生の開始の指定を、本文と比べる範囲の自動再生へ指定する（正常系）
test("test_attach_interactions_when_body_autoplay_off", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { deferMediaLoads } = await loadSource(
    import.meta.glob<typeof MediaLoadModule>(
      "../../../src/media/media-load.interact.ts",
    ),
  );
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(() => Promise.resolve());
  const mediaAutoplay = vi.fn(() => false);
  // 見せ方の切り替えは元の行番号で文を対応させるため、行番号を持つ HTML を描く
  const { html, features } = renderDocument({
    markdown: [
      "![本文](body.mp4){autoplay width=80}",
      "",
      "<!-- compare -->",
      "",
      "### 変更前",
      "",
      "![前](before.mp4){autoplay width=80}",
      "",
      "### 変更後",
      "",
      "![後](after.mp4){autoplay width=80}",
      "",
      "<!-- /compare -->",
      "",
    ].join("\n"),
    config: resolveConfig({}),
  });
  addStyles();
  await widenViewport();
  const root = createRootFromHtml(html);
  deferMediaLoads(root);
  /** 表示している動画を、読み込むのみで止めたままにしていることを確認する */
  const expectStopped = (count: number): void => {
    const shown = [
      ...root.querySelectorAll<HTMLVideoElement>("figure.mdmark-media video"),
    ].filter((video) => video.checkVisibility());
    expect(shown).toHaveLength(count);
    for (const video of shown) {
      expect(video.getAttribute("preload")).toBe("metadata");
      expect(video.hasAttribute("autoplay")).toBe(false);
      expect(video.hasAttribute("data-autoplay-pending")).toBe(false);
    }
    expect(play).not.toHaveBeenCalled();
  };
  // 実行
  detachers.push(
    attachInteractions({
      root,
      features: { ...features, media: true, compare: true, tabs: true },
      ...INTERACTION_SETTINGS,
      placement: "top",
      mediaAutoplay,
    }),
  );
  // 検証: 本文の動画と、選んだタブの動画
  await vi.waitFor(() => {
    expect(mediaAutoplay).toHaveBeenCalledTimes(2);
  });
  expectStopped(2);
  // 実行
  [...root.querySelectorAll<HTMLButtonElement>("button")]
    .find((button) => button.textContent.trim() === "横並び")
    ?.click();
  // 検証: 描き直した 2 つの動画を加える
  await vi.waitFor(() => {
    expect(mediaAutoplay).toHaveBeenCalledTimes(4);
  });
  expectStopped(3);
});

// 比べる範囲の横並びの中身の操作を、1 回のみ処理する（正常系）
test("test_attach_interactions_when_compare_side_by_side_operated", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() =>
    Promise.resolve(),
  );
  /** 再生のボタン・画像・コードブロックを持つ文 */
  const contentOf = (code: string): string[] => [
    "![操作の様子](demo.mp4){modal}",
    "",
    "![グラフ](chart.png)",
    "",
    "```ts",
    code,
    "```",
    "",
  ];
  const { html, features } = renderDocument({
    markdown: [
      '<!-- compare: {"mode": "side-by-side"} -->',
      "",
      "### 変更前",
      "",
      ...contentOf("const a = 1;"),
      "### 変更後",
      "",
      ...contentOf("const a = 2;"),
      "<!-- /compare -->",
      "",
    ].join("\n"),
    config: resolveConfig({}),
  });
  await widenViewport();
  const root = createRootFromHtml(html);
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  const column = root.querySelector(".mdmark-diff-pair-col");
  if (column === null) {
    throw new Error("左の列が無い");
  }
  // 実行・検証
  expect(await countMediaDialogs(column)).toBe(1);
  expect(await countImageDialogs(column)).toBe(1);
  expect(await countCopies(column)).toBe(1);
});
