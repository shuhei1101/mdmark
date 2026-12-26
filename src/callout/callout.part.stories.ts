import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/Callout" } satisfies Meta<Record<string, unknown>>;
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

export const Note: Story = {
  name: "Note",
  parameters: { server: { id: "callout" } },
  args: { kind: "note" },
};

export const Tip: Story = {
  name: "Tip",
  parameters: { server: { id: "callout" } },
  args: { kind: "tip" },
};

export const Important: Story = {
  name: "Important",
  parameters: { server: { id: "callout" } },
  args: { kind: "important" },
};

export const Warning: Story = {
  name: "Warning",
  parameters: { server: { id: "callout" } },
  args: { kind: "warning" },
};

export const Caution: Story = {
  name: "Caution",
  parameters: { server: { id: "callout" } },
  args: { kind: "caution" },
};

export const Collapsed: Story = {
  name: "Collapsed",
  parameters: { server: { id: "callout" } },
  args: { kind: "warning", collapsed: true },
};

export const CollapsedOpened: Story = {
  name: "CollapsedOpened",
  parameters: { server: { id: "callout" } },
  args: { kind: "warning", collapsed: true, open: true },
};

export const Long: Story = {
  name: "Long",
  parameters: { server: { id: "callout" } },
  args: {
    kind: "note",
    body: '<p>1 つ目の段落です。注意書きの中でも、本文と同じ間隔で段落が続きます。</p><p>2 つ目の段落です。長い文は枠の幅で折り返し、枠の中に収まります。長い文は枠の幅で折り返し、枠の中に収まります。</p><pre tabindex="0" aria-label="コード: ts"><code class="language-ts">const note = &quot;コードブロックも枠の中に収まる&quot;;</code></pre>',
  },
};

export const Titled: Story = {
  name: "Titled",
  parameters: { server: { id: "callout" } },
  args: { kind: "tip", title: "設定を先に確認する" },
};

export const TitledCollapsed: Story = {
  name: "TitledCollapsed",
  parameters: { server: { id: "callout" } },
  args: { kind: "warning", title: "古いバージョンの設定", collapsed: true },
};

export const OpenPlus: Story = {
  name: "OpenPlus",
  parameters: { server: { id: "callout" } },
  args: { kind: "warning", collapsed: true, open: true },
};

export const Nested: Story = {
  name: "Nested",
  parameters: { server: { id: "callout" } },
  args: { kind: "warning", title: "バージョンを上げる前に", nested: true },
};

export const TitleInlineMarkup: Story = {
  name: "TitleInlineMarkup",
  parameters: { server: { id: "callout" }, ...PHONE_VIEWPORT },
  globals: { viewport: { value: "phone", isRotated: false } },
  args: {
    kind: "warning",
    title:
      'バージョンを<strong>上げる前</strong>に<code>設定</code>と<a href="https://example.com/">変更履歴</a>を確認し、<mark class="mdmark-comment-mark">動かない機能</mark>が無いかを調べる',
  },
};

export const CollapsedTitleInlineMarkup: Story = {
  name: "CollapsedTitleInlineMarkup",
  parameters: { server: { id: "callout" }, ...PHONE_VIEWPORT },
  globals: { viewport: { value: "phone", isRotated: false } },
  args: {
    kind: "warning",
    collapsed: true,
    title:
      'バージョンを<strong>上げる前</strong>に<code>設定</code>と<a href="https://example.com/">変更履歴</a>を確認し、<mark class="mdmark-comment-mark">動かない機能</mark>が無いかを調べる',
  },
};
