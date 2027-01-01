import { afterEach, expect, test } from "vitest";
import {
  ownedElements,
  ownsElement,
} from "../../../../src/shared/own-scope.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

afterEach(() => {
  removeRoots();
});

/** 範囲の外と中に段落とコードブロックを 1 つずつ持つ HTML */
const HTML = [
  '<p class="outer">外</p>',
  "<pre><code>outer</code></pre>",
  '<div class="mdmark-compare">',
  '<div class="mdmark-compare-body">',
  '<p class="inner">中</p>',
  "<pre><code>inner</code></pre>",
  "</div>",
  "</div>",
].join("");

/** `selector` に当たる要素が無いときにテストを失敗させる */
const missing = (selector: string): never => {
  throw new Error(`要素が無い: ${selector}`);
};

/** 自分で操作を付ける範囲を表す属性 */
const SEPARATE_RANGE_ATTRIBUTE = "data-mdmark-separate-range";

/** `selector` に該当する最初の要素を返却する。無い場合はテストを失敗させる */
const elementOf = ({
  root,
  selector,
}: {
  root: Element;
  selector: string;
}): Element => root.querySelector(selector) ?? missing(selector);

// 自分で操作を付ける範囲の中の要素を、外側の対象にせず、範囲の中を root にした場合のみ対象にする（正常系）
test("test_owns_element", () => {
  const root = createRootFromHtml(HTML);
  const outer = root.querySelector(".outer") ?? missing(".outer");
  const range =
    root.querySelector(".mdmark-compare") ?? missing(".mdmark-compare");
  const body =
    root.querySelector<HTMLElement>(".mdmark-compare-body") ??
    missing(".mdmark-compare-body");
  const inner = root.querySelector(".inner") ?? missing(".inner");

  expect(ownsElement({ root, element: outer })).toBe(true);
  expect(ownsElement({ root, element: range })).toBe(true);
  expect(ownsElement({ root, element: inner })).toBe(false);
  expect(ownsElement({ root: body, element: inner })).toBe(true);
});

// コードブロックの描いた結果の中身を、描いた結果の mount のみの対象にする（正常系）
test("test_owns_element_when_code_preview", () => {
  // 準備
  const root = createRootFromHtml(
    [
      '<div class="mdmark-code-preview" id="outer">',
      '<p id="direct">直下</p>',
      '<div class="mdmark-compare"><p id="compared">比べる範囲</p></div>',
      '<div class="mdmark-code-preview" id="nested"><p id="deep">入れ子</p></div>',
      "</div>",
    ].join(""),
  );
  const outer = elementOf({ root, selector: "#outer" });
  const direct = elementOf({ root, selector: "#direct" });
  const compared = elementOf({ root, selector: "#compared" });
  const nested = elementOf({ root, selector: "#nested" });
  const deep = elementOf({ root, selector: "#deep" });
  // 実行・検証: 外側の要素を root にする
  expect(ownsElement({ root, element: outer })).toBe(true);
  for (const element of [direct, compared, deep]) {
    expect(ownsElement({ root, element })).toBe(false);
  }
  // 実行・検証: 描いた結果を root にする
  expect(ownsElement({ root: outer, element: direct })).toBe(true);
  expect(ownsElement({ root: outer, element: compared })).toBe(false);
  expect(ownsElement({ root: outer, element: deep })).toBe(false);
  expect(ownsElement({ root: nested, element: deep })).toBe(true);
});

// 左右に並べる差分の並びの中身を、並びを root にした操作のみの対象にする（正常系）
test("test_owns_element_when_side_by_side_diff", () => {
  // 準備
  const root = createRootFromHtml(
    ["mdmark-diff-pair", "mdmark-diff-pair-stacked"]
      .map(
        (name) =>
          `<div class="${name}" ${SEPARATE_RANGE_ATTRIBUTE}><p>段落</p></div>`,
      )
      .join(""),
  );
  const layouts = [
    elementOf({ root, selector: ".mdmark-diff-pair" }),
    elementOf({ root, selector: ".mdmark-diff-pair-stacked" }),
  ];
  // 実行・検証
  for (const layout of layouts) {
    const inner = elementOf({ root: layout, selector: "p" });
    expect(ownsElement({ root, element: layout })).toBe(true);
    expect(ownsElement({ root, element: inner })).toBe(false);
    expect(ownsElement({ root: layout, element: inner })).toBe(true);
  }
});

// 比べる範囲の横並びの中身を、比べる範囲が付ける操作の対象にする（正常系）
test("test_owns_element_when_compare_side_by_side", () => {
  // 準備
  const compare = [
    '<div class="mdmark-compare"><div class="mdmark-compare-body">',
    '<div class="mdmark-diff-pair"><p>広い幅</p></div>',
    '<div class="mdmark-diff-pair-stacked"><p>狭い幅</p></div>',
    "</div></div>",
  ].join("");
  const roots = [
    createRootFromHtml(compare),
    createRootFromHtml(`<div ${SEPARATE_RANGE_ATTRIBUTE}>${compare}</div>`),
  ];
  // 実行・検証
  for (const root of roots) {
    const body = elementOf({ root, selector: ".mdmark-compare-body" });
    const paragraphs = [...body.querySelectorAll("p")];
    expect(paragraphs).toHaveLength(2);
    for (const element of paragraphs) {
      expect(ownsElement({ root: body, element })).toBe(true);
      expect(ownsElement({ root, element })).toBe(false);
    }
  }
});

// 自分で操作を付ける範囲の中の要素を除いて選ぶ（正常系）
test("test_owned_elements", () => {
  const root = createRootFromHtml(HTML);

  const codes = ownedElements<HTMLElement>({ root, selector: "pre > code" });

  expect(codes.map((code) => code.textContent)).toEqual(["outer"]);
});

// コードブロックの描いた結果の中身の要素を除いて選ぶ（正常系）
test("test_owned_elements_when_code_preview", () => {
  // 準備
  const root = createRootFromHtml(
    '<pre><code>outer</code></pre><div class="mdmark-code-preview"><pre><code>inner</code></pre></div>',
  );
  const preview = elementOf({ root, selector: ".mdmark-code-preview" });
  /** 選んだコードの文字 */
  const textsOf = (scope: Element) =>
    ownedElements<HTMLElement>({ root: scope, selector: "pre > code" }).map(
      (code) => code.textContent,
    );
  // 実行・検証
  expect(textsOf(root)).toEqual(["outer"]);
  expect(textsOf(preview)).toEqual(["inner"]);
});
