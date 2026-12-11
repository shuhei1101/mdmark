/** 部品設計『差分の状態の文』: 差分の場所に、行の代わりに出す短い文（変更が無い・比較対象が無い・読み込んでいる・2 つの文が同じ）の HTML を返却する。`loading` はスクリーンリーダーの対象にしない */
export declare const renderDiffMessage: ({ kind, spinner, }: {
    /** 出す文 */
    kind: "same" | "single" | "loading" | "identical";
    /** 回る表示を追加するか（`loading` のとき。待ちが 2 秒を過ぎたとき） */
    spinner?: boolean;
}) => string;
