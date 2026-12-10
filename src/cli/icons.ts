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
    .map((part) => (part ? `${part[0]?.toUpperCase()}${part.slice(1)}` : ""))
    .join("");

/** 言語 `mermaid` のフェンスのコードブロックの中身 */
const MERMAID_FENCE_PATTERN = /^```mermaid[^\n]*\n([\s\S]*?)^```/gm;

/** 文書の map の図（flowchart の `@{ icon }`・分岐のノード・architecture-beta のアイコン）に描く Lucide のアイコンの名前 */
const mapIconNames = (markdown: string): string[] => {
  const names: string[] = [];
  for (const match of markdown.matchAll(MERMAID_FENCE_PATTERN)) {
    const mermaid = match[1] ?? "";
    const head = mermaid.trimStart().split(/\s/)[0] ?? "";
    if (head === "flowchart" || head === "graph") {
      for (const node of parseFlowchart(mermaid).nodes) {
        if (node.icon !== undefined) names.push(lucideIconOf(node.icon).icon);
        if (node.shape === "rhombus") names.push(MAP_DECISION_ICON);
      }
    } else if (head === "architecture-beta") {
      const diagram = parseArchitecture(mermaid);
      for (const item of [...diagram.services, ...diagram.groups])
        if (item.icon !== undefined) names.push(lucideIconOf(item.icon).icon);
    }
  }
  return names;
};

/** 文書と取り込む文書の `icon:` と map の図のアイコン・設定の `map.kinds` のアイコンのうち、配布物にまとめていない名前の IconNode を依存の lucide から取り出す。lucide に無い名前は別に返却する */
export const collectIconNodes = (
  markdowns: string[],
  mapKinds?: Record<string, MapKind>,
): { icons: Record<string, MdmarkIconNode>; missing: string[] } => {
  const icons: Record<string, MdmarkIconNode> = {};
  const missing = new Set<string>();
  const table = lucideIcons as unknown as Record<string, MdmarkIconNode>;
  /** 名前の IconNode を取り出す。まとめた名前・取り出し済みの名前は飛ばす */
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
  let mapMissing = false;
  for (const markdown of markdowns) {
    for (const match of markdown.matchAll(ICON_CODE_PATTERN)) {
      take(match[1] ?? "");
    }
    for (const name of mapIconNames(markdown)) {
      if (!take(name)) mapMissing = true;
    }
  }
  for (const kind of Object.values(mapKinds ?? {})) {
    if (kind.icon !== undefined) take(kind.icon);
  }
  // Lucide に無い名前の場所には、開いたときに既定のアイコンを描く
  if (mapMissing) take(MAP_DEFAULT_ICON);
  return { icons, missing: [...missing] };
};
