import type {
  MarkdownIt as MarkdownItParser,
  StateCore,
  Token,
} from "markdown-it";
import MarkdownIt from "markdown-it";
import { buildCallouts } from "../callout/callout.syntax.ts";
import { buildCards } from "../card/card.syntax.ts";
import { buildCardGrid } from "../card/card-grid.syntax.ts";
import { buildCodeBlocks } from "../code-block/code-block.syntax.ts";
import { buildCompare } from "../compare/compare.syntax.ts";
import type { LibraryEntry, PageSettings } from "../config.ts";
import type { MdmarkParamDefinition } from "../diagram/definition.ts";
import { buildDiagrams } from "../diagram/diagram.syntax.ts";
import { buildEmbeddedHtml } from "../embedded-html/embedded-html.syntax.ts";
import { numberFigures } from "../figure/figure.syntax.ts";
import {
  type AnnotationState,
  buildAnnotationList,
  collectAnnotations,
  takeAnnotationDefinitions,
  useAnnotations,
} from "../footnote/annotations.syntax.ts";
import {
  buildFootnoteList,
  collectFootnotes,
  type FootnoteState,
  takeFootnoteDefinitions,
  useFootnotes,
} from "../footnote/footnote.syntax.ts";
import { insertFrontmatter } from "../frontmatter/frontmatter.syntax.ts";
import { buildBadges } from "../inline/badge.syntax.ts";
import { useHighlight } from "../inline/highlight.syntax.ts";
import { buildInlineIcons } from "../inline/inline-icon.syntax.ts";
import { buildKbds } from "../inline/kbd.syntax.ts";
import { buildTextColors } from "../inline/text-color.syntax.ts";
import { backlinksRule } from "../knowledge/backlinks.syntax.ts";
import type { DrawDescription } from "../knowledge/description.ts";
import { glossaryRule } from "../knowledge/glossary.syntax.ts";
import type { MdmarkIndex } from "../knowledge/index-shape.ts";
import type {
  MdmarkGlossaryEntry,
  MdmarkReferences,
} from "../knowledge/references.ts";
import { termsRule } from "../knowledge/term.syntax.ts";
import { buildDetailsRanges } from "../layout/details.syntax.ts";
import { buildLayoutColumns } from "../layout/layout-columns.syntax.ts";
import { buildPagebreaks } from "../layout/pagebreak.syntax.ts";
import { buildWideRanges } from "../layout/wide.syntax.ts";
import { buildMapRanges } from "../map/map.syntax.ts";
import { buildGallery } from "../media/gallery.syntax.ts";
import { buildImageFigures, readImages } from "../media/image.syntax.ts";
import { assignHeadingIds, dropHeadingIds } from "../section/heading.syntax.ts";
import { wrapSections } from "../section/section.syntax.ts";
import { buildToc } from "../section/toc.syntax.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import type { MdmarkIconNode } from "../shared/icon-node.logic.ts";
import {
  type CollectedWarning,
  collectWarningsRule,
} from "../shared/syntax-warning.syntax.ts";
import { envOf, renderEnvOf } from "../shared/tokens.syntax.ts";
import { buildSteps } from "../steps/steps.syntax.ts";
import { buildCsvTables } from "../table/csv.syntax.ts";
import { attachRowDetails } from "../table/row-detail.syntax.ts";
import { decorateTables } from "../table/table.syntax.ts";
import { linkTreeExamples } from "../table/table-tree.syntax.ts";
import { buildTabs } from "../tabs/tabs.syntax.ts";
import { buildFileTrees, buildPlainFileTrees } from "../tree/tree.syntax.ts";
import { buildViews } from "../views/view.syntax.ts";
import { expandIncludes } from "./includes.ts";
import type { MarkOptions } from "./mark-options.ts";
import type { MarkNote } from "./mark-schema.ts";
import {
  dropMarks,
  MARK_PATTERN,
  MARK_TOKEN,
  resolveDocumentFeatures,
  resolvePageSettings,
  takeMarks,
} from "./marks.ts";
import {
  DATA_IMAGE_PATTERN,
  type ResolveIdLink,
  resolveIdHref,
} from "./sanitize.ts";

/** markdown-it の `env` としてコアルールに指定する値と、コアルールが取得したマーカー */
export type RenderEnv = {
  /** 対応表（どのマーカーをマーカーの場所の要素にするか） */
  libraries: Record<string, LibraryEntry>;
  /** 設定の `features` */
  defaults: Record<string, boolean>;
  /** 既定を適用した設定の `labels`（部品の文言） */
  labels?: { paramCopy: string };
  /** `features` のマーカーの JSON のオブジェクトを記載した順に並べたもの */
  featureOptions: Array<Record<string, boolean>>;
  /** `defaults` に `featureOptions` を重ねたもの */
  features: Record<string, boolean>;
  /** 文書の先頭の page のマーカーの設定を記載した順に並べたもの（`takeMarks` が追加する） */
  pageOptions?: Array<{ raw: string; options: MarkOptions }>;
  /** `pageOptions` を読み込んだページの設定（`resolvePageSettings` が入れる） */
  page?: PageSettings;
  /** 既定を適用した設定の `media.width`（`renderDocument` が入れる。`buildImageFigures` が `page.mediaWidth` が無いときに使用する） */
  mediaWidth?: string | undefined;
  /** 既定を適用した設定の `media.max-height`（`renderDocument` が入れる。`buildImageFigures` が `page.mediaMaxHeight` が無いときに使用する。既定の `80%` のときは `undefined`） */
  mediaMaxHeight?: string | undefined;
  /** 1 つの改行を `<br />` にするか（`renderDocument` が入れる） */
  breaks?: boolean | undefined;
  /** 見出しの ID とアンカーを出すか（`renderDocument` が入れる。省くと出す） */
  headingIds?: boolean | undefined;
  /** 見出しの ID と文字 */
  headings: Array<{ level: number; id: string; text: string }>;
  /** 描くごとに作る、mdmark が出した要素のマーカーの値 */
  nonce: string;
  /** `normalizeIndex` で合う要素だけにした索引 */
  index?: MdmarkIndex | undefined;
  /** 描く文書の索引の `id`（索引に無ければ `undefined`） */
  docId?: string | undefined;
  /** 参照の表（markdown-it が `env.references` にリンク参照定義を入れるため、別の名前にする） */
  mdmarkReferences?: MdmarkReferences | undefined;
  /** 利用側が指定したエイリアス（`render`・`mount` の `aliases`）。`termsRule`・`buildEmbeddedHtml` が `buildDictionary` に指定する */
  aliases?: readonly unknown[] | undefined;
  /** 描く文書の、設定ファイルのフォルダからの相対パス（`render`・`mount` の `path`）。エイリアスの行から描く用語集の表が詳細のリンク先を解く */
  path?: string | undefined;
  /** 描く文書の用語集の表から読み込んだ用語（`glossaryRule` が追加する） */
  ownGlossary: MdmarkGlossaryEntry[];
  /** `ownGlossary` の各用語の行番号。点検が行を示すために指定したときだけ、`glossaryRule` が追加する */
  glossaryLines?: number[] | undefined;
  /** 拡張のマーカーの範囲から読み込んだ部品の定義（マーカーの場所の `data-mdmark-definition` の番号で参照する） */
  extensionDefinitions?: unknown[];
  /** 描いた操作できる部品の定義（文書の中の並びの順） */
  paramDefinitions?: MdmarkParamDefinition[];
  /** 描いた図と操作できる部品の数（`id` の通し番号。範囲のマーカーと埋め込んだ HTML で共有する） */
  diagramCount?: number;
  /** 用語のツールチップの数（`id` の通し番号。埋め込んだ HTML と本文で共有する） */
  termTipCount?: number;
  /** 読み込んだ脚注の定義と参照（定義の block のルールが作り、機能がオフなら `collectFootnotes` が削除する） */
  mdmarkFootnotes?: FootnoteState | undefined;
  /** 読み込んだ注記の定義と参照（定義の block のルールが作り、機能がオフなら `collectAnnotations` が削除する） */
  mdmarkAnnotations?: AnnotationState | undefined;
  /** 用語の意味と文書の説明を描く関数（`descriptionDrawerOf` が初めて使用するときに入れ、本文・埋め込んだ HTML・map の範囲で共有する） */
  drawDescription?: DrawDescription | undefined;
  /** `sanitize` を適用せずに保留した説明の HTML（`termsRule` が追加し、`renderDocument` が `sanitize` の後に戻す） */
  heldHtml?: string[] | undefined;
  /** ヒントのツールチップの数（`id` の通し番号） */
  hintCount?: number;
  /** ビューの記載の警告の数（`id` の通し番号） */
  viewCount?: number;
  /** 取り込む文書の表（`render`・`mount` の `includes`） */
  includes?: Record<string, string> | undefined;
  /** `id:` で始まる本文のリンク先を URL に変える、利用側の関数（`render`・`mount` の `resolveIdLink`） */
  resolveIdLink?: ResolveIdLink | undefined;
  /** まとめていない名前のアイコンの形状の表（`render`・`mount` の `icons`） */
  icons?: Record<string, MdmarkIconNode> | undefined;
  /** 描いた記載の警告（最後のコアルール `collectWarningsRule` が入れる） */
  warnings?: CollectedWarning[];
  /** 画面に出さず点検だけがずれにするマーカーの注記と、マーカーの行（1 から） */
  markNotes: Array<MarkNote & { line: number }>;
  /** 文書の先頭のフロントマターの中身と閉じる行の 0 始まりの行番号（`renderDocument` が入れ、`insertFrontmatter` が読む） */
  frontmatter?: { content: string; endLine: number } | undefined;
};

/** スキームも `www.` もメールの `@` も持たない自動リンクの文字を見分ける正規表現 */
const EXPLICIT_LINK_PATTERN = /^(?:[a-z][a-z0-9+.-]*:|www\.|[^@]*@)/i;

/** タスクリストの項目の頭の `[ ]`・`[x]` */
const TASK_MARKER_PATTERN = /^\[([ xX])\]\s+/;

/** 項目の最初の段落の行内なら、項目の開始と行内のトークンを返却する */
const taskItemAt = ({
  tokens,
  index,
}: {
  tokens: Token[];
  index: number;
}): { item: Token; inline: Token } | undefined => {
  const inline = tokens[index];
  const item = tokens[index - 2];
  if (
    inline?.type !== "inline" ||
    tokens[index - 1]?.type !== "paragraph_open" ||
    item?.type !== "list_item_open"
  ) {
    return undefined;
  }
  return { item, inline };
};

/** 項目の頭の `[ ]`・`[x]` をチェックボックスに置き換える。頭が `[ ]`・`[x]` でなければ何もしない */
const insertTaskCheckbox = ({
  state,
  target,
}: {
  state: StateCore;
  target: { item: Token; inline: Token };
}): void => {
  const { item, inline } = target;
  const marker = TASK_MARKER_PATTERN.exec(inline.content);
  const first = inline.children?.[0];
  if (!marker || first?.type !== "text") {
    return;
  }
  item.attrJoin("class", "task-list-item");
  first.content = first.content.replace(TASK_MARKER_PATTERN, "");
  const checkbox = new state.Token("html_inline", "", 0);
  checkbox.content =
    marker[1] === " "
      ? '<input type="checkbox" disabled> '
      : '<input type="checkbox" disabled checked> ';
  inline.children?.unshift(checkbox);
};

/** タスクリストの項目の頭をチェックボックスにする */
const taskList = (state: StateCore): void => {
  const tokens = state.tokens;
  for (let index = 2; index < tokens.length; index++) {
    const target = taskItemAt({ tokens, index });
    if (target) {
      insertTaskCheckbox({ state, target });
    }
  }
};

/** `www.` で始まらず、スキームもメールの `@` も持たない自動リンクを文字に戻す */
const revertFuzzyLinks = (state: StateCore): void => {
  for (const token of state.tokens) {
    const children = token.children;
    if (!children) {
      continue;
    }
    for (let index = 0; index < children.length; index++) {
      const open = children[index];
      const text = children[index + 1];
      if (open?.type !== "link_open" || open.markup !== "linkify" || !text) {
        continue;
      }
      if (EXPLICIT_LINK_PATTERN.test(text.content)) {
        continue;
      }
      // link_open・text・link_close の 3 つを、文字 1 つに置き換える
      const plain = new state.Token("text", "", 0);
      plain.content = text.content;
      children.splice(index, 3, plain);
    }
  }
};

/** 元の行番号を付けるブロックの開始のトークンの種類（`fence` は `renderer.rules.fence` が付ける） */
const SOURCE_LINE_TYPES = new Set([
  "heading_open",
  "paragraph_open",
  "bullet_list_open",
  "ordered_list_open",
  "list_item_open",
  "table_open",
  "tr_open",
  "blockquote_open",
  "hr",
  "code_block",
]);

/** `ownBlock` の HTML の最初の開始タグの属性の並びの頭 */
const OWN_START_TAG = /^<([a-zA-Z][a-zA-Z0-9-]*)(?= data-mdmark-own=")/;

/** ブロックの開始のトークンに、Markdown で始まる行の番号（0 始まり）を `data-source-line` で付ける */
export const markSourceLines = (state: StateCore): void => {
  const nonce = envOf(state).nonce;
  for (const token of state.tokens) {
    if (!token.block || !token.map) {
      continue;
    }
    const line = token.map[0];
    if (token.type === "html_block") {
      // 記法が出した HTML だけに差し込む（文書に記載した生の HTML は変えない）
      const start = OWN_START_TAG.exec(token.content);
      if (
        start &&
        token.content.startsWith(` data-mdmark-own="${nonce}"`, start[0].length)
      ) {
        token.content = `${start[0]} data-source-line="${String(line)}"${token.content.slice(start[0].length)}`;
      }
    } else if (SOURCE_LINE_TYPES.has(token.type)) {
      token.attrSet("data-source-line", String(line));
    }
  }
};

/** 解析器の設定。マーカーを取得する `findMarks` も同じ設定で解析する */
const PARSER_OPTIONS = { html: true, linkify: true };

/** `s` の中の改行の数 */
const countNewlines = (s: string): number => {
  return s.split("\n").length - 1;
};

/** 親の `inline` の開始行（0 から）。表のセルのように `map` が `null` のときは直前の `tr_open` の開始行 */
const inlineStartLine = ({
  tokens,
  position,
}: {
  tokens: Token[];
  position: number;
}): number => {
  for (let index = position; index >= 0; index--) {
    const token = tokens[index];
    if (token?.map && (index === position || token.type === "tr_open")) {
      return token.map[0];
    }
  }
  return 0;
};

/** 文書から取得したマーカー 1 つ（`findMarks` の結果） */
export type FoundMark = {
  /** マーカーの名前 */
  name: string;
  /** マーカーの行（1 から） */
  line: number;
  /** マーカーの文字のまま */
  raw: string;
  /** 閉じのマーカーか */
  closing: boolean;
  /** マーカーの `:` の後ろの文字（無ければ空） */
  args: string;
};

/** マーカーの正規表現のマッチから、行を除くマーカーの値を作る */
const foundOf = (match: RegExpMatchArray): Omit<FoundMark, "line"> => {
  return {
    name: match[2] ?? "",
    raw: match[0],
    closing: match[1] === "/",
    args: match[3] ?? "",
  };
};

/** Markdown の生の HTML のブロックと行内の HTML からマーカーの名前と行の番号（1 から）を、記載した順に返却する。閉じのマーカーも 1 つのマーカーとして返却する */
export const findMarks = (
  markdown: string,
): Array<{ name: string; line: number }> => {
  return findMarkTexts(markdown).map(({ name, line }) => ({ name, line }));
};

/** 生の HTML のブロックのマーカーを、ブロックの開始の行から数えた行と一緒に返却する */
const htmlBlockMarks = ({
  token,
  start,
}: {
  token: Token;
  start: number;
}): FoundMark[] => {
  return [...token.content.matchAll(MARK_PATTERN)].map((match) => ({
    ...foundOf(match),
    line: start + countNewlines(token.content.slice(0, match.index)),
  }));
};

/** 行内の HTML のマーカーを、マーカーより前の子が持つ改行の数を足した行と一緒に返却する */
const inlineMarks = ({
  token,
  startLine,
}: {
  token: Token;
  startLine: number;
}): FoundMark[] => {
  const found: FoundMark[] = [];
  let offset = startLine;
  for (const child of token.children ?? []) {
    if (child.type === "softbreak" || child.type === "hardbreak") {
      offset += 1;
    } else if (child.type === "html_inline") {
      found.push(...htmlBlockMarks({ token: child, start: offset }));
      offset += countNewlines(child.content);
    }
  }
  return found;
};

/** `findMarks` と同じマーカーを、マーカーの文字と引数の文字と一緒に返却する */
export const findMarkTexts = (markdown: string): FoundMark[] => {
  const tokens = new MarkdownIt(PARSER_OPTIONS).parse(markdown, {});
  const found: FoundMark[] = [];
  for (const [position, token] of tokens.entries()) {
    if (token.type === "html_block" && token.map) {
      found.push(...htmlBlockMarks({ token, start: token.map[0] + 1 }));
    } else if (token.type === "inline") {
      found.push(
        ...inlineMarks({
          token,
          startLine: inlineStartLine({ tokens, position }) + 1,
        }),
      );
    }
  }
  return found;
};

/** コアルール: 本文のリンクの `id:` で始まるリンク先を、利用側の関数が返却した URL に置き換える（返却しなければそのままにし、`sanitize` が落とす） */
const resolveIdLinks = (state: StateCore): void => {
  const env = envOf(state);
  for (const token of state.tokens) {
    for (const child of token.children ?? []) {
      if (child.type !== "link_open") continue;
      const raw = child.attrGet("href");
      const href = raw === null ? "" : String(raw);
      if (!href.startsWith("id:")) continue;
      // markdown-it は `href` を URL エンコードして持つため、記載した文字に戻して利用側の関数に指定する
      const url = resolveIdHref({
        href: state.md.normalizeLinkText(href),
        resolveIdLink: env.resolveIdLink,
      });
      if (url !== undefined) child.attrSet("href", url);
    }
  }
};

/** 改行として描くトークンか */
const isLineBreak = (token: Token): boolean =>
  token.type === "softbreak" ||
  token.type === "hardbreak" ||
  (token.type === "html_inline" && /^<br\s*\/?>$/i.test(token.content.trim()));

/** 行内の中身を持つトークンか（空白だけの文字・要素の開始と終了・何も出さないマーカーは中身に数えない） */
const hasInlineContent = (token: Token): boolean =>
  token.nesting === 0 &&
  token.type !== MARK_TOKEN &&
  !(
    (token.type === "text" || token.type === "html_inline") &&
    token.content.trim() === ""
  );

/** 1 つの改行を `<br />` にする位置か（前と後ろに中身があり、直前が改行でない位置） */
const isBreakPosition = ({
  tokens,
  index,
}: {
  tokens: Token[];
  index: number;
}): boolean => {
  const shown = (token: Token) =>
    hasInlineContent(token) && !isLineBreak(token);
  const previous = tokens.slice(0, index).reverse().find(hasInlineContent);
  return (
    previous !== undefined &&
    !isLineBreak(previous) &&
    tokens.slice(index + 1).some(shown)
  );
};

/** `html: true`・`linkify: true` の解析器に、追加するコアルールを登録して返却する */
export const createParser = (): MarkdownItParser => {
  const parser = new MarkdownIt(PARSER_OPTIONS);
  // スキームを持たないドメインも取得させ、後で文字に戻すものを選ぶ
  parser.linkify.set({ fuzzyLink: true });
  // 既定の判定が拒む base64 の SVG の画像も許可する。リンクの data: URL は sanitize が href を落とす
  const validateLink = parser.validateLink.bind(parser);
  parser.validateLink = (url) =>
    validateLink(url) || DATA_IMAGE_PATTERN.test(url);
  // マーカー → 機能の重ね合わせ → 取り込み → フロントマターの表示 → 蛍光ペン（`useHighlight` が取り込みの後に追加する）→ 脚注の機能のオン・オフ → 注記の番号と機能のオン・オフ → 記法（アイコン → 見出し → 用語集の表 → 行の詳細 → ビュー → CSV の表 → 表 → タブ → ステップ → 注意書き → ファイルツリー → バッジ → キー → 本文の文字の色 → 図の部品 → 埋め込んだ HTML → map の範囲 → コードブロックの飾り → 画像の属性と種類 → 図表の番号 → ギャラリー → 画像と動画と音声の図 → カード → 段組み → details の範囲 → wide の範囲 → 改ページ → 用語の下線 → セクション → 目次 → 脚注の一覧 → 注記の一覧 → 関連文書の一覧）→ タスクリスト → www の自動リンク → 本文の id: のリンク先 → 残ったマーカー → 元の行番号 → 脚注の定義の取り出し → 注記の定義の取り出し → 見出しの ID を除く
  // 順序を変える場合は、次を守る
  // - 行の詳細は、表の囲みより前に配置する
  // - 埋め込んだ HTML は、用語の下線が中身を重ねて照合しないよう、用語の下線より前に配置する
  // - 画像の属性は図表の番号より前、ギャラリーの囲みは図表の番号より後、画像のみの段落はギャラリーより後に配置する
  // - セクションは記法の警告を差し込んだ後、目次は見出しの ID を付けた後に配置する
  const rules: Array<[string, (state: StateCore) => void]> = [
    ["mdmark_take_marks", takeMarks],
    ["mdmark_resolve_features", resolveDocumentFeatures],
    ["mdmark_resolve_page_settings", resolvePageSettings],
    ["mdmark_expand_includes", expandIncludes],
    // 機能を決めた後、コードブロックの飾りより前に配置する
    ["mdmark_insert_frontmatter", insertFrontmatter],
    ["mdmark_collect_footnotes", collectFootnotes],
    ["mdmark_collect_annotations", collectAnnotations],
    // 項目の `icon:` の行内のコードを読み込むため、行内のアイコンより前に配置する
    ["mdmark_build_card_grid", buildCardGrid],
    // 見出しの ID と文字から、アイコンにした行内のコードを削除するため、見出しの ID より前に配置する
    ["mdmark_build_inline_icons", buildInlineIcons],
    ["mdmark_assign_heading_ids", assignHeadingIds],
    ["mdmark_glossary", glossaryRule],
    ["mdmark_attach_row_details", attachRowDetails],
    ["mdmark_build_views", buildViews],
    ["mdmark_build_csv_tables", buildCsvTables],
    ["mdmark_decorate_tables", decorateTables],
    ["mdmark_build_tabs", buildTabs],
    ["mdmark_build_compare", buildCompare],
    ["mdmark_build_steps", buildSteps],
    ["mdmark_build_callouts", buildCallouts],
    ["mdmark_build_file_trees", buildFileTrees],
    ["mdmark_build_badges", buildBadges],
    ["mdmark_build_kbds", buildKbds],
    ["mdmark_build_text_colors", buildTextColors],
    // `fig` のマーカーが図の部品に番号を付けるため、図表の番号より前に配置する
    ["mdmark_build_diagrams", buildDiagrams],
    ["mdmark_build_embedded_html", buildEmbeddedHtml],
    // 範囲の中の mermaid のブロックに印を付けるため、コードブロックの飾りより前に配置する
    ["mdmark_build_map_ranges", buildMapRanges],
    // 範囲の外と中の mermaid・map の範囲を除いた後、コードブロックの飾りより前に、言語なしか文字のみの言語の罫線のコードブロックをファイルツリーにする
    ["mdmark_build_plain_file_trees", buildPlainFileTrees],
    ["mdmark_build_code_blocks", buildCodeBlocks],
    ["mdmark_link_tree_examples", linkTreeExamples],
    ["mdmark_read_images", readImages],
    ["mdmark_number_figures", numberFigures],
    ["mdmark_build_gallery", buildGallery],
    ["mdmark_build_image_figures", buildImageFigures],
    ["mdmark_build_cards", buildCards],
    ["mdmark_build_layout_columns", buildLayoutColumns],
    ["mdmark_build_details_ranges", buildDetailsRanges],
    ["mdmark_build_wide_ranges", buildWideRanges],
    ["mdmark_build_pagebreaks", buildPagebreaks],
    ["mdmark_terms", termsRule],
    ["mdmark_wrap_sections", wrapSections],
    ["mdmark_build_toc", buildToc],
    ["mdmark_build_footnote_list", buildFootnoteList],
    ["mdmark_build_annotation_list", buildAnnotationList],
    ["mdmark_backlinks", backlinksRule],
    ["mdmark_task_list", taskList],
    ["mdmark_revert_fuzzy_links", revertFuzzyLinks],
    ["mdmark_resolve_id_links", resolveIdLinks],
    ["mdmark_drop_marks", dropMarks],
    ["mdmark_mark_source_lines", markSourceLines],
    ["mdmark_take_footnote_definitions", takeFootnoteDefinitions],
    ["mdmark_take_annotation_definitions", takeAnnotationDefinitions],
    // 見出しの ID を使用する記法と、定義の取り出しの後に配置する
    ["mdmark_drop_heading_ids", dropHeadingIds],
    ["mdmark_collect_warnings", collectWarningsRule],
  ];
  for (const [name, rule] of rules) {
    parser.core.ruler.push(name, rule);
  }
  useFootnotes(parser);
  useAnnotations(parser);
  useHighlight(parser);
  // マーカーのトークンは、残っていても何も出さない
  parser.renderer.rules[MARK_TOKEN] = () => "";
  // 取り消し線: markdown-it の `<s>` を GitHub と同じ `<del>` にする
  // 取り消し線: markdown-it の `<s>` を GitHub と同じ `<del>` にする
  parser.renderer.rules["s_open"] = () => "<del>";
  parser.renderer.rules["s_close"] = () => "</del>";
  // 1 つの改行: 出力の際に決め、`softbreak` を読み取りに使用する記法を変えない
  parser.renderer.rules["softbreak"] = (...args) => {
    const [tokens, index, , env] = args;
    const { breaks } = renderEnvOf(env);
    return breaks === true && isBreakPosition({ tokens, index })
      ? "<br />\n"
      : "\n";
  };
  // コードブロック: `pre` にスクリーンリーダー向けの名前と tabindex を付ける
  const renderFence = parser.renderer.rules["fence"];
  parser.renderer.rules["fence"] = (...args) => {
    const [tokens, index] = args;
    const language = tokens[index]?.info.trim().split(/\s+/)[0] ?? "";
    const label = language ? `コード: ${language}` : "コード";
    const html = renderFence?.(...args) ?? "";
    const line = tokens[index]?.map?.[0];
    const sourceLine =
      line === undefined ? "" : ` data-source-line="${String(line)}"`;
    return html.replace(
      "<pre>",
      `<pre tabindex="0" aria-label="${escapeHtml(label)}"${sourceLine}>`,
    );
  };
  return parser;
};
