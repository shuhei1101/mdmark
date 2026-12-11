# 2 つの文をタブ・横並び・重ねた差分で切り替える部品を追加し、マインドマップの短い項目名の折り返しとテストの全件実行の Chromium の OS の依存の導入を修正する

## 概要

文書の作成者が、名前付きの 2 つの文を 1 か所に持たせ、読者がタブ・横並び・重ねた差分の見せ方を切り替えて見比べられる。
読者は、マインドマップの枠線の中に収まる項目の名前を 1 行で参照できる。
開発者は、20261207 以降のランナーの画像でもテストの全件実行をテストまで進められる。

## 背景

束の親 [#927](https://github.com/shuhei1101/mdmark/issues/927) の子 Issue の要望。

| Issue | 背景 |
| --- | --- |
| [#926](https://github.com/shuhei1101/mdmark/issues/926) | `.github/workflows/test.yml` の `npx playwright install --with-deps chromium` が、ランナーの画像 Ubuntu 26.04（20261207）でフォントのパッケージを見つけられず exit code 100 で失敗する。[#924](https://github.com/shuhei1101/mdmark/pull/924) のマージの後の反映作業で気づいた |
| [#925](https://github.com/shuhei1101/mdmark/issues/925) | マインドマップの「1 全体像」「2 基礎」などの短い項目の名前が、枠線の中に収まるのに 2 行に折り返す。[#765](https://github.com/shuhei1101/mdmark/issues/765)（closed）で CSS の原因を修正した後も、別の原因で残っている |
| [#918](https://github.com/shuhei1101/mdmark/issues/918) | 設計の資料（A-214）で「現状」と「今後」をタブで分けているが、どこが変わったかを読者が見比べて探すしかない。今の差分の表示は文書全体のリビジョンを比べるもので、文書の中の 1 か所で 2 つの文を比べる部品が無い |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| [mdmark-style](./mdmark-style.mark.md) | mdmark-style の計画書 |
| [Claude Code プラグイン](./Claude%20Code%20プラグイン.mark.md) | Claude Code プラグインの計画書 |
