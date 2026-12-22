# mdmark

Markdown 文書の表示（拡張記法・図・差分・部品）を各アプリで共通に使うライブラリ

[使い方](./docs/guide/導入/文書を描く.md) ・ [導入](./docs/guide/導入/配布物を読み込む.md) ・ [変更履歴](./docs/guide/変更履歴.mark.md)

![mdmark で描いた文書の画面](./docs/images/document.png)

## 主な機能

- [本文を部品で組む](./docs/guide/記載する/本文を部品で組む.mark.md): 注意書き・タブ・ステップ・ファイルツリーなどを Markdown に記載できる
- [図を描く](./docs/guide/図を描く/Mermaidと補足で図を描く.md): Mermaid から、開閉と拡大ができる図を描ける
- [差分を表示する](./docs/guide/導入/差分を表示する.md): 文書のリビジョンを 2 つ選んで比べ、追加と削除を色分けできる
- [HTML に書き出す](./docs/guide/書き出す/文書を書き出す.mark.md): CDN を読み込めない環境へ、1 枚で完結する HTML を配れる
- [VS Code でプレビューを開く](./docs/guide/VSCodeで確認する/プレビューを開く.md): 編集中に Markdown の表示を確認し、HTML・PDF にできる
- [Claude Code のプラグインを入れる](./docs/guide/ClaudeCodeで使用する/プラグインを入れる.mark.md): 記載方法のガイドと、書き出し・点検のツールを Claude Code から使用できる

## 導入

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{バージョン}/dist/index.css">
<div id="doc"></div>
<script type="module">import { mount } from "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@{バージョン}/dist/index.js"; mount({ el: document.querySelector("#doc"), markdown: "# 見出し" });</script>
```

`{バージョン}` は [変更履歴](./docs/guide/変更履歴.mark.md) のバージョンに置き換えてください。
詳しい手順は [配布物を読み込む](./docs/guide/導入/配布物を読み込む.md) と [文書を描く](./docs/guide/導入/文書を描く.md) を参照してください。
バージョンを上げるときは、[バージョンを上げる](./docs/guide/導入/バージョンを上げる.md) の手順で設定と文書を移行してください。

mdmark の記法を使用する文書の拡張子は `.mark.md` にしてください（[文書の記載方法](./docs/guide/記載する/文書の記載方法.md)）。

## ドキュメント

| タブ | 内容 |
| --- | --- |
| [使い方](./docs/guide/導入/配布物を読み込む.md) | 導入・記載・図・カスタマイズ・書き出しなどの手順書 |
| [設計書](./docs/architecture/ARCH-472-1.yaml) | アーキテクチャ図・シナリオ・インターフェース定義などの設計書 |
| [リファレンス](./docs/guide/書き方/記法.mark.md) | 記法・設定・公開関数・CLI・MCP・用語集 |

公開サイト: https://shuhei1101.github.io/mdmark/

## ライセンス

[MIT](./LICENSE)
