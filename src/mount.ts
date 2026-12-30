import {
  attachCodePreviews,
  PREVIEW_CUT_FEATURES,
} from "./code-block/code-preview.interact.ts";
import { checkCommentStore, type MdmarkCommentStore } from "./comments/spec.ts";
import {
  applyPageSettings,
  type MdmarkConfig,
  type ResolvedConfig,
  resolveConfig,
} from "./config.ts";
import type { MdmarkParamDefinition } from "./diagram/definition.ts";
import { tagParams } from "./diagram/param.interact.ts";
import { colorDiffBlocks, loadDiffPair } from "./diff/blocks.ts";
import {
  attachDiff,
  createSegmenter,
  type DiffHtmlRenderer,
} from "./diff/panel.ts";
import {
  type DiffMode,
  type DiffSource,
  normalizeDiffMode,
} from "./diff/source.ts";
import { createDrawnWaits } from "./drawn-waits.ts";
import { highlightCodeBlocks } from "./highlight.ts";
import { runHtmlScripts, type Transpiler } from "./html-scripts.ts";
import { loadInlineIcons } from "./inline-icons.ts";
import { attachInteractions } from "./interact.ts";
import type { MdmarkAlias } from "./knowledge/aliases.ts";
import type { MdmarkIndex } from "./knowledge/index-shape.ts";
import type { MdmarkReferences } from "./knowledge/references.ts";
import { embeddedLibraries, loadLibraries } from "./libraries.ts";
import {
  type PureMarkdownResult,
  toPureMarkdown,
} from "./markdown/pure-markdown.ts";
import { deferMediaLoads } from "./media/media-load.interact.ts";
import { attachMermaid } from "./mermaid.ts";
import { mountModuleLimit } from "./module-limit.ts";
import { attachParts, type PartsHandle } from "./mount-parts.ts";
import { attachPrint } from "./print.ts";
import { checkRenderFlags, renderDocument } from "./render/index.ts";
import type { ResolveIdLink } from "./render/sanitize.ts";
import { attachBackToTop } from "./section/back-to-top.interact.ts";
import type { SectionStates } from "./section/section.interact.ts";
import {
  attachSideToc,
  type SideTocState,
} from "./section/side-toc.interact.ts";
import {
  createDocumentStates,
  DOCUMENT_STATE_LIMIT,
  type DocumentStates,
  documentStateKey,
  documentStateOf,
  readDocumentState,
  writeDocumentState,
} from "./shared/document-state.logic.ts";
import type { MdmarkIconNode } from "./shared/icon-node.logic.ts";
import { defined } from "./shared/narrow.logic.ts";
import { renderNotice } from "./shared/notice.part.ts";
import type { PartStates } from "./shared/part-states.interact.ts";
import {
  dropReadingPosition,
  keepReadingPosition,
} from "./shared/reading-position.interact.ts";
import { attachTablePrint } from "./table/table-print.interact.ts";

/** `mount` の `rendered` に指定する、`renderDocument` の戻り値のうち `mount` が使用する項目 */
export type MdmarkRendered = Pick<
  RenderedDocument,
  "html" | "features" | "page" | "paramDefinitions" | "extensionDefinitions"
>;

/** `mount` の第 2 引数 */
export type MountOptions = {
  /** 描く Markdown。`rendered` を指定しないとき必須 */
  markdown?: string;
  /** 書き出しが `render` と同じ処理で描いた結果。指定すると Markdown を描かず、その HTML を要素に入れて操作を付ける。`html` はもう一度サニタイズしない */
  rendered?: MdmarkRendered;
  /** `rendered` で描いた文書の Markdown のコピーとエクスポートのボタンが使用する純粋な Markdown。省くとボタンを配置しない */
  pureMarkdown?: string;
  /** 描く文書の、設定ファイルのフォルダからの相対パス（`render` の `path` と同じ） */
  path?: string;
  /** 利用側の設定。省いたキーには既定を適用する */
  config?: MdmarkConfig | undefined;
  /** 索引。省くと索引の用語と関連文書を出さない */
  index?: MdmarkIndex;
  /** 描く文書の索引の `id`。索引に無い `id` は省いたのと同じ */
  docId?: string;
  /** 読者が変えた部品の状態を sessionStorage に保つ文書のキー。空でない文字列のときだけ、同じページの同じキーの `mount` で状態を戻す。省くか空の文字列なら保たない */
  documentKey?: string;
  /** `collectReferences` の戻り値。省くと、関連文書の一覧は索引の `related` だけから出し、他の文書の用語集の表の用語を照合しない */
  references?: MdmarkReferences;
  /** `buildAliases` が作ったエイリアス。`glossary` がオンのとき、名前と別名に下線と種類ごとのツールチップを付ける。使用できないエイリアス（`env` を含む）は照合せず、通知ブロックも出さない */
  aliases?: MdmarkAlias[];
  /** 差分の取り出し元。指定すると描いた文書に差分を開く UI を付ける。指定するときは `docId` も要る */
  diffSource?: DiffSource;
  /** 差分の出し方。`button`（既定）は「変更表示」を押してから差分の行を出し、`open` は描いた時点で押した状態にし、`blocks` は描いた文書のブロックを追加と削除の色で塗り分け、`side-by-side` は「変更表示」を押してから前と後を描いた本文を左右に並べる。`diffSource` を指定しないときは使用しない。知らない値は `button` にする */
  diffMode?: DiffMode;
  /** 「変更表示」のボタンとリビジョンの選択を配置するか（既定 `true`）。`false` のときは配置せず、描いた時点で一番新しいリビジョンとその 1 つ前の差分を出す。真偽値でない値は `true` にする。`diffSource` を指定しないときと `diffMode` が `blocks` のときは使用しない */
  diffControls?: boolean;
  /** コメントの読み込みと保存の関数。`comments` の機能がオンのときだけ使用する。指定するときは `docId` も要る */
  commentStore?: MdmarkCommentStore | undefined;
  /** 比較元の Markdown。指定すると、本文の中で比較元から変えたブロックを `blocks` と同じ色で塗り分ける。`null` と省いたときは色分けしない */
  baseMarkdown?: string | null;
  /** `+columns` の表で列の表示を切り替えるたびに呼ぶ */
  onColumnsChange?: ((event: MdmarkColumnsChange) => void) | undefined;
  /** 再生のボタンで再生のダイアログを開くたびと、本文の `autoplay` の動画・音声が初めて画面に入った時に呼び、再生を始めるかを返却する関数。`false` を返却するか例外を投げると、再生を始めない。省くと再生を始める */
  mediaAutoplay?: (() => boolean) | undefined;
  /** 取り込む文書の表。キーは描く文書のフォルダからのパス。省くと include のマーカーを取り込み先が無い警告にする */
  includes?: Record<string, string>;
  /** まとめていない名前のアイコンの形状の表。表に無い名前は jsDelivr から読み込む */
  icons?: Record<string, MdmarkIconNode>;
  /** `id:` で始まるリンク先（`id:` を含む値）を開く URL に変える関数。本文のリンクと map のノードのリンクに使用する。省くと、`id:` のリンク先を許可しないリンク先として扱う */
  resolveIdLink?: ResolveIdLink | undefined;
  /** 1 つの改行を `<br />` として描くか（既定 `false`） */
  breaks?: boolean | undefined;
  /** 見出しの `id` とアンカーを出し、URL の `#ID` を追うか（既定 `true`）。`false` のときは本文の目次も出さない。`rendered` の HTML は書き換えない */
  headingIds?: boolean | undefined;
};

/** `onColumnsChange` が受け取る列の表示 */
export type MdmarkColumnsChange = {
  /** 本文の中の `+columns` の表の出現順（0 から。削除したブロックの中の表は数えない） */
  tableIndex: number;
  /** 隠している列の見出しの文字（列の順） */
  hidden: string[];
};

/** `mount` の戻り値 */
export type MountHandle = {
  /** 本文だけを再描画する。設定は `mount` に指定したものを使用する。`baseMarkdown` を指定すると比較元を差し替え、`null` で削除する。`includes` を指定すると取り込む文書の表を差し替える。`destroy` の後は何もしない */
  update: (options: {
    markdown: string;
    baseMarkdown?: string | null;
    includes?: Record<string, string>;
  }) => void;
  /** 要素の中を空にして class `mdmark` とテーマの属性を削除し、印刷の受け取りを解除する。2 回目以降は何もしない */
  destroy: () => void;
  /** 本文を再描画せずにコメントを再読み込みし、マーカーをもう一度付けてから解決する。コメントを付けていないときと `destroy` の後は解決する */
  reloadComments: () => Promise<void>;
  /** その `id` のコメントのマーカーへ移って強調する。マーカーが無い `id` と `destroy` の後は何もしない */
  focusComment: (id: string) => void;
  /** 完了を待たずに始めた描画の処理が、全て終わったら解決する。reject しない。待つ間に再描画した場合は最後の描画まで待ち、`destroy` の後は解決する */
  whenDrawn: () => Promise<void>;
};

/** 描く先の要素に付ける class。本文の CSS はこの class の下に該当する */
const ROOT_CLASS = "mdmark";

/** 描く先の要素に、既定を適用した設定の `colorTheme` を値にして付ける属性。`src/index.css` は `:root:has()` でこの属性を確認して、テーマの配色の値を `:root` に適用し、`document.body` の直下の部品にも届ける */
const COLOR_THEME_ATTRIBUTE = "data-mdmark-color-theme";

/** 描く先の要素に付ける明暗の class。`src/index.css` の `mdmark-theme-light`・`mdmark-theme-dark` と同じ名前 */
const COLOR_SCHEME_CLASSES = {
  light: "mdmark-theme-light",
  dark: "mdmark-theme-dark",
} as const;

/** 印刷の機能の名前 */
const PRINT_FEATURE = "print";

/** 描いた要素から、その `MountHandle` を参照する。同じ要素への `mount` が前の描画を片付けるのに使用する */
const mounted = new WeakMap<HTMLElement, MountHandle>();

/** `mount` の通し番号（mermaid の `render` の id を、ページの中で重ねない） */
let mountCount = 0;

/** 差分の中に配置した要素に、文書と同じ設定で記法の操作を付け、削除する関数を返却する */
const attachDiffInteractions = ({
  root,
  features,
  paramDefinitions,
  config,
  opts,
}: {
  root: HTMLElement;
  features: Record<string, boolean>;
  paramDefinitions?: MdmarkParamDefinition[];
  config: ResolvedConfig;
  opts: MountOptions;
}): (() => void) =>
  attachInteractions({
    root,
    features,
    paramDefinitions,
    placement: config.tooltips.placement,
    diagramPlacement: config.tooltips.diagramPlacement,
    pinMode: config.table.pin,
    pinDefault: config.table.pinDefault,
    codeWrap: config.code.wrap,
    longColumnMin: config.table.longColumnMin,
    columnMaxRatio: config.table.columnMaxRatio,
    mediaAutoplay: opts.mediaAutoplay,
    followHash: opts.headingIds !== false,
  });

/** 差分のプレビューに出す埋め込んだ HTML の範囲を、文書に描くときと同じ描き方で描く関数を作る: 範囲の HTML を `html` のコードブロックに入れ `<!-- html -->` で囲んだ Markdown を文書を描く処理に経由し、得た枠の中身と、配置した要素にその描画の機能のオン・オフと操作できる部品の定義で記法の操作を付ける関数を返却する。`html` の機能がオフのときは枠が無く、空の文字と何もしない関数を返却する */
const createDiffHtmlRenderer = ({
  config,
  opts,
}: {
  config: ResolvedConfig;
  opts: MountOptions;
}): DiffHtmlRenderer => {
  return (html) => {
    const markdown = [
      "<!-- html -->",
      "",
      "```html",
      html,
      "```",
      "",
      "<!-- /html -->",
      "",
    ].join("\n");
    const rendered = renderDocument({
      markdown,
      config,
      index: opts.index,
      docId: opts.docId,
      references: opts.references,
      aliases: opts.aliases,
      breaks: opts.breaks,
      headingIds: opts.headingIds,
    });
    const template = document.createElement("template");
    template.innerHTML = rendered.html;
    return {
      html: template.content.querySelector(".mdmark-html")?.innerHTML ?? "",
      attach: (root) =>
        attachDiffInteractions({
          root,
          features: rendered.features,
          paramDefinitions: rendered.paramDefinitions,
          config,
          opts,
        }),
    };
  };
};

/** 描くたびに付け直すものを、片付ける順に並べた名前（範囲のスクリプト・mermaid の図・先頭へ戻るボタン・記法の操作・右側の目次・包んだ本文の列・差分・ビューとコメントの部品） */
const DETACH_ORDER = [
  "previews",
  "scripts",
  "mermaid",
  "backToTop",
  "interactions",
  "sideToc",
  "content",
  "diff",
  "parts",
  "tablePrint",
  "print",
] as const;

/** 今の文書に付けたものを片付ける関数 */
type Detachers = Partial<
  Record<(typeof DETACH_ORDER)[number], (() => void) | undefined>
>;

/** 言語 markdown のコードブロックの描いた結果を描く mount に、外の文書から引き継ぐ引数 */
const previewOptionsOf = ({
  index,
  references,
  aliases,
  icons,
  resolveIdLink,
  mediaAutoplay,
  breaks,
  headingIds,
}: MountOptions): Omit<MountOptions, "markdown" | "config" | "includes"> => {
  return {
    ...(index ? { index } : {}),
    ...(references ? { references } : {}),
    ...(aliases ? { aliases } : {}),
    ...(icons ? { icons } : {}),
    ...(resolveIdLink ? { resolveIdLink } : {}),
    ...(mediaAutoplay ? { mediaAutoplay } : {}),
    breaks,
    headingIds,
  };
};

/** 外の文書の設定の機能に、描いた結果で切る機能を `false` で重ねた設定 */
const previewConfigOf = (config: MdmarkConfig | undefined): MdmarkConfig => {
  return {
    ...config,
    features: {
      ...config?.features,
      ...Object.fromEntries(PREVIEW_CUT_FEATURES.map((name) => [name, false])),
    },
  };
};

/** 片付ける順に全て片付け、空にする */
const detachAll = (detachers: Detachers): void => {
  for (const key of DETACH_ORDER) {
    const detach = detachers[key];
    Reflect.deleteProperty(detachers, key);
    detach?.();
  }
};

/** Markdown を描いた結果 */
type RenderedDocument = ReturnType<typeof renderDocument>;

/** 比較元が文字列か `null` か `undefined` かを確認し、違えば `baseMarkdown` を含む `TypeError` を投げる */
export const checkBaseMarkdown: (
  value: unknown,
) => asserts value is string | null | undefined = (value) => {
  if (value !== undefined && value !== null && typeof value !== "string") {
    throw new TypeError("baseMarkdown は文字列か null で指定してください");
  }
};

/** HTML 文字列から要素を 1 つ作る */
const parseElement = (html: string): HTMLElement => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
};

/** 後と前の文書を、機能 `frontmatter` だけをオンにした同じ引数で描き、前の文書と比べて追加と削除の色を適用した後の文書の中身と、その中の操作できる部品の番号が指す定義の並びを返却する */
const drawColoredBlocks = ({
  render,
  after,
  before,
  frontmatter,
}: {
  /** 後の Markdown */
  after: string;
  /** 前の Markdown */
  before: string;
  /** Markdown を、機能 `frontmatter` だけをオンにした同じ引数で描く関数 */
  render: (
    markdown: string,
  ) => Pick<RenderedDocument, "html" | "paramDefinitions">;
  /** 元の機能 `frontmatter` のオン・オフ */
  frontmatter: boolean;
}): {
  content: DocumentFragment;
  paramDefinitions: MdmarkParamDefinition[];
} => {
  // 後の文書へ差し込んだ部品も自分の定義を参照できるよう、前と後の定義をつないだ並びの番号を付ける
  const paramDefinitions: MdmarkParamDefinition[] = [];
  const contentOfSide = (markdown: string): DocumentFragment => {
    const template = document.createElement("template");
    const rendered = render(markdown);
    template.innerHTML = rendered.html;
    tagParams({ root: template.content, offset: paramDefinitions.length });
    paramDefinitions.push(...rendered.paramDefinitions);
    return template.content;
  };
  const beforeContent = contentOfSide(before);
  const afterContent = contentOfSide(after);
  colorDiffBlocks({
    before: { root: beforeContent, markdown: before },
    after: { root: afterContent, markdown: after },
    segmenter: createSegmenter(),
    frontmatter,
  });
  return { content: afterContent, paramDefinitions };
};

/** 描いた結果の入れ子の `mount` が描く先の要素。URL の `#ID` を追わず、外の文書の開いた位置を動かさない */
const previewTargets = new WeakSet<HTMLElement>();

/** 描く先の要素の子を本文の列（`div.mdmark-content`）に包み、本文の列を返却する */
const wrapContent = (el: HTMLElement): HTMLElement => {
  const content = document.createElement("div");
  content.className = "mdmark-content";
  content.append(...el.childNodes);
  el.append(content);
  return content;
};

/** 利用側の関数を受け取る `onColumnsChange`・`mediaAutoplay` が、指定されて関数でないときに名前を含む `TypeError` を投げる */
const checkCallbacks = ({
  onColumnsChange,
  mediaAutoplay,
}: MountOptions): void => {
  const callbacks = [
    ["onColumnsChange", onColumnsChange],
    ["mediaAutoplay", mediaAutoplay],
  ] as const;
  for (const [name, value] of callbacks) {
    if (value !== undefined && typeof value !== "function") {
      throw new TypeError(`${name} は関数で指定してください`);
    }
  }
};

/** `markdown` も `rendered` も無いときと、`rendered` を差分・比較元・コメントと一緒に指定したときに `TypeError` を投げる */
const checkRendered = ({
  rendered,
  markdown,
  diffSource,
  baseMarkdown,
  commentStore,
}: MountOptions): void => {
  if (rendered === undefined) {
    if (typeof markdown !== "string") {
      throw new TypeError(
        "markdown か rendered を指定してください（markdown は文字列、rendered は render と同じ処理で描いた結果）",
      );
    }
    return;
  }
  const mixed = (
    [
      ["diffSource", diffSource],
      ["baseMarkdown", baseMarkdown],
      ["commentStore", commentStore],
    ] as const
  )
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key]) => key);
  if (mixed.length > 0) {
    throw new TypeError(
      `rendered は ${mixed.join("・")} と一緒に指定できません。差分・比較元・コメントを使用するときは markdown を指定してください`,
    );
  }
};

/** sessionStorage（参照で例外になるときは `console.warn` に出して `null`） */
const sessionStorageOrNull = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch (error) {
    console.warn("mdmark: sessionStorage を使用できない", error);
    return null;
  }
};

/** `mount` ごとの部品の状態の記録 */
type MountStates = {
  /** セクションの開閉の記録 */
  sectionStates: SectionStates;
  /** 部品の開閉の記録 */
  partStates: PartStates;
  /** 文書のキーがあるときだけ持つ、組の無いタブの選択と表の並べ替えと絞り込みの記録 */
  stored: Partial<Pick<DocumentStates, "tabStates" | "tableStates">>;
  /** map の図の状態の記録（文書のキーが無ければその `mount` の中だけの記録） */
  mapStates: DocumentStates["mapStates"];
  /** 図の表示する枠の高さの記録 */
  diagramHeights: Map<string, number>;
  /** 動画の幅の記録 */
  mediaWidths: Map<string, number>;
  /** 保留した記載をその場で済ませる関数 */
  flush: () => void;
};

/** 部品の状態の記録を作る。文書のキーが空でない文字列なら、sessionStorage から読み込んだ状態で作り、記録が変わるたびに記載する（片付けた後は記載しない）。それ以外はその `mount` の中だけの記録にする */
const createMountStates = ({
  documentKey,
  isDestroyed,
}: {
  documentKey: unknown;
  isDestroyed: () => boolean;
}): MountStates => {
  const states = createStoredStates({ documentKey, isDestroyed });
  if (states === undefined) {
    return {
      sectionStates: new Map(),
      partStates: new Map(),
      stored: {},
      mapStates: new Map(),
      diagramHeights: new Map(),
      mediaWidths: new Map(),
      flush: () => undefined,
    };
  }
  const { tabStates, tableStates, ...kept } = states;
  return { ...kept, stored: { tabStates, tableStates } };
};

/** 文書のキーが空でない文字列なら、sessionStorage から読み込んだ状態で記録を作り、記録が変わるたびに記載する。片付けた後は記載しない */
const createStoredStates = ({
  documentKey,
  isDestroyed,
}: {
  documentKey: unknown;
  isDestroyed: () => boolean;
}): DocumentStates | undefined => {
  if (typeof documentKey !== "string" || documentKey === "") {
    return undefined;
  }
  const storage = sessionStorageOrNull();
  const key = documentStateKey({ pathname: location.pathname, documentKey });
  const states: DocumentStates = createDocumentStates({
    stored: readDocumentState({ storage, key }),
    onChange: () => {
      if (!isDestroyed()) {
        writeDocumentState({
          storage,
          key,
          state: documentStateOf(states),
          limit: DOCUMENT_STATE_LIMIT,
        });
      }
    },
  });
  return states;
};

/** 本文の HTML を、要素に入れる前の中身にする。文書へ入れた時に動画と音声の読み込みが始まらないようにする */
const contentOf = (html: string): DocumentFragment => {
  const template = document.createElement("template");
  template.innerHTML = html;
  deferMediaLoads(template.content);
  return template.content;
};

/** 要素の中に文書を描き、記法の操作を付け、外部ライブラリと拡張のマーカーを描かせ、ビューとコメントの部品を付け、印刷の受け取りを付けて、再描画と片付けの関数を返却する。`diffSource` か `commentStore` を指定して `docId` が無いとき、`commentStore`・`baseMarkdown`・`onColumnsChange`・`mediaAutoplay`・`breaks`・`headingIds` が合わないときは、何も描かずに `TypeError` を投げる */
export const mount = ({
  el,
  ...opts
}: MountOptions & { el: HTMLElement }): MountHandle => {
  /** 文書を描く。`update` から始まった描画では、読んでいる箇所の表示位置を保つ */
  const draw = (target: Parameters<typeof drawDocument>[0]): void => {
    if (target.fromUpdate !== true) {
      drawDocument(target);
      return;
    }
    keepReadingPosition({
      element: el,
      timing: "frame",
      redraw: () => {
        drawDocument(target);
      },
    });
  };
  /** 文書を描く。`markdown` が無いときは `rendered` を描く。`coloredFrom` は `blocks` で色分けするときの前の Markdown（`markdown` が後）、`fromUpdate` は `update` から始まった描画か */
  const drawDocument = ({
    markdown,
    coloredFrom,
    fromUpdate = false,
  }: {
    markdown: string | undefined;
    coloredFrom?: string;
    fromUpdate?: boolean;
  }): void => {
    generation += 1;
    const current = generation;
    const isCurrent = (): boolean => !destroyed && generation === current;
    detachAll(detachers);
    drawnWaits.start();
    parts = undefined;
    // 比較元があって本文と違うときは、比較元と比べて色分けする
    const from =
      markdown === undefined
        ? undefined
        : (coloredFrom ??
          (base !== undefined && base !== markdown ? base : undefined));
    let rendered: MdmarkRendered;
    let paramDefinitions: MdmarkParamDefinition[];
    if (markdown === undefined) {
      rendered = defined(opts.rendered);
      paramDefinitions = rendered.paramDefinitions;
      el.replaceChildren(contentOf(rendered.html));
    } else {
      const painted = renderMarkdown({ markdown });
      paramDefinitions = paint({ rendered: painted, markdown, from });
      rendered = painted;
    }
    // 文書の page のマーカーを、既定を適用した設定に重ねてこの描画の設定にする
    const drawn = applyPageSettings({ config, page: rendered.page });
    applyAppearance(drawn);
    features = rendered.features;
    const { body, aside } = layoutBody({ drawn, markdown });
    detachers.interactions = attachInteractions({
      root: body,
      features,
      paramDefinitions,
      placement: config.tooltips.placement,
      diagramPlacement: config.tooltips.diagramPlacement,
      pinMode: config.table.pin,
      pinDefault: config.table.pinDefault,
      codeWrap: config.code.wrap,
      longColumnMin: config.table.longColumnMin,
      columnMaxRatio: config.table.columnMaxRatio,
      onColumnsChange,
      mediaAutoplay,
      sectionStates,
      partStates,
      ...mountStates.stored,
      diagramHeights: mountStates.diagramHeights,
      mediaWidths: mountStates.mediaWidths,
      revealHash: !fromUpdate,
      followHash: !previewTargets.has(el) && opts.headingIds !== false,
    });
    startLoading({ body, rendered, drawn, isCurrent });
    const attached = attachParts({
      root: body,
      features,
      commentStore,
      docId,
      isCurrent,
      warned,
      config: drawn,
      resolveIdLink: opts.resolveIdLink,
      icons: opts.icons,
      mapStates: mountStates.mapStates,
    });
    parts = attached;
    drawnWaits.add(attached.whenDrawn);
    detachers.parts = () => {
      attached.detach();
    };
    // 外の文書の操作を付け終えた後に付け、描いた結果の中には入れ子の mount の操作だけが付く
    if (features["code"] === true) {
      const previews = attachCodePreviews({
        root: body,
        renderPreview: ({ el: target, markdown: source }) => {
          previewTargets.add(target);
          return mount({
            el: target,
            ...previewOptions,
            markdown: source,
            config: previewConfig,
            ...(includes ? { includes } : {}),
          });
        },
      });
      detachers.previews = previews.detach;
      drawnWaits.add(previews.whenDrawn);
    }
    startDiff({ body, aside, from, fromUpdate, isCurrent });
    // 描くたびにもう一度付け、スクロールする場所をもう一度決める
    if (features["back-to-top"] === true) {
      detachers.backToTop = attachBackToTop({ el, content: body });
    }
    // `beforeprint` の受け取りは登録した順に呼ばれるため、中身を描き直す記法の操作・閉じた範囲を開く処理・表を測る処理の順に、描くたびに付け直す
    detachers.print = attachPrint({
      root: el,
      isEnabled: () => features[PRINT_FEATURE] === true,
    });
    detachers.tablePrint = attachTablePrint(el);
  };
  const { diffSource, commentStore, docId, onColumnsChange, mediaAutoplay } =
    opts;
  checkRendered(opts);
  if (diffSource !== undefined && docId === undefined) {
    throw new TypeError("diffSource を指定するときは docId も指定してください");
  }
  if (commentStore !== undefined) {
    if (docId === undefined) {
      throw new TypeError(
        "commentStore を指定するときは docId も指定してください",
      );
    }
    checkCommentStore({ store: commentStore, name: "commentStore" });
  }
  checkBaseMarkdown(opts.baseMarkdown);
  checkCallbacks(opts);
  checkRenderFlags(opts);
  // 比較元の Markdown（無ければ色分けしない）
  let base = opts.baseMarkdown ?? undefined;
  // 取り込む文書の表（`update` で差し替える）
  let includes = opts.includes;
  // 言語 markdown のコードブロックの描いた結果を描く mount に指定する引数と設定
  const previewOptions = previewOptionsOf(opts);
  const previewConfig = previewConfigOf(opts.config);
  // 同じ要素へ 2 回目の mount を呼ぶと、前の描画を先に片付ける
  mounted.get(el)?.destroy();
  mountCount += 1;
  const mountId = mountCount;
  const diffMode = normalizeDiffMode(opts.diffMode);
  const config = resolveConfig({ config: opts.config });
  /** モジュールの読み込みの上限（ページ全体の既定が変わるため、描くたびに決める） */
  const moduleLimit = () => mountModuleLimit(config);
  const renderDiffHtml = createDiffHtmlRenderer({ config, opts });
  // 描く世代: 再描画するたびに進め、古い描画の読み込みの結果を捨てるのに使用する
  let generation = 0;
  let destroyed = false;
  // 今の文書で決まった機能のオン・オフ
  let features = config.features;
  // 今の文書に付けたものを片付ける関数
  const detachers: Detachers = {};
  // 完了を待たずに始めた描画の処理の記録（`mount` ごとに 1 つ）
  const drawnWaits = createDrawnWaits();
  /** 始めた処理を、今の描画の待ちに追加する */
  const awaitDrawn = (started: Promise<unknown>): void => {
    drawnWaits.add(() => started);
  };
  // 今の文書に付けたビューとコメントの部品
  let parts: PartsHandle | undefined;
  // 右側の目次の状態（`mount` ごとに 1 つ。再描画でも保つ）
  const sideTocState: SideTocState = { open: false, pinned: false };
  // 読者が変えた部品の状態の記録（`mount` ごとに 1 つ。再描画でも保ち、文書のキーがあれば sessionStorage にも保つ）
  const mountStates = createMountStates({
    documentKey: opts.documentKey,
    isDestroyed: () => destroyed,
  });
  // 読者が開閉したセクションの開閉の記録
  const { sectionStates } = mountStates;
  // 読者が開閉した部品の開閉の記録
  const { partStates } = mountStates;
  // 前の描画の右側の目次の出し方（出し方が変わったら目次の状態を戻す）
  let lastTocMode: ResolvedConfig["sideToc"]["mode"] | undefined;
  // 色分けのライブラリのモジュールの記録（`mount` ごとに 1 つ。再描画では再読み込みしない）
  const syntaxModules = new Map<string, Promise<{ default?: unknown }>>();
  // mermaid のモジュールの記録（`mount` ごとに 1 つ。再描画では再読み込みしない）
  const mermaidModules = new Map<string, Promise<{ default?: unknown }>>();
  // 範囲のスクリプトの変換のライブラリの読み込みの記録（`mount` ごとに 1 つ）
  const transpilers = new Map<string, Promise<Transpiler>>();
  // コメントの機能に読み込みと保存の関数が要ることを出したか（`mount` ごとに 1 回だけ出す）
  const warned = { missingStore: false };

  /** Markdown を、この `mount` の設定（`drawn` を指定したときはその設定）・索引・取り込む文書で描く */
  const renderMarkdown = ({
    markdown,
    drawn = config,
  }: {
    markdown: string;
    drawn?: ResolvedConfig;
  }): RenderedDocument =>
    renderDocument({
      markdown,
      config: drawn,
      index: opts.index,
      docId: opts.docId,
      references: opts.references,
      aliases: opts.aliases,
      includes,
      icons: opts.icons,
      resolveIdLink: opts.resolveIdLink,
      path: opts.path,
      breaks: opts.breaks,
      headingIds: opts.headingIds,
    });
  /** 描いた HTML を要素に入れ、中の操作できる部品の定義を返却する。`from` があれば、前の Markdown と比べて色分けする */
  const paint = (target: {
    rendered: RenderedDocument;
    markdown: string;
    from: string | undefined;
  }): MdmarkParamDefinition[] => {
    const { rendered, markdown, from } = target;
    if (from === undefined) {
      el.replaceChildren(contentOf(rendered.html));
      return rendered.paramDefinitions;
    }
    // 比べる中身はフロントマターの折りたたみを持つよう、機能 frontmatter だけをオンにして描く
    const withFrontmatter: ResolvedConfig = {
      ...config,
      features: { ...config.features, frontmatter: true },
    };
    const { content, paramDefinitions } = drawColoredBlocks({
      after: markdown,
      before: from,
      render: (source) =>
        renderMarkdown({ markdown: source, drawn: withFrontmatter }),
      frontmatter: rendered.features["frontmatter"] === true,
    });
    deferMediaLoads(content);
    el.replaceChildren(content);
    return paramDefinitions;
  };
  /** この描画の設定のテーマと明暗を要素に適用する。右側の目次の出し方が変わったら、目次の状態を戻す */
  const applyAppearance = (drawn: ResolvedConfig): void => {
    el.classList.add(ROOT_CLASS);
    el.setAttribute(COLOR_THEME_ATTRIBUTE, drawn.colorTheme);
    el.classList.remove(COLOR_SCHEME_CLASSES.light, COLOR_SCHEME_CLASSES.dark);
    if (drawn.colorScheme !== "auto") {
      el.classList.add(COLOR_SCHEME_CLASSES[drawn.colorScheme]);
    }
    if (lastTocMode !== undefined && lastTocMode !== drawn.sideToc.mode) {
      sideTocState.open = false;
      sideTocState.pinned = false;
    }
    lastTocMode = drawn.sideToc.mode;
  };
  /** Markdown のコピーとエクスポートのボタンが使用する純粋な Markdown を作る関数。描いた結果から描いたときは `pureMarkdown`（無ければボタンを配置しない） */
  const pureMarkdownOf = (
    markdown: string | undefined,
  ): (() => Promise<PureMarkdownResult>) | undefined => {
    const pure = opts.pureMarkdown;
    if (markdown === undefined) {
      return pure === undefined
        ? undefined
        : () => Promise.resolve({ markdown: pure, warnings: [] });
    }
    return () =>
      toPureMarkdown({
        markdown,
        config: opts.config,
        index: opts.index,
        docId: opts.docId,
        includes,
      });
  };
  /** 右側の目次を付け、以降の操作と部品を付ける本文の列を返却する。コメントの余白の列を本文の列の右に配置するため、右側の目次が包んでいなければ本文の列に包む */
  const layoutBody = ({
    drawn,
    markdown,
  }: {
    drawn: ResolvedConfig;
    markdown: string | undefined;
  }): { body: HTMLElement; aside: HTMLElement | undefined } => {
    const pureMarkdown = pureMarkdownOf(markdown);
    const sideToc =
      features["side-toc"] === true
        ? attachSideToc({
            el,
            mode: drawn.sideToc.mode,
            sections: features["sections"] === true,
            markdownButtons: features["markdown-buttons"] === true,
            pureMarkdown,
            state: sideTocState,
          })
        : undefined;
    detachers.sideToc = sideToc?.detach;
    const body = sideToc?.content ?? el;
    const aside = sideToc?.aside;
    const comments =
      features["comments"] === true &&
      commentStore !== undefined &&
      docId !== undefined;
    if (!comments || body !== el) {
      return { body, aside };
    }
    const content = wrapContent(el);
    detachers.content = () => {
      content.replaceWith(...content.childNodes);
    };
    return { body: content, aside };
  };
  /** まとめていない名前のアイコンを読み込む。読み込みの完了は待たない */
  const loadIcons = ({
    body,
    isCurrent,
  }: {
    body: HTMLElement;
    isCurrent: () => boolean;
  }): void => {
    awaitDrawn(
      loadInlineIcons({
        root: body,
        icons: opts.icons ?? {},
        isCurrent,
        limit: moduleLimit(),
        // 書き出した HTML（外部ライブラリを埋めたとき）は外へ要求せず、表に無い名前を Lucide に無い名前として扱う
        ...(embeddedLibraries === undefined
          ? {}
          : {
              importModule: () => Promise.reject(new Error("embedded")),
              fetchHead: () =>
                Promise.resolve(new Response(null, { status: 404 })),
            }),
      }),
    );
  };
  /** 範囲のスクリプトを動かす。読み込みの完了は待たない。解決する前に再描画したときは、解決したときに片付ける */
  const startScripts = ({
    body,
    isCurrent,
  }: {
    body: HTMLElement;
    isCurrent: () => boolean;
  }): void => {
    awaitDrawn(
      runHtmlScripts({
        root: body,
        url: config.htmlScripts.url,
        isCurrent,
        cache: transpilers,
        limit: moduleLimit(),
      }).then((destroy) => {
        if (isCurrent()) {
          detachers.scripts = destroy;
        } else {
          destroy();
        }
      }),
    );
  };
  /** アイコン・外部ライブラリと拡張・色分け・mermaid・範囲のスクリプトの読み込みを始める */
  const startLoading = (target: {
    body: HTMLElement;
    rendered: MdmarkRendered;
    drawn: ResolvedConfig;
    isCurrent: () => boolean;
  }): void => {
    const { body, rendered, drawn, isCurrent } = target;
    if (features["icon"] === true) {
      loadIcons({ body, isCurrent });
    }
    // 読み込みの完了は待たない
    awaitDrawn(
      loadLibraries({
        root: body,
        libraries: config.libraries,
        isCurrent,
        limit: moduleLimit(),
        definitions: rendered.extensionDefinitions,
      }),
    );
    // 色分けの対象があるときだけ読み込む。読み込みの完了は待たない
    awaitDrawn(
      highlightCodeBlocks({
        root: body,
        url: config.syntax.url,
        isCurrent,
        modules: syntaxModules,
        limit: moduleLimit(),
      }),
    );
    // mermaid のコードブロックがあるときだけ読み込む。マーカーの場所を取得した後に読み込み中のブロックを配置する。描き終えるのは待たない
    if (features["mermaid"] === true) {
      const mermaid = attachMermaid({
        root: body,
        scope: el,
        config: drawn,
        mountId,
        isCurrent,
        modules: mermaidModules,
        placement: config.tooltips.diagramPlacement,
        limit: moduleLimit(),
        heights: mountStates.diagramHeights,
      });
      detachers.mermaid = mermaid.detach;
      awaitDrawn(mermaid.ready);
    }
    if (features["html-scripts"] === true) {
      startScripts({ body, isCurrent });
    }
  };
  /** 差分の出し方に合わせて差分を付ける。`blocks` で比較元が無く、色分けせずに描いたときだけ、比べる 2 つの本文を取り出して描き直す（取り出しの完了は待たない） */
  const startDiff = (target: {
    body: HTMLElement;
    aside: HTMLElement | undefined;
    from: string | undefined;
    fromUpdate: boolean;
    isCurrent: () => boolean;
  }): void => {
    const { body, aside, from, fromUpdate, isCurrent } = target;
    if (diffSource === undefined || docId === undefined) {
      return;
    }
    if (diffMode !== "blocks") {
      detachers.diff = attachDiff({
        root: body,
        source: diffSource,
        docId,
        renderHtml: renderDiffHtml,
        hideWith: aside ? [aside] : [],
        open: diffMode === "open",
        controls: opts.diffControls !== false,
        layout: diffMode === "side-by-side" ? "side-by-side" : "lines",
        markdownRenderer: {
          render: (markdown) => renderMarkdown({ markdown }),
          attach: (target) =>
            attachDiffInteractions({ ...target, config, opts }),
        },
      });
      return;
    }
    if (base !== undefined || from !== undefined) {
      return;
    }
    awaitDrawn(
      loadDiffPair({ source: diffSource, docId }).then((pair) => {
        if (!isCurrent()) {
          return;
        }
        if (pair.kind === "pair" && pair.before !== pair.after) {
          draw({ markdown: pair.after, coloredFrom: pair.before, fromUpdate });
        } else if (pair.kind === "failed") {
          body.prepend(
            parseElement(renderNotice({ name: docId, source: "diff-blocks" })),
          );
        }
      }),
    );
  };

  draw({ markdown: opts.rendered === undefined ? opts.markdown : undefined });
  const handle: MountHandle = {
    update: ({ markdown, ...options }) => {
      if (destroyed) {
        return;
      }
      checkBaseMarkdown(options.baseMarkdown);
      if (options.baseMarkdown !== undefined) {
        base = options.baseMarkdown ?? undefined;
      }
      if (options.includes !== undefined) {
        includes = options.includes;
      }
      draw({ markdown, fromUpdate: true });
    },
    destroy: () => {
      if (destroyed) {
        return;
      }
      drawnWaits.end();
      mountStates.flush();
      dropReadingPosition(el);
      destroyed = true;
      sectionStates.clear();
      partStates.clear();
      detachAll(detachers);
      el.innerHTML = "";
      el.classList.remove(
        ROOT_CLASS,
        COLOR_SCHEME_CLASSES.light,
        COLOR_SCHEME_CLASSES.dark,
      );
      el.removeAttribute(COLOR_THEME_ATTRIBUTE);
      if (mounted.get(el) === handle) {
        mounted.delete(el);
      }
    },
    reloadComments: () =>
      destroyed || !parts ? Promise.resolve() : parts.reloadComments(),
    focusComment: (id) => {
      if (!destroyed) {
        parts?.focusComment(id);
      }
    },
    whenDrawn: drawnWaits.whenDrawn,
  };
  mounted.set(el, handle);
  return handle;
};

/** `renderForMount` の第 2 引数（開いたときに `mount` に指定するのと同じ値） */
export type RenderForMountOptions = {
  /** 利用側の設定。省いたキーには既定を適用する */
  config?: MdmarkConfig;
  /** 索引 */
  index?: MdmarkIndex | undefined;
  /** 描く文書の索引の `id` */
  docId?: string | undefined;
  /** 参照の表 */
  references?: MdmarkReferences | undefined;
  /** エイリアス */
  aliases?: MdmarkAlias[] | undefined;
  /** 取り込む文書の表。描いた結果と純粋な Markdown の両方に取り込む */
  includes?: Record<string, string> | undefined;
  /** まとめていない名前のアイコンの形状の表 */
  icons?: Record<string, MdmarkIconNode> | undefined;
  /** 描く文書の、設定ファイルのフォルダからの相対パス */
  path?: string;
};

/** `mount` が `markdown` を描くのと同じ処理で描き、`rendered` に指定する描いた結果と `pureMarkdown` に指定する純粋な Markdown を返却する（DOM を使用しない） */
export const renderForMount = async ({
  markdown,
  ...opts
}: RenderForMountOptions & { markdown: string }): Promise<{
  rendered: MdmarkRendered;
  pureMarkdown: string;
}> => {
  if (typeof markdown !== "string") {
    throw new TypeError(
      "renderForMount の markdown は文字列で指定してください",
    );
  }
  const { config, index, docId, includes } = opts;
  const result = renderDocument({
    markdown,
    config: resolveConfig({ config }),
    index,
    docId,
    references: opts.references,
    aliases: opts.aliases,
    includes,
    icons: opts.icons,
    path: opts.path,
  });
  const pure = await toPureMarkdown({
    markdown,
    config,
    index,
    docId,
    includes,
  });
  return {
    rendered: {
      html: result.html,
      features: result.features,
      page: result.page,
      paramDefinitions: result.paramDefinitions,
      extensionDefinitions: result.extensionDefinitions,
    },
    pureMarkdown: pure.markdown,
  };
};
