import { icons as lucideIcons } from "lucide";
import { ICON_NAME_PATTERN } from "../inline/inline-icon.syntax.ts";
import { parseArchitecture } from "../map/architecture.ts";
import { parseFlowchart } from "../map/flowchart.ts";
import {
  lucideIconOf,
  MAP_DECISION_ICON,
  MAP_DEFAULT_ICON,
} from "../map/icon-names.ts";
import type { MapKind } from "../map/spec.ts";
import type { MdmarkIconNode } from "../shared/icon-node.logic.ts";
import { bundledIconNode } from "../shared/icons.part.ts";

/** 本文の `icon:` の行内のコード（打ち消した `icon\:` は除く） */
const ICON_CODE_PATTERN = /`icon:\s*([^`\s]+)\s*`/g;

/** Lucide の名前（`arrow-up-1-0`）を、`icons` のキー（`ArrowUp10`）にする */
const pascalName = (name: string): string =>
  name
    .split("-")
    .map((part) =>
      part ? `${String(part[0]?.toUpperCase())}${part.slice(1)}` : "",
    )
    .join("");

/** 言語 `mermaid` のフェンスのコードブロックの中身 */
const MERMAID_FENCE_PATTERN = /^```mermaid[^\n]*\n([\s\S]*?)^```/gm;

/** flowchart の `@{ icon }` と分岐のノードに描く Lucide のアイコンの名前 */
const flowchartIconNames = (mermaid: string): string[] =>
  parseFlowchart(mermaid).nodes.flatMap((node) => [
    ...(node.icon === undefined
      ? []
      : [lucideIconOf({ name: node.icon }).icon]),
    ...(node.shape === "rhombus" ? [MAP_DECISION_ICON] : []),
  ]);

/** architecture-beta の service・group に描く Lucide のアイコンの名前 */
const architectureIconNames = (mermaid: string): string[] => {
  const diagram = parseArchitecture(mermaid);
  return [...diagram.services, ...diagram.groups].flatMap((item) =>
    item.icon === undefined ? [] : [lucideIconOf({ name: item.icon }).icon],
  );
};

/** 文書の map の図（flowchart の `@{ icon }`・分岐のノード・architecture-beta のアイコン）に描く Lucide のアイコンの名前 */
const mapIconNames = (markdown: string): string[] =>
  [...markdown.matchAll(MERMAID_FENCE_PATTERN)].flatMap((match) => {
    const mermaid = match[1] ?? "";
    const head = mermaid.trimStart().split(/\s/)[0] ?? "";
    if (head === "flowchart" || head === "graph")
      return flowchartIconNames(mermaid);
    return head === "architecture-beta" ? architectureIconNames(mermaid) : [];
  });

/** アイコンの名前の IconNode を集める入れ物 */
type IconCollector = {
  icons: Record<string, MdmarkIconNode>;
  missing: Set<string>;
  /** 名前の IconNode を取り出す。まとめた名前・取り出し済みの名前は飛ばす。Lucide に無い名前は `false` */
  take: (name: string) => boolean;
};

/** 依存の lucide から IconNode を取り出す入れ物を作る */
const createIconCollector = (): IconCollector => {
  const icons: Record<string, MdmarkIconNode> = {};
  const missing = new Set<string>();
  const table: Record<string, MdmarkIconNode> = lucideIcons;
  const take = (name: string): boolean => {
    if (
      !ICON_NAME_PATTERN.test(name) ||
      bundledIconNode(name) !== undefined ||
      Object.hasOwn(icons, name)
    ) {
      return true;
    }
    const key = pascalName(name);
    const node = Object.hasOwn(table, key) ? table[key] : undefined;
    if (node === undefined) {
      missing.add(name);
      return false;
    }
    icons[name] = node;
    return true;
  };
  return { icons, missing, take };
};

/** 文書と取り込む文書の `icon:` と map の図のアイコン・設定の `map.kinds` のアイコンのうち、配布物にまとめていない名前の IconNode を依存の lucide から取り出す。lucide に無い名前は別に返却する */
export const collectIconNodes = ({
  markdowns,
  mapKinds,
}: {
  markdowns: string[];
  mapKinds?: Record<string, MapKind> | undefined;
}): { icons: Record<string, MdmarkIconNode>; missing: string[] } => {
  const { icons, missing, take } = createIconCollector();
  const inline = markdowns.flatMap((markdown) =>
    [...markdown.matchAll(ICON_CODE_PATTERN)].map((match) => match[1] ?? ""),
  );
  for (const name of inline) take(name);
  const mapResults = markdowns.flatMap(mapIconNames).map(take);
  for (const kind of Object.values(mapKinds ?? {})) {
    if (kind.icon !== undefined) take(kind.icon);
  }
  // Lucide に無い名前の場所には、開いたときに既定のアイコンを描く
  if (mapResults.includes(false)) take(MAP_DEFAULT_ICON);
  return { icons, missing: [...missing] };
};
