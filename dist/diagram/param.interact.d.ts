import type { MdmarkParamDefinition } from "./definition.ts";
/** 操作できる部品の操作を付けるときの指定 */
export type ParamOptions = {
    /** 操作できる部品のカスタム要素だけが指定する。スライダーの `input` ごとに、グラフを描き直した後で `knob.key` と今の値で呼ぶ */
    onChange?: ((args: {
        key: string;
        value: number;
    }) => void) | undefined;
};
/** `element` の中の操作できる部品に、`root` の中の順に `offset` を加算した番号を `data-param-index` で付ける。部品を並べ替える・複製する・別の文書に差し込む前に呼び、`attachParams` が部品ごとに自分の定義を参照できるようにする。付いている番号は変えない */
export declare const tagParams: ({ root, element, offset, }: {
    root: ParentNode;
    element?: ParentNode;
    offset?: number;
}) => void;
/** `root` の中の操作できる部品ごとに、スライダーの値でグラフを再描画する操作と、今の値を写す操作を付ける。`data-param-index` を持つ部品はその番号の、持たない部品は `div.mdmark-param` の並びの順の `definitions` を参照する。付けた操作を削除する関数を返却する */
export declare const attachParams: ({ root, definitions, options, }: {
    root: HTMLElement;
    definitions: MdmarkParamDefinition[];
    options?: ParamOptions;
}) => (() => void);
