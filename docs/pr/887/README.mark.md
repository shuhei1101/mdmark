# ビューの列の並べ替えの順・浮く部品の背景色・ブラウザの単体テストと設計書・map の部品の読み込みの失敗の通知・表の状態のピン止め・画面設計書と部品設計書の v12.0.0 への追従

## 概要

計画の次の Sprint の未着手の 6 件（ビューの列の値ごとの並べ替えの順・背景の上書きへの浮く部品の背景の追従・ブラウザの単体テストと設計書の対応・map の部品のモジュールの読み込みの失敗の通知・表の状態のピン止めの優先・画面設計書と部品設計書の design-schemas/v12.0.0 への追従）を 1 つの作業 PR で対応する。

## 背景

[#886](https://github.com/shuhei1101/mdmark/issues/886) は、次の子 Issue をまとめた束の親 Issue。

| Issue | 背景 |
| --- | --- |
| [#885](https://github.com/shuhei1101/mdmark/issues/885) | [#884](https://github.com/shuhei1101/mdmark/pull/884) で表のマーカーと `<mdmark-table>` に値ごとの並べ替えの順を入れた。ビューの列の設定は別のマーカーの Schema（`schemas/marks/view.schema.json`）が持つため、#884 のスコープ外にした後続 |
| [#873](https://github.com/shuhei1101/mdmark/issues/873) | [#866](https://github.com/shuhei1101/mdmark/pull/866) で `--mdmark-color-bg-opaque` が `var(--mdmark-color-bg)` への追従から固定の値に変わり、#282 の決定（不透明な色で上書きすると追従する）が崩れた。develop の結合テスト `test_normal_when_bg_overridden` が失敗し続けている |
| [#875](https://github.com/shuhei1101/mdmark/issues/875) | MOD-472-161・MOD-472-162・MOD-472-246 の単体テストの行が `test_files` の外（`.browser.test.ts`）のテスト関数を指し、設計書の検証が「テスト関数がありません」を返却する |
| [#880](https://github.com/shuhei1101/mdmark/issues/880) | `dist/map.js` を読み込めないと、mermaid のコードブロックが通知ブロックなしでコードのまま残る（発端は [shuhei1101/dev-docs#375](https://github.com/shuhei1101/dev-docs/issues/375) の iPhone での表示） |
| [#883](https://github.com/shuhei1101/mdmark/issues/883) | `<mdmark-table>` の列の定義の `pinned: true` の列が、表の状態に `pinned: []` を代入してもピン止めのまま残る。[shuhei1101/ai-monitor#3907](https://github.com/shuhei1101/ai-monitor/pull/3907) は表の状態の組み立てで回避している |
| [#832](https://github.com/shuhei1101/mdmark/issues/832) | knowledge の `design-schemas/v12.0.0`（[shuhei1101/knowledge#602](https://github.com/shuhei1101/knowledge/issues/602)）で画面設計・部品設計に欄が追加され、このプロジェクトの設計書はタグを上げると検査に通らない |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | VS Code 拡張機能の計画書（画面設計書・部品設計書の追従） |
| [mdmark-style](./mdmark-style.mark.md) | mdmark-style の計画書（画面設計書の追従） |
