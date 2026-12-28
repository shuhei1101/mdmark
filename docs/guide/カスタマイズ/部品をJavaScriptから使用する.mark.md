# 部品をJavaScriptから使用する

利用側のページと拡張のモジュールから部品を描く関数を呼ぶ手順と、コメントの読み込みと保存の関数の指定方法

文書のマーカーを使用せずに、自分のページのデータからビューを描くとき、利用側が記載した要素にコメントを付けられるようにするとき、拡張のマーカーの場所に mdmark のビューを描くときに実行します。
文書に記載した任意のスクリプトは動きません。
動くのは mdmark の部品と、利用側が登録した拡張だけです。

アプリの画面の一覧を表で描くときは、[表をカスタム要素で使用する](./表をカスタム要素で使用する.mark.md) の `<mdmark-table>` を使用してください。
アプリの画面のデータからビュー・コメント・グラフ・操作できる部品・map の図を描き、操作をイベントで受け取るときは、[部品をカスタム要素で使用する](./部品をカスタム要素で使用する.mark.md) の要素を使用してください。

## 前提

- [文書を描く](../導入/文書を描く.md)
- 拡張のモジュールから呼ぶときは [拡張を登録する](./拡張を登録する.md)
- TypeScript で記載するときは、配布物を読み込んだタグと同じタグの `dist/` にある型定義（`index.d.ts` と、それが読み込む `.d.ts`）を配置する

## 手順

### ビューを描く

#### `mountView` を呼ぶ

```js
import { mountView } from "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{バージョン}/dist/index.js";

const handle = await mountView({
  el: document.querySelector("#tasks"),
  columns: ["タイトル", "状態", "担当"],
  items: [
    { タイトル: "配色の変数を洗い出す", 状態: "未着手", 担当: "佐藤" },
    { タイトル: "余白の変数を決める", 状態: "進行中", 担当: "鈴木" },
  ],
  group: "状態",
  filter: { 担当: "select" },
});
```

要素の中に、文書のビューのマーカーで描いたものと同じ外観と操作のビューを描きます。
要素の中身は空にして、class `mdmark` の要素を 1 つ配置し、その中に描きます。
列名と項目の値は文字として出し、HTML として解釈しません。

<!-- table: {"kind": "data"} -->

| 引数 | 必須 / 任意 | 説明 |
| --- | --- | --- |
| `el` | 必須 | 描く先の要素 |
| `columns` | 必須 | 列名の配列。表形式のビューの列の並びになる。1 つ以上で、空の文字列と重なりを持たない |
| `items` | 必須 | 項目の配列。列名をキーにして文字列の値を持つオブジェクト。並びは表の行の順で、キーが無い値は空にする |
| `group` | 任意 | ボード表示で列に分ける列名。省くとボード表示を持たず、表形式のビューだけを描く |
| `default` | 任意 | 描いた直後に出すビュー（`"board"` か `"table"`）。省くと、`group` があればボード表示、無ければ表形式 |
| `filter` | 任意 | 表形式のビューで絞り込みを付ける列名と種類（`select`・`text`・`date`）のオブジェクト |
| `icons` | 任意 | ボードの列の見出しの値からアイコンの名前を参照するオブジェクト。既定のアイコンに重ねて上書きする |

<!-- /table -->

ビューの操作は、文書のビューのマーカーと同じです（[ビューとコメントを使用する](../記載する/ビューとコメントを使用する.mark.md)）。
アイコンの名前は、[ボードの列の見出しのアイコン](../記載する/ビューとコメントを使用する.mark.md#ボードの列の見出しのアイコンを変える) の使用できるアイコンから選んでください。
戻り値は `Promise<{ destroy }>` で、部品のモジュールを読み込み、ビューを描いてから解決します。
型 `MdmarkViewOptions` と `MdmarkViewHandle` は、型定義 `dist/index.d.ts` に書き出して配布物と一緒に配ります。

#### 片付ける

```js
handle.destroy();
```

`destroy` は要素の中を空にして、ビューの操作と、絞り込みのドロワーを開いている間だけ受け取る `document` のイベントを削除します。
2 回目以降は何もしません。
同じ要素へもう一度 `mountView` を呼ぶと、前のビューを片付けてから描きます。

#### 引数の誤りと読み込みの失敗を知る

`el` が要素でない、`columns` が空か重なりを持つ、`items` が配列でない、`group`・`filter` の列名が `columns` に無い、`icons` に使用できない名前がある、などの誤りは、`mountView` が `TypeError` を同期で投げます。
メッセージに誤った引数の名前が入り、要素は書き換えません。
ビューの部品のモジュールを読み込めないか、[上限の時間](#部品のモジュールを待つ時間を変える) までに読み込み終わらない場合は、要素の中にタイトル `この箇所を表示できません` の通知ブロックを配置し、`Promise` を元のエラーで拒否します。

### 部品のモジュールを待つ時間を変える

#### `setDefaultTimeouts` を呼ぶ

```js
import { mountView, setDefaultTimeouts } from "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{バージョン}/dist/index.js";

setDefaultTimeouts({ moduleSec: 120 });
const handle = await mountView({ el, columns, items });
```

部品のモジュールの読み込みは、1 つごとに既定で 60 秒待ち、超えた場合は読み込めない場合と同じ扱いにします。
`moduleSec` には秒数を 1〜3600 の整数で指定してください。範囲外の値は `TypeError` を同期で投げます。
部品のモジュールはページの中で 1 回のみ読み込むため、`mountView`・`mountComments` を呼ぶ前と、カスタム要素のプロパティを代入する前に呼んでください。
`mount` は、設定の [`timeouts.moduleSec`](../設定.mark.md#モジュールの読み込みを待つ上限) があればその値を優先します。

### 拡張のモジュールから描く

#### `draw` から `mountView` を呼んで待つ

```js
import { mountView } from "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{バージョン}/dist/index.js";

export async function draw({ slot, value }) {
  const { columns, items, filter } = value.definition;
  await mountView({ el: slot, columns, items, filter });
}
```

拡張のマーカーの範囲に配置した `json` のコードブロックを `value.definition` で受け取り、その値をビューに指定します。
`slot` はマーカーの場所の要素です。
`import` の URL は、文書を描くページが配布物を読み込んだタグと同じにしてください。
`draw` が `mountView` の `Promise` を待つと、`mount` はマーカーの場所を描き終えたものとして扱います。
`mount` の `update` と `destroy` でマーカーの場所を片付けるときは、その中のビューの `destroy` も行います。

マーカーの定義と登録は [拡張を登録する](./拡張を登録する.md)、固有の部品と CSS を適用する手順は [固有の部品とCSSを適用する](../図を描く/固有の部品とCSSを適用する.md)です。
`mountComments` も、同じように `slot` に対して呼べます。

### コメントを付ける

#### `mount` の文書のコメントを再読み込みする・箇所へ移る

`mount` で描いた文書のコメントは、戻り値の `reloadComments` と `focusComment` で操作します。

```js
const handle = mount({ el, markdown, docId: "guide", commentStore, config: { features: { comments: true } } });

// 別の画面でコメントが変わったとき、本文を再描画せずに再読み込みする
await handle.reloadComments();

// 利用側のコメントの一覧から、そのコメントの箇所へ移る
handle.focusComment(comment.id);
```

`reloadComments` は `commentStore.load` をもう一度呼んでマーカーをもう一度付け、表の並べ替え・絞り込みやセクションの開閉はそのまま残します。
`load` が失敗したときは今のマーカーを残し、`Promise` を元のエラーで拒否します。
`focusComment` は、閉じたセクション・選択されていないタブ・行の詳細・`details` の中のマーカーなら開いてから画面に入れ、フォーカスを移して強調します。
表の中のマーカーは、留めた見出し行と集計の行に隠れない位置に出します。
マーカーが無い `id` では何もしません。
構造は [API](../API.mark.md#文書を描く) のレスポンスです。

#### `mountComments` を呼ぶ

```js
import { mountComments } from "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{バージョン}/dist/index.js";

const handle = await mountComments({
  el: document.querySelector("#panel"),
  docId: "panel-setup",
  store: {
    load: ({ docId }) => fetch(`/api/comments/${docId}`).then((res) => res.json()),
    save: ({ docId, comment }) =>
      fetch(`/api/comments/${docId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(comment),
      }).then((res) => res.json()),
    update: ({ docId, id, body }) =>
      fetch(`/api/comments/${docId}/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      }).then(() => undefined),
    remove: ({ docId, id }) =>
      fetch(`/api/comments/${docId}/${id}`, { method: "DELETE" }).then(() => undefined),
  },
});
```

利用側が自分で記載した要素の中の文字を選んで、コメントを付けられるようにします。
`mount` で描いた文書でなくてもよいです。
要素の外の文字を選んでも、コメントのボタンは出ません。
選べる文字の範囲は、[文書のコメント](../記載する/ビューとコメントを使用する.mark.md#読者の操作を確認する) と同じです。

| 引数 | 必須 / 任意 | 説明 |
| --- | --- | --- |
| `el` | 必須 | コメントを付けられる範囲の要素 |
| `store` | 必須 | コメントの読み込みと保存の関数 `load`・`save` と、任意の `update`・`remove`。`update` を持つと吹き出しに「編集」、`remove` を持つと「削除」を出す |
| `docId` | 必須 | 読み込みと保存の関数に指定する、コメントを付ける対象の ID。空でない文字列 |
| `matchIgnore` | 任意 | 箇所を探す前に、空白とこの文字を本文の文字とコメントの両方から除外する（例: `` *_~`#> ``）。比べ方は [API](../API.mark.md#コメントを付ける) の `matchIgnore`。省くと除外しない |

読み込みと保存の関数の構造と、読者の操作は [ビューとコメントを使用する](../記載する/ビューとコメントを使用する.mark.md#コメントを付けられるようにする) と同じです。
呼んだ時点で `load` を 1 回呼び、返ったコメントの箇所をマーカーで包んでから解決します。
マーカーは要素の文字を変えません。
コメントの本文は Markdown として表示します（[意味と概要で使用できる記法](../書き方/索引.mark.md#意味と概要で使用できる記法)）。
コメントのボタン・入力欄・吹き出しは `document.body` に配置します。
戻り値は `Promise<{ destroy }>`です。
型 `MdmarkCommentStore`・`MdmarkComment`・`MdmarkCommentDraft`・`MdmarkCommentsHandle` は、型定義 `dist/index.d.ts` に書き出して配布物と一緒に配ります。

#### 片付ける

```js
handle.destroy();
```

マーカーを削除して要素の文字を呼ぶ前の並びに戻し、コメントのボタン・入力欄・吹き出しと `document` の受け取りを解除します。
2 回目以降は何もしません。
同じ要素へもう一度 `mountComments` を呼ぶと、前のコメントを片付けてから付けます。

#### 失敗したときの動きを知る

| 起きたこと | 動き |
| --- | --- |
| `el` が要素でない、`store` が `load`・`save` の関数を持たないか `update`・`remove` を関数でない値で持つ、`docId` が空か文字列でない、`matchIgnore` が文字列でない | `TypeError` を同期で投げる。メッセージに誤った引数の名前が入り、要素は書き換えず、`load` も呼ばない |
| `load` が失敗する、または返却した値がコメントの構造に合わない | 例外を投げず、マーカーを付けずに解決する。新規のコメントは付けられる。`console.error` に出る |
| `save` が失敗する、または返却した値がコメントの構造に合わない | 例外を投げず、入力欄と本文を残して通知を出し、マーカーを付けない。`console.error` に出る |
| `update` が失敗する | 例外を投げず、入力欄と書き換えた本文を残して通知を出す。コメントは書き換える前のまま。`console.error` に出る |
| `remove` が失敗する | 例外を投げず、コメントとマーカーを残し、削除の確認を開いたまま通知を出す。`console.error` に出る |
| コメントの部品のモジュールを読み込めないか、[上限の時間](#部品のモジュールを待つ時間を変える) までに読み込み終わらない | 要素を書き換えず、`load` を呼ばずに、`Promise` を元のエラーで拒否する。`console.error` に出る |

### 配布物を 1 枚の HTML に埋め込んで使用する

#### 部品のモジュールを指定してから描く

配布物を 1 枚の HTML に埋めて Blob の URL から読み込むと、部品のモジュールを `dist/index.js` の隣から読み込めません。
使用する部品の配布ファイルも埋め、`setPartModuleLoader` で部品の名前とモジュールを返却する関数を指定してから描いてください。

```js
const load = (id) =>
  import(URL.createObjectURL(new Blob([document.getElementById(id).textContent], { type: "text/javascript" })));
const mdmark = await load("mdmark-index");
const [map, view, comments] = await Promise.all([load("mdmark-map"), load("mdmark-view"), load("mdmark-comments")]);
mdmark.setPartModuleLoader({ name: "map", loader: () => Promise.resolve(map) });
mdmark.setPartModuleLoader({ name: "view", loader: () => Promise.resolve(view) });
mdmark.setPartModuleLoader({ name: "comments", loader: () => Promise.resolve(comments) });
mdmark.mount({ el: document.querySelector("#doc"), markdown, commentStore, docId, config: { features: { comments: true } } });
```

`dist/index.js`・`dist/map.js`・`dist/view.js`・`dist/comments.js` は、`type="text/plain"` の `<script>` に同じタグの中身を入れてください。
`dist/index.css` は `<style>` に入れてください。
文書に出ない部品は、埋めずに指定しなくてよいです。
指定しない部品を使用する文書を描くと、その部品は読み込めず、`console.error` に出てほかを描きます。

#### mermaid のモジュールも指定する

mermaid のコードブロックを図にする文書を描くときは、mermaid のモジュールも埋め、`setPartModuleLoader` で `"mermaid"` とモジュールを返却する関数を指定してください。
指定しないと、設定の `mermaid.url`（既定は jsDelivr）へ要求します。

```js
const mermaid = await load("mermaid");
mdmark.setPartModuleLoader({ name: "mermaid", loader: () => Promise.resolve(mermaid) });
```

埋める mermaid は、利用側のビルド（esbuild・Vite など）で npm の `mermaid` を 1 つの ES モジュールにまとめたものにしてください。
jsDelivr の `mermaid.esm.min.mjs` は分割したファイルを読み込むため、そのまま埋めても読み込めません。

## 反映

即時です。
呼んだ時点で有効になります。
部品のモジュール（`dist/view.js`・`dist/comments.js`）は、初めて呼んだときに 1 回だけ読み込みます。
配布物を読み込んだ URL の隣から読み込むため、同じタグの `dist/` を配信しておいてください。
`setPartModuleLoader` で指定した部品は、指定した関数で読み込みます。
`setPartModuleLoader` で指定した mermaid は、mermaid のコードブロックがある文書を初めて描くときに 1 回だけ、指定した関数で読み込みます。

## 確認

#### ビューが描かれている

`mountView` を呼んだ要素の中に、class `mdmark` の要素と、ボード表示（`group` を指定したとき）か表形式のビューがあります。
「表」を押すと、`items` の数の行が `columns` の順で並びます。

```js
document.querySelectorAll("#tasks .mdmark-view-table tbody tr").length
```

`items` の数が出ます。

#### 片付けられている

`handle.destroy()` を呼んだ後、要素の中が空になっています。

```js
document.querySelector("#tasks").childElementCount
```

`0` が出ます。

#### 拡張から描かれている

拡張のマーカーを記載した文書を描いてください。
マーカーの場所に、定義の項目を並べたビューが出ます。
`mount` の `destroy` を呼ぶと、マーカーの場所のビューも片付きます。

#### コメントが付く

`mountComments` を呼んだ要素の中の文字を選ぶと、「コメント」のボタンが出ます。
本文を記載して保存すると、`save` が `{ docId, comment }` で 1 回呼ばれ、選んだ文字が class `mdmark-comment-mark` のマーカーで包まれます。
マーカーから開いた吹き出しに、本文の強調やリンクが Markdown として表示されます。
本文に記載した HTML は解釈されず、文字のまま出ます。

#### 埋めた配布物から部品を読み込んでいる

ブラウザの開発者ツールのネットワークのタブを開いてページを再読み込みしてください。
`map.js`・`view.js`・`comments.js` への要求が無く、map・ビュー・コメントのボタンが出ます。
mermaid のモジュールも指定したときは、`mermaid.url` への要求が無く、mermaid のコードブロックが図になります。

#### 型検査が通る

TypeScript か、`// @ts-check` を付けた JavaScript で記載したとき、型検査を実行してください。

```bash
npx tsc --noEmit
```

型エラーが 0 件になります。

## 元に戻す

呼び出しを削除するか、`destroy` を呼んでください。
`mountView` が描いたものは要素ごと空になります。
`mountComments` が付けたマーカーは削除されます。
保存したコメントは利用側の保存先に残るため、削除するときは保存先で削除してください。
