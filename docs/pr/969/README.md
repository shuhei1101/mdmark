# npm 公開の後続（反映待ち・名前確認・trusted publisher の作り直し・サイトと VS Code 拡張機能の読み込み先の npm 移行）と狭い幅の目次ボタンの重なりを修正する

## 概要

npm への公開の直後の照会が registry の反映待ちで失敗しないようにし、新規のパッケージ名を registry が受け付けるかを確認する観点を設ける。
公開ドキュメントのサイトと VS Code 拡張機能が配布物を npm パッケージ `@shuhei_nishikawa/mdmark` の完全なバージョンから読み込むようにする。
描く先の要素の幅が 48rem 未満のとき、目次を出すボタンが本文の文字に重ならないようにする。

## 背景

[Issue #968](https://github.com/shuhei1101/mdmark/issues/968) は、次の子 Issue を束ねた親 Issue。

| Issue | 背景 |
| --- | --- |
| [#966](https://github.com/shuhei1101/mdmark/issues/966) | [PR #962](https://github.com/shuhei1101/mdmark/pull/962) の反映作業「develop の公開の確認」が、公開の約 1 分後の照会で 404 を受けて失敗した。registry は公開の約 5 分後に 200 を返却した。`scripts/npm-package.ts` の `fetchPublishedVersions` は 404 を「未公開」と判定する |
| [#965](https://github.com/shuhei1101/mdmark/issues/965) | [PR #951](https://github.com/shuhei1101/mdmark/pull/951) で決めたパッケージ名 `mdmark` が、既存の `remark` との類似で registry に拒否された。名前の確認は `GET /{package}` の 404 のみだった |
| [#967](https://github.com/shuhei1101/mdmark/issues/967) | `npm-publish.yml` の trusted publisher は `Pending validation` のまま 2026-12-20 12:46 UTC に期限切れになり、secret `NPM_TOKEN` は削除済みのため、次のリリースの公開が認証できない |
| [#956](https://github.com/shuhei1101/mdmark/issues/956) | 公開ドキュメントのサイト（`docs/_theme/_layouts/default.html`）は配布物を jsDelivr の gh の `@develop` から読み込む。jsDelivr の gh は時刻によって 403 を返却する（shuhei1101/mindstella#896） |
| [#957](https://github.com/shuhei1101/mdmark/issues/957) | VS Code 拡張機能は配布物を jsDelivr の gh から読み込み、`latest` を GitHub のタグ一覧で解決する |
| [#960](https://github.com/shuhei1101/mdmark/issues/960) | 狭い幅の目次を出すボタンは `position: absolute` で本文の右上の端に重なり、本文の最初の行の行末の文字を隠す（shuhei1101/dev-docs#450） |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書（npm への公開の照会・外部 API・公開ドキュメントのサイト・狭い幅の目次） |
| [VS Code 拡張機能](./VSCode拡張機能.mark.md) | VS Code 拡張機能の計画書（配布物の読み込み先とバージョンの解決） |
| [反映作業](./反映作業/index.yaml) | 反映作業の一覧 |
