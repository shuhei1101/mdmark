import { renderCodeRaw } from "../code-block/code-block.part.ts";
import type { ResolvedConfig } from "../config.ts";
import { renderLegendItems } from "../diagram/diagram.part.ts";
import { findIconNode } from "../inline-icons.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import { iconNodeSvg, type MdmarkIconNode } from "../shared/icon-node.logic.ts";
import { renderSyntaxWarning } from "../shared/syntax-warning.part.ts";
import { attachMapArchitecture } from "./architecture-view.ts";
import { attachMapAxisGrid } from "./axis-grid-view.ts";
import { attachMapC4 } from "./c4-view.ts";
import {
  collectMapProblems,
  collectPlainMapProblems,
  mermaidIdsOf,
} from "./check.ts";
import { attachMapClass } from "./class-view.ts";
import { parseMapData } from "./data.ts";
import { attachMapEr } from "./er-view.ts";
import { attachMapExport } from "./export.ts";
import { attachMapFlow, type MapFlowHandle } from "./flow-view.ts";
import { parseFlowchart } from "./flowchart.ts";
import { MAP_DEFAULT_ICON } from "./icon-names.ts";
import { attachMapMindmap } from "./mindmap-view.ts";
import { parseSequence, type SequenceMessage } from "./sequence.ts";
import { attachMapSequence } from "./sequence-view.ts";
import { parseMapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";
import { attachMapState } from "./state-view.ts";
import {
  collectMapStructure,
  type MapKindName,
  type MapRangeSource,
  mapKindOf,
} from "./structure.ts";

export { attachMapFlow } from "./flow-view.ts";
export { attachMapSequence } from "./sequence-view.ts";

/** 範囲の要素から、点検に渡す範囲の中身を取り出す */
const sourceOf = (range: HTMLElement): MapRangeSource => {
  const data =
    range.querySelector(".mdmark-map-data")?.textContent ?? undefined;
  return {
    args: range.dataset.mapArgs ?? "",
    mermaid: range.querySelector("code")?.textContent ?? "",
    mermaidCount: 1,
    data,
    dataCount: data === undefined ? 0 : 1,
  };
};

/** 範囲の前に記載の警告を足す。render が配置した警告があれば、その一覧に項目を足す */
const addWarnings = ({
  range,
  messages,
}: {
  range: HTMLElement;
  messages: string[];
}): void => {
  if (messages.length === 0) return;
  const before = range.previousElementSibling;
  if (before?.classList.contains("mdmark-syntax-warning")) {
    let list = before.querySelector("ul");
    if (!list) {
      list = document.createElement("ul");
      before.append(list);
    }
    for (const message of messages) {
      const item = document.createElement("li");
      item.textContent = message;
      list.append(item);
    }
    return;
  }
  range.insertAdjacentHTML(
    "beforebegin",
    renderSyntaxWarning({
      mark: "map",
      message: "の範囲の書き方に誤りがあります。読めた分で描いています。",
      items: messages.map((message) => ({ label: "", message })),
    }),
  );
};

/** 再生を構成図の上でも強調するシーケンス図 */
type SequenceEntry = {
  range: HTMLElement;
  playsOver: number | undefined;
  source: string;
  attach: (
    ...args: [
      onStep: (message: number | undefined) => void,
      follow: (message: number) => void,
    ]
  ) => void;
  /** 構成図の上を強調しているか */
  driving: boolean;
  clear: () => void;
};

/** 範囲を付けるときに集める値 */
type AttachContext = {
  config: ResolvedConfig;
  destroyers: Array<() => void>;
  flows: Map<number, MapFlowHandle>;
  sequences: SequenceEntry[];
  /** 構成図の番号から、その構成図のノードの ID */
  flowIds: Map<number, Set<string>>;
  /** 構成図のノードの `id:` のリンク先を URL に変える、利用側の関数 */
  resolveIdLink: ResolveIdLink | undefined;
  /** 構成図のノードの押下で呼ぶ、map の図のカスタム要素の関数 */
  onNodeClick: ((id: string) => void) | undefined;
  /** 文書の map の図の状態の記録（図の番号の文字列ごと） */
  states: Map<string, Partial<MapState>>;
};

/** マーカーの引数 */
type MapArgs = ReturnType<typeof parseMapArgs>["args"];

/** 範囲の書き方の誤りを、範囲の前の警告にする（render が出した誤りは除く） */
const warnRange = ({
  range,
  context,
}: {
  range: HTMLElement;
  context: {
    source: MapRangeSource;
    config: ResolvedConfig;
    resolveIdLink: ResolveIdLink | undefined;
  };
}): void => {
  const { source, config, resolveIdLink } = context;
  const structure = collectMapStructure(source);
  const known = new Set(structure.problems.map((item) => item.message));
  // render が定義のある注記の ID を入れた範囲だけ、定義の無い注記の参照を確かめる
  const annotations = range.dataset.mapAnnotations;
  addWarnings({
    range,
    messages: collectMapProblems({
      range: {
        ...source,
        annotationIds:
          annotations === undefined
            ? undefined
            : new Set(Object.keys(JSON.parse(annotations) as object)),
      },
      config: config.map,
      options: {
        includeUnknownKeys: false,
        idLinks: { mode: "resolve", resolveIdLink },
      },
    })
      .filter((item) => !known.has(item.message))
      .map((item) => item.message),
  });
};

/** `collapse` の引数を持つ範囲を `details` で包む */
const collapseRange = ({
  range,
  args,
}: {
  range: HTMLElement;
  args: MapArgs;
}): void => {
  if (args.collapse === undefined) return;
  const details = document.createElement("details");
  details.className = "map-collapse";
  if (args.collapse.open !== false) details.open = true;
  const summary = document.createElement("summary");
  summary.textContent = args.collapse.title ?? args.title ?? "";
  range.before(details);
  details.append(summary, range);
};

/** 構成図の上に描く種類ごとの、図を付ける関数 */
const FLOW_BASED: Record<
  string,
  (args: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
      args: MapArgs;
      resolveIdLink?: ResolveIdLink;
      states?: Map<string, Partial<MapState>>;
    };
  }) => MapFlowHandle
> = {
  erDiagram: attachMapEr,
  stateDiagram: attachMapState,
  classDiagram: attachMapClass,
  architecture: attachMapArchitecture,
  C4Context: attachMapC4,
  C4Container: attachMapC4,
  C4Component: attachMapC4,
  C4Dynamic: attachMapC4,
  C4Deployment: attachMapC4,
};

/** 軸と格子の配置で描く種類 */
const AXIS_GRID_KINDS = new Set([
  "gantt",
  "timeline",
  "gitGraph",
  "journey",
  "block",
]);

/** 範囲の外の map の図の、Mermaid の読み取れない行の項目の文（範囲の中の図は空） */
const plainProblemsOf = ({
  range,
  source,
}: {
  range: HTMLElement;
  source: MapRangeSource;
}): string[] =>
  range.dataset.mapPlain === undefined
    ? []
    : collectPlainMapProblems({
        kind: (range.dataset.mapKind ?? "") as MapKindName,
        mermaid: source.mermaid ?? "",
        line: undefined,
      }).map((item) => item.message);

/** 範囲の外の map の図は、Mermaid の読み取れない行だけを図の上の警告にし、読み取れた部分を描く */
const addPlainWarning = ({
  range,
  messages,
}: {
  range: HTMLElement;
  messages: string[];
}): void => {
  if (messages.length === 0) return;
  range.insertAdjacentHTML(
    "afterbegin",
    renderSyntaxWarning({
      mark: "mermaid",
      message: "の図に読み取れない行があります。読み取れた部分で描いています。",
      items: messages.map((message) => ({ label: "", message })),
    }),
  );
};

/** 範囲 1 つに、種類の図を付ける。シーケンス図は構成図を付け終えた後に付ける */
const attachRange = ({
  context,
  range,
}: {
  context: AttachContext;
  range: HTMLElement;
}): void => {
  const { config, destroyers } = context;
  const source = sourceOf(range);
  if (range.dataset.mapPlain === undefined)
    warnRange({
      range,
      context: {
        source,
        config,
        resolveIdLink: context.resolveIdLink,
      },
    });
  const plainProblems = plainProblemsOf({ range, source });
  const { args } = parseMapArgs(range.dataset.mapArgs ?? "");
  collapseRange({ range, args });
  const kind = range.dataset.mapKind ?? "";
  const attach = FLOW_BASED[kind];
  if (kind === "sequenceDiagram") {
    context.sequences.push(
      sequenceEntry({ context, target: { range, args, source } }),
    );
  } else if (kind === "mindmap") {
    destroyers.push(
      attachMapMindmap({
        range,
        config,
        options: { args, states: context.states },
      }).destroy,
    );
  } else if (AXIS_GRID_KINDS.has(kind)) {
    destroyers.push(
      attachMapAxisGrid({
        range,
        config,
        options: { args, states: context.states },
      }).destroy,
    );
  } else if (attach) {
    destroyers.push(
      attach({
        range,
        config,
        options: {
          args,
          resolveIdLink: context.resolveIdLink,
          states: context.states,
        },
      }).destroy,
    );
  } else {
    attachFlowRange({ context, target: { range, args, source } });
  }
  addPlainWarning({ range, messages: plainProblems });
  destroyers.push(
    attachMapExport({
      range,
      options: {
        index: Number(range.dataset.map ?? "0"),
        title: () =>
          range.querySelector(".mdmark-diagram-title")?.textContent ??
          undefined,
      },
    }),
  );
};

/** シーケンス図の範囲を、構成図を付け終えた後に付ける項目にする */
const sequenceEntry = ({
  context,
  target,
}: {
  context: AttachContext;
  target: { range: HTMLElement; args: MapArgs; source: MapRangeSource };
}): SequenceEntry => {
  const { range, args, source } = target;
  const entry: SequenceEntry = {
    range,
    playsOver: undefined,
    source: source.mermaid ?? "",
    driving: false,
    clear: () => {},
    attach: (...[onStep, follow]) => {
      const handle = attachMapSequence({
        range,
        config: context.config,
        options: {
          args,
          onStep,
          follow,
          states: context.states,
        },
      });
      context.destroyers.push(handle.destroy);
      entry.playsOver = handle.playsOver;
      entry.clear = handle.clear;
    },
  };
  return entry;
};

/** 構成図の範囲を付け、番号で引けるようにする */
const attachFlowRange = ({
  context,
  target,
}: {
  context: AttachContext;
  target: { range: HTMLElement; args: MapArgs; source: MapRangeSource };
}): void => {
  const { range, args, source } = target;
  const number = Number(range.dataset.map ?? "0");
  // 構成図の案内を始めたら、この構成図の上で再生しているシーケンス図の強調を解く（構成図の強調は残す）
  const handle = attachMapFlow({
    range,
    config: context.config,
    options: {
      args,
      resolveIdLink: context.resolveIdLink,
      onNodeClick: context.onNodeClick,
      states: context.states,
      onWalk: () => {
        for (const entry of context.sequences) {
          if (entry.playsOver !== number || !entry.driving) continue;
          entry.driving = false;
          entry.clear();
        }
      },
    },
  });
  context.flows.set(number, handle);
  context.flowIds.set(
    number,
    new Set(parseFlowchart(source.mermaid ?? "").nodes.map((node) => node.id)),
  );
  context.destroyers.push(handle.destroy);
};

/** シーケンス図の再生で進めたメッセージを、plays_over で指した構成図の上でも強調する */
const linkSequence = ({
  context,
  entry,
}: {
  context: AttachContext;
  entry: SequenceEntry;
}): void => {
  const sequence = parseSequence(entry.source);
  let target: MapFlowHandle | undefined;
  let missing = new Set<string>();
  /** plays_over で指した構成図（構成図を付け終えた後に引く） */
  const targetOf = () => {
    target ??=
      entry.playsOver === undefined
        ? undefined
        : context.flows.get(entry.playsOver);
    return target;
  };
  /** 構成図に無い相手のメッセージか */
  const outside = (item: SequenceMessage): boolean =>
    missing.has(item.from) || missing.has(item.to);
  entry.attach(
    (message) => {
      const flow = targetOf();
      if (!flow) return;
      const item =
        message === undefined ? undefined : sequence.messages[message];
      // 構成図に無い相手のメッセージでは、構成図の強調を解く
      if (item === undefined || outside(item)) {
        if (entry.driving) flow.clearFocus();
        entry.driving = false;
      } else {
        entry.driving = true;
        flow.focus({ nodes: [item.from, item.to], wires: [] });
      }
    },
    // メッセージへ移ったら、構成図の図の枠の中も送り手と受け手のノードが収まる倍率と位置へ移す（構成図に無い相手のメッセージは除く）
    (message) => {
      const item = sequence.messages[message];
      if (item === undefined || outside(item)) return;
      const target = targetOf();
      target?.resumeFollow();
      target?.follow([item.from, item.to]);
    },
  );
  // plays_over で指した構成図に無い参加者を、シーケンス図の前の書き方の警告にする
  const ids =
    entry.playsOver === undefined
      ? undefined
      : context.flowIds.get(entry.playsOver);
  if (ids === undefined) return;
  missing = new Set(
    sequence.participants.map((item) => item.id).filter((id) => !ids.has(id)),
  );
  if (missing.size > 0)
    addWarnings({
      range: entry.range,
      messages: [
        `構成図に無い相手 ${[...missing].map((id) => `\`${id}\``).join("・")} のメッセージは、構成図の上では強調しません。構成図のノードの ID にそろえてください。`,
      ],
    });
};

/** map の図を付けるときに利用側から受け取る関数 */
export type MapHooks = {
  /** `mount` の `resolveIdLink`。構成図のノードの `id:` のリンク先を URL に変える */
  resolveIdLink?: ResolveIdLink;
  /** map の図のカスタム要素だけが指定する。構成図のノードの押下・Enter で、今の選択と強調に加えてノードの Mermaid の ID で呼ぶ。`mount` は指定しない */
  onNodeClick?: (id: string) => void;
  /** map の図のカスタム要素だけが指定する、変更前の Mermaid。差分を計画した変更として描く */
  before?: string | undefined;
  /** map の図のカスタム要素だけが指定する。図の枠に Raw の切り替えのボタンを配置する */
  raw?: boolean | undefined;
  /** map の図のカスタム要素だけが指定する。図の上のホイールで拡大・縮小する */
  wheelZoom?: boolean | undefined;
  /** `mount` の `opts.icons`。まとめていない名前の図のアイコンを先にここから探す */
  icons?: Record<string, MdmarkIconNode> | undefined;
  /** `mount` が指定する図の状態の記録。省くと `attachMap` ごとに空の記録を作る */
  states?: Map<string, Partial<MapState>> | undefined;
};

/** 変更前と今の Mermaid の差分（`unavailable` は差分を出せない理由） */
export type MapSourceDiff =
  | {
      kind: "diff";
      changes: Record<string, "added" | "removed">;
      removedSource: string;
    }
  | { kind: "unavailable"; reason: string };

/** Mermaid の図の種類のノード・線の ID と読み取りの誤り */
const idsOfSource = ({
  kind,
  mermaid,
}: {
  kind: MapKindName;
  mermaid: string;
}) =>
  mermaidIdsOf({
    kind,
    source: {
      mermaid,
      line: undefined,
      data: parseMapData(undefined).data,
      idLinks: { mode: "skip" },
    },
  });

/** 変更前と今の Mermaid のノード・線を ID で比べ、今にだけあるものを `added`、変更前にだけあるものを `removed` にした対応と、変更前にだけある行を今の Mermaid の末尾に加えた Mermaid を返却する */
export const diffMapSources = (options: {
  before: string;
  source: string;
}): MapSourceDiff => {
  const { before, source } = options;
  const kind = mapKindOf(source);
  const beforeKind = mapKindOf(before);
  if (kind === undefined || beforeKind !== kind) {
    return {
      kind: "unavailable",
      reason: "変更前の図の種類が今の図と違うため、差分を表示できません。",
    };
  }
  const old = idsOfSource({ kind, mermaid: before });
  if (old.problems.length > 0) {
    return {
      kind: "unavailable",
      reason: "変更前の Mermaid を読み込めないため、差分を表示できません。",
    };
  }
  const now = idsOfSource({ kind, mermaid: source });
  const changes: Record<string, "added" | "removed"> = {};
  for (const id of now.ids) {
    if (!old.ids.has(id)) changes[id] = "added";
  }
  const removed = [...old.ids].filter((id) => !now.ids.has(id));
  for (const id of removed) changes[id] = "removed";
  const [header = "", ...lines] = before.split(/\r?\n/);
  const sourceLines = new Set(source.split(/\r?\n/).map((line) => line.trim()));
  const removedLines = lines.filter((line) => {
    if (line.trim() === "" || sourceLines.has(line.trim())) return false;
    const { ids } = idsOfSource({ kind, mermaid: `${header}\n${line}` });
    return removed.some((id) => ids.has(id));
  });
  const removedSource =
    removedLines.length === 0
      ? source
      : `${source.replace(/\s*$/, "")}\n${removedLines.join("\n")}\n`;
  return { kind: "diff", changes, removedSource };
};

/** 補足の JSON をオブジェクトとして読む（読めなければ空のオブジェクト） */
const readDataObject = (text: string): Record<string, unknown> => {
  if (text.trim() === "") return {};
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

/** 補足の `changes`（オブジェクトでなければ空） */
const changesOf = (data: Record<string, unknown>): Record<string, unknown> =>
  typeof data.changes === "object" && data.changes !== null
    ? (data.changes as Record<string, unknown>)
    : {};

/** 範囲の補足の要素。無ければ隠した `pre.mdmark-map-data` を範囲の末尾に作る */
const mapDataElementOf = (range: HTMLElement): HTMLElement => {
  const found = range.querySelector<HTMLElement>(".mdmark-map-data");
  if (found) {
    return found;
  }
  const created = document.createElement("pre");
  created.className = "mdmark-map-data";
  created.hidden = true;
  range.append(created);
  return created;
};

/** 差分を計画した変更として範囲の Mermaid と補足に入れる（補足の `changes` が同じ ID を指せば補足を優先する）。差分を出せなければ理由を範囲の前の記載の警告にする。差分を入れたかを返却する */
const applyDiff = ({
  range,
  before,
}: {
  range: HTMLElement;
  before: string;
}): boolean => {
  const code = range.querySelector("code");
  const source = code?.textContent ?? "";
  const diff = diffMapSources({ before, source });
  if (diff.kind === "unavailable") {
    addWarnings({ range, messages: [diff.reason] });
    return false;
  }
  if (code) code.textContent = diff.removedSource;
  const dataElement = mapDataElementOf(range);
  const data = readDataObject(dataElement.textContent ?? "");
  const merged: Record<string, unknown> = {};
  for (const [id, type] of Object.entries(diff.changes)) merged[id] = { type };
  Object.assign(merged, changesOf(data));
  dataElement.textContent = JSON.stringify({
    version: 1,
    ...data,
    changes: merged,
  });
  return true;
};

/** 描いた図の枠に、差分の凡例・Raw のボタン・ホイールでの拡大縮小を付ける */
const decorateFrame = ({
  range,
  options,
}: {
  range: HTMLElement;
  options: { diff: boolean; raw: boolean; wheelZoom: boolean; source: string };
}): void => {
  const figure = range.querySelector<HTMLElement>("figure.mdmark-diagram");
  if (!figure) return;
  if (options.diff) {
    const legend = figure.querySelector<HTMLElement>(".mdmark-diagram-legend");
    legend?.insertAdjacentHTML(
      "beforeend",
      renderLegendItems({
        id: "",
        items: [
          { sample: "change-added", label: "追加したもの" },
          { sample: "change-removed", label: "削除したもの" },
        ],
      }),
    );
    legend?.removeAttribute("hidden");
  }
  if (options.wheelZoom) figure.setAttribute("data-wheel-zoom", "");
  const zoomGroup = figure.querySelector(
    '.mdmark-diagram-tools [data-group="zoom"]',
  );
  if (options.raw && zoomGroup) {
    figure.dataset.rawSource = options.source;
    zoomGroup.insertAdjacentHTML(
      "beforebegin",
      `<div class="mdmark-diagram-tools-group" data-group="raw">${renderCodeRaw({ pressed: false })}</div>`,
    );
  }
};

/** Lucide に無い名前の図のアイコンの、記載の警告の項目の文 */
const missingMapIconMessage = (name: string): string =>
  `アイコン \`${name}\` は Lucide に無いアイコンの名前です。https://lucide.dev/icons/ で名前を確認してください。既定のアイコンで描いています。`;

/** 名前ごとのアイコンの形状を探した結果（`undefined` は Lucide に無い名前、`null` は読み込めなかった名前） */
type IconLookup = Promise<MdmarkIconNode | undefined | null>;

/** 図を描くたびに、中が空の図のアイコンへ形状を入れる。名前ごとに 1 回だけ探し、Lucide に無い名前は既定のアイコンを入れて図の前の記載の警告に項目を足す。付けた監視を解除する関数を返却する */
const attachMapIcons = ({
  root,
  icons,
}: {
  root: HTMLElement;
  icons: Record<string, MdmarkIconNode>;
}): (() => void) => {
  /** 片付けておらず、描いた図に残っていて、まだ形状を入れていない場所か */
  const writable = (element: HTMLElement): boolean =>
    alive && element.isConnected && element.childElementCount === 0;
  /** Lucide に無い名前を、範囲ごとに名前ごとに 1 件だけ図の前の記載の警告にする */
  const warnMissing = ({
    element,
    name,
  }: {
    element: HTMLElement;
    name: string;
  }): void => {
    const range = element.closest<HTMLElement>("div.mdmark-map");
    if (!range) return;
    const names = warned.get(range) ?? new Set<string>();
    warned.set(range, names);
    if (names.has(name)) return;
    names.add(name);
    addWarnings({ range, messages: [missingMapIconMessage(name)] });
  };
  const lookups = new Map<string, IconLookup>();
  const warned = new WeakMap<HTMLElement, Set<string>>();
  let alive = true;
  /** 名前の形状を探す（同じ名前は前の結果を使用する） */
  const lookup = (name: string): IconLookup => {
    let found = lookups.get(name);
    if (found === undefined) {
      found = findIconNode({ name, icons }).then((result) =>
        result.node !== undefined
          ? result.node
          : result.notFound
            ? undefined
            : null,
      );
      lookups.set(name, found);
    }
    return found;
  };
  /** 中が空のアイコンの場所に形状を入れる */
  const fill = (element: HTMLElement): void => {
    const name = element.dataset.icon ?? "";
    if (name === "" || element.childElementCount > 0) return;
    void lookup(name).then(async (node) => {
      if (!writable(element)) return;
      if (node === null) {
        console.error(`mdmark: map の図のアイコンを読み込めません: ${name}`);
        return;
      }
      const shape = node ?? (await lookup(MAP_DEFAULT_ICON));
      if (!writable(element) || !shape) return;
      element.innerHTML = iconNodeSvg(shape);
      if (node === undefined) warnMissing({ element, name });
    });
  };
  const scan = (): void => {
    for (const element of root.querySelectorAll<HTMLElement>(
      "div.mdmark-map span.mdmark-map-icon[data-icon]:empty",
    ))
      fill(element);
  };
  scan();
  const observer = new MutationObserver(scan);
  observer.observe(root, { childList: true, subtree: true });
  return () => {
    alive = false;
    observer.disconnect();
  };
};

/** `root` の中の `div.mdmark-map` ごとに、種類で構成図かシーケンス図を付け、案内と再生をつなぎ、片付ける関数を返す */
export const attachMap = ({
  root,
  config,
  hooks = {},
}: {
  root: HTMLElement;
  config: ResolvedConfig;
  hooks?: MapHooks;
}): (() => void) => {
  const context: AttachContext = {
    config,
    destroyers: [],
    flows: new Map(),
    sequences: [],
    flowIds: new Map(),
    resolveIdLink: hooks.resolveIdLink,
    onNodeClick: hooks.onNodeClick,
    states: hooks.states ?? new Map(),
  };
  for (const range of root.querySelectorAll<HTMLElement>("div.mdmark-map")) {
    const source = range.querySelector("code")?.textContent ?? "";
    const diff =
      hooks.before === undefined
        ? false
        : applyDiff({ range, before: hooks.before });
    attachRange({ context, range });
    decorateFrame({
      range,
      options: {
        diff,
        raw: hooks.raw === true,
        wheelZoom: hooks.wheelZoom === true,
        source,
      },
    });
  }
  for (const entry of context.sequences) linkSequence({ context, entry });
  context.destroyers.push(attachMapIcons({ root, icons: hooks.icons ?? {} }));
  return () => {
    for (const destroy of context.destroyers.splice(0)) destroy();
  };
};
