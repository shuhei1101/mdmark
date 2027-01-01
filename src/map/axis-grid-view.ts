import type { ResolvedConfig } from "../config.ts";
import { attachDiagramSteps } from "../diagram/diagram.interact.ts";
import { renderDiagramFrame } from "../diagram/diagram.part.ts";
import { mermaidKindName } from "../mermaid-source.ts";
import { toSingleLineLabel } from "../shared/label-lines.logic.ts";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { oneOf } from "../shared/narrow.logic.ts";
import { zoomControlOf } from "../shared/zoom.interact.ts";
import { linkAnnotationOwners, readMapAnnotations } from "./annotations.ts";
import {
  AXIS_GRID_KIND_NAMES,
  type AxisGrid,
  type AxisGridItem,
  type AxisGridKind,
  type AxisGridSelection,
  axisGridItemOf,
  gitBranchCommits,
  parseAxisGrid,
} from "./axis-grid.ts";
import { type AxisGridLayout, layoutAxisGrid } from "./axis-grid-layout.ts";
import {
  attachBand,
  type BandHandle,
  type BandStep,
  createFollow,
} from "./band.ts";
import { BLOCK_LABEL } from "./block-labels.ts";
import { type MapData, noteTexts, parseMapData } from "./data.ts";
import {
  documentFontsReady,
  drawnTextLines,
  prefersReducedMotion,
  replaceTips,
  resizeObserverOf,
  termsOf,
} from "./flow-view.ts";
import {
  type AxisGridText,
  type MapBandUnit,
  renderMapAxisGrid,
  renderMapAxisGridLegend,
} from "./map.part.ts";
import type { MapArgs } from "./spec.ts";
import {
  applyMapSpec,
  emptyMapState,
  type MapSpec,
  type MapState,
  mapHeightRecord,
  mapStatesOr,
  readMapState,
  writeMapState,
} from "./state.ts";
import { type TextMeasurer, textMeasurerOf } from "./text-measurer.ts";
import { measureWrappedLines } from "./wrapped-lines.ts";

/** `attachMapAxisGrid` の戻り値 */
export type MapAxisGridHandle = {
  /** 時計と操作を外す */
  destroy: () => void;
};

/** 再生で進める単位（ブロック図は再生しない） */
const PLAYBACK_UNITS: Partial<Record<AxisGridKind, MapBandUnit>> = {
  gantt: "task",
  timeline: "period",
  gitGraph: "commit",
  journey: "task",
};

/** 補足とマーカーの引数のキーを、項目か section の `stateKey` にする（同じ文字の 2 つ以上・ブランチ・無いキーは undefined） */
const stateKeyOf = ({
  grid,
  key,
}: {
  grid: AxisGrid;
  key: string;
}): string | undefined => {
  const found = axisGridItemOf({ grid, key });
  if (found.kind === "item") return found.item.stateKey;
  if (found.kind === "section") return found.section.stateKey;
  return undefined;
};

/** キーごとの値を、`stateKey` ごとの値にする（適用しないキーは捨てる） */
const byStateKey = <T>({
  grid,
  values,
}: {
  grid: AxisGrid;
  values: Record<string, T>;
}): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const stateKey = stateKeyOf({ grid, key });
      return stateKey === undefined ? [] : [[stateKey, value]];
    }),
  );

/** 補足のキーが指す、図に描くブランチの名前（commit と同じ文字のキー・commit を持たないブランチ・ほかのキーは undefined） */
const branchNameOf = ({
  grid,
  key,
}: {
  grid: AxisGrid;
  key: string;
}): string | undefined => {
  const found = axisGridItemOf({ grid, key });
  return found.kind === "branch" &&
    gitBranchCommits({ grid, branch: found.branch }).length > 0
    ? found.branch
    : undefined;
};

/** キーごとの値を、ブランチ名ごとの値にする（図に描くブランチを指さないキーは捨てる） */
const byBranch = <T>({
  grid,
  values,
}: {
  grid: AxisGrid;
  values: Record<string, T>;
}): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => branchNameOf({ grid, key }) !== undefined,
    ),
  );

/** `YYYY-MM-DD` を `MM/DD` にする */
const monthDay = (text: string): string =>
  `${text.slice(5, 7)}/${text.slice(8, 10)}`;

/** ガントチャートのタスクの開始日と、含む最後の日 */
const ganttDates = (item: AxisGridItem): string => {
  if (item.detail.kind !== "gantt") return "";
  const end = new Date(`${item.detail.end}T00:00:00Z`);
  const last = new Date(Math.max(end.getTime() - 86_400_000, 0));
  const lastText =
    item.detail.end === item.detail.start
      ? item.detail.start
      : last.toISOString().slice(0, 10);
  return `${monthDay(item.detail.start)} 〜 ${monthDay(lastText)}`;
};

/** 説明の後ろに足す、種類ごとの値（ガントチャートは開始日と終了日、ジャーニーは点数） */
const noteSuffix = (item: AxisGridItem): string => {
  if (item.detail.kind === "gantt") return ganttDates(item);
  if (item.detail.kind === "journey")
    return `点数 ${String(item.detail.score)}`;
  return "";
};

/** 項目の説明（説明を持つ項目だけ。種類ごとの値を後ろに足す） */
const notesOf = ({
  grid,
  data,
}: {
  grid: AxisGrid;
  data: MapData;
}): Record<string, string> => {
  const texts = noteTexts(byStateKey({ grid, values: data.notes }));
  return Object.fromEntries(
    Object.entries(texts).map(([key, text]) => {
      const item = grid.items.find((entry) => entry.stateKey === key);
      const suffix = item === undefined ? "" : noteSuffix(item);
      return [key, suffix === "" ? text : `${text}\n${suffix}`];
    }),
  );
};

/** 補足の `layout` の色を持つキーごとの、色の名前 */
const colorsOf = (layout: MapData["layout"]): Record<string, string> =>
  Object.fromEntries(
    Object.entries(layout).flatMap(([key, entry]) =>
      entry.color === undefined ? [] : [[key, entry.color]],
    ),
  );

/** 補足の `layout` のうち、適用する色と閉じた状態（Git グラフは閉じた状態を適用しない） */
const layoutOf = ({ grid, data }: { grid: AxisGrid; data: MapData }) => {
  const layout = byStateKey({ grid, values: data.layout });
  const collapsed =
    grid.kind === "gitGraph"
      ? []
      : Object.entries(layout).flatMap(([key, entry]) =>
          entry.collapsed === true ? [key] : [],
        );
  return {
    colors: colorsOf(layout),
    branchColors: colorsOf(byBranch({ grid, values: data.layout })),
    collapsed,
  };
};

/** 説明か注記を持つブランチの、名前ごとの説明と注記 */
const branchNotesOf = ({
  range,
  grid,
  data,
}: {
  range: HTMLElement;
  grid: AxisGrid;
  data: MapData;
}) => {
  const values = byBranch({ grid, values: data.notes });
  const texts = noteTexts(values);
  const annotations = readMapAnnotations({ range, notes: values });
  return Object.fromEntries(
    Object.keys(values).map((branch) => [
      branch,
      { note: texts[branch], annotations: annotations[branch] ?? [] },
    ]),
  );
};

/** 状態の `selected` の 1 件目（`{kind}:{key}`）を、選んだものにする */
const selectionOf = (state: MapState): AxisGridSelection | undefined => {
  const [first] = state.selected;
  const match = /^(item|branch|actor):(.*)$/s.exec(first ?? "");
  const kind = match?.[1];
  if (!match || !(kind === "item" || kind === "branch" || kind === "actor"))
    return undefined;
  return {
    kind,
    key: match[2] ?? "",
  };
};

/** ブロック図で 2 つ目に選んだもの（`item:{key}`） */
const pairOf = (state: MapState): string | undefined => {
  const second = state.selected[1];
  return second?.startsWith("item:") ? second.slice("item:".length) : undefined;
};

/** 状態に保つ選択の文字 */
const selectionText = (selection: AxisGridSelection): string =>
  `${selection.kind}:${selection.key}`;

/** 状態に保てるキー（項目・section・選択の文字） */
const knownIds = (grid: AxisGrid): Set<string> =>
  new Set([
    ...grid.items.map((item) => item.stateKey),
    ...grid.sections.map((section) => section.stateKey),
    ...grid.items.map((item) => `item:${item.stateKey}`),
    ...grid.sections.map((section) => `item:${section.stateKey}`),
    ...grid.branches.map((branch) => `branch:${branch}`),
    ...grid.actors.map((actor) => `actor:${actor}`),
  ]);

/** 再生の手順の並び（ガントチャートは開始日の順、ほかは記載順） */
const playbackItems = (grid: AxisGrid): AxisGridItem[] => {
  if (grid.kind === "gantt")
    return [...grid.items].sort((...[a, b]) => {
      const start = (item: AxisGridItem) =>
        item.detail.kind === "gantt" ? item.detail.start : "";
      return start(a).localeCompare(start(b)) || a.order - b.order;
    });
  if (grid.kind === "timeline")
    return grid.items.filter((item) => item.shape === "period");
  return grid.items;
};

/** 再生の手順 1 つのタイトルと説明の文 */
const playbackStep = ({
  grid,
  item,
}: {
  grid: AxisGrid;
  item: AxisGridItem;
}): { title: string; text: string } => {
  const detail = item.detail;
  if (detail.kind === "gitGraph")
    return {
      title: `${detail.branch} · ${item.key}`,
      text: toSingleLineLabel(item.label),
    };
  if (detail.kind === "journey")
    return {
      title: item.label,
      text: toSingleLineLabel(
        `点数 ${String(detail.score)}・${detail.actors.join("、")}`,
      ),
    };
  if (detail.kind === "gantt")
    return { title: item.label, text: ganttDates(item) };
  const events = grid.items.filter((entry) => entry.parent === item.order);
  return {
    title: item.label,
    text: toSingleLineLabel(events.map((entry) => entry.label).join("・")),
  };
};

/** 補足の `walkthroughs` があれば案内の手順、無ければ時系列の図の再生の手順 */
const bandStepsOf = ({
  grid,
  data,
  notes,
}: {
  grid: AxisGrid;
  data: MapData;
  notes: Record<string, string>;
}): { mode: "walkthrough" | "playback"; steps: BandStep[] } => {
  if (data.walkthroughs.length > 0)
    return {
      mode: "walkthrough",
      steps: data.walkthroughs.map((step) => ({
        title: step.title ?? "",
        text: step.text,
        nodes: step.nodes.flatMap((key) => {
          const stateKey = stateKeyOf({ grid, key });
          return stateKey === undefined ? [] : [stateKey];
        }),
        branches: step.nodes.filter(
          (key) => branchNameOf({ grid, key }) !== undefined,
        ),
        wires: [],
        enter:
          step.enter === undefined || grid.kind === "gitGraph"
            ? undefined
            : stateKeyOf({ grid, key: step.enter }),
      })),
    };
  if (PLAYBACK_UNITS[grid.kind] === undefined)
    return { mode: "playback", steps: [] };
  return {
    mode: "playback",
    steps: playbackItems(grid).map((item) => {
      const step = playbackStep({ grid, item });
      const note = notes[item.stateKey];
      const text = [step.text, note]
        .filter((part) => part !== undefined && part !== "")
        .join("\n");
      return {
        title: step.title,
        text,
        nodes: [item.stateKey],
        wires: [],
        enter: undefined,
      };
    }),
  };
};

/** 強調する項目のうち閉じた section の中の項目を、その section にする */
const focusKeys = ({
  grid,
  state,
  nodes,
}: {
  grid: AxisGrid;
  state: MapState;
  nodes: string[];
}): string[] =>
  nodes.map((key) => {
    let section = grid.items.find((item) => item.stateKey === key)?.section;
    let target = key;
    while (section !== undefined) {
      if (state.collapsed.includes(section) && section !== state.entered)
        target = section;
      const parent = grid.sections.find(
        (entry) => entry.stateKey === section,
      )?.parent;
      section = parent;
    }
    return target;
  });

/** 長い文字を収めるための、計測と再描画の回数の上限（見出しと項目の行の数とパンくずの範囲・省略した文字・折り返した後の行の数の減少の 3 回に、1 回の余裕を加えた値） */
const TEXT_MEASURE_LIMIT = 4;

/** 描いて測った、長い文字の収め方 */
type TextFit = {
  /** ボタンの下に配置する見出しの、section の `stateKey` ごとの行の数 */
  titleLines: Record<string, 1 | 2>;
  /** 項目の `stateKey` ごとの、描いた文字の行の数（配置に使用した数と違ったもの） */
  itemLines: Record<string, number>;
  /** 省略した文字 */
  truncated: AxisGridText[];
  /** 中へ入ったブロック図の、上端のパンくずの右端と下端（px） */
  trail?: { right: number; bottom: number } | undefined;
};

/** 全ての文字が収まるときの収め方 */
const emptyFit = (): TextFit => ({
  titleLines: {},
  itemLines: {},
  truncated: [],
});

/** 省略する文字の種類 */
const AXIS_TEXT_KINDS: ReadonlyArray<AxisGridText["kind"]> = [
  "branch",
  "tag",
  "frame",
  "collapsed",
];

/** 測る文字の要素と、その種類とキー */
const axisTextsIn = (
  stage: HTMLElement,
): Array<{ element: HTMLElement; text: AxisGridText }> =>
  [...stage.querySelectorAll<HTMLElement>("[data-axis-text]")].flatMap(
    (element) => {
      const { axisText: kind, axisKey: key } = element.dataset;
      return oneOf(AXIS_TEXT_KINDS)(kind) && key !== undefined
        ? [{ element, text: { kind, key } }]
        : [];
    },
  );

/** 見出しの描いた文字から、行の数と省略を決める */
const measureFrameTitle = (
  element: HTMLElement,
): { lines: 1 | 2 | undefined; truncated: boolean } => {
  const head = element.closest<HTMLElement>(".map-axis-frame-head");
  if (head?.classList.contains("is-below") !== true)
    return {
      lines: element.scrollWidth > element.clientWidth ? 2 : undefined,
      truncated: false,
    };
  const lines = drawnTextLines({
    element: head,
    selector: ".map-axis-frame-title",
  });
  return {
    lines: lines === 1 ? 1 : 2,
    truncated: element.scrollHeight > element.clientHeight + 1,
  };
};

/** 中へ入った図の、上端のパンくずの右端と下端（パンくずが無い図は undefined） */
const measureTrail = (stage: HTMLElement): TextFit["trail"] => {
  const trail = stage.querySelector<HTMLElement>(".map-axis-trail");
  if (!trail) return undefined;
  return {
    right: trail.offsetLeft + trail.offsetWidth,
    bottom: trail.offsetTop + trail.offsetHeight,
  };
};

/** 描いた文字から、収め方を決める */
const measureFit = ({
  stage,
  wraps,
  previous,
}: {
  stage: HTMLElement;
  /** 今の配置に使用した収め方 */
  previous: TextFit;
  /** 収まらない見出しをボタンの下に配置する図か（ガントチャートの見出しは 1 行のまま） */
  wraps: boolean;
}): TextFit => {
  const fit = { ...emptyFit(), trail: measureTrail(stage) };
  Object.assign(fit.itemLines, previous.itemLines);
  for (const { key, used, drawn } of measureWrappedLines({ stage, known: {} }))
    if (used !== drawn) fit.itemLines[key] = drawn;
  for (const { element, text } of axisTextsIn(stage)) {
    if (text.kind !== "frame" || !wraps) {
      if (element.scrollWidth > element.clientWidth) fit.truncated.push(text);
      continue;
    }
    const { lines, truncated } = measureFrameTitle(element);
    if (lines !== undefined) fit.titleLines[text.key] = lines;
    if (truncated) fit.truncated.push(text);
  }
  return fit;
};

/** 測る文字の範囲の、図の倍率を除いた幅と高さの並び。書体が変わったかを見分けるために比べる */
const textSizesIn = (stage: HTMLElement): string => {
  const scale = stage.getBoundingClientRect().width / stage.offsetWidth;
  return [
    ...stage.querySelectorAll<HTMLElement>("[data-axis-text], [data-wrap-key]"),
  ]
    .map((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { width, height } = range.getBoundingClientRect();
      return [width, height]
        .map((value) => (value / scale).toFixed(1))
        .join("x");
    })
    .join(" ");
};

/** 押したボタンか項目の押せる要素か省略した文字を、描き直した後に探し直すセレクタ */
const focusSelectorOf = (element: Element | null): string | undefined => {
  if (!(element instanceof HTMLElement)) return undefined;
  for (const name of [
    "mapSectionToggle",
    "mapSectionEnter",
    "mapBranch",
    "mapActor",
    "mapSectionSelect",
    "tool",
  ] as const) {
    const value = element.dataset[name];
    if (value === undefined) continue;
    const attribute = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    return `[data-${attribute}="${CSS.escape(value)}"]`;
  }
  const { axisText, axisKey } = element.dataset;
  if (axisText !== undefined && axisKey !== undefined)
    return `[data-axis-text="${CSS.escape(axisText)}"][data-axis-key="${CSS.escape(axisKey)}"]`;
  return infoSelectorOf(element) ?? itemHitSelectorOf(element);
};

/** 説明のマーカーを探し直すセレクタ（ほかの要素は undefined） */
const infoSelectorOf = (element: HTMLElement): string | undefined => {
  const { tipOwner } = element.dataset;
  return element.matches(".mdmark-diagram-info") && tipOwner !== undefined
    ? `.mdmark-diagram-info[data-tip-owner="${CSS.escape(tipOwner)}"]`
    : undefined;
};

/** 項目の押せる要素を探し直すセレクタ（ほかの要素は undefined） */
const itemHitSelectorOf = (element: HTMLElement): string | undefined => {
  const item = element.closest<HTMLElement>(".map-axis-item");
  if (!element.matches(".mdmark-diagram-node-hit") || !item) return undefined;
  return `.map-axis-item[data-node="${CSS.escape(item.dataset["node"] ?? "")}"] > .mdmark-diagram-node-hit`;
};

/** ツールのボタン */
const toolsOf = ({ grid, state }: { grid: AxisGrid; state: MapState }) => [
  ...(grid.sections.length === 0
    ? []
    : [
        {
          name: "back",
          label: "外へ戻る",
          disabled: state.entered === undefined,
        },
        { name: "expandAll", label: "全て開く" },
        { name: "collapseAll", label: "全て閉じる" },
      ]),
  {
    name: "reset",
    label: "配置と選択を元に戻す",
    disabled: state.selected.length === 0,
  },
];

/** 端末の今日の日付（`YYYY-MM-DD`） */
const localToday = (): string => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** 範囲から読んだ値 */
type ViewSource = {
  grid: AxisGrid;
  colors: Record<string, string>;
  branchColors: Record<string, string>;
  notes: Record<string, string>;
  branches: ReturnType<typeof branchNotesOf>;
  annotations: ReturnType<typeof readMapAnnotations>;
  frameId: string;
  terms: Record<string, string> | undefined;
  hints: boolean;
  today: string;
  /** ブロック図の線のラベルの幅の計測（ほかの種類の図は undefined） */
  labels: TextMeasurer | undefined;
};

/** 状態の配置 */
const placeOf = ({
  source,
  state,
  fit,
}: {
  source: ViewSource;
  state: MapState;
  fit: TextFit;
}): AxisGridLayout =>
  layoutAxisGrid({
    grid: source.grid,
    entered: state.entered,
    collapsed: new Set(state.collapsed),
    today: source.today,
    selected: selectionOf(state),
    titleLines: fit.titleLines,
    itemLines: fit.itemLines,
    branchColors: source.branchColors,
    measureLabel: source.labels?.measureText,
    trail: fit.trail,
  });

/** 案内か再生で強調する項目とブランチ名 */
type StepFocus = { nodes: string[]; branches: string[] };

/** 部品の HTML */
const renderOf = ({
  source,
  view,
}: {
  source: ViewSource;
  view: {
    state: MapState;
    layout: AxisGridLayout;
    focus: StepFocus | undefined;
    fit: TextFit;
  };
}) =>
  renderMapAxisGrid({
    grid: source.grid,
    layout: view.layout,
    filled: new Set(Object.keys(source.colors)),
    colors: source.colors,
    collapsed: view.state.collapsed,
    entered: view.state.entered,
    selected: selectionOf(view.state),
    pair: pairOf(view.state),
    focus: view.focus,
    notes: source.notes,
    branches: source.branches,
    annotations: source.annotations,
    hints: source.hints,
    id: source.frameId,
    terms: source.terms,
    truncated: view.fit.truncated,
  });

/** ジャーニーの人の凡例を、図の枠の凡例の行に入れる */
const fillLegend = ({
  figure,
  source,
  state,
}: {
  figure: HTMLElement;
  source: ViewSource;
  state: MapState;
}): void => {
  const legend = figure.querySelector<HTMLElement>(".mdmark-diagram-legend");
  if (!legend || source.grid.kind !== "journey") return;
  legend.innerHTML = renderMapAxisGridLegend({
    grid: source.grid,
    selected: selectionOf(state),
  });
  legend.hidden = source.grid.actors.length === 0;
};

/** 範囲の図の番号・Mermaid・補足を読む */
const readAxisGridRange = (range: HTMLElement) => {
  const named = range.dataset["mapKind"];
  const kind = oneOf(AXIS_GRID_KIND_NAMES)(named) ? named : "gantt";
  return {
    index: Number(range.dataset["map"] ?? "1"),
    // 範囲の外の図は front matter を除いた本文のため、範囲の `data-map-main-branch` を最初のブランチの名前にする
    grid: parseAxisGrid({
      kind,
      source: range.querySelector("code")?.textContent ?? "",
      mainBranchName: range.dataset["mapMainBranch"],
    }),
    data: parseMapData(
      range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
    ).data,
  };
};

/** 1 つ外の入れ子（無ければ全体） */
const outerOf = ({
  grid,
  entered,
}: {
  grid: AxisGrid;
  entered: string;
}): string | undefined =>
  grid.sections.find((section) => section.stateKey === entered)?.parent;

/** `gantt`・`timeline`・`gitGraph`・`journey`・`block-beta` を読み取って軸と格子の配置で描き、開閉・中へ入る・選択・案内と再生と、状態の保存・ツールチップ・拡大と縮小を付ける処理を、書き込みと読み取りの工程に区切って返却する */
export const attachMapAxisGrid = function* ({
  range,
  config,
  options,
}: {
  range: HTMLElement;
  config: ResolvedConfig;
  options: {
    args: MapArgs;
    today?: () => string;
    /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
    states?: Map<string, Partial<MapState>>;
  };
}): LayoutSteps<MapAxisGridHandle> {
  const { args } = options;
  const states = mapStatesOr(options.states);
  const { index, grid, data } = readAxisGridRange(range);
  const layout = layoutOf({ grid, data });
  const notes = notesOf({ grid, data });
  yield "read";
  const labels =
    grid.kind === "block"
      ? textMeasurerOf({
          range,
          text: { size: BLOCK_LABEL.size, weight: 400 },
        })
      : undefined;
  yield "write";
  const source: ViewSource = {
    grid,
    colors: layout.colors,
    branchColors: layout.branchColors,
    notes,
    branches: branchNotesOf({ range, grid, data }),
    annotations: readMapAnnotations({
      range,
      notes: byStateKey({ grid, values: data.notes }),
    }),
    frameId: `map-${String(index)}`,
    terms: termsOf(range),
    hints: config.features["hints"] === true,
    today: (options.today ?? localToday)(),
    labels,
  };
  const focusKey =
    args.focus === undefined || grid.kind === "gitGraph"
      ? undefined
      : stateKeyOf({ grid, key: args.focus });
  const spec: MapSpec = {
    focus: focusKey,
    collapsed: layout.collapsed,
  };
  const ids = knownIds(grid);
  applyMapSpec({
    index,
    spec,
    ids,
    urlState: config.map.url_state,
    states,
    history,
    location,
  });
  let state: MapState = {
    ...emptyMapState(),
    ...readMapState({
      index,
      ids,
      urlState: config.map.url_state,
      focus: spec.focus,
      collapsed: spec.collapsed,
      states,
      location,
    }),
  };
  let focus: StepFocus | undefined;
  let fit = emptyFit();
  let placed = placeOf({ source, state, fit });
  const first = renderOf({
    source,
    view: { state, layout: placed, focus, fit },
  });
  range.innerHTML = renderDiagramFrame({
    frame: {
      kind: "map",
      title: args.title ?? grid.title ?? mermaidKindName(grid.firstWord),
      legend: [],
      wide: true,
      exportable: true,
      fitMin: 1,
      tools: toolsOf({ grid, state }),
      id: source.frameId,
    },
    body: {
      html: first.html,
      width: placed.width,
      height: placed.height,
      tips: first.tips,
    },
  });
  linkAnnotationOwners(range);
  const figure = range.querySelector("figure") as HTMLElement;
  const follower = createFollow({
    figure,
    reducedMotion: prefersReducedMotion(),
  });
  const stage = figure.querySelector(".mdmark-diagram-stage") as HTMLElement;
  const sizer = figure.querySelector(".mdmark-diagram-sizer") as HTMLElement;
  const viewport = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-viewport",
  );
  fillLegend({ figure, source, state });
  const detachDiagrams = yield* attachDiagramSteps({
    root: range,
    figure,
    placement: config.tooltips.diagramPlacement,
    heightRecord: mapHeightRecord({ index, states }),
  });
  /** 今の状態で配置して描き直す処理 */
  const drawSteps = function* (): LayoutSteps<void> {
    placed = placeOf({ source, state, fit });
    const part = renderOf({
      source,
      view: {
        state,
        layout: placed,
        fit,
        focus:
          focus === undefined
            ? undefined
            : {
                ...focus,
                nodes: focusKeys({ grid, state, nodes: focus.nodes }),
              },
      },
    });
    stage.innerHTML = part.html;
    const size = { width: placed.width, height: placed.height };
    const zoom = viewport ? zoomControlOf(viewport) : undefined;
    const resized =
      stage.style.width !== `${String(size.width)}px` ||
      stage.style.height !== `${String(size.height)}px`;
    for (const element of zoom ? [stage] : [stage, sizer]) {
      element.style.width = `${String(size.width)}px`;
      element.style.height = `${String(size.height)}px`;
    }
    // 中身の大きさが変わったら、倍率の文字を保って倍率と大きさのノードを合わせる
    if (resized && zoom) yield* zoom.resizeSteps(size);
    replaceTips({ figure, tips: part.tips });
    linkAnnotationOwners(range);
    fillLegend({ figure, source, state });
    for (const item of toolsOf({ grid, state })) {
      const button = figure.querySelector<HTMLButtonElement>(
        `[data-tool="${item.name}"]`,
      );
      if (button) button.disabled = item.disabled === true;
    }
  };
  /** 収め方を測ったときの、中へ入った section と閉じた section（変わったら測り直す） */
  let fitView: string | undefined;
  /** 収め方を測ったときの、文字の範囲の大きさ */
  let textSizes = "";
  const viewKey = () => JSON.stringify([state.entered, state.collapsed]);
  /** 描いた文字を測り、収め方が変われば配置し直して描き直す処理。図の幅が 0 の間は測らない */
  const fitSteps = function* (): LayoutSteps<void> {
    for (let count = 0; count < TEXT_MEASURE_LIMIT; count += 1) {
      yield "read";
      if (stage.offsetWidth === 0) {
        fitView = undefined;
        return;
      }
      fitView = viewKey();
      textSizes = textSizesIn(stage);
      const next = measureFit({
        stage,
        wraps: grid.kind !== "gantt",
        previous: fit,
      });
      if (JSON.stringify(next) === JSON.stringify(fit)) return;
      fit = next;
      yield "write";
      yield* drawSteps();
    }
  };
  /** 描き直し、開閉か中へ入る操作の後は文字の収め方を測り直す処理 */
  const redrawSteps = function* (): LayoutSteps<void> {
    const measured = fitView === viewKey();
    if (!measured) fit = emptyFit();
    yield* drawSteps();
    if (!measured) yield* fitSteps();
  };
  /** 押したボタン（描き直した後にフォーカスを戻す先） */
  let pressed: Element | null = null;
  /** 描き直し、押したボタンか項目か省略した文字へフォーカスを戻す（消えたときは表示する枠へ移す） */
  const refresh = () => {
    const selector = focusSelectorOf(
      pressed ??
        (figure.contains(document.activeElement)
          ? document.activeElement
          : null),
    );
    pressed = null;
    runLayoutSteps([redrawSteps()]);
    if (selector === undefined) return;
    const target =
      figure.querySelector<HTMLElement>(selector) ??
      figure.querySelector<HTMLElement>(".mdmark-diagram-viewport");
    target?.focus();
  };
  const change = (next: MapState) => {
    state = next;
    writeMapState({
      index,
      state,
      spec,
      urlState: config.map.url_state,
      states,
      history,
      location,
    });
    refresh();
  };
  /** 項目・ブランチ・人を選ぶ（選んだものなら選択を解除する） */
  const toggleSelected = (selection: AxisGridSelection) => {
    const text = selectionText(selection);
    change({
      ...state,
      selected: state.selected[0] === text ? [] : [text],
    });
  };
  /** ブロック図の項目と入れ子のブロックを選ぶ（構成図のノードと同じく、選んだものに足し、選んだものをもう一度押すと外す。3 つ目は前の 1 つを外す） */
  const toggleBlockSelected = (key: string) => {
    const text = selectionText({ kind: "item", key });
    const next = state.selected.includes(text)
      ? state.selected.filter((entry) => entry !== text)
      : [
          ...state.selected.filter((entry) => entry.startsWith("item:")),
          text,
        ].slice(-2);
    change({ ...state, selected: next });
  };
  /** 項目を選ぶ（ブロック図は 2 つまで選べる） */
  const selectItem = (key: string) => {
    if (grid.kind === "block") {
      toggleBlockSelected(key);
    } else {
      toggleSelected({ kind: "item", key });
    }
  };
  /** 1 つ外へ戻る */
  const escapeEntered = () => {
    if (state.entered !== undefined)
      change({ ...state, entered: outerOf({ grid, entered: state.entered }) });
  };
  /** Esc: 選んでいれば選択を解除し、選んでいなければ 1 つ外へ戻る */
  const escapeWithKey = () => {
    if (state.selected.length > 0) change({ ...state, selected: [] });
    else escapeEntered();
  };
  const runTool = (name: string | undefined) => {
    if (name === "back") escapeEntered();
    else if (name === "expandAll") change({ ...state, collapsed: [] });
    else if (name === "collapseAll")
      change({
        ...state,
        collapsed: grid.sections
          .map((section) => section.stateKey)
          .filter((key) => key !== state.entered),
      });
    else if (name === "reset") change({ ...state, selected: [] });
  };
  /** section を開閉する */
  const toggleCollapsed = (key: string) => {
    change({
      ...state,
      collapsed: state.collapsed.includes(key)
        ? state.collapsed.filter((item) => item !== key)
        : [...state.collapsed, key],
    });
  };
  /** section の中へ入る */
  const enterSection = (key: string) => {
    change({
      ...state,
      entered: key,
      selected: [],
      collapsed: state.collapsed.filter((item) => item !== key),
    });
  };
  /** ボタンの `data-*` の名前ごとの操作 */
  const controls: Array<[keyof DOMStringMap, (value: string) => void]> = [
    ["mapSectionToggle", toggleCollapsed],
    ["mapSectionEnter", enterSection],
    [
      "mapBranch",
      (key) => {
        toggleSelected({ kind: "branch", key });
      },
    ],
    [
      "mapActor",
      (key) => {
        toggleSelected({ kind: "actor", key });
      },
    ],
    ["mapSectionSelect", toggleBlockSelected],
  ];
  /** 開閉・中へ入る・ブランチ・人・ツールのボタンなら操作し、`true` を返却する */
  const clickControl = (target: Element | undefined): boolean => {
    const button = target?.closest<HTMLButtonElement>("button");
    if (!button) return false;
    for (const [name, run] of controls) {
      const value = button.dataset[name];
      if (value === undefined) continue;
      run(value);
      return true;
    }
    if (button.dataset["tool"] === undefined || button.disabled) return false;
    runTool(button.dataset["tool"]);
    return true;
  };
  /** 押せる要素の項目の `stateKey`（閉じた section の項目は undefined） */
  const hitKey = (target: Element | undefined): string | undefined => {
    if (!target?.matches(".mdmark-diagram-node-hit")) return undefined;
    const item = target.closest<HTMLElement>(".map-axis-item");
    if (!item || item.dataset["shape"] === "collapsed") return undefined;
    return item.dataset["node"];
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    pressed = target?.closest("button") ?? null;
    if (clickControl(target)) return;
    pressed = null;
    const key = hitKey(target);
    if (key !== undefined) selectItem(key);
  };
  /** 省略した文字の全文を出しているか */
  const showsFullText = (): boolean =>
    [...figure.querySelectorAll("[data-tip-full]")].some(
      (owner) =>
        document.getElementById(owner.getAttribute("aria-describedby") ?? "")
          ?.hidden === false,
    );
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (event.key === "Escape") {
      // 全文を出している間の Esc は、図のツールチップの操作が全文だけを閉じる
      if (!showsFullText()) escapeWithKey();
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const key = hitKey(target);
    if (key === undefined) return;
    event.preventDefault();
    selectItem(key);
  };
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKeyDown);

  let band: BandHandle | undefined;
  const plan = bandStepsOf({ grid, data, notes });
  if (plan.steps.length > 0) {
    /** 案内を始めたときの、中へ入っていた section */
    let before: string | undefined;
    let walking = false;
    band = yield* attachBand({
      figure,
      mode: plan.mode,
      unit: PLAYBACK_UNITS[grid.kind],
      steps: plan.steps,
      onStep: ({ step }) => {
        follower.resume();
        follower.reveal([
          ...step.nodes,
          ...(step.branches ?? []).flatMap((branch) =>
            gitBranchCommits({ grid, branch }).map((item) => item.stateKey),
          ),
        ]);
      },
      apply: (step) => {
        if (!walking) before = state.entered;
        walking = step !== undefined;
        focus =
          step === undefined
            ? undefined
            : { nodes: step.nodes, branches: step.branches ?? [] };
        state = {
          ...state,
          entered: step === undefined ? before : (step.enter ?? before),
        };
        refresh();
      },
    });
  }

  yield "write";
  yield* redrawSteps();
  yield "read";
  const fontsReady = documentFontsReady();
  yield "write";
  let destroyed = false;
  /** 収め方を捨てて測り直し、描き直す */
  const refit = () => {
    fitView = undefined;
    refresh();
  };
  // 書体を読み込み終えて文字の大きさが変わったら測り直す
  void fontsReady?.then(() => {
    if (destroyed || fitView === undefined) return;
    const labelsChanged = source.labels?.remeasure() === true;
    if (labelsChanged || textSizesIn(stage) !== textSizes) refit();
  });
  // 幅が 0 の間に描いた図（閉じた折りたたみの中など）は、見えたときに測る
  const observer = resizeObserverOf(() => {
    if (fitView === undefined && stage.offsetWidth > 0) refit();
  });
  observer?.observe(figure);
  return {
    destroy: () => {
      destroyed = true;
      observer?.disconnect();
      band?.destroy();
      follower.destroy();
      detachDiagrams();
      figure.removeEventListener("click", onClick);
      figure.removeEventListener("keydown", onKeyDown);
    },
  };
};
