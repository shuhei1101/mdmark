import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/CommentMark" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Default: Story = {
  name: "Default",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "テーマの変数" },
};

export const Expanded: Story = {
  name: "Expanded",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "テーマの変数", expanded: "true" },
};

export const Focused: Story = {
  name: "Focused",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "テーマの変数", focused: "true" },
};

export const OnCalloutTitle: Story = {
  name: "OnCalloutTitle",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "動かない機能", callout: "warning" },
};

export const FocusedOnCalloutTitle: Story = {
  name: "FocusedOnCalloutTitle",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "動かない機能", callout: "warning", focused: "true" },
};

export const Overlap: Story = {
  name: "Overlap",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "変数", overlap: "true" },
};

export const FocusedOverlap: Story = {
  name: "FocusedOverlap",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "変数", overlap: "true", focused: "true" },
};

export const Secondary: Story = {
  name: "Secondary",
  parameters: { server: { id: "comment-mark" } },
  args: { text: "テーマの変数", interactive: "false" },
};

export const ExpandedJoined: Story = {
  name: "ExpandedJoined",
  parameters: { server: { id: "comment-mark" } },
  args: {
    text: "テーマの",
    expanded: "true",
    joinEnd: "true",
    placement: "strong",
  },
};

export const FocusedInCode: Story = {
  name: "FocusedInCode",
  parameters: { server: { id: "comment-mark" } },
  args: {
    text: "const",
    focused: "true",
    joinEnd: "true",
    placement: "code",
  },
};
