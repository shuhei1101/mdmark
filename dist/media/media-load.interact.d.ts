/** 文書へ入れる前の本文の、再生バーを持つ動画・音声の読み込みと自動再生を遅らせる */
export declare const deferMediaLoads: (root: ParentNode) => void;
/** `root` の中の再生バーを持つ動画・音声を、画面に近づいた時に読み込み、文書から取り除かれた時に解放する。まだ近づいていない要素と、まだ画面に入っていない要素の監視を解除する関数を返却する（読み込みを始めた要素の解放は続ける） */
export declare const attachMediaLoads: ({ root, mediaAutoplay, }: {
    /** 描いた文書の根 */
    root: HTMLElement;
    /** 自動再生の動画・音声が初めて画面に入った時に呼び、再生を始めるかを返却する（省くと始める） */
    mediaAutoplay?: (() => boolean) | undefined;
}) => (() => void);
