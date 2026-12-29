import type { ResolvedConfig } from "../config.ts";
import { DIAGRAM_REDRAW_EVENT } from "../diagram/diagram.interact.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import { parseMapData } from "./data.ts";
import {
  erColumnNotes,
  erFanouts,
  erOverrides,
  erPacketDirection,
  erPartRelations,
  erToFlowchart,
  parseErDiagram,
} from "./er.ts";
import { attachMapFlow, type MapFlowHandle } from "./flow-view.ts";
import {
  type MapErFanout,
  renderMapErDiagram,
  renderMapErFanouts,
  rewireMapEr,
} from "./map.part.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";
import { measureWrappedLines } from "./wrapped-lines.ts";

/** `erDiagram` を構成図の入力にし、構成図と同じ配置と操作に、列の行・関連の端の付け替え・多重度・経路の選択・行が増える関連のマーカーを追加する */
export const attachMapEr = ({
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
  const er = parseErDiagram(range.querySelector("code")?.textContent ?? "");
  const { data } = parseMapData(
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
  );
  const relations = erPartRelations(er);
  const tableNames = new Set(er.tables.map((table) => table.name));
  const tables = er.tables.map((table) => ({
    name: table.name,
    columns: table.columns,
    notes: erColumnNotes({ table, notes: data.notes }),
  }));
  const ends = Object.fromEntries(
    Object.entries(data.layout).flatMap(([id, entry]) =>
      entry.ends === undefined ? [] : [[id, entry.ends]],
    ),
  );
  const chart = erToFlowchart({ er, groups: data.groups });
  const parents = new Map(chart.groups.map(({ id, parent }) => [id, parent]));
  /** グループ（補足の分類と `subgraph`）の中のテーブルの数（入れ子のグループの中を含む） */
  const tablesUnder = (group: string): number =>
    chart.nodes.filter((node) => {
      let at = node.parent;
      while (at !== undefined && at !== group) at = parents.get(at);
      return at === group;
    }).length;
  const frameId = `map-${range.dataset["map"] ?? "1"}`;
  let fanouts: MapErFanout[] = [];
  /** テーブル名ごとの名前の行の高さ（配置するたびに、測った幅で決め直す） */
  let heads: Record<string, number> = {};
  /** テーブル名ごとの、配置に使用した名前の行の数 */
  let nameLines: Record<string, number> = {};
  /** 描いて測った、テーブル名ごとの名前の行の数 */
  let drawnLines: Record<string, number> = {};
  return attachMapFlow({
    range,
    config,
    options: {
      args,
      resolveIdLink,
      ...(states === undefined ? {} : { states }),
      extension: {
        chart,
        overrides: ({ collapsed, measureText }) => {
          const sized = erOverrides({
            er,
            collapsed,
            measureText,
            nameLines: drawnLines,
          });
          heads = sized.heads;
          nameLines = sized.nameLines;
          return sized.overrides;
        },
        measure: (figure) => {
          const measured = measureWrappedLines({
            stage: figure.querySelector<HTMLElement>(
              ".mdmark-diagram-stage",
            ) as HTMLElement,
            known: drawnLines,
          });
          for (const { key, drawn } of measured) drawnLines[key] = drawn;
          return measured.some(({ used, drawn }) => used !== drawn);
        },
        forget: () => {
          drawnLines = {};
        },
        nameRow: (id) => tableNames.has(id),
        collapsibles: [...tableNames],
        collapsedTag: (group) => `テーブル ${String(tablesUnder(group))} 件`,
        packetDirection: (id) => {
          const relation = er.relations.find((one) => one.id === id);
          return relation ? erPacketDirection(relation) : "forward";
        },
        rewire: ({ layout, view }) =>
          rewireMapEr({
            layout,
            tables,
            relations,
            collapsed: view.collapsed,
            heads,
            ends,
          }),
        render: (flowArgs) =>
          renderMapErDiagram({
            ...flowArgs,
            tables,
            relations,
            heads,
            nameLines,
            fanouts: [],
          }),
        selectionOf: (selected) => {
          fanouts = [];
          const picked = [...selected];
          if (picked.length === 1) {
            const only: string = defined(picked[0]);
            const near = er.relations.filter(
              (item) => item.from === only || item.to === only,
            );
            return {
              nodes: new Set([
                only,
                ...near.flatMap((item) => [item.from, item.to]),
              ]),
              wires: new Set(near.map((item) => item.id)),
            };
          }
          if (picked.length !== 2) return undefined;
          const path = erFanouts({
            relations: er.relations,
            a: defined(picked[0]) satisfies string,
            b: defined(picked[1]) satisfies string,
          });
          if (!path) return { nodes: new Set(picked), wires: new Set() };
          fanouts = path.fanouts.map((item) => ({
            wire: item.relation,
            from: item.from,
            to: item.to,
          }));
          return {
            nodes: new Set(path.tables),
            wires: new Set(path.relations),
          };
        },
        afterRender: ({ figure, layout, view }) => {
          const stage = figure.querySelector(".mdmark-diagram-stage");
          const box = figure.querySelector(".mdmark-diagram-box");
          if (!stage || !box) return;
          const old = figure.querySelectorAll(
            `.map-er-fanout, .mdmark-diagram-tip[id^="${frameId}-fanout-tip-"]`,
          );
          for (const element of old) element.remove();
          if (view.selected.size !== 2) fanouts = [];
          const part = renderMapErFanouts({
            layout,
            relations,
            fanouts,
            id: frameId,
          });
          stage.insertAdjacentHTML("beforeend", part.html);
          box.insertAdjacentHTML("beforeend", part.tips);
          // 図のツールチップを、追加・削除したマーカーの説明に付け替える
          if (old.length > 0 || fanouts.length > 0)
            figure.dispatchEvent(new Event(DIAGRAM_REDRAW_EVENT));
        },
      },
    },
  });
};
