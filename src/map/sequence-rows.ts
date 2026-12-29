import {
  estimateTextWidth,
  LABEL_METRICS,
  MAP_LAYOUT,
  wrappedLineCount,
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

/** 参加者の名前の行の数（箱の文字の幅で自動で折り返した行を含む） */
export const participantLineCount = ({
  label,
  drawn,
}: {
  label: string;
  /** 描いて測った行の数（測っていない名前は `undefined`） */
  drawn: number | undefined;
}): number =>
  wrappedLineCount({
    text: label,
    width: HEAD_TEXT_WIDTH,
    measure: estimateTextWidth,
    drawn,
  });

/** 並び順・閉じたブロック・中だけを描くブロックから、表示する参加者と行を返す */
export const sequenceRows = ({
  sequence,
  view,
  participantLines = {},
}: {
  sequence: Sequence;
  view: SequenceView;
  /** 参加者の ID ごとの、描いて測った名前の行の数 */
  participantLines?: Readonly<Record<string, number>>;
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
    participantLineCount({
      label: sequence.participants.find((item) => item.id === id)?.label ?? id,
      drawn: participantLines[id],
    }),
  );
  return { participants, rows, headRows: Math.max(1, ...headLines) - 1 };
};

/** ノートの行の数（ノートの文字の幅で自動で折り返した行を含む） */
export const noteLineCount = ({
  note,
  width,
  drawn,
}: {
  note: SequenceNote;
  width: number;
  /** 描いて測った行の数（測っていないノートは `undefined`） */
  drawn: number | undefined;
}): number =>
  wrappedLineCount({
    text: note.text,
    width,
    measure: (text) =>
      (estimateTextWidth(text) * NOTE_TEXT_SIZE) / LABEL_METRICS.nameSize,
    drawn,
  });

/** 改行の文字で分けた行の数（自動で折り返さない文字） */
const lineCount = (text: string | undefined): number =>
  (text ?? "").split("\n").length;

/** 行の下へ伸びる文字（ノート・ブロックのタイトル・区切り）の行の数。ほかの行は 1 */
const linesBelow = ({
  sequence,
  row,
  noteLinesOf,
}: {
  sequence: Sequence;
  row: SequenceRow;
  noteLinesOf: (note: number) => number;
}): number => {
  if (row.kind === "note") return noteLinesOf(row.note);
  if (row.kind !== "fragment" && row.kind !== "section") return 1;
  const fragment = sequence.fragments[row.fragment];
  return lineCount(
    row.kind === "fragment"
      ? fragment?.label
      : fragment?.sections[row.section]?.label,
  );
};

/** 表示する行の上下の位置。文字が全て 1 行の図は、`firstY` から `rowH` ずつの位置になる */
export const sequenceRowTops = ({
  sequence,
  rows,
  firstY,
  rowH,
  noteLinesOf,
}: {
  sequence: Sequence;
  rows: SequenceRow[];
  /** 最初の行の位置 */
  firstY: number;
  /** 1 行の間隔 */
  rowH: number;
  /** ノートの番号ごとの行の数 */
  noteLinesOf: (note: number) => number;
}): number[] => {
  let next = firstY;
  return rows.map((row) => {
    // メッセージのラベルは線の上へ、ほかの文字は行の下へ伸びる
    const above =
      row.kind === "message"
        ? lineCount(sequence.messages[row.message]?.text) - 1
        : 0;
    const below = linesBelow({ sequence, row, noteLinesOf }) - 1;
    const top = next + above * MAP_LAYOUT.wireLabelLine;
    next = top + below * SEQUENCE_TEXT_LINE + rowH;
    return top;
  });
};
