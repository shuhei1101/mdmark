import { isRecord, oneOf } from "../shared/narrow.logic.ts";
import { parseArchitecture } from "./architecture.ts";
import {
  type AxisGrid,
  axisGridItemOf,
  gitBranchCommits,
  parseAxisGrid,
} from "./axis-grid.ts";
import { parseC4 } from "./c4.ts";
import { parseClassDiagram } from "./class-diagram.ts";
import { type MapData, parseMapData } from "./data.ts";
import { parseErDiagram } from "./er.ts";
import {
  type MapIdLinks,
  mapLinkProblems,
  parseFlowchart,
} from "./flowchart.ts";
import { lucideIconOf } from "./icon-names.ts";
import { lucideIconNames } from "./lucide-names.ts";
import { parseMindmap } from "./mindmap.ts";
import { parseSequence } from "./sequence.ts";
import {
  MAP_ARG_KEYS,
  type MapProblem,
  type ResolvedMapConfig,
} from "./spec.ts";
import { parseStateDiagram } from "./state-diagram.ts";
import {
  collectMapStructure,
  type MapKindName,
  type MapRangeSource,
} from "./structure.ts";

export {
  collectMapStructure,
  type MapKindName,
  type MapRangeSource,
  mapKindOf,
} from "./structure.ts";

/** 補足が指す無い ID の項目の、図の種類ごとの修正方法 */
const REF_HINTS = {
  flowchart: "Mermaid のノード・線・グループの ID にしてください。",
  sequenceDiagram:
    "Mermaid の参加者の ID か、メッセージ・ブロックの番号にしてください。",
  erDiagram:
    "テーブル名・`{テーブル}.{列}`・関連の記載順の `r{番号}`・分類の ID にしてください。",
  stateDiagram: "状態の ID か、遷移の ID を記載順の `t{番号}` にしてください。",
  classDiagram:
    "クラス名・`{クラス名}.{メンバー名}`・`namespace` の ID・関係の記載順の `r{番号}` にしてください。",
  architecture:
    "service・group・junction の ID か、線の記載順の `r{番号}` にしてください。",
  C4Context:
    "要素・境界の別名（第 1 引数）か、関係の記載順の `r{番号}` にしてください。",
  C4Container:
    "要素・境界・配置先のノードの別名（第 1 引数）か、関係の記載順の `r{番号}` にしてください。",
  C4Component:
    "要素・境界・配置先のノードの別名（第 1 引数）か、関係の記載順の `r{番号}` にしてください。",
  C4Dynamic:
    "要素・境界・配置先のノードの別名（第 1 引数）か、関係の記載順の `r{番号}` にしてください。",
  C4Deployment:
    "要素・境界・配置先のノードの別名（第 1 引数）か、関係の記載順の `r{番号}` にしてください。",
  mindmap: "項目の ID か、ID を持たない項目の表示する文字にしてください。",
  gantt:
    "タスクの ID か、ID を持たないタスクの名前か、section の名前にしてください。",
  timeline: "期間か出来事の文か、section の名前にしてください。",
  gitGraph:
    "commit の `id:` か、`id:` を持たない commit の `msg:` か記載順の `c{番号}` か、ブランチ名にしてください。",
  journey: "タスク名か、section の名前にしてください。",
  block: "ブロックの ID か、入れ子のブロックの ID にしてください。",
} as const satisfies Record<MapKindName, string>;

/** map の図の種類の名前か */
export const isMapKindName = (value: unknown): value is MapKindName =>
  typeof value === "string" && Object.hasOwn(REF_HINTS, value);

/** ER 図の補足の groups の、無いテーブル・無い親・2 つの分類に入るテーブル・テーブル名と同じ分類の ID の項目 */
const groupProblems = ({
  data,
  tables,
  lineOf,
}: {
  data: MapData;
  tables: Set<string>;
  lineOf: (path: string) => number | undefined;
}): MapProblem[] => {
  const problems: MapProblem[] = [];
  const owner = new Map<string, string>();
  for (const [id, group] of Object.entries(data.groups)) {
    const path = `groups.${id}`;
    if (tables.has(id))
      problems.push({
        kind: "map_invalid_value",
        line: lineOf(path),
        message: `分類の ID \`${id}\` がテーブル名と同じです。分類の ID を付け直してください。`,
      });
    for (const table of group.tables) {
      const first = owner.get(table);
      if (!tables.has(table))
        problems.push({
          kind: "map_unknown_ref",
          line: lineOf(`${path}.tables`),
          message: `補足の \`${path}.tables\` の \`${table}\` が Mermaid のテーブルにありません。テーブル名にしてください。`,
        });
      else if (first !== undefined)
        problems.push({
          kind: "map_invalid_value",
          line: lineOf(`${path}.tables`),
          message: `テーブル \`${table}\` が分類 \`${first}\` と \`${id}\` の 2 つに入っています。1 つの分類にだけ入れてください。`,
        });
      else owner.set(table, id);
    }
    if (group.parent !== undefined && !(group.parent in data.groups))
      problems.push({
        kind: "map_unknown_ref",
        line: lineOf(`${path}.parent`),
        message: `補足の \`${path}.parent\` の \`${group.parent}\` が補足の分類にありません。分類の ID にしてください。`,
      });
  }
  return problems;
};

/** 項目の行を、範囲の開きのマーカーからの行にずらす（`offset` が無ければ行を持たせたまま） */
const shiftProblems = ({
  items,
  offset,
}: {
  items: MapProblem[];
  offset: number | undefined;
}): MapProblem[] =>
  items.map((item) =>
    item.line === undefined || offset === undefined
      ? { ...item, line: item.line === undefined ? undefined : item.line }
      : { ...item, line: item.line + offset },
  );

/** Mermaid が持つ ID と、その読み取りの項目 */
export type MermaidIds = {
  /** ノード・線・グループ・参加者などの ID */
  ids: Set<string>;
  /** 線・関連・遷移の ID */
  edgeIds: Set<string>;
  /** ノードのクラス */
  classes: Set<string>;
  /** ER 図のテーブル名 */
  tables: Set<string>;
  /** マインドマップと軸と格子の配置の図の、ID を持たない 2 つ以上の項目が使う表示する文字（と 2 つ以上の section が使う名前） */
  ambiguous: ReadonlySet<string>;
  /** commit を持たず、図に描かない Git グラフのブランチ名（同じ文字の commit があるものを除く） */
  emptyBranches: Set<string>;
  /** 軸と格子の配置の図の読み取り結果 */
  grid?: AxisGrid;
  /** Mermaid の読み取りの項目（範囲の開きのマーカーからの行） */
  problems: MapProblem[];
  /** ノードのリンク先の項目 */
  linkProblems: MapProblem[];
};

/** 空の `MermaidIds` */
const emptyMermaidIds = (problems: MapProblem[]): MermaidIds => ({
  ids: new Set(),
  edgeIds: new Set(),
  classes: new Set(),
  tables: new Set(),
  ambiguous: new Set(),
  emptyBranches: new Set(),
  problems,
  linkProblems: [],
});

/** フローチャートの ID */
const flowchartIds = ({
  mermaid,
  line,
  idLinks,
}: {
  mermaid: string;
  line: number | undefined;
  idLinks: MapIdLinks;
}) => {
  const chart = parseFlowchart(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: chart.problems, offset: line }),
  );
  found.linkProblems.push(
    ...shiftProblems({
      items: mapLinkProblems({
        links: chart.links,
        idLinks,
        lines: chart.linkLines,
      }).problems,
      offset: line,
    }),
  );
  for (const node of chart.nodes) {
    found.ids.add(node.id);
    for (const name of node.classes) found.classes.add(name);
  }
  for (const group of chart.groups) found.ids.add(group.id);
  for (const edge of chart.edges) {
    found.ids.add(edge.id);
    found.edgeIds.add(edge.id);
  }
  return found;
};

/** ER 図の ID（補足の分類の ID を含む） */
const erIds = ({
  mermaid,
  line,
  data,
}: {
  mermaid: string;
  line: number | undefined;
  data: MapData;
}): MermaidIds => {
  const er = parseErDiagram(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: er.problems, offset: line }),
  );
  for (const table of er.tables) {
    found.ids.add(table.name);
    found.tables.add(table.name);
    for (const column of table.columns)
      found.ids.add(`${table.name}.${column.name}`);
  }
  for (const relation of er.relations) {
    found.ids.add(relation.id);
    found.edgeIds.add(relation.id);
  }
  for (const id of Object.keys(data.groups)) found.ids.add(id);
  for (const group of er.groups) found.ids.add(group.id);
  return found;
};

/** 状態遷移図の ID */
const stateIds = ({
  mermaid,
  line,
}: {
  mermaid: string;
  line: number | undefined;
}): MermaidIds => {
  const diagram = parseStateDiagram(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: diagram.problems, offset: line }),
  );
  for (const state of diagram.states) found.ids.add(state.id);
  for (const composite of diagram.composites) found.ids.add(composite.id);
  for (const transition of diagram.transitions) {
    found.ids.add(transition.id);
    found.edgeIds.add(transition.id);
  }
  return found;
};

/** 線の ID を `found` に加える */
const addEdgeIds = ({
  found,
  ids,
}: {
  found: MermaidIds;
  ids: Iterable<string>;
}): void => {
  for (const id of ids) {
    found.ids.add(id);
    found.edgeIds.add(id);
  }
};

/** クラス図の ID（クラス名・`{クラス名}.{メンバー名}`・namespace・関係） */
const classIds = ({
  mermaid,
  line,
  idLinks,
}: {
  mermaid: string;
  line: number | undefined;
  idLinks: MapIdLinks;
}): MermaidIds => {
  const diagram = parseClassDiagram(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: diagram.problems, offset: line }),
  );
  found.linkProblems.push(
    ...shiftProblems({
      items: mapLinkProblems({
        links: diagram.links,
        idLinks,
        lines: diagram.linkLines,
      }).problems,
      offset: line,
    }),
  );
  for (const item of diagram.classes) {
    found.ids.add(item.id);
    for (const member of item.members)
      found.ids.add(`${item.id}.${member.name}`);
  }
  for (const space of diagram.namespaces) found.ids.add(space);
  addEdgeIds({ found, ids: diagram.relations.map((relation) => relation.id) });
  return found;
};

/** アーキテクチャ図の ID（service・group・junction・線） */
const architectureIds = ({
  mermaid,
  line,
}: {
  mermaid: string;
  line: number | undefined;
}): MermaidIds => {
  const diagram = parseArchitecture(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: diagram.problems, offset: line }),
  );
  for (const item of [...diagram.services, ...diagram.groups])
    found.ids.add(item.id);
  addEdgeIds({ found, ids: diagram.edges.map((edge) => edge.id) });
  return found;
};

/** C4 図の ID（要素・境界の別名・関係） */
const c4Ids = ({
  mermaid,
  line,
}: {
  mermaid: string;
  line: number | undefined;
}): MermaidIds => {
  const diagram = parseC4(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: diagram.problems, offset: line }),
  );
  for (const item of [...diagram.elements, ...diagram.boundaries])
    found.ids.add(item.id);
  addEdgeIds({ found, ids: diagram.relations.map((relation) => relation.id) });
  return found;
};

/** マインドマップの ID（項目の ID と、ID を持たない項目の表示する文字） */
const mindmapIds = ({
  mermaid,
  line,
}: {
  mermaid: string;
  line: number | undefined;
}): MermaidIds => {
  const mindmap = parseMindmap(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: mindmap.problems, offset: line }),
  );
  for (const item of mindmap.items) found.ids.add(item.key);
  found.ambiguous = mindmap.ambiguous;
  return found;
};

/** 軸と格子の配置で描く種類 */
const AXIS_GRID_KINDS: ReadonlySet<string> = new Set([
  "gantt",
  "timeline",
  "gitGraph",
  "journey",
  "block",
]);

/** 軸と格子の配置で描く種類か */
const isAxisGridKind = (kind: MapKindName): kind is AxisGrid["kind"] =>
  AXIS_GRID_KINDS.has(kind);

/** 軸と格子の配置の図の ID（項目のキー・section の名前・ブランチ名） */
const axisGridIds = ({
  kind,
  mermaid,
  line,
}: {
  kind: AxisGrid["kind"];
  mermaid: string;
  line: number | undefined;
}): MermaidIds => {
  const grid = parseAxisGrid({ kind, source: mermaid });
  const found = emptyMermaidIds(
    shiftProblems({ items: grid.problems, offset: line }),
  );
  for (const item of grid.items) {
    found.ids.add(item.key);
    if (kind === "gitGraph") found.ids.add(`c${String(item.order)}`);
  }
  // `label` は改行を空白に置き換えた文字のため、記載したままの `key` で照合する
  for (const section of grid.sections) found.ids.add(section.key);
  for (const branch of grid.branches) {
    found.ids.add(branch);
    if (
      axisGridItemOf({ grid, key: branch }).kind === "branch" &&
      gitBranchCommits({ grid, branch }).length === 0
    )
      found.emptyBranches.add(branch);
  }
  found.ambiguous = grid.ambiguous;
  found.grid = grid;
  return found;
};

/** シーケンス図の ID（参加者の ID と、メッセージ・ブロックの番号） */
const sequenceIds = ({
  mermaid,
  line,
}: {
  mermaid: string;
  line: number | undefined;
}): MermaidIds => {
  const sequence = parseSequence(mermaid);
  const found = emptyMermaidIds(
    shiftProblems({ items: sequence.problems, offset: line }),
  );
  for (const participant of sequence.participants)
    found.ids.add(participant.id);
  for (const index of sequence.messages.keys())
    found.ids.add(String(index + 1));
  for (const index of sequence.fragments.keys()) found.ids.add(String(index));
  return found;
};

/** 図の種類ごとに Mermaid を読み、ID を集める */
/** C4 の図の種類か */
const isC4Kind = oneOf([
  "C4Context",
  "C4Container",
  "C4Component",
  "C4Dynamic",
  "C4Deployment",
] as const);

export const mermaidIdsOf = ({
  kind,
  source,
}: {
  kind: MapKindName;
  source: {
    mermaid: string;
    line: number | undefined;
    data: MapData;
    idLinks: MapIdLinks;
  };
}): MermaidIds => {
  const { mermaid, line, data, idLinks } = source;
  if (isAxisGridKind(kind)) return axisGridIds({ kind, mermaid, line });
  if (isC4Kind(kind)) return c4Ids({ mermaid, line });
  switch (kind) {
    case "flowchart":
      return flowchartIds({ mermaid, line, idLinks });
    case "erDiagram":
      return erIds({ mermaid, line, data });
    case "stateDiagram":
      return stateIds({ mermaid, line });
    case "classDiagram":
      return classIds({ mermaid, line, idLinks });
    case "architecture":
      return architectureIds({ mermaid, line });
    case "mindmap":
      return mindmapIds({ mermaid, line });
    case "sequenceDiagram":
      return sequenceIds({ mermaid, line });
  }
};

/** 補足の項目を確かめるときに引く値 */
type DataContext = {
  kind: MapKindName;
  found: MermaidIds;
  data: MapData;
  config: ResolvedMapConfig;
  /** 補足の中のパスの行を、範囲の開きのマーカーからの行にする */
  lineOf: (path: string) => number | undefined;
  /** 補足の `path` が指す `id` が Mermaid に無ければ、項目を足す */
  ref: (args: { path: string; id: string | undefined }) => void;
  problems: MapProblem[];
};

/** 文書の注記の定義の ID を受けたときだけ、定義の無い注記の参照を確かめる */
const annotationProblems = ({
  context,
  annotationIds,
}: {
  context: DataContext;
  annotationIds: ReadonlySet<string> | undefined;
}): MapProblem[] => {
  if (annotationIds === undefined) return [];
  return Object.entries(context.data.notes).flatMap(([id, note]) =>
    (note.annotations ?? [])
      .filter((annotation) => !annotationIds.has(annotation))
      .map(
        (annotation): MapProblem => ({
          kind: "annotation_undefined",
          line: context.lineOf(`notes.${id}.annotations`),
          message: `補足の \`notes.${id}.annotations\` が指す注記 \`※[${annotation}]\` の定義がありません。\`※[${annotation}]: 本文\` を記載するか、ID を修正してください。`,
        }),
      ),
  );
};

/** ER 図・状態遷移図で、関連・遷移の ID と同じ名前のテーブル名・状態の ID の項目 */
const reservedIdProblems = (context: DataContext): MapProblem[] => {
  const { kind, found } = context;
  if (kind !== "erDiagram" && kind !== "stateDiagram") return [];
  return [...found.ids]
    .filter((id) => !found.edgeIds.has(id) && /^[rt]\d+$/.test(id))
    .map((id) => ({
      kind: "map_invalid_value",
      message: `\`${id}\` は関連・遷移の ID（記載順の \`r{番号}\`・\`t{番号}\`）と同じ名前です。テーブル名・状態の ID を付け直してください。`,
    }));
};

/** flowchart の `@{ icon }` のうち Lucide のアイコンに置き換えられない名前の項目（同じ名前は 1 件。行は名前を記載した Mermaid の行） */
const flowchartIconProblems = ({
  mermaid,
  line,
  lucideNames,
}: {
  mermaid: string;
  line: number | undefined;
  lucideNames: ReadonlySet<string> | undefined;
}): MapProblem[] => {
  const names = new Set<string>();
  for (const node of parseFlowchart(mermaid).nodes)
    if (
      node.icon !== undefined &&
      !lucideIconOf({ name: node.icon, lucideNames }).known
    )
      names.add(node.icon);
  const sourceLines = mermaid.split("\n");
  return [...names].map((name) => {
    const at = sourceLines.findIndex((text) => text.includes(name));
    const local = at < 0 ? undefined : at;
    const fix = name.includes(":")
      ? "対応表にある名前（`fa:user`・`logos:aws-s3` など）"
      : "Lucide のアイコンの名前（`database` など）";
    return {
      kind: "map_unknown_icon",
      message: `アイコン \`${name}\` は描けないため、既定のアイコンで描いています。${fix}を記載してください。`,
      ...(local === undefined
        ? {}
        : { line: line === undefined ? local : local + line }),
    };
  });
};

/** 補足の layout の項目（無い ID・ノードとグループの線だけのキー・設定に無い線の種類） */
const checkLayout = (context: DataContext): void => {
  const { found, data, config, lineOf, ref, problems } = context;
  const lineNames = new Set<string>();
  for (const [id, entry] of Object.entries(data.layout)) {
    ref({ path: `layout.${id}`, id });
    ref({ path: `layout.${id}.align`, id: entry.align });
    if (
      context.kind !== "mindmap" &&
      found.ids.has(id) &&
      !found.edgeIds.has(id)
    ) {
      problems.push(...edgeOnlyProblems({ id, entry, lineOf }));
    }
    if (
      entry.line !== undefined &&
      !(entry.line in config.lines) &&
      !lineNames.has(entry.line)
    ) {
      lineNames.add(entry.line);
      problems.push({
        kind: "map_unknown_line",
        message: `補足の \`layout.${id}.line\` の \`${entry.line}\` が設定の \`map.lines\` にありません。\`map.lines\` に記載するか、名前を修正してください。既定の線で描いています。`,
      });
    }
  }
};

/** 中へ入る操作を持たない図の種類の名前 */
const WHOLE_KIND_NAMES: Partial<Record<MapKindName, string>> = {
  mindmap: "マインドマップ",
  gitGraph: "Git グラフ",
};

/** マインドマップと軸と格子の配置の図に適用する `layout` のキー */
const COLOR_LAYOUT_KEYS = ["color", "collapsed"];

/** Git グラフに適用する `layout` のキー（閉じる項目を持たない） */
const GIT_LAYOUT_KEYS = ["color"];

/** マインドマップと軸と格子の配置の図の、図の種類の名前 */
const COLOR_LAYOUT_KIND_NAMES: Partial<Record<MapKindName, string>> = {
  mindmap: "マインドマップ",
  gantt: "ガントチャート",
  timeline: "タイムライン",
  gitGraph: "Git グラフ",
  journey: "ジャーニー",
  block: "ブロック図",
};

/** マインドマップと軸と格子の配置の図の `layout` の、適用しないキーの項目 */
const colorLayoutProblems = ({
  context,
  name,
}: {
  context: DataContext;
  name: string;
}): MapProblem[] => {
  const applied =
    context.kind === "gitGraph" ? GIT_LAYOUT_KEYS : COLOR_LAYOUT_KEYS;
  const keys = applied.map((key) => `\`${key}\``).join(" と ");
  return Object.entries(context.data.layout).flatMap(([id, entry]) =>
    Object.entries(entry)
      .filter(([key, value]) => value !== undefined && !applied.includes(key))
      .map(([key]) => ({
        kind: "map_invalid_value",
        line: context.lineOf(`layout.${id}.${key}`),
        message: `補足の \`layout.${id}.${key}\` は${name}には適用しません。${name}の \`layout\` は ${keys} だけを適用します。${key === "collapsed" ? "`collapsed` を削除してください。" : "並び順は Mermaid の行の順で変えてください。"}`,
      })),
  );
};

/** マーカーの引数の `focus` の、適用しない指定・どちらとも決まらないキー・図に無いキーの項目 */
const focusProblems = ({
  context,
  focus,
}: {
  context: DataContext;
  focus: string | undefined;
}): MapProblem[] => {
  if (focus === undefined) return [];
  const { found, kind } = context;
  const where = "マーカーの引数の `focus`";
  if (kind === "gitGraph")
    return [
      {
        kind: "map_invalid_value",
        message: `${where} は Git グラフには適用しません。Git グラフは中へ入らずに全体の図を描きます。\`focus\` を削除してください。`,
      },
    ];
  if (found.ambiguous.has(focus))
    return [ambiguousProblem({ found, ref: { where, key: focus } })];
  if (found.ids.has(focus)) return [];
  return [
    {
      kind: "map_unknown_ref",
      message: `${where} が指す \`${focus}\` が Mermaid にありません。${REF_HINTS[kind]}全体の図から始める場合は、\`focus\` を削除してください。`,
    },
  ];
};

/** マインドマップと軸と格子の配置の図の、適用しない `layout` のキーとマーカーの引数の `focus` の項目 */
const colorLayoutKindProblems = ({
  context,
  focus,
}: {
  context: DataContext;
  focus: string | undefined;
}): MapProblem[] => {
  const name = COLOR_LAYOUT_KIND_NAMES[context.kind];
  if (name === undefined) return [];
  return [
    ...colorLayoutProblems({ context, name }),
    ...focusProblems({ context, focus }),
  ];
};

/** 同じ名前の 2 つ以上を指すキーの、図の種類と項目ごとの修正の方法 */
const ambiguousHint = ({
  found,
  key,
}: {
  found: MermaidIds;
  key: string;
}): string => {
  const grid = found.grid;
  if (grid === undefined)
    return `指す項目に ID（\`{ID}[${key}]\` など）を記載し、ID で指してください。`;
  if (grid.sections.filter((section) => section.key === key).length > 1)
    return "同じ名前の section の名前を分けてください。";
  if (grid.kind === "gitGraph")
    return "指す commit に `id:` を記載し、`id:` で指してください。";
  if (grid.kind === "gantt")
    return "指すタスクに ID を記載し、ID で指してください。";
  return "同じ名前の項目の名前を分けてください。";
};

/** ID を持たない同じ文字の 2 つ以上の項目（同じ名前の 2 つ以上の section）を指すキーの項目 */
const ambiguousProblem = ({
  found,
  ref,
}: {
  found: MermaidIds;
  ref: { where: string; key: string; line?: number | undefined };
}): MapProblem => ({
  kind: "map_ambiguous_ref",
  line: ref.line,
  message: `${ref.where} の \`${ref.key}\` は、ID を持たない 2 つ以上の項目の表示する文字か 2 つ以上の section の名前のため、どの項目にも適用しません。${ambiguousHint({ found, key: ref.key })}`,
});

/** ノードかグループの layout に、線の ID のときだけ記載できるキーがある項目 */
const edgeOnlyProblems = (item: {
  id: string;
  entry: MapData["layout"][string];
  lineOf: (path: string) => number | undefined;
}): MapProblem[] => {
  const { id, entry, lineOf } = item;
  return (["ends", "via"] as const)
    .filter((key) => entry[key] !== undefined)
    .map((key) => ({
      kind: "map_invalid_value",
      line: lineOf(`layout.${id}.${key}`),
      message: `補足の \`layout.${id}.${key}\` は線の ID のときだけ記載できます。\`${id}\` はノードかグループです。`,
    }));
};

/** 補足の changes を描く図の種類 */
export const MAP_CHANGE_KINDS: readonly MapKindName[] = [
  "flowchart",
  "erDiagram",
  "stateDiagram",
  "classDiagram",
  "architecture",
  "C4Context",
  "C4Container",
  "C4Component",
  "C4Dynamic",
  "C4Deployment",
];

/** changes を使用できる図の種類の名前（記載の警告の文） */
const CHANGE_KIND_NAMES =
  "flowchart・ER 図・状態遷移図・クラス図・アーキテクチャ図・C4 図";

/** 補足の changes の ID が列・メンバーを指すか（ER 図の `{テーブル}.{列}`・クラス図の `{クラス名}.{メンバー名}`） */
const isMemberKey = ({
  kind,
  id,
  found,
}: {
  kind: MapKindName;
  id: string;
  found: MermaidIds;
}) =>
  (kind === "erDiagram" || kind === "classDiagram") &&
  id.includes(".") &&
  found.ids.has(id) &&
  !found.tables.has(id);

/** 補足の changes の誤り（使用できない図の種類・列とメンバーのキー・無い ID） */
const changeProblems = (context: DataContext): MapProblem[] => {
  const { kind, found, data, lineOf, ref } = context;
  const ids = Object.keys(data.changes);
  if (ids.length === 0) return [];
  if (!MAP_CHANGE_KINDS.includes(kind))
    return [
      {
        kind: "map_invalid_value",
        line: lineOf("changes"),
        message: `補足の \`changes\` は、この図の種類では使用できません。使用できるのは ${CHANGE_KIND_NAMES} です。`,
      },
    ];
  const out: MapProblem[] = [];
  for (const id of ids) {
    if (isMemberKey({ kind, id, found }))
      out.push({
        kind: "map_invalid_value",
        line: lineOf(`changes.${id}`),
        message: `補足の \`changes.${id}\` は列・メンバーを指しています。\`changes\` はノード・グループ・線の ID で記載してください。`,
      });
    else ref({ path: `changes.${id}`, id });
  }
  return out;
};

/** 補足と Mermaid の中身・設定まで含めて、範囲の書き方の誤りを全て集める。`range.annotationIds` を指定すると、定義の無い注記の参照も確かめる */
export const collectMapProblems = ({
  range,
  config,
  options,
}: {
  range: MapRangeSource & { annotationIds?: ReadonlySet<string> | undefined };
  config: ResolvedMapConfig;
  options: {
    includeUnknownKeys: boolean;
    idLinks: MapIdLinks;
    /** Lucide のアイコンの名前の一覧（点検だけが指定する） */
    lucideNames?: ReadonlySet<string>;
  };
}): MapProblem[] => {
  const { includeUnknownKeys, idLinks, lucideNames } = options;
  const structure = collectMapStructure(range);
  if (structure.kind === undefined || range.mermaid === undefined)
    return structure.problems;
  const problems: MapProblem[] = [...structure.problems];
  const kind = structure.kind;
  if (includeUnknownKeys) {
    for (const key of structure.args.unknownKeys) {
      problems.push({
        kind: "map_unknown_key",
        message: `マーカーの引数に知らないキー \`${key}\` があります。使用できるキーは ${MAP_ARG_KEYS.map((name) => `\`${name}\``).join("・")} です。`,
      });
    }
  }
  const { data, problems: dataProblems, lines } = parseMapData(range.data);
  const found = mermaidIdsOf({
    kind,
    source: {
      mermaid: range.mermaid,
      line: range.mermaidLine,
      data,
      idLinks,
    },
  });
  problems.push(
    ...found.problems,
    ...shiftProblems({ items: dataProblems, offset: range.dataLine }),
  );
  if (kind === "flowchart")
    problems.push(
      ...flowchartIconProblems({
        mermaid: range.mermaid,
        line: range.mermaidLine,
        lucideNames,
      }),
    );
  const lineOf = (path: string) => {
    const local = lines.get(path);
    return local === undefined || range.dataLine === undefined
      ? undefined
      : local + range.dataLine;
  };
  const ref = ({ path, id }: { path: string; id: string | undefined }) => {
    if (id !== undefined && found.ambiguous.has(id)) {
      problems.push(
        ambiguousProblem({
          found,
          ref: {
            where: `補足の \`${path}\``,
            key: id,
            line: lineOf(path),
          },
        }),
      );
    } else if (id !== undefined && found.emptyBranches.has(id)) {
      problems.push({
        kind: "map_invalid_value",
        line: lineOf(path),
        message: `補足の \`${path}\` が指すブランチ \`${id}\` は commit を持たないため、図に描かれません。ブランチに commit を記載するか、キーを削除してください。`,
      });
    } else if (id !== undefined && !found.ids.has(id)) {
      problems.push({
        kind: "map_unknown_ref",
        line: lineOf(path),
        message: `補足の \`${path}\` が指す \`${id}\` が Mermaid にありません。${REF_HINTS[kind]}`,
      });
    }
  };
  const context: DataContext = {
    kind,
    found,
    data,
    config,
    lineOf,
    ref,
    problems,
  };
  for (const id of Object.keys(data.notes)) ref({ path: `notes.${id}`, id });
  problems.push(
    ...annotationProblems({ context, annotationIds: range.annotationIds }),
  );
  if (kind === "erDiagram")
    problems.push(...groupProblems({ data, tables: found.tables, lineOf }));
  problems.push(...reservedIdProblems(context));
  data.walkthroughs.forEach((...[step, index]) => {
    for (const id of step.nodes)
      ref({ path: `walkthroughs[${String(index)}].nodes`, id });
    for (const id of step.edges ?? [])
      ref({ path: `walkthroughs[${String(index)}].edges`, id });
    const name = WHOLE_KIND_NAMES[kind];
    if (name === undefined)
      ref({ path: `walkthroughs[${String(index)}].enter`, id: step.enter });
    else if (step.enter !== undefined)
      problems.push({
        kind: "map_invalid_value",
        line: lineOf(`walkthroughs[${String(index)}].enter`),
        message: `補足の \`walkthroughs[${String(index)}].enter\` は${name}には適用しません。${name}は中へ入らずに全体の図のまま案内します。手順から \`enter\` を削除してください。`,
      });
  });
  problems.push(...changeProblems(context));
  checkLayout(context);
  problems.push(
    ...colorLayoutKindProblems({ context, focus: structure.args.args.focus }),
  );
  problems.push(...found.linkProblems);
  for (const name of found.classes) {
    if (!(name in config.kinds)) {
      problems.push({
        kind: "map_unknown_class",
        message: `ノードのクラス \`${name}\` が設定の \`map.kinds\` にありません。\`map.kinds\` に記載するか、クラスを修正してください。種類の行の無いノードで描いています。`,
      });
    }
  }
  return problems;
};

/** 設定の map.kinds の icon のうち Lucide に無い名前を項目にする（Schema の検査は validateConfig） */
export const checkMapConfig = (
  map: unknown,
): Array<{ key: string; message: string }> => {
  const issues: Array<{ key: string; message: string }> = [];
  if (!isRecord(map)) return issues;
  const { kinds } = map;
  if (!isRecord(kinds)) return issues;
  for (const [name, kind] of Object.entries(kinds)) {
    const icon = isRecord(kind) ? kind["icon"] : undefined;
    if (typeof icon === "string" && !lucideIconNames().has(icon)) {
      issues.push({
        key: `map.kinds.${name}.icon`,
        message: `\`${icon}\` は Lucide のアイコンの名前にありません。Lucide のアイコンの名前（\`database\` など）にしてください。`,
      });
    }
  }
  return issues;
};

/** 範囲の外の map の図の Mermaid から、図の種類の読み取りが返却する Mermaid の書き方の項目（読み取れない行・閉じの無い `subgraph` と複合フラグメント）だけを返却する。許可しないリンク先・設定の `map.kinds` に無いクラス・補足の項目は返却しない */
export const collectPlainMapProblems = ({
  kind,
  mermaid,
  line,
}: {
  kind: MapKindName;
  mermaid: string;
  line: number | undefined;
}): MapProblem[] => {
  const { data } = parseMapData(undefined);
  const { problems } = mermaidIdsOf({
    kind,
    source: {
      mermaid,
      line,
      data,
      idLinks: { mode: "skip" },
    },
  });
  return kind === "flowchart"
    ? [
        ...problems,
        ...flowchartIconProblems({ mermaid, line, lucideNames: undefined }),
      ]
    : problems;
};
