/** 機能 1 つの既定と説明 */
export type FeatureDefinition = {
    /** 設定・文書で指定しないときのオン・オフ */
    default: boolean;
    /** 設定の JSON Schema の `features.properties.{機能}.description` に書き出す説明 */
    description: string;
};
/** 機能の名前から機能の定義を参照する表。機能を作るときに行を追加する */
export declare const FEATURE_DEFINITIONS: {
    readonly print: {
        readonly default: true;
        readonly description: "印刷の前に閉じた折り畳みと、タブ・閉じたセクション・行の詳細を開き、印刷の後に戻す。";
    };
    readonly table: {
        readonly default: true;
        readonly description: "表のマーカーと、マーカーで囲まない表に、種類ごとの並べ替え・ピン止め・絞り込みと開閉を付ける。オフのときは表のマーカーを取り除いて普通の表を描く。";
    };
    readonly callout: {
        readonly default: true;
        readonly description: "1 行目が `[!NOTE]` などの引用を、種類ごとのタイトル・色・アイコンを持つ枠にする。オフのときは引用のまま描く。";
    };
    readonly tabs: {
        readonly default: true;
        readonly description: "`<!-- tabs -->` の範囲を見出しで区切ったタブにする。オフのときは範囲の中身をそのまま描く。";
    };
    readonly steps: {
        readonly default: true;
        readonly description: "`<!-- steps -->` の範囲の番号付きリストを手順にする。オフのときは番号付きリストのまま描く。";
    };
    readonly tree: {
        readonly default: true;
        readonly description: "言語 `tree` のコードブロックをフォルダとファイルのツリーにする。オフのときはコードブロックのまま描く。";
    };
    readonly badge: {
        readonly default: true;
        readonly description: "頭に `badge:` を付けた行内のコードを札にする。オフのときは行内のコードのまま描く。";
    };
    readonly footnotes: {
        readonly default: true;
        readonly description: "`[^ラベル]`・`[^ラベル]: 中身`・`^[中身]` を、本文の番号とツールチップと末尾の脚注の一覧にする。オフのときは記載した文字のまま描く。";
    };
    readonly annotations: {
        readonly default: true;
        readonly description: "行頭の `※[ID]: 本文` で定義した注記を、本文・表のセルの `※[ID]` と map の補足の `notes.{ID}.annotations` から参照し、`※` と番号のマーカー・ツールチップ・末尾の注記の一覧にする。オフのときは記載した文字のまま描く。";
    };
    readonly code: {
        readonly default: true;
        readonly description: "コードブロックに、直前の `<!-- code: -->` のタイトル・行番号・行の強調と、行末のコードの行のマーカー（`[!code ++]`・`[!code --]`・`[!code highlight]`）を適用する。オフのときはタイトル・行番号・行の強調を付けず、コードの行のマーカーは記載した文字のまま描く。";
    };
    readonly syntax: {
        readonly default: true;
        readonly description: "情報文字列の言語が色分けの対応表にあるコードブロックを、描いた後に言語に応じて色分けする。オフのときは色分けのライブラリを読み込まず、コードブロックを色分けせずに描く。";
    };
    readonly toc: {
        readonly default: true;
        readonly description: "`<!-- toc -->` の場所に h2〜h3 の目次を配置する。オフのときはマーカーを取り除く。";
    };
    readonly anchors: {
        readonly default: true;
        readonly description: "見出しに、見出しの ID へのリンクを付ける。オフのときもリンクを付けないだけで、見出しの ID は付ける。";
    };
    readonly sections: {
        readonly default: true;
        readonly description: "h1〜h4 のセクションを見出しから開閉できるようにする。オフのときはセクションを囲まず、`section` のマーカーを取り除く。";
    };
    readonly "row-details": {
        readonly default: true;
        readonly description: "`<!-- row-detail -->` の範囲を表の行の下に開閉して出す。オフのときは範囲の中身を表の後の本文として描く。";
    };
    readonly figures: {
        readonly default: true;
        readonly description: "`<!-- fig -->` の直後の図と表に番号を付け、`#fig-ID` へのリンクの文字を番号にする。オフのときはマーカーを取り除き、リンクの文字を変えない。";
    };
    readonly diagrams: {
        readonly default: true;
        readonly description: "`<!-- chart -->`・`<!-- param -->` の範囲の部品の定義からグラフと操作できる部品を描く。オフのときはマーカーを取り除き、定義を JSON のコードブロックのまま描く。";
    };
    readonly "diagram-resize": {
        readonly default: true;
        readonly description: "図の部品の表示する枠の右下に、高さを変えるリサイズハンドルを配置する。オフのときは配置せず、表示する枠は定義から決まる高さのままにする。";
    };
    readonly glossary: {
        readonly default: true;
        readonly description: "索引の `terms` と用語集の表の用語に下線と意味のツールチップを付け、`<!-- glossary -->` の表を用語集に入れる。オフのときはマーカーを取り除き、表を普通の表として描く。";
    };
    readonly backlinks: {
        readonly default: true;
        readonly description: "文書の末尾に関連文書（被参照）の一覧を配置し、索引の文書の `aliases` に一致した単語のツールチップに関連文書を出す。オフの文書は参照の表で参照元にも参照先にもならない。";
    };
    readonly html: {
        readonly default: true;
        readonly description: "`<!-- html -->` の範囲の `html` のコードブロックの中身を HTML として描き、中の図の部品の custom element を図にする。オフのときはマーカーを取り除き、コードブロックのまま描く。";
    };
    readonly hints: {
        readonly default: true;
        readonly description: "埋め込んだ HTML の `data-hint`、図のノードの `hint`・`io`、線の `tip` のツールチップを出す。オフのときはマーカーとツールチップの中身を出さず、線のラベルとノードの名前は出す。";
    };
    readonly mermaid: {
        readonly default: true;
        readonly description: "言語 `mermaid` のコードブロックを図にする。オフのときはコードブロックのまま描き、mermaid を読み込まない。文書の `<!-- features: -mermaid -->` がその文書だけ上書きする。";
    };
    readonly views: {
        readonly default: true;
        readonly description: "`<!-- view -->` の範囲の表を、ボード表示と表形式を切り替えるビューにする。オフのときはマーカーを取り除き、表のまま描く。";
    };
    readonly comments: {
        readonly default: false;
        readonly description: "読者が本文の選んだ箇所にコメントを付けられるようにする。利用側が `mount` にコメントの読み込みと保存の関数（`commentStore`）を指定したときだけ有効になる。コメントは利用側の保存先が要り、使用しない文書で文字を選ぶたびにボタンを出さないため、既定をオフにする。";
    };
    readonly "html-scripts": {
        readonly default: false;
        readonly description: "`<!-- html -->` の範囲の `css`・`ts`・`js` を描いた HTML に適用する。オフのときは範囲の `html` だけを描き、`css`・`ts`・`js` をコードのまま描く。文書の `<!-- features: +html-scripts -->` がその文書だけ上書きする。";
    };
    readonly "side-toc": {
        readonly default: true;
        readonly description: "描いた文書の右側に h1〜h3 の目次を配置する。見出しが無い文書には配置しない。文書の `<!-- features: +機能 -機能 -->` でその文書だけオン・オフできる。";
    };
    readonly "back-to-top": {
        readonly default: true;
        readonly description: "描いた文書をスクロールする場所の高さ分スクロールすると、スクロールする場所の右下に先頭へ戻るボタンを出す。文書の `<!-- features: +機能 -機能 -->` でその文書だけオン・オフできる。";
    };
    readonly "markdown-buttons": {
        readonly default: true;
        readonly description: "右側の目次の頭に、描いている文書を純粋な Markdown（GFM と Mermaid）にしてコピーするボタンと、ファイルに保存するボタンを配置する。右側の目次の機能がオフのとき・見出しが無い文書には配置しない。文書の `<!-- features: +機能 -機能 -->` でその文書だけオン・オフできる。";
    };
    readonly "text-color": {
        readonly default: true;
        readonly description: "`[文字]{color=色}` の文字に名前の色を付ける。オフのときは記載した文字のまま描く。";
    };
    readonly images: {
        readonly default: true;
        readonly description: "画像の後ろの `{…}` の属性を当て、画像だけの段落を図にし、`#only-dark`・`#only-light` の画像を配色に合わせて出す。オフのときは `{…}` を記載した文字のまま描く。";
    };
    readonly gallery: {
        readonly default: true;
        readonly description: "`<!-- gallery -->` の範囲の画像を格子に並べる。オフのときはマーカーを取り除き、画像を並べない。";
    };
    readonly lightbox: {
        readonly default: true;
        readonly description: "画像を押すと拡大して開く。オフのときは画像を押しても拡大しない。";
    };
    readonly media: {
        readonly default: true;
        readonly description: "動画・音声の拡張子の画像を再生バー付きの動画と音声にする。オフのときは画像として描く。";
    };
    readonly "media-resize": {
        readonly default: true;
        readonly description: "再生バーを持つ動画の右下の角に、縦横の比を保って大きさを変えるリサイズハンドルを配置する。オフのときは配置せず、動画は記載した幅のままにする。";
    };
    readonly gif: {
        readonly default: true;
        readonly description: "GIF に止める・再生するボタンを付ける。オフのときはボタンを付けない。";
    };
    readonly cards: {
        readonly default: true;
        readonly description: "リンク 1 つだけの段落をリンクと添付のカードにする。オフのときはリンクのまま描く。";
    };
    readonly icon: {
        readonly default: true;
        readonly description: "頭に `icon:` を付けた行内のコードを Lucide のアイコンにし、配布物にまとめていない名前は使用する文書でだけ jsDelivr から読み込む。オフのときは行内のコードのまま描く。";
    };
    readonly columns: {
        readonly default: true;
        readonly description: "`<!-- columns -->` の範囲を `<!-- column -->` で区切った中身を 2〜3 列に横に並べる。オフのときはマーカーを取り除き、中身を順に描く。";
    };
    readonly highlight: {
        readonly default: true;
        readonly description: "`==文字==` を蛍光ペンのマーカーにし、直後の `{color=色}` でその色にする。オフのときは記載した文字のまま描く。";
    };
    readonly kbd: {
        readonly default: true;
        readonly description: "頭に `kbd:` を付けた行内のコードを、`+` で区切ったキーの外観にする。オフのときは行内のコードのまま描く。";
    };
    readonly details: {
        readonly default: true;
        readonly description: '`<!-- details: {"title": "タイトル"} -->` の範囲を、タイトルから開閉する折りたたみにする。オフのときはマーカーを取り除き、中身を順に描く。';
    };
    readonly pagebreak: {
        readonly default: true;
        readonly description: "`<!-- pagebreak -->` の場所で、印刷のときに改ページする。オフのときはマーカーを取り除く。";
    };
    readonly include: {
        readonly default: true;
        readonly description: '`<!-- include: {"path": "パス"} -->` の場所に、利用側が指定した取り込む文書の全体・見出しの中・行の範囲を描く。オフのときはマーカーを取り除き、取り込まない。';
    };
    readonly wide: {
        readonly default: true;
        readonly description: "`<!-- wide -->` の範囲を本文の幅を越えて広げ、範囲の上のボタンで本文の幅と切り替える。オフのときはマーカーを取り除き、本文の幅で描く。";
    };
    readonly csv: {
        readonly default: true;
        readonly description: "言語 `csv` のコードブロックを表にし、表の右端のボタンで元の CSV と切り替える。オフのときはコードブロックのまま描く。";
    };
    readonly "card-grid": {
        readonly default: true;
        readonly description: "`<!-- cards -->` のマーカーで囲んだリストをカードの格子にする。オフのときはリストのまま描く。";
    };
    readonly frontmatter: {
        readonly default: false;
        readonly description: "文書の先頭の YAML のフロントマターを、本文の先頭の閉じた折りたたみに言語 yaml のコードブロックで出す。オフのときもフロントマターは本文から除外する。";
    };
    readonly map: {
        readonly default: true;
        readonly description: "`<!-- map -->` の範囲の Mermaid と補足を、入れ子のグループを自動で配置した図にする。オフのときは範囲のマーカーと補足を取り除き、Mermaid のブロックを mermaid のコードブロックとして描く。文書の `<!-- features: -map -->` がその文書だけ上書きする。";
    };
    readonly compare: {
        readonly default: true;
        readonly description: "`<!-- compare -->` の範囲を見出しで区切った 2 つの文にし、タブ・横並び・インラインの見せ方で比べる。オフのときは範囲の中身をそのまま描く。";
    };
};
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
export declare const MARK_DEFINITIONS: {
    readonly table: {
        readonly feature: "table";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                kind: {
                    type: string;
                    enum: string[];
                };
                features: {
                    type: string;
                    properties: {
                        sort: {
                            $ref: string;
                        };
                        pin: {
                            $ref: string;
                        };
                        filter: {
                            $ref: string;
                        };
                        resize: {
                            $ref: string;
                        };
                        count: {
                            $ref: string;
                        };
                        columns: {
                            $ref: string;
                        };
                        reorder: {
                            $ref: string;
                        };
                        total: {
                            $ref: string;
                        };
                        copy: {
                            $ref: string;
                        };
                        rowlink: {
                            $ref: string;
                        };
                    };
                    additionalProperties: boolean;
                };
                columns: {
                    type: string;
                    properties: {};
                    additionalProperties: {
                        type: string;
                        properties: {
                            filter: {
                                type: string;
                                properties: {
                                    type: {
                                        type: string;
                                        enum: string[];
                                    };
                                };
                                additionalProperties: boolean;
                            };
                            hidden: {
                                type: string;
                            };
                            pinned: {
                                type: string;
                            };
                            sort: {
                                type: string;
                            };
                            sort_order: {
                                type: string;
                                additionalProperties: {
                                    type: string;
                                };
                            };
                            total: {
                                type: string;
                                items: {
                                    type: string;
                                    properties: {
                                        calc: {
                                            type: string;
                                            enum: string[];
                                        };
                                    };
                                    additionalProperties: boolean;
                                    required: string[];
                                };
                            };
                            width: {
                                type: string;
                                properties: {
                                    mode: {
                                        type: string;
                                        enum: string[];
                                    };
                                    min: {
                                        type: string;
                                        minimum: number;
                                    };
                                    max: {
                                        type: string;
                                        minimum: number;
                                    };
                                };
                                additionalProperties: boolean;
                            };
                            format: {
                                type: string;
                                properties: {
                                    type: {
                                        type: string;
                                        enum: string[];
                                    };
                                };
                                additionalProperties: boolean;
                                required: string[];
                            };
                            highlight: {
                                type: string;
                                properties: {
                                    color: {
                                        type: string;
                                        enum: string[];
                                    };
                                };
                                additionalProperties: boolean;
                            };
                        };
                        additionalProperties: boolean;
                    };
                };
                header: {
                    type: string;
                    properties: {
                        rows: {
                            type: string;
                            minimum: number;
                        };
                        columns: {
                            type: string;
                            minimum: number;
                        };
                    };
                    additionalProperties: boolean;
                };
                rows: {
                    type: string;
                    properties: {
                        colors: {
                            type: string;
                            items: {
                                type: string;
                                properties: {
                                    column: {
                                        type: string;
                                    };
                                    value: {
                                        type: string;
                                    };
                                    at: {
                                        anyOf: ({
                                            $ref?: undefined;
                                            type: string;
                                            minimum: number;
                                        } | {
                                            type?: undefined;
                                            minimum?: undefined;
                                            $ref: string;
                                        })[];
                                    };
                                    color: {
                                        type: string;
                                        enum: string[];
                                    };
                                };
                                additionalProperties: boolean;
                                required: string[];
                            };
                        };
                    };
                    additionalProperties: boolean;
                };
                tree: {
                    type: string;
                    properties: {
                        key: {
                            $ref: string;
                        };
                        type: {
                            $ref: string;
                        };
                        required: {
                            $ref: string;
                        };
                        default: {
                            $ref: string;
                        };
                        example: {
                            type: string;
                            properties: {
                                heading: {
                                    type: string;
                                };
                            };
                            additionalProperties: boolean;
                            required: string[];
                        };
                    };
                    additionalProperties: boolean;
                    required: string[];
                };
                collapse: {
                    $ref: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- table: {"kind": "data"} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly tabs: {
        readonly feature: "tabs";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                group: {
                    type: string;
                    minLength: number;
                };
                wrap: {
                    type: string;
                };
                collapse: {
                    $ref: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- tabs: {"group": "os"} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly wrap: false;
        };
    };
    readonly steps: {
        readonly feature: "steps";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                collapse: {
                    $ref: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- steps: {"collapse": {"open": true}} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly tree: {
        readonly feature: "tree";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                depth: {
                    anyOf: ({
                        minimum?: undefined;
                        type: string;
                        enum: string[];
                    } | {
                        enum?: undefined;
                        type: string;
                        minimum: number;
                    })[];
                };
                wrap: {
                    type: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- tree: {"depth": 2} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly depth: "all";
            readonly wrap: false;
        };
    };
    readonly section: {
        readonly feature: "sections";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                open: {
                    type: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- section: {"open": false} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly open: true;
        };
    };
    readonly "row-detail": {
        readonly feature: "row-details";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                at: {
                    type: string;
                    minimum: number;
                };
            };
            additionalProperties: boolean;
            required: string[];
        };
        readonly example: '<!-- row-detail: {"at": 1} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly fig: {
        readonly feature: "figures";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                id: {
                    type: string;
                };
            };
            additionalProperties: boolean;
            required: string[];
        };
        readonly example: '<!-- fig: {"id": "flow"} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly toc: {
        readonly feature: "toc";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly glossary: {
        readonly feature: "glossary";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                term: {
                    $ref: string;
                };
                meaning: {
                    $ref: string;
                };
                aliases: {
                    $ref: string;
                };
                avoid: {
                    $ref: string;
                };
                alias_row: {
                    type: string;
                    minLength: number;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly view: {
        readonly feature: "views";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                board: {
                    type: string;
                    properties: {
                        group: {
                            $ref: string;
                        };
                        values: {
                            type: string;
                            properties: {};
                            additionalProperties: {
                                type: string;
                                properties: {
                                    icon: {
                                        type: string;
                                        enum: string[];
                                    };
                                };
                                additionalProperties: boolean;
                            };
                        };
                    };
                    additionalProperties: boolean;
                    required: string[];
                };
                initial: {
                    type: string;
                    enum: string[];
                };
                columns: {
                    type: string;
                    properties: {};
                    additionalProperties: {
                        type: string;
                        properties: {
                            filter: {
                                type: string;
                                properties: {
                                    type: {
                                        type: string;
                                        enum: string[];
                                    };
                                };
                                additionalProperties: boolean;
                            };
                            sort: {
                                type: string;
                            };
                            sort_order: {
                                type: string;
                                additionalProperties: {
                                    type: string;
                                };
                            };
                        };
                        additionalProperties: boolean;
                    };
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- view: {"board": {"group": {"column": "状態"}}} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly flow: {
        readonly feature: "diagrams";
        readonly overridable: true;
        readonly defaults: {};
    };
    readonly sequence: {
        readonly feature: "diagrams";
        readonly overridable: true;
        readonly defaults: {};
    };
    readonly chart: {
        readonly feature: "diagrams";
        readonly overridable: true;
        readonly defaults: {};
    };
    readonly param: {
        readonly feature: "diagrams";
        readonly overridable: true;
        readonly defaults: {};
    };
    readonly er: {
        readonly feature: "diagrams";
        readonly overridable: true;
        readonly defaults: {};
    };
    readonly html: {
        readonly feature: "html";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly code: {
        readonly feature: "code";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                title: {
                    type: string;
                };
                lines: {
                    type: string;
                    properties: {
                        start: {
                            type: string;
                            minimum: number;
                        };
                    };
                    additionalProperties: boolean;
                };
                highlight: {
                    type: string;
                    items: {
                        anyOf: ({
                            type: string;
                            minimum: number;
                            $ref?: undefined;
                        } | {
                            type?: undefined;
                            minimum?: undefined;
                            $ref: string;
                        })[];
                    };
                };
                fold: {
                    type: string;
                    items: {
                        anyOf: ({
                            $ref?: undefined;
                            type: string;
                            minimum: number;
                        } | {
                            type?: undefined;
                            minimum?: undefined;
                            $ref: string;
                        })[];
                    };
                };
                wrap: {
                    type: string;
                };
                tree_warning: {
                    type: string;
                };
                raw: {
                    type: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- code: {"title": "app.ts"} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly wrap: false;
            readonly tree_warning: true;
            readonly raw: false;
        };
    };
    readonly gallery: {
        readonly feature: "gallery";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                columns: {
                    type: string;
                    minimum: number;
                    maximum: number;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- gallery: {"columns": 3} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly columns: 2;
        };
    };
    readonly columns: {
        readonly feature: "columns";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly column: {
        readonly feature: "columns";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly details: {
        readonly feature: "details";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                title: {
                    type: string;
                };
                open: {
                    type: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- details: {"title": "補足"} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly title: "詳細";
            readonly open: false;
        };
    };
    readonly pagebreak: {
        readonly feature: "pagebreak";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly include: {
        readonly feature: "include";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                path: {
                    type: string;
                };
                heading: {
                    type: string;
                };
                lines: {
                    $ref: string;
                };
            };
            additionalProperties: boolean;
            required: string[];
        };
        readonly example: '<!-- include: {"path": "a.md"} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly wide: {
        readonly feature: "wide";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                open: {
                    type: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- wide: {"open": false} -->';
        readonly overridable: false;
        readonly defaults: {
            readonly open: true;
        };
    };
    readonly cards: {
        readonly feature: "card-grid";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly map: {
        readonly feature: "map";
        readonly overridable: false;
        readonly defaults: {
            readonly arrange: "tidy";
        };
    };
    readonly "map-data": {
        readonly feature: "map";
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly compare: {
        readonly feature: "compare";
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                mode: {
                    enum: string[];
                };
                collapse: {
                    $ref: string;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- compare: {"mode": "side-by-side"} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly features: {
        readonly feature: null;
        readonly schema: {
            $id: string;
            type: string;
            properties: {};
            additionalProperties: {
                type: string;
            };
        };
        readonly example: '<!-- features: {"toc": false} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
    readonly page: {
        readonly feature: null;
        readonly schema: {
            $id: string;
            type: string;
            properties: {
                scheme: {
                    type: string;
                    enum: string[];
                };
                theme: {
                    type: string;
                    enum: string[];
                };
                toc: {
                    type: string;
                    properties: {
                        mode: {
                            type: string;
                            enum: string[];
                        };
                    };
                    additionalProperties: boolean;
                };
                media: {
                    type: string;
                    properties: {
                        width: {
                            type: string;
                            pattern: string;
                            examples: string[];
                        };
                        "max-height": {
                            type: string;
                            pattern: string;
                            examples: string[];
                        };
                    };
                    additionalProperties: boolean;
                };
            };
            additionalProperties: boolean;
        };
        readonly example: '<!-- page: {"scheme": "dark"} -->';
        readonly overridable: false;
        readonly defaults: {};
    };
};
/** マーカーの名前 */
export type MarkName = keyof typeof MARK_DEFINITIONS;
/** 機能の名前から既定を参照する表を作る */
export declare const featureDefaults: () => Record<string, boolean>;
/** 記法のマーカーの名前から機能の名前を参照する表を作る */
export declare const syntaxMarkFeatures: () => Record<string, string>;
/** マーカーの名前から今の書き方の例を参照する表を作る */
export declare const legacyExamples: () => Record<string, string>;
/** 拡張に使用できないマーカーの名前の集合を作る */
export declare const reservedDirectives: () => ReadonlySet<string>;
/** 同じ名前の拡張・設定の `libraries` で上書きできるマーカーの名前の集合を作る */
export declare const overridableMarks: () => ReadonlySet<string>;
/** マーカーの引数の既定 */
export declare const markDefaults: <Name extends MarkName>(name: Name) => (typeof MARK_DEFINITIONS)[Name]["defaults"] & Readonly<Record<string, unknown>>;
