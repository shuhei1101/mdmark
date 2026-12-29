import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import { type MdmarkIconNode } from "../shared/icon-node.logic.ts";
import { type TimeoutLimit } from "../shared/timeout.logic.ts";
import { type LocateMapItem } from "./flow-view.ts";
import type { MapState } from "./state.ts";
export { attachMapFlow } from "./flow-view.ts";
export { attachMapSequence } from "./sequence-view.ts";
/** map の図を付けるときに利用側から受け取る関数 */
export type MapHooks = {
    /** `mount` の `resolveIdLink`。構成図のノードの `id:` のリンク先を URL に変える */
    resolveIdLink?: ResolveIdLink | undefined;
    /** map の図のカスタム要素だけが指定する。構成図のノードの押下・Enter で、今の選択と強調に加えてノードの Mermaid の ID で呼ぶ。`mount` は指定しない */
    onNodeClick?: (id: string) => void;
    /** map の図のカスタム要素だけが指定する、変更前の Mermaid。差分を計画した変更として描く */
    before?: string | undefined;
    /** map の図のカスタム要素だけが指定する。図の枠に Raw の切り替えのボタンを配置する */
    raw?: boolean | undefined;
    /** map の図のカスタム要素だけが指定する。図の上のホイールで拡大・縮小する */
    wheelZoom?: boolean | undefined;
    /** `mount` の `icons`。まとめていない名前の図のアイコンを先にここから探す */
    icons?: Record<string, MdmarkIconNode> | undefined;
    /** まとめていない名前のアイコンの読み込みの上限。省くと 60 秒 */
    moduleLimit?: TimeoutLimit | undefined;
    /** `mount` が指定する図の状態の記録。省くと `attachMap` ごとに空の記録を作る */
    states?: Map<string, Partial<MapState>> | undefined;
    /** 図を描く処理が例外を投げた範囲ごとに、全ての図を付けた後に 1 回呼ぶ。省くと、付けた操作を全て解除してから最初の例外を投げ直す（map の図のカスタム要素） */
    onError?: ((error: unknown) => void) | undefined;
    /** map の図のカスタム要素だけが指定する。構成図の上に描く種類の図を付けた後に、ノードかグループの場所を返却する関数を指定して 1 回呼ぶ */
    onLocate?: ((locate: LocateMapItem) => void) | undefined;
    /** `mount` のみが指定する。全ての図を付けた後に、図のアイコンの読み込みが終わるのを待つ関数を指定して 1 回呼ぶ。受け取った関数は、呼ぶたびに、その時点で中が空の場所を対象にする */
    onIcons?: ((whenIconsReady: () => Promise<void>) => void) | undefined;
};
/** 変更前と今の Mermaid の差分（`unavailable` は差分を出せない理由） */
export type MapSourceDiff = {
    kind: "diff";
    changes: Record<string, "added" | "removed">;
    removedSource: string;
} | {
    kind: "unavailable";
    reason: string;
};
/** 変更前と今の Mermaid のノード・線を ID で比べ、今にだけあるものを `added`、変更前にだけあるものを `removed` にした対応と、変更前にだけある行を今の Mermaid の末尾に加えた Mermaid を返却する */
export declare const diffMapSources: ({ before, source, }: {
    before: string;
    source: string;
}) => MapSourceDiff;
/** `root` の中の全ての `div.mdmark-map` に種類の図をまとめて付け、案内と再生をつなぎ、片付ける関数を返す */
export declare const attachMap: ({ root, config, hooks, }: {
    root: HTMLElement;
    config: ResolvedConfig;
    hooks?: MapHooks;
}) => (() => void);
