import {
  type FocusableElement,
  focusedElementIn,
  focusFirst,
} from "../shared/focus-target.interact.ts";
import { nearestKeys } from "../shared/focus-target.logic.ts";

/** 図の中でフォーカスを持つ要素の場所 */
export type DiagramFocusRecord =
  /** グラフの項目（系列の番号と、同じ系列の項目の中の順番） */
  | { kind: "item"; series: number; item: number }
  /** 図の枠とスライダーの要素（描き直した後に同じ役割の要素を探すセレクター） */
  | { kind: "control"; selector: string };

/** 図を表示する枠 */
const VIEWPORT = ".mdmark-diagram-viewport";

/** グラフの項目 */
const CHART_ITEM = '[data-tip-owner^="item:"]';

/** 図の枠とスライダーの、要素のある場所と、描き直した後に探すセレクター */
const CONTROLS = [
  {
    area: '.mdmark-param input[type="range"]',
    selector: '.mdmark-param input[type="range"]',
  },
  {
    area: ".mdmark-param-copy, .mdmark-param-fallback",
    selector: ".mdmark-param-copy",
  },
  { area: ".mdmark-diagram-resize", selector: ".mdmark-diagram-resize" },
  { area: ".mdmark-diagram-export", selector: '[data-tool="export"]' },
];

/** 系列のグラフの項目（文書の順） */
const chartItemsOf = ({
  root,
  series,
}: {
  root: HTMLElement;
  series: string;
}): SVGElement[] => [
  ...root.querySelectorAll<SVGElement>(
    `[data-series="${CSS.escape(series)}"] ${CHART_ITEM}`,
  ),
];

/** 図の枠とスライダーの要素の、描き直した後に探すセレクター */
const controlSelectorOf = (element: FocusableElement): string => {
  const tool = element.closest<HTMLElement>("[data-tool]")?.dataset["tool"];
  return tool === undefined
    ? (CONTROLS.find(({ area }) => element.closest(area))?.selector ?? VIEWPORT)
    : `[data-tool="${CSS.escape(tool)}"]`;
};

/** グラフの項目か、図の枠とスライダーの要素のうち、フォーカスを持つ要素の場所を記録する（図の枠の操作を解除する前に呼ぶ） */
export const captureDiagramFocus = (
  root: HTMLElement,
): DiagramFocusRecord | undefined => {
  const element = focusedElementIn(root);
  if (!element) {
    return undefined;
  }
  const dialog = element.closest("dialog");
  if (dialog && root.contains(dialog)) {
    return { kind: "control", selector: '[data-tool="fullscreen"]' };
  }
  const item = element.closest<SVGElement>(CHART_ITEM);
  const series = item?.closest<SVGElement>("[data-series]")?.dataset["series"];
  return item && series !== undefined
    ? {
        kind: "item",
        series: Number(series),
        item: chartItemsOf({ root, series }).indexOf(item),
      }
    : { kind: "control", selector: controlSelectorOf(element) };
};

/** 記録した項目を戻す候補（系列の近い順に、同じ順番の項目か、その系列の最後の項目） */
const chartItemTargets = ({
  root,
  record,
}: {
  root: HTMLElement;
  record: Extract<DiagramFocusRecord, { kind: "item" }>;
}): Array<SVGElement | undefined> => {
  const drawn = new Set(
    [...root.querySelectorAll<SVGElement>(CHART_ITEM)].map((item) =>
      Number(item.closest<SVGElement>("[data-series]")?.dataset["series"]),
    ),
  );
  const before = [...new Set([...drawn, record.series])].sort(
    (...[a, b]) => a - b,
  );
  return nearestKeys({
    key: String(record.series),
    before: before.map(String),
    after: [...drawn].map(String),
  }).map((series) => {
    const items = chartItemsOf({ root, series });
    return items[record.item] ?? items.at(-1);
  });
};

/** 記録した図の枠とスライダーの要素を戻す候補（図のパネルのボタンは、隠れている場合のためにパネルを開くボタンを加える） */
const controlTargets = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): Array<HTMLElement | null> => {
  const target = root.querySelector<HTMLElement>(selector);
  return target?.closest(".mdmark-diagram-tools")
    ? [target, root.querySelector<HTMLElement>('[data-tool="more"]')]
    : [target];
};

/** 記録に対応する項目か要素、パネルを開くボタン、図を表示する枠の順に、フォーカスを受ける最初の要素へ移す */
export const restoreDiagramFocus = ({
  root,
  record,
}: {
  root: HTMLElement;
  record: DiagramFocusRecord;
}): void => {
  focusFirst([
    ...(record.kind === "item"
      ? chartItemTargets({ root, record })
      : controlTargets({ root, selector: record.selector })),
    root.querySelector<HTMLElement>(VIEWPORT),
  ]);
};
