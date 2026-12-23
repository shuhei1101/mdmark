/** 図の文字の改行のタグを改行の文字にし、その前後の半角空白とタブを除く。文字の参照を戻す前の文字に使用する */
export declare const toMultilineLabel: (text: string) => string;
/** 図の文字の改行のタグと改行の文字を、前後の半角空白とタブを含めて空白 1 つにする */
export declare const toSingleLineLabel: (text: string) => string;
/** 線のラベルの改行のタグを改行の文字にし、連続する半角空白を 1 つにまとめる */
export declare const toWireLabel: (text: string) => string;
