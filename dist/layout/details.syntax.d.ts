import type { StateCore } from "markdown-it";
import type { MarkOptions } from "../render/mark-options.ts";
/** `details` のマーカーの `title` が空の文字か無いときのタイトル。mdmark-style の `blocks.ts` も参照する */
export declare const DEFAULT_DETAILS_TITLE = "\u8A73\u7D30";
/** マーカーの設定の `title`（空の文字か省くと `DEFAULT_DETAILS_TITLE`）と `open`（省くと `false`）を読み込む */
export declare const readDetailsOptions: (options: MarkOptions) => {
    title: string;
    open: boolean;
};
/** `details` がオンなら、`<!-- details: … -->` 〜 `<!-- /details -->` を開閉する `details` にする。閉じのマーカーが無いときは警告を差し込んで囲まない */
export declare const buildDetailsRanges: (state: StateCore) => void;
