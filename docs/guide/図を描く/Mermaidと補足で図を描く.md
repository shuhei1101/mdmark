# Mermaidと補足で図を描く

map のマーカー・Mermaid のブロック・補足の記載方法と、注記の参照・配置と色の上書き・案内・再生の書き方の手順

座標を記載せずに構成図とシーケンス図を描き、読者にグループの中へ入る・開閉・案内・再生で辿らせるときに実行します。

## 前提

- [文書を描く](../導入/文書を描く.md)
- 設定の `features.map` がオン（既定）。
  オフにする手順は [機能をオン・オフする](../カスタマイズ/機能をオン・オフする.md)

## 手順

### map の範囲に Mermaid を記載する

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "全体の構成"} -->

```mermaid
flowchart LR
  user(["利用側のページ"]):::outside
  subgraph lib [mdmark]
    direction LR
    mount["mount"]:::step
    subgraph read [記法の読み取り]
      direction TB
      marker["マーカーの読み取り"]:::step
      data["補足の検査"]:::step
    end
  end
  user -->|設定と Markdown| mount
  mount --> marker
  marker --> data
```

<!-- /map -->
````

`<!-- map -->` 〜 `<!-- /map -->` の範囲の `mermaid` のブロックが、座標を記載しなくても自動で配置した図になります。
`subgraph` はグループになり、入れ子の内側から配置します。
ノードを `subgraph` より先に記載しても、`subgraph` の中に ID を記載すると、そのグループに入ります（[要素が入るグループ](#要素が入るグループ)）。
描くのは Mermaid の 1 行目が `flowchart`・`sequenceDiagram`・`erDiagram`・`stateDiagram-v2`（`stateDiagram`）・`classDiagram`・`architecture-beta`・`C4Context`・`C4Container`・`C4Component`・`C4Dynamic`・`C4Deployment`・`mindmap`・`gantt`・`timeline`・`gitGraph`・`journey`・`block-beta` の図です。
範囲に入れない同じ種類の `mermaid` のコードブロックも、補足の無い map の図で描きます（[mermaidの図を描く](./mermaidの図を描く.md)）。
範囲で囲むと、補足とマーカーの引数を前提にする操作が増えます。

| 操作 | 範囲の外 | 範囲の中 |
| --- | --- | --- |
| 拡大・縮小・移動・全画面・リサイズハンドル・文字の選択とコピー | ✓ | ✓ |
| 選択と強調・移動と並べ替え・グループの開閉と中へ入る・シーケンス図の再生のバー・参加者の行の固定 | ✓ | ✓ |
| `click`・`link` の行のリンク | ✓ | ✓ |
| 図の SVG・PNG への書き出し・一覧の表示 | ✓ | ✓ |
| 説明と注記のツールチップ（補足の `notes`） |  | ✓ |
| 案内（補足の `tour`）・構成図の上の再生（補足の `plays_over`） |  | ✓ |
| 配置と色の上書き（補足の `layout`）・マーカーの引数の `focus`・`collapse` |  | ✓ |
| 計画した変更（補足の `changes`） |  | ✓ |

グループの分け方は [構成図の決まり](../書き方/構成図の決まり.mark.md#グループにするかの判定) の判定フローチャートで決めてください。
マーカーの引数（`title`・`focus`・`collapse`）は [map の引数](../書き方/記法.mark.md#map)です。

### 要素が入るグループ

ノードやテーブルが入るグループは、記載の順番によらず Mermaid と同じ規則で決まります。
2 つ以上のグループの中に同じ要素を記載したときは、図の種類ごとに次のグループに入ります。

| 図の種類 | 入るグループ |
| --- | --- |
| `flowchart` | 先に閉じた `subgraph`（入れ子では内側） |
| `erDiagram` | 先に閉じた `subgraph`。補足の `groups` に記載したテーブルは、その分類 |
| `classDiagram` | 後に記載した `namespace` |
| `stateDiagram-v2`（`stateDiagram`） | 後に記載した入れ子の状態 |
| `C4Context` などの C4 図 | 最後に記載した場所の境界 |

グループの外でもう一度記載しても、入るグループは変わりません（C4 図を除く）。

### ノードにアイコン・画像・形状を付ける

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "保存の流れ"} -->

```mermaid
flowchart LR
  user@{ icon: "fa:user", label: "利用者" }
  check{保存先を持つか}
  db[(データベース)]
  partner@{ img: "partner.png", label: "外部サービス" }
  user --> check
  check -->|持つ| db
  check -->|持たない| partner
```

<!-- /map -->
````

| 記載方法 | 見え方 |
| --- | --- |
| `{ID}@{ icon: "{名前}" }` | 種類の行にアイコンを描く。設定の `map.kinds` のアイコンより優先する |
| `{ID}@{ img: "{URL}" }` | 名前の上に高さ 28px の画像を描く。読み込めない画像は描かず、名前だけを描く |
| `{ID}[( )]`・`{ID}{ }` などの括弧の記号、`{ID}@{ shape: "{名前}" }` | 指定した形状で描く（[指定できる形状](#ノードの形状の一覧)）。四角以外は、設定の `map.kinds` の `shape` より優先する |

アイコンの名前は Lucide のアイコンの名前（`database` など）で記載してください。
`fa:user`・`logos:aws-lambda`・`mdi:account` のような外部のアイコン集の名前は、よく使用する名前を Lucide のアイコンに置き換えて描きます。
置き換えられない名前と Lucide に無い名前は既定のアイコン（箱）で描き、図の前の記載の警告と `mdmark check` の `map_unknown_icon` で通知します。
書き出した HTML には、使用したアイコンと相対パスの画像を埋めます。

#### ノードの形状の一覧

`flowchart` では、mermaid で指定できる形状を全て指定できます。
名前と別名のどちらでも、同じ形状になります。

| `shape` の名前 | 括弧の記号 | 別名 | 見え方 |
| --- | --- | --- | --- |
| `rect` | `[ ]` | `proc`・`process`・`rectangle` | 四角 |
| `rounded` | `( )` | `event` | 角の丸い四角 |
| `stadium` | `([ ])` | `terminal`・`pill` | 左右の端が半円の四角 |
| `fr-rect` | `[[ ]]` | `subprocess`・`subproc`・`framed-rectangle`・`subroutine` | 左右に縦線を持つ四角 |
| `diam` | `{ }` | `decision`・`diamond`・`question` | ひし形 |
| `hex` | `{{ }}` | `hexagon`・`prepare` | 六角形 |
| `circle` | `(( ))` | `circ` | 丸 |
| `dbl-circ` | `((( )))` | `double-circle` | 二重丸 |
| `lean-r` | `[/ /]` | `lean-right`・`in-out` | 右に傾いた平行四辺形 |
| `lean-l` | `[\ \]` | `lean-left`・`out-in` | 左に傾いた平行四辺形 |
| `trap-b` | `[/ \]` | `priority`・`trapezoid-bottom`・`trapezoid` | 下の辺が長い台形 |
| `trap-t` | `[\ /]` | `manual`・`trapezoid-top`・`inv-trapezoid` | 上の辺が長い台形 |
| `odd` | `> ]` |  | 左の辺が内側にへこんだ四角 |
| `cyl` | `[( )]` | `db`・`database`・`cylinder` | 円柱 |
| `h-cyl` |  | `das`・`horizontal-cylinder` | 横に倒した円柱 |
| `lin-cyl` |  | `disk`・`lined-cylinder` | 上に線を持つ円柱 |
| `datastore` |  | `data-store` | 上下の辺のみの四角 |
| `bucket` |  |  | バケツ |
| `bow-rect` |  | `stored-data`・`bow-tie-rectangle` | 左右の辺が左に曲がった四角 |
| `win-pane` |  | `internal-storage`・`window-pane` | 左と上に線を持つ四角 |
| `doc` |  | `document` | 下の辺が波の四角 |
| `docs` |  | `documents`・`st-doc`・`stacked-document` | 重ねた書類 |
| `lin-doc` |  | `lined-document` | 左に縦線を持つ書類 |
| `tag-doc` |  | `tagged-document` | 右下に折り目を持つ書類 |
| `flag` |  | `paper-tape` | 上下の辺が波の四角 |
| `folder` |  | `directory` | フォルダ |
| `notch-rect` |  | `card`・`notched-rectangle` | 左上の角を落とした四角 |
| `st-rect` |  | `procs`・`processes`・`stacked-rectangle` | 重ねた四角 |
| `lin-rect` |  | `lined-rectangle`・`lined-process`・`lin-proc`・`shaded-process` | 左に縦線を持つ四角 |
| `div-rect` |  | `div-proc`・`divided-rectangle`・`divided-process` | 上に横線を持つ四角 |
| `tag-rect` |  | `tagged-rectangle`・`tag-proc`・`tagged-process` | 右下に折り目を持つ四角 |
| `sl-rect` |  | `manual-input`・`sloped-rectangle` | 上の辺が傾いた四角 |
| `notch-pent` |  | `loop-limit`・`notched-pentagon` | 上の 2 つの角を落とした四角 |
| `curv-trap` |  | `curved-trapezoid`・`display` | 左がとがり、右が丸い四角 |
| `delay` |  | `half-rounded-rectangle` | 右の端が半円の四角 |
| `tri` |  | `extract`・`triangle` | 上向きの三角 |
| `flip-tri` |  | `manual-file`・`flipped-triangle` | 下向きの三角 |
| `console` |  |  | 端末の画面 |
| `browser` |  |  | ブラウザの画面 |
| `person` |  |  | 人（頭と肩の下に名前を描く） |
| `cloud` |  |  | 雲 |
| `bang` |  |  | 爆発の吹き出し |
| `text` |  |  | 枠線の無い文字 |
| `brace` |  | `comment`・`brace-l` | 左の波括弧 |
| `brace-r` |  |  | 右の波括弧 |
| `braces` |  |  | 左右の波括弧 |
| `sm-circ` |  | `start`・`small-circle` | 小さい丸（名前を描かない） |
| `fr-circ` |  | `stop`・`framed-circle` | 中に塗りつぶした丸を持つ小さい丸（名前を描かない） |
| `f-circ` |  | `junction`・`filled-circle` | 小さい塗りつぶした丸（名前を描かない） |
| `cross-circ` |  | `summary`・`crossed-circle` | バツの入った丸（名前を描かない） |
| `fork` |  | `join` | 塗りつぶした棒（名前を描かない） |
| `hourglass` |  | `collate` | 砂時計（名前を描かない） |
| `bolt` |  | `com-link`・`lightning-bolt` | 稲妻（名前を描かない） |

分岐（ひし形）のノードは、読み上げでは名前の後ろに「、分岐」と伝えます。
名前を描かない形状は、ポインターを重ねるかフォーカスすると、ツールチップに名前が出ます。
ノードは名前が形状の内側に収まる大きさになり、線の端は形状の輪郭に接します。
種類の色と計画した変更の色は、形状の輪郭に適用します。

### ノードと線の種類を設定で作る

```yaml
map:
  kinds:
    step: { label: 処理, icon: cog, shape: rounded }
    store: { label: 保存先, icon: database, shape: rect, color: purple }
    outside: { label: 外部, icon: globe, shape: pill, color: green }
  lines:
    "-.->": { dash: dashed, head: open }
    back: { dash: dotted, head: open }
  packets: { fill: ring, palette: vivid }
```

mdmark はノードの種類と線の種類を持ちません。
`map.kinds` に Mermaid のクラス名（`:::step`）ごとの種類の名前・アイコン・形状・色を、`map.lines` に線の記号（`-->`・`---` など）ごとと名前ごとの模様・太さ・矢じり・色を記載してください。
クラスを付けないノードは種類の行を空にし、設定の無い矢印は実線で描きます。
`---`・`-.-`・`===` は矢じりを付けずに描き、設定が無ければ、対になる矢印の模様・太さ・色を使用します（[矢じりの無い線](../書き方/記法.mark.md#矢じりの無い線)）。
`map.packets` でデータの印の塗り方（`fill`）と色合い（`palette`）を選んでください。既定は淡い面と濃い輪郭の `tinted` と、アクセントの文字の色の `accent`です。
印は線ごとに形状（丸・四角・ひし形・三角）と色を順に変え、速さも線ごとに少しずつ変えます。ノードに色を指定した図では、出発点のノードの色（指定の無いノードからは灰色）にします。
線のラベルが線より長いときは、線に重ねずに線の横（横の線は上、縦の線は右）に描きます。
ラベルは、ノードにもほかのラベルにも重ねません。
左右に並べる図は、ラベルが収まるように列の間隔を広げます。
重ならない場所が無いラベルは描かず、線にポインターを重ねたときのツールチップに出します。
キーの一覧は [map の設定](../設定.mark.md#map-の設定)です。

### 往復する線を 1 本にまとめる

<!-- code: {"raw": true} -->

````markdown
```mermaid
flowchart LR
  app[画面] -->|注文を送信する| api[サーバー]
  api -->|受付番号を返却する| app
```
````

`flowchart` の 2 つのノードの間を往復する線は、指定をしなくても、両端に矢じりを持つ 1 本の線になります。
ラベルは記載した順に 1 行ずつ並び、行の先頭のアイコンが線の向きを示します。

| 場面 | 見え方 |
| --- | --- |
| 1 行に収まらないラベル | 行の末尾を `…` で省略し、線のツールチップに全文を出す |
| ラベルが 5 行以上 | 始めの 3 行と「ほか {残りの数} 件」を描き、線のツールチップに全ての行を出す |
| 補足の `notes` の説明を持つ | 線のツールチップに、線ごとのラベルと説明を出す |

次の線はまとめずに、1 本ずつ描きます。

- 模様・太さ・色・矢じりの種類が異なる線
- `---` のように向きを持たない線
- 補足の `layout` で `ends` か `via` を指定した線
- 補足の `changes` の種類が異なる線

1 本ずつ描かせる場合は、どちらかの線に `map.lines` の別の種類を指定するか、補足の `layout` で `ends` を指定してください。

### 補足で説明・案内・上書きを付ける

<!-- code: {"raw": true} -->

```markdown
<!-- map-data: {
  "version": 1,
  "notes": {"data": {"text": "version と機能ごとのキーをスキーマで検査する"}},
  "walkthroughs": [
    {"title": "mount に渡す", "text": "設定と Markdown を mount に渡す", "nodes": ["user", "mount"]},
    {"title": "補足を検査する", "text": "記法の読み取りの中で補足を検査する", "nodes": ["marker", "data"], "enter": "read"}
  ],
  "layout": {
    "read": {"color": "blue"},
    "mount->marker": {"packet": {"color": "source", "shape": "diamond"}},
    "data": {"justify": "start"}
  }
} -->
```

補足は範囲の中に `<!-- map-data: {JSON のオブジェクト} -->` で 1 つ記載してください。

| キー | 付くもの |
| --- | --- |
| `notes` | ノード・線・グループのタイトルのマーカーと線のラベルにポインターを重ねたときのツールチップと、再生の帯の説明。線のツールチップはラベルの上で出し、線そのものの上では出さない（ラベルの置き場所が無くラベルを描かない線だけは、線の上で出す）。`annotations` に注記の ID を並べると、ツールチップの説明の下に注記を出す |
| `walkthroughs` | 図の下の手順のバーで手順を選んで繰り返す案内。手順ごとにノードを強調し、強調するノードどうしの線にデータの印を流す |
| `layout` | ノード・グループ・線の ID ごとの色・並び・寄せ方・座標・幅・最初に閉じるか・線の種類・データの印・線の端の辺・経由点 |
| `changes` | ノード・グループ・線の ID ごとの計画した変更（追加・変更・削除）の色とバッジ |

上書きの無い部分は自動の配置のままです。
文字の値の中に `--` をそのまま記載しないでください（HTML コメントを閉じてしまう）。値に `--` を持つときは、2 つ目の `-` を JSON の Unicode エスケープで `-\u002d` と記載してください。
キーの一覧は [補足のキー](../書き方/記法.mark.md#補足のキー)です。

ノードや線に注意書きを付けるときは、本文の注記（[注記](../書き方/記法.mark.md#注記)）を定義し、`notes` の `annotations` で ID を参照してください。
`text`（説明）を持たないノード・線にも付けられます。

<!-- code: {"raw": true} -->

```markdown
<!-- map-data: {"version": 1, "notes": {"judge": {"text": "入力の値を判定の条件と比べる", "annotations": ["cond"]}, "e1": {"annotations": ["cond"]}}} -->

※[cond]: 条件を満たさないときは次の工程へ進む。
```

`text` はノードや線の概要、注記は複数の場所から参照する注意書きに使い分けてください。
注記は文書の末尾の注記の一覧にも並び、一覧の戻るリンクでノードや線のツールチップへ戻ります。

### 計画した変更を示す

<!-- code: {"raw": true} -->

```markdown
<!-- map-data: {"version": 1, "changes": {"cache": {"type": "added"}, "mount": {"type": "changed"}, "legacy": {"type": "removed"}}} -->
```

補足の `changes` に、ノード・グループ・線の ID ごとの `{"type": …}` を記載すると、その要素に計画した変更を示します。

| `type` | 描き方 |
| --- | --- |
| `added` | 差分の追加の色の枠線・線と「追加」のバッジ |
| `changed` | 色の名前 `orange` の枠線と「変更」のバッジ |
| `removed` | 差分の削除の色の破線の枠線・線、取り消し線の名前と「削除」のバッジ。図から削除せずに配置したまま描く |

変更の色は、同じ要素の `layout` の `color` と種類の色より優先します（種類のアイコンと名前の行は種類の色のまま）。
使用できるのは `flowchart`・`erDiagram`・`stateDiagram-v2`・`classDiagram`・`architecture-beta`・C4 図で、ほかの図の種類と、ER 図の列・クラス図のメンバーを指すキーは記載の警告にします。

### ノードにリンク先を持たせる

`flowchart` に `click {ID} "{リンク先}"` の行を記載すると、そのノードの全体がリンクになります。
`classDiagram` の `click {クラス} href "{リンク先}"`・`link {クラス} "{リンク先}"` の行も、そのクラスの全体をリンクにします。

```mermaid
flowchart LR
  spec[仕様]
  click spec "https://example.com/spec"
```

リンク先は `http`・`https`・`mailto` と相対パスだけです。
ほかのリンク先は図の前に記載の警告が出て、そのノードはリンクになりません。

設計書の参照 `click {ID} "id:{ID}#{項目のパス}"`（`href` を挟む書き方と、`classDiagram` の `link {クラス} "id:{ID}#{項目のパス}"` も同じ）は、利用側が `mount` の `resolveIdLink` に `id:` を URL に変える関数を指定したときだけリンクになります（[mount の引数](../API.mark.md)）。
関数は `id:` を含む値を受け取り、開く URL を返却します。
返却した URL も同じ許可で確認し、関数を指定しない・URL を返却しない・例外を投げたときは、ほかの許可しないリンク先と同じく記載の警告にします。
同じ関数は本文の `[名前](id:...)` のリンクにも適用します。
`mdmark check` は、既定では `id:` のリンク先をずれにしません。
`resolveIdLink` を指定しない場合は、設定の `check.map.idLinks.mode` を `warn` にすると、リンクにならない `id:` を点検で検出できます（[点検する](../書き出す/点検する.mark.md)）。

### 座標で記載した図を map へ書き換える

廃止した `flow`・`sequence` の範囲は、`mdmark upgrade` が map の範囲へ書き換えます（[バージョンを上げる](../導入/バージョンを上げる.md)）。
システムの枠と層は入れ子の `subgraph`、ノードの種類は Mermaid のクラス、`flow` 以外の線の種類は補足の `layout` の `line`、ノードの `sub`・`io`・`hint` と線の `tip` は補足の `notes` になり、使用していた種類は設定の `map.kinds`・`map.lines` に追記されます。
範囲と更新日と `stickyTitles` は写さず、移行の報告に挙がります。

廃止した `er` の範囲も、`mdmark upgrade` が `erDiagram` の map の範囲へ書き換えます。
テーブル・列（型・名前・PK・FK・説明）・関係（多重度・ラベル）をコピーし、関係はテーブルの物理名（`name`）で指します。
論理名（`label`）は補足の `notes` のテーブルの説明の先頭、題（`title`）は map のマーカーの引数 `title`、畳んだテーブル（`folded`）は補足の `layout` の `collapsed` になります。
テーブルの種類（`kind`）・色（`color`）・列の `nn`・範囲・更新日と座標は写さず、写さない値は移行の報告に挙がります。
Mermaid の記法で記載できない名前を持つ範囲と、物理名が重なる範囲は書き換えずに、移行の報告に挙がります。

### シーケンス図を構成図の上で再生する

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "描くまでの流れ"} -->

```mermaid
sequenceDiagram
  participant user as 利用側のページ
  participant mount as mount
  user->>+mount: 設定と Markdown
  loop map の範囲ごと
    mount->>mount: 図にする
  end
  mount-->>-user: 描いた文書
```

<!-- map-data: {"version": 1, "plays_over": 1, "notes": {"1": {"text": "map の範囲の Markdown と印の引数"}}} -->

<!-- /map -->
````

図の下の手順のバーでメッセージを 1 通ずつ選んで繰り返し再生し、`plays_over` で指した構成図（文書の中の map の番号）の、同じ ID のノードの上でも強調します。
`rect` の直前に `%% block: 名前` を記載すると、名前の無いブロックに名前を付けられます。

### ER 図を描く

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "記録の構造"} -->

```mermaid
erDiagram
  顧客 {
    int id PK
    string メール UK "ログインに使用する"
  }
  注文 {
    int id PK
    int 顧客ID FK "参照: 顧客.id"
  }
  顧客 ||--o{ 注文 : "注文する"
```

<!-- map-data: {"version": 1, "notes": {"注文.顧客ID": {"text": "注文した顧客"}, "r1": {"text": "顧客 1 人が注文を 0 件以上持つ"}}, "groups": {"記録": {"title": "記録", "tables": ["注文"]}}} -->

<!-- /map -->
````

テーブルは列の行（キー・名前・型）を持つノードになり、関連の線は FK の列の行から引き、両端に多重度を出します。
関連の線のデータの印は、多重度の多い側（`}|`・`}o`・`|{`・`o{` の端）から少ない側へ流れます。両端が同じ側の関連は、記載の左のテーブルから右のテーブルへ流れます。
関連の端につなぐ列は、コメントが `参照: {テーブル}.{列}` の FK の列、相手のテーブル名で始まる名前の FK の列、PK の列の順に選びます。
補足の `groups` で、テーブルを分類のグループにまとめてください。
補足の ID は、テーブル名・`{テーブル}.{列}`・関連の記載順の `r{番号}`です。

### 状態遷移図を描く

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "作業の状態"} -->

```mermaid
stateDiagram-v2
  [*] --> 下書き
  下書き --> 下書き : 保存する
  下書き --> 実行中 : 提出する
  state 実行中 {
    [*] --> 処理
    処理 --> [*]
  }
  実行中 --> [*]
  note right of 下書き : 担当者が編集する
```

<!-- map-data: {"version": 1, "notes": {"t3": {"text": "提出すると編集できない"}}} -->

<!-- /map -->
````

開始は黒丸、終了は二重丸、`<<choice>>` はひし形、入れ子の状態はグループ、`note` は破線でつないだノートのノードになります。
入れ子の状態そのものへの遷移は中の開始へつなぎ、中に `[*]` が無ければ開始・終了を補います。
補足に `walkthroughs` が無いときは、図の下の帯で遷移を記載順に 1 本ずつ再生します。
補足の ID は、状態の ID・遷移の記載順の `t{番号}`です。

### クラス図を描く

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "型の構成"} -->

```mermaid
classDiagram
  namespace 形状 {
    class 図形 {
      <<interface>>
      +面積() float
    }
    class 円 {
      -半径 float
      +面積() float
    }
  }
  class 図面 {
    +追加(図形 g) void
  }
  円 ..|> 図形
  図面 "1" o-- "*" 図形 : 持つ
```

<!-- map-data: {"version": 1, "notes": {"図形.面積": {"text": "単位は平方ピクセル"}, "r2": {"text": "図面は図形を並べる"}}} -->

<!-- /map -->
````

クラスは、名前の行と、区切り線で分けた属性とメソッドの区画を持つノードになります。
`<<…>>` は名前の右上の `«…»`（長い種類は末尾を省略し、全文をツールチップに出す）、`~T~` は名前とメンバーの型の `<T>`（`dict~str, list~int~~` は `dict<str, list<int>>`）、静的（`$`）は下線、抽象（`*`）は斜体で描きます。
関係の線は矢じりを持たず、記号の側の端に形（継承と実現は白抜きの三角、合成は黒のひし形、集約は白のひし形、関連と依存は開いた矢じり）を、端の近くに多重度を出します。
`namespace` はグループ、`note for` は破線でつないだノートのノードになります。
補足の ID は、クラス名・`{クラス名}.{メンバー名}`・`namespace` の ID・関係の記載順の `r{番号}`です。

### アーキテクチャ図を描く

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "配置の構成"} -->

```mermaid
architecture-beta
  group app(server)[アプリ]
  service web(internet)[利用者のブラウザ]
  service api(server)[API サーバー] in app
  service worker(server)[ジョブ] in app
  service db(database)[データベース]
  web:R --> L:api
  api:B -- T:worker
  api{group}:R -- L:db
```

<!-- map-data: {"version": 1, "notes": {"r2": {"text": "時間の掛かる処理をジョブへ渡す"}}} -->

<!-- /map -->
````

service はアイコン（`cloud`・`database`・`disk`・`internet`・`server`）と名前のノード、group はアイコンと名前のタイトルを持つグループ、`junction` は小さい点になります。
service と group のアイコンには、`logos:aws-lambda` のような外部のアイコン集の名前も記載できます（置き換え方は [ノードにアイコン・画像・形状を付ける](#ノードにアイコン画像形状を付ける) と同じ）。
左から右へ配置し、上下の辺（`T`・`B`）でつなぐ 2 つは同じ段に縦に並べます。
別の group にある 2 つは、同じ段に並ばない場合があります。
線は指定の辺の中ほどから出て、指定の辺の中ほどへ入ります。
`{group}` を付けた端は、その service を含む group の枠の辺から出ます。
補足の `layout` の `ends` は、Mermaid の辺の指定より優先します。
補足の ID は、service・group・junction の ID・線の記載順の `r{番号}`です。

### C4 図を描く

<!-- code: {"raw": true} -->

````markdown
<!-- map -->

```mermaid
C4Context
  title 注文のシステムの全体
  Person(customer, "顧客", "商品を注文する人")
  System_Boundary(shop, "通販") {
    System(store, "注文のシステム", "注文と支払いを受け付ける")
    System(stock, "在庫のシステム", "在庫の数を持つ")
    SystemDb(orders, "注文のデータベース", "注文と明細を保存する")
  }
  System_Ext(pay, "決済代行", "カードの決済")
  Rel(customer, store, "注文する", "HTTPS")
  Rel_D(store, orders, "保存する")
  Rel_R(store, stock, "在庫を引き適用する")
  Rel(store, pay, "決済する")
```

<!-- map-data: {"version": 1, "notes": {"store": {"text": "注文の受付から通知までを持つ"}}} -->

<!-- /map -->
````

要素（`Person`・`System`・`SystemDb`・`SystemQueue` とその `_Ext`）は、種類の行・名前・説明を持つノードになります。
`SystemDb` はデータベースのアイコン、`SystemQueue` は角の丸い横長の形、`_Ext` は灰色の面と種類の行の `External` で描き分けます。
境界（`Enterprise_Boundary`・`System_Boundary`・`Boundary`）は、名前と種類のタイトルを持つ破線のグループになります。
上から下へ配置し、`Rel_R`・`Rel_L` の相手は同じ段の右・左、`Rel_D`・`Rel_U` の相手は下・上の段に配置します。
別の境界にある 2 つは、同じ段に並ばない場合があります。
関係のラベルの後ろに `[{技術}]` を出します。
`title` の行は、マーカーに `title` が無いときの図の枠のタイトルになります。
補足の ID は、要素・境界・配置先のノードの別名（第 1 引数）・関係の記載順の `r{番号}`です。

1 行目を `C4Container`・`C4Component`・`C4Dynamic`・`C4Deployment` にした図も、同じ記載方法と操作で描きます。

```mermaid
C4Deployment
  title 注文のシステムの配置
  Deployment_Node(cloud, "クラウド", "AWS") {
    Node_L(app, "アプリのサーバー", "ECS Fargate") {
      Container(api, "注文の API", "Node.js", "注文と支払いを受け付ける")
    }
    Node_R(dbnode, "データベースのサーバー", "RDS") {
      ContainerDb(db, "注文のデータベース", "PostgreSQL")
    }
  }
  Rel(api, db, "保存する", "SQL")
```

| 種類 | 加わる記載 | 描き方 |
| --- | --- | --- |
| `C4Container` | `Container`・`ContainerDb`・`ContainerQueue` とその `_Ext`、`Container_Boundary` | 種類の行に技術の引数を `[Container: Node.js]` のように出す。`Container_Boundary` は「{名前}［Container］」の破線のグループ |
| `C4Component` | `Component`・`ComponentDb`・`ComponentQueue` とその `_Ext` | 種類の行を `[Component: {技術}]` にする |
| `C4Dynamic` | `RelIndex` | 関係のラベルの前に記載の順の番号を出す。`RelIndex` の第 1 引数は Mermaid と同じく番号にしない。補足に `walkthroughs` が無いときは、図の下の帯で関係を番号の順に 1 本ずつ再生し、帯のタイトルを「{番号}: {元の要素} → {先の要素}：{ラベル}」（`BiRel` は `↔`）、説明を補足の `r{番号}` の説明にする |
| `C4Deployment` | `Deployment_Node`・`Node`・`Node_L`・`Node_R` | 配置先のノードを「{名前}［{種類}］」の実線のグループにし、入れ子にできる。`Node_L`・`Node_R` は兄弟の左・右に配置する |

読み取れない行は描くのを止めずにスキップし、図の前の書き方の警告に行番号と行の文字を出します。

### マインドマップを描く

<!-- code: {"raw": true} -->

````markdown
<!-- map: {"title": "企画の論点"} -->

```mermaid
mindmap
  root((企画の論点))
    a1[目的]
      利用者を増やす
      継続して使用してもらう
    (体制)
      課題
        人手が足りない
      ))担当の割り当て((
    )予算(
      課題
        見積もりが粗い
```

<!-- map-data: {"version": 1, "notes": {"a1": {"text": "利用者の数と、続けて使う割合の 2 つで測る"}, "人手が足りない": {"text": "開発 2 名・デザイン 0 名"}}, "layout": {"a1": {"color": "purple"}}} -->

<!-- /map -->
````

字下げの深さで親子を決め、根を図の左端に配置し、子を親の右へ記載順に上から並べて、親を子の並びの縦の中央に配置します。
根を図の中央に配置し、根の子（枝）を記載順に左右へ振り分けて深い項目ほど外へ並べるときは、マーカーに `"arrange": "radial"` を記載してください（[map](../書き方/記法.mark.md#map)）。
項目は記載した形状（`[ ]` は四角、`( )` は角の丸い四角、`(( ))` は丸、`)) ((` はバン、`) (` は雲、`{{ }}` は六角形）で描き、形状の指定の無い項目は枝の色の枠線を持つ角の丸い四角で描きます。
親と子は曲線でつなぎ、枝ごとに線と縁の色（`blue`・`green`・`orange`・`purple`・`red`・`yellow` の順）を分けます。
`::icon()` の行と `:::` のクラスは描きません。
根より浅いか同じ字下げの行（2 つ目の根）は記載の警告にし、スキップします。

補足の ID は、項目の ID（`a1[目的]` の `a1`）か、ID を持たない項目の表示する文字です。
ID を持たない同じ文字の項目が 2 つ以上あるとき、その文字を補足のキーにするとどの項目にも適用せず、記載の警告にします。項目に ID を記載して ID で指してください。
補足の `layout` は `color` と `collapsed` だけを適用します。
項目はドラッグで動かさず、並び順は Mermaid の行の順で変えてください。
マインドマップは中へ入る操作を持ちません。
マーカーの `focus` は、その項目の祖先を開いて項目を表示する枠の中へスクロールする指定になり、補足の `walkthroughs` の `enter` は適用せずに記載の警告にします。

### ガントチャート・タイムライン・Git グラフ・ジャーニー・ブロック図を描く

<!-- code: {"raw": true} -->

````markdown
<!-- map -->

```mermaid
gantt
  title リリースの計画
  dateFormat YYYY-MM-DD
  excludes weekends
  section 準備
    要件を決める :done, req, 2026-11-02, 3d
    設計する :active, des, after req, 4d
  section 開発
    実装する :crit, imp, after des, 5d
  section 公開
    リリース判定 :milestone, rel, after imp, 0d
```

<!-- map-data: {"version": 1, "notes": {"imp": {"text": "5 種類の読み取りと配置を実装する"}}, "layout": {"rel": {"color": "purple"}, "公開": {"collapsed": true}}} -->

<!-- /map -->
````

| 図 | 配置 |
| --- | --- |
| `gantt` | 上の日付の軸に沿って、タスクを記載順に 1 行ずつ開始日から終了日までの棒で描く。`after` は前のタスクの終了日から始め、`excludes weekends` では土日を数えない。`done`・`active`・`crit`・`milestone` を描き分け、今日の日付に縦の線を描く（`todayMarker off` で描かない） |
| `timeline` | 期間を記載順に左から右へ並べ、出来事を期間の下に記載順に並べる |
| `gitGraph` | ブランチごとの横の線に、commit を記載順に左から右へ並べる。`HIGHLIGHT`・`REVERSE`・merge・cherry-pick を描き分け、`tag:` を札に出す |
| `journey` | タスクを記載順に左から右へ、点数が高いほど上に表情の顔で並べ、図の下に人の凡例を出す |
| `block-beta` | `columns` の列の数の格子に記載順に並べる。幅 `:{数}` は列数分を占め、`space` は空ける。入れ子の `block:{ID}` 〜 `end` は中の `columns` で格子を再作成する |

`section` と入れ子のブロックは、グループと同じく開閉と中へ入るができます。
閉じた section は「{名前}（{種類} {数} 件）」の 1 つの項目（ガントチャートは 1 本の棒、タイムラインは期間 1 つ分の幅、ジャーニーは点数の平均の高さ）になり、閉じた入れ子のブロックは記載した幅のまま 1 行の高さになります。
中へ入るとその中の項目だけを再配置し、ガントチャートは日付の軸をその section の期間に縮めます。
ガントチャート・タイムライン・Git グラフ・ジャーニーは、補足に `walkthroughs` が無いときは、図の下の帯で記載順（ガントチャートは開始日の順）に 1 つずつ再生します。
`title` の行は、マーカーに `title` が無いときの図の枠のタイトルになります。

ブロック図の線のラベルは、横の線では線の上、縦の線では線の右に、全文を描きます。
ブロックやほかのラベルに重なる場合は、ラベルを折り返し、列と行の間隔を広げます。
入れ子のブロックを閉じても、ほかのブロックの列の位置は変わりません。

補足の ID は、ID を記載した項目（タスクの ID・commit の `id:`・ブロックの ID）は ID、記載しない項目は表示する文字です（タスク名・期間と出来事の文・commit の `msg:`）。
`id:` も `msg:` も持たない commit は記載順の `c{番号}`、section は名前、Git グラフのブランチはブランチ名で指します。
同じ文字の項目・同じ名前の section を指すキーはどの項目にも適用せず、記載の警告にします。項目に ID を記載するか、section の名前を分けてください。
補足の `layout` は `color` と `collapsed` だけを適用し、座標と並び順は記載の警告にします。
項目はドラッグで動かさず、並び順は Mermaid の行の順で変えてください。

Git グラフのブランチには、ブランチ名をキーにして次の補足を記載できます。

| 補足 | 結果 |
| --- | --- |
| `notes` | ブランチ名の右に説明のマーカーを配置し、ポインターを重ねるか、フォーカスするか、タップすると説明と注記を出す |
| `layout` の `color` | ブランチの線・ブランチ名・commit の丸・合流する線をその色で描く。`color` を記載した commit は、commit の色で描く |
| `walkthroughs` の `nodes` | ブランチ名を押したときと同じ範囲を強調する |

commit とブランチ名が同じ文字のとき、キーは commit を指します。
Git グラフは中へ入る・閉じる操作を持たないため、マーカーの `focus`・補足の `walkthroughs` の `enter`・`layout` の `collapsed` は適用せず、記載の警告にします。
commit を 1 つも持たないブランチを指すキーも、図に描かないため記載の警告にします。

### 読者ができること

| 操作 | 結果 |
| --- | --- |
| グループのタイトルを押す | そのグループの中だけを再配置し、外を薄く残す。右上の戻るボタンか Esc で外へ戻る |
| 開閉のボタンを押す | グループを閉じて 1 つのノードにし、中への線を 1 本にまとめる。Shift を押すと中のグループもまとめて開閉する |
| ノード・線を押す | そのノードと線のほかを薄くし、線にデータの印を流す |
| ノード・グループのタイトルの行と左・右・下の縁・線の区間をドラッグする | 位置を変える。ドラッグしている間は図の枠も文書もスクロールしない。線の区間は動かした位置を保ち、前後をノードの辺まで直角につなぎ直す（接続先のノードの端より外へ動かすと、越えた側の辺へ回り込む）。同じ線を続けて動かしても、前に動かした距離を保つ。右上の「配置と選択を元に戻す」で自動の配置に戻す |
| グループの右下の角をドラッグする | グループの大きさを変える。中のノードより小さくはならない。角にフォーカスして矢印キーを押すと 8px（Shift で 32px）ずつ変える |
| 帯の手順のバーの区切りか左右の矢印を押す | その手順へ移り、停止するまで繰り返す。今の手順の区切りは、押した時点で全体が塗られる。倍率は変えず、強調するノードが見えていなければ（拡大しているときは常に）強調するノードが中央に来るように図がなめらかに移る。同じ区切りをもう一度押すと、その手順の最初から。状態遷移図は遷移、`C4Dynamic` は関係を 1 本ずつ選ぶ。閉じた境界の中の要素への関係は、その境界を強調する |
| 帯のバーの外・図の空いた場所を押すか、バーで Esc を押す | 案内・再生を止めて、始めた図と倍率に戻す。図の空いた場所で 4px 以上動かしたときは止めない |
| ER 図のテーブルの開閉のボタンを押す | 列を閉じて、テーブル名の 1 行にする |
| ER 図のテーブルを 2 つ押す | 2 つをつなぐ最短の経路を全て残し、1 の側から多の側へたどる関連に「×n」のマーカーを付ける。マーカーにフォーカスすると、行が増える理由を出す |
| 状態遷移図の状態を押す | その状態に入る遷移と出る遷移のほかを薄くする |
| クラス図のクラスの開閉のボタンを押す | メンバーを閉じて、クラス名の 1 行にする |
| シーケンス図の図の中を縦に動かす・文書をスクロールする | 参加者の行を、図の中では表示する枠の上端、文書のスクロールでは画面の上端に留める。図の下端が過ぎると一緒に画面の外へ出る |
| クラス図のクラス・アーキテクチャ図の service・C4 図の要素を押す | 1 つならつながる線と相手、2 つならつなぐ最短の経路のほかを薄くする |
| マインドマップの項目の枠線の内側の名前の前にある開閉のボタンを押す | その項目の子孫を閉じ、項目の右上のバッジに子孫の数を出す。項目の選択は変わらない |
| マインドマップの項目の名前の周りか枠線を押す | 根からその項目までの道筋と子孫のほかを薄くする |
| ガントチャート・タイムライン・ジャーニーの section、ブロック図の入れ子のブロックの開閉と中へ入るボタンを押す | 1 つの項目に閉じる・その中だけを再配置して図の上端に「全体 › {名前}」を出す |
| ガントチャートのタスクを押す | `after` でつながる前後のタスクのほかを薄くし、つながりの線を出す |
| タイムラインの期間・出来事を押す | その期間と出来事のほかを薄くする |
| Git グラフのブランチ名・commit を押す | そのブランチの commit と入った commit、その commit の祖先のほかを薄くする |
| ジャーニーの凡例の人・タスクを押す | その人のタスクを線でつなぎ、ほかを薄くする |
| ブロック図のブロックを押す | 構成図のノードと同じく、つながる線と相手のほかを薄くする |
| 右上のパネルの書き出すボタンを押して「SVG」「PNG」を選ぶ | 今の開閉のまま、倍率と表示する位置に依らず等倍の図の全体（図の端より外へはみ出すラベルを含む）を `{図の枠のタイトル}.svg`・`.png`（PNG は 2 倍の画素数）で保存する。大きすぎて PNG にできない図は、SVG で書き出すよう知らせる |
| 右上のパネルの一覧の表示のボタンを押す | 構成図はグループとノードの入れ子、シーケンス図はメッセージの記載順の一覧に替える。↑・↓ で項目を移り、→・← でグループの項目を開閉する。もう一度押すと、倍率・位置・開閉を保った図に戻す。マインドマップと軸と格子の配置の図には無い |

中へ入った状態と開閉は再描画しても保ちます。利用側のページが文書を見分けるキー（[文書を見分けるキーを指定する](../導入/文書を描く.md#文書を見分けるキーを指定する)）を指定すると、開閉・動かした位置・グループの大きさを、同じタブの中で再読み込みしても、別の文書へ移って戻っても保ちます。全画面でも同じ操作ができ、開閉・位置・グループの大きさは元の図と共有します。中へ入ったグループは URL のクエリ文字列 `map-{図の番号}` にも保ちます。マインドマップはクエリ文字列を参照も記載もしません。
線やメッセージのラベルが図の端より外へはみ出す場合は、ラベルの全体が入る大きさまで図を広げます。左か上へはみ出す場合は、その分だけ図の全体を右か下へずらします。
拡大・縮小・全画面・リサイズハンドルは [図を描く](./図を描く.md#読者ができること) と同じです。

## 反映

即時です。
`mount` と `update` で描くたびに、map の範囲から再配置します。
`render` が返却する HTML 文字列は図にせず、Mermaid のソースのコードブロックのまま返却します。

## 確認

#### 図が描かれている

```js
[...document.querySelectorAll(".mdmark figure.mdmark-diagram")].map((f) => f.dataset.diagram)
```

記載した順に `map` が出ます。

#### 記載方法を誤ったとき

Mermaid の読み取れない行・補足の誤り・補足が指す無い ID・設定に無いクラスと線の名前は、図の上の `記載の警告` のブロックに修正方法つきで並び、読み取れた部分を図にします。
範囲の外のコードブロックも、読み取れない行を `記載の警告` にし、読み取れた部分を図にします（mermaid の図には戻さない。[mermaidの図を描く](./mermaidの図を描く.md)）。
`mdmark check` は、同じ誤りとマーカーの知らないキーを `map_*` のずれで返却します（[点検する](../書き出す/点検する.mark.md)）。

外観と操作は [描いた図を確認する](./描いた図を確認する.mark.md) の手順で確認してください。

## 元に戻す

範囲のマーカーと補足を削除してください。
`mermaid` のブロックは補足の無い map の図として描かれます。
map の図を描く機能ごと止めるときは、`features.map` をオフにしてください（範囲の外の `mermaid` のコードブロックも mermaid の図で描く）。
