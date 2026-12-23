/** 改行のタグ（`<br>`・`<br/>`・`<br />`・`</br>`。大文字を含む）と、その前後の半角空白・タブ */
const BREAK_TAG_RE = /[ \t]*<(?:br[ \t]*\/?|\/br)>[ \t]*/gi;

/** 図の文字の改行のタグを改行の文字にし、その前後の半角空白とタブを除く。文字の参照を戻す前の文字に使用する */
export const toMultilineLabel = (text: string): string =>
  text.replace(BREAK_TAG_RE, "\n");

/** 図の文字の改行のタグと改行の文字を、前後の半角空白とタブを含めて空白 1 つにする */
export const toSingleLineLabel = (text: string): string =>
  toMultilineLabel(text).replace(/[ \t]*\r?\n[ \t]*/g, " ");

/** 線のラベルの改行のタグを改行の文字にし、連続する半角空白を 1 つにまとめる */
export const toWireLabel = (text: string): string =>
  toMultilineLabel(text).replace(/ {2,}/g, " ");
