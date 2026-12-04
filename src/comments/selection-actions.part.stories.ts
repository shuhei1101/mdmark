import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/SelectionActions" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

/** 390x844 の画面の指定 */
const PHONE_VIEWPORT = {
  viewport: {
    options: {
      phone: {
        name: "390x844",
        styles: { width: "390px", height: "844px" },
        type: "mobile",
      },
    },
  },
};

/** 2 件のボタンの指定（描画のインターフェースへは JSON の文字列で渡す） */
const ACTIONS =
  '[{"id":"ask","label":"AI に質問","icon":"message-circle-question"},{"id":"translate","label":"翻訳","icon":"languages"}]';

export const Default: Story = {
  name: "Default",
  parameters: { server: { id: "selection-actions" } },
  args: { actions: ACTIONS },
};

export const Wrapped: Story = {
  name: "Wrapped",
  parameters: { server: { id: "selection-actions" }, ...PHONE_VIEWPORT },
  globals: { viewport: { value: "phone", isRotated: false } },
  args: { actions: ACTIONS, wrapped: true },
};

export const IconMissing: Story = {
  name: "IconMissing",
  parameters: { server: { id: "selection-actions" } },
  args: {
    actions: '[{"id":"ask","label":"AI に質問","icon":"no-such-icon"}]',
  },
};
