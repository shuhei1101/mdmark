import {
  attachCodeCopy,
  attachCodeWraps,
} from "./code-block/code-block.interact.ts";
import { attachCodeFolds } from "./code-block/code-fold.interact.ts";
import { attachCompare } from "./compare/compare.interact.ts";
import type { TablePinMode, TooltipPlacement } from "./config.ts";
import type { MdmarkParamDefinition } from "./diagram/definition.ts";
import { attachDiagrams } from "./diagram/diagram.interact.ts";
import { attachDiagramTips } from "./diagram/diagram-tips.interact.ts";
import { attachParams } from "./diagram/param.interact.ts";
import { attachEmbeddedHtml } from "./embedded-html/embedded-html.interact.ts";
import { attachFootnotes } from "./footnote/footnote.interact.ts";
import { attachTermTips } from "./knowledge/term.interact.ts";
import { attachWideToggles } from "./layout/wide.interact.ts";
import { attachGifs } from "./media/gif.interact.ts";
import { attachLightbox } from "./media/lightbox.interact.ts";
import { attachMediaLoads } from "./media/media-load.interact.ts";
import { attachMediaModal } from "./media/media-modal.interact.ts";
import { attachMediaRatios } from "./media/media-ratio.interact.ts";
import { attachMediaResizes } from "./media/media-resize.interact.ts";
import type { MdmarkColumnsChange } from "./mount.ts";
import {
  attachSections,
  type SectionStates,
} from "./section/section.interact.ts";
import { ownedElements } from "./shared/own-scope.interact.ts";
import {
  attachDetailsStates,
  type PartStates,
} from "./shared/part-states.interact.ts";
import { attachCsvRaw } from "./table/csv.interact.ts";
import {
  attachTables,
  type TableSortFilterStates,
} from "./table/table.interact.ts";
import { wrapTableCodes } from "./table/table-code-wrap.interact.ts";
import { attachStickyRows } from "./table/table-sticky.interact.ts";
import { attachTabs, type TabStates } from "./tabs/tabs.interact.ts";
import { attachFileTrees } from "./tree/tree.interact.ts";

/** 操作を付ける要素と機能のオン・オフ、既定を適用した設定 */
type InteractionContext = {
  root: HTMLElement;
  features: Record<string, boolean>;
  placement: TooltipPlacement;
  diagramPlacement: TooltipPlacement;
  paramDefinitions: MdmarkParamDefinition[];
  pinMode: TablePinMode;
  pinDefault: boolean;
  codeWrap: boolean;
  longColumnMin: number | undefined;
  columnMaxRatio: number | undefined;
  onColumnsChange: ((event: MdmarkColumnsChange) => void) | undefined;
  mediaAutoplay: (() => boolean) | undefined;
  sectionStates: SectionStates | undefined;
  partStates: PartStates | undefined;
  tabStates: TabStates | undefined;
  tableStates: TableSortFilterStates | undefined;
  diagramHeights: Map<string, number>;
  mediaWidths: Map<string, number>;
  revealHash: boolean | undefined;
  followHash: boolean;
  /** 描き直した中身に、同じ記法の操作を、開閉・選択・大きさを記録せずに付けて削除する関数を返却する */
  attachContent: (element: HTMLElement) => () => void;
};

/** セクションと行の詳細・表・CSV・wide・タブ・2 つの文を比べる範囲の操作を付ける */
const attachLayouts = (context: InteractionContext): Array<() => void> => {
  const { root, features, partStates } = context;
  const detachers: Array<() => void> = [];
  // 閉じたセクションの中の行へは、`attachTables` が行へ送信する前に `attachSections` がセクションを開いておく
  const sections = features["sections"] === true;
  const rowDetails = features["row-details"] === true;
  if (sections || rowDetails) {
    detachers.push(
      attachSections({
        root,
        sections,
        rowDetails,
        states: context.sectionStates,
        partStates,
        revealHash: context.revealHash,
        followHash: context.followHash,
      }),
    );
  }
  if (features["table"] === true) {
    // 列の幅は行内のコードを区切った後に測る
    wrapTableCodes(root);
    detachers.push(
      attachTables({
        root,
        options: {
          onColumnsChange: context.onColumnsChange,
          pinMode: context.pinMode,
          pinDefault: context.pinDefault,
          longColumnMin: context.longColumnMin,
          columnMaxRatio: context.columnMaxRatio,
          partStates,
          followHash: context.followHash,
          sortFilterStates: context.tableStates,
        },
      }),
    );
  }
  // 見出し行は表の機能のオン・オフによらず、全ての表で留める
  detachers.push(attachStickyRows(root));
  // RAW のボタンは、表の操作の帯ができてからその帯に追加する
  if (features["csv"] === true) {
    detachers.push(attachCsvRaw(root));
  }
  if (features["wide"] === true) {
    detachers.push(attachWideToggles(root));
  }
  if (features["tabs"] === true) {
    detachers.push(
      attachTabs({
        root,
        options: {
          followHash: context.followHash,
          states: context.tabStates,
        },
      }),
    );
  }
  if (features["compare"] === true) {
    detachers.push(
      attachCompare({ root, options: { attach: context.attachContent } }),
    );
  }
  return detachers;
};

/** コードブロック・ファイルツリー・図と操作できる部品・脚注と注記・用語の操作を付ける */
const attachBlocks = (context: InteractionContext): Array<() => void> => {
  const { root, features, placement, partStates } = context;
  const detachers: Array<() => void> = [];
  if (features["code"] === true) {
    detachers.push(attachCodeCopy(root));
    detachers.push(attachCodeFolds({ root, states: partStates }));
  }
  if (features["tree"] === true) {
    detachers.push(attachFileTrees({ root, states: partStates }));
  }
  if (features["code"] === true || features["tree"] === true) {
    detachers.push(
      attachCodeWraps({
        root,
        options: {
          defaultWrap: context.codeWrap,
          partStates,
          blocks: {
            code: features["code"] === true,
            tree: features["tree"] === true,
          },
        },
      }),
    );
  }
  if (features["diagrams"] === true) {
    detachers.push(
      attachDiagrams({
        root,
        placement: context.diagramPlacement,
        heights: context.diagramHeights,
      }),
    );
    detachers.push(
      attachParams({ root, definitions: context.paramDefinitions }),
    );
  }
  if (features["footnotes"] === true || features["annotations"] === true) {
    detachers.push(attachFootnotes({ root, placement }));
  }
  if (features["glossary"] === true || features["backlinks"] === true) {
    detachers.push(attachTermTips({ root, placement }));
  }
  return detachers;
};

/** 画像の拡大・画像と動画の縦横の比・再生のダイアログ・動画のリサイズハンドル・動画と音声の近づいた時の読み込みを付ける */
const attachImagesAndVideos = (
  context: InteractionContext,
): Array<() => void> => {
  const { root, features } = context;
  const detachers: Array<() => void> = [];
  if (features["lightbox"] === true) {
    detachers.push(attachLightbox(root));
  }
  if (features["images"] === true || features["media"] === true) {
    detachers.push(attachMediaRatios({ root }));
  }
  if (features["media"] === true) {
    detachers.push(
      attachMediaModal({ root, mediaAutoplay: context.mediaAutoplay }),
    );
    if (features["media-resize"] === true) {
      detachers.push(attachMediaResizes({ root, widths: context.mediaWidths }));
    }
    // リサイズハンドルの入れ物への移動を終えてから、近づいたかの監視を始める
    detachers.push(
      attachMediaLoads({ root, mediaAutoplay: context.mediaAutoplay }),
    );
  }
  return detachers;
};

/** 埋め込んだ HTML の幅とヒント・画像と動画・部品の開閉の記録・GIF の操作を付ける */
const attachMedia = (context: InteractionContext): Array<() => void> => {
  const { root, features, partStates } = context;
  const detachers: Array<() => void> = [];
  if (features["html"] === true) {
    detachers.push(attachEmbeddedHtml(root));
    // ヒントのマーカーと中身は、`hints` がオンのときだけ `render` が出す。操作もオンのときだけ付ける
    if (features["hints"] === true) {
      for (const embedded of ownedElements<HTMLElement>({
        root,
        selector: "div.mdmark-html",
      })) {
        detachers.push(
          attachDiagramTips({
            figure: embedded,
            placement: context.diagramPlacement,
          }).detach,
        );
      }
    }
  }
  detachers.push(...attachImagesAndVideos(context));
  if (partStates !== undefined) {
    detachers.push(attachDetailsStates({ root, states: partStates }));
  }
  // GIF の包みは拡大のボタンごと包むため、拡大の後に付ける
  if (features["gif"] === true) {
    detachers.push(attachGifs(root));
  }
  return detachers;
};

/** 機能がオンの記法だけ（セクションと行の詳細・表・タブの順に）操作を付け、`table` がオンなら表の見出し行と集計の行を留める処理を、`code` がオンならコードブロックのコピーを付け、`tree` がオンならファイルツリーの開閉とコピーを付け、`footnotes` がオンなら脚注のツールチップと一覧への移動を付け、`diagrams` がオンなら図と操作できる部品の操作を付け、`glossary` か `backlinks` がオンなら用語のツールチップの操作を付け、`html` がオンなら埋め込んだ HTML の幅の操作を（`hints` もオンならヒントの操作も）付け、`lightbox` がオンなら画像の拡大を、`gif` がオンならその後に GIF の止める・再生するボタンを付け、`media` がオンなら再生のボタンで開く再生のダイアログと動画・音声の近づいた時の読み込みを付け、`csv` がオンなら CSV の表と元の CSV の切り替えを、`wide` がオンなら wide の範囲の幅の切り替えを付け、`compare` がオンなら 2 つの文を比べる範囲の見せ方の切り替えを付け、まとめて削除する関数を返却する */
export const attachInteractions = ({
  root,
  features,
  placement,
  diagramPlacement,
  paramDefinitions,
  pinMode,
  pinDefault,
  codeWrap,
  longColumnMin,
  columnMaxRatio,
  onColumnsChange,
  mediaAutoplay,
  sectionStates,
  partStates,
  tabStates,
  tableStates,
  diagramHeights,
  mediaWidths,
  revealHash,
  followHash,
}: {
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
}): (() => void) => {
  const context: InteractionContext = {
    root,
    features,
    placement,
    diagramPlacement,
    paramDefinitions: paramDefinitions ?? [],
    pinMode,
    pinDefault,
    codeWrap,
    longColumnMin,
    columnMaxRatio,
    onColumnsChange,
    mediaAutoplay,
    sectionStates,
    partStates,
    tabStates,
    tableStates,
    diagramHeights: diagramHeights ?? new Map<string, number>(),
    mediaWidths: mediaWidths ?? new Map<string, number>(),
    revealHash,
    followHash: followHash !== false,
    attachContent: (element) =>
      attachInteractions({
        features,
        placement,
        diagramPlacement,
        paramDefinitions,
        pinMode,
        pinDefault,
        codeWrap,
        longColumnMin,
        columnMaxRatio,
        onColumnsChange,
        mediaAutoplay,
        root: element,
        revealHash: false,
        followHash: false,
      }),
  };
  const detachers = [
    ...attachLayouts(context),
    ...attachBlocks(context),
    ...attachMedia(context),
  ];
  return () => {
    for (const detach of detachers.reverse()) {
      detach();
    }
  };
};
