import { DEFAULT_PORT } from "../src/plugin/port.ts";
import { DOCUMENT_STATE_LIMIT } from "../src/shared/document-state.logic.ts";

/** 全ての種類のセクションが持つ項目 */
type SectionBase = {
  /** `##` の見出し */
  heading: string;
  /** 一覧の表の 2 列目に出す呼び出し・コマンド・キー */
  label: string;
  /** 一覧の表の 3 列目に出す 1 文 */
  summary: string;
  /** 元にする設計書の ID */
  source: string;
  /** 設計書の `lead` の代わりに掲載する、見出しに固有の説明文 */
  intro?: string;
  /** セクションの末尾にリンクを出す使用方法のページ（`docs/guide/` からの相対パス。`#` で見出しを指せる） */
  guides?: readonly string[];
};

/** 原本を指す上限。非機能要件の要件か、実装の定数の値を指定する */
export type ReferenceLimit = {
  /** ページに出す名前 */
  name: string;
} & (
  | {
      /** 非機能要件の設計書の ID */
      source: string;
      /** 要件の ID */
      key: string;
    }
  | {
      /** 実装の定数の値 */
      value: string;
    }
);

/** 続けてキーの表を出すデータの設計書 */
type SectionData = { heading: string; source: string };

/** インターフェース定義 1 つを元にするセクション */
export type InterfaceSection = SectionBase & {
  kind: "interface";
  /** 小見出しの組 */
  style: "call" | "cli" | "command";
  /** 「使用方法」に出すコマンドか操作 */
  usage?: string;
  // 掲載する項目ではなく掲載しない項目を記載し、制約を追加した際に定義の修正が漏れてもページから欠けないようにする
  // 掲載する制約が参照する制約は、掲載する
  /** 掲載しない制約の `item` */
  omitConstraints?: readonly string[];
  /** 掲載しない副作用・重ねて呼んだ場合の扱い */
  omitEffects?: readonly ("side_effects" | "exclusivity")[];
  data?: readonly SectionData[];
  /** 原本の値を掲載する上限 */
  limits?: readonly ReferenceLimit[];
  /** 同じページのほかの見出しに任せる項目 */
  sameAs?: {
    heading: string;
    parts: readonly ("request" | "response" | "exceptions" | "constraints")[];
  };
};

/** 設定の設計書のキーを元にするセクション */
export type SettingsSection = SectionBase & {
  kind: "settings";
  /** 掲載する設定のキー（掲載する順） */
  keys: readonly string[];
  /** キーごとの属性の表にするか、全てのキーを 1 つの表にするか */
  layout: "each" | "table";
  data?: readonly SectionData[];
  /** 表の後ろに掲載する、インターフェース定義の制約の `item` */
  constraints?: readonly { source: string; items: readonly string[] }[];
  /** 表の後ろに掲載する、設定の設計書の最上位の補足の名前 */
  documentNotes?: readonly string[];
  /** 設定ファイルに原本が無いキー（環境変数など）と、値の要約を掲載するキーの既定値 */
  defaults?: Readonly<Record<string, string>>;
};

/** CSS 変数の一覧の設計書を元にするセクション */
export type CssVariableSection = SectionBase & { kind: "css_variables" };

/** インターフェース定義の一部の制約のみを元にするセクション */
export type ConstraintSection = SectionBase & {
  kind: "constraints";
  /** 掲載する制約の `item` */
  items: readonly string[];
};

export type ReferenceSection =
  | InterfaceSection
  | SettingsSection
  | CssVariableSection
  | ConstraintSection;

/** 生成するページ 1 つの定義 */
export type ReferencePage = {
  /** リポジトリの直下からのページのパス */
  path: string;
  /** ページの見出し */
  title: string;
  /** 一覧の前に配置する文 */
  lead: string;
  /** 一覧の表の 2 列目の名前 */
  labelHeading: string;
  sections: readonly ReferenceSection[];
};

/** リファレンスに掲載しないと決定した設計書と設定のキーから、掲載しない理由を参照する表 */
export type UnpublishedSources = {
  /** インターフェース定義の ID から理由 */
  interfaces: Readonly<Record<string, string>>;
  /** `{設計書の ID}#{キー}`（全てのキーは `{設計書の ID}#*`）から理由 */
  settings: Readonly<Record<string, string>>;
};

/** 画面を描く mod の設定のキー */
const MDMARK_STYLE_KEYS = [
  "MDMARK_STYLE_CONFIG",
  "global.enabled",
  "global.targets",
  "global.parts.table",
  "global.parts.heading",
  "global.parts.callout",
  "global.parts.code",
  "global.parts.fold",
  "global.parts.terms",
  "global.parts.hover_card",
  "global.parts.footnote",
  "global.glossary",
  "global.inject_marker_guide",
  "projects[].match",
  "projects[].{global と同じキー}",
  "global.parts.row_detail",
  "global.parts.steps",
  "global.parts.tree",
  "global.parts.inline",
  "global.parts.stack",
  "global.parts.figure",
];

const MDMARK_STYLE_INTRO = `mod のプラグイン mdmark-style だけが読み込む \`~/.config/mdmark-style/settings.yaml\`（\`XDG_CONFIG_HOME\` があればその下）に記載する。
別の場所に配置するときは、\`~/.claude/settings.json\` の \`env\` に \`MDMARK_STYLE_CONFIG\` でパスを記載する。
最上位に \`global\` と \`projects\` を配置し、\`projects[].match\`（絶対パスかフォルダ名）が起動したプロジェクトに該当した要素を \`global\` に重ねる。
手順は [画面を共通スタイルで描く](./ClaudeCodeで使用する/画面を共通スタイルで描く.md)。`;

/** VS Code の設定のキー */
const VSCODE_SETTING_KEYS = [
  "mdmark.version",
  "mdmark.configPath",
  "mdmark.preview.liveUpdate",
  "mdmark.preview.updateDelayMs",
  "mdmark.preview.scrollPreviewWithEditor",
  "mdmark.preview.scrollEditorWithPreview",
  "mdmark.preview.theme",
  "mdmark.export.outputDir",
  "mdmark.colorTheme",
  "mdmark.timeouts.responseSec",
  "mdmark.timeouts.versionCheckSec",
  "mdmark.timeouts.printSec",
];

/** VS Code 拡張機能が設定ファイルから読み込むキー */
const VSCODE_CONFIG_KEYS = [
  "features",
  "libraries",
  "side-toc",
  "labels",
  "colorTheme",
  "colorScheme",
  "assets.root",
  "html-scripts.url",
  "mermaid",
  "aliases",
  "table",
  "tooltips",
  "syntax.url",
  "map",
  "code",
  "media",
  "theme",
  "extensions",
  "timeouts",
];

/** 「文書を描く」に掲載しない制約。記法・図・画面の部品ごとの操作は『記法』と使用方法のページが持つ */
const MOUNT_OMITTED = [
  "外部ライブラリのマーカーの場所",
  "タブの操作",
  "印刷で記法を開く",
  "用語と文書の別名の下線",
  "ツールチップの操作",
  "関連文書と被参照の一覧",
  "索引の値の出し方",
  "図の全画面",
  "図のツールチップ",
  "map の図の注記の区分",
  "操作できる部品の操作",
  "埋め込んだ HTML の操作",
  "ヒントの操作",
  "埋め込んだ HTML の差分",
  "ミニマップ",
  "ビューのマーカー",
  "余白のマーカー",
  "狭い幅の余白の列",
  "余白のマーカーから移る",
  "余白のマーカーの再配置",
  "多数のコメントのマーカーを付ける時間",
  "やめた言い方のマーカー",
  "色分けの対象",
  "色分けの当て方",
  "色分けを読み込めないとき",
  "コードの折りたたみ",
  "インデントの縦線",
  "URL の ID でタブの中へ移る",
  "右側の目次",
  "右側の目次の出し方",
  "狭い幅の右側の目次",
  "今いるセクション",
  "右側の目次の変更のマーカー",
  "右側の目次から移る",
  "すべて展開・すべて折りたたむ",
  "入れ子をまとめて開閉",
  "エイリアスの照合",
  "エイリアスのツールチップ",
  "コマンドのコピー",
  "カードの格子",
  "対応する差分の出し方",
  "色を適用したブロックの要素",
  "ファイルツリーの開閉とコピー",
  "色のプリセット",
  "ライトボックス",
  "ライトボックスの拡大・縮小・移動",
  "GIF の止める・再生する",
  "印刷の画像と動画",
  "先頭へ戻るボタン",
  "脚注の操作",
  "右側の目次の重なりと留める位置",
  "変換のライブラリの読み込み",
  "列の並べ替え",
  "表の中の行内のコードの折り返し",
  "階層の表の操作",
  "YAML の見本の操作",
  "まとめていないアイコンの読み込み",
  "wide の幅の切り替え",
  "CSV の表と元の CSV の切り替え",
  "コードブロックとファイルツリーの折り返し",
  "ブロックの間隔",
  "mermaid の読み込み",
  "mermaid のノードのリンク",
  "mermaid を読み込めないとき",
  "フロントマター",
  "map の図",
  "map の強調",
  "map の操作の分け方",
  "map の印の引数",
  "map のグループの説明",
  "map のシーケンス図の説明のツールチップ",
  "map の閉じたグループのノードの数",
  "map の線の通り道",
  "map の線の端の辺",
  "map の構成図に無い再生の相手",
  "map の案内と再生の帯",
  "map の手順へのなめらかな移動",
  "map の ER 図",
  "map の状態遷移図",
  "map のクラス図",
  "map のアーキテクチャ図",
  "map の C4 図",
  "シーケンス図の参加者の行を留める",
  "範囲の外の map の図の設定の行と見た目を指定する行",
  "範囲の外の map の図に付く操作",
  "map のマインドマップ",
  "map の軸と格子の配置の図の補足",
  "map の section の開閉と中へ入る",
  "map のガントチャート",
  "map のタイムライン",
  "map の Git グラフ",
  "map のジャーニー",
  "map のブロック図",
  "map の時系列の図の再生",
  "記法が無くても付く操作",
  "Markdown のコピーとエクスポートのボタン",
  "フロントマターの色分け",
  "map の計画した変更",
  "map の図の書き出し",
  "map の図の外へはみ出すラベル",
  "map の一覧の表示",
  "map の記法の mermaid 準拠",
  "map の線の押せる範囲",
  "map の要素のドラッグとスクロール",
  "map の線の区間を動かした後の経路",
  "map の線の上の長い文字",
  "map の線のラベルの置き場所",
  "map の要素が入るグループ",
  "map のデータの印",
  "手順のバーの今の区切り",
  "列の幅",
  "1 列の幅の上限",
  "map の図をまとめて描く",
  "map の矢じりの無い線",
  "map の引用符で囲んだ名前",
  "map のグループの長いタイトル",
  "map の軸と格子の配置の図の長い文字",
  "map の長い文字の折り返し",
  "印刷の表の幅",
  "列の幅の計算",
  "印刷の表の表示",
  "表のメニューのボタンの場所の決め方",
  "map の名前の行数と高さ",
];

const CONFIG_PAGE: ReferencePage = {
  path: "docs/guide/設定.mark.md",
  title: "設定",
  labelHeading: "キー",
  lead: `設定のキーと既定の一覧

\`mdmark.config.yaml\` に書き込むキーの一覧。
mdmark はブラウザで YAML を読み込まない。
利用側のサーバーが \`mdmark.config.yaml\` を読み込んだオブジェクトを、\`mount\` と \`render\` の \`config\` に指定する（[文書を描く](./API.mark.md#文書を描く)）。
どのキーも省ける。
省いたキーには既定を適用する。
設定の構造は、リポジトリの JSON Schema \`schemas/mdmark.config.schema.json\` で決める。
この一覧にないキーを記載しても、mdmark は読み込まず、Schema のずれにもしない。
CLI・MCP のツール・VS Code 拡張機能は、端末の設定と上のフォルダの \`mdmark.config.yaml\` を重ねて読み込み、書き出しとプレビューに使用する（[設定を重ねて読み込む仕組み](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)）。
\`theme\`・\`extensions\`・\`build\`・\`check\`・\`aliases\`・\`assets\` は CLI・MCP のツール・VS Code 拡張機能が読み込み、\`mount\` と \`render\` は読み込まない。
\`version\` は \`mdmark upgrade\` だけが読み込む。`,
  sections: [
    {
      kind: "settings",
      layout: "each",
      heading: "機能の既定",
      guides: [
        "カスタマイズ/機能をオン・オフする.md",
        "コアコンセプト/文書を描く仕組み.md",
      ],
      label: "`features`",
      summary: "機能ごとのオン・オフの既定",
      source: "CFG-472-3",
      keys: ["features"],
      defaults: {
        features:
          "`comments`・`html-scripts`・`frontmatter` を除く全ての機能が `true`",
      },
    },
    {
      kind: "settings",
      layout: "each",
      heading: "印刷の機能",
      guides: ["カスタマイズ/印刷する.mark.md"],
      label: "`features.print`",
      summary:
        "印刷の前に閉じた折り畳みとタブ・閉じたセクション・行の詳細を開き、印刷の後に戻す",
      source: "CFG-472-3",
      keys: ["features.print"],
    },
    {
      kind: "settings",
      layout: "table",
      heading: "記法の機能",
      guides: ["書き方/記法.mark.md"],
      label: "`features.table` ほか",
      summary: "記法ごとのオン・オフ",
      source: "CFG-472-3",
      keys: [
        "features.table",
        "features.callout",
        "features.tabs",
        "features.steps",
        "features.compare",
        "features.tree",
        "features.badge",
        "features.footnotes",
        "features.annotations",
        "features.text-color",
        "features.code",
        "features.syntax",
        "features.toc",
        "features.side-toc",
        "features.back-to-top",
        "features.markdown-buttons",
        "features.anchors",
        "features.sections",
        "features.row-details",
        "features.figures",
        "features.diagrams",
        "features.diagram-resize",
        "features.html",
        "features.html-scripts",
        "features.mermaid",
        "features.map",
        "features.hints",
        "features.images",
        "features.gallery",
        "features.lightbox",
        "features.media",
        "features.media-resize",
        "features.gif",
        "features.cards",
        "features.card-grid",
        "features.icon",
        "features.kbd",
        "features.highlight",
        "features.columns",
        "features.details",
        "features.pagebreak",
        "features.include",
        "features.wide",
        "features.csv",
        "features.views",
      ],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "用語の機能",
      guides: ["記載する/索引と用語集を記載する.mark.md"],
      label: "`features.glossary`",
      summary: "用語のツールチップと用語集の表のオン・オフ",
      source: "CFG-472-3",
      keys: ["features.glossary"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "被参照の機能",
      guides: ["記載する/索引と用語集を記載する.mark.md"],
      label: "`features.backlinks`",
      summary: "被参照の一覧と文書の別名のオン・オフ",
      source: "CFG-472-3",
      keys: ["features.backlinks"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "コメントの機能",
      guides: ["記載する/ビューとコメントを使用する.mark.md"],
      label: "`features.comments`",
      summary: "本文の選んだ箇所へのコメントのオン・オフ（既定はオフ）",
      source: "CFG-472-3",
      keys: ["features.comments"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "フロントマターの表示の機能",
      guides: ["書き方/記法.mark.md#フロントマター"],
      label: "`features.frontmatter`",
      summary:
        "文書の先頭のフロントマターを本文の先頭の折りたたみに出すかのオン・オフ（既定はオフ）",
      source: "CFG-472-3",
      keys: ["features.frontmatter"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "外部ライブラリの対応表",
      label: "`libraries`",
      summary: "マーカーの名前から外部ライブラリのモジュールの URL を参照する",
      source: "CFG-472-3",
      keys: ["libraries"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "色分けのライブラリの読み込み先",
      label: "`syntax.url`",
      summary:
        "コードブロックの色分けに使用するライブラリ（highlight.js）の `es/` フォルダの URL",
      source: "CFG-472-3",
      keys: ["syntax.url"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "範囲のスクリプトの変換のライブラリの読み込み先",
      label: "`html-scripts.url`",
      summary:
        "埋め込んだ HTML の範囲の `ts`・`js` を変換するライブラリ（@babel/standalone）の URL",
      source: "CFG-472-3",
      keys: ["html-scripts.url"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "mermaid の設定",
      guides: ["図を描く/mermaidの図を描く.md"],
      label: "`mermaid`",
      summary:
        "mermaid のコードブロックを図にするライブラリの URL・図のテーマ・テーマの変数の上書き",
      source: "CFG-472-3",
      keys: ["mermaid.url", "mermaid.theme", "mermaid.themeVariables"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "map の設定",
      guides: ["書き方/記法.mark.md#map"],
      label: "`map`",
      summary:
        "map の図の、名前の長いノードの広げ方・状態をクエリ文字列に保つか・ノードの種類・線の種類",
      source: "CFG-472-3",
      keys: [
        "map.node_fit",
        "map.url_state",
        "map.kinds",
        "map.lines",
        "map.packets",
      ],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "ツールチップを出す場所",
      label: "`tooltips.placement`",
      summary:
        "本文の用語・文書の別名・脚注のツールチップを、持ち主の上と下のどちらに先に出すか",
      source: "CFG-472-3",
      keys: ["tooltips.placement"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "図のツールチップを出す場所",
      label: "`tooltips.diagramPlacement`",
      summary:
        "図・ヒント・グラフの項目のツールチップを、持ち主の上と下のどちらに先に出すか",
      source: "CFG-472-3",
      keys: ["tooltips.diagramPlacement"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "右側の目次の出し方",
      guides: ["書き方/記法.mark.md#右側の目次"],
      label: "`side-toc.mode`",
      summary:
        "右側の目次を、右端の線で出すか、ボタンで開閉するサイドバーで出すか",
      source: "CFG-472-3",
      keys: ["side-toc.mode"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "コードブロックとファイルツリーの既定の折り返し",
      label: "`code.wrap`",
      summary:
        "`wrap` のマーカーを持たないコードブロックとファイルツリーを、描いた直後に折り返すか（既定は折り返さない）",
      source: "CFG-472-3",
      keys: ["code.wrap"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "動画の既定の幅",
      label: "`media.width`",
      summary: "`{width=…}` を記載していない動画の幅（本文の幅に対する %）",
      source: "CFG-472-3",
      keys: ["media.width"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "動画と画像の高さの上限",
      label: "`media.max-height`",
      summary:
        "`{max-height=…}` を記載していない動画と画像の高さの上限（画面の高さに対する %）",
      source: "CFG-472-3",
      keys: ["media.max-height"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "表のピン止めの動き",
      guides: ["書き方/記法.mark.md#表"],
      label: "`table.pin`",
      summary: "表のピン止めで、押した列だけを留めるか、押した列までを留めるか",
      source: "CFG-472-3",
      keys: ["table.pin"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "はみ出す表の既定のピン止め",
      label: "`table.pin_default`",
      summary:
        "幅からはみ出す表を描いた直後に、行見出しの列（無ければ先頭の列）を留めるか（既定は留めない）",
      source: "CFG-472-3",
      keys: ["table.pin_default"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "長文の列の最小の幅",
      label: "`table.long_column_min`",
      summary: "表の長文の列を、これより狭く描かない幅（em）",
      source: "CFG-472-3",
      keys: ["table.long_column_min"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "1 列の幅の上限の割合",
      label: "`table.column_max_ratio`",
      summary: "はみ出す表の 1 列の幅の上限を決める、表の見える幅に掛ける割合",
      source: "CFG-472-3",
      keys: ["table.column_max_ratio"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "今の値をコピーするボタンの文言",
      guides: ["図を描く/操作できる部品を作る.md"],
      label: "`labels.paramCopy`",
      summary: "操作できる部品の今の値をコピーするボタンの文言",
      source: "CFG-472-3",
      keys: ["labels.paramCopy"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "索引の場所",
      guides: ["書き方/索引.mark.md"],
      label: "`index`",
      summary: "索引の YAML のパス",
      source: "CFG-472-3",
      keys: ["index"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "エイリアスの元の行",
      guides: [
        "記載する/索引と用語集を記載する.mark.md#設定の-aliases-で-yaml-からエイリアスを登録する",
      ],
      label: "`aliases`",
      summary: "プロジェクトの YAML の列からエイリアスを作る行の並び",
      source: "CFG-472-3",
      keys: ["aliases"],
      data: [{ heading: "行のキー", source: "DATA-472-6" }],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "選ぶテーマ",
      label: "`colorTheme`",
      summary: "描いた文書の配色を、mdmark に入れたテーマから選ぶ",
      source: "CFG-472-3",
      keys: ["colorTheme"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "配色の明暗",
      guides: ["書き方/記法.mark.md#ページの設定"],
      label: "`colorScheme`",
      summary:
        "描いた文書の配色を、明るい配色・ダーク・OS に合わせるのどれにするか",
      source: "CFG-472-3",
      keys: ["colorScheme"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "利用側の CSS",
      guides: [
        "書き出す/文書を書き出す.mark.md",
        "カスタマイズ/テーマを上書きする.md",
      ],
      label: "`theme`",
      summary:
        "書き出す HTML と VS Code のプレビューに適用する利用側の CSS のパス",
      source: "CFG-472-3",
      keys: ["theme"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "拡張のモジュール",
      guides: ["カスタマイズ/拡張を登録する.md"],
      label: "`extensions`",
      summary:
        "書き出す HTML と VS Code のプレビューで、描く前に登録する拡張のモジュールのパスの並び",
      source: "CFG-472-3",
      keys: ["extensions"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "まとめる設定",
      guides: ["書き出す/文書を1枚にまとめる.md"],
      label: "`build` ほか",
      summary: "`mdmark build` がまとめる文書と書き出す先",
      source: "CFG-472-3",
      keys: [
        "build",
        "build.include",
        "build.exclude",
        "build.glossary",
        "build.entry",
        "build.out",
      ],
      defaults: {
        "build.entry": "`include` の並びで最初に該当した文書",
      },
    },
    {
      kind: "settings",
      layout: "each",
      heading: "アセットのルート",
      label: "`assets.root`",
      summary:
        "文書のフォルダからの相対パスに無い画像・動画・音声・添付のファイルを探すフォルダ",
      source: "CFG-472-3",
      keys: ["assets", "assets.root"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "点検から除外する名前",
      guides: ["書き出す/点検する.mark.md"],
      label: "`check.ignore`",
      summary:
        "`mdmark check` が知らないマーカーとして通知しない HTML コメントの名前の並び",
      source: "CFG-472-3",
      keys: ["check.ignore"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "拡張子の提案",
      label: "`check.suggestMarkExtension`",
      summary:
        "`mdmark check` が、記法を含む純粋な `.md` に拡張子を `.mark.md` に変えるよう提案するか",
      source: "CFG-472-3",
      keys: ["check.suggestMarkExtension"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "map の id のリンク先の点検",
      guides: ["書き出す/点検する.mark.md"],
      label: "`check.map.idLinks.mode`",
      summary: "`mdmark check` が map の `id:` のリンク先をずれにするか",
      source: "CFG-472-3",
      keys: ["check.map.idLinks.mode"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "手元のバージョン",
      guides: ["導入/バージョンを上げる.md"],
      label: "`version`",
      summary: "設定・索引・文書が合わせてある mdmark のバージョン",
      source: "CFG-472-3",
      keys: ["version"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "モジュールの読み込みを待つ上限",
      guides: ["カスタマイズ/部品をJavaScriptから使用する.mark.md"],
      label: "`timeouts.moduleSec`",
      summary: "モジュール 1 つの読み込みを待つ上限の秒数",
      source: "CFG-472-3",
      keys: ["timeouts.moduleSec"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "コマンドの完了を待つ上限",
      label: "`timeouts.commandSec`",
      summary: "CLI が起動する子プロセス 1 つの完了を待つ上限の秒数",
      source: "CFG-472-3",
      keys: ["timeouts.commandSec"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "重ねて読み込むか",
      label: "`config.cascade`",
      summary: "端末の設定だけが持つ。上のフォルダの設定ファイルを全て重ねるか",
      source: "CFG-472-3",
      keys: ["config.cascade"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "書き出しに端末の設定を重ねるか",
      label: "`config.applyToExport`",
      summary: "端末の設定だけが持つ。書き出しで端末の設定を重ねるか",
      source: "CFG-472-3",
      keys: ["config.applyToExport"],
    },
    {
      kind: "settings",
      layout: "table",
      heading: "画面を描く mod の設定",
      label: "`settings.yaml`",
      summary:
        "Claude Code の画面を共通スタイルで描く mod（mdmark-style）の設定",
      source: "CFG-472-4",
      keys: MDMARK_STYLE_KEYS,
      defaults: {
        MDMARK_STYLE_CONFIG: `\`\${XDG_CONFIG_HOME:-~/.config}/mdmark-style/settings.yaml\``,
      },
      documentNotes: ["記載例"],
      intro: MDMARK_STYLE_INTRO,
    },
    {
      kind: "settings",
      layout: "each",
      heading: "常駐サーバーの起動の方法",
      guides: ["ClaudeCodeで使用する/セットアップする.mark.md"],
      label: "`serve.launcher`",
      summary:
        "端末の設定だけが持つ。`/mdmark:global-setup` が常駐サーバーを systemd --user の unit と tmux のセッションのどちらで起動するか",
      source: "CFG-472-3",
      keys: ["serve.launcher"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "常駐サーバーの unit の名前",
      label: "`serve.systemdUnit`",
      summary:
        "端末の設定だけが持つ。`/mdmark:global-setup` が常駐サーバーを起動する systemd --user の unit の名前",
      source: "CFG-472-3",
      keys: ["serve.systemdUnit"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "常駐サーバーの tmux のセッション名",
      label: "`serve.tmuxSession`",
      summary:
        "端末の設定だけが持つ。`/mdmark:global-setup` が常駐サーバーを起動する tmux のセッション名",
      source: "CFG-472-3",
      keys: ["serve.tmuxSession"],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "常駐サーバーの待ちの上限",
      guides: ["ClaudeCodeで使用する/MCPサーバーを起動する.mark.md"],
      label: "`serve.timeouts`",
      summary:
        "端末の設定のみが持つ。常駐サーバーの起動と確認で、それぞれの処理を待つ上限の秒数",
      source: "CFG-472-3",
      keys: [
        "serve.timeouts.startSec",
        "serve.timeouts.portReleaseSec",
        "serve.timeouts.connectSec",
        "serve.timeouts.commandSec",
        "serve.timeouts.responseSec",
      ],
    },
    {
      kind: "settings",
      layout: "each",
      heading: "端末の設定の場所",
      guides: ["ClaudeCodeで使用する/セットアップする.mark.md"],
      label: "環境変数 `MDMARK_CONFIG`",
      summary: "端末の設定のファイルのパス",
      source: "CFG-472-1",
      keys: ["MDMARK_CONFIG"],
      defaults: {
        MDMARK_CONFIG: `\`\${XDG_CONFIG_HOME:-~/.config}/mdmark/settings.yaml\``,
      },
    },
    {
      kind: "settings",
      layout: "each",
      heading: "MCP サーバーのポート",
      guides: ["ClaudeCodeで使用する/MCPサーバーを起動する.mark.md"],
      label: "環境変数 `MDMARK_PORT`",
      summary: "`mdmark serve` が待ち受けるポート。設定ファイルには記載しない",
      source: "CFG-472-1",
      keys: ["MDMARK_PORT"],
      defaults: { MDMARK_PORT: `\`${String(DEFAULT_PORT)}\`` },
    },
    {
      kind: "settings",
      layout: "each",
      heading: "状態の配置場所",
      label: "環境変数 `MDMARK_STATE_DIR`",
      summary: "常駐サーバーのログを書き込むフォルダ",
      source: "CFG-472-1",
      keys: ["MDMARK_STATE_DIR"],
      defaults: {
        MDMARK_STATE_DIR: `\`\${XDG_STATE_HOME:-~/.local/state}/mdmark\``,
      },
    },
  ],
};

const API_PAGE: ReferencePage = {
  path: "docs/guide/API.mark.md",
  title: "API",
  labelHeading: "呼び出し",
  lead: `公開関数と CSS 変数の一覧

どれも [配布物を読み込む](./導入/配布物を読み込む.md) で読み込んだページから使用する。`,
  sections: [
    {
      kind: "interface",
      style: "call",
      heading: "バージョンを返却する",
      label: "`version()`",
      summary: "読み込んだ配布物のバージョンを返却する",
      source: "IF-472-29",
    },
    {
      kind: "constraints",
      heading: "バージョンを CSS 変数で読み込む",
      label: "`--mdmark-version`",
      summary: "読み込んだ CSS のバージョンを持つ",
      source: "IF-472-29",
      items: ["CSS のバージョン"],
    },
    {
      kind: "interface",
      style: "call",
      heading: "文書を描く",
      guides: [
        "導入/文書を描く.md",
        "書き方/記法.mark.md",
        "記載する/索引と用語集を記載する.mark.md",
        "導入/差分を表示する.md",
        "コアコンセプト/差分を表示する仕組み.md",
        "記載する/ビューとコメントを使用する.mark.md",
      ],
      label: "`mount({ el, markdown, … })`",
      summary: "要素の中に Markdown を HTML として描く",
      source: "IF-472-35",
      omitEffects: ["side_effects"],
      omitConstraints: MOUNT_OMITTED,
      limits: [
        {
          name: "状態を保つ文書の数の上限",
          value: String(DOCUMENT_STATE_LIMIT),
        },
      ],
    },
    {
      kind: "constraints",
      heading: "差分の出し方を読み込む",
      label: "`diffModes`",
      summary: "`mount` の `diffMode` に指定できる差分の出し方の一覧を持つ",
      source: "IF-472-35",
      items: ["対応する差分の出し方"],
    },
    {
      kind: "interface",
      style: "call",
      heading: "文書を HTML 文字列にする",
      label: "`render({ markdown, … })`",
      summary: "画面を持たずに Markdown を HTML 文字列にする",
      source: "IF-472-34",
      omitConstraints: [
        "マーカーの扱い",
        "列の配置",
        "表のセルの列名",
        "表",
        "注意書き",
        "タブ",
        "ステップ・ファイルツリー・バッジ",
        "罫線のフォルダ構成のファイルツリー",
        "行の詳細",
        "図と表の番号",
        "廃止した図の範囲",
        "図の外観の決まり",
        "操作できる部品",
        "図の定義の誤り",
        "埋め込んだ HTML の中の図の部品",
        "表の行の ID とリンク",
        "ビューのマーカー",
        "コードブロックの色分け",
        "色の名前",
        "表の列と行の色",
        "バッジの色",
        "本文の文字の色",
        "画像の図とキャプション",
        "テーマごとの画像",
        "ギャラリー",
        "GIF",
        "新しい記法の要素と属性",
        "脚注",
        "注記",
        "列の並べ替えのマーカー",
        "階層の表",
        "YAML の見本",
        "範囲のスクリプトと CSS",
        "キー",
        "ルビ",
        "蛍光ペン",
        "段組み",
        "改ページ",
        "wide の範囲",
        "CSV の表",
        "カードの格子",
      ],
    },
    {
      kind: "interface",
      style: "call",
      heading: "書き出す文書を描く",
      label: "`renderForMount({ markdown, … })`",
      summary:
        "画面を持たずに文書を、`mount` の `rendered` と `pureMarkdown` に指定する描いた結果と純粋な Markdown にする",
      source: "IF-472-51",
    },
    {
      kind: "interface",
      style: "call",
      heading: "文書を純粋な Markdown にする",
      guides: ["書き出す/文書を書き出す.mark.md#markdown-に書き出す"],
      label: "`toPureMarkdown({ markdown, … })`",
      summary:
        "画面を持たずに mdmark の文書を、mdmark の無い表示で読み取れる純粋な Markdown（GFM と Mermaid）にする",
      source: "IF-472-48",
    },
    {
      kind: "interface",
      style: "call",
      heading: "参照の表を作る",
      label: "`collectReferences(input)`",
      summary:
        "索引と全ての文書の本文から、文書ごとの被参照と、用語集の表の用語をまとめた参照の表を返却する",
      source: "IF-472-31",
    },
    {
      kind: "interface",
      style: "call",
      heading: "本文の参照を取り出す",
      label: "`collectMatches(input)`",
      summary:
        "索引と文書の本文から、本文に出た用語・文書の別名の一致を、参照先と本文の位置つきで返却する",
      source: "IF-472-36",
    },
    {
      kind: "interface",
      style: "call",
      heading: "索引を点検する",
      label: "`checkIndex(input)`",
      summary: "索引と文書のずれの一覧を返却する",
      source: "IF-472-37",
    },
    {
      kind: "interface",
      style: "call",
      heading: "エイリアスを作る",
      guides: ["記載する/索引と用語集を記載する.mark.md"],
      label: "`buildAliases(input)`",
      summary:
        "設定の `aliases` の行と読み込んだ YAML から、エイリアスと使用できない行・レコードのずれを返却する",
      source: "IF-472-26",
    },
    {
      kind: "interface",
      style: "call",
      heading: "拡張を登録する",
      guides: ["カスタマイズ/拡張を登録する.md"],
      label: "`registerExtension(extension)`",
      summary:
        "利用側が自分のマーカーと、そのマーカーを描くモジュールの読み込み方を登録する",
      source: "IF-472-32",
    },
    {
      kind: "interface",
      style: "call",
      heading: "ビューを描く",
      guides: ["カスタマイズ/部品をJavaScriptから使用する.mark.md"],
      label: "`mountView({ el, columns, items, … })`",
      summary: "列名と項目の値から、要素の中にボード表示と表形式のビューを描く",
      source: "IF-472-30",
    },
    {
      kind: "interface",
      style: "call",
      heading: "表をカスタム要素で描く",
      guides: ["カスタマイズ/表をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-table>`",
      summary:
        "列の定義と行のデータから表を描き、行の押下・セルの編集・行の追加を要素のイベントで通知する",
      source: "IF-793-1",
      omitConstraints: ["多数の表を描く時間", "ページの操作の外観"],
      data: [{ heading: "プロパティの構造", source: "DATA-793-1" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "ビューをカスタム要素で描く",
      guides: ["カスタマイズ/部品をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-view>`",
      summary:
        "列名と項目からビューを描き、項目の押下を要素のイベントで通知する",
      source: "IF-797-1",
      data: [{ heading: "プロパティの構造", source: "DATA-797-1" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "コメントをカスタム要素で付ける",
      guides: ["カスタマイズ/部品をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-comments>`",
      summary:
        "囲んだ本文にコメントを付けられるようにし、コメントの操作を要素のイベントで通知する",
      source: "IF-797-2",
      data: [{ heading: "プロパティの構造", source: "DATA-797-2" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "コメントの一覧をカスタム要素で描く",
      guides: ["カスタマイズ/部品をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-comment-list>`",
      summary:
        "文書をまたいだコメントの一覧を描き、選んだコメントへの操作を要素のイベントで通知する",
      source: "IF-834-1",
      omitConstraints: ["契約"],
      data: [{ heading: "プロパティの構造", source: "DATA-834-1" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "グラフをカスタム要素で描く",
      guides: ["カスタマイズ/部品をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-graph>`",
      summary: "グラフの定義からグラフを描く",
      source: "IF-797-3",
      data: [{ heading: "プロパティの構造", source: "DATA-797-3" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "操作できる部品をカスタム要素で描く",
      guides: ["カスタマイズ/部品をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-param-graph>`",
      summary:
        "操作できる部品の定義から部品を描き、値の変更を要素のイベントで通知する",
      source: "IF-797-4",
      data: [{ heading: "プロパティの構造", source: "DATA-797-3" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "map の図をカスタム要素で描く",
      guides: ["カスタマイズ/部品をカスタム要素で使用する.mark.md"],
      label: "`<mdmark-map>`",
      summary:
        "Mermaid と補足から map の図を描き、ノードの押下を要素のイベントで通知する",
      source: "IF-797-5",
      data: [{ heading: "プロパティの構造", source: "DATA-797-4" }],
    },
    {
      kind: "interface",
      style: "call",
      heading: "コメントを付ける",
      guides: ["カスタマイズ/部品をJavaScriptから使用する.mark.md"],
      label: "`mountComments({ el, store, docId, … })`",
      summary: "利用側の要素の中の選んだ箇所に、コメントを付けられるようにする",
      source: "IF-472-27",
    },
    {
      kind: "interface",
      style: "call",
      heading: "部品のモジュールを指定する",
      guides: ["カスタマイズ/部品をJavaScriptから使用する.mark.md"],
      label: "`setPartModuleLoader({ name, loader })`",
      summary:
        "map・ビュー・コメントの部品と mermaid のモジュールを返却する関数を指定し、配布物の隣や `mermaid.url` から読み込まずにその関数で読み込ませる",
      source: "IF-655-1",
    },
    {
      kind: "interface",
      style: "call",
      heading: "待ちの上限の既定を指定する",
      guides: ["カスタマイズ/部品をJavaScriptから使用する.mark.md"],
      label: "`setDefaultTimeouts({ moduleSec })`",
      summary: "モジュールの読み込みを待つ上限の既定を、ページ全体に指定する",
      source: "IF-1142-1",
    },
    {
      kind: "css_variables",
      heading: "テーマの CSS 変数",
      guides: ["カスタマイズ/テーマを上書きする.md"],
      label: "`--mdmark-*`",
      summary: "外観の値を持つ変数。利用側が上書きする",
      source: "DATA-1000-1",
    },
  ],
};

const CLI_PAGE: ReferencePage = {
  path: "docs/guide/CLI.mark.md",
  title: "CLI",
  labelHeading: "コマンド",
  lead: `コマンド・引数・出力・終了コードの一覧

どのコマンドも \`npx github:shuhei1101/mdmark#v{バージョン} {コマンド}\` で呼ぶ。
\`{バージョン}\` は使用するバージョンの \`{MAJOR}.{MINOR}.{PATCH}\`。
develop の最新を使用するときは、\`v{バージョン}\` の代わりに \`develop\` を指定する（\`npx github:shuhei1101/mdmark#develop {コマンド}\`）。
npm のパッケージを取得してある場合は、\`npx --no -- mdmark {コマンド}\` でも呼べる（[\`npm install\` で取得する](./導入/配布物を読み込む.md#npm-install-で取得する)）。
CLI を含まないバージョンの npm のパッケージでは起動しないため、\`npx github:shuhei1101/mdmark#v{バージョン}\` で呼ぶ。
\`npx github:shuhei1101/mdmark#{参照} --version\` は、呼んだ CLI に埋めたバージョンを出す（develop のビルドは \`v{MAJOR}.{MINOR}.{PATCH}+develop.{短縮 SHA}\`）。
Node 24 以降で動く。
\`export\`・\`export-markdown\`・\`build\`・\`check\` は、端末の設定と、\`--config\` で指した設定ファイルか今のフォルダから上のフォルダの \`mdmark.config.yaml\` を重ねて読み込む（[設定を重ねて読み込む仕組み](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)）。
\`upgrade\` は、\`--config\` で指した設定ファイルか、今のフォルダから上へ最初に見つかった \`mdmark.config.yaml\` だけを書き換える。
\`--settings\` を指定すると端末の設定だけを書き換える。
設定のキーは [設定](./設定.mark.md)。`,
  sections: [
    {
      kind: "interface",
      style: "cli",
      heading: "雛形を配置する",
      guides: ["書き出す/雛形を配置する.md"],
      label: "`mdmark init`",
      summary: "設定・利用側の CSS・索引・拡張の雛形をフォルダに配置する",
      source: "IF-472-42",
      usage:
        "```bash\nnpx github:shuhei1101/mdmark#v{バージョン} init [{配置先のフォルダ}] [--js]\n```",
    },
    {
      kind: "interface",
      style: "cli",
      heading: "文書を HTML に書き出す",
      guides: ["書き出す/文書を書き出す.mark.md"],
      label: "`mdmark export`",
      summary: "Markdown を 1 つ、CDN を読み込まない 1 枚の HTML に書き出す",
      source: "IF-472-33",
      usage:
        "```bash\nnpx github:shuhei1101/mdmark#v{バージョン} export {文書} [--out {出力}] [--config {設定ファイル}] [--keep-traces]\n```",
    },
    {
      kind: "interface",
      style: "cli",
      heading: "文書を Markdown に書き出す",
      guides: ["書き出す/文書を書き出す.mark.md#markdown-に書き出す"],
      label: "`mdmark export-markdown`",
      summary:
        "mdmark の文書を 1 つ、純粋な Markdown（GFM と Mermaid）と、図の SVG に書き出す",
      source: "IF-472-49",
      usage:
        "```bash\nnpx github:shuhei1101/mdmark#v{バージョン} export-markdown {文書} [--out {出力のフォルダ}] [--config {設定ファイル}]\n```",
    },
    {
      kind: "interface",
      style: "cli",
      heading: "複数の文書を 1 枚の HTML にまとめる",
      guides: ["書き出す/文書を1枚にまとめる.md"],
      label: "`mdmark build`",
      summary:
        "設定の `build` で決めた文書を、文書を行き来できる 1 枚の HTML にまとめる",
      source: "IF-472-38",
      usage:
        "```bash\nnpx github:shuhei1101/mdmark#v{バージョン} build [--config {設定ファイル}] [--keep-traces]\n```",
    },
    {
      kind: "interface",
      style: "cli",
      heading: "設定と索引を点検する",
      guides: ["書き出す/点検する.mark.md"],
      label: "`mdmark check`",
      summary: "設定の構造・索引と文書のずれ・`build` の対象の有無を点検する",
      source: "IF-472-39",
      usage:
        "```bash\nnpx github:shuhei1101/mdmark#v{バージョン} check [--config {設定ファイル}] [--base {git の ref} | --text {Markdown} | --file {ファイル} --key {YAML のキー}]\n```",
    },
    {
      kind: "interface",
      style: "cli",
      heading: "バージョンを上げる",
      guides: [
        "導入/バージョンを上げる.md",
        "コアコンセプト/バージョンを上げる仕組み.md",
      ],
      label: "`mdmark upgrade`",
      summary:
        "手元のバージョンから呼んだ CLI のバージョンまでの移行の手順をバージョンの順に適用し、その範囲の変更履歴を出す",
      source: "IF-472-28",
      usage:
        "```bash\nnpx github:shuhei1101/mdmark#v{目標のバージョン} upgrade [--plan] [--yes] [--config {設定ファイル} | --settings]\n```",
    },
    {
      kind: "interface",
      style: "cli",
      heading: "MCP サーバーを起動する",
      guides: ["ClaudeCodeで使用する/MCPサーバーを起動する.mark.md"],
      label: "`mdmark serve`",
      summary:
        "Claude Code のプラグインがつなぐ MCP の常駐サーバーを、127.0.0.1 の HTTP で起動する",
      source: "IF-472-4",
      omitConstraints: ["ツールのログ", "instructions", "作業のフォルダ"],
      usage: "```bash\nnpx github:shuhei1101/mdmark#v{バージョン} serve\n```",
    },
  ],
};

const MCP_PAGE: ReferencePage = {
  path: "docs/guide/MCP.mark.md",
  title: "MCP",
  labelHeading: "ツール",
  lead: `MCP のツールの名前・引数・戻り値・エラーの一覧

Claude Code のプラグイン \`mdmark\` の MCP サーバー（\`plugin:mdmark:mdmark\`）が出すツールの一覧。
入れ方は [プラグインを入れる](./ClaudeCodeで使用する/プラグインを入れる.mark.md)、使用方法は [MCP のツールを使用する](./ClaudeCodeで使用する/MCPのツールを使用する.md)。
ツールの結果のテキストは JSON の文字列 1 つ。
\`config\` を省くと、端末の設定と、Claude Code のセッションのフォルダから上のフォルダの \`mdmark.config.yaml\` を重ねて読み込む（[設定を重ねて読み込む仕組み](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)）。
端末の設定の場所は、\`mdmark serve\` のプロセスの環境変数 \`MDMARK_CONFIG\` で決定する。
相対パスの引数は、セッションのフォルダからの相対パス。
設定のキーは [設定](./設定.mark.md)、索引のキーは [索引](./書き方/索引.mark.md)。`,
  sections: [
    {
      kind: "constraints",
      heading: "接続先",
      label: "-",
      summary: "MCP サーバーが待ち受けるアドレスとパス",
      source: "IF-472-4",
      intro: `MCP サーバーは、\`mdmark serve\` が起動する常駐サーバー。
プラグインの \`.mcp.json\` は、種類 \`http\`・URL \`http://127.0.0.1:\${MDMARK_PORT:-8782}/mcp\` で、Streamable HTTP でつなぐ。
起動と停止は [MCPサーバーを起動する](./ClaudeCodeで使用する/MCPサーバーを起動する.mark.md)、\`serve\` の引数と終了コードは [CLI](./CLI.mark.md#mcp-サーバーを起動する)、\`MDMARK_PORT\` は [設定](./設定.mark.md#mcp-サーバーのポート)。`,
      items: [
        "待ち受けるアドレス",
        "パス",
        "Host・Origin",
        "セッション",
        "配布物",
      ],
    },
    {
      kind: "constraints",
      heading: "instructions",
      guides: ["コアコンセプト/ClaudeCodeに使用方法を提供する仕組み.md"],
      label: "-",
      summary: "接続したときにエージェントへ伝える、使用する場面と順序",
      source: "IF-472-4",
      items: ["instructions"],
    },
    {
      kind: "constraints",
      heading: "作業のフォルダ",
      label: "-",
      summary: "ツールが相対パスの基準にするフォルダの決まり方",
      source: "IF-472-4",
      items: ["作業のフォルダ"],
    },
    {
      kind: "interface",
      style: "call",
      heading: "文書を HTML に書き出す",
      guides: ["書き出す/文書を書き出す.mark.md"],
      label: "`export_html`",
      summary:
        "`mdmark export` と同じ処理で、Markdown を 1 つ、1 枚の HTML に書き出す",
      source: "IF-472-9",
    },
    {
      kind: "interface",
      style: "call",
      heading: "文書を Markdown に書き出す",
      guides: ["書き出す/文書を書き出す.mark.md#markdown-に書き出す"],
      label: "`export_markdown`",
      summary:
        "`mdmark export-markdown` と同じ処理で、mdmark の文書を 1 つ、純粋な Markdown と図の SVG に書き出す",
      source: "IF-472-50",
    },
    {
      kind: "interface",
      style: "call",
      heading: "複数の文書を 1 枚の HTML にまとめる",
      guides: ["書き出す/文書を1枚にまとめる.md"],
      label: "`build_site`",
      summary:
        "`mdmark build` と同じ処理で、設定の `build` の文書を 1 枚にまとめる",
      source: "IF-472-13",
    },
    {
      kind: "interface",
      style: "call",
      heading: "設定と索引を点検する",
      guides: ["書き出す/点検する.mark.md"],
      label: "`check`",
      summary: "`mdmark check` と同じ点検をして、ずれの一覧を返却する",
      source: "IF-472-10",
      omitConstraints: ["readOnlyHint"],
    },
    {
      kind: "interface",
      style: "call",
      heading: "CSS のテンプレートの一覧を返却する",
      guides: [
        "ClaudeCodeで使用する/MCPのツールを使用する.md#css-のテンプレートを使用する",
      ],
      label: "`list_templates`",
      summary:
        "端末の設定のフォルダの CSS のテンプレートを、名前・説明・タグ・パスつきで返却する",
      source: "IF-472-1",
      omitConstraints: ["annotations"],
    },
    {
      kind: "interface",
      style: "call",
      heading: "CSS のテンプレートを登録する",
      label: "`add_template`",
      summary:
        "作業のフォルダの CSS をテンプレートにコピーし、名前・説明・タグを索引に記載する",
      source: "IF-472-2",
    },
    {
      kind: "interface",
      style: "call",
      heading: "CSS のテンプレートを配置する",
      label: "`apply_template`",
      summary:
        "テンプレートの CSS を配置先へコピーし、設定の `theme` に記載する値を返却する",
      source: "IF-472-3",
    },
  ],
};

const VSCODE_PAGE: ReferencePage = {
  path: "docs/guide/VSCode拡張機能.mark.md",
  title: "VS Code 拡張機能",
  labelHeading: "コマンド",
  lead: `VS Code 拡張機能のコマンド・既定のショートカット・設定の一覧

VS Code の拡張機能 mdmark のコマンドと設定。
コマンドはコマンドパレットで \`mdmark:\` から探す。
設定は VS Code の設定（\`settings.json\`）の \`mdmark.*\` で、ワークスペースの設定（\`.vscode/settings.json\`）が利用者の設定に勝つ。
手順は [プレビューを開く](./VSCodeで確認する/プレビューを開く.md)。`,
  sections: [
    {
      kind: "interface",
      style: "command",
      heading: "プレビューを横に開く",
      label: "`mdmark.openPreviewToSide`",
      summary: "Markdown の横の列に、mdmark で描いたプレビューを開く",
      source: "IF-472-22",
      omitEffects: ["side_effects", "exclusivity"],
      omitConstraints: [
        "配布物の URL",
        "バージョンの決め方",
        "registry の待ち",
        "前回のバージョン",
        "パネル",
        "CSP",
        "相対パスの基準",
        "Webview とのメッセージ",
        "描けない理由の見分け方",
        "テストのときの差し替え",
        "差分ビューの判定",
        "差分のパネル",
        "差分の受け渡し",
        "差分に対応しないバージョン",
        "動画・音声とアセットのルートの解決",
        "再生できない動画・音声",
        "取り込む文書",
        "エイリアス",
        "待つ間の表示",
        "コマンドの表示",
      ],
      intro:
        "Markdown の横の列に、プレビューを開く。\n差分でないプレビューは VS Code の中で 1 つで、開いていれば新規作成せず、そのプレビューに `uri` の Markdown を描いて横の列で表に出す。\n開いたプレビューは、アクティブなエディタを Markdown へ切り替えるとその Markdown を再描画する（[エディタを切り替える](./VSCodeで確認する/プレビューを開く.md#エディタを切り替える)）。",
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: プレビューを横に開く` |\n| 既定のショートカット | `Shift+Alt+D`（Mac は `Shift+Option+D`） |\n| エディタのタイトル | アイコンのボタン（ポインターを合わせると `mdmark: プレビューを横に開く`） |\n\nショートカットとボタンは、Markdown を開いているとき（`editorLangId == markdown`）だけ有効になる。\nコマンドパレットには、Markdown を開いているか、mdmark のプレビューにフォーカスがあるときに出る。\n\n### 差分ビューで呼んだとき\n\nアクティブなタブが、変更前と変更後の両方が Markdown の差分ビューで、`uri` がその変更前か変更後の側と一致する（省いたときはそのタブ）なら、変更後の文書を描き、追加・変更したブロックと削除したブロックを色分けした差分のパネルを開く。\n変更前の側にフォーカスがあるときも、変更後の側を対象にする。\n\n- パネルのタブは `差分プレビュー {変更後のファイル名}`。\n  変更前と変更後の組ごとに 1 つで、同じ組のパネルが開いていれば新規作成せず表に出す。\n  差分でないプレビューとは別になる\n- 変更前と変更後の Markdown は、差分ビューの 2 つの側から読み込む。\n  Git のコマンドは呼ばない\n- 変更後の側の書き換えは、`mdmark.preview.liveUpdate` と `mdmark.preview.updateDelayMs` に従って再描画する。\n  変更前の側の書き換えでは再描画しない\n- 読み込んだ mdmark が差分の表示に対応しないときは、変更後の文書だけの表示を出さず、描けない理由と「リロード」を出す\n- 複数ファイルの差分エディター（Source Control のグラフから開くもの）は、差分ビューとして扱わない\n\n使用方法は [差分をプレビューで確認する](./VSCodeで確認する/差分をプレビューで確認する.md)。",
    },
    {
      kind: "interface",
      style: "command",
      heading: "プレビューを開く",
      label: "`mdmark.openPreview`",
      summary: "Markdown のエディタと同じ列に、プレビューを開く",
      source: "IF-472-22",
      intro: "Markdown のエディタと同じ列のタブに、プレビューを開く。",
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: プレビューを開く` |\n\n出す条件は [プレビューを横に開く](#プレビューを横に開く) のコマンドパレットと同じ。\n差分ビューで呼んだときの振る舞いも同じ（[差分ビューで呼んだとき](#差分ビューで呼んだとき)）。",
      sameAs: {
        heading: "プレビューを横に開く",
        parts: ["request", "exceptions", "constraints"],
      },
    },
    {
      kind: "interface",
      style: "command",
      heading: "プレビューをリロードする",
      label: "`mdmark.refreshPreview`",
      summary:
        "設定ファイルと読み込むバージョンをもう一度決め、配布物を再読み込みして描く",
      source: "IF-472-20",
      omitEffects: ["side_effects", "exclusivity"],
      omitConstraints: ["再読み込みするもの", "待つ間の表示", "コマンドの表示"],
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: プレビューをリロード` |\n| プレビューのボタン | 描けないときに出る「リロード」 |\n\nコマンドパレットには、mdmark のプレビューが 1 つ以上開いているときだけ出る。\n`mdmark.version` が `latest`・`develop` のときは、npm の registry の `dist-tags` を 1 回もう一度取る。",
    },
    {
      kind: "interface",
      style: "command",
      heading: "設定ファイルを開く",
      label: "`mdmark.openConfig`",
      summary:
        "拡張機能が読み込む設定ファイルを開く。無ければ雛形を作るかを尋ねる",
      source: "IF-472-25",
      omitConstraints: [
        "設定ファイルの場所",
        "雛形を作るかの確認",
        "雛形の中身",
        "コマンドの表示",
      ],
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: 設定ファイルを開く` |\n| プレビューのボタン | 設定ファイルを読み込めない帯の「設定ファイルを開く」。帯に出した読み込めないファイル（端末の設定を含む）を開く |\n\nコマンドパレットには常に出る。\n\n雛形は、`features`・`libraries`・`side-toc`・`colorTheme`・`theme`・`extensions` の記載例をコメントにした YAML で、キーは持たない。\n作った直後のプレビューの外観は変わらない。",
    },
    {
      kind: "interface",
      style: "command",
      heading: "設定を開く",
      label: "`mdmark.openSettings`",
      summary: "VS Code の設定画面を、mdmark の項目に絞って開く",
      source: "IF-472-24",
      omitConstraints: ["開き方", "歯車のボタン", "コマンドの表示"],
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: 設定を開く` |\n| エディタのタイトル | 歯車のボタン（ポインターを合わせると `mdmark: 設定を開く`）。mdmark のプレビューがアクティブなときだけ出る |\n\nコマンドパレットには常に出る。\n歯車のボタンはキーボードで押せ、スクリーンリーダー向けの名前も `mdmark: 設定を開く`。",
    },
    {
      kind: "interface",
      style: "command",
      heading: "HTML に書き出す",
      label: "`mdmark.exportHtml`",
      summary: "開いている Markdown を、mdmark で描く HTML に書き出す",
      source: "IF-472-15",
      omitEffects: ["side_effects"],
      omitConstraints: [
        "書き出す中身",
        "設定と相対パス",
        "通知",
        "埋めるライブラリ",
        "埋める色分けのライブラリ",
        "エイリアス",
        "ページのタイトル",
        "バージョンと描く処理",
        "応答の待ち",
        "待つ間の表示",
        "コマンドの表示",
      ],
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: HTML に書き出す` |\n\n書き出す先は `mdmark.export.outputDir`。\nファイル名は Markdown の拡張子を `.html` に替えたもの。\n保存していない書き換えも書き出す内容に含む。\n書き出すときに、`mdmark.version` で決めたバージョンの配布物で描いた結果と純粋な Markdown を HTML に埋め、元の Markdown は埋めない。開いたときは、埋めた描いた結果から起動する。\n書き出すとき（そのバージョンを初めて書き出し、拡張機能の保存先に配布物が無いとき）と、書き出した HTML を開くときは、jsDelivr へ届く必要がある。\n配布物を取得できないとき、またはそのバージョンが書き出しに対応していないときは、書き出さずに通知を出す。\n読み込みが 1 秒を過ぎても終わらない場合は、終わるまで進捗の通知を出す。\n応答を待つ上限は `mdmark.timeouts.responseSec` で変更できる。",
    },
    {
      kind: "interface",
      style: "command",
      heading: "ブラウザで開く",
      label: "`mdmark.openInBrowser`",
      summary: "もう一度書き出した HTML を既定のブラウザで開く",
      source: "IF-472-18",
      omitConstraints: ["コマンドの表示"],
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: ブラウザで開く` |\n| 書き出しの通知 | `mdmark: HTML に書き出す` が出す「ブラウザで開く」のボタン |",
    },
    {
      kind: "interface",
      style: "command",
      heading: "PDF に印刷",
      label: "`mdmark.printToPdf`",
      summary:
        "もう一度書き出した HTML をブラウザで開き、印刷のダイアログを出す",
      source: "IF-472-16",
      omitConstraints: ["書き出す HTML", "印刷する時", "コマンドの表示"],
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: PDF に印刷` |\n\n描き終えるまで待つ上限は `mdmark.timeouts.printSec` で変更でき、超えた場合はそのまま印刷のダイアログを出す。\n書き出した HTML は、後から手で開くと、また印刷のダイアログが出る。",
      limits: [
        {
          name: "印刷のダイアログを出すまでの待ちの上限",
          source: "NFR-472-1",
          key: "NFR-10",
        },
      ],
    },
    {
      kind: "interface",
      style: "command",
      heading: "プレビューを拡大",
      label: "`mdmark.preview.zoomIn`",
      summary: "プレビューの倍率を 1 段階上げる",
      source: "IF-900-1",
      omitEffects: ["side_effects", "exclusivity"],
      omitConstraints: [
        "ショートカット",
        "コマンドの表示",
        "倍率の適用",
        "倍率を変えたときの位置",
        "Webview とのメッセージ",
      ],
      intro:
        "プレビューと全ての差分プレビューの倍率を 1 段階上げる。\n倍率は VS Code の画面の拡大・縮小とは別で、VS Code を再起動しても保つ。",
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: プレビューを拡大` |\n| 既定のショートカット | `Ctrl+=`・`Ctrl+Shift+=`・`Ctrl` + テンキーの `+`（Mac は `Ctrl` を `Cmd` に読み替える） |\n\nショートカットは、mdmark のプレビューにフォーカスがあるとき（`activeWebviewPanelId == 'mdmark.preview'`）だけ有効になり、その間は同じキーの VS Code の画面の拡大より優先する。\nコマンドパレットには、mdmark のプレビューが 1 つ以上開いているときだけ出る。\n\n倍率の段階は 50%・67%・75%・80%・90%・100%・110%・125%・150%・175%・200%・250%・300%。\n300% のときに呼んでも、倍率は変わらない。\n倍率を変えても、変える前に見えていた先頭の行は同じ位置に残る。",
    },
    {
      kind: "interface",
      style: "command",
      heading: "プレビューを縮小",
      label: "`mdmark.preview.zoomOut`",
      summary: "プレビューの倍率を 1 段階下げる",
      source: "IF-900-1",
      intro:
        "プレビューと全ての差分プレビューの倍率を 1 段階下げる。\n50% のときに呼んでも、倍率は変わらない。",
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: プレビューを縮小` |\n| 既定のショートカット | `Ctrl+-`・`Ctrl+Shift+-`・`Ctrl` + テンキーの `-`（Mac は `Ctrl` を `Cmd` に読み替える） |\n\nショートカットとコマンドパレットに出す条件、倍率の段階は [プレビューを拡大](#プレビューを拡大) と同じ。",
      sameAs: {
        heading: "プレビューを拡大",
        parts: ["request", "exceptions", "constraints"],
      },
    },
    {
      kind: "interface",
      style: "command",
      heading: "プレビューの倍率を戻す",
      label: "`mdmark.preview.zoomReset`",
      summary: "プレビューの倍率を既定の 100% に戻す",
      source: "IF-900-1",
      intro: "プレビューと全ての差分プレビューの倍率を、既定の 100% に戻す。",
      usage:
        "| 呼び方 | 内容 |\n| --- | --- |\n| コマンドパレット | `mdmark: プレビューの倍率を戻す` |\n| 既定のショートカット | `Ctrl+0`・`Ctrl` + テンキーの `0`（Mac は `Ctrl` を `Cmd` に読み替える） |\n\nショートカットとコマンドパレットに出す条件は [プレビューを拡大](#プレビューを拡大) と同じ。\n`Ctrl+0` は、mdmark のプレビューにフォーカスがある間だけ、VS Code の既定のサイドバーへのフォーカスより優先する。",
      sameAs: {
        heading: "プレビューを拡大",
        parts: ["request", "exceptions", "constraints"],
      },
    },
    {
      kind: "settings",
      layout: "table",
      heading: "設定",
      label: "`mdmark.*`",
      summary: "拡張機能の動きを決める VS Code の設定",
      source: "CFG-472-2",
      keys: VSCODE_SETTING_KEYS,
      intro: "拡張機能の動きを決める VS Code の設定。",
    },
    {
      kind: "settings",
      layout: "table",
      heading: "設定ファイルのキー",
      label: "`mdmark.config.yaml`",
      summary: "拡張機能が設定ファイルから読み込むキー",
      source: "CFG-472-2",
      keys: VSCODE_CONFIG_KEYS,
      constraints: [
        {
          source: "IF-472-21",
          items: ["設定の取り出し方", "設定ファイルを読み込めないとき"],
        },
      ],
      intro:
        "拡張機能が、端末の設定と上のフォルダの設定ファイルを重ねた設定から読み込むキー（[設定を重ねて読み込む仕組み](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)）。\nキーの意味は [設定](./設定.mark.md)。",
    },
  ],
};

/** リファレンスの 5 ページ */
export const REFERENCE_PAGES: readonly ReferencePage[] = [
  CONFIG_PAGE,
  API_PAGE,
  CLI_PAGE,
  MCP_PAGE,
  VSCODE_PAGE,
];

const SKILL_REASON = "プラグインのスキルが呼ぶ内部のスクリプト";
const HOOK_REASON = "Claude Code のフックが自動で呼ぶ処理";
const WORKFLOW_REASON = "開発者のみが使用するワークフロー";
const DEVELOPER_REASON = "開発者のみが使用するキー";

/** リファレンスに掲載しない設計書と設定のキー */
export const UNPUBLISHED_SOURCES: UnpublishedSources = {
  interfaces: {
    "IF-472-5": HOOK_REASON,
    "IF-472-6": HOOK_REASON,
    "IF-472-7": SKILL_REASON,
    "IF-472-8": SKILL_REASON,
    "IF-472-11": SKILL_REASON,
    "IF-472-12": SKILL_REASON,
    "IF-472-14": SKILL_REASON,
    "IF-472-17": "プレビューの表示中に自動で動く処理",
    "IF-472-19": "プレビューの中のリンクの動作で、使用方法のページが持つ",
    "IF-472-23": WORKFLOW_REASON,
    "IF-472-40": "CLI・MCP・拡張機能の内部の関数",
    "IF-472-41": "開発者のみが使用するビルド",
    "IF-472-43": HOOK_REASON,
    "IF-472-44": WORKFLOW_REASON,
    "IF-472-45": HOOK_REASON,
    "IF-472-46": HOOK_REASON,
    "IF-472-47": HOOK_REASON,
    "IF-805-1": WORKFLOW_REASON,
    "IF-950-1": WORKFLOW_REASON,
    "IF-989-1": "「文書を HTML 文字列にする」と引数・戻り値・制約が同じ",
  },
  settings: {
    "CFG-472-1#MDMARK_GUIDE_NOTICE_DIR": DEVELOPER_REASON,
    "CFG-472-1#mcpServers.mdmark.type": DEVELOPER_REASON,
    "CFG-472-1#mcpServers.mdmark.url": DEVELOPER_REASON,
    "CFG-472-1#mcpServers.mdmark.timeout": DEVELOPER_REASON,
    "CFG-472-1#MDMARK_LAUNCHER": DEVELOPER_REASON,
    "CFG-472-1#CLAUDE_CONFIG_DIR": DEVELOPER_REASON,
    "CFG-472-1#MDMARK_SERVE_COMMAND": DEVELOPER_REASON,
    "CFG-472-1#MDMARK_START_TIMEOUT_SEC": DEVELOPER_REASON,
    "CFG-472-2#MDMARK_VSCODE_DIST_BASE": DEVELOPER_REASON,
    "CFG-472-2#MDMARK_VSCODE_REGISTRY_URL": DEVELOPER_REASON,
    "CFG-472-3#MDMARK_CONFIG": "プラグインの設定の同じキーで掲載する",
  },
};

/** リファレンスのセクションにならない設計書のうち、対応するガイドのページ */
export const PUBLIC_DOCUMENT_LINKS: Readonly<Record<string, string>> = {
  "ER 図『索引』": "./書き方/索引.mark.md",
  "ER 図『マーカーの設定の共通の決まり』": "./書き方/記法.mark.md",
  "インターフェース定義『設定を重ねて読み込む』":
    "./コアコンセプト/設定を重ねて読み込む仕組み.mark.md",
  "ER 図『エイリアス』": "./API.mark.md#エイリアスを作る",
};
