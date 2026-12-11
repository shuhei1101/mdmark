/** `root` の中の `data-fixed-width` の図の画像と動画の縦横の比を、読み込み次第 `--mdmark-media-ratio` に入れる。受け取りと入れた比を削除する関数を返却する */
export declare const attachMediaRatios: ({ root, }: {
    /** 描いた文書の根 */
    root: HTMLElement;
}) => (() => void);
