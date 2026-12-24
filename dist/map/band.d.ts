import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
import { type MapBandUnit } from "./map.part.ts";
/** 帯が進める 1 つの手順 */
export type BandStep = {
    title: string;
    text: string;
    /** 強調するノードか参加者 */
    nodes: string[];
    /** データの印を流す線 */
    wires: string[];
    /** その手順で中へ入るグループ */
    enter: string | undefined;
    /** 強調する Git グラフのブランチ名（ほかの図の手順は持たない） */
    branches?: string[] | undefined;
};
/** attachBand の戻り値 */
export type BandHandle = {
    /** 強調を解いて始める前に戻す */
    stop: () => void;
    /** 進める手順を差し替え、始める前の状態に戻す（強調は当て直さない） */
    update: (steps: BandStep[]) => void;
    /** 時計と操作を外す */
    destroy: () => void;
};
/** createFollow の戻り値 */
export type FollowHandle = {
    /** ノードか参加者を囲む矩形が見える位置へ、倍率を変えずに図を移す（読者が触った後は resume まで何もしない） */
    reveal: (ids: string[]) => void;
    /** 読者が触って止めた移動を再開する */
    resume: () => void;
    /** 表示する枠のイベントを外す */
    destroy: () => void;
};
/** 区切りの幅がこの px より細いとき、手順のバーに is-dense を付けて今の区切りを広げる */
export declare const BAND_DENSE_PX = 12;
/** 強調するノードへ図の位置を移す時間（ミリ秒）。動きを減らす設定では 0 */
export declare const FOCUS_MS = 300;
/** 図の枠の中を、指定したノードか参加者を囲む矩形が見える位置へ、倍率を変えずに移し、読者が表示する枠を触ったら resume まで止める */
export declare const createFollow: ({ figure, reducedMotion, }: {
    figure: HTMLElement;
    reducedMotion: boolean;
}) => FollowHandle;
/** 図の枠の下に案内の帯を配置し、区切り・左右の矢印のボタン・キーで選んだ手順を停止するまで繰り返し、帯のバーと矢印のボタンの外・図の枠の空いた場所・Esc で停止する処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachBand: ({ figure, mode, apply, steps: stepsOption, label: labelOption, unit, onStep, }: {
    figure: HTMLElement;
    mode: "walkthrough" | "playback";
    /** 再生で進める単位（既定 message。状態遷移図は transition、ガントチャートとジャーニーは task、タイムラインは period、Git グラフは commit） */
    unit?: MapBandUnit | undefined;
    steps: BandStep[];
    apply: (step: BandStep | undefined) => void;
    /** 手順へ移ったときに呼ぶ関数（図の移動に使う） */
    onStep?: (args: {
        step: BandStep;
        index: number;
    }) => void;
    label?: string;
}) => LayoutSteps<BandHandle>;
