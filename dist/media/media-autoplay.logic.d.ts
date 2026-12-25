/** 再生の開始の指定を 1 回呼び、再生を始めるかを返却する。`false` を返却した場合と例外を投げた場合のみ始めず、例外は `console.error` に出す */
export declare const shouldAutoplay: (mediaAutoplay: (() => boolean) | undefined) => boolean;
