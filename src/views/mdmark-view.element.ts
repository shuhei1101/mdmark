import { pageModuleLimit } from "../module-limit.ts";
import { loadPartModule, reportPartFailureOnce } from "../part-modules.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { attachOverscrollContain } from "../shared/overscroll.interact.ts";
import type { MdmarkScrollPosition } from "../shared/scroll-position.logic.ts";
import {
  captureTableState,
  restoreTableState,
  type TableState,
} from "../table/table.interact.ts";
import type { FilterKind } from "../table/table.logic.ts";
import { attachStickyRows } from "../table/table-sticky.interact.ts";
import {
  captureViewFocus,
  restoreViewFocus,
} from "./mdmark-view-focus.interact.ts";
import {
  checkViewElementOptions,
  checkViewOptions,
  type MdmarkViewBoardColumn,
  type MdmarkViewOptions,
  type ViewIconName,
} from "./spec.ts";
import { viewElements } from "./view-scope.interact.ts";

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
export const VIEW_ELEMENT_NAME = "mdmark-view";

/** 代入を受け取るプロパティ */
const PROPERTIES = [
  "columns",
  "items",
  "group",
  "default",
  "filter",
  "sortOrder",
  "icons",
  "renderCard",
  "selected",
  "order",
  "columnEmptyText",
  "boardColumns",
  "viewSwitch",
  "filterDrawer",
  "stackMaxWidth",
  "dragScroll",
  "fill",
  "scrollPosition",
] as const;

/** 描き直しでスクロールの位置を保つ要素: ボード・表の区画・表を包む横のスクロールの要素 */
const SCROLL_AREAS = [
  ".mdmark-view-board",
  ".mdmark-view-table",
  ".mdmark-view-table .mdmark-table-scroll",
] as const;

/** 描き直しの前後で保つ表示の状態 */
type ViewState = {
  /** 表示しているビュー */
  mode?: string;
  /** 表形式の並べ替え・絞り込み */
  table?: TableState;
  /** `SCROLL_AREAS` の要素のスクロールの位置 */
  scrolls?: Array<{ selector: string; top: number; left: number }>;
};

/** `extends` に渡せる関数かを確認する。HTMLElement の無い環境（Node）の基底に使用する */
const isElementClass = (value: unknown): value is typeof HTMLElement =>
  typeof value === "function";

/** HTMLElement の無い環境（Node）で `extends` に渡す空の関数 */
const emptyBase: unknown = function emptyBase() {};

/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement === "undefined" && isElementClass(emptyBase)
    ? emptyBase
    : HTMLElement;

/** ビューの部品のモジュール */
type ViewModule = Awaited<ReturnType<typeof loadPartModule<"view">>>["module"];

/** 指定の誤り */
type ViewIssue = { name: string; reason: string };

/** `items` の構造とキーの重なりを確かめ、誤りがあれば最初の 1 つを返却する */
const checkItems = (items: unknown): ViewIssue | undefined => {
  if (!Array.isArray(items)) {
    return { name: "items", reason: "は項目の配列で指定してください。" };
  }
  const keys = new Set<string>();
  for (const [index, item] of items.entries()) {
    if (!isRecord(item) || !isRecord(item["values"])) {
      return {
        name: `items[${String(index)}]`,
        reason: "は key と values を持つオブジェクトで指定してください。",
      };
    }
    if (typeof item["key"] !== "string" || item["key"] === "") {
      return {
        name: `items[${String(index)}].key`,
        reason: "は空でない文字列で指定してください。",
      };
    }
    if (keys.has(item["key"])) {
      return {
        name: `items[${String(index)}].key`,
        reason:
          "がほかの項目と重なっています。項目ごとに異なるキーにしてください。",
      };
    }
    keys.add(item["key"]);
  }
  return undefined;
};

/** `checkViewOptions` の `TypeError` のメッセージを、指定の名前と誤りの内容に分ける */
const issueOf = (error: TypeError): ViewIssue => {
  const match = /^(\S+) (.*)$/.exec(error.message);
  return match
    ? { name: match[1] ?? "", reason: match[2] ?? "" }
    : { name: "items", reason: error.message };
};

/** 列名と項目を代入すると、次のマイクロタスクでビューか通知ブロックを描くカスタム要素 */
export class MdmarkViewElement extends BaseElement {
  #columns: string[] | undefined;
  #items: MdmarkViewItem[] | undefined;
  #group: string | undefined;
  #default: "board" | "table" | undefined;
  #filter: Record<string, FilterKind> | undefined;
  #sortOrder: Record<string, Record<string, number>> | undefined;
  #icons: Record<string, ViewIconName> | undefined;
  #renderCard: MdmarkViewRenderCard | undefined;
  #selected: string | undefined;
  #order: string[] | undefined;
  #columnEmptyText: Record<string, string> | undefined;
  #boardColumns: Record<string, MdmarkViewBoardColumn | undefined> | undefined;
  #viewSwitch: boolean | undefined;
  #filterDrawer: boolean | undefined;
  #stackMaxWidth: number | undefined;
  #dragScroll: boolean | undefined;
  #fill: boolean | undefined;
  #scrollPosition: MdmarkScrollPosition | undefined;
  /** 前の描画で使用した `scrollPosition.resetKey`（縦の位置を先頭へ戻すかを判定する） */
  #renderedResetKey: string | undefined;
  /** 自身の幅の変化を受け、縦に並べるかを再判定する */
  #resizeObserver: ResizeObserver | undefined;
  #pending = false;
  /** 選択中の項目のほかの指定が変わり、描き直しが要るか */
  #stale = true;
  /** 描いたときの部品のモジュール（描いていなければ `undefined`） */
  #module: ViewModule | undefined;
  #detach: (() => void) | undefined;
  /** 描画の番号。部品のモジュールを待つ間に次の描画が始まったら、前の描画をやめる */
  #renders = 0;

  /** 列名 */
  get columns(): string[] | undefined {
    return this.#columns;
  }

  set columns(value: string[] | undefined) {
    this.#columns = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 項目 */
  get items(): MdmarkViewItem[] | undefined {
    return this.#items;
  }

  set items(value: MdmarkViewItem[] | undefined) {
    this.#items = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** ボードで列に分ける列名 */
  get group(): string | undefined {
    return this.#group;
  }

  set group(value: string | undefined) {
    this.#group = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 描いた直後に出すビュー */
  get default(): "board" | "table" | undefined {
    return this.#default;
  }

  set default(value: "board" | "table" | undefined) {
    this.#default = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 絞り込みを付ける列と種類 */
  get filter(): Record<string, FilterKind> | undefined {
    return this.#filter;
  }

  set filter(value: Record<string, FilterKind> | undefined) {
    this.#filter = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 表形式で値ごとの並べ替えの順を指定する列名と、値と順の番号の組 */
  get sortOrder(): Record<string, Record<string, number>> | undefined {
    return this.#sortOrder;
  }

  set sortOrder(value: Record<string, Record<string, number>> | undefined) {
    this.#sortOrder = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** ボードの列の見出しのアイコンの対応 */
  get icons(): Record<string, ViewIconName> | undefined {
    return this.#icons;
  }

  set icons(value: Record<string, ViewIconName> | undefined) {
    this.#icons = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** ボードのカードの中身の描き方 */
  get renderCard(): MdmarkViewRenderCard | undefined {
    return this.#renderCard;
  }

  set renderCard(value: MdmarkViewRenderCard | undefined) {
    this.#renderCard = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 選択中の項目のキー。代入し直すと、描き直さずに選択中の表示だけを書き換える */
  get selected(): string | undefined {
    return this.#selected;
  }

  set selected(value: string | undefined) {
    this.#selected = value;
    this.scheduleRender();
  }

  /** ボードの列の値の並び */
  get order(): string[] | undefined {
    return this.#order;
  }

  set order(value: string[] | undefined) {
    this.#order = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** ボードの 0 件の列に出す、値ごとの文言 */
  get columnEmptyText(): Record<string, string> | undefined {
    return this.#columnEmptyText;
  }

  set columnEmptyText(value: Record<string, string> | undefined) {
    this.#columnEmptyText = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** ボードの列の値ごとの、見出しの件数と末尾の要素 */
  get boardColumns():
    | Record<string, MdmarkViewBoardColumn | undefined>
    | undefined {
    return this.#boardColumns;
  }

  set boardColumns(value:
    | Record<string, MdmarkViewBoardColumn | undefined>
    | undefined,) {
    this.#boardColumns = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** `false` のときはボードと表形式の切り替えを出さない */
  get viewSwitch(): boolean | undefined {
    return this.#viewSwitch;
  }

  set viewSwitch(value: boolean | undefined) {
    this.#viewSwitch = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** `false` のときは表形式の絞り込みを出さない */
  get filterDrawer(): boolean | undefined {
    return this.#filterDrawer;
  }

  set filterDrawer(value: boolean | undefined) {
    this.#filterDrawer = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 要素の幅がこの値（px）以下のとき、ボードの列を縦に並べる */
  get stackMaxWidth(): number | undefined {
    return this.#stackMaxWidth;
  }

  set stackMaxWidth(value: number | undefined) {
    this.#stackMaxWidth = value;
    const valid =
      value === undefined ||
      (typeof value === "number" && Number.isInteger(value) && value >= 1);
    if (!valid || !this.#module || !this.#detach) {
      // 誤りの通知と、通知ブロックからの戻りと、まだ描いていないときは描画で判定する
      this.#stale = true;
      this.scheduleRender();
      return;
    }
    this.applyStacked();
  }

  /** `true` でボードの列の背景のドラッグで横にスクロールする */
  get dragScroll(): boolean | undefined {
    return this.#dragScroll;
  }

  set dragScroll(value: boolean | undefined) {
    this.#dragScroll = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** `true` でボードと表形式の表を要素の高さに収め、中でスクロールさせる */
  get fill(): boolean | undefined {
    return this.#fill;
  }

  set fill(value: boolean | undefined) {
    this.#fill = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** スクロール位置の扱い（`fill` のビューのみ参照する）。`resetKey` が前に描いた値と違うと、縦の位置を先頭へ戻す */
  get scrollPosition(): MdmarkScrollPosition | undefined {
    return this.#scrollPosition;
  }

  set scrollPosition(value: MdmarkScrollPosition | undefined) {
    this.#scrollPosition = value;
    this.#stale = true;
    this.scheduleRender();
  }

  /** 要素の幅が `stackMaxWidth` 以下かで、描き直さずにボードを縦に並べるかを切り替える */
  applyStacked(): void {
    if (!this.#module || !this.#detach) {
      return;
    }
    const stacked = this.#isStacked();
    if (!stacked && !this.#find(".mdmark-view-board.is-stacked")) {
      // 縦に並べておらず、並べもしないときは部品のモジュールを呼ばない
      return;
    }
    this.#module.setViewStacked({ el: this, stacked });
  }

  /** 要素の幅が `stackMaxWidth` 以下か */
  #isStacked(): boolean {
    const max = this.#stackMaxWidth;
    return typeof max === "number" && this.getBoundingClientRect().width <= max;
  }

  /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、描画を予約する */
  connectedCallback(): void {
    for (const name of PROPERTIES) {
      if (Object.hasOwn(this, name)) {
        const value: unknown = Reflect.get(this, name);
        Reflect.deleteProperty(this, name);
        Reflect.set(this, name, value);
      }
    }
    this.#stale = true;
    this.scheduleRender();
    if (typeof ResizeObserver !== "undefined") {
      this.#resizeObserver ??= new ResizeObserver(() => {
        this.applyStacked();
      });
      this.#resizeObserver.observe(this);
    }
  }

  /** `document` の受け取りを解除し、幅の受け取りを止める（プロパティは残し、ページへ戻すと描き直す） */
  disconnectedCallback(): void {
    this.#resizeObserver?.disconnect();
    this.#detach?.();
    this.#detach = undefined;
    this.#stale = true;
  }

  /** 描画を次のマイクロタスクに 1 回だけ予約する */
  scheduleRender(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    queueMicrotask(() => {
      void this.renderNow();
    });
  }

  /** 指定を確認し、誤りがあれば通知ブロックを、無ければビューの部品のモジュールの `drawView` で描く */
  async renderNow(): Promise<void> {
    this.#pending = false;
    const items = this.#items;
    if (
      !this.isConnected ||
      this.#columns === undefined ||
      items === undefined
    ) {
      return;
    }
    const issue = this.#check();
    if (!issue && this.#selectOnly()) {
      return;
    }
    this.#renders += 1;
    const render = this.#renders;
    if (issue) {
      this.#showIssue(issue);
      return;
    }
    const module = await this.#loadViewModule();
    if (!module || !this.#isCurrent(render)) {
      return;
    }
    const state = this.#captureState();
    const focusRecord = captureViewFocus(this);
    this.#detach?.();
    this.#module = module;
    this.#stale = false;
    this.#detach = this.#draw({ module, items });
    this.#restoreState({ state, resets: this.#takeReset() });
    restoreViewFocus({ root: this, record: focusRecord });
  }

  /** 縦のスクロールの位置を先頭へ戻すか（`fill` のビューで、`resetKey` が前の描画と違うか）を返却し、今の `resetKey` を描いた値として記録する */
  #takeReset(): boolean {
    const resetKey = this.#scrollPosition?.resetKey;
    const resets = this.#fill === true && resetKey !== this.#renderedResetKey;
    this.#renderedResetKey = resetKey;
    return resets;
  }

  /** 要素の `data-fill` を `fill` に合わせてから `drawView` で描き、描画を片付ける関数を返却する */
  #draw({
    module,
    items,
  }: {
    module: ViewModule;
    items: MdmarkViewItem[];
  }): () => void {
    this.toggleAttribute("data-fill", this.#fill === true);
    const detachView = module.drawView({
      el: this,
      opts: this.#options(items),
      hooks: {
        keys: items.map((item) => item.key),
        renderCard: this.#renderCard,
        selected: this.#selected,
        order: this.#order,
        columnEmptyText: this.#columnEmptyText,
        boardColumns: this.#boardColumns,
        viewSwitch: this.#viewSwitch,
        filterDrawer: this.#filterDrawer,
        stacked: this.#isStacked(),
        dragScroll: this.#dragScroll,
        onItemClick: (key) => {
          this.dispatchEvent(
            new CustomEvent<MdmarkViewItemClickDetail>("mdmark-item-click", {
              detail: { key },
              bubbles: true,
              composed: true,
            }),
          );
        },
      },
    });
    // 高さに収めた表は、見出し行と集計の行を区画の上端と下端に留める
    const detachSticky =
      this.#fill === true ? attachStickyRows(this) : undefined;
    const detachOverscroll =
      this.#fill === true
        ? attachOverscrollContain(
            SCROLL_AREAS.flatMap((selector) => this.#find(selector) ?? []),
          )
        : undefined;
    return () => {
      detachOverscroll?.();
      detachSticky?.();
      detachView();
    };
  }

  /** 描画の番号 `render` が最後の描画で、要素が文書の中にあるか */
  #isCurrent(render: number): boolean {
    return render === this.#renders && this.isConnected;
  }

  /** 選択中の項目のほかの指定が変わっていなければ、描き直さずに選択中の項目だけを切り替え、切り替えたかを返却する */
  #selectOnly(): boolean {
    if (this.#stale || !this.#module || !this.#detach) {
      return false;
    }
    this.#module.selectViewItem({ el: this, key: this.#selected });
    return true;
  }

  /** 描いていたビューを外し、指定の誤りの通知ブロックを描く */
  #showIssue(issue: ViewIssue): void {
    this.#detach?.();
    this.#detach = undefined;
    this.#stale = true;
    this.#showNotice(
      renderNotice({
        name: issue.name,
        figure: false,
        source: "data",
        reason: issue.reason,
      }),
    );
  }

  /** ビューの部品のモジュールを読み込む。読み込めなければ通知ブロックを描いて `undefined` を返却する */
  async #loadViewModule(): Promise<ViewModule | undefined> {
    try {
      const { module } = await loadPartModule({
        name: "view",
        limit: pageModuleLimit(),
      });
      return module;
    } catch (error) {
      reportPartFailureOnce({ name: "view", error });
      this.#showNotice(
        renderNotice({ name: "view", figure: false, source: "part" }),
      );
      return undefined;
    }
  }

  /** 指定を確認し、最初の誤りを返却する */
  #check(): ViewIssue | undefined {
    const itemsIssue = checkItems(this.#items);
    if (itemsIssue) {
      return itemsIssue;
    }
    if (
      this.#renderCard !== undefined &&
      typeof this.#renderCard !== "function"
    ) {
      return { name: "renderCard", reason: "は関数で指定してください。" };
    }
    if (this.#selected !== undefined && typeof this.#selected !== "string") {
      return {
        name: "selected",
        reason: "は項目のキーの文字列で指定してください。",
      };
    }
    const elementIssue = checkViewElementOptions({
      order: this.#order,
      columnEmptyText: this.#columnEmptyText,
      boardColumns: this.#boardColumns,
      viewSwitch: this.#viewSwitch,
      filterDrawer: this.#filterDrawer,
      stackMaxWidth: this.#stackMaxWidth,
      dragScroll: this.#dragScroll,
      fill: this.#fill,
      scrollPosition: this.#scrollPosition,
    });
    if (elementIssue) {
      return elementIssue;
    }
    try {
      checkViewOptions({ el: this, ...this.#options(this.#items ?? []) });
    } catch (error) {
      if (error instanceof TypeError) {
        return issueOf(error);
      }
      throw error;
    }
    return undefined;
  }

  /** `drawView` に渡す指定（省いたプロパティは渡さない） */
  #options(items: MdmarkViewItem[]): MdmarkViewOptions {
    return {
      columns: this.#columns ?? [],
      items: items.map((item) => item.values),
      ...(this.#group === undefined ? {} : { group: this.#group }),
      ...(this.#default === undefined ? {} : { default: this.#default }),
      ...(this.#filter === undefined ? {} : { filter: this.#filter }),
      ...(this.#sortOrder === undefined ? {} : { sortOrder: this.#sortOrder }),
      ...(this.#icons === undefined ? {} : { icons: this.#icons }),
    };
  }

  /** 要素の中を class `mdmark` の要素の中の通知ブロックにする */
  #showNotice(html: string): void {
    this.removeAttribute("data-fill");
    const root = document.createElement("div");
    root.className = "mdmark";
    root.innerHTML = html;
    this.replaceChildren(root);
  }

  /** このビューの中の、`selector` に該当する最初の要素（列の末尾の要素の中の別のビューは除く） */
  #find(selector: string): HTMLElement | undefined {
    return viewElements({ root: this, selector })[0];
  }

  /** 表示しているビューと、表形式の並べ替え・絞り込みと、スクロールの位置を記録する */
  #captureState(): ViewState {
    if (!this.#find(".mdmark-view")) {
      return {};
    }
    const mode = this.#find('.mdmark-view-switch-item[aria-pressed="true"]')
      ?.dataset["mode"];
    const table = this.#find(".mdmark-view-table .mdmark-table");
    return {
      ...(mode === undefined ? {} : { mode }),
      ...(table ? { table: captureTableState(table) } : {}),
      scrolls: this.#captureScrolls(),
    };
  }

  /** `SCROLL_AREAS` の要素のスクロールの位置 */
  #captureScrolls(): NonNullable<ViewState["scrolls"]> {
    return SCROLL_AREAS.flatMap((selector) => {
      const area = this.#find(selector);
      return area
        ? [{ selector, top: area.scrollTop, left: area.scrollLeft }]
        : [];
    });
  }

  /** 記録したビューと並べ替え・絞り込みを同じ列名について戻し、続けてスクロールの位置を戻す（`resets` が真なら縦は先頭にする） */
  #restoreState({
    state,
    resets,
  }: {
    state: ViewState;
    resets: boolean;
  }): void {
    if (state.mode !== undefined) {
      this.#find(
        `.mdmark-view-switch-item[data-mode="${CSS.escape(state.mode)}"]:not(:disabled)`,
      )?.click();
    }
    const table = this.#find(".mdmark-view-table .mdmark-table");
    if (table && state.table) {
      restoreTableState({ wrapper: table, state: state.table });
    }
    for (const { selector, top, left } of state.scrolls ?? []) {
      this.#find(selector)?.scrollTo({
        top: resets ? 0 : top,
        left,
        behavior: "instant",
      });
    }
  }
}

/** 登録先に `mdmark-view` が登録されていなければ `MdmarkViewElement` を登録する */
export const defineViewElement = (registry: CustomElementRegistry): void => {
  if (registry.get(VIEW_ELEMENT_NAME) === undefined) {
    registry.define(VIEW_ELEMENT_NAME, MdmarkViewElement);
  }
};
