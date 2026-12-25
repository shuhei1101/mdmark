import type { TablePinMode, TooltipPlacement } from "./config.ts";
import type { MdmarkParamDefinition } from "./diagram/definition.ts";
import type { MdmarkColumnsChange } from "./mount.ts";
import { type SectionStates } from "./section/section.interact.ts";
import { type PartStates } from "./shared/part-states.interact.ts";
import { type TableSortFilterStates } from "./table/table.interact.ts";
import { type TabStates } from "./tabs/tabs.interact.ts";
/** 機能がオンの記法だけ（セクションと行の詳細・表・タブの順に）操作を付け、`table` がオンなら表の見出し行と集計の行を留める処理を、`code` がオンならコードブロックのコピーを付け、`tree` がオンならファイルツリーの開閉とコピーを付け、`footnotes` がオンなら脚注のツールチップと一覧への移動を付け、`diagrams` がオンなら図と操作できる部品の操作を付け、`glossary` か `backlinks` がオンなら用語のツールチップの操作を付け、`html` がオンなら埋め込んだ HTML の幅の操作を（`hints` もオンならヒントの操作も）付け、`lightbox` がオンなら画像の拡大を、`gif` がオンならその後に GIF の止める・再生するボタンを付け、`media` がオンなら再生のボタンで開く再生のダイアログと動画・音声の近づいた時の読み込みを付け、`csv` がオンなら CSV の表と元の CSV の切り替えを、`wide` がオンなら wide の範囲の幅の切り替えを付け、`compare` がオンなら 2 つの文を比べる範囲の見せ方の切り替えを付け、まとめて削除する関数を返却する */
export declare const attachInteractions: ({ root, features, placement, diagramPlacement, paramDefinitions, pinMode, pinDefault, codeWrap, longColumnMin, columnMaxRatio, onColumnsChange, mediaAutoplay, sectionStates, partStates, tabStates, tableStates, diagramHeights, mediaWidths, revealHash, followHash, }: {
    /** 描いた要素 */
    root: HTMLElement;
    /** 文書で決まった機能のオン・オフ */
    features: Record<string, boolean>;
    /** 既定を適用した設定の、本文の用語・脚注のツールチップを出す場所 */
    placement: TooltipPlacement;
    /** 既定を適用した設定の、図・ヒント・グラフの項目のツールチップを出す場所 */
    diagramPlacement: TooltipPlacement;
    /** 描いた操作できる部品の定義。`div.mdmark-param` の並びと同じ順（既定 `[]`） */
    paramDefinitions?: MdmarkParamDefinition[] | undefined;
    /** 既定を適用した設定の、表のピン止めの動き */
    pinMode: TablePinMode;
    /** 既定を適用した設定の、描いた直後に既定の列を留めるか */
    pinDefault: boolean;
    /** 既定を適用した設定の、マーカーの無いコードブロックとファイルツリーを描いた直後に折り返すか */
    codeWrap: boolean;
    /** 既定を適用した設定の、長文の列の最小の幅（em） */
    longColumnMin?: number | undefined;
    /** 1 列の幅の上限を決める割合（省くと `attachTables` の既定） */
    columnMaxRatio?: number | undefined;
    /** 列の表示を切り替えたときに通知する */
    onColumnsChange?: ((event: MdmarkColumnsChange) => void) | undefined;
    /** 再生のダイアログを開くたびと、自動再生の動画・音声が初めて画面に入った時に呼び、再生を始めるかを返却する（省くと再生を始める） */
    mediaAutoplay?: (() => boolean) | undefined;
    /** セクションの開閉の記録（省くと記録しない） */
    sectionStates?: SectionStates;
    /** 部品の開閉の記録（省くと記録しない） */
    partStates?: PartStates;
    /** 組の無いタブの選択の記録（省くと記録しない） */
    tabStates?: TabStates;
    /** 表の並べ替えと絞り込みの記録（省くと記録しない） */
    tableStates?: TableSortFilterStates;
    /** 図の表示する枠の高さの記録（省くと付けるたびに空の記録） */
    diagramHeights?: Map<string, number>;
    /** 動画の幅の記録（省くと付けるたびに空の記録） */
    mediaWidths?: Map<string, number>;
    /** 付けたときに URL の `#ID` で開くか（既定 `true`） */
    revealHash?: boolean;
    /** URL の `#ID` を追うか。`false` ならセクション・タブ・表の行を `#ID` で開かない（既定 `true`） */
    followHash?: boolean;
}) => (() => void);
