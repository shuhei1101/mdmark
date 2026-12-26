import { type ResolveIdLink } from "../render/sanitize.ts";
import { type MermaidStyles } from "./mermaid-style.ts";
import type { MapProblem } from "./spec.ts";
/** グループとノードを並べる向き */
export type Direction = "TB" | "LR";
/** Mermaid のノードの形状 */
export type FlowShape = "rect" | "round" | "stadium" | "circle" | "cylinder" | "rhombus" | "hexagon" | "subroutine" | "flag" | "lean-right" | "lean-left" | "trapezoid" | "trapezoid-alt" | "double-circle" | "doc";
/** 線の端に付ける印 */
export type FlowEnd = "circle" | "cross";
/** Mermaid の矢印の種類（設定の map.lines のキー） */
export type FlowArrow = "-->" | "-.->" | "==>" | "---" | "-.-" | "===";
export type FlowNode = {
    id: string;
    label: string;
    shape: FlowShape;
    classes: string[];
    /** 親のグループの ID（最上位は undefined） */
    parent: string | undefined;
    /** `@{ icon: … }` に記載したアイコンの名前（記載したまま） */
    icon?: string;
    /** `@{ img: … }` に記載した画像の URL（記載したまま） */
    img?: string;
};
export type FlowGroup = {
    id: string;
    title: string;
    parent: string | undefined;
    direction: Direction | undefined;
};
export type FlowEdge = {
    id: string;
    from: string;
    to: string;
    arrow: FlowArrow;
    /** 両向きの矢印（`<-->`）か */
    both: boolean;
    label: string | undefined;
    /** 端に付ける丸・×（`--o`・`x--x` など。無い端は持たない） */
    ends?: {
        from?: FlowEnd;
        to?: FlowEnd;
    };
    /** 見えない線（`~~~`）。段と並びを決めるのに使用し、描かない */
    invisible?: true;
    /** 記号の数で指定した線の長さ（2 以上のときだけ持つ） */
    length?: number;
};
/** Mermaid の 1 行を、文の区切りの `;` で文に分ける */
export declare const splitStatements: ({ text, nesting, }: {
    text: string;
    nesting: boolean;
}) => string[];
/** parseFlowchart の戻り値 */
export type Flowchart = {
    direction: Direction;
    nodes: FlowNode[];
    groups: FlowGroup[];
    edges: FlowEdge[];
    /** `click {ID} "{リンク先}"` のノードの ID からリンク先（記載したまま） */
    links: Record<string, string>;
    /** `click` の行のノードの ID から、ソースの行（0 から） */
    linkLines: Record<string, number>;
    /** `readMermaidStyles` が読み取ったノードと線の色（flowchart の読み取りだけが持つ） */
    styles?: MermaidStyles;
    /** `{ID}@{ view: collapsed }` で閉じて始めるグループの ID（flowchart の読み取りだけが持つ） */
    collapsed?: string[];
    problems: MapProblem[];
};
/** Mermaid の文字の参照（`#quot;` などの名前と `#{10 進の番号};`）を文字に戻す。ほかの `#` はそのまま残す */
export declare const decodeEntities: (text: string) => string;
/** `id:` で始まるノードのリンク先の扱い（描くときは利用側の関数で URL に変え、点検は確かめない） */
export type MapIdLinks = {
    mode: "resolve";
    resolveIdLink: ResolveIdLink | undefined;
} | {
    mode: "skip";
};
/** ノードのリンク先を確かめ、許可するものの対応と、許可しないリンク先の項目を返却する */
export declare const mapLinkProblems: ({ links, idLinks, lines, }: {
    links: Record<string, string>;
    idLinks: MapIdLinks;
    /** `click` の行のノードの ID から、ソースの行（指定すれば項目に行を持たせる） */
    lines?: Record<string, number> | undefined;
}) => {
    allowed: Record<string, string>;
    problems: MapProblem[];
};
/** Markdown の文字（`"`…`"` の中身）から、強調の記号と囲みのバッククォートを除いた文字 */
export declare const plainMarkdownLabel: (label: string) => string;
/** 次の行へ続く Markdown の文字（`"` の後に開き、閉じの `` `" `` が同じ行に無い）を、閉じの行までつないだ 1 行にする。つないだ後の行は空にし、行の番号を保つ */
export declare const joinMarkdownStrings: (lines: string[]) => string[];
/** グループを閉じるときに、中に記載した要素のうち、入るグループが未定のものを、そのグループに入れる（先に閉じたグループを優先する。グループ自身の ID は入れない） */
export declare const claimMembers: ({ owners, group, members, }: {
    owners: Map<string, string>;
    group: string;
    members: Iterable<string>;
}) => void;
/** parseFlowchart の戻り値（Mermaid の色と閉じて始めるグループを必ず持つ） */
export type ParsedFlowchart = Flowchart & {
    styles: MermaidStyles;
    collapsed: string[];
};
/** `flowchart` の Mermaid を、ノード・グループ・線と、読めない行の項目に読む */
export declare const parseFlowchart: (source: string) => ParsedFlowchart;
