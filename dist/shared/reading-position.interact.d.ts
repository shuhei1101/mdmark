/** `redraw` を呼び、要素の下端が動いた分をスクロールの位置に加えて、読んでいる箇所の画面上の位置を保つ。`timing` が `sync` なら直後、`frame` なら次の画面の更新の直前に補正する */
export declare const keepReadingPosition: ({ element, timing, redraw, }: {
    element: HTMLElement;
    timing: "sync" | "frame";
    redraw: () => void;
}) => void;
/** `keepReadingPosition` の後の、補正を待つ間に続けて描く処理を呼び、その間に詰められたスクロールの位置も補正に含める。待つ補正が無ければ、そのまま呼ぶ */
export declare const continueReadingPosition: <T>({ element, redraw, }: {
    element: HTMLElement;
    redraw: () => T;
}) => T;
/** 片付ける要素を、補正を待つ記録から取り除く。`overflow-anchor` は、予約した補正が元の値へ戻す */
export declare const dropReadingPosition: (element: HTMLElement) => void;
