import type {
  MdmarkWireDirection,
  MdmarkWireLabelRow,
} from "../diagram/definition.ts";
import { toSingleLineLabel } from "../shared/label-lines.logic.ts";
import type { FlowEdge } from "./flowchart.ts";
import type { MeasureText, Rect } from "./layout.ts";

/** 1 本にまとめた往復の線の、元の線 */
export type RoundTripMember = Pick<
  FlowEdge,
  "id" | "from" | "to" | "both" | "label"
>;

/** 往復の線を 1 本にまとめた線が持つ値 */
export type RoundTrip = {
  /** 元の線（記載した順。始めの線の ID を、まとめた線の ID にする） */
  members: RoundTripMember[];
  /** ラベルの行（省略と「ほか {数} 件」を適用した後） */
  labelRows: MdmarkWireLabelRow[];
  /** 省略した行か、「ほか {数} 件」の行を持つか */
  truncated: boolean;
};

/** 線の外観（模様・太さ・色・矢じりか端の記号の種類）と計画した変更を表す文字列。同じ文字列の線のみを 1 本にまとめる。向きを持たない線は `undefined` */
export type WireLookOf = (edge: FlowEdge) => string | undefined;

/** 同じ鍵を持つ値の束（鍵が現れた順） */
const groupedBy = <T>({
  items,
  keyOf,
}: {
  items: T[];
  keyOf: (item: T) => string | undefined;
}): T[][] => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (key === undefined) continue;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return [...groups.values()];
};

/** 向きによらず、両端と外観が同じ線で同じになる鍵。両端が同じノードの線と、向きを持たない線は `undefined` */
const pairKey = ({
  from,
  to,
  look,
}: {
  from: string;
  to: string;
  look: string | undefined;
}): string | undefined =>
  look === undefined || from === to
    ? undefined
    : JSON.stringify([...[from, to].sort(), look]);

/** 往復する線の組（元の線を記載した順に並べる）。両方の向きの線が無い組は含めない */
export const groupRoundTrips = ({
  edges,
  lookOf,
  apart,
}: {
  edges: FlowEdge[];
  lookOf: WireLookOf;
  /** まとめない線の ID（補足の `ends` か `via` を指定した線） */
  apart: ReadonlySet<string>;
}): RoundTripMember[][] =>
  groupedBy({
    items: edges.filter((edge) => !apart.has(edge.id)),
    keyOf: (edge) =>
      pairKey({ from: edge.from, to: edge.to, look: lookOf(edge) }),
  })
    .filter((group) => group.length > 1)
    .map((group) =>
      group.map(
        ({ id, from, to, both, label, ends }): RoundTripMember => ({
          id,
          from,
          to,
          // 両端に記号を持つ線（`o--o`・`x--x`）も、両方の向きを持つ
          both: both || (ends?.from !== undefined && ends.to !== undefined),
          label,
        }),
      ),
    )
    .filter((group) => {
      const start = group[0]?.from;
      return (
        group.some((item) => item.both || item.from === start) &&
        group.some((item) => item.both || item.from !== start)
      );
    });

/** 閉じたグループへ向きごとにまとめた線のうち、外観が同じ往復の組の ID（始めに記載した線を含む向きが先） */
export const pairClosedWires = (
  wires: Array<{
    id: string;
    from: string;
    to: string;
    look: string | undefined;
  }>,
): Array<[string, string]> =>
  groupedBy({ items: wires, keyOf: pairKey }).flatMap(
    ([first, second]): Array<[string, string]> =>
      first === undefined || second === undefined
        ? []
        : [[first.id, second.id]],
  );

/** 2 つの矩形の中心の差が大きい軸に沿った、線の向き */
export const wireDirectionOf = ({
  from,
  to,
  both,
}: {
  from: Rect;
  to: Rect;
  both: boolean;
}): MdmarkWireDirection => {
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (both) return "horizontal";
    return dx < 0 ? "left" : "right";
  }
  if (both) return "vertical";
  return dy < 0 ? "up" : "down";
};

/** ラベルの札の寸法（px）。CSS の `.mdmark-wire-label` と同じ値にする */
const LABEL_ROW = {
  /** 向きのアイコンと、文字との間 */
  icon: 15,
  /** 左右の余白と枠線の幅の和 */
  inset: 14,
  /** 1 行の札の高さと、2 行目からの 1 行の高さ */
  first: 20,
  next: 16.5,
  /** 全ての行を並べる行の数の上限と、超えたときに残す行の数 */
  max: 4,
  kept: 3,
} as const;

/** 幅を超える文字の末尾を `…` で省略する */
const shortened = ({
  text,
  width,
  measure,
}: {
  text: string;
  width: number;
  measure: MeasureText;
}): string => {
  if (measure(text) <= width) return text;
  const chars = Array.from(text);
  while (chars.length > 0 && measure(`${chars.join("")}…`) > width) chars.pop();
  return `${chars.join("").trimEnd()}…`;
};

/** ラベルの行。`<br>` を空白にし、幅の上限を超える行の末尾を省略し、5 行以上は始めの 3 行と「ほか {数} 件」にする */
export const labelRowsOf = ({
  members,
  directionOf,
  measure,
  maxWidth,
}: {
  members: RoundTripMember[];
  directionOf: (member: RoundTripMember) => MdmarkWireDirection;
  measure: MeasureText;
  /** アイコンと余白を含む、1 行の幅の上限（px） */
  maxWidth: number;
}): Pick<RoundTrip, "labelRows" | "truncated"> => {
  const { icon, inset, kept, max } = LABEL_ROW;
  const labeled = members.flatMap((member) =>
    member.label === undefined || member.label === ""
      ? []
      : [{ member, text: toSingleLineLabel(member.label) }],
  );
  const shown = labeled.length > max ? labeled.slice(0, kept) : labeled;
  const labelRows: MdmarkWireLabelRow[] = shown.map(({ member, text }) => ({
    text: shortened({ text, width: maxWidth - icon - inset, measure }),
    direction: directionOf(member),
  }));
  const rest = labeled.length - shown.length;
  return {
    labelRows:
      rest === 0
        ? labelRows
        : [...labelRows, { text: `ほか ${String(rest)} 件` }],
    truncated:
      rest > 0 ||
      labelRows.some((...[row, index]) => row.text !== shown[index]?.text),
  };
};

/** ラベルの札の大きさ（px） */
export const labelRowsSizeOf = ({
  rows,
  measure,
}: {
  rows: MdmarkWireLabelRow[];
  measure: MeasureText;
}): { w: number; h: number } => {
  const { icon, inset, first, next } = LABEL_ROW;
  const widths = rows.map(
    ({ text, direction }) =>
      measure(text) + (direction === undefined ? 0 : icon),
  );
  return {
    w: Math.ceil(Math.max(0, ...widths)) + inset,
    h: first + Math.max(0, rows.length - 1) * next,
  };
};

/** 元の線の ID から、その線を描いた線の ID と、描いた線に対する向き。描いていない線は `undefined` */
export const drawnWireOf = ({
  wires,
  edgeId,
}: {
  wires: Array<{
    id: string;
    from: string;
    roundTrip?: RoundTrip | undefined;
  }>;
  edgeId: string;
}):
  | { wire: string; direction: "forward" | "backward" | "both" }
  | undefined => {
  for (const { id, from, roundTrip } of wires) {
    const member = roundTrip?.members.find((item) => item.id === edgeId);
    if (member !== undefined)
      return {
        wire: id,
        direction: member.both
          ? "both"
          : member.from === from
            ? "forward"
            : "backward",
      };
    if (id === edgeId) return { wire: id, direction: "forward" };
  }
  return undefined;
};
