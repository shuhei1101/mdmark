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

test("test_owned_elements", () => {
  const root = createRootFromHtml(HTML);

  const codes = ownedElements<HTMLElement>({ root, selector: "pre > code" });

  expect(codes.map((code) => code.textContent)).toEqual(["outer"]);
});
