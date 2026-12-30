import type {
  MdmarkWireDirection,
  MdmarkWireLabelRow,
} from "../diagram/definition.ts";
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

/** 往復する線の組（元の線を記載した順に並べる）。両方の向きの線が無い組は含めない */
export type GroupRoundTrips = (args: {
  edges: FlowEdge[];
  lookOf: WireLookOf;
  /** まとめない線の ID（補足の `ends` か `via` を指定した線） */
  apart: ReadonlySet<string>;
}) => RoundTripMember[][];

/** 閉じたグループへ向きごとにまとめた線のうち、外観が同じ往復の組の ID（始めに記載した線を含む向きが先） */
export type PairClosedWires = (
  wires: Array<{
    id: string;
    from: string;
    to: string;
    look: string | undefined;
  }>,
) => Array<[string, string]>;

/** 2 つの矩形の中心の差が大きい軸に沿った、線の向き */
export type WireDirectionOf = (args: {
  from: Rect;
  to: Rect;
  both: boolean;
}) => MdmarkWireDirection;

/** ラベルの行。`<br>` を空白にし、幅の上限を超える行の末尾を省略し、5 行以上は始めの 3 行と「ほか {数} 件」にする */
export type LabelRowsOf = (args: {
  members: RoundTripMember[];
  directionOf: (member: RoundTripMember) => MdmarkWireDirection;
  measure: MeasureText;
  /** アイコンと余白を含む、1 行の幅の上限（px） */
  maxWidth: number;
}) => Pick<RoundTrip, "labelRows" | "truncated">;

/** ラベルの札の大きさ（px） */
export type LabelRowsSizeOf = (args: {
  rows: MdmarkWireLabelRow[];
  measure: MeasureText;
}) => { w: number; h: number };

/** 元の線の ID から、その線を描いた線の ID と、描いた線に対する向き。描いていない線は `undefined` */
export type DrawnWireOf = (args: {
  wires: Array<{
    id: string;
    from: string;
    roundTrip?: RoundTrip | undefined;
  }>;
  edgeId: string;
}) => { wire: string; direction: "forward" | "backward" | "both" } | undefined;

const notImplemented = (): never => {
  throw new Error("未実装");
};

export const groupRoundTrips: GroupRoundTrips = notImplemented;
export const pairClosedWires: PairClosedWires = notImplemented;
export const wireDirectionOf: WireDirectionOf = notImplemented;
export const labelRowsOf: LabelRowsOf = notImplemented;
export const labelRowsSizeOf: LabelRowsSizeOf = notImplemented;
export const drawnWireOf: DrawnWireOf = notImplemented;
