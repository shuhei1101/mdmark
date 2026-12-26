import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/Table" } satisfies Meta<Record<string, unknown>>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Data: Story = {
  name: "Data",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["記法","機能名","増分（KB）"]',
    rows: '[["表の操作","table","6.2"],["注意書き","callout","1.4"],["タブ","tabs","2.1"]]',
  },
};

export const LongColumnNotSortable: Story = {
  name: "LongColumnNotSortable",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","更新日","説明"]',
    rows: '[["目次","2026-11-01","比較元から見出しの下のブロックが変わったセクションの項目に、変更のマーカーを付ける。"],["表","2026-11-05","長文の列には並べ替えのボタンを付けず、短い値の列は今のまま並べ替えられる。"]]',
    long: "[2]",
    noSort: "[2]",
  },
};

export const SortedAscending: Story = {
  name: "SortedAscending",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["記法","機能名","増分（KB）"]',
    rows: '[["表の操作","table","6.2"],["注意書き","callout","1.4"],["タブ","tabs","2.1"]]',
    sort: '{"column":2,"direction":"ascending"}',
  },
};

export const SortedDescending: Story = {
  name: "SortedDescending",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["記法","機能名","増分（KB）"]',
    rows: '[["表の操作","table","6.2"],["注意書き","callout","1.4"],["タブ","tabs","2.1"]]',
    sort: '{"column":2,"direction":"descending"}',
  },
};

export const SortOrderDescending: Story = {
  name: "SortOrderDescending",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","状態","更新日"]',
    rows: '[["R1","完了","2026-11-01"],["R2","保留","2026-11-02"],["R3","未着手","2026-11-03"],["R4","進行中","2026-11-04"],["R5","停止中","2026-11-05"],["R6","未着手","2026-11-06"]]',
    sort: '{"column":1,"direction":"descending"}',
    sortOrder: '{"1":{"未着手":1,"停止中":2,"進行中":3,"完了":4}}',
  },
};

export const SortOrderAscending: Story = {
  name: "SortOrderAscending",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","状態","更新日"]',
    rows: '[["R1","完了","2026-11-01"],["R2","保留","2026-11-02"],["R3","未着手","2026-11-03"],["R4","進行中","2026-11-04"],["R5","停止中","2026-11-05"],["R6","未着手","2026-11-06"]]',
    sort: '{"column":1,"direction":"ascending"}',
    sortOrder: '{"1":{"未着手":1,"停止中":2,"進行中":3,"完了":4}}',
  },
};

export const FilterSelectOpen: Story = {
  name: "FilterSelectOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters:
      '[{"column":0,"kind":"select"},{"column":1,"kind":"text"},{"column":2,"kind":"date"}]',
    openFilter: 0,
  },
};

export const FilterTextOpen: Story = {
  name: "FilterTextOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters:
      '[{"column":0,"kind":"select"},{"column":1,"kind":"text"},{"column":2,"kind":"date"}]',
    openFilter: 1,
    filterValues: '[{"column":1,"text":"描画"}]',
  },
};

export const FilterDateOpen: Story = {
  name: "FilterDateOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters:
      '[{"column":0,"kind":"select"},{"column":1,"kind":"text"},{"column":2,"kind":"date"}]',
    openFilter: 2,
  },
};

export const Filtered: Story = {
  name: "Filtered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters: '[{"column":0,"kind":"select"}]',
    filterValues: '[{"column":0,"values":["りんご"]}]',
  },
};

export const NoMatch: Story = {
  name: "NoMatch",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","説明"]',
    rows: '[["りんご","描画を速くする"],["みかん","印刷を修正する"]]',
    filters: '[{"column":1,"kind":"text"}]',
    filterValues: '[{"column":1,"text":"存在しない"}]',
  },
};

export const DefaultOverflow: Story = {
  name: "DefaultOverflow",
  parameters: { server: { id: "table" } },
  args: {
    features: '["sort","pin"]',
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
    pinned: "[0]",
  },
};

export const OverflowUnpinned: Story = {
  name: "OverflowUnpinned",
  parameters: { server: { id: "table" } },
  args: {
    features: '["sort","pin"]',
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
  },
};

export const Pinned: Story = {
  name: "Pinned",
  parameters: { server: { id: "table" } },
  args: {
    features: '["pin"]',
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
    pinned: "[0,1]",
    pinMode: "through",
  },
};

export const PinnedEach: Story = {
  name: "PinnedEach",
  parameters: { server: { id: "table" } },
  args: {
    features: '["pin"]',
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
    pinned: "[0,2]",
    pinMode: "each",
  },
};

export const NoPin: Story = {
  name: "NoPin",
  parameters: { server: { id: "table" } },
  args: {
    features: "[]",
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
  },
};

export const PinAndWide: Story = {
  name: "PinAndWide",
  parameters: { server: { id: "table" } },
  args: {
    features: '["pin"]',
    columns: '["ID","担当","概要","状態","期限"]',
    rows: '[["#245","表","はみ出す表で先頭の列を既定でピン止めし、pin= と wide= と check= を使用できるようにする","未着手","2026-11-21"],["#249","コード","tree を除く全てのコードブロックでインデントによる畳む・開くと縦線を付ける","未着手","2026-11-28"]]',
    overflow: true,
    pin: "[1]",
    pinned: "[1]",
    wide: "[2]",
  },
};

export const Check: Story = {
  name: "Check",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["キー","型","必須","既定"]',
    rows: '[["version","string","true","-"],["features","object","false","全てオン"],["libraries","object","false","jsDelivr"],["build","array","true","-"]]',
    check: "[2]",
  },
};

export const DefaultFits: Story = {
  name: "DefaultFits",
  parameters: { server: { id: "table" } },
  args: {
    features: '["sort","pin"]',
    columns: '["用語","意味"]',
    rows: '[["マーカー","HTML コメントで記載する目印"]]',
  },
};

export const Plain: Story = {
  name: "Plain",
  parameters: { server: { id: "table" } },
  args: {
    kind: "plain",
    features: "[]",
    columns: '["用語","意味"]',
    rows: '[["マーカー","HTML コメントで記載する目印"],["記載の警告","読み込めない指定を通知する枠"]]',
  },
};

export const Closed: Story = {
  name: "Closed",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["バージョン","日付","変更"]',
    rows: '[["v0.1.0","2026-10-10","文書を描く土台を入れた"]]',
    collapse: "closed",
  },
};

export const ClosedTitle: Story = {
  name: "ClosedTitle",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["バージョン","日付","変更"]',
    rows: '[["v0.1.0","2026-10-10","文書を描く土台を入れた"],["v0.2.0","2026-10-20","表の機能を追加した"]]',
    collapse: "closed",
    title: "リリースの一覧",
  },
};

export const OpenTitle: Story = {
  name: "OpenTitle",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["バージョン","日付","変更"]',
    rows: '[["v0.1.0","2026-10-10","文書を描く土台を入れた"],["v0.2.0","2026-10-20","表の機能を追加した"]]',
    collapse: "open",
    title: "リリースの一覧",
  },
};

export const LongCells: Story = {
  name: "LongCells",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["とても長い列の名前で見出しの幅を超えるもの","値"]',
    rows: '[["とても長い値でセルの幅を超えて折り返すときの見え方を確認するために、長文の列の最小の幅より長い文を入れた値","1"]]',
    filters: '[{"column":0,"kind":"select"}]',
    long: "[0]",
    autoWidths: '[{"column":0,"width":630},{"column":1,"width":80}]',
  },
};

export const Count: Story = {
  name: "Count",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","count"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters: '[{"column":1,"kind":"text"}]',
  },
};

export const CountFiltered: Story = {
  name: "CountFiltered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","count"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters: '[{"column":1,"kind":"text"}]',
    filterValues: '[{"column":1,"text":"描画"}]',
  },
};

export const ColumnsHidden: Story = {
  name: "ColumnsHidden",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    hide: "[1]",
  },
};

export const ColumnsMenuOpen: Story = {
  name: "ColumnsMenuOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    hide: "[1]",
    hiddenColumns: "[2]",
    openColumns: true,
  },
};

export const Totals: Story = {
  name: "Totals",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","total"]',
    columns: '["名前","数量","単価"]',
    rows: '[["りんご","10","100"],["みかん","2","200"],["りんご飴","33","300"],["ぶどう","","400"]]',
    filters: '[{"column":0,"kind":"text"}]',
    totals:
      '[{"column":0,"calc":"count"},{"column":1,"calc":"sum"},{"column":2,"calc":"avg"}]',
  },
};

export const TotalsFiltered: Story = {
  name: "TotalsFiltered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","total"]',
    columns: '["名前","数量","単価"]',
    rows: '[["りんご","10","100"],["みかん","2","200"],["りんご飴","33","300"],["ぶどう","","400"]]',
    filters: '[{"column":0,"kind":"text"}]',
    filterValues: '[{"column":0,"text":"りんご"}]',
    totals:
      '[{"column":0,"calc":"count"},{"column":1,"calc":"sum"},{"column":2,"calc":"avg"}]',
  },
};

export const TotalsEmpty: Story = {
  name: "TotalsEmpty",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","count","total"]',
    columns: '["名前","数量","単価"]',
    rows: '[["りんご","10","100"],["みかん","2","200"],["りんご飴","33","300"],["ぶどう","","400"]]',
    filters: '[{"column":0,"kind":"text"}]',
    filterValues: '[{"column":0,"text":"存在しない"}]',
    totals:
      '[{"column":0,"calc":"count"},{"column":1,"calc":"sum"},{"column":2,"calc":"avg"}]',
  },
};

export const Copied: Story = {
  name: "Copied",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"]]',
    copyState: "copied",
  },
};

export const CopyFailed: Story = {
  name: "CopyFailed",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"]]',
    copyState: "failed",
  },
};

export const RowLinkTarget: Story = {
  name: "RowLinkTarget",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","rowlink"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    rowIds: '["りんご","みかん","りんご飴"]',
    targetRow: 1,
  },
};

export const AllFeatures: Story = {
  name: "AllFeatures",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features:
      '["sort","pin","filter","count","columns","total","copy","rowlink"]',
    columns: '["名前","説明","数量"]',
    rows: '[["なつめ","描画を速くする","12"],["かりん","印刷を修正する","8"],["ざくろ","描画の崩れを修正する","5"]]',
    hide: "[1]",
    totals: '[{"column":2,"calc":"sum"}]',
    rowIds: '["なつめ","かりん","ざくろ"]',
  },
};

export const TotalsUnreadable: Story = {
  name: "TotalsUnreadable",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","total"]',
    columns: '["名前","数量","単価"]',
    rows: '[["りんご","10","100"],["みかん","約 3","200"],["りんご飴","33","300"],["ぶどう","-","400"]]',
    filters: '[{"column":0,"kind":"text"}]',
    totals: '[{"column":1,"calc":"sum"},{"column":2,"calc":"avg"}]',
  },
};

export const TotalsMenuOpen: Story = {
  name: "TotalsMenuOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","total"]',
    columns: '["名前","数量","単価"]',
    rows: '[["りんご","10","100"],["みかん","2","200"],["りんご飴","33","300"],["ぶどう","","400"]]',
    totals:
      '[{"column":0,"calc":"count"},{"column":1,"calc":"sum"},{"column":2,"calc":"avg"}]',
    openTotals: "true",
  },
};

export const TotalsHidden: Story = {
  name: "TotalsHidden",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","total"]',
    columns: '["名前","数量","単価"]',
    rows: '[["りんご","10","100"],["みかん","2","200"],["りんご飴","33","300"],["ぶどう","","400"]]',
    totals:
      '[{"column":0,"calc":"count"},{"column":1,"calc":"sum"},{"column":2,"calc":"avg"}]',
    shownTotals: '["sum"]',
  },
};

export const CopyMenuOpen: Story = {
  name: "CopyMenuOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"]]',
    openCopy: "true",
  },
};

export const CopyFallback: Story = {
  name: "CopyFallback",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"]]',
    copyState: "failed",
    copyFallback:
      '{"format":"markdown","text":"| 名前 | 説明 | 更新日 |\\n| --- | --- | --- |\\n| りんご | 描画を速くする | 2026-10-01 |\\n| みかん | 印刷を修正する | 2026-10-10 |"}',
  },
};

export const RowLinkCopied: Story = {
  name: "RowLinkCopied",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","rowlink"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    rowIds: '["りんご","みかん","りんご飴"]',
    targetRow: "1",
    rowLinkNotice: "copied",
  },
};

export const RowLinkFailed: Story = {
  name: "RowLinkFailed",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","rowlink"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    rowIds: '["りんご","みかん","りんご飴"]',
    targetRow: "1",
    rowLinkNotice: "failed",
  },
};

export const StickyRows: Story = {
  name: "StickyRows",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","total"]',
    columns: '["番号","数量"]',
    rows: '[["1","1"],["2","2"],["3","3"],["4","4"],["5","5"],["6","6"],["7","7"],["8","8"],["9","9"],["10","10"],["11","11"],["12","12"],["13","13"],["14","14"],["15","15"],["16","16"],["17","17"],["18","18"],["19","19"],["20","20"],["21","21"],["22","22"],["23","23"],["24","24"],["25","25"],["26","26"],["27","27"],["28","28"],["29","29"],["30","30"]]',
    totals: '[{"column":1,"calc":"sum"}]',
  },
};

export const StickyRowsPlain: Story = {
  name: "StickyRowsPlain",
  parameters: { server: { id: "table" } },
  args: {
    kind: "plain",
    features: "[]",
    columns: '["番号","数量"]',
    rows: '[["1","1"],["2","2"],["3","3"],["4","4"],["5","5"],["6","6"],["7","7"],["8","8"],["9","9"],["10","10"],["11","11"],["12","12"],["13","13"],["14","14"],["15","15"],["16","16"],["17","17"],["18","18"],["19","19"],["20","20"],["21","21"],["22","22"],["23","23"],["24","24"],["25","25"],["26","26"],["27","27"],["28","28"],["29","29"],["30","30"]]',
  },
};

export const Highlighted: Story = {
  name: "Highlighted",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["案件","状態","金額（円）"]',
    rows: '[["見積もりの作成","完了","120000"],["契約書の確認","保留","80000"],["請求書の発行","進行中","45000"],["納品の確認","完了","30000"]]',
    highlight: '[{"column":2,"color":"blue"}]',
  },
};

export const RowColors: Story = {
  name: "RowColors",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["案件","状態","金額（円）"]',
    rows: '[["見積もりの作成","完了","120000"],["契約書の確認","保留","80000"],["請求書の発行","進行中","45000"],["納品の確認","完了","30000"]]',
    rowColors: '["green","yellow",null,"green"]',
  },
};

export const RowColorsSorted: Story = {
  name: "RowColorsSorted",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["案件","状態","金額（円）"]',
    rows: '[["見積もりの作成","完了","120000"],["契約書の確認","保留","80000"],["請求書の発行","進行中","45000"],["納品の確認","完了","30000"]]',
    rowColors: '["green","yellow",null,"green"]',
    sort: '{"column":2,"direction":"ascending"}',
  },
};

export const HighlightAndRowColors: Story = {
  name: "HighlightAndRowColors",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["案件","状態","金額（円）"]',
    rows: '[["見積もりの作成","完了","120000"],["契約書の確認","保留","80000"],["請求書の発行","進行中","45000"],["納品の確認","完了","30000"]]',
    highlight: '[{"column":2,"color":"blue"}]',
    rowColors: '[null,"red",null,null]',
  },
};

export const RowColorsDark: Story = {
  name: "RowColorsDark",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["案件","状態","金額（円）"]',
    rows: '[["見積もりの作成","完了","120000"],["契約書の確認","保留","80000"],["請求書の発行","進行中","45000"],["納品の確認","完了","30000"]]',
    highlight: '[{"column":2,"color":"blue"}]',
    rowColors: '["green","yellow",null,"green"]',
    scheme: "dark",
  },
};

export const Merged: Story = {
  name: "Merged",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["地域","支店","売上（万円）","件数","売上（万円）","件数"]',
    rows: '[["東日本","札幌","120","14","135","16"],["東日本","仙台","98","11","102","12"],["東日本","東京","310","40","342","45"],["西日本","大阪","260","31","248","29"],["西日本","福岡","140","17","151","19"]]',
    headRows:
      '[[{"html":"地域","column":0,"rowspan":2},{"html":"支店","column":1,"rowspan":2},{"html":"上期","column":2,"colspan":2},{"html":"下期","column":4,"colspan":2}],[{"html":"売上（万円）","column":2},{"html":"件数","column":3},{"html":"売上（万円）","column":4},{"html":"件数","column":5}]]',
    rowHeader: 1,
    mergeColumns: "[0]",
  },
};

export const MergedSorted: Story = {
  name: "MergedSorted",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["地域","支店","売上（万円）","件数","売上（万円）","件数"]',
    rows: '[["東日本","札幌","120","14","135","16"],["東日本","仙台","98","11","102","12"],["東日本","東京","310","40","342","45"],["西日本","大阪","260","31","248","29"],["西日本","福岡","140","17","151","19"]]',
    headRows:
      '[[{"html":"地域","column":0,"rowspan":2},{"html":"支店","column":1,"rowspan":2},{"html":"上期","column":2,"colspan":2},{"html":"下期","column":4,"colspan":2}],[{"html":"売上（万円）","column":2},{"html":"件数","column":3},{"html":"売上（万円）","column":4},{"html":"件数","column":5}]]',
    rowHeader: 1,
    mergeColumns: "[0]",
    sort: '{"column":4,"direction":"descending"}',
  },
};

export const MergedFiltered: Story = {
  name: "MergedFiltered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["地域","支店","売上（万円）","件数","売上（万円）","件数"]',
    rows: '[["東日本","札幌","120","14","135","16"],["東日本","仙台","98","11","102","12"],["東日本","東京","310","40","342","45"],["西日本","大阪","260","31","248","29"],["西日本","福岡","140","17","151","19"]]',
    headRows:
      '[[{"html":"地域","column":0,"rowspan":2},{"html":"支店","column":1,"rowspan":2},{"html":"上期","column":2,"colspan":2},{"html":"下期","column":4,"colspan":2}],[{"html":"売上（万円）","column":2},{"html":"件数","column":3},{"html":"売上（万円）","column":4},{"html":"件数","column":5}]]',
    rowHeader: 1,
    mergeColumns: "[0]",
    filters: '[{"column":0,"kind":"select"}]',
    filterValues: '[{"column":0,"values":["東日本"]}]',
  },
};

export const MergedHeaderHidden: Story = {
  name: "MergedHeaderHidden",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns"]',
    columns: '["地域","支店","売上（万円）","件数","売上（万円）","件数"]',
    rows: '[["東日本","札幌","120","14","135","16"],["東日本","仙台","98","11","102","12"],["東日本","東京","310","40","342","45"],["西日本","大阪","260","31","248","29"],["西日本","福岡","140","17","151","19"]]',
    headRows:
      '[[{"html":"地域","column":0,"rowspan":2},{"html":"支店","column":1,"rowspan":2},{"html":"上期","column":2,"colspan":2},{"html":"下期","column":4,"colspan":2}],[{"html":"売上（万円）","column":2},{"html":"件数","column":3},{"html":"売上（万円）","column":4},{"html":"件数","column":5}]]',
    rowHeader: 1,
    mergeColumns: "[0]",
    hiddenColumns: "[3,4]",
  },
};

export const RowHeaderPinned: Story = {
  name: "RowHeaderPinned",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns:
      '["分類","記法","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome","VS Code","書き出した HTML"]',
    rows: '[["表","セルの結合","124","124","128","17.4","17.4","124","1.95","対応"],["表","多段の見出し","124","124","128","17.4","17.4","124","1.95","対応"],["表","行見出し","124","124","128","17.4","17.4","124","1.95","対応"],["コード","折りたたみ","124","124","128","17.4","17.4","124","1.95","対応"],["コード","インデントの縦線","124","124","128","17.4","17.4","124","1.95","対応"]]',
    rowHeader: 2,
    mergeColumns: "[0]",
    overflow: true,
    pinned: "[0,1]",
  },
};

export const MergeInvalid: Story = {
  name: "MergeInvalid",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["地域","支店","売上（万円）"]',
    rows: '[["^^","札幌","120"],["<<","仙台","98"],["東日本","東京","310"]]',
  },
};

export const SettingsOpenReorder: Story = {
  name: "SettingsOpenReorder",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns","reorder"]',
    columns: '["名前","型","既定","説明"]',
    rows: '[["features.table","bool","true","表の機能のオン・オフ"],["features.html","bool","true","埋め込んだ HTML のオン・オフ"],["build.include","string[]","","まとめる Markdown の glob"]]',
    openColumns: true,
  },
};

export const LongCodeCells: Story = {
  name: "LongCodeCells",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","コード","ID","説明"]',
    rows: '[["列の幅","<code>table.long_column_min_width_em_value</code>","MDMARKCOLUMNWIDTHLONGIDENTIFIER20261127A","長文の列の最小の幅。指定が無ければ 45em"],["リサイズ","<code>features.diagram-resize</code>","MDMARKFEATUREDIAGRAMRESIZEID20261127BBB","図の高さを変えるリサイズハンドルのオン・オフ"]]',
    wide: "[1,2]",
  },
};

export const LongCodeWrapped: Story = {
  name: "LongCodeWrapped",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","コード"]',
    rows: '[["列の幅","<code class=\\"mdmark-code-wrap\\"><span class=\\"mdmark-code-wrap-part\\">table.long_column_min_width_em_</span><wbr><span class=\\"mdmark-code-wrap-part\\">value</span></code>"]]',
  },
};

/** 画面の幅が 48rem 未満のときの表を見せる、390x844 の画面の指定 */
const PHONE_VIEWPORT = {
  parameters: {
    server: { id: "table" },
    viewport: {
      options: {
        phone: {
          name: "390x844",
          styles: { width: "390px", height: "844px" },
          type: "mobile",
        },
      },
    },
  },
  globals: { viewport: { value: "phone", isRotated: false } },
} satisfies Pick<Story, "parameters" | "globals">;

export const SettingsOpenPhone: Story = {
  name: "SettingsOpenPhone",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns","reorder"]',
    columns:
      '["名前","型","既定","必須","説明","例","初出の版","廃止の版","設定の場所","上書き","関連","備考"]',
    rows: '[["table.pin","string","each","","押した列を留める方法","through","0.9.0","","端末","✓","",""]]',
    openColumns: true,
  },
};

export const SettingsClosedPhone: Story = {
  name: "SettingsClosedPhone",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns","reorder"]',
    columns:
      '["名前","型","既定","必須","説明","例","初出の版","廃止の版","設定の場所","上書き","関連","備考"]',
    rows: '[["table.pin","string","each","","押した列を留める方法","through","0.9.0","","端末","✓","",""]]',
  },
};

export const FilterSelectOpenPhone: Story = {
  name: "FilterSelectOpenPhone",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","説明"]',
    rows: '[["りんご","赤い"],["みかん","橙"],["ぶどう","紫"],["もも","桃色"],["なし","黄"],["かき","橙"],["いちご","赤い"],["メロン","緑"],["すいか","緑"],["バナナ","黄"],["キウイ","緑"],["レモン","黄"]]',
    filters: '[{"column":0,"kind":"select"}]',
    openFilter: 0,
  },
};

export const TableMenuOpenPhone: Story = {
  name: "TableMenuOpenPhone",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features:
      '["sort","pin","filter","resize","count","columns","total","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters: '[{"column":2,"kind":"date"}]',
    totals: '[{"column":2,"calc":"count"}]',
    openMenu: true,
  },
};

export const SettingsReorderOnly: Story = {
  name: "SettingsReorderOnly",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","reorder"]',
    columns: '["名前","型","既定","説明"]',
    rows: '[["features.table","bool","true","表の機能のオン・オフ"]]',
    openColumns: true,
  },
};

export const ReorderDragging: Story = {
  name: "ReorderDragging",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns","reorder"]',
    columns: '["名前","型","既定","説明"]',
    rows: '[["features.table","bool","true","表の機能のオン・オフ"]]',
    openColumns: true,
    dragging: '{"column":3,"target":0,"side":"before"}',
  },
};

export const Reordered: Story = {
  name: "Reordered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns","reorder"]',
    columns: '["名前","型","既定","説明"]',
    rows: '[["features.table","bool","true","表の機能のオン・オフ"],["build.include","string[]","","まとめる Markdown の glob"]]',
    order: "[3,0,2,1]",
    hiddenColumns: "[3]",
  },
};

export const ReorderGroups: Story = {
  name: "ReorderGroups",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns","reorder"]',
    columns: '["名前","型","既定","必須","備考"]',
    headRows:
      '[[{"html":"名前","column":0,"rowspan":2},{"html":"設定","column":1,"colspan":3},{"html":"備考","column":4,"rowspan":2}],[{"html":"型","column":1},{"html":"既定","column":2},{"html":"必須","column":3}]]',
    rows: '[["features.table","bool","true","✓",""]]',
    pin: "[0]",
    overflow: true,
    pinned: "[0]",
    pinMode: "through",
    openColumns: true,
  },
};

export const PinnedUnderMergedHeader: Story = {
  name: "PinnedUnderMergedHeader",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","型","既定","必須","備考"]',
    headRows:
      '[[{"html":"名前","column":0,"rowspan":2},{"html":"設定","column":1,"colspan":3},{"html":"備考","column":4,"rowspan":2}],[{"html":"型","column":1},{"html":"既定","column":2},{"html":"必須","column":3}]]',
    rows: '[["table.pin","string","each","false","each は押した列だけを留め、through は押した列までを留める。既定は each で、mount は他の値を無視して each にする"]]',
    wide: "[4]",
    overflow: true,
    pinned: "[0,2]",
    pinMode: "each",
  },
};

export const PinnedOverflowEach: Story = {
  name: "PinnedOverflowEach",
  parameters: { server: { id: "table" } },
  args: {
    features: '["pin"]',
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
    pinned: "[0,2,8]",
    unpinned: "[8]",
    pinMode: "each",
  },
};

export const PinnedOverflowThrough: Story = {
  name: "PinnedOverflowThrough",
  parameters: { server: { id: "table" } },
  args: {
    features: '["pin"]',
    columns:
      '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
    rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
    overflow: true,
    pinned: "[0,1,2]",
    unpinned: "[2]",
    pinMode: "through",
  },
};

export const Tree: Story = {
  name: "Tree",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["pin","filter"]',
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
  },
};

export const TreeFolded: Story = {
  name: "TreeFolded",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: "[]",
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    collapsedPaths: '["aliases[]"]',
  },
};

export const TreeFiltered: Story = {
  name: "TreeFiltered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["pin","filter","count"]',
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    filters: '[{"column":0,"kind":"text"}]',
    treeFilter: "id",
  },
};

export const TreeSelected: Story = {
  name: "TreeSelected",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: "[]",
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    selectedPath: "features.html",
  },
};

export const TreeExample: Story = {
  name: "TreeExample",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: "[]",
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    selectedPath: "aliases[].metadata.alias_type.type",
    example:
      '{"heading":"設定の見本","tabs":[{"name":"最小","lines":[{"text":"features:","path":"features"},{"text":"  table: true","path":"features.table"}]},{"name":"エイリアス","lines":[{"text":"aliases:","path":"aliases[]"},{"text":"  - id: terms","path":"aliases[].id"},{"text":"    metadata:","path":"aliases[].metadata"},{"text":"      alias_type:","path":"aliases[].metadata.alias_type"},{"text":"        type: custom","path":"aliases[].metadata.alias_type.type"}]}],"active":1,"hidden":false}',
  },
};

export const TreeExampleMissing: Story = {
  name: "TreeExampleMissing",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: "[]",
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    selectedPath: "aliases[].metadata.alias_type.type",
    example:
      '{"heading":"設定の見本","tabs":[{"name":"最小","lines":[{"text":"features:","path":"features"},{"text":"  table: true","path":"features.table"}]},{"name":"エイリアス","lines":[{"text":"aliases:","path":"aliases[]"},{"text":"  - id: terms","path":"aliases[].id"},{"text":"    metadata:","path":"aliases[].metadata"},{"text":"      alias_type:","path":"aliases[].metadata.alias_type"},{"text":"        type: custom","path":"aliases[].metadata.alias_type.type"}]}],"active":0,"hidden":false}',
  },
};

export const TreeExampleHidden: Story = {
  name: "TreeExampleHidden",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: "[]",
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    example:
      '{"heading":"設定の見本","tabs":[{"name":"最小","lines":[{"text":"features:","path":"features"},{"text":"  table: true","path":"features.table"}]},{"name":"エイリアス","lines":[{"text":"aliases:","path":"aliases[]"},{"text":"  - id: terms","path":"aliases[].id"},{"text":"    metadata:","path":"aliases[].metadata"},{"text":"      alias_type:","path":"aliases[].metadata.alias_type"},{"text":"        type: custom","path":"aliases[].metadata.alias_type.type"}]}],"active":0,"hidden":true}',
  },
};

export const CsvTable: Story = {
  name: "CsvTable",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","拠点","金額"]',
    rows: '[["北山","東京, 本社","1200"],["南田","大阪","800"]]',
    rawCsv: '名前,拠点,金額\n北山,"東京, 本社",1200\n南田,大阪,800',
  },
};

export const CsvRaw: Story = {
  name: "CsvRaw",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["名前","拠点","金額"]',
    rows: '[["北山","東京, 本社","1200"],["南田","大阪","800"]]',
    rawCsv: '名前,拠点,金額\n北山,"東京, 本社",1200\n南田,大阪,800',
    rawShown: true,
  },
};

export const TableMenuOpen: Story = {
  name: "TableMenuOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features:
      '["sort","pin","filter","resize","count","columns","total","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters: '[{"column":2,"kind":"date"}]',
    totals: '[{"column":2,"calc":"count"}]',
    openMenu: true,
  },
};

export const TableMenuCountOnly: Story = {
  name: "TableMenuCountOnly",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","count"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    openMenu: true,
  },
};

export const TableMenuOverflow: Story = {
  name: "TableMenuOverflow",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize","count"]',
    columns: '["列 1","列 2","列 3","列 4","列 5","列 6","列 7","列 8"]',
    rows: '[["りんごの産地","青森","長野","岩手","山形","福島","秋田","宮城"]]',
    overflow: true,
    frameWidth: "560px",
  },
};

export const ColumnsButtonA: Story = {
  name: "ColumnsButtonA",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["count","columns","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    hide: "[1]",
  },
};

export const FitsContent: Story = {
  name: "FitsContent",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","数量"]',
    rows: '[["りんご","3"],["みかん","5"],["ぶどう","2"]]',
    autoWidths: '[{"column":0,"width":80},{"column":1,"width":72}]',
  },
};

export const AutoWidth: Story = {
  name: "AutoWidth",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["No","状態","更新日","名前","手順","説明"]',
    rows: '[["1","<span class=\\"mdmark-badge\\">対応中</span>","2026-11-01","表の幅","測る<br>分ける<br>描く","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を決め直す。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えず、読者がつまみで変えた列の幅は自動の幅より優先する"]]',
    long: "[5]",
    autoWidths:
      '[{"column":0,"width":60},{"column":1,"width":90},{"column":2,"width":112},{"column":3,"width":78},{"column":4,"width":92},{"column":5,"width":713}]',
  },
};

export const TwoLongColumns: Story = {
  name: "TwoLongColumns",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明","備考"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を決め直す。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えず、読者がつまみで変えた列の幅は自動の幅より優先する","長文の列が 2 つある表の備考の列の文字"]]',
    long: "[1,2]",
    autoWidths:
      '[{"column":0,"width":82},{"column":1,"width":740},{"column":2,"width":323}]',
  },
};

export const NarrowScroll: Story = {
  name: "NarrowScroll",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明","備考"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を決め直す。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えず、読者がつまみで変えた列の幅は自動の幅より優先する","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を決め直す。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えず、読者がつまみで変えた列の幅は自動の幅より優先する"]]',
    long: "[1,2]",
    overflow: "true",
    autoWidths:
      '[{"column":0,"width":82},{"column":1,"width":630},{"column":2,"width":630}]',
  },
};

export const WidthRange: Story = {
  name: "WidthRange",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明","備考"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を決め直す。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えず、読者がつまみで変えた列の幅は自動の幅より優先する","補足"]]',
    long: "[1]",
    widthRanges: '[{"column":1,"min":20,"max":30}]',
    autoWidths:
      '[{"column":0,"width":82},{"column":1,"width":420},{"column":2,"width":72}]',
  },
};

export const LongColumnTextFilter: Story = {
  name: "LongColumnTextFilter",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を決め直す。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えず、読者がつまみで変えた列の幅は自動の幅より優先する"]]',
    long: "[1]",
    filters: '[{"column":0,"kind":"select"},{"column":1,"kind":"text"}]',
    openFilter: "1",
    autoWidths: '[{"column":0,"width":82},{"column":1,"width":1063}]',
  },
};

/** 列の幅のつまみのストーリーの共通の引数 */
const resizeArgs = {
  kind: "data",
  features: '["sort","pin","filter","resize"]',
  columns: '["名前","説明","更新日"]',
  rows: '[["りんご","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測る","2026-10-01"],["みかん","印刷を修正する","2026-10-10"]]',
};

export const Resizable: Story = {
  name: "Resizable",
  parameters: { server: { id: "table" } },
  args: resizeArgs,
};

export const ResizeDragging: Story = {
  name: "ResizeDragging",
  parameters: { server: { id: "table" } },
  args: { ...resizeArgs, resizing: 0 },
};

export const ColumnResized: Story = {
  name: "ColumnResized",
  parameters: { server: { id: "table" } },
  args: { ...resizeArgs, widths: '[{"column":0,"width":200}]' },
};

export const WideResized: Story = {
  name: "WideResized",
  parameters: { server: { id: "table" } },
  args: { ...resizeArgs, wide: "[1]", widths: '[{"column":1,"width":110}]' },
};

/** 行のキーを持つ表の状態の共通の引数（4 列・4 行） */
const keyedArgs = {
  kind: "data",
  features: '["sort","pin","filter"]',
  columns: '["タイトル","状態","担当","更新日"]',
  rows: '[["設計","未着手","佐藤","2026-11-20"],["列の幅を広げる","進行中","鈴木","2026-11-22"],["列の並べ替えを使用する","進行中","佐藤","2026-11-18"],["ピン止めを使用する","完了","田中","2026-11-15"]]',
  rowKeys: '["R1","R2","R3","R4"]',
};

/** 行を押せる表とセルの編集の状態の共通の引数 */
const pressableArgs = { ...keyedArgs, pressable: true };

export const RowPressable: Story = {
  name: "RowPressable",
  parameters: { server: { id: "table" } },
  args: { ...pressableArgs, focusRow: 3 },
};

export const CellEditable: Story = {
  name: "CellEditable",
  parameters: { server: { id: "table" } },
  args: { ...pressableArgs, editable: "[2]" },
};

export const CellFocusable: Story = {
  name: "CellFocusable",
  parameters: { server: { id: "table" } },
  args: {
    ...keyedArgs,
    editable: "[1,2]",
    lockedRows: "[2]",
    focusCell: '{"row":1,"column":2}',
  },
};

export const CellEditing: Story = {
  name: "CellEditing",
  parameters: { server: { id: "table" } },
  args: {
    ...pressableArgs,
    editable: "[2]",
    editing: '{"row":1,"column":2,"value":"鈴木"}',
  },
};

export const AddRow: Story = {
  name: "AddRow",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["列の幅を広げる","進行中","鈴木","2026-11-22"]]',
    rowKeys: '["R1","R2"]',
    addRow: true,
  },
};

export const Paged: Story = {
  name: "Paged",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["列の幅を広げる","レビュー中","佐藤","2026-11-20"],["狭い幅で列を隠す","完了","鈴木","2026-11-28"]]',
    pager: '{"page":1,"pageSize":2,"total":5}',
  },
};

export const PagedLast: Story = {
  name: "PagedLast",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["ページで区切る","レビュー中","田中","2026-12-10"]]',
    pager: '{"page":3,"pageSize":2,"total":5}',
  },
};

export const PagedEmpty: Story = {
  name: "PagedEmpty",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: "[]",
    pager: '{"page":1,"pageSize":2,"total":0}',
  },
};

export const PagedPhone: Story = {
  name: "PagedPhone",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["列の幅を広げる","レビュー中","佐藤","2026-11-20"],["狭い幅で列を隠す","完了","鈴木","2026-11-28"]]',
    overflow: true,
    pager: '{"page":1,"pageSize":50,"total":500}',
  },
};

export const RowOptions: Story = {
  name: "RowOptions",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["実装","進行中","鈴木","2026-11-22"],["取り下げた案","完了","佐藤","2026-11-18"],["ピン止め","完了","田中","2026-11-15"]]',
    rowKeys: '["t-1","t-2","t-3","t-4"]',
    pressable: "true",
    editable: "[2]",
    lockedRows: "[1]",
    rowClasses: '["","","is-withdrawn",""]',
    cellClasses: '[{"row":3,"column":2,"className":"is-dirty"}]',
  },
};

export const RowSelected: Story = {
  name: "RowSelected",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["実装","進行中","鈴木","2026-11-22"],["取り下げた案","完了","佐藤","2026-11-18"]]',
    rowKeys: '["t-1","t-2","t-3"]',
    pressable: "true",
    selectedRow: "1",
  },
};

export const AddInput: Story = {
  name: "AddInput",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["実装","進行中","鈴木","2026-11-22"]]',
    rowKeys: '["t-1","t-2"]',
    addRow: "true",
    addInput:
      '{"id":"story-add","keyTitle":"行のキー","key":"t-6","fields":[{"label":"タイトル","value":"列の幅を見積もる"},{"label":"状態","value":"未着手"},{"label":"担当","value":"田中"},{"label":"更新日","value":""}],"error":""}',
  },
};

export const AddInputDuplicateKey: Story = {
  name: "AddInputDuplicateKey",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["実装","進行中","鈴木","2026-11-22"]]',
    rowKeys: '["t-1","t-2"]',
    addRow: "true",
    addInput:
      '{"id":"story-add","keyTitle":"行のキー","key":"t-2","fields":[{"label":"タイトル","value":"列の幅を見積もる"},{"label":"状態","value":"未着手"},{"label":"担当","value":"田中"},{"label":"更新日","value":""}],"error":"行のキー t-2 は既にあるため追加できませんでした。別のキーを入力してください。"}',
  },
};

export const AddInputEmptyKey: Story = {
  name: "AddInputEmptyKey",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["実装","進行中","鈴木","2026-11-22"]]',
    rowKeys: '["t-1","t-2"]',
    addRow: "true",
    addInput:
      '{"id":"story-add","keyTitle":"行のキー","key":"","fields":[{"label":"タイトル","value":""},{"label":"状態","value":""},{"label":"担当","value":""},{"label":"更新日","value":""}],"error":"行のキーが空のため追加できませんでした。行のキーを入力してください。"}',
  },
};

export const AddInputSkippedColumn: Story = {
  name: "AddInputSkippedColumn",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日","操作"]',
    rows: '[["設計","未着手","佐藤","2026-11-20","<button type=\\"button\\">削除</button>"],["実装","進行中","鈴木","2026-11-22","<button type=\\"button\\">削除</button>"]]',
    rowKeys: '["t-1","t-2"]',
    addRow: "true",
    addInput:
      '{"id":"story-add","keyTitle":"行のキー","key":"t-6","fields":[{"label":"タイトル","value":"列の幅を見積もる"},{"label":"状態","value":"未着手"},{"label":"担当","value":"田中"},{"label":"更新日","value":""}],"error":""}',
  },
};

export const ArrayValues: Story = {
  name: "ArrayValues",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日","タグ"]',
    rows: '[["設計","未着手","佐藤","2026-11-20","<span class=\\"mdmark-cell-chip\\">設計</span><span class=\\"mdmark-cell-chip\\">表</span>"],["実装","進行中","鈴木","2026-11-22","<span class=\\"mdmark-cell-chip\\">表</span>"],["取り下げた案","完了","佐藤","2026-11-18","<span class=\\"mdmark-cell-chip\\">設計</span>"],["ピン止め","完了","田中","2026-11-15",""],["行を押す","未着手","鈴木","2026-11-21","<span class=\\"mdmark-cell-chip\\">設計</span><span class=\\"mdmark-cell-chip\\">表</span><span class=\\"mdmark-cell-chip\\">図</span>"]]',
    filters: '[{"column":4,"kind":"select","match":"any"}]',
    filterValues: '[{"column":4,"values":["設計","表"],"match":"all"}]',
    openFilter: "4",
    arrayColumns: "[4]",
  },
};

export const ArrayValuesRendered: Story = {
  name: "ArrayValuesRendered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日","タグ"]',
    rows: '[["設計","未着手","佐藤","2026-11-20","<span class=\\"app-tags\\">設計 / 表</span>"],["実装","進行中","鈴木","2026-11-22","<span class=\\"app-tags\\">表</span>"],["取り下げた案","完了","佐藤","2026-11-18","<span class=\\"app-tags\\">設計</span>"],["ピン止め","完了","田中","2026-11-15",""],["行を押す","未着手","鈴木","2026-11-21","<span class=\\"app-tags\\">設計 / 表 / 図</span>"]]',
    filters: '[{"column":4,"kind":"select","match":"any"}]',
    filterValues: '[{"column":4,"values":["設計","表"],"match":"all"}]',
    openFilter: "4",
    arrayColumns: "[4]",
    arrayValues:
      '[{"4":["設計","表"]},{"4":["表"]},{"4":["設計"]},{"4":[]},{"4":["設計","表","図"]}]',
  },
};

export const FilterOptionsOrder: Story = {
  name: "FilterOptionsOrder",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態"]',
    rows: '[["設計","完了"],["実装","blocked"],["取り下げた案","未着手"],["ピン止め","archived"],["行を押す","進行中"]]',
    filters:
      '[{"column":1,"kind":"select","options":["未着手","停止中","進行中","完了"]}]',
    openFilter: "1",
  },
};

export const InputCells: Story = {
  name: "InputCells",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["pin","resize"]',
    columns: '["見出し","読み","品詞","優先度"]',
    rows: '[["<input type=\\"text\\" value=\\"表示\\" aria-label=\\"見出し\\">","<input type=\\"text\\" value=\\"ひょうじ\\" aria-label=\\"読み\\">","<select aria-label=\\"品詞\\" style=\\"min-height: 28px\\"><option>名詞</option><option>動詞</option><option>固有名詞（人名）</option></select>","<input type=\\"text\\" value=\\"5\\" aria-label=\\"優先度\\">"]]',
    autoWidths:
      '[{"column":0,"width":120},{"column":1,"width":120},{"column":2,"width":190},{"column":3,"width":96}]',
  },
};

export const NarrowHidden: Story = {
  name: "NarrowHidden",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["列の幅を広げる","進行中","佐藤","2026-11-20"],["狭い幅で列を隠す","未着手","鈴木","2026-11-28"]]',
    narrowHide: '[{"column":2,"maxWidth":767},{"column":3,"maxWidth":767}]',
    narrowHidden: "[2,3]",
  },
};

export const NarrowHiddenSettingsOpen: Story = {
  name: "NarrowHiddenSettingsOpen",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","columns"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["列の幅を広げる","進行中","佐藤","2026-11-20"],["狭い幅で列を隠す","未着手","鈴木","2026-11-28"]]',
    narrowHide: '[{"column":2,"maxWidth":767},{"column":3,"maxWidth":767}]',
    narrowHidden: "[2,3]",
    openColumns: "true",
  },
};

export const CellsTop: Story = {
  name: "CellsTop",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["列の幅を広げる","進行中","佐藤","2026-11-20"],["管理画面の台本の一覧を表のカスタム要素へ置き換え、狭い幅では今の工程・文字数・更新日時の列を隠し、操作の列を並べ替えないようにする","未着手","鈴木","2026-11-28"]]',
    valignTop: "[0,1,2,3]",
  },
};

/** 利用側が `--mdmark-color-bg` を透明にした表の共通の引数 */
const TRANSPARENT_PAGE_BG_ARGS = {
  kind: "data",
  features: '["sort","pin","filter","columns","reorder"]',
  columns:
    '["文書","行数","表","図","Chrome","Edge","Firefox","Safari","iOS Safari","Android Chrome"]',
  rows: '[["導入の手順","128","8","0","18","17","23","16","15","16"]]',
  overflow: true,
  pinned: "[0]",
  transparentBg: true,
};

export const TransparentPageBg: Story = {
  name: "TransparentPageBg",
  parameters: { server: { id: "table" } },
  args: { ...TRANSPARENT_PAGE_BG_ARGS, openColumns: true },
};

/** 用語の下線（位置を持つ要素）にした単語の HTML */
const termHtml = (word: string): string =>
  `<span class="mdmark-term-wrap"><span class="mdmark-term" tabindex="0">${word}</span></span>`;

export const PinnedOverTerms: Story = {
  name: "PinnedOverTerms",
  parameters: { server: { id: "table" } },
  args: {
    features: '["pin"]',
    columns: '["文書","説明","表","図","Chrome","Edge","Firefox","Safari"]',
    rows: JSON.stringify([
      [
        "導入の手順",
        `${termHtml("マーカー")}と${termHtml("テーマ")}の説明`,
        "8",
        "0",
        "18",
        "17",
        "23",
        "16",
      ],
    ]),
    overflow: true,
    pinned: "[0]",
    scrollLeft: 160,
    frameWidth: "640px",
    transparentBg: true,
  },
};

export const TransparentPageBgMenu: Story = {
  name: "TransparentPageBgMenu",
  parameters: { server: { id: "table" } },
  args: { ...TRANSPARENT_PAGE_BG_ARGS, openMenu: true },
};

export const TransparentPageBgFilter: Story = {
  name: "TransparentPageBgFilter",
  parameters: { server: { id: "table" } },
  args: {
    ...TRANSPARENT_PAGE_BG_ARGS,
    filters: '[{"column":4,"kind":"select"}]',
    openFilter: 4,
  },
};

export const CappedColumns: Story = {
  name: "CappedColumns",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明","状態","参照先","補足"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を再計算する。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えない","完了","https://example.com/docs/table/column-width/cap-to-visible-width/2026-12-22","狭い画面で文章の列を横に動かさずに読めるよう、見える幅を超える列のみを狭めて折り返す"]]',
    long: "[1,4]",
    widthRanges: '[{"column":4,"min":40}]',
    overflow: true,
    capped: "[1,3,4]",
    autoWidths:
      '[{"column":0,"width":96},{"column":1,"width":280},{"column":2,"width":96},{"column":3,"width":280},{"column":4,"width":280}]',
  },
};

export const CappedFits: Story = {
  name: "CappedFits",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を再計算する。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えない"]]',
    long: "[1]",
    overflow: false,
    capped: "[1]",
    autoWidths: '[{"column":0,"width":96},{"column":1,"width":584}]',
  },
};

export const CappedWidened: Story = {
  name: "CappedWidened",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","説明","状態","参照先","補足"]',
    rows: '[["表の幅","描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を再計算する。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えない","完了","https://example.com/docs/table/column-width/cap-to-visible-width/2026-12-22","狭い画面で文章の列を横に動かさずに読めるよう、見える幅を超える列のみを狭めて折り返す"]]',
    long: "[1,4]",
    widthRanges: '[{"column":4,"min":40}]',
    overflow: true,
    capped: "[1,3,4]",
    widths: '[{"column":1,"width":480}]',
    autoWidths:
      '[{"column":0,"width":96},{"column":2,"width":96},{"column":3,"width":280},{"column":4,"width":280}]',
  },
};

export const PrintStacked: Story = {
  name: "PrintStacked",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["拠点","1月","2月","3月","4月","5月","6月","7月"]',
    rows: '[["東京","190","243","296","349","402","455","508"],["大阪","227","280","333","386","439","492","545"]]',
    printWidth: 900,
  },
};

export const PrintFits: Story = {
  name: "PrintFits",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize"]',
    columns: '["名前","状態","識別子","資料"]',
    rows: '[["表の幅","確認中","example_identifier_example_identifier_example_identifier_example_identifier","https://example.com/docs/table/column-width/print/fit-paper-width/2026-12-23"]]',
    widths: '[{"column":0,"width":900}]',
    printWidth: 420,
    printBreak: "[2,3]",
  },
};

export const PrintStackedMixed: Story = {
  name: "PrintStackedMixed",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","filter","columns","total"]',
    columns: '["地域","支店","件数","説明","備考"]',
    rows: '[["東日本","札幌","14","受付で本人の確認を済ませた後に、申し込みの内容と受け取りの方法を順に確かめ、変更がある場合は窓口の担当へ伝えて控えを受け取る","控えあり"],["東日本","仙台","11","受け取りの日時と場所を決めて、当日に必要な書類と控えをそろえて持参する","控えなし"],["東日本","東京","40","窓口で控えを受け取る","控えあり"]]',
    rowHeader: 1,
    mergeColumns: "[0]",
    long: "[3]",
    hiddenColumns: "[4]",
    totals: '[{"column":2,"calc":"sum"}]',
    printWidth: 900,
    printBreak: "[3]",
    filters: '[{"column":1,"kind":"select"}]',
    filterValues: '[{"column":1,"values":["札幌","仙台"]}]',
  },
};

export const PrintStackedEmpty: Story = {
  name: "PrintStackedEmpty",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort"]',
    columns: '["拠点","1月","2月","3月","4月","5月","6月","7月"]',
    rows: "[]",
    printWidth: 900,
  },
};

export const PrintNarrow: Story = {
  name: "PrintNarrow",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort"]',
    columns: '["地域","支店","件数"]',
    rows: '[["東日本","札幌","14"],["東日本","仙台","11"]]',
    rowHeader: 1,
    mergeColumns: "[0]",
    printWidth: 200,
  },
};

export const PrintUnmeasured: Story = {
  name: "PrintUnmeasured",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort"]',
    columns: '["名前","説明","状態"]',
    rows: '[["表の幅","受付で本人の確認を済ませた後に、申し込みの内容と受け取りの方法を順に確かめ、変更がある場合は窓口の担当へ伝えて控えを受け取り、翌日までに届く連絡の内容と照らし合わせる","確認中"]]',
    wide: "[1]",
  },
};

export const PrintControlsHidden: Story = {
  name: "PrintControlsHidden",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features:
      '["sort","pin","filter","resize","count","columns","total","copy"]',
    columns: '["名前","説明","更新日"]',
    rows: '[["りんご","描画を速くする","2026-10-01"],["みかん","印刷を修正する","2026-10-10"],["りんご飴","描画の崩れを修正する","2026-10-20"]]',
    filters: '[{"column":2,"kind":"date"}]',
    totals: '[{"column":2,"calc":"count"}]',
  },
};

export const PrintTreeFiltered: Story = {
  name: "PrintTreeFiltered",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["pin","filter","count"]',
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","bool","","","埋め込んだ HTML のオン・オフ"],["aliases[].id","string","","","行の ID"],["aliases[].metadata.alias_type.type","ref | custom","","","値の取り方"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    filters: '[{"column":0,"kind":"text"}]',
    treeFilter: "id",
    example:
      '{"heading":"設定の見本","tabs":[{"name":"最小","lines":[{"text":"features:","path":"features"},{"text":"  table: true","path":"features.table"}]},{"name":"エイリアス","lines":[{"text":"aliases:","path":"aliases[]"},{"text":"  - id: terms","path":"aliases[].id"},{"text":"    metadata:","path":"aliases[].metadata"},{"text":"      alias_type:","path":"aliases[].metadata.alias_type"},{"text":"        type: custom","path":"aliases[].metadata.alias_type.type"}]}],"active":0,"hidden":true}',
  },
};

export const TreeTypes: Story = {
  name: "TreeTypes",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: "[]",
    columns: '["キー","型","必須","既定","説明"]',
    rows: '[["features.table","bool","✓","true","表の機能のオン・オフ"],["features.html","string","","","埋め込んだ HTML の名前"],["aliases","array","","","エイリアスの元の行"],["theme","object","","","テーマの設定"]]',
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
    selectedPath: "features.html",
  },
};

export const TableMenuSpaceFits: Story = {
  name: "TableMenuSpaceFits",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","pin","filter","resize","count"]',
    columns: '["説明","区分"]',
    rows: '[["描画を速くするために、見出しの列ごとの幅を描いた後に一度だけ測り、表の見える幅が変わったときだけ列の幅を再計算する。並べ替え・絞り込み・列の表示の切り替えでは列の幅を変えない","設計"]]',
    long: "[0]",
    overflow: false,
    menuSpace: true,
    capped: "[0]",
    autoWidths: '[{"column":0,"width":428},{"column":1,"width":98}]',
    frameWidth: "560px",
  },
};

/** 幅 800px の画面: 要素の高さに収めた表の横のはみ出しを確認するストーリーに使用する */
const WIDE_VIEWPORT = {
  parameters: {
    server: { id: "table" },
    viewport: {
      options: {
        wide: {
          name: "800x600",
          styles: { width: "800px", height: "600px" },
          type: "desktop",
        },
      },
    },
  },
  globals: { viewport: { value: "wide", isRotated: false } },
};

export const Fill: Story = {
  name: "Fill",
  ...WIDE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter","count"]',
    columns:
      '["タイトル","状態","担当","開始日","期限","対象のシステム","バージョン","見積もり","作業時間","確認した人"]',
    rows: '[["項目 1","未着手","佐藤","2026-12-01","2026-12-15","ライブラリ本体","v0.17.2","1 pt","1 時間","鈴木"],["項目 2","進行中","鈴木","2026-12-02","2026-12-16","ライブラリ本体","v0.17.2","2 pt","2 時間","高橋"],["項目 3","保留","高橋","2026-12-03","2026-12-17","ライブラリ本体","v0.17.2","3 pt","3 時間","佐藤"],["項目 4","完了","佐藤","2026-12-04","2026-12-18","ライブラリ本体","v0.17.2","4 pt","4 時間","鈴木"],["項目 5","未着手","鈴木","2026-12-05","2026-12-19","ライブラリ本体","v0.17.2","5 pt","1 時間","高橋"],["項目 6","進行中","高橋","2026-12-06","2026-12-20","ライブラリ本体","v0.17.2","1 pt","2 時間","佐藤"],["項目 7","保留","佐藤","2026-12-07","2026-12-21","ライブラリ本体","v0.17.2","2 pt","3 時間","鈴木"],["項目 8","完了","鈴木","2026-12-08","2026-12-22","ライブラリ本体","v0.17.2","3 pt","4 時間","高橋"]]',
    overflow: "true",
    pinned: "[0]",
    addRow: "true",
    pager: '{"page":1,"pageSize":8,"total":20}',
    fill: "true",
  },
};

export const FillFewRows: Story = {
  name: "FillFewRows",
  ...WIDE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter","count"]',
    columns:
      '["タイトル","状態","担当","開始日","期限","対象のシステム","バージョン","見積もり","作業時間","確認した人"]',
    rows: '[["項目 1","未着手","佐藤","2026-12-01","2026-12-15","ライブラリ本体","v0.17.2","1 pt","1 時間","鈴木"],["項目 2","進行中","鈴木","2026-12-02","2026-12-16","ライブラリ本体","v0.17.2","2 pt","2 時間","高橋"]]',
    overflow: "true",
    pinned: "[0]",
    addRow: "true",
    fill: "true",
  },
};

export const FillAddInputPhone: Story = {
  name: "FillAddInputPhone",
  ...PHONE_VIEWPORT,
  args: {
    kind: "data",
    features: '["sort","pin","filter"]',
    columns: '["タイトル","状態","担当","更新日"]',
    rows: '[["設計","未着手","佐藤","2026-11-20"],["実装","進行中","鈴木","2026-11-22"],["結合テスト","未着手","高橋","2026-11-24"],["マージ","未着手","佐藤","2026-11-26"]]',
    rowKeys: '["t-1","t-2","t-3","t-4"]',
    overflow: "true",
    addRow: "true",
    addInput:
      '{"id":"story-add","keyTitle":"行のキー","key":"t-6","fields":[{"label":"タイトル","value":"列の幅を決める"},{"label":"状態","value":"未着手"},{"label":"担当","value":"田中"},{"label":"更新日","value":""}],"error":""}',
    fill: "true",
  },
};

export const InlineMarkup: Story = {
  name: "InlineMarkup",
  parameters: { server: { id: "table" } },
  args: {
    kind: "data",
    features: '["sort","rowlink"]',
    columns:
      '["機能の<mark class=\\"mdmark-comment-mark\\">名前</mark>と説明","更新日"]',
    rows: '[["表の<strong>列の並べ替え</strong>と<code>絞り込み</code>を<a href=\\"https://example.com/\\">付ける</a><mark class=\\"mdmark-comment-mark\\">機能</mark>","2026-10-01"],["表の列の並べ替えと絞り込みを付ける機能","2026-10-10"]]',
    rowIds: '["inline","plain"]',
  },
};
