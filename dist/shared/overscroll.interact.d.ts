/** `scrollers` のうち、縦にはみ出している最も外側の要素の端で、続けたスクロールを外側へ伝えないようにする。要素と直下の子の大きさが変わるたびに再判定し（どちらの大きさも変わらずに `scrollHeight` のみが変わる場合は、再判定しない）、解除する関数を返却する */
export declare const attachOverscrollContain: (scrollers: HTMLElement[]) => (() => void);
