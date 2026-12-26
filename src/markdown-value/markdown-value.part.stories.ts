import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/MarkdownValue" } satisfies Meta<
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

export const Default: Story = {
  name: "Default",
  parameters: { server: { id: "markdown-value" } },
  args: {
    markdown:
      "話し合いの**記録**を配置するフォルダ。\n\n- 設定は `workspace.yaml`\n- 記録は `threads/`\n\n作成方法は [ワークスペースの作成](https://example.com/workspace) を参照。",
  },
};

export const Blocks: Story = {
  name: "Blocks",
  parameters: { server: { id: "markdown-value" } },
  args: {
    markdown:
      "次の順で作成する。\n\n3. フォルダを作る\n4. 設定を配置する\n\n> 名前は後から変更できない。\n\n```bash\nnpx mdmark init --config docs/mdmark.config.yaml --out dist/handbook\n```",
  },
};

export const Nested: Story = {
  name: "Nested",
  parameters: { server: { id: "markdown-value" } },
  args: {
    markdown:
      "- 色は `--mdmark-color-text`\n- 角丸は `--mdmark-radius`\n  - 既定は 4px",
  },
};

export const Breaks: Story = {
  name: "Breaks",
  parameters: { server: { id: "markdown-value" } },
  args: {
    markdown:
      "**変数の名前**を一覧にしてほしい。\nダークの値も同じ表に並べてください。",
    breaks: true,
  },
};

export const Literal: Story = {
  name: "Literal",
  parameters: { server: { id: "markdown-value" } },
  args: {
    markdown:
      "ここは <b>太字</b> にしたい &amp;\n\n# 見出し\n\n| 項目 | 値 |\n| --- | --- |\n\n![図](a.png)",
    breaks: true,
  },
};

export const NotInteractive: Story = {
  name: "NotInteractive",
  parameters: { server: { id: "markdown-value" } },
  args: {
    markdown: "**JSON** の値。[例](https://example.com/)",
    interactive: false,
  },
};

export const Long: Story = {
  name: "Long",
  parameters: { server: { id: "markdown-value" }, ...PHONE_VIEWPORT },
  globals: { viewport: { value: "phone", isRotated: false } },
  args: {
    markdown:
      "- 記録の場所: https://example.com/inquiry/records/2026/10/second-week/all-channels-including-phone-and-chat-with-response-time\n- `all_channels_including_phone_and_chat_all_channels_including_phone_and_chat`",
  },
};
