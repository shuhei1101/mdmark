/** 選んだタブ名を残す localStorage のキーの頭。キーは `{頭}{group}` */
export declare const TAB_CHOICE_KEY_PREFIX = "mdmark-tabs:";
/** 読者が選んだ組の無いタブのタブ名を、`partKey`（種類 `tabs`）の鍵で参照する記録 */
export type TabStates = Map<string, {
    name: string;
    marker: string;
}>;
/** localStorage に残したタブ名を読み込む。取り出しと読み込み出しで例外が出たら `console.warn` に出して `undefined` を返却する */
export declare const loadTabChoice: (group: string) => string | undefined;
/** 選んだタブ名を localStorage に残す。取り出しと書き込みで例外が出たら `console.warn` に出して続ける */
export declare const saveTabChoice: (choice: {
    group: string;
    name: string;
}) => void;
/** タブ 1 組に、タブの並びと切り替えを付け、削除する関数を返却する。`record` を指定すると、組の無いタブの選んだタブ名を記録から戻して記録する */
export declare const attachTabGroup: ({ tabs, record, }: {
    tabs: HTMLElement;
    record?: {
        root: HTMLElement;
        states: TabStates;
    } | undefined;
}) => (() => void);
/** 並びの選んだタブのボタンが見える範囲（左右から端のボタンの幅を除いた範囲）の外にあれば、並びの横のスクロール位置だけを動かして全体を入れる（最初・最後のタブは並びの端まで動かす）。配置が無い（`clientWidth` が 0）ときは何もしない */
export declare const revealSelectedTab: (tablist: HTMLElement) => void;
/** 並びを `div.mdmark-tablist-wrap` で包み、残りのタブがある側の端にだけ、押すと並びを見える幅の 8 割だけ動かすボタンを出す。外す関数を返却する */
export declare const attachTablistScroll: (tablist: HTMLElement) => (() => void);
/** 要素を含む `role="tabpanel"` を外側から順にたどり、その中身のタブを選ぶ。選んだタブ名は残さず、同じ組のタブも統一しない。タブの中に無ければ何もしない */
export declare const revealTabTarget: (target: Element) => void;
/** 各 `mdmark-tabs` の頭にタブの並びを配置し、中身を `role="tabpanel"` にして 1 つ目（組を持つなら残したタブ名のタブ）を選ぶ。URL の `#ID` が選ばれていない中身の中を指すときは、残したタブ名より先にそのタブを選んで要素へ移る。タブの並びを取り除き、中身を `render` の構造に戻す関数を返却する */
export declare const attachTabs: ({ root, options, }: {
    root: HTMLElement;
    options?: {
        /** URL の `#ID` を追うか。`false` なら `#ID` の指すタブを選ばない（既定 `true`） */
        followHash?: boolean;
        /** 組の無いタブの選択の記録（省くと記録しない） */
        states?: TabStates | undefined;
    };
}) => (() => void);
