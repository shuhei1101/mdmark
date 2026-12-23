import type { ResolvedConfig } from "../config.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import type { MapArgs } from "./spec.ts";
import { type MapState } from "./state.ts";
/** attachMapSequence の戻り値 */
export type MapSequenceHandle = {
    /** 補足の plays_over（再生を重ねる構成図の番号） */
    playsOver: number | undefined;
    /** 再生の強調を解く（構成図の案内を始めたとき） */
    clear: () => void;
    /** 時計と操作を外す */
    destroy: () => void;
};
/** シーケンス図を読み取り、状態を読んで表示する行を決めて描き、ブロックの開閉・中だけを描く・参加者の選択と並べ替えを付ける処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachMapSequence: ({ range, config, options, }: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
        args: MapArgs;
        onStep?: (message: number | undefined) => void;
        /** 再生でメッセージへ移ったときに呼ぶ関数（メッセージの番号） */
        follow?: (message: number) => void;
        /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
        states?: Map<string, Partial<MapState>>;
    };
}) => LayoutSteps<MapSequenceHandle>;
