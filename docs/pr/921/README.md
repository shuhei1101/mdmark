# 再生のダイアログに、開いても再生を始めない利用側の指定を追加する

## 概要

利用側が指定すると、表のセルの中などの再生のボタンで開く再生のダイアログを、再生を始めずに開けるようになる。

## 背景

[Issue #916](https://github.com/shuhei1101/mdmark/issues/916) の要望。依頼元は [shuhei1101/mindstella#811](https://github.com/shuhei1101/mindstella/pull/811) のレビューで合意した対応（[合意の経緯](https://github.com/shuhei1101/mindstella/pull/811#discussion_r4842137605)）。

mindstella のプレビューは、音声の録音中と一時停止の間、動画・音声の再生を始めさせない。
iPad の Safari では `play` の直後に `pause()` で止めても録音の区切った音声が約 14.5 秒届かなくなるため（[shuhei1101/mindstella#783](https://github.com/shuhei1101/mindstella/issues/783) の測定）、再生を始めてから止める作りは使用できない。
今の `attachMediaModal`（`src/media/media-modal.interact.ts`）はダイアログを開いた直後に同期で `play()` を呼び、`renderMediaModal`（`src/media/media-modal.part.ts`）は常に `autoplay` を付けるため、利用側から止める方法が無い。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
