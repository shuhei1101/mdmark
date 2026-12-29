/** 完了を待たずに始めた描画の処理を、描画ごとにまとめて待つ記録 */
export type DrawnWaits = {
    /** 次の描画を始める。前の描画の待ちを打ち切り、記録を空にする */
    start: () => void;
    /** 今の描画に、終わるのを待つ処理を追加する。`wait` は `whenDrawn` が待つたびに呼ぶ */
    add: (wait: () => Promise<unknown>) => void;
    /** 文書を片付ける。待っている `whenDrawn` を解決し、以降の `whenDrawn` は待たずに解決する */
    end: () => void;
    /** 今の描画の処理が全て終わったら解決する。reject しない */
    whenDrawn: () => Promise<void>;
};
/** 描画の待ちの記録を作る */
export declare const createDrawnWaits: () => DrawnWaits;
