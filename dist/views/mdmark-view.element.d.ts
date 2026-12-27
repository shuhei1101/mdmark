import type { MdmarkScrollPosition } from "../shared/scroll-position.logic.ts";
import type { FilterKind } from "../table/table.logic.ts";
import { type MdmarkViewBoardColumn, type ViewIconName } from "./spec.ts";
/** ビューのカスタム要素の項目 */
export type MdmarkViewItem = {
    /** 項目のキー。`mdmark-item-click` の `key` にする */
    key: string;
    /** 列名をキーにした値の組 */
    values: Record<string, string>;
};
/** ボードのカードの中身の描き方。返却した `Node` をカードの中に配置し、文字列は文字のまま出す */
export type MdmarkViewRenderCard = (item: MdmarkViewItem) => Node | string;
/** 項目の押下のイベントの値 */
export type MdmarkViewItemClickDetail = {
    /** 押した項目の `items[].key` */
    key: string;
};
/** カスタム要素の名前 */
export declare const VIEW_ELEMENT_NAME = "mdmark-view";
/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
declare const BaseElement: typeof HTMLElement;
/** 列名と項目を代入すると、次のマイクロタスクでビューか通知ブロックを描くカスタム要素 */
export declare class MdmarkViewElement extends BaseElement {
    #private;
    /** 列名 */
    get columns(): string[] | undefined;
    set columns(value: string[] | undefined);
    /** 項目 */
    get items(): MdmarkViewItem[] | undefined;
    set items(value: MdmarkViewItem[] | undefined);
    /** ボードで列に分ける列名 */
    get group(): string | undefined;
    set group(value: string | undefined);
    /** 描いた直後に出すビュー */
    get default(): "board" | "table" | undefined;
    set default(value: "board" | "table" | undefined);
    /** 絞り込みを付ける列と種類 */
    get filter(): Record<string, FilterKind> | undefined;
    set filter(value: Record<string, FilterKind> | undefined);
    /** 表形式で値ごとの並べ替えの順を指定する列名と、値と順の番号の組 */
    get sortOrder(): Record<string, Record<string, number>> | undefined;
    set sortOrder(value: Record<string, Record<string, number>> | undefined);
    /** ボードの列の見出しのアイコンの対応 */
    get icons(): Record<string, ViewIconName> | undefined;
    set icons(value: Record<string, ViewIconName> | undefined);
    /** ボードのカードの中身の描き方 */
    get renderCard(): MdmarkViewRenderCard | undefined;
    set renderCard(value: MdmarkViewRenderCard | undefined);
    /** 選択中の項目のキー。代入し直すと、描き直さずに選択中の表示だけを書き換える */
    get selected(): string | undefined;
    set selected(value: string | undefined);
    /** ボードの列の値の並び */
    get order(): string[] | undefined;
    set order(value: string[] | undefined);
    /** ボードの 0 件の列に出す、値ごとの文言 */
    get columnEmptyText(): Record<string, string> | undefined;
    set columnEmptyText(value: Record<string, string> | undefined);
    /** ボードの列の値ごとの、見出しの件数と末尾の要素 */
    get boardColumns(): Record<string, MdmarkViewBoardColumn | undefined> | undefined;
    set boardColumns(value: Record<string, MdmarkViewBoardColumn | undefined> | undefined);
    /** `false` のときはボードと表形式の切り替えを出さない */
    get viewSwitch(): boolean | undefined;
    set viewSwitch(value: boolean | undefined);
    /** `false` のときは表形式の絞り込みを出さない */
    get filterDrawer(): boolean | undefined;
    set filterDrawer(value: boolean | undefined);
    /** 要素の幅がこの値（px）以下のとき、ボードの列を縦に並べる */
    get stackMaxWidth(): number | undefined;
    set stackMaxWidth(value: number | undefined);
    /** `true` でボードの列の背景のドラッグで横にスクロールする */
    get dragScroll(): boolean | undefined;
    set dragScroll(value: boolean | undefined);
    /** `true` でボードと表形式の表を要素の高さに収め、中でスクロールさせる */
    get fill(): boolean | undefined;
    set fill(value: boolean | undefined);
    /** スクロール位置の扱い（`fill` のビューのみ参照する）。`resetKey` が前に描いた値と違うと、縦の位置を先頭へ戻す */
    get scrollPosition(): MdmarkScrollPosition | undefined;
    set scrollPosition(value: MdmarkScrollPosition | undefined);
    /** 要素の幅が `stackMaxWidth` 以下かで、描き直さずにボードを縦に並べるかを切り替える */
    applyStacked(): void;
    /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、描画を予約する */
    connectedCallback(): void;
    /** `document` の受け取りを解除し、幅の受け取りを止める（プロパティは残し、ページへ戻すと描き直す） */
    disconnectedCallback(): void;
    /** 描画を次のマイクロタスクに 1 回だけ予約する */
    scheduleRender(): void;
    /** 指定を確認し、誤りがあれば通知ブロックを、無ければビューの部品のモジュールの `drawView` で描く */
    renderNow(): Promise<void>;
}
/** 登録先に `mdmark-view` が登録されていなければ `MdmarkViewElement` を登録する */
export declare const defineViewElement: (registry: CustomElementRegistry) => void;
export {};
