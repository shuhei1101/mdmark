import type { ResolvedConfig } from "../config.ts";
import { attachDiagramSteps } from "../diagram/diagram.interact.ts";
import { renderDiagramFrame } from "../diagram/diagram.part.ts";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { markDefaults } from "../syntax-definitions.ts";
import {
  linkAnnotationOwners,
  type MapAnnotation,
  readMapAnnotations,
} from "./annotations.ts";
import {
  attachBand,
  type BandHandle,
  type BandStep,
  createFollow,
} from "./band.ts";
import { type MapData, noteTexts, parseMapData } from "./data.ts";
import { prefersReducedMotion, replaceTips, termsOf } from "./flow-view.ts";
import { renderMapMindmap } from "./map.part.ts";
import { type Mindmap, mindmapItemOf, parseMindmap } from "./mindmap.ts";
import { layoutMindmap, type MindmapLayout } from "./mindmap-layout.ts";
import type { MapArgs, MapMindmapArrange } from "./spec.ts";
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

/** 押した要素で項目を選ぶか: 押せる要素か、名前の文字（ドラッグで文字を選んだときは選ばない） */
const selectsItem = (target: Element): boolean => {
  if (target.matches(".mdmark-diagram-node-hit")) return true;
  if (!target.closest(".map-mindmap-item .mdmark-diagram-node-name"))
    return false;
  return String(getSelection() ?? "") === "";
};

/** `attachMapMindmap` の戻り値 */
export type MapMindmapHandle = {
  /** 時計と操作を外す */
  destroy: () => void;
};

/** 項目の大きさ */
type Size = { width: number; height: number };

/** 補足とマーカーの引数のキーを、項目の `stateKey` にする（同じ文字の 2 つ以上の項目と無い項目は undefined） */
const stateKeyOf = ({
  mindmap,
  key,
}: {
  mindmap: Mindmap;
  key: string;
}): string | undefined => {
  const found = mindmapItemOf({ mindmap, key });
  return found.kind === "found" ? found.item.stateKey : undefined;
};

/** キーごとの値を、`stateKey` ごとの値にする（適用しないキーは捨てる） */
const byStateKey = <T>({
  mindmap,
  values,
}: {
  mindmap: Mindmap;
  values: Record<string, T>;
}): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const stateKey = stateKeyOf({ mindmap, key });
      return stateKey === undefined ? [] : [[stateKey, value]];
    }),
  );

/** 補足の `layout` のうち、マインドマップに適用する色と閉じた状態 */
const layoutOf = ({ mindmap, data }: { mindmap: Mindmap; data: MapData }) => {
  const layout = byStateKey({ mindmap, values: data.layout });
  const colors = Object.fromEntries(
    Object.entries(layout).flatMap(([key, entry]) =>
      entry.color === undefined ? [] : [[key, entry.color]],
    ),
  );
  const collapsed = Object.entries(layout).flatMap(([key, entry]) =>
    entry.collapsed === true ? [key] : [],
  );
  return { colors, collapsed };
};

/** 案内の手順（強調する項目を `stateKey` にする。`enter` は使用しない） */
const bandStepsOf = ({
  mindmap,
  data,
}: {
  mindmap: Mindmap;
  data: MapData;
}): BandStep[] =>
  data.walkthroughs.map((step) => ({
    title: step.title ?? "",
    text: step.text,
    nodes: step.nodes.flatMap((key) => {
      const stateKey = stateKeyOf({ mindmap, key });
      return stateKey === undefined ? [] : [stateKey];
    }),
    wires: [],
    enter: undefined,
  }));

/** 項目の祖先の `stateKey`（根を含む） */
const ancestorKeysOf = ({
  mindmap,
  key,
}: {
  mindmap: Mindmap;
  key: string;
}): string[] => {
  const keys: string[] = [];
  let item = mindmap.items.find((entry) => entry.stateKey === key);
  while (item?.parent !== undefined) {
    item = mindmap.items[item.parent];
    if (item) keys.push(item.stateKey);
  }
  return keys;
};

/** 描いた項目の、中身から決まる大きさ（小数の幅と高さを切り上げた値で、四捨五入した幅で名前を折り返さない。丸は幅と高さの大きいほうの正方形）を測る処理。全ての項目の配置の幅と高さを外してからまとめて測り、元に戻す */
const measureItemSteps = function* (
  stage: HTMLElement,
): LayoutSteps<Map<string, Size>> {
  const sizes = new Map<string, Size>();
  const items = [
    ...stage.querySelectorAll<HTMLElement>(".map-mindmap-item"),
  ].map((element) => {
    const { width, minHeight } = element.style;
    element.style.width = "";
    element.style.minHeight = "";
    return { element, width, minHeight };
  });
  yield "read";
  // 拡大・縮小した図では、画面の上の大きさを拡大率で割って図の中の大きさにする
  const scale = stage.getBoundingClientRect().width / (stage.offsetWidth || 1);
  const ratio = Math.abs(scale - 1) < 0.001 || scale === 0 ? 1 : scale;
  for (const { element } of items) {
    const key = element.dataset["node"] ?? "";
    const rect = element.getBoundingClientRect();
    const size = {
      width: Math.ceil(rect.width / ratio),
      height: Math.ceil(rect.height / ratio),
    };
    const side = Math.max(size.width, size.height);
    sizes.set(
      key,
      element.dataset["shape"] === "circle"
        ? { width: side, height: side }
        : size,
    );
  }
  yield "write";
  for (const { element, width, minHeight } of items) {
    element.style.width = width;
    element.style.minHeight = minHeight;
  }
  return sizes;
};

/** 測った大きさが配置に使った大きさと違う項目があるか（大きさの無い項目と 0 の大きさは比べない） */
const sizesChanged = ({
  measured,
  used,
}: {
  measured: Map<string, Size>;
  used: ReadonlyMap<string, Size>;
}): boolean =>
  [...measured].some(([key, size]) => {
    const before = used.get(key);
    if (size.width === 0 || size.height === 0) return false;
    return (
      before === undefined ||
      Math.abs(before.width - size.width) > 0.5 ||
      Math.abs(before.height - size.height) > 0.5
    );
  });

/** 押したボタンか項目の押せる要素を、描き直した後に探し直すセレクタ */
const focusSelectorOf = (element: Element | null): string | undefined => {
  if (!(element instanceof HTMLElement)) return undefined;
  for (const name of ["mindmapToggle", "tool"] as const) {
    const value = element.dataset[name];
    if (value === undefined) continue;
    const attribute = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    return `[data-${attribute}="${CSS.escape(value)}"]`;
  }
  const item = element.closest<HTMLElement>(".map-mindmap-item");
  if (!element.matches(".mdmark-diagram-node-hit") || !item) return undefined;
  return `.map-mindmap-item[data-node="${CSS.escape(item.dataset["node"] ?? "")}"] > .mdmark-diagram-node-hit`;
};

/** 根の子孫のうち、子を持つ項目の `stateKey` */
const collapsibleKeys = (mindmap: Mindmap): string[] => {
  const top = mindmap.root;
  const keys: string[] = [];
  const visit = (order: number) => {
    const item = mindmap.items[order];
    if (!item || item.children.length === 0) return;
    keys.push(item.stateKey);
    for (const child of item.children) visit(child);
  };
  for (const child of top?.children ?? []) visit(child);
  return keys;
};

/** 範囲の図の番号・Mermaid・補足を読む */
const readMindmapRange = (range: HTMLElement) => ({
  index: Number(range.dataset["map"] ?? "1"),
  mindmap: parseMindmap(range.querySelector("code")?.textContent ?? ""),
  data: parseMapData(
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
  ).data,
});

/** 描くたびに引く、範囲から読んだ値 */
type ViewSource = {
  mindmap: Mindmap;
  colors: Record<string, string>;
  notes: Record<string, string>;
  annotations: Record<string, MapAnnotation[]>;
  frameId: string;
  terms: Record<string, string> | undefined;
  hints: boolean;
  arrange: MapMindmapArrange;
};

/** 状態の配置（色の上書きを当てる） */
const placeOf = ({
  source,
  view,
}: {
  source: ViewSource;
  view: { state: MapState; sizes: ReadonlyMap<string, Size> };
}): MindmapLayout => {
  const tree = layoutMindmap({
    mindmap: source.mindmap,
    arrange: source.arrange,
    collapsed: new Set(view.state.collapsed),
    sizes: view.sizes,
  });
  for (const item of tree.items)
    item.color = source.colors[item.stateKey] ?? item.color;
  for (const curve of tree.curves)
    curve.color = source.colors[curve.to] ?? curve.color;
  return tree;
};

/** 部品の HTML */
const renderOf = ({
  source,
  view,
}: {
  source: ViewSource;
  view: { state: MapState; tree: MindmapLayout; focus: string[] | undefined };
}) =>
  renderMapMindmap({
    mindmap: source.mindmap,
    tree: view.tree,
    filled: new Set(Object.keys(source.colors)),
    collapsed: view.state.collapsed,
    selected: view.state.selected[0],
    focus: view.focus === undefined ? undefined : { nodes: view.focus },
    notes: source.notes,
    annotations: source.annotations,
    hints: source.hints,
    id: source.frameId,
    terms: source.terms,
    arrange: source.arrange,
  });

/** ツールのボタン */
const toolsOf = (state: MapState) => [
  { name: "expandAll", label: "全ての枝を開く" },
  { name: "collapseAll", label: "全ての枝を閉じる" },
  {
    name: "reset",
    label: "配置と選択を元に戻す",
    disabled: state.selected.length === 0,
  },
];

/** 最初に描いたとき、強調する項目があればその中心を、無ければ根を表示する枠に入れる（根は `tidy` なら左端のまま縦だけ、`radial` なら中心を中央に合わせる）処理 */
const scrollFirstSteps = function* ({
  figure,
  view,
}: {
  figure: HTMLElement;
  view: {
    tree: MindmapLayout;
    focus: string | undefined;
    arrange: MapMindmapArrange;
  };
}): LayoutSteps<void> {
  const viewport = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-viewport",
  );
  const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-stage");
  const focused = view.tree.items.find((item) => item.stateKey === view.focus);
  const root = view.tree.items.find((item) => item.side === "root");
  const target = focused ?? root;
  if (!viewport || !stage || !target) return;
  yield "read";
  const scale =
    stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1;
  const { clientWidth, clientHeight } = viewport;
  yield "write";
  viewport.scrollLeft =
    focused === undefined && view.arrange === "tidy"
      ? 0
      : (target.x + target.width / 2) * scale - clientWidth / 2;
  viewport.scrollTop =
    (target.y + target.height / 2) * scale - clientHeight / 2;
};

/** `mindmap` を読み取って木の配置で描き、枝の開閉・項目の選択・案内と、状態の保存・ツールチップ・拡大と縮小を付ける処理を、書き込みと読み取りの工程に区切って返却する */
export const attachMapMindmap = function* ({
  range,
  config,
  options,
}: {
  range: HTMLElement;
  config: ResolvedConfig;
  options: {
    args: MapArgs;
    /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
    states?: Map<string, Partial<MapState>>;
  };
}): LayoutSteps<MapMindmapHandle> {
  const { args } = options;
  const states = mapStatesOr(options.states);
  const { index, mindmap, data } = readMindmapRange(range);
  const layout = layoutOf({ mindmap, data });
  const notes = byStateKey({ mindmap, values: data.notes });
  const source: ViewSource = {
    mindmap,
    colors: layout.colors,
    notes: noteTexts(notes),
    annotations: readMapAnnotations({ range, notes }),
    frameId: `map-${String(index)}`,
    terms: termsOf(range),
    hints: config.features["hints"] === true,
    arrange: args.arrange ?? markDefaults("map").arrange,
  };
  const focusKey =
    args.focus === undefined
      ? undefined
      : stateKeyOf({ mindmap, key: args.focus });
  const spec: MapSpec = {
    ...(focusKey === undefined ? {} : { focus: focusKey }),
    collapsed: layout.collapsed,
  };
  const ids = new Set(mindmap.items.map((item) => item.stateKey));
  const { focusChanged } = applyMapSpec({
    index,
    spec,
    ids,
    urlState: false,
    states,
    history,
    location,
  });
  // クエリの map-n と記録の entered は使用しない
  const read = readMapState({
    index,
    ids,
    urlState: false,
    focus: undefined,
    collapsed: spec.collapsed,
    states,
    location,
  });
  // focus の祖先を開くのは、focus が前の描画から変わったときだけにし、読者が閉じた状態を保つ
  const opened = new Set(
    focusKey === undefined || !focusChanged
      ? []
      : ancestorKeysOf({ mindmap, key: focusKey }),
  );
  let state: MapState = {
    ...emptyMapState(),
    ...read,
    entered: undefined,
    collapsed: read.collapsed.filter((key) => !opened.has(key)),
  };
  /** 状態を文書の記録にだけ書く（クエリ文字列は書かない） */
  const save = () => {
    writeMapState({
      index,
      state: { ...state, entered: undefined },
      spec,
      urlState: false,
      states,
      history,
      location,
    });
  };
  let sizes: ReadonlyMap<string, Size> = new Map();
  let focus: string[] | undefined;
  let tree = placeOf({ source, view: { state, sizes } });
  const first = renderOf({ source, view: { state, tree, focus } });
  range.innerHTML = renderDiagramFrame({
    frame: {
      kind: "map",
      title: args.title ?? "",
      legend: [],
      wide: true,
      exportable: true,
      fitMin: 1,
      tools: toolsOf(state),
      id: source.frameId,
    },
    body: {
      html: first.html,
      width: tree.width,
      height: tree.height,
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
  const detachDiagrams = yield* attachDiagramSteps({
    root: range,
    figure,
    placement: config.tooltips.diagramPlacement,
    heightRecord: mapHeightRecord({ index, states }),
  });
  /** 今の状態で配置して描き直す（測った大きさが変われば配置し直す） */
  const draw = () => {
    tree = placeOf({ source, view: { state, sizes } });
    const part = renderOf({ source, view: { state, tree, focus } });
    stage.innerHTML = part.html;
    for (const element of [stage, sizer]) {
      element.style.width = `${String(tree.width)}px`;
      element.style.height = `${String(tree.height)}px`;
    }
    replaceTips({ figure, tips: part.tips });
    linkAnnotationOwners(range);
    for (const item of toolsOf(state)) {
      const button = figure.querySelector<HTMLButtonElement>(
        `[data-tool="${item.name}"]`,
      );
      if (button) button.disabled = item.disabled === true;
    }
  };
  /** 押したボタン（描き直した後にフォーカスを戻す先） */
  let pressed: Element | null = null;
  /** 描き直し、押したボタンか項目へフォーカスを戻す（消えたときは表示する枠へ移す）処理 */
  const refreshSteps = function* (): LayoutSteps<void> {
    const selector = focusSelectorOf(pressed ?? document.activeElement);
    pressed = null;
    draw();
    const measured = yield* measureItemSteps(stage);
    if (sizesChanged({ measured, used: sizes })) {
      sizes = measured;
      draw();
    }
    if (selector === undefined) return;
    const target =
      figure.querySelector<HTMLElement>(selector) ??
      figure.querySelector<HTMLElement>(".mdmark-diagram-viewport");
    target?.focus();
  };
  const refresh = () => {
    runLayoutSteps([refreshSteps()]);
  };
  const change = (next: MapState) => {
    state = next;
    save();
    refresh();
  };
  /** 項目を選ぶ（選んだ項目なら選択を解除する） */
  const toggleSelected = (key: string) => {
    change({ ...state, selected: state.selected[0] === key ? [] : [key] });
  };
  /** Esc: 選んでいれば選択を解除する */
  const escapeWithKey = () => {
    if (state.selected.length > 0) change({ ...state, selected: [] });
  };
  /** 子を持つ全ての項目（根を除く。閉じて描いていない子孫も含む） */
  const collapsibles = () => collapsibleKeys(mindmap);
  const runTool = (name: string | undefined) => {
    if (name === "expandAll") change({ ...state, collapsed: [] });
    else if (name === "collapseAll")
      change({ ...state, collapsed: collapsibles() });
    else if (name === "reset") change({ ...state, selected: [] });
  };
  /** 項目を開閉する */
  const toggleCollapsed = (key: string) => {
    change({
      ...state,
      collapsed: state.collapsed.includes(key)
        ? state.collapsed.filter((item) => item !== key)
        : [...state.collapsed, key],
    });
  };
  /** 開閉とツールのボタンなら操作し、`true` を返却する */
  const clickControl = (target: Element | undefined): boolean => {
    const toggle = target?.closest<HTMLElement>("[data-mindmap-toggle]");
    if (toggle) {
      toggleCollapsed(toggle.dataset["mindmapToggle"] ?? "");
      return true;
    }
    const tool = target?.closest<HTMLButtonElement>("[data-tool]");
    if (!tool || tool.disabled) return false;
    runTool(tool.dataset["tool"]);
    return true;
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    pressed = target?.closest("button") ?? null;
    if (clickControl(target)) return;
    pressed = null;
    if (!target || !selectsItem(target)) return;
    const key =
      target.closest<HTMLElement>(".map-mindmap-item")?.dataset["node"];
    if (key !== undefined) toggleSelected(key);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (event.key === "Escape") {
      escapeWithKey();
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!target?.matches(".mdmark-diagram-node-hit")) return;
    const key =
      target.closest<HTMLElement>(".map-mindmap-item")?.dataset["node"];
    if (key === undefined) return;
    event.preventDefault();
    toggleSelected(key);
  };
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKeyDown);

  let band: BandHandle | undefined;
  const steps = bandStepsOf({ mindmap, data });
  if (steps.length > 0) {
    band = yield* attachBand({
      figure,
      mode: "walkthrough",
      steps,
      onStep: ({ step }) => {
        follower.resume();
        follower.reveal(step.nodes);
      },
      apply: (step) => {
        focus = step?.nodes;
        refresh();
      },
    });
  }

  yield* refreshSteps();
  if (focusKey !== undefined) save();
  yield* scrollFirstSteps({
    figure,
    view: { tree, focus: focusKey, arrange: source.arrange },
  });
  return {
    destroy: () => {
      band?.destroy();
      follower.destroy();
      detachDiagrams();
      figure.removeEventListener("click", onClick);
      figure.removeEventListener("keydown", onKeyDown);
    },
  };
};
