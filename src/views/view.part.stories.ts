import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/View" } satisfies Meta<Record<string, unknown>>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Board: Story = {
  name: "Board",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    id: "story-view",
  },
};

export const Table: Story = {
  name: "Table",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    mode: "table",
    filters: '[{"column":2,"kind":"select"}]',
    id: "story-view",
  },
};

export const TableSortOrder: Story = {
  name: "TableSortOrder",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    mode: "table",
    id: "story-view",
    sortOrder: '{"状態":{"未着手":1,"進行中":2,"完了":3}}',
  },
};

export const TableFilteredSelect: Story = {
  name: "TableFilteredSelect",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    mode: "table",
    filters: '[{"column":2,"kind":"select"}]',
    filterValues: '[{"column":2,"values":["佐藤"]}]',
    id: "story-view",
  },
};

export const BoardAfterFilter: Story = {
  name: "BoardAfterFilter",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    filters: '[{"column":2,"kind":"select"}]',
    filterValues: '[{"column":2,"values":["佐藤"]}]',
    id: "story-view",
  },
};

export const TableFilteredText: Story = {
  name: "TableFilteredText",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    mode: "table",
    filters: '[{"column":0,"kind":"text"}]',
    filterValues: '[{"column":0,"text":"表"}]',
    openFilter: "0",
    id: "story-view",
  },
};

export const TableNoMatch: Story = {
  name: "TableNoMatch",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    mode: "table",
    filters: '[{"column":0,"kind":"text"}]',
    filterValues: '[{"column":0,"text":"山田"}]',
    id: "story-view",
  },
};

export const DefaultIcons: Story = {
  name: "DefaultIcons",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態"]',
    items:
      '[["項目 1","未着手"],["項目 2","進行中"],["項目 3","保留"],["項目 4","完了"],["項目 5","中止"]]',
    group: "状態",
    id: "story-view",
  },
};

export const OverriddenIcons: Story = {
  name: "OverriddenIcons",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"],["アイコンを決める","完了","高橋"],["印刷を修正する","進行中",""]]',
    group: "状態",
    icons: '{"未着手":"inbox","完了":"archive"}',
    id: "story-view",
  },
};

export const ManyColumns: Story = {
  name: "ManyColumns",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","段階"]',
    items:
      '[["項目 1","受付"],["項目 2","設計"],["項目 3","実装"],["項目 4","テスト"],["項目 5","レビュー"],["項目 6","リリース"],["項目 7","運用"]]',
    group: "段階",
    id: "story-view",
  },
};

export const LongTitleEmptyValue: Story = {
  name: "LongTitleEmptyValue",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当","期限"]',
    items:
      '[["利用側のページが自分の JavaScript からビューを描き、拡張のモジュールからも同じ関数を呼べるようにして、文書のマーカーと同じ外観で出す","進行中","佐藤",""],["短いタイトル","進行中","","2026-11-01"]]',
    group: "状態",
    id: "story-view",
  },
};

export const BoardDisabled: Story = {
  name: "BoardDisabled",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"]]',
    group: "段階",
    boardDisabled: "story-warning",
    id: "story-view",
  },
};

export const TableOnly: Story = {
  name: "TableOnly",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"]]',
    id: "story-view",
  },
};

export const BoardPressable: Story = {
  name: "BoardPressable",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    keys: '["T1","T2","T3"]',
    group: "状態",
    id: "story-view",
  },
};

export const TablePressable: Story = {
  name: "TablePressable",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    keys: '["T1","T2","T3"]',
    group: "状態",
    mode: "table",
    id: "story-view",
  },
};

export const CardSlots: Story = {
  name: "CardSlots",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    keys: '["T1","T2","T3"]',
    group: "状態",
    cardSlots: "true",
    id: "story-view",
  },
};

export const BoardSelected: Story = {
  name: "BoardSelected",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    keys: '["T1","T2","T3"]',
    group: "状態",
    selected: "T2",
    id: "story-view",
  },
};

export const TableSelected: Story = {
  name: "TableSelected",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    keys: '["T1","T2","T3"]',
    group: "状態",
    mode: "table",
    selected: "T2",
    id: "story-view",
  },
};

export const OrderedWithEmpty: Story = {
  name: "OrderedWithEmpty",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    group: "状態",
    order: '["未着手","進行中","保留","完了"]',
    columnEmptyText: '{"保留":"保留中の項目はありません"}',
    id: "story-view",
  },
};

export const OrderedWithExtra: Story = {
  name: "OrderedWithExtra",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["下書きをまとめる","中止","高橋"],["コメントを保存する","未着手","鈴木"]]',
    group: "状態",
    order: '["未着手","進行中"]',
    id: "story-view",
  },
};

export const NoControls: Story = {
  name: "NoControls",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    group: "状態",
    filters: '[{"column":2,"kind":"select"}]',
    viewSwitch: "false",
    filterDrawer: "false",
    id: "story-view",
    mode: "table",
  },
};

export const Stacked: Story = {
  name: "Stacked",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    group: "状態",
    order: '["未着手","進行中","保留","完了"]',
    columnEmptyText: '{"保留":"保留中の項目はありません"}',
    stacked: "true",
    id: "story-view",
  },
};

export const DragScroll: Story = {
  name: "DragScroll",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns: '["タイトル","状態"]',
    items:
      '[["A","未着手"],["B","進行中"],["C","保留"],["D","レビュー"],["E","完了"],["F","中止"]]',
    group: "状態",
    dragScroll: "true",
    id: "story-view",
  },
};

export const FillBoard: Story = {
  name: "FillBoard",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns: '["タイトル","状態"]',
    items:
      '[["項目 1","未着手"],["項目 2","未着手"],["項目 3","未着手"],["項目 4","未着手"],["項目 5","未着手"],["項目 6","未着手"],["項目 7","未着手"],["項目 8","未着手"],["項目 9","進行中"],["項目 10","保留"],["項目 11","レビュー"],["項目 12","完了"],["項目 13","中止"]]',
    group: "状態",
    dragScroll: "true",
    fill: "true",
    id: "story-view",
  },
};

export const FillStacked: Story = {
  name: "FillStacked",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns: '["タイトル","状態"]',
    items:
      '[["項目 1","未着手"],["項目 2","未着手"],["項目 3","未着手"],["項目 4","進行中"],["項目 5","進行中"],["項目 6","完了"]]',
    group: "状態",
    stacked: "true",
    fill: "true",
    id: "story-view",
  },
};

export const FillTable: Story = {
  name: "FillTable",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns:
      '["タイトル","状態","担当","開始日","期限","対象のシステム","バージョン","見積もり","作業時間","確認した人"]',
    items:
      '[["項目 1","未着手","佐藤","2026-12-01","2026-12-15","ライブラリ本体","v0.17.2","1 pt","1 時間","鈴木"],["項目 2","進行中","鈴木","2026-12-02","2026-12-16","ライブラリ本体","v0.17.2","2 pt","2 時間","高橋"],["項目 3","保留","高橋","2026-12-03","2026-12-17","ライブラリ本体","v0.17.2","3 pt","3 時間","佐藤"],["項目 4","完了","佐藤","2026-12-04","2026-12-18","ライブラリ本体","v0.17.2","4 pt","4 時間","鈴木"],["項目 5","未着手","鈴木","2026-12-05","2026-12-19","ライブラリ本体","v0.17.2","5 pt","1 時間","高橋"],["項目 6","進行中","高橋","2026-12-06","2026-12-20","ライブラリ本体","v0.17.2","1 pt","2 時間","佐藤"],["項目 7","保留","佐藤","2026-12-07","2026-12-21","ライブラリ本体","v0.17.2","2 pt","3 時間","鈴木"],["項目 8","完了","鈴木","2026-12-08","2026-12-22","ライブラリ本体","v0.17.2","3 pt","4 時間","高橋"]]',
    group: "状態",
    mode: "table",
    fill: "true",
    id: "story-view",
  },
};

export const BoardColumnCounts: Story = {
  name: "BoardColumnCounts",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    group: "状態",
    order: '["未着手","進行中","保留"]',
    boardColumns: '{"未着手":{"count":1234},"保留":{"count":0}}',
    id: "story-view",
  },
};

export const BoardColumnFooters: Story = {
  name: "BoardColumnFooters",
  parameters: { server: { id: "view" } },
  args: {
    columns: '["タイトル","状態","担当"]',
    items:
      '[["ビューを描く","進行中","佐藤"],["コメントを保存する","未着手","鈴木"],["表を絞り込む","未着手","佐藤"]]',
    group: "状態",
    order: '["未着手","進行中","保留"]',
    boardColumns:
      '{"未着手":{"count":1234,"footer":true},"進行中":{"footer":true},"保留":{"footer":true}}',
    dragScroll: "true",
    id: "story-view",
  },
};

export const FillBoardColumnFooters: Story = {
  name: "FillBoardColumnFooters",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns: '["タイトル","状態"]',
    items:
      '[["項目 1","未着手"],["項目 2","未着手"],["項目 3","未着手"],["項目 4","未着手"],["項目 5","未着手"],["項目 6","未着手"],["項目 7","未着手"],["項目 8","未着手"],["項目 9","進行中"]]',
    group: "状態",
    order: '["未着手","進行中","完了"]',
    boardColumns:
      '{"未着手":{"count":1234,"footer":true},"進行中":{"footer":true},"完了":{"footer":true}}',
    fill: "true",
    id: "story-view",
  },
};

export const FillStackedColumnFooters: Story = {
  name: "FillStackedColumnFooters",
  parameters: {
    server: { id: "view" },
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
  args: {
    columns: '["タイトル","状態"]',
    items:
      '[["項目 1","未着手"],["項目 2","未着手"],["項目 3","未着手"],["項目 4","未着手"],["項目 5","未着手"],["項目 6","未着手"],["項目 7","未着手"],["項目 8","未着手"],["項目 9","進行中"]]',
    group: "状態",
    order: '["未着手","進行中","完了"]',
    boardColumns:
      '{"未着手":{"count":1234,"footer":true},"進行中":{"footer":true},"完了":{"footer":true}}',
    stacked: "true",
    fill: "true",
    id: "story-view",
  },
};
