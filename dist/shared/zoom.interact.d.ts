import { type LayoutSteps } from "./layout-steps.logic.ts";
/** 押した位置からこの px を超えて動いたときだけ図を動かしたことにし、リンク先を開かない。超えないうちはグラフの項目のツールチップを優先する */
export declare const DRAG_THRESHOLD = 4;
/** `deltaMode` が行（`1`）の `wheel` を px に直すときの 1 行の量（px） */
export declare const WHEEL_LINE = 16;
/** ホイールの量を px に直す。行は `WHEEL_LINE` 倍、ページは横を `page.width`・縦を `page.height` 倍にする */
export declare const wheelDelta: ({ event, page, }: {
    event: {
        deltaX: number;
        deltaY: number;
        deltaMode: number;
    };
    page: {
        width: number;
        height: number;
    };
}) => {
    x: number;
    y: number;
};
/** 祖先のうち縦にスクロールする最も近い要素を返却する。無ければ文書のスクロールする要素 */
export declare const scrollParentOf: (element: HTMLElement) => Element;
/** 倍率が変わったときに呼ぶ関数。工程に区切った処理を返却すると、倍率を適用する処理の中で続けて進める */
export type ZoomChange = (args: {
    zoom: number;
    fit: number;
    /** 中身の上下左右に加えた長さ */
    inset: ZoomInset;
}) => LayoutSteps<void> | void;
/** 中身の上下左右に加える長さ（倍率を掛ける前の px）。中身の座標は変えず、加えた長さも含めて、スクロールの範囲と全体が収まる倍率を求める */
export type ZoomInset = {
    left: number;
    right: number;
    top: number;
    bottom: number;
};
/** `attachZoom` が返却する操作 */
export type ZoomControl = {
    /** 全体が収まる倍率と位置に戻す */
    reset(): void;
    /** 今の全体が収まる倍率を返却する */
    fit(): number;
    /** 今の倍率と位置を保ったまま、全体が収まる倍率とボタンの状態をもう一度求める */
    refit(): void;
    /** 中身の座標の矩形と周りの余白が表示する枠に収まる倍率と位置へ、`duration` ミリ秒かけて移す */
    focusRect(args: {
        rect: FocusRect;
        options: {
            margin: number;
            duration: number;
        };
    }): void;
    /** 倍率を変えずに、中身の座標の矩形の中心が表示する枠の中央に来る位置へ `duration` ミリ秒かけて移す。全体が収まる倍率で矩形が見えていれば移さない */
    centerRect(args: {
        rect: FocusRect;
        options: {
            duration: number;
        };
    }): void;
    /** 中身の大きさを差し替え、全体が収まる倍率に対する今の倍率の比（倍率の文字）を保つ */
    resize(next: {
        width: number;
        height: number;
    }): void;
    /** `resize` と同じ処理を、工程に区切って返却する */
    resizeSteps(next: {
        width: number;
        height: number;
    }): LayoutSteps<void>;
    /** 中身の上下左右に加える長さを差し替える処理。`keep` が真なら、今の倍率と、中身の画面上の位置を保つ（スクロールの範囲が足りない分は動く）。偽なら `resize` と同じく倍率の比を保つ */
    setInsetSteps(args: {
        inset: ZoomInset;
        keep: boolean;
    }): LayoutSteps<void>;
    /** 全体が収まる倍率に対する今の倍率の比を返却する */
    ratio(): number;
    /** 倍率を「全体が収まる倍率 × `ratio`」（下限・上限に収める）にし、表示する枠の中央にあった中身の座標を中央に保つ */
    setRatio(ratio: number): void;
    /** 付けた操作と監視を解除する */
    detach(): void;
};
/** 倍率を掛ける前の中身の座標の矩形 */
export type FocusRect = {
    x: number;
    y: number;
    width: number;
    height: number;
};
/** `attachZoom` を付けた表示する枠の操作を返却する（付けていなければ `undefined`） */
export declare const zoomControlOf: (viewport: HTMLElement) => ZoomControl | undefined;
/** `attachZoom` の付ける処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachZoomSteps: ({ viewport, content, size, tools, onChange, onPanStart, fitHeight, dragIgnore, dragOwner, keyTargets, percentBase, fitMin, touchPan, wheelToScroller, }: {
    /** 表示する枠 */
    viewport: HTMLElement;
    /** 倍率を掛ける中身（親の要素を倍率を掛けた大きさのノードにする） */
    content: HTMLElement;
    /** 中身の大きさ */
    size: {
        width: number;
        height: number;
    };
    /** `data-tool` のボタンを持つ要素 */
    tools: HTMLElement;
    /** 倍率が変わったときに呼ぶ関数（ボタンの状態を書き換える前に呼ぶ） */
    onChange?: ZoomChange;
    /** ドラッグで動かし始めたときに呼ぶ関数 */
    onPanStart?: () => void;
    /** 全体が収まる倍率を高さでも決めるか（既定 `true`。文書の中の図は幅だけで決める）。関数のときは倍率を求めるたびに呼ぶ */
    fitHeight?: boolean | (() => boolean);
    /** ドラッグを始めない要素のセレクタ（押せる所に加える） */
    dragIgnore?: string;
    /** 部品が自分でドラッグを受け持つ要素のセレクタ（ノードのリンクの上でもドラッグを始めない） */
    dragOwner?: string;
    /** キーを受ける要素（既定は表示する枠とボタンを持つ要素） */
    keyTargets?: HTMLElement[];
    /** 倍率の文字の基準（`fit` は全体が収まる倍率、`content` は中身の大きさを 100% とする。既定 `content`） */
    percentBase?: "fit" | "content";
    /** 全体が収まる倍率の下限（既定は下限なし。関数は全体が収まる倍率を求めるたびに呼ぶ） */
    fitMin?: number | (() => number);
    /** 指の移動の扱い（`native` は表示する枠のスクロールとしてブラウザに任せ、`pointer` は指もドラッグで動かす。既定 `pointer`） */
    touchPan?: "native" | "pointer";
    /** 拡大して縦にスクロールできる間のホイールを、縦にスクロールする祖先へ渡すか（既定 `false`） */
    wheelToScroller?: boolean;
}) => LayoutSteps<ZoomControl>;
/** 表示する枠と中身に、全体が収まる倍率の `ZOOM.minRatio` 倍から `ZOOM.maxRatio` 倍までの拡大・縮小（ボタン・キー・ピンチ）と、拡大中の移動（キー・ドラッグ）を付ける */
export declare const attachZoom: (options: Parameters<typeof attachZoomSteps>[0]) => ZoomControl;
