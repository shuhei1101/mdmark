import type { MdmarkViewRenderCard } from "./mdmark-view.element.ts";
import { type MdmarkViewBoardColumn, type MdmarkViewOptions } from "./spec.ts";
/** ビューの部品のモジュール（`dist/view.js`）が export する関数 */
export type ViewPartModule = {
    /** `mountView` とビューのカスタム要素が呼ぶ */
    drawView: (args: {
        el: HTMLElement;
        opts: MdmarkViewOptions;
        hooks?: ViewHooks;
    }) => () => void;
    /** `mount` が描いた `div.mdmark-view` ごとに呼ぶ */
    attachView: (view: HTMLElement) => () => void;
    /** ビューのカスタム要素が、描き直さずに選択中の項目を移すときに呼ぶ */
    selectViewItem: (args: {
        el: HTMLElement;
        key: string | undefined;
    }) => void;
    /** ビューのカスタム要素が、描き直さずにボードを縦に並べるかを切り替えるときに呼ぶ */
    setViewStacked: (args: {
        el: HTMLElement;
        stacked: boolean;
    }) => void;
};
/** ビューのカスタム要素だけが `drawView` に指定する、項目を押せるようにする指定 */
export type ViewHooks = {
    /** 項目ごとのキー（`items` と同じ並び） */
    keys?: string[] | undefined;
    /** ボードの項目か表形式の行を押したときに、その項目のキーで呼ぶ */
    onItemClick?: ((key: string) => void) | undefined;
    /** ボードのカードの中身の描き方 */
    renderCard?: MdmarkViewRenderCard | undefined;
    /** 選択中の項目のキー */
    selected?: string | undefined;
    /** ボードの列の値の並び */
    order?: string[] | undefined;
    /** ボードの 0 件の列に出す、値ごとの文言 */
    columnEmptyText?: Record<string, string> | undefined;
    /** ボードの列の値ごとの、見出しの件数と末尾の要素 */
    boardColumns?: Record<string, MdmarkViewBoardColumn | undefined> | undefined;
    /** `false` のときはボードと表形式の切り替えを出さない */
    viewSwitch?: boolean | undefined;
    /** `false` のときは表形式の絞り込みを出さない */
    filterDrawer?: boolean | undefined;
    /** ボードの列を縦に並べるか */
    stacked?: boolean | undefined;
    /** ボードの背景のドラッグで横にスクロールするか */
    dragScroll?: boolean | undefined;
};
/** `data-drag-scroll` のボードの列の背景と列の見出しで押したポインターを動かすと、動かした分だけボードを横にスクロールする */
export declare const attachBoardDragScroll: (board: HTMLElement) => {
    detach: () => void;
    wasDragged: () => boolean;
};
/** `el` の中のボードの `is-stacked` を `stacked` に合わせる（描き直さない） */
export declare const setViewStacked: ({ el, stacked, }: {
    el: HTMLElement;
    stacked: boolean;
}) => void;
/** `mountView` の指定から、`el` の中に class `mdmark` の要素を配置してビューを描き、表の操作と切り替えを付ける。`hooks.keys` があれば項目を押せるようにする */
export declare const drawView: ({ el, opts, hooks, }: {
    el: HTMLElement;
    opts: MdmarkViewOptions;
    hooks?: ViewHooks;
}) => (() => void);
/** ボードの差し込む場所ごとに `renderCard` を呼び、返却した `Node` か文字を入れる。失敗したカードは既定の中身を入れる */
export declare const fillCardSlots: ({ view, columns, items, keys, group, renderCard, }: {
    view: HTMLElement;
    columns: string[];
    items: Array<Record<string, string>>;
    keys: string[];
    group: string | undefined;
    renderCard: MdmarkViewRenderCard;
}) => void;
/** ボードの列の末尾の差し込む場所ごとに、その列の `footer` の要素を、複製せずに入れる。中の表などに、ビューの操作を付けない */
export declare const fillColumnFooters: ({ view, boardColumns, }: {
    view: HTMLElement;
    boardColumns: Record<string, MdmarkViewBoardColumn | undefined>;
}) => void;
/** 描いたビューのカードの `aria-current` と表形式の行の `aria-selected` を、`key` の項目だけ `true` にする（描き直さない） */
export declare const selectViewItem: ({ el, key, }: {
    el: HTMLElement;
    key: string | undefined;
}) => void;
/** `render` が描いた `div.mdmark-view` の `data-view` と中の表から、切り替えとボードを配置して付ける。追加した要素を取り除き、表を元に戻す関数を返却する */
export declare const attachView: (view: HTMLElement) => (() => void);
