import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import { type C4Diagram, c4ToFlowchart, MAP_C4_KINDS, parseC4 } from "./c4.ts";
import { type MapNote, type MapStep, parseMapData } from "./data.ts";
import {
  attachMapFlow,
  type MapFlowHandle,
  neighborKept,
  shortestPathKept,
} from "./flow-view.ts";
import type { Flowchart } from "./flowchart.ts";
import type { MapLayout } from "./layout.ts";
import { renderMapC4Diagram } from "./map.part.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";

/** 再生している関係のために出したラベルと、隠したラベルの印 */
const PLAYING_LABEL = "map-c4-playing-label";
const HIDDEN_BY_PLAYING = "data-c4-hidden-by-playing";

/** `C4Dynamic` の線にした関係を、番号の順に 1 本ずつ進める再生の手順にする */
const relationSteps = ({
  diagram,
  chart,
  notes,
}: {
  diagram: C4Diagram;
  chart: Flowchart;
  notes: Record<string, MapNote>;
}): MapStep[] => {
  const names = new Map<string, string>([
    ...diagram.elements.map((item) => [item.id, item.label] as const),
    ...diagram.boundaries.map((item) => [item.id, item.label] as const),
  ]);
  const drawn = new Set(chart.edges.map((edge) => edge.id));
  return diagram.relations
    .filter((relation) => drawn.has(relation.id))
    .map((relation) => ({
      title: `${String(relation.index ?? "")}: ${names.get(relation.from) ?? relation.from} ${relation.both ? "↔" : "→"} ${names.get(relation.to) ?? relation.to}${relation.label === undefined ? "" : `：${relation.label}`}`,
      text: notes[relation.id]?.text ?? "",
      nodes: [relation.from, relation.to],
      edges: [relation.id],
      enter: undefined,
    }));
};

/** 再生のために出したラベルを外し、隠したラベルを戻す */
const clearPlayingLabel = (figure: HTMLElement) => {
  for (const item of figure.querySelectorAll(`.${PLAYING_LABEL}`))
    item.remove();
  for (const item of figure.querySelectorAll<HTMLElement>(
    `[${HIDDEN_BY_PLAYING}]`,
  )) {
    item.hidden = false;
    item.removeAttribute(HIDDEN_BY_PLAYING);
  }
};

/** 再生している関係を描いた線（閉じた境界への線にまとめた線を含む）。薄くしている間とラベルを描いた線は undefined */
const unlabeledWireOf = ({
  figure,
  layout,
  playing,
}: {
  figure: HTMLElement;
  layout: MapLayout;
  playing: { relation: string; from: string; to: string };
}): SVGPathElement | undefined => {
  const drawn =
    layout.wires.find((wire) => wire.id === playing.relation) ??
    layout.wires.find((wire) =>
      wire.merged?.some(
        (item) => item.from === playing.from && item.to === playing.to,
      ),
    );
  if (drawn === undefined) return undefined;
  const id = CSS.escape(drawn.id);
  const wire = figure.querySelector<SVGPathElement>(
    `.mdmark-diagram-wire[data-wire="${id}"]`,
  );
  if (!wire || wire.classList.contains("map-dim")) return undefined;
  const labeled = figure.querySelector(
    `.mdmark-diagram-label[data-wire="${id}"]`,
  );
  return labeled ? undefined : wire;
};

/** 矩形と重なる薄くしたラベルを隠す */
const hideOverlapped = ({
  figure,
  box,
}: {
  figure: HTMLElement;
  box: DOMRect;
}) => {
  for (const other of figure.querySelectorAll<HTMLElement>(
    ".mdmark-diagram-label.map-dim",
  )) {
    const rect = other.getBoundingClientRect();
    const apart =
      rect.right < box.left ||
      rect.left > box.right ||
      rect.bottom < box.top ||
      rect.top > box.bottom;
    if (apart) continue;
    other.hidden = true;
    other.setAttribute(HIDDEN_BY_PLAYING, "");
  }
};

/** 再生している関係の線のラベルが描かれていなければ、線の中ほどに出し、重なる薄くしたラベルを隠す */
const showPlayingLabel = ({
  figure,
  layout,
  playing,
}: {
  figure: HTMLElement;
  layout: MapLayout;
  playing:
    | { relation: string; from: string; to: string; label: string }
    | undefined;
}) => {
  clearPlayingLabel(figure);
  if (playing === undefined) return;
  const wire = unlabeledWireOf({ figure, layout, playing });
  const stage = figure.querySelector(".mdmark-diagram-stage");
  if (!wire || !stage) return;
  const point = wire.getPointAtLength(wire.getTotalLength() / 2);
  const shown = document.createElement("span");
  shown.className = `mdmark-diagram-label ${PLAYING_LABEL}`;
  shown.dataset["wire"] = wire.getAttribute("data-wire") ?? "";
  shown.textContent = playing.label;
  shown.style.left = `${String(point.x)}px`;
  shown.style.top = `${String(point.y)}px`;
  stage.append(shown);
  hideOverlapped({ figure, box: shown.getBoundingClientRect() });
};

/** C4 の 5 種類の図を構成図の入力にし、構成図と同じ配置と操作に、要素の説明・境界の破線の枠と種類・外部の要素の描き分けと、`C4Dynamic` の関係の再生を追加する */
export const attachMapC4 = ({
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
  const diagram = parseC4(range.querySelector("code")?.textContent ?? "");
  const { chart, overrides, reversed, kinds } = c4ToFlowchart(diagram);
  const { data } = parseMapData(
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
  );
  const playback =
    diagram.kind === "C4Dynamic" && data.walkthroughs.length === 0
      ? relationSteps({ diagram, chart, notes: data.notes })
      : undefined;
  const externals = diagram.elements
    .filter((element) => element.external)
    .map((element) => element.id);
  const descriptions = Object.fromEntries(
    diagram.elements.map((element) => [element.id, element.description ?? ""]),
  );
  const boundaries = Object.fromEntries(
    diagram.boundaries.map((boundary) => [boundary.id, boundary.kind]),
  );
  /** 境界の中の要素の数（入れ子の境界の中を含む） */
  const elementsUnder = (boundary: string): number =>
    diagram.elements.filter((element) => {
      for (
        let at = element.parent;
        at !== undefined;
        at = diagram.boundaries.find((item) => item.id === at)?.parent
      )
        if (at === boundary) return true;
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
        kinds: { ...MAP_C4_KINDS, ...kinds },
        title: diagram.title,
        overrides: () => overrides,
        collapsedTag: (boundary) =>
          `要素 ${String(elementsUnder(boundary))} 件`,
        ...(playback === undefined
          ? {}
          : {
              walkthroughs: playback,
              bandMode: "playback" as const,
              bandUnit: "relation" as const,
              afterRender: ({ figure, layout, view }) => {
                const step =
                  view.step === undefined ? undefined : playback[view.step];
                const edge = chart.edges.find(
                  (item) => item.id === step?.edges?.[0],
                );
                showPlayingLabel({
                  figure,
                  layout,
                  playing:
                    edge === undefined
                      ? undefined
                      : {
                          relation: edge.id,
                          from: edge.from,
                          to: edge.to,
                          label: edge.label ?? "",
                        },
                });
              },
            }),
        render: (flowArgs) =>
          renderMapC4Diagram({
            ...flowArgs,
            descriptions,
            boundaries,
            externals,
            reversed,
          }),
        selectionOf: (selected) => {
          const picked = [...selected];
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
