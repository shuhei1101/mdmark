/** ノードの面・枠線・文字の色 */
export type MermaidNodeStyle = {
    fill?: string;
    stroke?: string;
    color?: string;
};
/** 線と線のラベルの文字の色 */
export type MermaidWireStyle = {
    stroke?: string;
    color?: string;
};
/** readMermaidStyles の戻り値 */
export type MermaidStyles = {
    /** ノードの ID から色 */
    nodes: Record<string, MermaidNodeStyle>;
    /** 線の記載順の番号（0 から）から色 */
    wires: Record<number, MermaidWireStyle>;
    /** `linkStyle default` の色 */
    defaultWire: MermaidWireStyle | undefined;
};
/** Mermaid の行から、外観を指定する行を読み取ってノードと線の色を返却する */
export declare const readMermaidStyles: ({ lines, classTarget, }: {
    lines: string[];
    classTarget: "class" | "cssClass";
}) => MermaidStyles;
/** 面の色に対して WCAG 2 のコントラスト比が高い方の `#000000` か `#ffffff` を返却する（読み取れない色は undefined） */
export declare const textColorOn: (fill: string) => "#000000" | "#ffffff" | undefined;
