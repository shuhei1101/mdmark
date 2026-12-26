import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/RowDetail" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Closed: Story = {
  name: "Closed",
  parameters: { server: { id: "row-detail" } },
  args: { row: 1, columns: 3, label: "table" },
};

export const Open: Story = {
  name: "Open",
  parameters: { server: { id: "row-detail" } },
  args: { row: 1, columns: 3, label: "table", open: true },
};

export const InlineMarkup: Story = {
  name: "InlineMarkup",
  parameters: { server: { id: "row-detail" } },
  args: {
    row: 1,
    columns: 3,
    label: "表の列の並べ替えと絞り込みを付ける機能",
    cell: '表の<strong>列の並べ替え</strong>と<code>絞り込み</code>を<a href="https://example.com/">付ける</a><mark class="mdmark-comment-mark">機能</mark>',
  },
};
