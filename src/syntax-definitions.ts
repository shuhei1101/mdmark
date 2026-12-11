import codeSchema from "../schemas/marks/code.schema.json" with {
  type: "json",
};
import compareSchema from "../schemas/marks/compare.schema.json" with {
  type: "json",
};
import detailsSchema from "../schemas/marks/details.schema.json" with {
  type: "json",
};
import featuresSchema from "../schemas/marks/features.schema.json" with {
  type: "json",
};
import figSchema from "../schemas/marks/fig.schema.json" with { type: "json" };
import gallerySchema from "../schemas/marks/gallery.schema.json" with {
  type: "json",
};
import glossarySchema from "../schemas/marks/glossary.schema.json" with {
  type: "json",
};
import includeSchema from "../schemas/marks/include.schema.json" with {
  type: "json",
};
import pageSchema from "../schemas/marks/page.schema.json" with {
  type: "json",
};
import rowDetailSchema from "../schemas/marks/row-detail.schema.json" with {
  type: "json",
};
import sectionSchema from "../schemas/marks/section.schema.json" with {
  type: "json",
};
import stepsSchema from "../schemas/marks/steps.schema.json" with {
  type: "json",
};
import tableSchema from "../schemas/marks/table.schema.json" with {
  type: "json",
};
import tabsSchema from "../schemas/marks/tabs.schema.json" with {
  type: "json",
};
import treeSchema from "../schemas/marks/tree.schema.json" with {
  type: "json",
};
import viewSchema from "../schemas/marks/view.schema.json" with {
  type: "json",
};
import wideSchema from "../schemas/marks/wide.schema.json" with {
  type: "json",
};

/** 機能 1 つの既定と説明 */
export type FeatureDefinition = {
  /** 設定・文書で指定しないときのオン・オフ */
  default: boolean;
  /** 設定の JSON Schema の `features.properties.{機能}.description` に書き出す説明 */
  description: string;
};

/** 機能の名前から機能の定義を参照する表。機能を作るときに行を追加する */
export const FEATURE_DEFINITIONS = {
  print: {
    default: true,
    description:
      "印刷の前に閉じた折り畳みと、タブ・閉じたセクション・行の詳細を開き、印刷の後に戻す。",
  },
  table: {
    default: true,
    description:
      "表のマーカーと、マーカーで囲まない表に、種類ごとの並べ替え・ピン止め・絞り込みと開閉を付ける。オフのときは表のマーカーを取り除いて普通の表を描く。",
  },
  callout: {
    default: true,
    description:
      "1 行目が `[!NOTE]` などの引用を、種類ごとのタイトル・色・アイコンを持つ枠にする。オフのときは引用のまま描く。",
  },
  tabs: {
    default: true,
    description:
      "`<!-- tabs -->` の範囲を見出しで区切ったタブにする。オフのときは範囲の中身をそのまま描く。",
  },
  steps: {
    default: true,
    description:
      "`<!-- steps -->` の範囲の番号付きリストを手順にする。オフのときは番号付きリストのまま描く。",
  },
  tree: {
    default: true,
    description:
      "言語 `tree` のコードブロックをフォルダとファイルのツリーにする。オフのときはコードブロックのまま描く。",
  },
  badge: {
    default: true,
    description:
      "頭に `badge:` を付けた行内のコードを札にする。オフのときは行内のコードのまま描く。",
  },
  footnotes: {
    default: true,
    description:
      "`[^ラベル]`・`[^ラベル]: 中身`・`^[中身]` を、本文の番号とツールチップと末尾の脚注の一覧にする。オフのときは記載した文字のまま描く。",
  },
  annotations: {
    default: true,
    description:
      "行頭の `※[ID]: 本文` で定義した注記を、本文・表のセルの `※[ID]` と map の補足の `notes.{ID}.annotations` から参照し、`※` と番号のマーカー・ツールチップ・末尾の注記の一覧にする。オフのときは記載した文字のまま描く。",
  },
  code: {
    default: true,
    description:
      "コードブロックに、直前の `<!-- code: -->` のタイトル・行番号・行の強調と、行末のコードの行のマーカー（`[!code ++]`・`[!code --]`・`[!code highlight]`）を適用する。オフのときはタイトル・行番号・行の強調を付けず、コードの行のマーカーは記載した文字のまま描く。",
  },
  syntax: {
    default: true,
    description:
      "情報文字列の言語が色分けの対応表にあるコードブロックを、描いた後に言語に応じて色分けする。オフのときは色分けのライブラリを読み込まず、コードブロックを色分けせずに描く。",
  },
  toc: {
    default: true,
    description:
      "`<!-- toc -->` の場所に h2〜h3 の目次を配置する。オフのときはマーカーを取り除く。",
  },
  anchors: {
    default: true,
    description:
      "見出しに、見出しの ID へのリンクを付ける。オフのときもリンクを付けないだけで、見出しの ID は付ける。",
  },
  sections: {
    default: true,
    description:
      "h1〜h4 のセクションを見出しから開閉できるようにする。オフのときはセクションを囲まず、`section` のマーカーを取り除く。",
  },
  "row-details": {
    default: true,
    description:
      "`<!-- row-detail -->` の範囲を表の行の下に開閉して出す。オフのときは範囲の中身を表の後の本文として描く。",
  },
  figures: {
    default: true,
    description:
      "`<!-- fig -->` の直後の図と表に番号を付け、`#fig-ID` へのリンクの文字を番号にする。オフのときはマーカーを取り除き、リンクの文字を変えない。",
  },
  diagrams: {
    default: true,
    description:
      "`<!-- chart -->`・`<!-- param -->` の範囲の部品の定義からグラフと操作できる部品を描く。オフのときはマーカーを取り除き、定義を JSON のコードブロックのまま描く。",
  },
  "diagram-resize": {
    default: true,
    description:
      "図の部品の表示する枠の右下に、高さを変えるリサイズハンドルを配置する。オフのときは配置せず、表示する枠は定義から決まる高さのままにする。",
  },
  glossary: {
    default: true,
    description:
      "索引の `terms` と用語集の表の用語に下線と意味のツールチップを付け、`<!-- glossary -->` の表を用語集に入れる。オフのときはマーカーを取り除き、表を普通の表として描く。",
  },
  backlinks: {
    default: true,
    description:
      "文書の末尾に関連文書（被参照）の一覧を配置し、索引の文書の `aliases` に一致した単語のツールチップに関連文書を出す。オフの文書は参照の表で参照元にも参照先にもならない。",
  },
  html: {
    default: true,
    description:
      "`<!-- html -->` の範囲の `html` のコードブロックの中身を HTML として描き、中の図の部品の custom element を図にする。オフのときはマーカーを取り除き、コードブロックのまま描く。",
  },
  hints: {
    default: true,
    description:
      "埋め込んだ HTML の `data-hint`、図のノードの `hint`・`io`、線の `tip` のツールチップを出す。オフのときはマーカーとツールチップの中身を出さず、線のラベルとノードの名前は出す。",
  },
  mermaid: {
    default: true,
    description:
      "言語 `mermaid` のコードブロックを図にする。オフのときはコードブロックのまま描き、mermaid を読み込まない。文書の `<!-- features: -mermaid -->` がその文書だけ上書きする。",
  },
  views: {
    default: true,
    description:
      "`<!-- view -->` の範囲の表を、ボード表示と表形式を切り替えるビューにする。オフのときはマーカーを取り除き、表のまま描く。",
  },
  comments: {
    default: false,
    description:
      "読者が本文の選んだ箇所にコメントを付けられるようにする。利用側が `mount` にコメントの読み込みと保存の関数（`commentStore`）を指定したときだけ有効になる。コメントは利用側の保存先が要り、使用しない文書で文字を選ぶたびにボタンを出さないため、既定をオフにする。",
  },
  "html-scripts": {
    default: false,
    description:
      "`<!-- html -->` の範囲の `css`・`ts`・`js` を描いた HTML に適用する。オフのときは範囲の `html` だけを描き、`css`・`ts`・`js` をコードのまま描く。文書の `<!-- features: +html-scripts -->` がその文書だけ上書きする。",
  },
  "side-toc": {
    default: true,
    description:
      "描いた文書の右側に h1〜h3 の目次を配置する。見出しが無い文書には配置しない。文書の `<!-- features: +機能 -機能 -->` でその文書だけオン・オフできる。",
  },
  "back-to-top": {
    default: true,
    description:
      "描いた文書をスクロールする場所の高さ分スクロールすると、スクロールする場所の右下に先頭へ戻るボタンを出す。文書の `<!-- features: +機能 -機能 -->` でその文書だけオン・オフできる。",
  },
  "markdown-buttons": {
    default: true,
    description:
      "右側の目次の頭に、描いている文書を純粋な Markdown（GFM と Mermaid）にしてコピーするボタンと、ファイルに保存するボタンを配置する。右側の目次の機能がオフのとき・見出しが無い文書には配置しない。文書の `<!-- features: +機能 -機能 -->` でその文書だけオン・オフできる。",
  },
  "text-color": {
    default: true,
    description:
      "`[文字]{color=色}` の文字に名前の色を付ける。オフのときは記載した文字のまま描く。",
  },
  images: {
    default: true,
    description:
      "画像の後ろの `{…}` の属性を当て、画像だけの段落を図にし、`#only-dark`・`#only-light` の画像を配色に合わせて出す。オフのときは `{…}` を記載した文字のまま描く。",
  },
  gallery: {
    default: true,
    description:
      "`<!-- gallery -->` の範囲の画像を格子に並べる。オフのときはマーカーを取り除き、画像を並べない。",
  },
  lightbox: {
    default: true,
    description:
      "画像を押すと拡大して開く。オフのときは画像を押しても拡大しない。",
  },
  media: {
    default: true,
    description:
      "動画・音声の拡張子の画像を再生バー付きの動画と音声にする。オフのときは画像として描く。",
  },
  "media-resize": {
    default: true,
    description:
      "再生バーを持つ動画の右下の角に、縦横の比を保って大きさを変えるリサイズハンドルを配置する。オフのときは配置せず、動画は記載した幅のままにする。",
  },
  gif: {
    default: true,
    description:
      "GIF に止める・再生するボタンを付ける。オフのときはボタンを付けない。",
  },
  cards: {
    default: true,
    description:
      "リンク 1 つだけの段落をリンクと添付のカードにする。オフのときはリンクのまま描く。",
  },
  icon: {
    default: true,
    description:
      "頭に `icon:` を付けた行内のコードを Lucide のアイコンにし、配布物にまとめていない名前は使用する文書でだけ jsDelivr から読み込む。オフのときは行内のコードのまま描く。",
  },
  columns: {
    default: true,
    description:
      "`<!-- columns -->` の範囲を `<!-- column -->` で区切った中身を 2〜3 列に横に並べる。オフのときはマーカーを取り除き、中身を順に描く。",
  },
  highlight: {
    default: true,
    description:
      "`==文字==` を蛍光ペンのマーカーにし、直後の `{color=色}` でその色にする。オフのときは記載した文字のまま描く。",
  },
  kbd: {
    default: true,
    description:
      "頭に `kbd:` を付けた行内のコードを、`+` で区切ったキーの外観にする。オフのときは行内のコードのまま描く。",
  },
  details: {
    default: true,
    description:
      '`<!-- details: {"title": "タイトル"} -->` の範囲を、タイトルから開閉する折りたたみにする。オフのときはマーカーを取り除き、中身を順に描く。',
  },
  pagebreak: {
    default: true,
    description:
      "`<!-- pagebreak -->` の場所で、印刷のときに改ページする。オフのときはマーカーを取り除く。",
  },
  include: {
    default: true,
    description:
      '`<!-- include: {"path": "パス"} -->` の場所に、利用側が指定した取り込む文書の全体・見出しの中・行の範囲を描く。オフのときはマーカーを取り除き、取り込まない。',
  },
  wide: {
    default: true,
    description:
      "`<!-- wide -->` の範囲を本文の幅を越えて広げ、範囲の上のボタンで本文の幅と切り替える。オフのときはマーカーを取り除き、本文の幅で描く。",
  },
  csv: {
    default: true,
    description:
      "言語 `csv` のコードブロックを表にし、表の右端のボタンで元の CSV と切り替える。オフのときはコードブロックのまま描く。",
  },
  "card-grid": {
    default: true,
    description:
      "`<!-- cards -->` のマーカーで囲んだリストをカードの格子にする。オフのときはリストのまま描く。",
  },
  frontmatter: {
    default: false,
    description:
      "文書の先頭の YAML のフロントマターを、本文の先頭の閉じた折りたたみに言語 yaml のコードブロックで出す。オフのときもフロントマターは本文から除外する。",
  },
  map: {
    default: true,
    description:
      "`<!-- map -->` の範囲の Mermaid と補足を、入れ子のグループを自動で配置した図にする。オフのときは範囲のマーカーと補足を取り除き、Mermaid のブロックを mermaid のコードブロックとして描く。文書の `<!-- features: -map -->` がその文書だけ上書きする。",
  },
  compare: {
    default: true,
    description:
      "`<!-- compare -->` の範囲を見出しで区切った 2 つの文にし、タブ・横並び・インラインの見せ方で比べる。オフのときは範囲の中身をそのまま描く。",
  },
} as const satisfies Record<string, FeatureDefinition>;

/** 機能の名前 */
export type FeatureName = keyof typeof FEATURE_DEFINITIONS;

/** 記法・機能・ページのマーカー 1 つの機能・引数のスキーマ・今の書き方の例・拡張で上書きできるか・引数の既定 */
export type MarkDefinition = {
  /** そのマーカーの記法の機能の名前。`features`・`page` のマーカーは `null` */
  feature: FeatureName | null;
  /** 引数の JSON Schema。引数を検証しないマーカーは持たない */
  schema?: object;
  /** 今の書き方の記載の警告に添える JSON のオブジェクトの例。持たないマーカーは `<!-- {名前} -->` を例にする */
  example?: string;
  /** 同じ名前の拡張・設定の `libraries` で上書きできるか */
  overridable: boolean;
  /** 引数を省いたときの値（最上位のキーの固定の値だけ） */
  defaults: Readonly<Record<string, unknown>>;
};

/** マーカーの名前からマーカーの定義を参照する表。記法を作るときに行を追加する */
export const MARK_DEFINITIONS = {
  table: {
    feature: "table",
    schema: tableSchema,
    example: '<!-- table: {"kind": "data"} -->',
    overridable: false,
    defaults: {},
  },
  tabs: {
    feature: "tabs",
    schema: tabsSchema,
    example: '<!-- tabs: {"group": "os"} -->',
    overridable: false,
    defaults: { wrap: false },
  },
  steps: {
    feature: "steps",
    schema: stepsSchema,
    example: '<!-- steps: {"collapse": {"open": true}} -->',
    overridable: false,
    defaults: {},
  },
  tree: {
    feature: "tree",
    schema: treeSchema,
    example: '<!-- tree: {"depth": 2} -->',
    overridable: false,
    defaults: { depth: "all", wrap: false },
  },
  section: {
    feature: "sections",
    schema: sectionSchema,
    example: '<!-- section: {"open": false} -->',
    overridable: false,
    defaults: { open: true },
  },
  "row-detail": {
    feature: "row-details",
    schema: rowDetailSchema,
    example: '<!-- row-detail: {"at": 1} -->',
    overridable: false,
    defaults: {},
  },
  fig: {
    feature: "figures",
    schema: figSchema,
    example: '<!-- fig: {"id": "flow"} -->',
    overridable: false,
    defaults: {},
  },
  toc: { feature: "toc", overridable: false, defaults: {} },
  glossary: {
    feature: "glossary",
    schema: glossarySchema,
    example:
      '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}} -->',
    overridable: false,
    defaults: {},
  },
  view: {
    feature: "views",
    schema: viewSchema,
    example: '<!-- view: {"board": {"group": {"column": "状態"}}} -->',
    overridable: false,
    defaults: {},
  },
  flow: { feature: "diagrams", overridable: true, defaults: {} },
  sequence: { feature: "diagrams", overridable: true, defaults: {} },
  chart: { feature: "diagrams", overridable: true, defaults: {} },
  param: { feature: "diagrams", overridable: true, defaults: {} },
  er: { feature: "diagrams", overridable: true, defaults: {} },
  html: { feature: "html", overridable: false, defaults: {} },
  code: {
    feature: "code",
    schema: codeSchema,
    example: '<!-- code: {"title": "app.ts"} -->',
    overridable: false,
    defaults: { wrap: false, tree_warning: true, raw: false },
  },
  gallery: {
    feature: "gallery",
    schema: gallerySchema,
    example: '<!-- gallery: {"columns": 3} -->',
    overridable: false,
    defaults: { columns: 2 },
  },
  columns: { feature: "columns", overridable: false, defaults: {} },
  column: { feature: "columns", overridable: false, defaults: {} },
  details: {
    feature: "details",
    schema: detailsSchema,
    example: '<!-- details: {"title": "補足"} -->',
    overridable: false,
    defaults: { title: "詳細", open: false },
  },
  pagebreak: { feature: "pagebreak", overridable: false, defaults: {} },
  include: {
    feature: "include",
    schema: includeSchema,
    example: '<!-- include: {"path": "a.md"} -->',
    overridable: false,
    defaults: {},
  },
  wide: {
    feature: "wide",
    schema: wideSchema,
    example: '<!-- wide: {"open": false} -->',
    overridable: false,
    defaults: { open: true },
  },
  cards: { feature: "card-grid", overridable: false, defaults: {} },
  map: { feature: "map", overridable: false, defaults: { arrange: "tidy" } },
  "map-data": { feature: "map", overridable: false, defaults: {} },
  compare: {
    feature: "compare",
    schema: compareSchema,
    example: '<!-- compare: {"mode": "side-by-side"} -->',
    overridable: false,
    defaults: {},
  },
  features: {
    feature: null,
    schema: featuresSchema,
    example: '<!-- features: {"toc": false} -->',
    overridable: false,
    defaults: {},
  },
  page: {
    feature: null,
    schema: pageSchema,
    example: '<!-- page: {"scheme": "dark"} -->',
    overridable: false,
    defaults: {},
  },
} as const satisfies Record<string, MarkDefinition>;

/** マーカーの名前 */
export type MarkName = keyof typeof MARK_DEFINITIONS;

/** マーカーの定義の行（型を `MarkDefinition` に広げる） */
const markEntries = (): [string, MarkDefinition][] =>
  Object.entries(MARK_DEFINITIONS);

/** 機能の名前から既定を参照する表を作る */
export const featureDefaults = (): Record<string, boolean> =>
  Object.fromEntries(
    Object.entries(FEATURE_DEFINITIONS).map(([name, definition]) => [
      name,
      definition.default,
    ]),
  );

/** 記法のマーカーの名前から機能の名前を参照する表を作る */
export const syntaxMarkFeatures = (): Record<string, string> =>
  Object.fromEntries(
    markEntries().flatMap(([name, definition]) =>
      definition.feature === null ? [] : [[name, definition.feature]],
    ),
  );

/** マーカーの名前から今の書き方の例を参照する表を作る */
export const legacyExamples = (): Record<string, string> =>
  Object.fromEntries(
    markEntries().flatMap(([name, definition]) =>
      definition.example === undefined ? [] : [[name, definition.example]],
    ),
  );

/** 拡張に使用できないマーカーの名前の集合を作る */
export const reservedDirectives = (): ReadonlySet<string> =>
  new Set(
    markEntries()
      .filter(([, definition]) => !definition.overridable)
      .map(([name]) => name),
  );

/** 同じ名前の拡張・設定の `libraries` で上書きできるマーカーの名前の集合を作る */
export const overridableMarks = (): ReadonlySet<string> =>
  new Set(
    markEntries()
      .filter(([, definition]) => definition.overridable)
      .map(([name]) => name),
  );

/** マーカーの引数の既定 */
export const markDefaults = <Name extends MarkName>(
  name: Name,
): (typeof MARK_DEFINITIONS)[Name]["defaults"] &
  Readonly<Record<string, unknown>> => MARK_DEFINITIONS[name].defaults;
