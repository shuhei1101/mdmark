import type { MdmarkChartDefinition, MdmarkParamDefinition } from "./definition.ts";
/** コピーした結果 */
export type CopyState = "none" | "copied" | "failed";
/** スライダーの値を表の見出しの文字にする。小数の誤差は落とす */
export declare const knobKey: (value: number) => string;
/** 今の値を 2 字下げの JSON にする: `{"{key}": {"name": "{label}", "value": {値}}}` */
export declare const paramJson: ({ knob, value, }: {
    knob: MdmarkParamDefinition["knob"];
    value: number;
}) => string;
/** グラフの定義: 今の値と既定の値の 2 つの系列を、定義の `table` の点で描く */
export declare const paramChart: ({ definition, value, }: {
    definition: MdmarkParamDefinition;
    value: number;
}) => MdmarkChartDefinition;
/** コピーした結果の通知の中身（アイコンと文言） */
export declare const renderCopyStatus: (state: "copied" | "failed") => string;
/** 操作できる部品を描く: タイトル・スライダー・今の値・写すボタン・通知し・写せなかったときの `pre` と、今の値と既定の値の系列のグラフ */
export declare const renderParam: ({ definition, state, }: {
    definition: MdmarkParamDefinition;
    state: {
        value?: number;
        copy?: CopyState;
        id: string;
        copyLabel?: string | undefined;
        resizable?: boolean;
    };
}) => string;
