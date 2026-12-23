import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import { architectureToFlowchart, parseArchitecture } from "./architecture.ts";
import { parseMapData } from "./data.ts";
import {
  attachMapFlow,
  type MapFlowHandle,
  neighborKept,
  shortestPathKept,
} from "./flow-view.ts";
import { lucideIconOf } from "./icon-names.ts";
import { renderMapArchitecture, rewireMapArchitecture } from "./map.part.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";

/** `architecture-beta` を構成図の入力にし、構成図と同じ配置と操作に、アイコン・junction の点・辺の指定どおりの線を追加する */
export const attachMapArchitecture = ({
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
  const diagram = parseArchitecture(
    range.querySelector("code")?.textContent ?? "",
  );
  const { data } = parseMapData(
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
  );
  const { chart, overrides, kinds } = architectureToFlowchart(diagram);
  const ends = Object.fromEntries(
    Object.entries(data.layout).flatMap(([id, entry]) =>
      entry.ends === undefined ? [] : [[id, entry.ends]],
    ),
  );
  const junctions = diagram.services
    .filter((service) => service.junction)
    .map((service) => service.id);
  const services = new Set(
    diagram.services
      .filter((service) => !service.junction)
      .map((service) => service.id),
  );
  const groupIcons = Object.fromEntries(
    diagram.groups.flatMap((group) =>
      group.icon === undefined
        ? []
        : [[group.id, lucideIconOf({ name: group.icon }).icon]],
    ),
  );
  /** 構成図の線の向きで見た矢じり（線の元と先を入れ替えた線は、始点と終点を入れ替える） */
  const heads = Object.fromEntries(
    diagram.edges.map((edge) => {
      const swapped =
        chart.edges.find((item) => item.id === edge.id)?.from !== edge.from;
      const head =
        swapped && edge.head === "end"
          ? "start"
          : swapped && edge.head === "start"
            ? "end"
            : edge.head;
      return [edge.id, head];
    }),
  );
  /** group の中の service の数（入れ子の group の中を含む） */
  const servicesUnder = (group: string): number =>
    diagram.services.filter((service) => {
      if (service.junction) return false;
      for (
        let at = service.parent;
        at !== undefined;
        at = diagram.groups.find((item) => item.id === at)?.parent
      )
        if (at === group) return true;
      return false;
    }).length;
  return attachMapFlow({
    range,
    config,
    options: {
      args,
      resolveIdLink,
      ...(states === undefined ? {} : { states }),
      extension: {
        chart,
        kinds,
        overrides: () => overrides,
        collapsedTag: (group) => `service ${String(servicesUnder(group))} 件`,
        rewire: ({ layout, view }) =>
          rewireMapArchitecture({
            layout,
            edges: diagram.edges,
            collapsed: view.collapsed,
            ends,
          }),
        render: (flowArgs) =>
          renderMapArchitecture({ ...flowArgs, groupIcons, junctions, heads }),
        // junction は選ばない
        selectable: (id) => services.has(id),
        selectionOf: (selected) => {
          const picked = [...selected].filter((id) => services.has(id));
          if (picked.length === 1)
            return neighborKept({
              edges: chart.edges,
              id: defined(picked[0]) satisfies string,
            });
          if (picked.length !== 2) return undefined;
          return shortestPathKept({
            edges: chart.edges,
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
