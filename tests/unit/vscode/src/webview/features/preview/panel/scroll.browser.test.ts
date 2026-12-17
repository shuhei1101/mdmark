import { afterEach, expect, test } from "vitest";
import { mount } from "../../../../../../../../src/mount.ts";
import { addStyles } from "../../../../../../helpers/dom.ts";

/** スクロールの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadScroll = () =>
  import(
    "../../../../../../../../vscode/src/webview/features/preview/panel/scroll.ts"
  );

/** 元の行番号と、スクロールする要素の先頭からの位置 */
type Anchor = { line: number; top: number; collapsed?: boolean };

const placed: HTMLElement[] = [];

/** 要素をページの末尾に配置する */
const place = <T extends HTMLElement>({
  element,
  parent,
}: {
  element: T;
  parent?: HTMLElement;
}): T => {
  (parent ?? document.body).append(element);
  if (parent === undefined) {
    placed.push(element);
  }
  return element;
};

/** 元の行番号と高さを持つ要素を作る */
const block = ({
  line,
  height,
}: {
  line: number;
  height: number;
}): HTMLElement => {
  const element = document.createElement("div");
  element.dataset["sourceLine"] = String(line);
  element.style.height = `${String(height)}px`;
  return element;
};

const handles: Array<{ destroy: () => void }> = [];

afterEach(() => {
  for (const handle of handles.splice(0)) {
    handle.destroy();
  }
  for (const element of placed.splice(0)) {
    element.remove();
  }
});

/** 幅 `width`（px）の要素に `markdown` を `mount` で描き、描いた要素を返却する */
const mountDocument = ({
  markdown,
  width,
}: {
  markdown: string;
  width: number;
}): HTMLElement => {
  addStyles();
  const element = place({ element: document.createElement("div") });
  element.style.width = `${String(width)}px`;
  handles.push(mount({ el: element, markdown }));
  return element;
};

/** スクロールする要素 */
const pageScroller = (): Element => {
  return document.scrollingElement ?? document.documentElement;
};

// 行と位置が増えていく並びにする（正常系）
test("test_collect_anchors", async () => {
  // 準備
  const { collectAnchors } = await loadScroll();
  const scroller = place({ element: document.createElement("div") });
  scroller.style.cssText = "height: 300px; overflow-y: auto;";
  const root = place({
    element: document.createElement("div"),
    parent: scroller,
  });
  // 行が 0・2・2（2 つ目の中）・1・5 の要素を上から並べる
  place({ element: block({ line: 0, height: 40 }), parent: root });
  const second = place({
    element: block({ line: 2, height: 100 }),
    parent: root,
  });
  place({ element: block({ line: 2, height: 50 }), parent: second });
  place({ element: block({ line: 1, height: 40 }), parent: root });
  place({ element: block({ line: 5, height: 40 }), parent: root });
  // 実行
  const anchors = collectAnchors({ root, scroller });
  // 検証
  expect(anchors.map((anchor: Anchor) => anchor.line)).toEqual([0, 2, 5]);
  const tops = anchors.map((anchor: Anchor) => anchor.top);
  expect(tops).toEqual([...tops].sort((...[a, b]) => a - b));
  expect(new Set(tops).size).toBe(tops.length);
});

/** 元の行番号と高さを持つ見出しを作る */
const heading = ({
  line,
  height,
}: {
  line: number;
  height: number;
}): HTMLElement => {
  const element = block({ line, height });
  element.classList.add("mdmark-heading");
  return element;
};

/** 閉じたセクションの中身を作る */
const closedBody = (): HTMLElement => {
  const element = document.createElement("div");
  element.className = "mdmark-section-body";
  element.setAttribute("hidden", "until-found");
  return element;
};

// 閉じたセクションの中の要素を除き、見出しに collapsed を付ける（正常系）
test("test_collect_anchors_when_closed_section", async () => {
  // 準備
  const { collectAnchors } = await loadScroll();
  const scroller = place({ element: document.createElement("div") });
  scroller.style.cssText = "height: 300px; overflow-y: auto;";
  const root = place({
    element: document.createElement("div"),
    parent: scroller,
  });
  // 行 0 の見出しと 2 の段落、行 4 の見出しと閉じた中身（6 の段落と、8 の見出しの閉じた入れ子のセクション）、行 12 の見出し
  place({ element: heading({ line: 0, height: 40 }), parent: root });
  place({ element: block({ line: 2, height: 40 }), parent: root });
  place({ element: heading({ line: 4, height: 40 }), parent: root });
  const body = place({ element: closedBody(), parent: root });
  place({ element: block({ line: 6, height: 40 }), parent: body });
  place({ element: heading({ line: 8, height: 40 }), parent: body });
  const nested = place({ element: closedBody(), parent: body });
  place({ element: block({ line: 10, height: 40 }), parent: nested });
  place({ element: heading({ line: 12, height: 40 }), parent: root });
  // 実行
  const anchors = collectAnchors({ root, scroller });
  // 検証
  expect(anchors.map((anchor: Anchor) => anchor.line)).toEqual([0, 2, 4, 12]);
  expect(anchors.map((anchor: Anchor) => Boolean(anchor.collapsed))).toEqual([
    false,
    false,
    true,
    false,
  ]);
});

// 差分のブロックに包まれた閉じたセクションの見出しにも collapsed を付ける（正常系）
test("test_collect_anchors_when_closed_section_in_diff_block", async () => {
  // 準備
  const { collectAnchors } = await loadScroll();
  const scroller = place({ element: document.createElement("div") });
  scroller.style.cssText = "height: 300px; overflow-y: auto;";
  const root = place({
    element: document.createElement("div"),
    parent: scroller,
  });
  // 行 0 の見出し、差分のブロックに包んだ行 4 の見出しと閉じた中身（6 の段落）、行 12 の見出し
  place({ element: heading({ line: 0, height: 40 }), parent: root });
  const wrapper = place({
    element: document.createElement("div"),
    parent: root,
  });
  wrapper.className = "mdmark-diff-block";
  place({ element: heading({ line: 4, height: 40 }), parent: wrapper });
  const body = place({ element: closedBody(), parent: root });
  place({ element: block({ line: 6, height: 40 }), parent: body });
  place({ element: heading({ line: 12, height: 40 }), parent: root });
  // 実行
  const anchors = collectAnchors({ root, scroller });
  // 検証
  expect(anchors.map((anchor: Anchor) => anchor.line)).toEqual([0, 4, 12]);
  expect(anchors.map((anchor: Anchor) => Boolean(anchor.collapsed))).toEqual([
    false,
    true,
    false,
  ]);
});

// 倍率を変えた文書では、倍率を掛けた位置にする（正常系）
test("test_collect_anchors_when_zoomed", async () => {
  // 準備
  const { collectAnchors } = await loadScroll();
  const scroller = place({ element: document.createElement("div") });
  scroller.style.cssText = "height: 300px; overflow-y: auto;";
  const root = place({
    element: document.createElement("div"),
    parent: scroller,
  });
  root.style.zoom = "2";
  place({ element: block({ line: 0, height: 100 }), parent: root });
  place({ element: block({ line: 5, height: 100 }), parent: root });
  // 実行
  const anchors = collectAnchors({ root, scroller });
  // 検証
  expect(anchors.map((anchor: Anchor) => anchor.top)).toEqual([0, 200]);
});

// getBoundingClientRect の値に換算の倍率を掛けた位置にする（正常系）
test("test_collect_anchors_when_scaled", async () => {
  // 準備
  const { collectAnchors } = await loadScroll();
  const scroller = place({ element: document.createElement("div") });
  scroller.style.cssText = "height: 300px; overflow-y: auto;";
  const root = place({
    element: document.createElement("div"),
    parent: scroller,
  });
  place({ element: block({ line: 0, height: 100 }), parent: root });
  place({ element: block({ line: 5, height: 100 }), parent: root });
  // 実行
  const anchors = collectAnchors({ root, scroller, scale: 2 });
  // 検証
  expect(anchors.map((anchor: Anchor) => anchor.top)).toEqual([0, 200]);
});

// マーカーの間を行の割合で内分する（正常系）
test("test_top_for_line", async () => {
  // 準備
  const { topForLine } = await loadScroll();
  const anchors = [
    { line: 0, top: 0 },
    { line: 10, top: 400 },
  ];
  // 実行
  const tops = [5, 0, 30].map((line) => topForLine({ anchors, line }));
  // 検証
  expect(tops).toEqual([200, 0, 400]);
});

// マーカーが無ければ先頭（正常系）
test("test_top_for_line_when_no_anchor", async () => {
  // 準備
  const { topForLine } = await loadScroll();
  // 実行
  const top = topForLine({ anchors: [], line: 5 });
  // 検証
  expect(top).toBe(0);
});

// 閉じたセクションの中の行は見出しの位置（正常系）
test("test_top_for_line_when_collapsed", async () => {
  // 準備
  const { topForLine } = await loadScroll();
  const anchors = [
    { line: 0, top: 0 },
    { line: 4, top: 100, collapsed: true },
    { line: 12, top: 140 },
  ];
  // 実行
  const tops = [4, 11, 12].map((line) => topForLine({ anchors, line }));
  // 検証
  expect(tops).toEqual([100, 100, 140]);
});

// マーカーの間を内分して切り捨てる（正常系）
test("test_line_for_top", async () => {
  // 準備
  const { lineForTop } = await loadScroll();
  const anchors = [
    { line: 0, top: 0 },
    { line: 10, top: 400 },
  ];
  // 実行
  const lines = [210, 900].map((top) => lineForTop({ anchors, top }));
  // 検証
  expect(lines).toEqual([5, 10]);
});

// マーカーの間を内分して切り捨てない（正常系）
test("test_fractional_line_for_top", async () => {
  // 準備
  const { fractionalLineForTop } = await loadScroll();
  const anchors = [
    { line: 0, top: 0 },
    { line: 10, top: 400 },
  ];
  // 実行
  const lines = [210, 900, -5].map((top) =>
    fractionalLineForTop({ anchors, top }),
  );
  // 検証
  expect(lines).toEqual([5.25, 10, 0]);
});

// 切り捨てない行を topForLine に指定すると元の位置に戻る（正常系）
test("test_fractional_line_for_top_when_round_trip", async () => {
  // 準備
  const { fractionalLineForTop, topForLine } = await loadScroll();
  const anchors = [
    { line: 0, top: 0 },
    { line: 10, top: 400 },
    { line: 12, top: 1000 },
  ];
  // 実行
  const tops = [210, 700].map((top) =>
    topForLine({ anchors, line: fractionalLineForTop({ anchors, top }) }),
  );
  // 検証
  expect(tops).toEqual([210, 700]);
});

// 狭い幅の帯の下端までの高さを返却する（正常系）
test("test_top_inset_when_band", async () => {
  // 準備
  const { topInset } = await loadScroll();
  const root = mountDocument({
    markdown: "# 手引き\n\n## 導入\n\n段落\n",
    width: 390,
  });
  const band = root.querySelector(".mdmark-side-toc") as HTMLElement;
  // 実行
  const inset = topInset({ root, scroller: pageScroller() });
  // 検証
  expect(inset).toBeGreaterThan(0);
  expect(inset).toBe(band.getBoundingClientRect().bottom);
});

// 狭い幅の帯の下端までの高さに換算の倍率を掛ける（正常系）
test("test_top_inset_when_scaled", async () => {
  // 準備
  const { topInset } = await loadScroll();
  const root = mountDocument({
    markdown: "# 手引き\n\n## 導入\n\n段落\n",
    width: 390,
  });
  const band = root.querySelector(".mdmark-side-toc") as HTMLElement;
  // 実行
  const inset = topInset({ root, scroller: pageScroller(), scale: 2 });
  // 検証
  expect(inset).toBeGreaterThan(0);
  expect(inset).toBe(band.getBoundingClientRect().bottom * 2);
});

// 広い幅の右の列では 0（正常系）
test("test_top_inset_when_wide", async () => {
  // 準備
  const { topInset } = await loadScroll();
  const root = mountDocument({
    markdown: "# 手引き\n\n## 導入\n\n段落\n",
    width: 1280,
  });
  // 実行
  const inset = topInset({ root, scroller: pageScroller() });
  // 検証
  expect(root.querySelector(".mdmark-side-toc")).not.toBeNull();
  expect(inset).toBe(0);
});

// 右側の目次が無い文書では 0（正常系）
test("test_top_inset_when_no_side_toc", async () => {
  // 準備
  const { topInset } = await loadScroll();
  const root = mountDocument({ markdown: "段落だけの文書\n", width: 390 });
  // 実行
  const inset = topInset({ root, scroller: pageScroller() });
  // 検証
  expect(root.querySelector(".mdmark-side-toc")).toBeNull();
  expect(inset).toBe(0);
});
