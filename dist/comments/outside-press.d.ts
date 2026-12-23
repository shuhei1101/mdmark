/** 外側の押下を受け取る対象（開いている入力欄か吹き出しの、押下した時点の状態） */
export type OutsidePressTarget = {
    /** `pointerdown` で内側として扱う要素か（吹き出しは、開いたマーカーを含む） */
    contains: (node: Node) => boolean;
    /** 確認が不要なら `clean`、記載した内容があれば `dirty`、保存・修正・削除を待つ間は `busy` */
    state: "clean" | "dirty" | "busy";
    /** 入力欄か吹き出しの要素（`click` は、この中だけを内側として扱う） */
    element: HTMLElement;
};
/** 開いている入力欄か吹き出しの外側の押下を受け取り、状態に応じて閉じる・確認する・何もしないを選ぶ。受け取りを解除する関数を返却する */
export declare const attachOutsidePress: ({ current, close, confirmLeave, }: {
    /** 開いている対象（無ければ `undefined`） */
    current: () => OutsidePressTarget | undefined;
    /** フォーカスを戻さずに閉じる */
    close: () => void;
    /** 破棄してよいかを確認する。破棄しないなら、本文の欄へフォーカスを移して偽を返却する */
    confirmLeave: () => boolean;
}) => (() => void);
