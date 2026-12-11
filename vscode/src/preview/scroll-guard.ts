/** 動かす行が、見えている範囲の先頭からこの行数以内にあるときは `revealRange` を呼ばない */
export const REVEAL_MARGIN_LINES = 6;

/** `revealLine` で動かした行を覚え、次に届く見えている範囲の通知が自分の発生させたものかを判定する。時間で捨てない */
export type EditorScrollGuard = {
  /** 行が見えている範囲の先頭から `REVEAL_MARGIN_LINES` 行以内にあれば `false`（覚えを作らない）、それ以外は行を覚えて `true` */
  shouldReveal: (args: { line: number; visibleStart: number }) => boolean;
  /** 覚えがあり、見えている範囲がその行を含むなら `false`（送信しない）。どちらの場合も覚えを削除する。覚えが無ければ `true` */
  takeVisibleRange: (range: { start: number; end: number }) => boolean;
};

/** 動かした行の覚えを持つ `EditorScrollGuard` を作る */
export const createEditorScrollGuard = (): EditorScrollGuard => {
  /** 動かした行 */
  let revealedLine: number | undefined;
  return {
    shouldReveal: ({ line, visibleStart }) => {
      if (line >= visibleStart && line - visibleStart <= REVEAL_MARGIN_LINES) {
        return false;
      }
      revealedLine = line;
      return true;
    },
    takeVisibleRange: (range) => {
      const line = revealedLine;
      revealedLine = undefined;
      if (line === undefined) {
        return true;
      }
      return !(range.start <= line && line <= range.end);
    },
  };
};
