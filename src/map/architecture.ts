import {
  toMultilineLabel,
  toSingleLineLabel,
} from "../shared/label-lines.logic.ts";
import { entryOf, oneOf } from "../shared/narrow.logic.ts";
import { readQuotedText } from "../shared/quoted-text.logic.ts";
import type { Flowchart, FlowEdge, FlowGroup, FlowNode } from "./flowchart.ts";
import { lucideIconOf, MAP_ICON_NAMES } from "./icon-names.ts";
import type { MapOverride } from "./layout.ts";
import { MAP_ARCH, type MapArchEdge, mapClosedGroupSize } from "./map.part.ts";
import type { MapKind, MapProblem } from "./spec.ts";

/** architecture-beta の組み込みのアイコンの名前 */
const ARCH_ICONS = ["cloud", "database", "disk", "internet", "server"] as const;

/** architecture-beta のアイコンの名前（組み込みの 5 種類か、`:` を含む外部のアイコン集の名前を記載したまま） */
export type ArchIcon = string;

/** group */
export type ArchGroup = {
  id: string;
  icon: ArchIcon | undefined;
  title: string;
  parent: string | undefined;
};

/** service と junction */
export type ArchService = {
  id: string;
  icon: ArchIcon | undefined;
  label: string;
  parent: string | undefined;
  junction: boolean;
};

/** 線（`id` は記載順の `r{番号}`）。`head` は矢じりを付ける端 */
export type ArchEdge = MapArchEdge & {
  head: "none" | "end" | "start" | "both";
};

/** parseArchitecture の戻り値 */
export type ArchitectureDiagram = {
  groups: ArchGroup[];
  services: ArchService[];
  edges: ArchEdge[];
  /** `align row|column {ID} …` で同じ段か同じ列にそろえる ID */
  aligns: Array<{ axis: "row" | "column"; ids: string[] }>;
  problems: MapProblem[];
};

/** アーキテクチャ図のノードの種類（設定の map.kinds に重ねる。キーは設定と重ならない名前） */
export const MAP_ARCH_KINDS: Record<string, MapKind> = {
  "mdmark-arch-service": { shape: "rounded" },
  "mdmark-arch-junction": { shape: "rounded" },
  ...Object.fromEntries(
    ARCH_ICONS.map((name) => [
      `mdmark-arch-${name}`,
      { icon: MAP_ICON_NAMES[name], shape: "rounded" as const },
    ]),
  ),
};

/** group のタイトルの行の、アイコン（14px）とタイトルとの間（2px）の幅 */
const GROUP_ICON_ASIDE = 16;

const ID = "[A-Za-z0-9_\\u0080-\\uffff-]+";
const SIDES = { L: "left", R: "right", T: "top", B: "bottom" } as const;
/** group・service の行の、名前の開きの括弧まで */
const ITEM_HEAD_RE = new RegExp(
  `^(group|service)\\s+(${ID})(?:\\(([\\w:-]+)\\))?\\[`,
);
/** group・service の行の、名前の閉じの括弧から後ろ */
const ITEM_TAIL_RE = new RegExp(`^\\](?:\\s+in\\s+(${ID}))?$`);
const ALIGN_RE = new RegExp(`^align\\s+(row|column)((?:\\s+${ID})+)$`);
const JUNCTION_RE = new RegExp(`^junction\\s+(${ID})(?:\\s+in\\s+(${ID}))?$`);
const EDGE_RE = new RegExp(
  `^(${ID})(\\{group\\})?:([LRTB])\\s*(<?)--(>?)\\s*([LRTB]):(${ID})(\\{group\\})?$`,
);
/** 読んで捨てる行 */
const IGNORED_RE = /^(accTitle|accDescr|title)\b/;

/** 読めない行の項目 */
const invalid = ({
  line,
  message,
}: {
  line: number;
  message: string;
}): MapProblem => ({
  kind: "map_invalid",
  line,
  message,
});

/** 読めない行の項目の文 */
const unreadableText = ({ line, raw }: { line: number; raw: string }): string =>
  `${String(line + 1)} 行目 \`${raw.trim()}\` を読めません。Mermaid の architecture-beta の記法（\`{ID}:R --> L:{ID}\` など）で記載してください。`;

/** 対応表に無い外部のアイコン集の名前の項目の文 */
const unknownIconText = (icon: string): string =>
  `アイコン \`${icon}\` は描けないため、既定のアイコンで描いています。対応表にある名前（\`fa:user\`・\`logos:aws-s3\` など）を記載してください。`;

/** 知らないアイコンの項目の文 */
const iconText = ({ line, icon }: { line: number; icon: string }): string =>
  `${String(line + 1)} 行目のアイコン \`${icon}\` は描けません。\`cloud\`・\`database\`・\`disk\`・\`internet\`・\`server\` のどれかにしてください。`;

/** アイコンの名前（組み込みの 5 種類と `:` を含む名前。ほかは `undefined`） */
const iconOf = (name: string | undefined): ArchIcon | undefined =>
  name !== undefined && (oneOf(ARCH_ICONS)(name) || name.includes(":"))
    ? name
    : undefined;

/** 矢じりを付ける端 */
const headOf = ({
  tail,
  head,
}: {
  tail: boolean;
  head: boolean;
}): ArchEdge["head"] => {
  if (tail && head) return "both";
  if (head) return "end";
  return tail ? "start" : "none";
};

/** 記載したアイコンの名前の項目を足す。知らない名前は `map_invalid`、対応表に無い外部のアイコン集の名前は同じ名前を 1 件だけ `map_unknown_icon` にする */
const checkIcon = ({
  diagram,
  item,
}: {
  diagram: ArchitectureDiagram;
  item: {
    written: string | undefined;
    icon: ArchIcon | undefined;
    line: number;
  };
}): void => {
  const { written, icon, line } = item;
  if (written !== undefined && icon === undefined) {
    diagram.problems.push(
      invalid({ line, message: iconText({ line, icon: written }) }),
    );
    return;
  }
  if (
    icon === undefined ||
    !icon.includes(":") ||
    lucideIconOf({ name: icon }).known
  )
    return;
  const reported = diagram.problems.some(
    (problem) =>
      problem.kind === "map_unknown_icon" &&
      problem.message.includes(`\`${icon}\``),
  );
  if (!reported)
    diagram.problems.push({
      kind: "map_unknown_icon",
      line,
      message: unknownIconText(icon),
    });
};

/** 名前（全体を引用符で囲んだ名前は中の文字）と、その後ろの文字。閉じる引用符が無ければ `undefined` */
const readItemName = (
  text: string,
): { name: string; rest: string } | undefined => {
  const quoted = readQuotedText(text);
  if (/^["']/.test(text) && !quoted) return undefined;
  if (quoted && text[quoted.length] === "]")
    return { name: quoted.value, rest: text.slice(quoted.length) };
  // 引用符が無いか、名前の一部のみを囲むときは、記載したままの文字にする
  const name = /^[^\]]*/.exec(text)?.[0] ?? "";
  return { name, rest: text.slice(name.length) };
};

/** group・service の行を読む。読めた行なら `true` */
const readItem = ({
  diagram,
  context,
}: {
  diagram: ArchitectureDiagram;
  context: { text: string; line: number };
}): boolean => {
  const match = ITEM_HEAD_RE.exec(context.text);
  if (!match?.[1] || !match[2]) return false;
  const named = readItemName(context.text.slice(match[0].length));
  const tail = ITEM_TAIL_RE.exec(named?.rest ?? "");
  if (!named || !tail) return false;
  const icon = iconOf(match[3]);
  checkIcon({ diagram, item: { written: match[3], icon, line: context.line } });
  if (match[1] === "group")
    diagram.groups.push({
      id: match[2],
      icon,
      title: toMultilineLabel(named.name),
      parent: tail[1],
    });
  else
    diagram.services.push({
      id: match[2],
      icon,
      label: toMultilineLabel(named.name),
      parent: tail[1],
      junction: false,
    });
  return true;
};

/** 線の行を読む。読めた行なら `true` */
const readEdge = ({
  diagram,
  text,
}: {
  diagram: ArchitectureDiagram;
  text: string;
}): boolean => {
  const match = EDGE_RE.exec(text);
  const fromSide = entryOf({ table: SIDES, key: match?.[3] ?? "" });
  const toSide = entryOf({ table: SIDES, key: match?.[6] ?? "" });
  if (!match?.[1] || !match[7] || !fromSide || !toSide) return false;
  diagram.edges.push({
    id: `r${String(diagram.edges.length + 1)}`,
    from: match[1],
    fromSide,
    fromGroup: match[2] !== undefined,
    to: match[7],
    toSide,
    toGroup: match[8] !== undefined,
    head: headOf({ tail: match[4] === "<", head: match[5] === ">" }),
  });
  return true;
};

/** `in` が無い group を指す行の項目 */
const parentProblems = ({
  diagram,
  lines,
}: {
  diagram: ArchitectureDiagram;
  lines: Map<string, number>;
}): MapProblem[] => {
  const groups = new Set(diagram.groups.map((group) => group.id));
  return [...diagram.groups, ...diagram.services].flatMap((item) => {
    if (item.parent === undefined || groups.has(item.parent)) return [];
    const line = lines.get(item.id) ?? 0;
    return [
      invalid({
        line,
        message: `${String(line + 1)} 行目の \`in ${item.parent}\` が指す group がありません。group の ID を修正してください。`,
      }),
    ];
  });
};

/** `align row|column {ID} …` の行を読む。読めた行なら `true` */
const readAlign = ({
  diagram,
  text,
}: {
  diagram: ArchitectureDiagram;
  text: string;
}): boolean => {
  const align = ALIGN_RE.exec(text);
  if (!align?.[1] || !align[2]) return false;
  diagram.aligns.push({
    axis: align[1] === "row" ? "row" : "column",
    ids: align[2].trim().split(/\s+/),
  });
  return true;
};

/** junction の行を読む。読めた行なら `true` */
const readJunction = ({
  diagram,
  text,
}: {
  diagram: ArchitectureDiagram;
  text: string;
}): boolean => {
  const junction = JUNCTION_RE.exec(text);
  if (!junction?.[1]) return false;
  diagram.services.push({
    id: junction[1],
    icon: undefined,
    label: "",
    parent: junction[2],
    junction: true,
  });
  return true;
};

/** `architecture-beta` の Mermaid を、group・service・junction・線と読めない行の項目に読む */
export const parseArchitecture = (source: string): ArchitectureDiagram => {
  const diagram: ArchitectureDiagram = {
    groups: [],
    services: [],
    edges: [],
    aligns: [],
    problems: [],
  };
  const lines = new Map<string, number>();
  for (const [line, raw] of source.split("\n").entries()) {
    const text = raw.replace(/%%.*$/, "").trim();
    if (line === 0 || text === "" || IGNORED_RE.test(text)) continue;
    const count = diagram.groups.length + diagram.services.length;
    if (
      !readAlign({ diagram, text }) &&
      !readJunction({ diagram, text }) &&
      !readItem({ diagram, context: { text, line } }) &&
      !readEdge({ diagram, text })
    )
      diagram.problems.push(
        invalid({ line, message: unreadableText({ line, raw }) }),
      );
    const added = [...diagram.groups, ...diagram.services].slice(count);
    for (const item of added) lines.set(item.id, line);
  }
  diagram.problems.push(...parentProblems({ diagram, lines }));
  return diagram;
};

/** 左右の辺でつなぐ線か（右の辺を持つ側を元にする） */
const horizontal = (edge: ArchEdge): boolean =>
  (edge.fromSide === "left" || edge.fromSide === "right") &&
  (edge.toSide === "left" || edge.toSide === "right");

/** 上下の辺でつなぐ線か */
const vertical = (edge: ArchEdge): boolean =>
  (edge.fromSide === "top" || edge.fromSide === "bottom") &&
  (edge.toSide === "top" || edge.toSide === "bottom");

/** service と junction をノード、group をグループ、線を構成図の線にした左から右の構成図の入力と、段と並びの上書き */
export const architectureToFlowchart = (
  diagram: ArchitectureDiagram,
): {
  chart: Flowchart;
  overrides: Record<string, MapOverride>;
  kinds: Record<string, MapKind>;
} => {
  const kinds: Record<string, MapKind> = { ...MAP_ARCH_KINDS };
  for (const service of diagram.services)
    if (service.icon?.includes(":") === true)
      kinds[`mdmark-arch-${service.icon}`] = {
        icon: lucideIconOf({ name: service.icon }).icon,
        shape: "rounded",
      };
  const nodes: FlowNode[] = diagram.services.map((service) => ({
    id: service.id,
    label: service.label,
    shape: "rounded",
    classes: [
      service.junction
        ? "mdmark-arch-junction"
        : `mdmark-arch-${service.icon ?? "service"}`,
    ],
    parent: service.parent,
  }));
  const groups: FlowGroup[] = diagram.groups.map((group) => ({
    id: group.id,
    title: group.title,
    parent: group.parent,
    direction: undefined,
  }));
  // 閉じた group のノードは、アイコン・タイトル・「service {数} 件」が収まる大きさにし、開いた group はタイトルの行のアイコンの幅を空ける
  const overrides: Record<string, MapOverride> = Object.fromEntries(
    diagram.groups.map((group) => [
      group.id,
      {
        size: mapClosedGroupSize(`${toSingleLineLabel(group.title)}　`),
        ...(group.icon === undefined ? {} : { titleAside: GROUP_ICON_ASIDE }),
      },
    ]),
  );
  for (const service of diagram.services)
    if (service.junction)
      overrides[service.id] = {
        size: { w: MAP_ARCH.junction, h: MAP_ARCH.junction },
      };
  let order = 0;
  const edges: FlowEdge[] = diagram.edges.map((edge) => {
    // 左右の辺でつなぐ 2 つは、右の辺を持つ側を左の段に置く
    const swap = horizontal(edge) && edge.fromSide === "left";
    if (vertical(edge)) {
      // 上下の辺でつなぐ 2 つは同じ段に並べ、下の辺を持つ側を上に置く
      const [upper, lower] =
        edge.fromSide === "bottom"
          ? [edge.from, edge.to]
          : [edge.to, edge.from];
      overrides[edge.id] = { rankless: true };
      overrides[upper] = {
        ...overrides[upper],
        order: overrides[upper]?.order ?? order++,
      };
      overrides[lower] = { ...overrides[lower], align: upper, order: order++ };
    }
    return {
      id: edge.id,
      from: swap ? edge.to : edge.from,
      to: swap ? edge.from : edge.to,
      arrow: "---",
      both: false,
      label: undefined,
    };
  });
  // `align column` は同じ段（左から右の図の同じ列）、`align row` は段の中の同じ並びにそろえる
  diagram.aligns.forEach((...[align, index]) => {
    const [first, ...rest] = align.ids;
    if (first === undefined) return;
    for (const id of rest)
      overrides[id] =
        align.axis === "column"
          ? { ...overrides[id], align: first }
          : { ...overrides[id], order: overrides[id]?.order ?? order + index };
    if (align.axis === "row")
      overrides[first] = {
        ...overrides[first],
        order: overrides[first]?.order ?? order + index,
      };
  });
  return {
    chart: {
      direction: "LR",
      nodes,
      groups,
      edges,
      links: {},
      linkLines: {},
      problems: diagram.problems,
    },
    overrides,
    kinds,
  };
};
