import { type MdmarkIconNode } from "./shared/icon-node.logic.ts";
import { type TimeoutLimit } from "./shared/timeout.logic.ts";
/** まとめた lucide のバージョン（ビルドと単体テストの `define` で埋める） */
export declare const LUCIDE_VERSION: string;
/** URL のアイコンのモジュールを読み込む関数 */
export type ImportIconModule = (url: string) => Promise<unknown>;
/** URL へ `HEAD` を送信する関数 */
export type FetchHead = (url: string) => Promise<Response>;
/** まとめていない名前のアイコンを読み込む jsDelivr の URL を返却する */
export declare const lucideIconUrl: (name: string) => string;
/** アイコンの名前を `icons` → Lucide のモジュールの順に探し、見つからなければ Lucide に無い名前であること（`HEAD` が 404）か、読み込めなかった元のエラーを返却する */
export declare const findIconNode: ({ name, icons, limit, importModule, fetchHead, }: {
    /** アイコンの名前 */
    name: string;
    /** `icons`（`<mdmark-comments>` は空のオブジェクト） */
    icons: Record<string, MdmarkIconNode>;
    /** モジュールの読み込みと `HEAD` の、それぞれの上限 */
    limit: TimeoutLimit;
    /** モジュールを読み込む関数（既定 `(url) => import(url)`） */
    importModule?: ImportIconModule;
    /** `HEAD` を送信する関数（既定 `(url) => fetch(url, { method: "HEAD" })`） */
    fetchHead?: FetchHead;
}) => Promise<{
    node: MdmarkIconNode;
} | {
    node: undefined;
    notFound: true;
} | {
    node: undefined;
    notFound: false;
    error: unknown;
}>;
/** Lucide に無いアイコンの名前の記載の警告の本文を返却する */
export declare const missingIconMessage: (name: string) => string;
/** 中が空の行内のアイコンの名前ごとに、`icons` に無ければ jsDelivr のモジュールを 1 回だけ読み込み、svg を同じ名前の全ての場所に入れる。読み込めない名前は行内のコードに戻し、404 は記載の警告、それ以外は文書の先頭に通知ブロックを 1 つだけ配置する */
export declare const loadInlineIcons: ({ root, icons, isCurrent, limit, importModule, fetchHead, }: {
    /** 描く先の要素 */
    root: HTMLElement;
    /** `icons` */
    icons: Record<string, MdmarkIconNode>;
    /** 描いた文書がまだ今のものか。`import()`・`HEAD` の後に偽なら DOM に触れずに戻る */
    isCurrent: () => boolean;
    /** モジュールの読み込みと `HEAD` の、それぞれの上限 */
    limit: TimeoutLimit;
    /** モジュールを読み込む関数（既定 `(url) => import(url)`） */
    importModule?: ImportIconModule;
    /** `HEAD` を送信する関数（既定 `(url) => fetch(url, { method: "HEAD" })`） */
    fetchHead?: FetchHead;
}) => Promise<void>;
