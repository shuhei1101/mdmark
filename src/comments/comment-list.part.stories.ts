import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/CommentList" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Default: Story = {
  name: "Default",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"},{"id":"c-3","docId":"settings","docTitle":"設定","quote":"features","body":"既定の値を表にする","createdAt":"2026-11-28T11:02:00+09:00","createdAtText":"2026/11/28 11:02"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};

export const Selected: Story = {
  name: "Selected",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"},{"id":"c-3","docId":"settings","docTitle":"設定","quote":"features","body":"既定の値を表にする","createdAt":"2026-11-28T11:02:00+09:00","createdAtText":"2026/11/28 11:02"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    selected: '["c-1","c-3"]',
    id: "story-comment-list",
  },
};

export const Editing: Story = {
  name: "Editing",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"},{"id":"c-3","docId":"settings","docTitle":"設定","quote":"features","body":"既定の値を表にする","createdAt":"2026-11-28T11:02:00+09:00","createdAtText":"2026/11/28 11:02"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    editing: '{"id":"c-2","value":"バージョンを固定した URL の例を追加する"}',
    id: "story-comment-list",
  },
};

export const Empty: Story = {
  name: "Empty",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments: "[]",
    id: "story-comment-list",
  },
};

export const LongValues: Story = {
  name: "LongValues",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-9","docId":"guide-table-element","docTitle":"表をカスタム要素で使用する（列の定義・行のデータ・行の単位の指定・状態のイベントとプロパティ・配列の値の列）","quote":"列の幅を指定しない列は、render が返却した入力欄・選択欄の中身が収まる幅を見積もる","body":"参考: https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@0/dist/index.js?cache-bust=20261128T110200Z-abcdefghijklmnopqrstuvwxyz","createdAt":"2026-11-28T12:40:00+09:00","createdAtText":"2026/11/28 12:40"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    selected: '["c-9"]',
    id: "story-comment-list",
  },
};

export const Unanchored: Story = {
  name: "Unanchored",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"u-1","body":"このページの手順を 3 つに分けて、最初に結論を出す","createdAt":"2026-11-28T09:40:00+09:00","createdAtText":"2026/11/28 09:40"},{"id":"u-2","body":"用語の表記をそろえる","createdAt":"2026-11-28T09:55:00+09:00","createdAtText":"2026/11/28 09:55"},{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-3","docId":"settings","docTitle":"設定","quote":"features","body":"既定の値を表にする","createdAt":"2026-11-28T11:02:00+09:00","createdAtText":"2026/11/28 11:02"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};

export const UnanchoredTitled: Story = {
  name: "UnanchoredTitled",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"u-1","body":"このページの手順を 3 つに分けて、最初に結論を出す","createdAt":"2026-11-28T09:40:00+09:00","createdAtText":"2026/11/28 09:40"},{"id":"u-2","body":"用語の表記をそろえる","createdAt":"2026-11-28T09:55:00+09:00","createdAtText":"2026/11/28 09:55"},{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"}]',
    unanchoredTitle: "ページ全体へのコメント",
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};

export const UnanchoredLong: Story = {
  name: "UnanchoredLong",
  parameters: {
    server: { id: "comment-list" },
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
    comments:
      '[{"id":"u-9","body":"参考: https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@0/dist/index.js?cache-bust=20261128T110200Z-abcdefghijklmnopqrstuvwxyz","createdAt":"2026-11-28T12:40:00+09:00","createdAtText":"2026/11/28 12:40"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};

export const Removed: Story = {
  name: "Removed",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"},{"id":"c-3","docId":"settings","docTitle":"設定","quote":"features","body":"既定の値を表にする","createdAt":"2026-11-28T11:02:00+09:00","createdAtText":"2026/11/28 11:02"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    selected: '["c-1","c-2"]',
    removed: '["c-2"]',
    id: "story-comment-list",
  },
};

export const RowSlots: Story = {
  name: "RowSlots",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    leadSlots: "true",
    bodySlots: "true",
    footerSlots: "true",
    id: "story-comment-list",
  },
};

export const RowSlotsRemoved: Story = {
  name: "RowSlotsRemoved",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    leadSlots: "true",
    bodySlots: "true",
    footerSlots: "true",
    removed: '["c-2"]',
    id: "story-comment-list",
  },
};

export const RowSlotsNarrow: Story = {
  name: "RowSlotsNarrow",
  parameters: {
    server: { id: "comment-list" },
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
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","quote":"導入の手順","body":"手順の数を <b>3</b> にする","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","quote":"配布物を読み込む","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"}]',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    leadSlots: "true",
    bodySlots: "true",
    footerSlots: "true",
    id: "story-comment-list",
  },
};

export const LocationQuoteLines: Story = {
  name: "LocationQuoteLines",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"u-1","location":"スレッド › 返信","body":"このスレッドの結論は、導入の手順の 2 段目に反映した","createdAt":"2026-11-28T09:40:00+09:00","createdAtText":"2026/11/28 09:40"},{"id":"u-2","body":"用語の表記をそろえる","createdAt":"2026-11-28T09:55:00+09:00","createdAtText":"2026/11/28 09:55"},{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","location":"<b>準備</b>","quote":"配布物は develop かバージョンのタグを指定した URL で読み込む。バージョンを固定すると、利用側の画面が mdmark の更新で変わらない。develop を指す URL は、利用側の画面が更新に追従する場合だけに使用する。CSS と JavaScript は同じバージョンにそろえる","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","location":"手順 › 2 段目","quote":"配布物を読み込む","body":"手順の数を 3 にする","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"},{"id":"c-3","docId":"settings","docTitle":"設定","location":"キーの一覧","quote":"features","body":"既定の値を表にする","createdAt":"2026-11-28T11:02:00+09:00","createdAtText":"2026/11/28 11:02"}]',
    quoteLines: "2",
    removed: '["c-3"]',
    unanchoredTitle: "スレッドへの返信",
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};

export const LocationEditing: Story = {
  name: "LocationEditing",
  parameters: { server: { id: "comment-list" } },
  args: {
    comments:
      '[{"id":"c-1","docId":"guide-install","docTitle":"導入の手順","location":"<b>準備</b>","quote":"配布物は develop かバージョンのタグを指定した URL で読み込む。バージョンを固定すると、利用側の画面が mdmark の更新で変わらない。develop を指す URL は、利用側の画面が更新に追従する場合だけに使用する。CSS と JavaScript は同じバージョンにそろえる","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"},{"id":"c-2","docId":"guide-install","docTitle":"導入の手順","location":"手順 › 2 段目","quote":"配布物を読み込む","body":"手順の数を 3 にする","createdAt":"2026-11-28T10:20:00+09:00","createdAtText":"2026/11/28 10:20"}]',
    quoteLines: "2",
    editing: '{"id":"c-1","value":"バージョンを固定した URL の例を追加する"}',
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};

export const LocationLongNarrow: Story = {
  name: "LocationLongNarrow",
  parameters: {
    server: { id: "comment-list" },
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
    comments:
      '[{"id":"c-9","docId":"guide-install","docTitle":"導入の手順","location":"設定のキーの一覧 › features › comments › 保存先の関数（WORKSPACE-20261128-mdmark-custom-elements-app-options-0000000001）","quote":"配布物は develop かバージョンのタグを指定した URL で読み込む。バージョンを固定すると、利用側の画面が mdmark の更新で変わらない","body":"バージョンを固定した URL の例を追加する","createdAt":"2026-11-28T10:12:00+09:00","createdAtText":"2026/11/28 10:12"}]',
    quoteLines: "2",
    actions:
      '[{"key":"copy","label":"コピー"},{"key":"issue","label":"Issue 起票"}]',
    id: "story-comment-list",
  },
};
