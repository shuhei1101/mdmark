/** 再生のボタンを押すと再生のダイアログを開いて再生し（`mediaAutoplay` が `false` を返すか例外を投げたときは再生を始めずに開き）、閉じたら再生を止めて削除する。受け取りを解除する関数を返却する */
export declare const attachMediaModal: ({ root, mediaAutoplay, }: {
    root: HTMLElement;
    mediaAutoplay?: (() => boolean) | undefined;
}) => (() => void);
