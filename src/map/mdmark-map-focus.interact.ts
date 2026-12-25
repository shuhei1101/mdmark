import {
  captureDiagramFocus,
  type DiagramFocusRecord,
  restoreDiagramFocus,
} from "../diagram/diagram-focus.interact.ts";
import {
  type FocusableElement,
  focusedElementIn,
  focusFirst,
} from "../shared/focus-target.interact.ts";
import { nearestKeys } from "../shared/focus-target.logic.ts";
import type { LocateMapItem } from "./flow-view.ts";

/** map の図の中でフォーカスを持つ要素の場所 */
export type MapFocusPlace =
  /** ノードかグループの中の要素（要素の種類のセレクターと、同じ種類の中の順番） */
  | { kind: "node" | "group"; id: string; part: string; index: number }
  | { kind: "wire"; id: string }
  /** 図の枠・図のパネル・全画面のモーダルの中 */
  | { kind: "diagram"; record: DiagramFocusRecord }
  /** 案内の帯・一覧・Raw の表示など */
  | { kind: "other"; part: string };

/** 描き直しの前に記録する、描いた順の並びとフォーカスの場所 */
export type MapFocusRecord = {
  /** `place` と同じ種類（ノード・グループ・線）の ID の、描いた順の並び。それ以外の種類では空の配列 */
  order: string[];
  /** フォーカスの場所 */
  place: MapFocusPlace;
};

/** ID を持つ、図の中のもの */
type ItemKind = "node" | "wire" | "group";

/** ID を持つ、図の中のもののセレクター */
const ITEMS: Record<ItemKind, string> = {
  node: "[data-node]",
  wire: ".map-wire-hit[data-wire]",
  group: ".map-group[data-group], .map-closed-group[data-group]",
};

/** 調べる順の、ID を持つものの種類 */
const ITEM_KINDS = ["node", "wire", "group"] as const;

/** 図を表示する枠 */
const VIEWPORT = ".mdmark-diagram-viewport";

/** 図の枠の要素（図を表示する枠は、枠そのもののみ） */
const FRAME =
  ".mdmark-diagram-tools, .mdmark-diagram-export, .mdmark-diagram-resize";

/** ノードを覆う押せる要素 */
const NODE_HIT = ".mdmark-diagram-node-hit, .mdmark-diagram-node-link";

/** 描いたもの（ID ごとに最初の 1 つ。描いた順） */
const drawnItems = ({
  root,
  kind,
}: {
  root: HTMLElement;
  kind: ItemKind;
}): Map<string, FocusableElement> => {
  const items = new Map<string, FocusableElement>();
  for (const element of root.querySelectorAll<FocusableElement>(ITEMS[kind])) {
    const id = element.dataset[kind] ?? "";
    if (!items.has(id)) {
      items.set(id, element);
    }
  }
  return items;
};

/** 要素の種類のセレクター（タグ名・最初の class・種類を分ける属性） */
const partOf = (element: FocusableElement): string => {
  const [name] = element.classList;
  const attributes = ["data-band", "data-dir", "data-id"].flatMap(
    (attribute) => {
      const value = element.getAttribute(attribute);
      return value === null ? [] : [`[${attribute}="${CSS.escape(value)}"]`];
    },
  );
  return [
    element.localName,
    ...(name === undefined ? [] : [`.${CSS.escape(name)}`]),
    ...attributes,
  ].join("");
};

/** もの自身と中の要素のうち、セレクターに該当する要素 */
const partsIn = ({
  item,
  part,
}: {
  item: FocusableElement | undefined;
  part: string;
}): FocusableElement[] =>
  item
    ? [
        ...(item.matches(part) ? [item] : []),
        ...item.querySelectorAll<FocusableElement>(part),
      ]
    : [];

/** 図の枠の要素か、全画面のモーダルの中の要素か */
const isInFrame = ({
  root,
  element,
}: {
  root: HTMLElement;
  element: FocusableElement;
}): boolean => {
  const dialog = element.closest("dialog");
  return (
    (dialog !== null && root.contains(dialog)) ||
    element.matches(VIEWPORT) ||
    element.closest(FRAME) !== null
  );
};

/** フォーカスを持つ要素が属するノード・線・グループか、図の枠の要素の場所を記録する（描いた図の操作を解除する前に呼ぶ） */
export const captureMapFocus = (
  root: HTMLElement,
): MapFocusRecord | undefined => {
  const element = focusedElementIn(root);
  if (!element) {
    return undefined;
  }
  const record = isInFrame({ root, element })
    ? captureDiagramFocus(root)
    : undefined;
  if (record) {
    return { order: [], place: { kind: "diagram", record } };
  }
  const part = partOf(element);
  for (const kind of ITEM_KINDS) {
    const item = element.closest<FocusableElement>(ITEMS[kind]);
    const id = item?.dataset[kind];
    if (item && id !== undefined) {
      const order = [...drawnItems({ root, kind }).keys()];
      const index = partsIn({ item, part }).indexOf(element);
      return {
        order,
        place: kind === "wire" ? { kind, id } : { kind, id, part, index },
      };
    }
  }
  return { order: [], place: { kind: "other", part } };
};

/** 記録したものの 1 つの候補の中で、フォーカスを受ける要素 */
const targetsIn = ({
  item,
  place,
}: {
  item: FocusableElement | undefined;
  place: Extract<MapFocusPlace, { id: string }>;
}): Array<FocusableElement | undefined> => {
  if (place.kind === "wire") {
    return partsIn({ item, part: "[tabindex]" });
  }
  const target = partsIn({ item, part: place.part })[place.index];
  return place.kind === "node"
    ? [target, partsIn({ item, part: NODE_HIT })[0]]
    : [target];
};

/** ノード・線・グループを戻す候補（同じもの・次・前の近い順と、描いた先頭のもの） */
const itemTargets = ({
  root,
  record: { order },
  place,
  locate,
}: {
  root: HTMLElement;
  record: MapFocusRecord;
  place: Extract<MapFocusPlace, { id: string }>;
  locate: LocateMapItem | undefined;
}): Array<FocusableElement | null | undefined> => {
  const drawn = drawnItems({ root, kind: place.kind });
  if (place.kind !== "wire" && !drawn.has(place.id)) {
    const location = locate?.(place.id);
    if (location?.kind === "inside") {
      return [
        root.querySelector<HTMLElement>(
          `.map-closed-group[data-group="${CSS.escape(location.group)}"] .map-group-title`,
        ),
      ];
    }
    if (location?.kind === "outside") {
      return [];
    }
  }
  const nearest = nearestKeys({
    key: place.id,
    before: order,
    after: [...drawn.keys()],
  });
  return [...nearest, ...[...drawn.keys()].slice(0, 1)].flatMap((id) =>
    targetsIn({ item: drawn.get(id), place }),
  );
};

/** 同じもの、次、前、先頭の順に、フォーカスを受ける最初の要素へ移し、無ければ図を表示する枠へ移す */
export const restoreMapFocus = ({
  root,
  record,
  locate,
}: {
  root: HTMLElement;
  record: MapFocusRecord;
  /** 構成図の上に描く種類の図の、ノードとグループの場所を返却する関数 */
  locate?: LocateMapItem | undefined;
}): void => {
  const { place } = record;
  if (place.kind === "diagram") {
    restoreDiagramFocus({ root, record: place.record });
    return;
  }
  focusFirst([
    ...(place.kind === "other"
      ? [root.querySelector<HTMLElement>(place.part)]
      : itemTargets({ root, record, place, locate })),
    root.querySelector<HTMLElement>(VIEWPORT),
  ]);
};
