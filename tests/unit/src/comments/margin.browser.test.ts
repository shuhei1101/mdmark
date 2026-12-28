import { afterEach, expect, test, vi } from "vitest";
import type * as MarginModule from "../../../../src/comments/margin.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  centerGap,
  longTableWithDetail,
  nextFrames,
} from "../../helpers/long-table.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 余白のマーカーの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMargin = () =>
  loadSource(
    import.meta.glob<typeof MarginModule>("../../../../src/comments/margin.ts"),
  );

/** マーカーの行どうしが重ならないように空ける段落の上下の余白 */
const PARAGRAPH_STYLE = "margin: 80px 0";

const roots: HTMLElement[] = [];
const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  for (const root of roots.splice(0)) {
    root.remove();
  }
  window.scrollTo(0, 0);
});

/** HTML を本文の列に入れた描く先の要素をページに配置し、本文の列を返却する */
const createContent = (html: string): HTMLElement => {
  addStyles();
  const root = document.createElement("div");
  root.className = "mdmark";
  const content = document.createElement("div");
  content.className = "mdmark-content";
  content.innerHTML = html;
  root.append(content);
  document.body.append(root);
  roots.push(root);
  return content;
};

/** マーカーの文字を選んだ文字と範囲にする、マーカーの説明の関数の代役 */
const describeByText = (mark: HTMLElement) => ({
  quote: mark.textContent,
  ranges: [mark.textContent],
});

/** 余白のマーカーを付け、後始末のために削除する関数を記録する */
const attachTracked = async (
  content: HTMLElement,
  describe: (mark: HTMLElement) => {
    quote: string;
    ranges: string[];
  } = describeByText,
): Promise<() => void> => {
  const { attachMarginMarkers } = await loadMargin();
  const detach = attachMarginMarkers({ content, describe });
  detachers.push(detach);
  return detach;
};

/** 次の描画のタイミングまで待つ */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) =>
    requestAnimationFrame(() => {
      resolve();
    }),
  );

/** 余白の列の中のマーカーを返却する */
const markersOf = (content: HTMLElement): HTMLButtonElement[] => [
  ...(content.parentElement?.querySelectorAll<HTMLButtonElement>(
    ".mdmark-comment-margin .mdmark-comment-marker",
  ) ?? []),
];

/** 要素の最初の行の縦の中ほどを、余白の列の上端からの位置で返却する */
const lineCenter = ({
  target,
  content,
}: {
  target: Element;
  content: HTMLElement;
}): number => {
  const margin = content.nextElementSibling as HTMLElement;
  const rect: DOMRect = defined(target.getClientRects()[0]);
  return rect.top - margin.getBoundingClientRect().top + rect.height / 2;
};

/** マーカーの `click` が呼ばれた回数を記録する */
const countClicks = (mark: Element): { count: number } => {
  const record = { count: 0 };
  mark.addEventListener("click", () => {
    record.count += 1;
  });
  return record;
};

// マーカーの行の縦の中ほどにマーカーを配置し、押すと吹き出しを開く（正常系）
test("test_attach_margin_markers", async () => {
  // 準備
  const content = createContent(
    [
      `<p style="${PARAGRAPH_STYLE}">導入の<mark class="mdmark-comment-mark" tabindex="0">手順</mark>を整える。</p>`,
      `<p style="${PARAGRAPH_STYLE}">テーマの<mark class="mdmark-comment-mark" tabindex="0">変数</mark>を記載する。</p>`,
    ].join(""),
  );
  const marks = [...content.querySelectorAll(".mdmark-comment-mark")];
  const clicks = marks.map(countClicks);
  // 実行
  await attachTracked(content);
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(2);
  });
  // 検証
  expect(content.nextElementSibling?.matches("div.mdmark-comment-margin")).toBe(
    true,
  );
  const markers = markersOf(content);
  marks.forEach((...[mark, index]) => {
    expect(Number.parseFloat(markers[index]?.style.top ?? "")).toBeCloseTo(
      lineCenter({ target: mark, content }),
      0,
    );
  });
  // 実行
  markers[0]?.click();
  // 検証
  expect(clicks[0]?.count).toBe(1);
  expect(clicks[1]?.count).toBe(0);
});

// 閉じた中のマーカーは開くボタンの行に配置し、押すと開いてからマーカーを押す（正常系）
test("test_attach_margin_markers_when_closed", async () => {
  // 準備
  const content = createContent(
    [
      `<button type="button" aria-controls="margin-test-section" aria-expanded="false">補足</button>`,
      `<div id="margin-test-section" hidden><p>閉じた<mark class="mdmark-comment-mark" tabindex="0">箇所</mark></p></div>`,
    ].join(""),
  );
  const opener = content.querySelector("button") as HTMLButtonElement;
  const section = content.querySelector("#margin-test-section") as HTMLElement;
  let opened = 0;
  opener.addEventListener("click", () => {
    opened += 1;
    section.hidden = false;
    opener.setAttribute("aria-expanded", "true");
  });
  const clicks = countClicks(
    content.querySelector(".mdmark-comment-mark") as Element,
  );
  // 実行
  await attachTracked(content);
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(1);
  });
  // 検証
  const [marker] = markersOf(content);
  expect(marker?.dataset["closed"]).toBe("section");
  expect(Number.parseFloat(marker?.style.top ?? "")).toBeCloseTo(
    lineCenter({ target: opener, content }),
    0,
  );
  // 実行
  marker?.click();
  // 検証
  expect(opened).toBe(1);
  expect(clicks.count).toBe(1);
});

// 開くボタンが無い閉じた中のマーカーにはマーカーを配置しない（正常系）
test("test_attach_margin_markers_when_no_opener", async () => {
  // 準備
  const content = createContent(
    `<div hidden><p>閉じた<mark class="mdmark-comment-mark" tabindex="0">箇所</mark></p></div>`,
  );
  // 実行
  await attachTracked(content);
  await nextFrame();
  await nextFrame();
  // 検証
  expect(markersOf(content)).toHaveLength(0);
});

// 中の変化で次のフレームにもう一度配置する（正常系）
test("test_attach_margin_markers_when_changed", async () => {
  // 準備
  const content = createContent(
    `<p style="${PARAGRAPH_STYLE}">導入の<mark class="mdmark-comment-mark" tabindex="0">手順</mark>を整える。</p>`,
  );
  await attachTracked(content);
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(1);
  });
  // 実行
  const paragraph = document.createElement("p");
  paragraph.setAttribute("style", PARAGRAPH_STYLE);
  paragraph.innerHTML =
    'テーマの<mark class="mdmark-comment-mark" tabindex="0">変数</mark>';
  content.append(paragraph);
  // 検証
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(2);
  });
  // 段落を加えた大きさの変化による、次のフレームの再配置が終わるまで待つ
  await nextFrame();
  await nextFrame();
  // 実行
  const [first] = markersOf(content);
  content.nextElementSibling?.append(document.createElement("span"));
  await nextFrame();
  await nextFrame();
  // 検証
  expect(markersOf(content)[0]).toBe(first);
});

// 削除すると余白の列を取り除く（正常系）
test("test_attach_margin_markers_when_detached", async () => {
  // 準備
  const content = createContent(
    `<p style="${PARAGRAPH_STYLE}">導入の<mark class="mdmark-comment-mark" tabindex="0">手順</mark>を整える。</p>`,
  );
  const detach = await attachTracked(content);
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(1);
  });
  // 実行
  detach();
  const paragraph = document.createElement("p");
  paragraph.innerHTML =
    'テーマの<mark class="mdmark-comment-mark" tabindex="0">変数</mark>';
  content.append(paragraph);
  await nextFrame();
  await nextFrame();
  // 検証
  expect(
    content.parentElement?.querySelector(".mdmark-comment-margin"),
  ).toBeNull();
});

// 行の縦の中ほどを返却する（正常系）
test("test_layout_markers", async () => {
  // 準備
  const { layoutMarkers } = await loadMargin();
  // 実行
  const layout = layoutMarkers({
    lines: [
      { top: 100, height: 20 },
      { top: 0, height: 20 },
    ],
    markerSize: 24,
  });
  // 検証
  expect(layout).toEqual([
    { center: 10, indexes: [1] },
    { center: 110, indexes: [0] },
  ]);
});

// 上端の差が 4 以下の行を 1 つにまとめる（正常系）
test("test_layout_markers_when_same_line", async () => {
  // 準備
  const { layoutMarkers } = await loadMargin();
  // 実行
  const layout = layoutMarkers({
    lines: [
      { top: 0, height: 20 },
      { top: 3, height: 20 },
    ],
    markerSize: 24,
  });
  // 検証
  expect(layout).toHaveLength(1);
  expect(layout[0]?.indexes).toEqual([0, 1]);
});

// 上のマーカーと重なると下げる（正常系）
test("test_layout_markers_when_overlapping", async () => {
  // 準備
  const { layoutMarkers } = await loadMargin();
  // 実行
  const layout = layoutMarkers({
    lines: [
      { top: 0, height: 20 },
      { top: 20, height: 20 },
    ],
    markerSize: 24,
  });
  // 検証
  expect(layout).toHaveLength(2);
  expect(layout[1]?.center).toBe(38);
});

/** マーカーを 1 つ持つ本文の列を、指定した幅の描く先の要素に入れて返却する */
const createSizedContent = (width: number): HTMLElement => {
  const content = createContent(
    `<p style="${PARAGRAPH_STYLE}">導入の<mark class="mdmark-comment-mark" tabindex="0">手順</mark>を整える。</p>`,
  );
  const root = content.parentElement as HTMLElement;
  root.style.boxSizing = "border-box";
  root.style.width = `${String(width)}px`;
  return content;
};

// 描く先の要素がしきい値より狭い間は余白の列を重ねる属性を付け、広げると解除する（正常系）
test("test_attach_margin_markers_when_narrow", async () => {
  // 準備
  const content = createSizedContent(360);
  const root = content.parentElement as HTMLElement;
  // 実行
  await attachTracked(content);
  await nextFrame();
  // 検証
  await vi.waitFor(() => {
    expect(root.getAttribute("data-comment-margin")).toBe("overlay");
  });
  // 実行
  root.style.width = "1000px";
  await nextFrame();
  // 検証
  await vi.waitFor(() => {
    expect(root.hasAttribute("data-comment-margin")).toBe(false);
  });
});

// しきい値を CSS 変数で変えられる（正常系）
test("test_attach_margin_markers_when_threshold_changed", async () => {
  // 準備
  const content = createSizedContent(360);
  const root = content.parentElement as HTMLElement;
  root.style.setProperty("--mdmark-comment-margin-overlay-below", "18rem");
  // 実行
  await attachTracked(content);
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(1);
  });
  await nextFrame();
  // 検証
  expect(root.hasAttribute("data-comment-margin")).toBe(false);
  // 実行
  root.style.width = "300px";
  await nextFrame();
  // 検証
  await vi.waitFor(() => {
    expect(root.getAttribute("data-comment-margin")).toBe("overlay");
  });
});

// 閉じた行の詳細の中のマーカーを、留めた見出し行を除いた範囲の中央に出す（正常系）
test("test_attach_margin_markers_when_mark_in_table", async () => {
  // 準備
  const { attachSections } = await import(
    "../../../../src/section/section.interact.ts"
  );
  const { attachStickyRows } = await import(
    "../../../../src/table/table-sticky.interact.ts"
  );
  const { html } = renderDoc({
    markdown: longTableWithDetail({ detail: "詳細の箇所。" }),
  });
  const content = createContent(html);
  const paragraph = defined(content.querySelector(".mdmark-row-detail p"));
  paragraph.innerHTML =
    '詳細の<mark class="mdmark-comment-mark" tabindex="0">箇所</mark>。';
  detachers.push(
    attachSections({ root: content, sections: false, rowDetails: true }),
  );
  detachers.push(attachStickyRows(content));
  await attachTracked(content);
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(1);
  });
  await nextFrames();
  // 実行
  markersOf(content)[0]?.click();
  // 検証
  const mark = defined(content.querySelector(".mdmark-comment-mark"));
  await vi.waitFor(() => {
    expect(window.scrollY).toBeGreaterThan(0);
    expect(centerGap({ root: content, target: mark })).toBeLessThanOrEqual(1);
  });
});

// 複数に分かれたコメントのマーカーに 1 つのみ配置し、異なる範囲の数を数える（正常系）
test("test_attach_margin_markers_when_split", async () => {
  // 準備
  const content = createContent(
    `<p style="${PARAGRAPH_STYLE}"><mark class="mdmark-comment-mark" tabindex="0" id="m1">設定の</mark><mark class="mdmark-comment-mark">theme</mark><mark class="mdmark-comment-mark" tabindex="0" id="m2">に記載</mark></p>`,
  );
  // 実行
  await attachTracked(content, (mark) =>
    mark.id === "m1"
      ? { quote: "設定の theme", ranges: ["r1"] }
      : { quote: "設定の theme", ranges: ["r1", "r2"] },
  );
  // 検証
  await vi.waitFor(() => {
    expect(markersOf(content)).toHaveLength(1);
  });
  expect(markersOf(content)[0]?.getAttribute("aria-label")).toBe(
    "コメント 2 件、「設定の theme」",
  );
});
