import type { ResolvedConfig } from "../config.ts";
import { attachDiagramSteps } from "../diagram/diagram.interact.ts";
import { renderDiagramFrame } from "../diagram/diagram.part.ts";
import { notifyDiagramMove } from "../diagram/label-overflow.interact.ts";
import { toSingleLineLabel } from "../shared/label-lines.logic.ts";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import { zoomControlOf } from "../shared/zoom.interact.ts";
import { linkAnnotationOwners, readMapAnnotations } from "./annotations.ts";
import { attachBand, type BandHandle, createFollow } from "./band.ts";
import { noteTexts, parseMapData } from "./data.ts";
import { DRAG_THRESHOLD_PX } from "./drag.ts";
import {
  documentFontsReady,
  prefersReducedMotion,
  replaceTips,
  resizeObserverOf,
  termsOf,
} from "./flow-view.ts";
import { attachMapList, sequenceListItems } from "./list.ts";
import { renderMapSequence } from "./map.part.ts";
import {
  type PacketStyle,
  renderPackets,
  resolvePacketMark,
} from "./packet.ts";
import { parseSequence, SEQ_ARROW_STYLES, type Sequence } from "./sequence.ts";
import { sequenceRows } from "./sequence-rows.ts";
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
import { measureWrappedLines } from "./wrapped-lines.ts";

/** 線を指している間だけ薄くした要素の class（離すと外す） */
const HOVER_DIM_CLASS = "map-hover-dim";
/** attachMapSequence の戻り値 */
export type MapSequenceHandle = {
  /** 補足の plays_over（再生を重ねる構成図の番号） */
  playsOver: number | undefined;
  /** 再生の強調を解く（構成図の案内を始めたとき） */
  clear: () => void;
  /** 時計と操作を外す */
  destroy: () => void;
};

/** 範囲の図の番号・Mermaid・補足を読む */
const readSequenceRange = (range: HTMLElement) => ({
  index: Number(range.dataset["map"] ?? "1"),
  sequence: parseSequence(range.querySelector("code")?.textContent ?? ""),
  data: parseMapData(
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
  ).data,
});

/** 中だけを描いているブロックの、1 つ外のブロック（無ければ `undefined`） */
const outerFragmentOf = ({
  sequence,
  entered,
}: {
  sequence: Sequence;
  entered: string;
}): string | undefined => {
  const inner = sequence.fragments[Number(entered)];
  if (inner === undefined) return undefined;
  const outer = sequence.fragments
    .map((...[item, n]) => ({ item, n }))
    .filter(
      ({ item }) =>
        item.depth < inner.depth &&
        item.start <= inner.start &&
        inner.end <= item.end,
    )
    .at(-1);
  return outer === undefined ? undefined : String(outer.n);
};

/** 全て閉じるときに閉じるブロック（中だけを描いているブロックのすぐ内側の段） */
const collapsibleOf = ({
  sequence,
  entered,
}: {
  sequence: Sequence;
  entered: string | undefined;
}): string[] => {
  const depth =
    entered === undefined
      ? 0
      : (sequence.fragments[Number(entered)]?.depth ?? -1) + 1;
  return sequence.fragments.flatMap((...[item, n]) =>
    item.depth === depth && String(n) !== entered ? [String(n)] : [],
  );
};

/** Alt + 左右の矢印の向き（ほかのキーは 0） */
const sideStepOf = (event: KeyboardEvent): number => {
  if (!event.altKey) return 0;
  if (event.key === "ArrowRight") return 1;
  return event.key === "ArrowLeft" ? -1 : 0;
};

/** 並べ替えを始める参加者の箱（名前の文字とボタンの上と、左ボタンのほかでは始めない） */
const pressedHeadOf = (
  event: PointerEvent,
): { head: HTMLElement; id: string } | undefined => {
  const target = event.target instanceof Element ? event.target : undefined;
  const head = target?.closest<HTMLElement>(".map-participant");
  const id = head?.dataset["participant"];
  if (event.button !== 0 || !head || id === undefined) return undefined;
  if (target?.closest(".mdmark-diagram-node-name, button")) return undefined;
  return { head, id };
};

/** 参加者の列の位置 */
const columnRectsOf = ({
  figure,
  columns,
}: {
  figure: HTMLElement;
  columns: { list: string[]; head: HTMLElement };
}): DOMRect[] =>
  columns.list.map(
    (name) =>
      figure
        .querySelector<HTMLElement>(
          `.map-participant[data-participant="${CSS.escape(name)}"]`,
        )
        ?.getBoundingClientRect() ?? columns.head.getBoundingClientRect(),
  );

/** 左右の位置に最も近い列 */
const nearestColumn = ({
  rects,
  x,
}: {
  rects: DOMRect[];
  x: number;
}): number => {
  const centers = rects.map((rect) => (rect.left + rect.right) / 2);
  return centers.reduce(
    (...[best, center, index]) =>
      Math.abs(center - x) < Math.abs((centers[best] ?? 0) - x) ? index : best,
    0,
  );
};

/** 移す先を示す線を出す。左へ移すときは移す先の列の左、右へ移すときは右に出し（図の倍率で割って図の座標にする）、移さないときは隠す */
const placeInsertLine = ({
  marker,
  place,
}: {
  marker: HTMLElement;
  place: {
    container: HTMLElement;
    rect: DOMRect | undefined;
    to: number;
    at: number;
  };
}): void => {
  const { container, rect, to, at } = place;
  if (!rect || to === at) {
    marker.hidden = true;
    return;
  }
  const base = container.getBoundingClientRect();
  const scale = base.width / (container.offsetWidth || base.width || 1);
  const edge = to < at ? rect.left - 8 : rect.right + 8;
  marker.style.left = `${String((edge - base.left) / (scale || 1))}px`;
  marker.hidden = false;
};

/** 指している線に流すデータの印の層 */
const hoverPacketLayer = ({
  wire,
  message,
}: {
  wire: SVGPathElement;
  message: { at: number; both: boolean; style: PacketStyle };
}): SVGGElement => {
  const { at, both, style } = message;
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  layer.setAttribute("class", "map-packets map-packets-hover");
  layer.setAttribute("data-packet-palette", style.palette);
  layer.innerHTML = renderPackets([
    {
      owner: `data-message="${String(at)}"`,
      d: wire.getAttribute("d") ?? "",
      length: wire.getTotalLength(),
      mark: resolvePacketMark({
        index: at,
        wire: String(at),
        style,
        colored: false,
      }),
      direction: both ? "both" : "forward",
    },
  ]);
  return layer;
};

/** 指しているメッセージの線と、送り手・受け手のほかを薄くする（指している間だけの class も付ける） */
const dimExceptMessage = ({
  figure,
  message,
}: {
  figure: HTMLElement;
  message: { at: number; from: string; to: string };
}): void => {
  const kept = (element: Element): boolean => {
    const own = element.getAttribute("data-message");
    if (own !== null) return Number(own) === message.at;
    const name =
      element.getAttribute("data-participant") ??
      element.getAttribute("data-lifeline");
    return name === message.from || name === message.to;
  };
  for (const element of figure.querySelectorAll(
    ".mdmark-diagram-stage :is(.mdmark-diagram-wire[data-message], .mdmark-diagram-label[data-message], .map-participant, .mdmark-diagram-lifeline)",
  )) {
    if (kept(element) || element.classList.contains("map-dim")) continue;
    element.classList.add("map-dim", HOVER_DIM_CLASS);
  }
};

/** 指している参加者の、選んだときと同じ要素のほかを薄くする（指している間だけの class も付ける） */
const dimExceptParticipant = ({
  figure,
  participant,
}: {
  figure: HTMLElement;
  participant: { id: string; messages: Sequence["messages"] };
}): void => {
  const { id, messages } = participant;
  const kept = (element: Element): boolean => {
    const own = element.getAttribute("data-message");
    if (own !== null) {
      const message = messages[Number(own)];
      return message?.from === id || message?.to === id;
    }
    const name =
      element.getAttribute("data-participant") ??
      element.getAttribute("data-lifeline");
    return name === id;
  };
  for (const element of figure.querySelectorAll(
    ".mdmark-diagram-stage :is(.mdmark-diagram-wire[data-message], .mdmark-diagram-label[data-message], .map-participant, .mdmark-diagram-lifeline)",
  )) {
    if (kept(element) || element.classList.contains("map-dim")) continue;
    element.classList.add("map-dim", HOVER_DIM_CLASS);
  }
};

/** 参加者が送る・受けるメッセージの線に、指している間のデータの印を流す */
const addParticipantPackets = ({
  figure,
  participant,
}: {
  figure: HTMLElement;
  participant: {
    id: string;
    messages: Sequence["messages"];
    style: PacketStyle;
  };
}): void => {
  const { id, messages, style } = participant;
  for (const wire of figure.querySelectorAll<SVGPathElement>(
    "path.mdmark-diagram-wire[data-message]",
  )) {
    const at = Number(wire.dataset["message"]);
    const message = messages[at];
    if (message?.from !== id && message?.to !== id) continue;
    wire.ownerSVGElement?.append(
      hoverPacketLayer({
        wire,
        message: {
          at,
          both: SEQ_ARROW_STYLES[message.arrow].both,
          style,
        },
      }),
    );
  }
};

/** 図の中身を差し替え、大きさが変わったら倍率の文字を保って合わせる処理 */
const replaceStageSteps = function* ({
  figure,
  html,
  size,
}: {
  figure: HTMLElement;
  html: string;
  size: { width: number; height: number };
}): LayoutSteps<void> {
  const stage = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-stage",
  ) as HTMLElement;
  const viewport = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-viewport",
  );
  const zoom = viewport ? zoomControlOf(viewport) : undefined;
  const width = `${String(size.width)}px`;
  const height = `${String(size.height)}px`;
  const resized = stage.style.width !== width || stage.style.height !== height;
  stage.innerHTML = html;
  stage.style.width = width;
  stage.style.height = height;
  if (resized && zoom) yield* zoom.resizeSteps(size);
};

/** 要素が属する参加者（参加者の箱の中か、ライフラインの判定の線） */
const participantAt = (node: EventTarget | null): string | undefined => {
  if (!(node instanceof Element)) return undefined;
  return (
    node.closest<HTMLElement>(".map-participant")?.dataset["participant"] ??
    node.closest(".map-lifeline-hit")?.getAttribute("data-lifeline") ??
    undefined
  );
};

/** 参加者の `@{ "type": … }` の種類（設定の `map.kinds` に同じ名前が無いときの Lucide のアイコンと名前） */
const PARTICIPANT_TYPE_KINDS: Record<string, { icon: string; label: string }> =
  {
    boundary: { icon: "panel-left", label: "boundary" },
    control: { icon: "refresh-cw", label: "control" },
    entity: { icon: "circle", label: "entity" },
    database: { icon: "database", label: "database" },
    collections: { icon: "layers", label: "collections" },
    queue: { icon: "list", label: "queue" },
  };

/** 設定の `map.kinds.actor` が無いときの actor の種類（lucide の人のアイコンだけ） */
const DEFAULT_ACTOR_KIND = { icon: "user" } as const;

/** シーケンス図を読み取り、状態を読んで表示する行を決めて描き、ブロックの開閉・中だけを描く・参加者の選択と並べ替えを付ける処理を、書き込みと読み取りの工程に区切って返却する */
export const attachMapSequence = function* ({
  range,
  config,
  options,
}: {
  range: HTMLElement;
  config: ResolvedConfig;
  options: {
    args: MapArgs;
    onStep?: (message: number | undefined) => void;
    /** 再生でメッセージへ移ったときに呼ぶ関数（メッセージの番号） */
    follow?: (message: number) => void;
    /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
    states?: Map<string, Partial<MapState>>;
  };
}): LayoutSteps<MapSequenceHandle> {
  /** 描き直し、中身の大きさが変わったら倍率の文字を保って合わせる処理 */
  const drawSteps = function* (): LayoutSteps<void> {
    const { html, tips, rows } = view();
    // 開閉・中だけを描くで再生するメッセージが変わったら、帯の手順を差し替えて再生を止める
    const next = shownMessages(rows);
    if (band && next.join(",") !== shown.join(",")) {
      shown = next;
      band.update(stepsOf(shown));
      if (current !== undefined) {
        current = undefined;
        onStep?.(undefined);
        yield* drawSteps();
        return;
      }
    }
    yield* replaceStageSteps({ figure, html, size: sizeOf(html) });
    replaceTips({ figure, tips });
    linkAnnotationOwners(range);
    for (const item of tools()) {
      const button = figure.querySelector<HTMLButtonElement>(
        `[data-tool="${item.name}"]`,
      );
      if (button) button.disabled = item.disabled === true;
    }
  };
  /** 測っていない参加者の名前とノートの行の数を測り、配置に使用した数と違えば配置し直す処理。文字の幅は行の数で変わらないため、配置し直すのは 1 回になる。図の幅が 0 の間は測らない */
  const measureSteps = function* (): LayoutSteps<void> {
    yield "read";
    hidden = stage.offsetWidth === 0;
    if (hidden) return;
    const measured = measureWrappedLines({ stage, known: textLines });
    for (const { key, drawn } of measured) textLines[key] = drawn;
    if (measured.every(({ used, drawn }) => used === drawn)) return;
    yield "write";
    yield* drawSteps();
  };
  const redraw = () => {
    runLayoutSteps([drawSteps()]);
    runLayoutSteps([measureSteps()]);
  };
  /** 指している間だけの強調を外す */
  const clearHover = () => {
    for (const layer of figure.querySelectorAll(".map-packets-hover"))
      layer.remove();
    for (const element of figure.querySelectorAll(`.${HOVER_DIM_CLASS}`))
      element.classList.remove("map-dim", HOVER_DIM_CLASS);
  };
  /** 再生で進めるメッセージ（閉じたブロックと、中だけを描くブロックの外のメッセージを除く） */
  const shownMessages = (rows: ReturnType<typeof sequenceRows>): number[] =>
    rows.rows.flatMap((row) => (row.kind === "message" ? [row.message] : []));
  const stepsOf = (messages: number[]) =>
    messages.flatMap((at) => {
      const message = sequence.messages[at];
      if (!message) return [];
      return [
        {
          title: message.text,
          text: [
            toSingleLineLabel(
              `${sequence.participants.find((item) => item.id === message.from)?.label ?? message.from} → ${sequence.participants.find((item) => item.id === message.to)?.label ?? message.to}`,
            ),
            data.notes[String(at + 1)]?.text ?? "",
          ]
            .filter((line) => line !== "")
            .join("\n"),
          nodes: [message.from, message.to],
          wires: [String(at)],
          enter: undefined,
        },
      ];
    });
  const { args, onStep, follow } = options;
  const states = mapStatesOr(options.states);
  const { index, sequence, data } = readSequenceRange(range);
  const initialOrder = sequence.participants.map((item) => item.id);
  const ids = new Set([
    ...initialOrder,
    ...sequence.fragments.map((...[, at]) => String(at)),
  ]);
  const spec: MapSpec = {
    focus: args.focus,
    collapsed: [],
  };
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
  let current: number | undefined;
  const order = () => {
    const known = new Set(initialOrder);
    const saved = (state.order ?? []).filter((id) => known.has(id));
    return [...saved, ...initialOrder.filter((id) => !saved.includes(id))];
  };
  const kinds = Object.fromEntries(
    sequence.participants.map((item) => [
      item.id,
      item.actor
        ? (config.map.kinds["actor"] ?? DEFAULT_ACTOR_KIND)
        : item.type === undefined
          ? undefined
          : (config.map.kinds[item.type] ?? PARTICIPANT_TYPE_KINDS[item.type]),
    ]),
  );
  const frameId = `map-${String(index)}`;
  const terms = termsOf(range);
  const notes = noteTexts(data.notes);
  const annotations = readMapAnnotations({ range, notes: data.notes });
  /** 描いて測った文字の行の数（キーは `data-wrap-key`） */
  const textLines: Record<string, number> = {};
  /** 図の幅が 0 で、行の数を測っていないか */
  let hidden = false;
  /** ノートの行の数を測ったときの参加者の並び（変わるとノートの幅が変わる） */
  let measuredOrder = "";
  /** 測った行の数のうち、キーの頭が `prefix` のものを、頭を除いたキーで返却する */
  const linesUnder = (prefix: string): Record<string, number> =>
    Object.fromEntries(
      Object.entries(textLines)
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, lines]) => [key.slice(prefix.length), lines]),
    );
  const view = () => {
    const participantLines = linesUnder("participant:");
    const rows = sequenceRows({
      participantLines,
      sequence,
      view: {
        order: order(),
        collapsed: state.collapsed.map(Number),
        entered:
          state.entered === undefined ? undefined : Number(state.entered),
      },
    });
    const shownOrder = JSON.stringify(rows.participants);
    if (shownOrder !== measuredOrder) {
      measuredOrder = shownOrder;
      for (const key of Object.keys(textLines))
        if (key.startsWith("note:")) Reflect.deleteProperty(textLines, key);
    }
    const part = renderMapSequence({
      textLines: { participants: participantLines, notes: linesUnder("note:") },
      packetStyle: config.map.packets,
      sequence,
      rows: rows.rows,
      participants: rows.participants,
      headRows: rows.headRows,
      collapsed: state.collapsed.map(Number),
      entered: state.entered === undefined ? undefined : Number(state.entered),
      selected: state.selected,
      focus: current === undefined ? undefined : { message: current },
      kinds,
      id: frameId,
      terms,
      notes,
      annotations,
      hints: config.features["hints"] === true,
    });
    return { html: part.html, tips: part.tips, rows };
  };
  const tools = () => [
    {
      name: "back",
      label: "ブロックの外へ戻る",
      disabled: state.entered === undefined,
    },
    { name: "expandAll", label: "全てのブロックを開く" },
    { name: "collapseAll", label: "全てのブロックを閉じる" },
    {
      name: "reset",
      label: "参加者の並び順と選択を元に戻す",
      disabled:
        state.selected.length === 0 &&
        order().every((...[id, at]) => id === initialOrder[at]),
    },
  ];
  const sizeOf = (html: string) => {
    const width = Number(/<svg[^>]*\swidth="([\d.]+)"/.exec(html)?.[1] ?? 0);
    const height = Number(/<svg[^>]*\sheight="([\d.]+)"/.exec(html)?.[1] ?? 0);
    return { width, height };
  };
  const first = view();
  range.innerHTML = renderDiagramFrame({
    frame: {
      kind: "map",
      title: args.title ?? "",
      legend: [],
      wide: true,
      // 等倍より縮めず、収まらない分は図の枠の中で横にスクロールする
      fitMin: 1,
      tools: tools(),
      exportable: true,
      listable: true,
      id: frameId,
    },
    body: { html: first.html, ...sizeOf(first.html), tips: first.tips },
  });
  const detachList = attachMapList({
    range,
    options: {
      label: () =>
        `${range.querySelector(".mdmark-diagram-title")?.textContent ?? ""}の一覧`,
      items: () => sequenceListItems(sequence),
    },
  });
  linkAnnotationOwners(range);
  const figure = range.querySelector<HTMLElement>("figure") as HTMLElement;
  const stage = figure.querySelector<HTMLElement>(
    ".mdmark-diagram-stage",
  ) as HTMLElement;
  const follower = createFollow({
    figure,
    reducedMotion: prefersReducedMotion(),
  });
  const detachDiagrams = yield* attachDiagramSteps({
    root: range,
    figure,
    placement: config.tooltips.diagramPlacement,
    heightRecord: mapHeightRecord({ index, states }),
  });
  const save = () => {
    writeMapState({
      index,
      state,
      spec,
      urlState: config.map.url_state,
      states,
      history,
      location,
    });
  };
  const refresh = () => {
    redraw();
  };
  /** ポインターがいる参加者（選択中・再生中も記録し、同じ参加者の外へ出るまで強調を付け直さない） */
  let pointed: string | undefined;
  const change = (next: MapState) => {
    state = next;
    save();
    refresh();
  };
  /** ブロックの中にあるブロック（自分を含む）の番号 */
  const fragmentsUnder = (at: number): string[] => {
    const outer = sequence.fragments[at];
    if (!outer) return [];
    return sequence.fragments.flatMap((...[item, n]) =>
      item.start >= outer.start && item.end <= outer.end ? [String(n)] : [],
    );
  };
  const toggleSelected = (ids: string[]) => {
    const all = ids.every((id) => state.selected.includes(id));
    change({
      ...state,
      selected: all
        ? state.selected.filter((id) => !ids.includes(id))
        : [...new Set([...state.selected, ...ids])],
    });
  };
  /** 並べ替えのドラッグを離した直後の click で選ばない */
  let suppressClick = false;
  /** 並べ替えのドラッグの間はポインターの強調を出さない */
  let reordering = false;
  /** ブロックを開閉する（Shift を押すと中のブロックも） */
  const toggleFragment = ({ at, all }: { at: number; all: boolean }) => {
    const targets = all ? fragmentsUnder(at) : [String(at)];
    const closing = !state.collapsed.includes(String(at));
    const set = new Set(state.collapsed);
    for (const item of targets) {
      if (closing) set.add(item);
      else set.delete(item);
    }
    change({ ...state, collapsed: [...set] });
  };
  /** ツールのボタンの操作 */
  const runTool = (name: string | undefined) => {
    if (name === "back" && state.entered !== undefined)
      change({
        ...state,
        entered: outerFragmentOf({ sequence, entered: state.entered }),
      });
    else if (name === "expandAll") change({ ...state, collapsed: [] });
    else if (name === "collapseAll")
      change({
        ...state,
        collapsed: collapsibleOf({ sequence, entered: state.entered }),
      });
    else if (name === "reset")
      change({ ...state, order: undefined, selected: [] });
  };
  /** ブロックのタブのボタンとツールのボタンなら操作し、`true` を返却する */
  const clickControl = ({
    target,
    all,
  }: {
    target: Element | undefined;
    all: boolean;
  }) => {
    const toggle = target?.closest<HTMLElement>("[data-fragment-toggle]");
    if (toggle) {
      toggleFragment({ at: Number(toggle.dataset["fragmentToggle"]), all });
      return true;
    }
    const enter = target?.closest<HTMLElement>("[data-fragment-enter]");
    if (enter) {
      const at = enter.dataset["fragmentEnter"] ?? "";
      change({
        ...state,
        entered: at,
        collapsed: state.collapsed.filter((item) => item !== at),
      });
      return true;
    }
    const tool = target?.closest<HTMLButtonElement>("[data-tool]");
    if (!tool || tool.disabled) return false;
    runTool(tool.dataset["tool"]);
    return true;
  };
  /** 参加者の箱の名前の文字の外を押すとその参加者を、メッセージの線を押すと送り手と受け手を選ぶ */
  const clickSelect = (target: Element | undefined) => {
    const participant = target?.closest<HTMLElement>("[data-participant]");
    if (
      participant?.classList.contains("map-participant") &&
      !target?.closest(".mdmark-diagram-node-name")
    ) {
      toggleSelected([participant.dataset["participant"] ?? ""]);
      return;
    }
    const hit = target?.closest<SVGElement>(".map-wire-hit[data-message]");
    if (!hit) return;
    const message = sequence.messages[Number(hit.dataset["message"])];
    if (message) toggleSelected([message.from, message.to]);
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (suppressClick) {
      suppressClick = false;
      if (target?.closest(".map-participant")) return;
    }
    if (clickControl({ target, all: event.shiftKey })) return;
    clickSelect(target);
  };
  /** 参加者の並び順を変える */
  const changeOrder = (next: string[]) => {
    notifyDiagramMove({ figure, phase: "start" });
    change({ ...state, order: next });
    notifyDiagramMove({ figure, phase: "end" });
  };
  /** 参加者を左右へ 1 つ移す */
  const moveParticipant = ({ id, step }: { id: string; step: number }) => {
    const list = order();
    const at = list.indexOf(id);
    const to = at + step;
    if (to < 0 || to >= list.length) return;
    [list[at], list[to]] = [
      defined(list[to]) satisfies string,
      defined(list[at]) satisfies string,
    ];
    changeOrder(list);
    figure
      .querySelector<HTMLElement>(
        `[data-participant="${CSS.escape(id)}"].map-participant > .mdmark-diagram-node-hit`,
      )
      ?.focus();
  };
  /** 参加者の上のキー操作（Enter・Space で選び、Alt + 左右の矢印で並び順を変える）。操作したら `true` を返却する */
  const participantKey = ({
    id,
    event,
  }: {
    id: string;
    event: KeyboardEvent;
  }) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleSelected([id]);
      return true;
    }
    // ブロックの中だけを描いているときは並び順を変えない
    const step = sideStepOf(event);
    if (step === 0 || state.entered !== undefined) return false;
    event.preventDefault();
    moveParticipant({ id, step });
    return true;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const id =
      target?.closest<HTMLElement>(".map-participant")?.dataset["participant"];
    if (id !== undefined && participantKey({ id, event })) return;
    if (event.key === "Escape" && state.selected.length > 0)
      change({ ...state, selected: [] });
  };
  /** 参加者の箱の名前の文字の外を押したまま左右へ動かし（4px 動くまでは押した扱い）、離した位置に最も近い列へ移す */
  const onPointerDown = (event: PointerEvent) => {
    // ブラウザが指のドラッグを文書のスクロールに切り替えたときは、並び順を変えずに戻す
    const onCancel = () => {
      release();
    };
    const onUp = () => {
      release();
      if (!dragging) return;
      suppressClick = true;
      if (to === at) return;
      const next = [...list];
      next.splice(at, 1);
      next.splice(to, 0, id);
      changeOrder(next);
    };
    const pressed =
      state.entered === undefined ? pressedHeadOf(event) : undefined;
    if (!pressed) return;
    const { head, id } = pressed;
    const list = order();
    const at = list.indexOf(id);
    // 動かし始めたときの列の位置で判定する
    const rects = columnRectsOf({ figure, columns: { list, head } });
    const container = head.parentElement as HTMLElement;
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    let to = at;
    let marker: HTMLElement | undefined;
    const onMove = (move: PointerEvent) => {
      if (
        !dragging &&
        Math.hypot(move.clientX - startX, move.clientY - startY) <
          DRAG_THRESHOLD_PX
      )
        return;
      if (!dragging) {
        dragging = true;
        marker = document.createElement("div");
        marker.className = "map-insert-line";
        marker.hidden = true;
        container.append(marker);
        head.classList.add("is-dragging");
        reordering = true;
        clearHover();
      }
      head.style.translate = `${String(move.clientX - startX)}px 0`;
      to = nearestColumn({ rects, x: move.clientX });
      if (marker)
        placeInsertLine({
          marker,
          place: { container, rect: rects[to], to, at },
        });
    };
    const release = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      head.style.translate = "";
      head.classList.remove("is-dragging");
      marker?.remove();
      reordering = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  };
  /** 選択・再生・並べ替えの間は、ポインターの強調を出さない */
  const hoverBlocked = () =>
    reordering || state.selected.length > 0 || current !== undefined;
  /** 参加者を指している間は、その参加者を 1 人選んだときと同じ強調にする（選択・再生の強調があるときは出さない） */
  const hoverParticipant = ({
    id,
    pointerType,
  }: {
    id: string;
    pointerType: string;
  }) => {
    if (pointerType === "touch" || pointed === id) return;
    pointed = id;
    if (hoverBlocked()) return;
    clearHover();
    const participant = { id, messages: sequence.messages };
    dimExceptParticipant({ figure, participant });
    addParticipantPackets({
      figure,
      participant: {
        ...participant,
        style: config.map.packets,
      },
    });
  };
  // メッセージの線を指している間は、その線にデータの印を流す（選択・再生で流している線には重ねない）
  const hoverMessage = (target: Element | undefined) => {
    const hit = target?.closest<SVGGElement>(".map-wire-hit[data-message]");
    const at = Number(hit?.dataset["message"]);
    const message = sequence.messages[at];
    const wire = figure.querySelector<SVGPathElement>(
      `path.mdmark-diagram-wire[data-message="${String(at)}"]`,
    );
    if (!hit || !message || !wire) return;
    const svg = wire.ownerSVGElement;
    if (!svg || svg.querySelector(`.map-packet[data-message="${String(at)}"]`))
      return;
    svg.append(
      hoverPacketLayer({
        wire,
        message: {
          at,
          both: SEQ_ARROW_STYLES[message.arrow].both,
          style: config.map.packets,
        },
      }),
    );
    // 選択と再生の強調が無いときは、その線と送り手・受け手のほかを薄くする
    if (state.selected.length > 0 || current !== undefined) return;
    dimExceptMessage({
      figure,
      message: { at, from: message.from, to: message.to },
    });
  };
  const onPointerOver = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const participant = participantAt(target ?? null);
    if (participant === undefined) hoverMessage(target);
    else hoverParticipant({ id: participant, pointerType: event.pointerType });
  };
  const onPointerOut = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const participant = participantAt(target ?? null);
    if (participant !== undefined) {
      // 同じ参加者の箱の中・判定の線の間を動いたときは解かない
      if (participantAt(event.relatedTarget) === participant) return;
      pointed = undefined;
      clearHover();
      return;
    }
    if (!target?.closest(".map-wire-hit")) return;
    clearHover();
  };
  figure.addEventListener("click", onClick);
  figure.addEventListener("pointerdown", onPointerDown);
  figure.addEventListener("keydown", onKeyDown);
  figure.addEventListener("pointerover", onPointerOver);
  figure.addEventListener("pointerout", onPointerOut);

  let band: BandHandle | undefined;
  let shown = shownMessages(first.rows);
  if (sequence.messages.length > 0) {
    band = yield* attachBand({
      figure,
      mode: "playback",
      steps: stepsOf(shown),
      apply: (step) => {
        current =
          step === undefined ? undefined : Number(step.wires[0] ?? Number.NaN);
        if (Number.isNaN(current)) current = undefined;
        refresh();
        onStep?.(current);
      },
      onStep: ({ step }) => {
        const message = Number(step.wires[0] ?? Number.NaN);
        if (Number.isNaN(message)) return;
        follower.resume();
        follower.reveal([String(message)]);
        follow?.(message);
      },
    });
  }
  yield* measureSteps();
  // 閉じた折りたたみの中など、幅が 0 だった図は、表示された時に測る
  const observer = resizeObserverOf(() => {
    if (hidden) runLayoutSteps([measureSteps()]);
  });
  observer?.observe(stage);
  yield "read";
  let destroyed = false;
  // 書体を読み込み終えたら行の数を測り直し、変わった図のみを、次のフレームを待たずに配置し直す
  void documentFontsReady()?.then(() => {
    if (destroyed) return;
    for (const key of Object.keys(textLines))
      Reflect.deleteProperty(textLines, key);
    runLayoutSteps([measureSteps()]);
  });

  return {
    playsOver: data.plays_over,
    clear: () => band?.stop(),
    destroy: () => {
      destroyed = true;
      observer?.disconnect();
      detachList();
      band?.destroy();
      follower.destroy();
      detachDiagrams();
      figure.removeEventListener("click", onClick);
      figure.removeEventListener("pointerdown", onPointerDown);
      figure.removeEventListener("keydown", onKeyDown);
      figure.removeEventListener("pointerover", onPointerOver);
      figure.removeEventListener("pointerout", onPointerOut);
    },
  };
};
