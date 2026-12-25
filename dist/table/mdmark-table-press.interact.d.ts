/** 編集中の押下の監視 */
export type CellPressWatch = {
    /** 入力欄の外を押している間なら、確定を待つ状態にして `true` を返却する */
    defer: () => boolean;
    /** 確定を待っていれば、その場で確定する */
    settle: () => void;
    /** 受け取りを解除する */
    stop: () => void;
};
/** どれかの表で、フォーカスが外れてから、押した操作の処理が終わった後の次のタスクまでの間か */
export declare const isCellPressPending: () => boolean;
/** 押した操作の処理が終わった後に 1 回だけ呼ぶ処理を予約する */
export declare const afterCellPress: (run: () => void) => void;
/** 編集を始めてから終えるまで `window` で押下を受け、押した要素の処理より前か、押下が終わった後に 1 回だけ確定する */
export declare const watchCellPress: ({ cell, commit, }: {
    cell: HTMLElement;
    commit: () => void;
}) => CellPressWatch;
