import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import {
  classPartInputs,
  classToFlowchart,
  MAP_CLASS_KINDS,
  parseClassDiagram,
} from "./class-diagram.ts";
import {
  attachMapFlow,
  type MapFlowHandle,
  neighborKept,
  shortestPathKept,
} from "./flow-view.ts";
import { estimateTextWidth, MAP_LAYOUT, type MeasureText } from "./layout.ts";
import { renderMapClassDiagram } from "./map.part.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";

/** `classDiagram` を構成図の入力にし、構成図と同じ配置と操作に、メンバーの区画・注釈・関係の端の形と多重度・メンバーの開閉を追加する */
export const attachMapClass = ({
  range,
  config,
  options,
}: {
  range: HTMLElement;
  config: ResolvedConfig;
  options: {
    args: MapArgs;
    resolveIdLink?: ResolveIdLink | undefined;
    /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
    states?: Map<string, Partial<MapState>>;
  };
}): LayoutSteps<MapFlowHandle> => {
  const { args, resolveIdLink, states } = options;
  const diagram = parseClassDiagram(
    range.querySelector("code")?.textContent ?? "",
  );
  const chart = classToFlowchart(diagram);
  const classIds = new Set(diagram.classes.map((item) => item.id));
  const relations = chart.edges.filter((edge) => classIds.has(edge.to));
  /** namespace の中のクラスの数 */
  const classesUnder = (space: string): number =>
    diagram.classes.filter((item) => item.namespace === space).length;
  const maxWidth =
    config.map.node_fit === "width"
      ? MAP_LAYOUT.maxWidthWide
      : MAP_LAYOUT.maxWidth;
  /** 最後に配置したときの、補足の layout の幅と名前の幅を測る関数（描くときも同じ幅でメンバーを折り返す。描くのは配置の後なので、初めの値は使わない） */
  let widths: Record<string, number> = {};
  let measureText: MeasureText = estimateTextWidth;
  return attachMapFlow({
    range,
    config,
    options: {
      args,
      resolveIdLink,
      ...(states === undefined ? {} : { states }),
      extension: {
        chart,
        kinds: MAP_CLASS_KINDS,
        // ラベルの置き場所は、classPartInputs がクラスの左右に空ける
        labelGap: false,
        overrides: (view) => {
          widths = view.widths;
          measureText = view.measureText;
          return classPartInputs({ diagram, view: { ...view, maxWidth } })
            .overrides;
        },
        collapsibles: [...classIds],
        collapsedTag: (space) => `クラス ${String(classesUnder(space))} 件`,
        render: (flowArgs) => {
          const inputs = classPartInputs({
            diagram,
            view: {
              collapsed: new Set(flowArgs.collapsed),
              widths,
              maxWidth,
              measureText,
            },
          });
          return renderMapClassDiagram({
            ...flowArgs,
            classes: inputs.classes,
            ends: inputs.ends,
          });
        },
        // ノートは選ばない
        selectable: (id) => classIds.has(id),
        selectionOf: (selected) => {
          const picked = [...selected].filter((id) => classIds.has(id));
          if (picked.length === 1)
            return neighborKept({
              edges: relations,
              id: defined(picked[0]) satisfies string,
            });
          if (picked.length !== 2) return undefined;
          return shortestPathKept({
            edges: relations,
            ends: [
              defined(picked[0]) satisfies string,
              defined(picked[1]) satisfies string,
            ],
          });
        },
      },
    },
  });
};
