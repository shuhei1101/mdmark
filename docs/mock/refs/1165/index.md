# 1165

map のフローチャートの往復の線を見やすくし、Mermaid で指定したノードの形状を再現する PR のモック。

| 確認するもの | リンク |
| --- | --- |
| 往復の線の示し方 | [案 A 1 本にまとめる（採用）](../../components/map-round-trip/index.html?plan=a)・[案 B 2 本のまま](../../components/map-round-trip/index.html?plan=b)・[今の表示](../../components/map-round-trip/index.html?plan=now) |
| 同じ向きに複数ある線（案 A） | [まとめる（採用）](../../components/map-round-trip/index.html?plan=a&same=merge)・[分ける](../../components/map-round-trip/index.html?plan=a&same=split) |
| 線の種類が異なる往復の線 | [外観が異なる線を分ける（採用）](../../components/map-round-trip/index.html?data=kinds&kinds=keep)・[記号が異なる線を分ける](../../components/map-round-trip/index.html?data=kinds&kinds=symbol)・[まとめる](../../components/map-round-trip/index.html?data=kinds&kinds=merge) |
| ノードの形状と枠線の濃さ | [全て濃くする（採用）](../../components/map-mermaid-shapes/index.html?edge=all)・[四角と分岐は今のまま](../../components/map-mermaid-shapes/index.html?edge=shape) |
| 四角と角の丸い四角の見分け方 | [四角は今のまま（採用）](../../components/map-mermaid-shapes/index.html?corner=round)・[四角の角を尖らせる](../../components/map-mermaid-shapes/index.html?corner=sharp) |
| 分岐の表示 | [ひし形（採用）](../../components/map-mermaid-shapes/index.html?decision=diamond)・[四角とアイコン](../../components/map-mermaid-shapes/index.html?decision=box) |
| 人の表示 | [頭と肩（採用）](../../components/map-mermaid-shapes/index.html?person=figure)・[四角とアイコン](../../components/map-mermaid-shapes/index.html?person=box) |
| 名前を表示しない形状の名前 | [ツールチップ（採用）](../../components/map-mermaid-shapes/index.html?name=tip)・[図に表示する](../../components/map-mermaid-shapes/index.html?name=below) |
| 説明のマーカーと変更のバッジ | [説明と変更（採用）](../../components/map-mermaid-shapes/index.html?data=marks) |
