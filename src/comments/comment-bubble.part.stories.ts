import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/CommentBubble" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Single: Story = {
  name: "Single",
  parameters: { server: { id: "comment-bubble" } },
  args: { quote: "テーマの変数", bodies: '["変数の名前を一覧にしてほしい"]' },
};

export const Multiple: Story = {
  name: "Multiple",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies:
      '["変数の名前を一覧にしてほしい","既定の値も並べると、上書きするときに迷わずに済みます。ダークの値も同じ表に並べてください。\\n2 行目の続き"]',
  },
};

export const EscapedBody: Story = {
  name: "EscapedBody",
  parameters: { server: { id: "comment-bubble" } },
  args: { quote: "テーマの変数", bodies: '["ここは <b>太字</b> にしたい"]' },
};

export const Editable: Story = {
  name: "Editable",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies:
      '["ここは <b>太字</b> にしたい","角丸は 6px のままでよいと思います。"]',
    canEdit: "true",
    canRemove: "true",
  },
};

export const RemoveOnly: Story = {
  name: "RemoveOnly",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canRemove: "true",
  },
};

export const Editing: Story = {
  name: "Editing",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies:
      '["ここは <b>太字</b> にしたい","角丸は 6px のままでよいと思います。"]',
    canEdit: "true",
    canRemove: "true",
    editIndex: "0",
    draft: "ここは <b>太字</b> にしたい。見出しも同じにする",
  },
};

export const Updating: Story = {
  name: "Updating",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canEdit: "true",
    editIndex: "0",
    draft: "ここは <b>太字</b> にしたい。見出しも同じにする",
    editState: "saving",
  },
};

export const UpdateEmpty: Story = {
  name: "UpdateEmpty",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canEdit: "true",
    editIndex: "0",
    editState: "empty",
  },
};

export const UpdateFailed: Story = {
  name: "UpdateFailed",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canEdit: "true",
    editIndex: "0",
    draft: "ここは <b>太字</b> にしたい。見出しも同じにする",
    editState: "failed",
  },
};

export const RemoveConfirm: Story = {
  name: "RemoveConfirm",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canEdit: "true",
    canRemove: "true",
    confirmIndex: "0",
  },
};

export const Removing: Story = {
  name: "Removing",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canRemove: "true",
    confirmIndex: "0",
    removeState: "removing",
  },
};

export const RemoveFailed: Story = {
  name: "RemoveFailed",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["ここは <b>太字</b> にしたい"]',
    canRemove: "true",
    confirmIndex: "0",
    removeState: "failed",
  },
};

export const MarkdownBody: Story = {
  name: "MarkdownBody",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies:
      '["**変数の名前**を一覧にしてほしい。\\nダークの値も同じ表に並べてください。\\n\\n- 色は `--mdmark-color-text`\\n- 角丸は `--mdmark-radius`\\n  - 既定は 4px\\n\\n詳細は [テーマの一覧](https://example.com/theme) を参照。","1. 設定を開く\\n2. 値を変える\\n\\n> 既定の値は変えない。\\n\\n```css\\n.mdmark { --mdmark-radius: 6px; --mdmark-color-link: #0f766e; }\\n```"]',
    canEdit: true,
    canRemove: true,
  },
};

export const MarkdownEditing: Story = {
  name: "MarkdownEditing",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies:
      '["**変数の名前**を一覧にしてほしい。\\n\\n- 色は `--mdmark-color-text`"]',
    canEdit: true,
    editIndex: 0,
  },
};

export const Grouped: Story = {
  name: "Grouped",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies:
      '["変数の名前を一覧にしてほしい","既定の値も並べてください。","変える手順へのリンクが要る"]',
    groups:
      '[{"quote":"テーマの変数","count":2},{"quote":"変数で変える","count":1}]',
    canEdit: "true",
    canRemove: "true",
  },
};

export const GroupedEditing: Story = {
  name: "GroupedEditing",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["変数の名前を一覧にしてほしい","変える手順へのリンクが要る"]',
    groups:
      '[{"quote":"テーマの変数","count":1},{"quote":"変数で変える","count":1}]',
    canEdit: "true",
    canRemove: "true",
    editIndex: "1",
  },
};

export const GroupedRemoveConfirm: Story = {
  name: "GroupedRemoveConfirm",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote: "テーマの変数",
    bodies: '["変数の名前を一覧にしてほしい","変える手順へのリンクが要る"]',
    groups:
      '[{"quote":"テーマの変数","count":1},{"quote":"変数で変える","count":1}]',
    canEdit: "true",
    canRemove: "true",
    confirmIndex: "1",
  },
};

export const Scrolled: Story = {
  name: "Scrolled",
  parameters: { server: { id: "comment-bubble" } },
  args: {
    quote:
      "利用側のページが自分の JavaScript からビューを描き、拡張のモジュールからも同じ関数を呼べるようにして、文書のマーカーと同じ外観で出す",
    bodies:
      '["1 件目のコメント\\n2 行目の続き\\n3 行目の続き","2 件目のコメント\\n2 行目の続き\\n3 行目の続き","3 件目のコメント\\n2 行目の続き\\n3 行目の続き","4 件目のコメント\\n2 行目の続き\\n3 行目の続き","5 件目のコメント\\n2 行目の続き\\n3 行目の続き","6 件目のコメント\\n2 行目の続き\\n3 行目の続き"]',
    canEdit: "true",
    canRemove: "true",
  },
};
