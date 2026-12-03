# 埋め込んだ動画の読み込みと巻き戻し・表のパネルとドロワーの狭い画面での表示・表の多い文書の描画時間・描き直しで読者が変えた状態の保持・PR ドキュメントの配信をまとめて対応する

## 概要

読者が、本文に埋め込んだ動画を同じタブで操作を続けても再生と巻き戻しができ、狭い画面でも表のパネルとドロワーに見出しと表を隠されず、表の多い文書を待たずに描き直せ、描き直した後も開閉・タブなどの変えた状態のまま参照できる。
作業 PR の PR ドキュメントを dev-docs の画面で開ける。

## 背景

束の親 [Issue #869](https://github.com/shuhei1101/mdmark/issues/869) の要望で、次の子 Issue を 1 つの作業 PR で対応する。

| Issue | 要望の元 |
| --- | --- |
| [#845](https://github.com/shuhei1101/mdmark/issues/845) | MindStella のプレビューで、コメントのパネルを開く・別のページへ移って戻ると、埋め込んだ動画が読み込まれなくなる |
| [#844](https://github.com/shuhei1101/mdmark/issues/844) | MindStella のプレビューで、埋め込んだ動画の再生位置を前に戻せない |
| [#841](https://github.com/shuhei1101/mdmark/issues/841) | 幅 48rem 未満で、閉じたテーブル設定のパネルが開いたまま見出しと表を隠す（[#824](https://github.com/shuhei1101/mdmark/pull/824) の退行） |
| [#846](https://github.com/shuhei1101/mdmark/issues/846) | 幅 390px で、表の絞り込みのドロワーが画面の高さの 25% を超える（[#839](https://github.com/shuhei1101/mdmark/pull/839) のスコープ外から切り出した） |
| [#840](https://github.com/shuhei1101/mdmark/issues/840) | mindstella の画面で表 15 個の文書を描き直すと、mdmark の処理だけで約 1 秒かかる（[shuhei1101/mindstella#627](https://github.com/shuhei1101/mindstella/issues/627)） |
| [#843](https://github.com/shuhei1101/mdmark/issues/843) | MindStella の詳細パネルで資料を移って戻ると、開閉の範囲と `group` の無いタブが初めの状態に戻る |
| [#851](https://github.com/shuhei1101/mdmark/issues/851) | 配信元の設定が `docs/pr/**` を除外していて、PR ドキュメントのリンクが GitHub のファイルになる |

#845・#844 には、ゲートウェイの範囲の応答から `Content-Length` が消えていた不具合（[shuhei1101/shuhdev-gateway#85](https://github.com/shuhei1101/shuhdev-gateway/issues/85)）が原因の候補として付いている。
修正（[shuhei1101/shuhdev-gateway#86](https://github.com/shuhei1101/shuhdev-gateway/pull/86)）はマージ済みで、再現するかの確認から始める。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| `反映作業/index.yaml` | 配信元の設定の再読み込みの反映作業 |
