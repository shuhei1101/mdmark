import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/DetailsRange" } satisfies Meta<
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

/** 装飾・リンク・脚注の参照・コメントのマーカーを途中に持つ長いタイトル */
const INLINE_MARKUP_TITLE =
  '設定を<strong>上書きする</strong>前に<code>theme</code>と<a href="https://example.com/">変更履歴</a><sup class="mdmark-fn-ref"><a class="mdmark-fn-link" href="#mdmark-fn-1">1</a></sup>を確認し、<mark class="mdmark-comment-mark" tabindex="0" role="button">動かない機能</mark>が無いかを調べる手順';

export const Closed: Story = {
  name: "Closed",
  parameters: { server: { id: "details-range" } },
  args: { title: "補足の手順", html: "<p>中身の段落</p>" },
};

export const Open: Story = {
  name: "Open",
  parameters: { server: { id: "details-range" } },
  args: { title: "実行の例", html: "<p>中身の段落</p>", open: true },
};

export const TitleInlineMarkup: Story = {
  name: "TitleInlineMarkup",
  parameters: { server: { id: "details-range" }, ...PHONE_VIEWPORT },
  globals: { viewport: { value: "phone", isRotated: false } },
  args: { title: INLINE_MARKUP_TITLE, html: "<p>中身の段落</p>" },
};

export const TitleInlineMarkupOpen: Story = {
  name: "TitleInlineMarkupOpen",
  parameters: { server: { id: "details-range" }, ...PHONE_VIEWPORT },
  globals: { viewport: { value: "phone", isRotated: false } },
  args: { title: INLINE_MARKUP_TITLE, html: "<p>中身の段落</p>", open: true },
};
