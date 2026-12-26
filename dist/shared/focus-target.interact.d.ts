import { type FocusItem } from "./focus-target.logic.ts";
/** フォーカスを受ける要素（グラフの項目と map の線は SVG の要素が受ける） */
export type FocusableElement = HTMLElement | SVGElement;
/** 利用側が描いた範囲の中で、フォーカスを持つ要素の場所 */
export type FocusContent = {
    /** フォーカスを持つ要素 */
    element: HTMLElement;
    /** 範囲の中のフォーカスできる要素の並び */
    items: FocusItem[];
    /** `items` のうち `element` の位置 */
    index: number;
};
/** 範囲の中でフォーカスを持つ要素（範囲の外の要素か、範囲そのものがフォーカスを持つ場合は `undefined`） */
export declare const focusedElementIn: (root: Element) => FocusableElement | undefined;
/** どの要素もフォーカスを持たないか（フォーカスを持つ要素をページから取り除いた後を含む） */
export declare const isFocusLost: () => boolean;
/** 範囲の中の、Tab キーで移れる要素を文書の順に返却する */
export declare const contentsOf: (area: HTMLElement) => HTMLElement[];
/** 範囲の中のフォーカスできる要素の並びと、フォーカスを持つ要素の位置を記録する */
export declare const captureContent: ({ area, element, }: {
    area: HTMLElement;
    element: HTMLElement;
}) => FocusContent;
/** 記録した要素が範囲の中にあればその要素を、無ければ対応する要素を返却する */
export declare const contentIn: ({ area, content, }: {
    area: HTMLElement | undefined;
    content: FocusContent;
}) => HTMLElement | undefined;
/** 候補の順に、スクロールせずにフォーカスを移し、フォーカスを持った最初の要素を返却する（隠れた要素と無効の要素は受けない） */
export declare const focusFirst: (targets: Iterable<FocusableElement | null | undefined>) => FocusableElement | undefined;
