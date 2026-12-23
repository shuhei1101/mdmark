import {
  brokenLineCount,
  estimateTextWidth,
  LABEL_METRICS,
  MAP_LAYOUT,
} from "./layout.ts";
import type { Sequence, SequenceFragment, SequenceNote } from "./sequence.ts";

/** 参加者の箱の文字の幅（箱の幅 150px から、左の余白 10px・右の余白 30px・左右の枠線 3px を除いた幅） */
const HEAD_TEXT_WIDTH = 107;

/** ノートの文字の大きさ */
const NOTE_TEXT_SIZE = 12;

/** 参加者の名前・ノート・ブロックのタイトル・区切りの、2 行目からの 1 行の高さ */
export const SEQUENCE_TEXT_LINE = 18;

/** シーケンス図の表示する 1 行 */
export type SequenceRow =
  | { kind: "message"; message: number }
  | { kind: "collapsed"; fragment: number; count: number }
  | { kind: "fragment"; fragment: number }
  | { kind: "section"; fragment: number; section: number }
  | { kind: "note"; note: number }
  | { kind: "gap" };

/** シーケンス図の見せ方 */
export type SequenceView = {
  order: string[];
  collapsed: number[];
  entered: number | undefined;
};

/** 並び順・閉じたブロック・中だけを描くブロックから、表示する参加者と行を返す */
export const sequenceRows = ({
  sequence,
  view,
}: {
  sequence: Sequence;
  view: SequenceView;
}): { participants: string[]; rows: SequenceRow[]; headRows: number } => {
  const entered =
    view.entered === undefined ? undefined : sequence.fragments[view.entered];
  const inScope = (message: number) =>
    entered === undefined ||
    (message >= entered.start && message < entered.end);
  const used = new Set<string>();
  sequence.messages.forEach((...[message, index]) => {
    if (inScope(index)) {
      used.add(message.from);
      used.add(message.to);
    }
  });
  const known = sequence.participants.map((item) => item.id);
  const order = [
    ...view.order.filter((id) => known.includes(id)),
    ...known.filter((id) => !view.order.includes(id)),
  ];
  const participants =
    entered === undefined ? order : order.filter((id) => used.has(id));
  const collapsed = new Set(view.collapsed);
  /** 中だけを描くブロックの外にはみ出すブロックか */
  const outsideEntered = (fragment: SequenceFragment): boolean =>
    entered !== undefined &&
    (fragment.start < entered.start || fragment.end > entered.end);
  /** メッセージを含む最も外側の閉じたブロック（中だけを描くブロックの外は数えない） */
  const closedOf = (message: number): number | undefined => {
    let found: number | undefined;
    sequence.fragments.forEach((...[fragment, index]) => {
      if (!collapsed.has(index) || index === view.entered) return;
      if (message < fragment.start || message >= fragment.end) return;
      if (outsideEntered(fragment)) return;
      const current =
        found === undefined ? undefined : sequence.fragments[found];
      if (current === undefined || fragment.depth < current.depth)
        found = index;
    });
    return found;
  };
  const rows: SequenceRow[] = [];
  const emitted = new Set<number>();
  sequence.messages.forEach((...[, index]) => {
    if (!inScope(index)) return;
    for (const [n, note] of sequence.notes.entries()) {
      if (note.after === index)
        rows.push({ kind: "gap" }, { kind: "note", note: n });
    }
    sequence.fragments.forEach((...[fragment, f]) => {
      if (
        fragment.start !== index ||
        collapsed.has(f) ||
        closedOf(index) !== undefined
      )
        return;
      if (f !== view.entered && outsideEntered(fragment)) return;
      rows.push({ kind: "gap" }, { kind: "fragment", fragment: f });
      fragment.sections.forEach((...[section, s]) => {
        if (s > 0 && section.start === index)
          rows.push(
            { kind: "gap" },
            { kind: "section", fragment: f, section: s },
          );
      });
    });
    sequence.fragments.forEach((...[fragment, f]) => {
      if (collapsed.has(f) || closedOf(index) !== undefined) return;
      fragment.sections.forEach((...[section, s]) => {
        if (s > 0 && section.start === index && fragment.start !== index)
          rows.push(
            { kind: "gap" },
            { kind: "section", fragment: f, section: s },
          );
      });
    });
    const closed = closedOf(index);
    if (closed !== undefined) {
      if (!emitted.has(closed)) {
        emitted.add(closed);
        const fragment = sequence.fragments[closed];
        const count =
          fragment === undefined
            ? 0
            : sequence.messages.filter(
                (...[, i]) =>
                  i >= fragment.start && i < fragment.end && inScope(i),
              ).length;
        rows.push({ kind: "collapsed", fragment: closed, count });
      }
      return;
    }
    rows.push({ kind: "message", message: index });
  });
  for (const [n, note] of sequence.notes.entries()) {
    if (note.after >= sequence.messages.length && entered === undefined)
      rows.push({ kind: "gap" }, { kind: "note", note: n });
  }
  const headLines = participants.map((id) =>
    brokenLineCount({
      text: sequence.participants.find((item) => item.id === id)?.label ?? id,
      width: HEAD_TEXT_WIDTH,
      measure: estimateTextWidth,
    }),
  );
  return { participants, rows, headRows: Math.max(1, ...headLines) - 1 };
};

/** ノートの行の数（ノートの文字の幅で自動で折り返した行を含む） */
const noteLineCount = ({
  note,
  width,
}: {
  note: SequenceNote;
  width: number;
}): number =>
  brokenLineCount({
    text: note.text,
    width,
    measure: (text) =>
      (estimateTextWidth(text) * NOTE_TEXT_SIZE) / LABEL_METRICS.nameSize,
  });

/** 文字の 2 行目からの行の数（自動で折り返さない文字） */
const extraLines = (text: string | undefined): number =>
  (text ?? "").split("\n").length - 1;

/** 行の文字の 2 行目からの高さ（メッセージのラベルは行の上へ、ノート・ブロックのタイトル・区切りは行の下へ伸びる） */
const rowGrowth = ({
  sequence,
  row,
  noteWidthOf,
}: {
  sequence: Sequence;
  row: SequenceRow;
  noteWidthOf: (note: SequenceNote) => number;
}): { above: number; below: number } => {
  switch (row.kind) {
    case "message":
      return {
        above:
          extraLines(sequence.messages[row.message]?.text) *
          MAP_LAYOUT.wireLabelLine,
        below: 0,
      };
    case "note": {
      const note = sequence.notes[row.note];
      const lines =
        note === undefined
          ? 1
          : noteLineCount({ note, width: noteWidthOf(note) });
      return { above: 0, below: (lines - 1) * SEQUENCE_TEXT_LINE };
    }
    case "fragment":
      return {
        above: 0,
        below:
          extraLines(sequence.fragments[row.fragment]?.label) *
          SEQUENCE_TEXT_LINE,
      };
    case "section":
      return {
        above: 0,
        below:
          extraLines(
            sequence.fragments[row.fragment]?.sections[row.section]?.label,
          ) * SEQUENCE_TEXT_LINE,
      };
    case "collapsed":
    case "gap":
      return { above: 0, below: 0 };
  }
};

/** 表示する行の上下の位置。文字が全て 1 行の図は、`firstY` から `rowH` ずつの位置になる */
export const sequenceRowTops = ({
  sequence,
  rows,
  firstY,
  rowH,
  noteWidthOf,
}: {
  sequence: Sequence;
  rows: SequenceRow[];
  /** 最初の行の位置 */
  firstY: number;
  /** 1 行の間隔 */
  rowH: number;
  /** ノートの文字の幅 */
  noteWidthOf: (note: SequenceNote) => number;
}): number[] => {
  let next = firstY;
  return rows.map((row) => {
    const { above, below } = rowGrowth({ sequence, row, noteWidthOf });
    const top = next + above;
    next = top + below + rowH;
    return top;
  });
};
