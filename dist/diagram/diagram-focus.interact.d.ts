/** 図の中でフォーカスを持つ要素の場所 */
export type DiagramFocusRecord = 
/** グラフの項目（系列の番号と、同じ系列の項目の中の順番） */
{
    kind: "item";
    series: number;
    item: number;
}
/** 図の枠とスライダーの要素（描き直した後に同じ役割の要素を探すセレクター） */
 | {
    kind: "control";
    selector: string;
};
/** グラフの項目か、図の枠とスライダーの要素のうち、フォーカスを持つ要素の場所を記録する（図の枠の操作を解除する前に呼ぶ） */
export declare const captureDiagramFocus: (root: HTMLElement) => DiagramFocusRecord | undefined;
/** 記録に対応する項目か要素、パネルを開くボタン、図を表示する枠の順に、フォーカスを受ける最初の要素へ移す */
export declare const restoreDiagramFocus: ({ root, record, }: {
    root: HTMLElement;
    record: DiagramFocusRecord;
}) => void;
