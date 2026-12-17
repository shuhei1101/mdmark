import type { SideTocMode } from "../config.ts";
import type { PureMarkdownResult } from "../markdown/pure-markdown.ts";
import { type SideTocHeading } from "./side-toc.part.ts";
/** `mount` ごとに 1 つ作り、`update` で再描画しても保つ右側の目次の状態 */
export type SideTocState = {
    /** 目次を出すボタンで目次を出しているか */
    open: boolean;
    /** ピン止めしているか */
    pinned: boolean;
};
/** 最初の h1 の文字から、エクスポートのファイルの名前を作る */
export declare const markdownFileName: (heading: string | undefined) => string;
/** 本文の中の色分けしたブロックごとに、そのブロックが含む見出しか前にある最後の見出しと、その祖先の見出しを集め、`id` を持つ見出しの ID を返却する */
export declare const findChangedHeadings: (content: HTMLElement) => Set<string>;
/** 本文の中の右側の目次に並べる見出しを文書の順に集め、変わったセクションの見出しに `changed` を付ける */
export declare const collectSideTocHeadings: (content: HTMLElement) => SideTocHeading[];
/** 画面に出ている見出しの位置から今いるセクションの見出しの ID を決める。上端が線以下の見出しのうち最後のものを返却し、無ければ画面の中にある最初の見出しを返却する */
export declare const pickCurrentHeading: ({ headings, line, viewportHeight, }: {
    /** 閉じたセクションと選ばれていないタブの中に無い見出しの ID と、画面の上端からの位置（文書の順） */
    headings: {
        id: string;
        top: number;
    }[];
    /** 線の位置 */
    line: number;
    /** 画面の高さ */
    viewportHeight: number;
}) => string | undefined;
/** 描く先の要素の子を本文の列に包み、その後ろに右側の目次を配置して操作を付ける。見出しが無ければ何も配置しない。削除する関数は包む前の子の並びへ戻す */
export declare const attachSideToc: ({ el, mode, sections, state, pureMarkdown, markdownButtons: markdownButtonsOption, }: {
    /** 描く先の要素 */
    el: HTMLElement;
    /** 出し方 */
    mode: SideTocMode;
    /** すべて展開とすべて折りたたむを出すか */
    sections: boolean;
    /** Markdown でコピー・Markdown でエクスポートのボタンを出すか（`pureMarkdown` が無ければ出さない） */
    markdownButtons?: boolean;
    /** 描いている Markdown を純粋な Markdown に変換する関数 */
    pureMarkdown?: (() => Promise<PureMarkdownResult>) | undefined;
    /** `mount` が保つ状態 */
    state: SideTocState;
}) => {
    content: HTMLElement;
    aside?: HTMLElement;
    detach: () => void;
};
