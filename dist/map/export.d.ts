/** 書き出す図の形式 */
export type MapExportFormat = "svg" | "png";
/** 書き出した SVG と等倍の大きさ */
export type MapExportImage = {
    svg: string;
    width: number;
    height: number;
};
/** 図の枠のタイトル（無ければ `図 {番号}`）に拡張子を付け、使用できない文字を `_` にしたファイル名を返却する */
export declare const mapExportFileName: ({ title, index, format, }: {
    title: string | undefined;
    index: number;
    format: MapExportFormat;
}) => string;
/** 表示する枠の中の図を、図の外へはみ出すラベルを含む大きさで、計算したスタイルを書き写した DOM を `foreignObject` に入れた、外部の資源を持たない SVG の文字にする */
export declare const exportMapSvg: (stage: HTMLElement) => MapExportImage;
/** SVG を幅・高さが 2 倍の PNG の Blob にする（作れなければ null） */
export declare const exportMapPng: (image: MapExportImage) => Promise<Blob | null>;
/** 範囲の図の枠の書き出すボタンに、「SVG」「PNG」の要素の開閉と保存を付け、片付ける関数を返却する */
export declare const attachMapExport: ({ range, options, }: {
    range: HTMLElement;
    options: {
        index: number;
        title: () => string | undefined;
    };
}) => (() => void);
