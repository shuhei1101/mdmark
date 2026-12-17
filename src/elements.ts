import { defineCommentListElement } from "./comments/mdmark-comment-list.element.ts";
import { defineCommentsElement } from "./comments/mdmark-comments.element.ts";
import { defineGraphElements } from "./diagram/mdmark-graph.element.ts";
import { defineMapElement } from "./map/mdmark-map.element.ts";
import { defineTableElement } from "./table/mdmark-table.element.ts";
import { defineViewElement } from "./views/mdmark-view.element.ts";

/** 配布物が登録するカスタム要素の登録する関数。部品のカスタム要素を追加するときは、この並びに 1 つ加える */
export const ELEMENT_DEFINERS: ReadonlyArray<
  (registry: CustomElementRegistry) => void
> = [
  defineTableElement,
  defineViewElement,
  defineCommentsElement,
  defineCommentListElement,
  defineGraphElements,
  defineMapElement,
];

/** `customElements` があれば、配布物が持つカスタム要素を登録する（Node では何もしない） */
export const defineElements = (): void => {
  // Node は `CustomElementRegistry` を持たず、`customElements` が無いページもある
  if (
    typeof CustomElementRegistry === "undefined" ||
    !(globalThis.customElements instanceof CustomElementRegistry)
  ) {
    return;
  }
  const registry = globalThis.customElements;
  for (const define of ELEMENT_DEFINERS) {
    define(registry);
  }
};
