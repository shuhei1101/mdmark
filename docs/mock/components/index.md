# コンポーネント索引

新しく追加する・変える部品のモック。

<!-- table: {"kind": "data"} -->

| コンポーネント | 説明 |
| --- | --- |
| [back-to-top](./back-to-top/index.html) | 描いた文書を一定量スクロールしたら、スクロールする場所の右下に出す先頭へ戻るボタン（通常・ホバー・フォーカス・押下と配置場所） |
| [annotation](./annotation/index.html) | ID つきで定義した注記を参照する本文と表のセルのマーカー（上付きの「※」と丸の i のアイコンの案）とツールチップ、文書の末尾の閉じた注記の一覧と戻るリンク、同じ場所の 2 つの注記、脚注・用語と並ぶときの一覧の分け方の案、map の図のノードと線のツールチップの注記の区分、記載の警告・印刷の見え方 |
| [backlinks](./backlinks/index.html) | 描いた文書を参照している文書の一覧（文書の末尾の「関連文書」のセクション） |
| [badge](./badge/index.html) | 頭に `badge:` を付けた行内のコードを描いた札と、頭の後ろが空でバッジにしない行内のコード、色の名前を頭に付けた色のバッジ |
| [callout](./callout/index.html) | 種類ごとのタイトル・色・アイコンを持つ注意書きの枠と、閉じた注意書き、種類の後ろのタイトル・開いた状態の折りたたみ（`+`）・入れ子の注意書き |
| [chart](./chart/index.html) | 系列を色と線の模様・点のマーカーの組で分けたグラフ（折れ線）と、色と塗りの模様の組で分けた棒・円、点のマーカーで分けた散布図、6 つの系列・面・積み上げの面と棒・横棒・ドーナツ・レーダー・バブル・折れ線と棒の組み合わせ |
| [claude-code-term-card](./claude-code-term-card/index.html) | Claude Code の画面の用語の下線と、ポインターで開くカード（後ろの行を隠して手前に出る・長い意味の折り返し）と、本文の後ろの番号つきの脚注、カードをオフにした状態 |
| [code-block](./code-block/index.html) | コードブロックのタイトル・行番号・行の強調と、コードの行のマーカーで分けた追加した行・削除した行・強調の行、言語に応じた色分け、言語のラベルとコピーボタン、印刷の見え方、focus・error・warning の行・インデントによる畳む・開くと `fold=`・インデントの縦線、`wrap` で折り返すブロックと利用側の `pre` への汎用の CSS で折り返さない既定 |
| [color-preset](./color-preset/index.html) | 色の名前の一覧（7 色）のバッジ・本文の文字の色・面の薄い色と、本文の文字の色の色以外の見分けの案、知らない色の名前の記載の警告 |
| [card-grid](./card-grid/index.html) | cards のマーカーで囲んだリストの項目を並べるカードの格子と、狭い画面・リンクを持たない項目・長い説明・機能を解除したとき・リスト以外の中身の記載の警告 |
| [columns](./columns/index.html) | 本文を横に 2〜3 列で並べる段組みと、狭い画面で縦に並べる・列の数が 2〜3 でない・入れ子の記載の警告 |
| [comment](./comment/index.html) | 選んだ箇所のマーカー・文字を選んだときのコメントのボタン・入力欄と保存できない通知し・吹き出しと吹き出しの編集・削除・削除の確認、箇所へ移ったマーカー、箇所が見つからないコメントの一覧 |
| [comment-margin-marker](./comment-margin-marker/index.html) | 本文の右の余白に、コメントの箇所の行の高さで配置する余白のマーカー（同じ行の箇所・吹き出しを開いている箇所・閉じた中の箇所・配置場所の案） |
| [comment-marker-overflow](./comment-marker-overflow/index.html) | 件数を出さず、余白の無い文書でも本文の右へはみ出さない余白のマーカー（変更の前後・広い幅・狭い幅・右側の目次の有無・押せる範囲・データの量の場面） |
| [comment-mark-color](./comment-mark-color/index.html) | 色の付いた文字に付けたコメントのマーカーの背景と、移った箇所の強調の案 A・B（変更の前・テーマと配色・データの量の場面） |
| [comment-markdown](./comment-markdown/index.html) | 本文を Markdown で描いたコメントの吹き出し・削除の確認・編集欄と、箇所が見つからないコメントの一覧（変更の前後・文字のまま出す HTML と見出しと表・データの量の場面） |
| [comment-overlap](./comment-overlap/index.html) | コード・複数のブロックに付けたコメントのマーカーと、範囲が重なる文字のマーカーの案 A・B・C、範囲の異なるコメントを並べる吹き出しの案 A・B（移った箇所・吹き出しを開いた箇所・編集中・削除の確認・テーマと配色・データの量の場面） |
| [comment-selection-actions](./comment-selection-actions/index.html) | `<mdmark-comments>` の文字を選んだときにコメントのボタンの直後に並べる、利用側が指定したアイコンだけのボタン（指定なし・1 件・3 件・ポインター・フォーカス・長い名前・多い・上限を超える・指定の誤り） |
| [csv-table](./csv-table/index.html) | 言語 `csv` のコードブロックを描いた表と、右端の RAW のボタンで元の CSV に切り替えた状態・マーカーの無い csv・列の数がそろわない記載の警告 |
| [details-range](./details-range/index.html) | `details` のマーカーで囲んだ範囲の折りたたみ（閉じた・開いた・長いタイトル）と、閉じのマーカーが無い記載の警告 |
| [diagram-frame](./diagram-frame/index.html) | 図のタイトル・範囲・更新日・凡例と、右上の拡大・縮小のボタン、押すと戻る倍率のボタンと移動のボタン、2 種類以上ある種類だけの凡例と凡例の項目が無い図、右下のリサイズハンドルと高さを変えた図・機能がオフの図 |
| [diagram-frame-panel](./diagram-frame-panel/index.html) | 図の右上に重ねる拡大・縮小・倍率・全画面のボタンのパネルの案（図の上に余白を取る・半透明・畳む）と、拡大した図・最大の倍率・狭い枠・縦に長い図 |
| [diagram-frame-touch](./diagram-frame-touch/index.html) | 図の枠を指で動かすときの、開いたときの倍率と、指 1 本で縦横に動かす拡大した図・ピンチで拡大した図 |
| [diagram-tooltip](./diagram-tooltip/index.html) | 図の矢印の詳細・ノードの入力・処理・出力・ノードの hint・ノードの中の用語のツールチップと、ヒントを削除した図、システムの枠と層のタイトルの hint、グラフの点・棒・円・散布図の項目のツールチップ |
| [diff-blocks](./diff-blocks/index.html) | 描いた文書の上の差分の色分けで、追加・変更したブロックと削除したブロックを段落・見出し・表の行・リストの項目・コードブロック・注意書き・長い URL ごとに、案 A（左の余白の記号）と案 B（枠と右上の札）で並べたもの |
| [diff-html-switch](./diff-html-switch/index.html) | 差分の中の埋め込んだ HTML の範囲を、ソースの色分けとプレビューの前と後で切り替える見方のボタンと、片側にだけある・変えていない・スクリプトを記載した範囲 |
| [diff-lines](./diff-lines/index.html) | 削除した行の赤と `-`・追加した行の緑と `+`・行の中で変わった単語の濃い色の差分の行・削除した行と追加した行の位置を示すミニマップと、変更が無い・比較対象のリビジョンが無い・読み込み中・一覧を取り出せない場面 |
| [diff-side-by-side](./diff-side-by-side/index.html) | 前のリビジョンを左・後のリビジョンを右に描き、変えていないブロックを同じ高さで向かい合わせる差分（広い幅）と、狭い幅の案（縦に並べる・横にスクロールする）、箇条書きの項目の記号の位置の今と修正後 |
| [compare](./compare/index.html) | 範囲の中の 2 つの文を、タブ・横並び・インラインの見せ方の切り替えで比べる部品と、コードブロックの色分けの単位の案 A・B、2 つの文が同じとき・狭い幅・データの量・記載の警告・印刷 |
| [doc-list](./doc-list/index.html) | まとめた HTML の文書の一覧（フォルダごとに 1 階層の見出しにパスを記載し、開いている文書を示す） |
| [embedded-html](./embedded-html/index.html) | マーカーの範囲のコードブロックの HTML を本文に溶け込ませて描いた場所と、チャートを含む・列より広い・機能がオフ・記載の警告の場面と、範囲の `css`・`ts` を適用した・押した後・範囲のスクリプトの機能がオフ・スクリプトを動かせない・変換のライブラリを読み込めない場面 |
| [figure](./figure/index.html) | 図と表に付ける通し番号と、番号にした参照のリンク、画像のキャプション・サイズと配置・ライトボックス・ギャラリー・テーマごとの切り替え |
| [file-tree](./file-tree/index.html) | 罫線で記載したフォルダ構成を描いた入れ子のツリーと、注釈・拡張子ごとのアイコン・ほかにもある項目・フォルダの開閉と `open=`・ASCII の罫線・元の罫線のテキストのコピー・`wrap` で折り返すツリー |
| [footnote](./footnote/index.html) | 本文の参照の場所の上付きの番号と番号のツールチップ、文書の末尾の閉じた脚注の一覧と本文へ戻るリンク、同じ脚注の複数回の参照・定義の無い参照・機能のオフ・印刷の見え方 |
| [frontmatter](./frontmatter/index.html) | 機能 `frontmatter` をオンにしたときに本文の先頭に置くフロントマターの表示（キーと値の表と yaml のコードブロックの案、閉じた・開いた・入れ子・長い値） |
| [highlighter](./highlighter/index.html) | `==text==` の蛍光ペンの既定の色と色の名前ごとの色、コメントのマーカーとの区別、知らない色の名前の記載の警告 |
| [hint](./hint/index.html) | `data-hint` を持つ要素の右上のマーカー・行内の破線の下線と、図のツールチップと同じ外観のツールチップ |
| [icon](./icon/index.html) | `icon:名前` の見出しと本文のアイコン、まとめていない名前・記載方法の誤り・Lucide に無い名前・Lucide を読み込めない通知ブロック |
| [include](./include/index.html) | `include` のマーカーで取り込んだ中身（本文と同じに描く案と取り込み元を出す案）・コードの行の範囲・取り込み先が無い・循環する記載の警告 |
| [kbd](./kbd/index.html) | `kbd:` のキーと組み合わせ・表の中のキー・文書の HTML のルビ |
| [link-card](./link-card/index.html) | URL だけの行のリンクのカードと、ファイルへのリンクだけの行の添付のカード |
| [map-diagram](./map-diagram/index.html) | Mermaid と補足で書いた map の図（全体・グループの中・閉じたグループとまとめた線・案内の最初と最後・再生の一時停止・狭い幅） |
| [map-er-state](./map-er-state/index.html) | map の ER 図・状態遷移図（テーブルの列と多重度・分類の箱・列と分類の開閉・状態遷移図の開始と終了と分岐・入れ子の状態・遷移の再生・狭い幅） |
| [map-er-toggle-direction](./map-er-toggle-direction/index.html) | map の ER 図・クラス図の開閉のボタン（枠線の無い山形・閉じたときに数を出さない）と、ER 図の関連の線のデータの印の 1 対多の向き（行が増える関連のマーカーとの同時の表示・狭い幅） |
| [map-node-shapes](./map-node-shapes/index.html) | map の図のノードに記載したアイコン・画像・円柱（構成図とアーキテクチャ図・対応の無いアイコンの名前の記載の警告）と、分岐のノードの見せ方の今と案（角の菱形のマーク・菱形・左右の端を尖らせた六角形）、狭い幅・暗い配色 |
| [map-node-text](./map-node-text/index.html) | map の図のノードの名前・種類の行・線のラベルの文字の大きさと太さ（今の見た目・案 A の太字にしない 13px と 11px・案 B の中くらいの太さ、構成図と C4 図・狭い幅） |
| [map-wire-ports](./map-wire-ports/index.html) | map の図で同じノードの同じ辺に出入りする線の端の並べ方（今の見た目・案 A の 16px 間隔・案 B の 8px 間隔、分岐から 3 本と上下の辺に 4 本と 2 本・狭い幅） |
| [map-wire-hit](./map-wire-hit/index.html) | map の図の線の押せる範囲を区間ごとの帯に分けた確認用の図（フォーカスを持つ帯と帯の幅を URL で切り替えて axe の target-size にかける） |
| [map-mindmap-tidy](./map-mindmap-tidy/index.html) | map のマインドマップの左起点の配置（案 A 親を子の並びの縦の中央・案 B 上端）と項目の枠線の内側の開閉のボタン（名前の前・後ろ）、中へ入るを除いた状態と根を中央に配置する配置 |
| [map-mindmap-item](./map-mindmap-item/index.html) | map のマインドマップの項目の枠線・文字・選び方（今の見た目・案 A の名前の上でも選ぶ・案 B の選べる場所を今のまま、短い名前と 30 文字の名前・ポインターを重ねたときと選んだときの面・狭い幅） |
| [code-block-wrap-toggle](./code-block-wrap-toggle/index.html) | コードブロックとファイルツリーの帯の折り返しのトグルボタン（マーカーの無いブロック・wrap のブロック・狭い幅・ファイルツリーの案 A と案 B） |
| [media-audio-bar](./media-audio-bar/index.html) | 埋め込んだ音声の再生バーの描いた高さと、図と祖先の overflow で切られた高さの測定 |
| [map-group-resize](./map-group-resize/index.html) | map の図のグループの右下の角のハンドル（常に出す案・ポインターを重ねたときだけ出す案・構成図のグループと ER 図の分類の箱・狭い幅） |
| [map-wire-drag-route](./map-wire-drag-route/index.html) | map の図の線を動かした後の経路（今の経路の決まりの表と、入れ子のグループをまたぐ線・回り込む線・状態遷移図・ER 図を実物で動かして確認する図） |
| [map-wire-label](./map-wire-label/index.html) | map の図の線の上の文字（今の設定の一覧と、線より長い文字の今の見た目・案 A の線の横に置く・案 B の線の長さで折り返す・案 C のノードの間を広げる、構成図の横と縦とブロック図） |
| [map-wire-packet](./map-wire-packet/index.html) | map の図のデータの印の大きさ・形状と色の変え方（今の見た目・案 A の形状・案 B の色・案 C の形状と色、出発点のノードの色、線の文字とノードの下を通す重なり） |
| [map-class-arch-c4](./map-class-arch-c4/index.html) | map のクラス図・アーキテクチャ図・C4 図（メンバーの行と関係の端の形・メンバーと namespace の開閉・service のアイコンと group と junction・要素の種類の行と境界・狭い幅） |
| [map-c4-dynamic-play](./map-c4-dynamic-play/index.html) | map の C4Dynamic の番号つきの関係の再生（実演・始める前・説明を持つ関係・閉じた境界の中の要素・両向きの関係・案内の手順を持つ図・帯を出さないコンテナ図・狭い幅） |
| [map-dim-contrast](./map-dim-contrast/index.html) | map の図で薄くした要素の文字のコントラスト（案 A・B の薄め方・C4Dynamic の再生・ER 図とクラス図と C4 の配置図の中へ入った状態・状態遷移図の再生・シーケンス図の参加者の選択と再生・狭い幅・紙のテーマのライトとダーク） |
| [map-c4-kinds](./map-c4-kinds/index.html) | map の C4 のコンテナ図・コンポーネント図・動的図・配置図（種類と技術の行・Container_Boundary・関係の番号・配置先のノードの実線の枠と開閉と中へ入る・読めない行・狭い幅） |
| [markdown-export](./markdown-export/index.html) | Markdown のコピーとエクスポートのボタン（右側の目次の頭に 2 つのボタンを配置する案と 1 つのメニューのボタンの案、ボタンの状態、コピーした後とコピーできなかったときの表示） |
| [file-tree-plain-lines](./file-tree-plain-lines/index.html) | 言語が tree でない罫線のフォルダ構成のコードブロックを、今の描き方（記載の警告とコードブロック）と案（帯をコードブロックと共通にしたファイルツリー）で並べた見本（言語 text・言語なし・罫線の行が 1 行だけ・読み取れない行・ファイルツリーにしない指定） |
| [markdown-preview](./markdown-preview/index.html) | 言語 markdown・md のコードブロックの、既定の描いた結果と帯の Raw のボタンで出す元の Markdown（押す前・ホバー・フォーカス・押した後、言語・タイトル・マーカーで既定を元の Markdown にしたブロック・コピー・機能をオフにした文書・狭い幅の見え方） |
| [map-axis-grid](./map-axis-grid/index.html) | map の軸と格子の配置の図（ガントチャート・タイムライン・Git グラフ・ジャーニー・ブロック図の配置・section と入れ子のブロックの開閉と中へ入る・選択と強調・再生・補足の layout と書き方の警告・範囲の外のコードブロック・読めない行・狭い幅） |
| [map-export-list](./map-export-list/index.html) | map の図のパネルの書き出すボタンと SVG・PNG のメニュー、一覧の表示のボタンと構成図・シーケンス図の入れ子の一覧、一覧の表示のボタンを持たない図、狭い幅 |
| [map-changes](./map-changes/index.html) | map の図のノード・グループ・線の計画した変更（追加・変更・削除）の色とバッジ、記載の警告、ダーク、狭い幅 |
| [map-band](./map-band/index.html) | map の案内・再生の帯（手順のバーだけの帯・区切りを押した手順の再生と再生し直し・バー以外を押して停止・なめらかな移動の実演・手順が多いとき・狭い幅） |
| [map-git-branch-note](./map-git-branch-note/index.html) | map の Git グラフの、説明を持つブランチの説明のマーカーを、ブランチ名の右に配置する案とブランチ名の中に配置する案（通常・選択・説明のツールチップ・データの量の場面） |
| [map-mindmap](./map-mindmap/index.html) | map のマインドマップ（根を中央に配置した木の配置・項目の形状と枝の色・枝の開閉と中へ入る・項目の選択と強調・補足の layout と書き方の警告・案内・狭い幅） |
| [map-kinds](./map-kinds/index.html) | map の図で使えるノードの種類・線の種類・グループ・データの点の一覧と、使う場面の例 |
| [media](./media/index.html) | 動画・音声の再生バーとキャプション・幅と autoplay・loop、GIF の止める・再生するボタン、表のセルの中と modal の属性の動画・音声の再生のダイアログ |
| [mermaid-diagram](./mermaid-diagram/index.html) | 言語 mermaid のコードブロックを図の枠に入れて描いた図（front matter の title のタイトル・タイトルが無いときの図の種類の名前・actor のアイコンの案・種類ごとの見本）と、mermaid を読み込めない通知ブロック・記法を解釈できない記載の警告・機能をオフにしたコードブロック |
| [plain-mermaid-style](./plain-mermaid-style/index.html) | mermaid のライブラリへ戻している mermaid のコードブロック（`style`・`classDef`・`%%{init}`・端に丸を付ける線・`::icon`・`:::`）を、今の描き方（mermaid の図）と案 A（map の図。指定を適用しない）・案 B（`style`・`classDef` の色を適用する）で並べた見本 |
| [plain-mermaid](./plain-mermaid/index.html) | map の範囲の外の mermaid のコードブロックを、今の描き方（mermaid の図）と案 A（補足の無い map の図）で並べた flowchart・sequenceDiagram・classDiagram と、map が描けない種類の gantt |
| [plain-table](./plain-table/index.html) | マーカーの無い表（既定の種類）を、今の機能（ピン止め・列の幅の変更）と案（並べ替えを加え、押したピンを色の付いた塗りにする）で並べた 3 行の表とはみ出す表、`data`・`plain` の種類 |
| [notice](./notice/index.html) | 外部ライブラリを読み込めない箇所に出す通知ブロックと、読み込み中のマーカーの場所、VS Code のプレビューで再生できない動画・音声の通知ブロック |
| [panel-alert](./panel-alert/index.html) | VS Code のプレビューのパネルに出す shadcn/ui の Alert（warning）・Button（default・outline）・Spinner と、その状態（通常・ホバー・フォーカス・狭い列・長いパス） |
| [param-control](./param-control/index.html) | スライダー・グラフ・今の値を写すボタンを組み合わせた操作できる部品と、コピーした・写せなかったの通知 |
| [preview-status](./preview-status/index.html) | VS Code 拡張機能のプレビューのパネルに出す読み込み中・描けない理由（差分の表示に対応しないバージョンを含む）と「リロード」・設定ファイルを読み込めない帯と「設定ファイルを開く」 |
| [revision-picker](./revision-picker/index.html) | 文書の右上の「変更表示」と、前と後のリビジョンを日時・label・author で選ぶ欄と、本文を取り出せない場面 |
| [row-detail](./row-detail/index.html) | 表の行の下に開閉して出す行の詳細 |
| [section](./section/index.html) | 見出しのアンカーと、見出しから開閉するセクション（h1 のセクションを含む）・右側の目次の上部のすべて展開とすべて折りたたむ・Shift を押しながらの入れ子の開閉 |
| [settings-gear](./settings-gear/index.html) | VS Code 拡張機能のプレビューから設定を開く歯車のボタン（エディタのタイトルバーの歯車と、プレビューの中の歯車とテーマのメニュー）の通常・ホバー・フォーカス・押下・メニューを開いた状態 |
| [side-toc-head](./side-toc-head/index.html) | 右側の目次の頭（すべて展開・すべて折りたたむ・ピン止めの 3 つのボタン）と、ピン止めのボタンのアイコンの案ごとの押す前・ホバー・フォーカス・押した後 |
| [side-toc-pin-position](./side-toc-pin-position/index.html) | hover の出し方の右側の目次で、ピン止めのボタンを押す前と押した後（今・修正後）の目次のブロックの位置（描く先の要素が画面の幅いっぱい・画面より狭い） |
| [side-toc-narrow-band](./side-toc-narrow-band/index.html) | 狭い幅の右側の目次のバーの固定の見せ方の今と案（先頭にだけ配置する・下へスクロール中は隠す・ボタンだけを固定する）、目次を出すボタンと本文の最初の行の重なりを避ける配置の案 |
| [steps](./steps/index.html) | 番号と線でつないだ手順と、閉じたステップ・`title=` のタイトル・読み込めない指定の記載の警告 |
| [syntax-warning](./syntax-warning/index.html) | 読み込めない指定とその修正方法を作成者へ通知する記載の警告 |
| [table](./table/index.html) | 表の種類ごとの外観と、並べ替え・絞り込み・ピン止め・閉じた表・件数の表示・列の表示の切り替え・計算ごとの集計の行・コピーの形式・行へのリンク、画面の上端と下端に留める見出し行と集計の行、狭い幅で畳む最終列、閉じた表の見出しと `title=`、列の強調と行の色、はみ出す表の既定のピン止めと `-pin`・`pin=`・`wide=`・`check=` の ✓、多段の見出し・行見出し・セルの結合と並べ替え・絞り込みの後の再結合・行見出しの列までのピン止め、押した列だけを留めて左端か右端に留めるピン止めと `table.pin: through`・複数の列の `pin=`、本文の幅に広げた表、列の見出しの右端のつまみで変える列の幅、列のボタンの案 A・B・C（アイコンだけ・隠した列の数のバッジ・設定のメニュー） |
| [table-menu-overflow](./table-menu-overflow/index.html) | 横にはみ出す表の、表のメニューのボタンの場所を、全ての行の右に取る案と見出し行の右端のみに取る案（横のスクロール・留めた列・隠した列・収まる表・`<mdmark-table>`・データの量の場面） |
| [tabs](./tabs/index.html) | 見出しの文字をタブ名にしたタブと、URL の ID が指す見出しを持つタブを選ぶ処理、閉じたタブ・`title=` のタイトル、入れ子のタブ・太字のタブ名・入れ子の閉じが足りない記載の警告 |
| [term-tooltip](./term-tooltip/index.html) | 用語と文書の別名の破線の下線・やめた言い方の波線の下線と、ポインター・フォーカスで開く用語・関連文書・代わりの用語のツールチップと、エイリアスの種類ごとのツールチップ・コマンドのコピーのボタン |
| [term-tooltip-markdown](./term-tooltip-markdown/index.html) | 意味と説明を Markdown で描いた用語・関連文書・代わりの用語・エイリアスのツールチップ（変更の前後・データの量の場面） |
| [toc](./toc/index.html) | 見出しを階層どおりに入れ子にした目次と、描いた文書の右側の目次（hover の右端の線・ピン止め、fixed のサイドバー、今いるセクションのハイライト、狭い幅の帯） |
| [tree-lines-warning](./tree-lines-warning/index.html) | 罫線のフォルダ構成を言語が tree でないコードブロックに記載したときの記載の警告（言語 text・言語なし・罫線の行が 1 行だけ・警告を止めた・狭い幅） |
| [view](./view/index.html) | マーカーの表の行を列の値ごとに並べたボードと表のビュー、切り替え・列の見出しのアイコン・表の列の絞り込み |
| [wide](./wide/index.html) | `wide` のマーカーで本文の幅を越えて広げた表と、右の目次と並ぶ・狭い画面・閉じのマーカーが無い記載の警告 |
| [mdmark-table](./mdmark-table/index.html) | アプリの画面が列の定義と行のデータを指定して描く表のカスタム要素の、通常・押せる行・セルの編集の案・行の追加・セルの中身の差し替え・データの誤りの状態、行ごとの指定・行へのフォーカス・行のキーの入力と誤り・複数の値を持つ列・入力欄を返却する列 |
| [unpressable-table](./unpressable-table/index.html) | 行を押せない表の、押せる見た目の無い行と編集できるセルのフォーカス・編集（編集できる列の有無・データの量の場面） |
| [mdmark-comment-list](./mdmark-comment-list/index.html) | 文書をまたいだコメントの一覧のカスタム要素の、通常・選択とポインター・フォーカス・本文の修正中・空・長い値・狭い幅・行の差し込み・アプリの入力欄で受ける修正・元に戻す行・文書と選んだ文字を持たないコメントのまとまり・コメントごとの場所と引用を切る行数 |
| [mdmark-view](./mdmark-view/index.html) | ビューのカスタム要素の、アプリが描くカードの中身と選択中の項目・長い値・狭い幅・列の並びと 0 件の列・切り替えと絞り込みを出さない指定・狭い幅の縦の並び・背景のドラッグ |
| [mdmark-map](./mdmark-map/index.html) | map の図のカスタム要素の、差分の色と凡例・Raw の記法・描かない種類の図の代わりの表示と通知・狭い幅 |
| [map-long-text](./map-long-text/index.html) | map の図の改行を持たない長い文字の収め方の案 A・B（グループのタイトル・Git グラフのブランチ名とタグ・section と入れ子のブロックの見出し・切れ目の無い英数字・短い文字・ダーク） |
| [map-wrapped-text](./map-wrapped-text/index.html) | map の図の折り返した長い文字の収め方の案 A・B（ノート・参加者・クラスとテーブルの名前・タイムライン・ブロック図・commit の下の文字・ジャーニーのタスク名・切れ目の無い英数字・短い文字・ダーク） |
| [map-label-overflow](./map-label-overflow/index.html) | map の図の外へはみ出す長いラベルの表示の案 A・B と、書き出した画像（7 種類の図・はみ出すラベルが無い図・広い枠と狭い枠・データの量の場面・ダーク） |
| [map-block-label](./map-block-label/index.html) | map のブロック図の線のラベルとブロックの重なりを避ける案 A・B（線より長いラベル・同じ行に続くラベル・隣り合う列・改行・縦の線・入れ子・重なりの無い図・広い枠と狭い枠・データの量の場面・ダーク） |
| [map-round-trip](./map-round-trip/index.html) | map の図の往復の線の示し方の案 A・B（左から右と上から下の図・3 つのノードを循環する図・グループを閉じた図・同じ向きに複数ある線・線の種類が異なる往復・説明のツールチップ・データの量の場面・ダーク） |
| [map-mermaid-shapes](./map-mermaid-shapes/index.html) | map の図のノードで Mermaid の形状を再現する見せ方（53 種類の形状・枠線の濃さと四角の角の案・分岐・人・名前を表示しない形状の名前の案・説明のマーカーと変更のバッジ・上から下の図・データの量の場面・ダーク） |
| [map-title-wire](./map-title-wire/index.html) | 線が通る 1 行のグループのタイトルで線を隠す案 A と見せる案 B（図の種類ごと・入れ子・1 文字のタイトル・データの量の場面） |
| [comment-close](./comment-close/index.html) | コメントの入力欄と編集欄の閉じ方の案 A・B（外側の押下・破棄の確認・閉じた後のフォーカス・保存を待つ間） |

<!-- /table -->
