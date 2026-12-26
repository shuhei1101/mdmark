import type { StateCore } from "markdown-it";
/** `toc` がオンなら、`toc` のマーカーの場所に文書の h2・h3 の目次を配置する。見出しの ID を出さない文書では、マーカーを取り除いて何も出さない */
export declare const buildToc: (state: StateCore) => void;
