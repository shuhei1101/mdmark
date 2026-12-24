# PoC: iPad の Safari で、動画と音声のプレーヤーの数・読み込みと操作の重さの関係を計測する

[#1085](https://github.com/shuhei1101/mdmark/pull/1085) の PoC 検証。
方針は [合格した案](https://github.com/shuhei1101/mdmark/pull/1085#discussion_r5047752186) と、[合格報告の提案](https://github.com/shuhei1101/mdmark/pull/1085#discussion_r5047777881) に従う。

| ファイル | 中身 |
| --- | --- |
| `画面/` | 計測ページ（`index.html` が進行と結果、`run.html` が 1 回の計測、`plan.js` が順番と条件） |
| `スクリプト/合成.sh` | A-29 と同じ形式・長さ・ビットレートの動画と音声の合成 |
| `スクリプト/配信.py` | Range・`ETag`・`Cache-Control` に対応した配信と、結果の受け取り |
| `スクリプト/事前確認.mjs` | 全ての条件と、指での操作の画面が最後まで進むことの確認 |
| `スクリプト/進行確認.mjs` | 自動・指・残りの自動の順の画面の移動の確認 |

## 起動

worktree の直下で実行する。合成したファイルと結果は `tmp/` に出力し、commit しない。

```bash
docs/pr/1086/スクリプト/合成.sh "$PWD/tmp/media"
python3 docs/pr/1086/スクリプト/配信.py --port {ポート} --media "$PWD/tmp/media" --results "$PWD/tmp/results.jsonl"
```

## 提案の反映

- 95 パーセンタイルの許容は、条件 1 の中央値の 2.5 倍以下にする（時刻の丸めの分の余裕）
- 更新の間隔の中央値も記録し、条件 1 と比べる
- 指での操作の対象に、条件 3 とタブの切り替えを追加した
- `ETag` は URL の token から作り、組ごとに変える。`?v=` は今の `ETag` と一致し、`immutable` で返却する
