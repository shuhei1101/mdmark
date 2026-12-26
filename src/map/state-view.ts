import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import { type MapStep, parseMapData } from "./data.ts";
import { attachMapFlow, type MapFlowHandle } from "./flow-view.ts";
import {
  DEFAULT_MAP_ID,
  type MapFlowArgs,
  mapStateLoopDim,
  renderMapStateDiagram,
  renderMapStateLoops,
} from "./map.part.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";
import {
  parseStateDiagram,
  statePartInputs,
  stateToFlowchart,
} from "./state-diagram.ts";

/** 開始・終了の、読み上げる名前 */
const POINT_NAMES = { start: "開始", end: "終了" } as const;

/** `stateDiagram-v2`・`stateDiagram` を構成図の入力にし、構成図と同じ配置と操作に、開始・終了・分岐の形状・同じ状態への遷移・注記・遷移の再生を追加する */
export const attachMapState = ({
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
  const diagram = parseStateDiagram(
    range.querySelector("code")?.textContent ?? "",
  );
  const { data } = parseMapData(
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
  );
  const { chart, loops: selfLoops } = stateToFlowchart(diagram);
  const kinds = new Map(
    chart.nodes.map((node) => [node.id, node.classes[0] ?? "state"]),
  );
  const { shapes, loops, overrides } = statePartInputs({
    chart,
    loops: selfLoops,
  });
  const nameOf = (id: string): string => {
    const kind = kinds.get(id);
    if (kind === "start" || kind === "end") return POINT_NAMES[kind];
    return chart.nodes.find((node) => node.id === id)?.label ?? id;
  };
  /** 遷移を記載順に 1 本ずつ進める再生の手順（構成図の線に付け替えた端で強調する） */
  const endsOf = new Map(
    chart.edges.map((edge) => [edge.id, [edge.from, edge.to] as const]),
  );
  const playback: MapStep[] = diagram.transitions.map((transition) => {
    const [from, to] = endsOf.get(transition.id) ?? [
      transition.from,
      transition.to,
    ];
    return {
      title: `${nameOf(transition.from)} → ${nameOf(transition.to)}${transition.label === undefined ? "" : `：${transition.label}`}`,
      text: data.notes[transition.id]?.text ?? "",
      nodes: [from, to],
      edges: [transition.id],
      enter: undefined,
    };
  });
  const walkthroughs = data.walkthroughs.length > 0 ? undefined : playback;
  const composites = new Set(diagram.composites.map((item) => item.id));
  const statesUnder = (composite: string): number =>
    diagram.states.filter((state) => {
      if (state.kind !== "state") return false;
      for (
        let at = state.parent;
        at !== undefined;
        at = diagram.composites.find((item) => item.id === at)?.parent
      )
        if (at === composite) return true;
      return false;
    }).length;
  /** 最後に描いた構成図の部品の引数。描き直す遷移のツールチップの id を、図を描いたときと同じにする */
  let drawn: MapFlowArgs | undefined;
  return attachMapFlow({
    range,
    config,
    options: {
      args,
      resolveIdLink,
      ...(states === undefined ? {} : { states }),
      extension: {
        chart,
        overrides: () => overrides,
        walkthroughs,
        bandMode: walkthroughs === undefined ? "walkthrough" : "playback",
        ...(walkthroughs === undefined
          ? {}
          : { bandUnit: "transition" as const }),
        collapsedTag: (group) =>
          composites.has(group)
            ? `状態 ${String(statesUnder(group))} 件`
            : undefined,
        render: (flowArgs) => {
          drawn = flowArgs;
          return renderMapStateDiagram({ ...flowArgs, shapes, loops });
        },
        selectionOf: (selected) => {
          const picked = [...selected].filter(
            (id) => kinds.get(id) === "state",
          );
          if (picked.length !== 1) return undefined;
          const only: string = defined(picked[0]);
          const near = chart.edges.filter(
            (edge) =>
              !edge.id.startsWith("n") &&
              (edge.from === only || edge.to === only),
          );
          return {
            nodes: new Set([
              only,
              ...near.flatMap((edge) => [edge.from, edge.to]),
            ]),
            wires: new Set(near.map((edge) => edge.id)),
          };
        },
        afterRender: ({ figure, layout, view }) => {
          const old = figure.querySelector(".map-state-loops");
          if (!old || !drawn) return;
          const step =
            view.step === undefined ? undefined : walkthroughs?.[view.step];
          const focus =
            step === undefined ? undefined : new Set(step.edges ?? []);
          old.outerHTML = renderMapStateLoops({
            layout,
            loops,
            active: focus ?? new Set(),
            dim: mapStateLoopDim({ loops, selected: view.selected, focus }),
            id: drawn.id ?? DEFAULT_MAP_ID,
            notes: drawn.notes,
            annotations: drawn.annotations,
            hints: drawn.hints,
          }).html;
        },
      },
    },
  });
};
