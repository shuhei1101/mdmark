import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/MapAxisGrid" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

/** 描画のインターフェースの部品 */
const server = { server: { id: "map-axis-grid" } };

export const Gantt: Story = {
  name: "Gantt",
  parameters: server,
  args: { kind: "gantt" },
};

export const Timeline: Story = {
  name: "Timeline",
  parameters: server,
  args: { kind: "timeline" },
};

export const GitGraph: Story = {
  name: "GitGraph",
  parameters: server,
  args: { kind: "gitGraph" },
};

export const Journey: Story = {
  name: "Journey",
  parameters: server,
  args: { kind: "journey" },
};

export const Block: Story = {
  name: "Block",
  parameters: server,
  args: { kind: "block" },
};

export const GanttCollapsed: Story = {
  name: "GanttCollapsed",
  parameters: server,
  args: { kind: "gantt", collapsed: '["開発"]' },
};

export const TimelineCollapsed: Story = {
  name: "TimelineCollapsed",
  parameters: server,
  args: {
    kind: "timeline",
    collapsed: '["記法を作る"]',
    titleLines: '{"記法を作る": 1}',
  },
};

export const JourneyCollapsed: Story = {
  name: "JourneyCollapsed",
  parameters: server,
  args: {
    kind: "journey",
    collapsed: '["点検する"]',
    titleLines: '{"点検する": 1}',
  },
};

export const BlockCollapsed: Story = {
  name: "BlockCollapsed",
  parameters: server,
  args: { kind: "block", collapsed: '["core"]' },
};

export const GanttEntered: Story = {
  name: "GanttEntered",
  parameters: server,
  args: { kind: "gantt", entered: "s3" },
};

export const BlockEntered: Story = {
  name: "BlockEntered",
  parameters: server,
  args: { kind: "block", entered: "core" },
};

export const GanttSelected: Story = {
  name: "GanttSelected",
  parameters: server,
  args: { kind: "gantt", selected: '{"kind": "item", "key": "des"}' },
};

export const GitBranchSelected: Story = {
  name: "GitBranchSelected",
  parameters: server,
  args: { kind: "gitGraph", selected: '{"kind": "branch", "key": "feat"}' },
};

export const JourneyActorSelected: Story = {
  name: "JourneyActorSelected",
  parameters: server,
  args: { kind: "journey", selected: '{"kind": "actor", "key": "AI"}' },
};

export const Played: Story = {
  name: "Played",
  parameters: server,
  args: { kind: "gitGraph", focus: '{"nodes": ["c6"]}' },
};

export const Colored: Story = {
  name: "Colored",
  parameters: server,
  args: { kind: "gantt", layout: "colored" },
};

export const HintsOff: Story = {
  name: "HintsOff",
  parameters: server,
  args: { kind: "gantt", hints: false },
};

export const Narrow: Story = {
  name: "Narrow",
  parameters: server,
  args: { kind: "gantt", frameWidth: "390px" },
};

export const GanttLineBreaks: Story = {
  name: "GanttLineBreaks",
  parameters: server,
  args: { kind: "gantt", sample: "line-breaks" },
};

export const TimelineLineBreaks: Story = {
  name: "TimelineLineBreaks",
  parameters: server,
  args: { kind: "timeline", sample: "line-breaks" },
};

export const GitGraphLineBreaks: Story = {
  name: "GitGraphLineBreaks",
  parameters: server,
  args: { kind: "gitGraph", sample: "line-breaks" },
};

export const JourneyLineBreaks: Story = {
  name: "JourneyLineBreaks",
  parameters: server,
  args: {
    kind: "journey",
    sample: "line-breaks",
    titleLines: '{"節名の一<br>節名の二": 2}',
  },
};

export const BlockLineBreaks: Story = {
  name: "BlockLineBreaks",
  parameters: server,
  args: { kind: "block", sample: "line-breaks" },
};

export const GitGraphLongText: Story = {
  name: "GitGraphLongText",
  parameters: server,
  args: { kind: "gitGraph", sample: "long" },
};

export const JourneyLongText: Story = {
  name: "JourneyLongText",
  parameters: server,
  args: { kind: "journey", sample: "long" },
};

export const GanttLongText: Story = {
  name: "GanttLongText",
  parameters: server,
  args: { kind: "gantt", sample: "long" },
};

export const TimelineLongText: Story = {
  name: "TimelineLongText",
  parameters: server,
  args: { kind: "timeline", sample: "long" },
};

export const BlockLongText: Story = {
  name: "BlockLongText",
  parameters: server,
  args: { kind: "block", sample: "long" },
};

export const LongTextCollapsed: Story = {
  name: "LongTextCollapsed",
  parameters: server,
  args: { kind: "closed" },
};

export const TruncatedTip: Story = {
  name: "TruncatedTip",
  parameters: server,
  args: {
    kind: "gitGraph",
    sample: "long",
    selected: `{"kind": "branch", "key": "利用者の登録から初回の請求が確定するまでの手続きをまとめて受け持つ処理のまとまり"}`,
    focusText: ".map-axis-branch.is-truncated",
  },
};

export const BlockHeadlessLink: Story = {
  name: "BlockHeadlessLink",
  parameters: server,
  args: { kind: "block", sample: "headless" },
};

export const GitBranchTip: Story = {
  name: "GitBranchTip",
  parameters: server,
  args: {
    kind: "gitGraph",
    focusText: ".map-axis-branch-head .mdmark-diagram-info",
  },
};

export const GitBranchColored: Story = {
  name: "GitBranchColored",
  parameters: server,
  args: { kind: "gitGraph", layout: "colored" },
};

export const GitBranchWalked: Story = {
  name: "GitBranchWalked",
  parameters: server,
  args: { kind: "gitGraph", focus: '{"nodes": [], "branches": ["feat"]}' },
};

export const TimelineLongItems: Story = {
  name: "TimelineLongItems",
  parameters: server,
  args: {
    kind: "timeline",
    sample: "long-items",
    itemLines:
      '{"n1": 7, "n2": 7, "MarkdownDocumentRendererFactoryProvider1": 4, "MarkdownDocumentRendererFactoryProvider2": 4}',
  },
};

export const GitGraphLongItems: Story = {
  name: "GitGraphLongItems",
  parameters: server,
  args: {
    kind: "gitGraph",
    sample: "long-items",
    itemLines: '{"MarkdownDocumentRendererFactoryProvider1": 3}',
  },
};

export const JourneyLongItems: Story = {
  name: "JourneyLongItems",
  parameters: server,
  args: { kind: "journey", sample: "long-items" },
};

export const BlockLongItems: Story = {
  name: "BlockLongItems",
  parameters: server,
  args: { kind: "block", sample: "long-items" },
};

export const BlockLongWireLabels: Story = {
  name: "BlockLongWireLabels",
  parameters: server,
  args: { kind: "block", sample: "wire-long" },
};

export const BlockWireLabelPlaces: Story = {
  name: "BlockWireLabelPlaces",
  parameters: server,
  args: { kind: "block", sample: "wire-places" },
};

export const BlockNestedWireLabels: Story = {
  name: "BlockNestedWireLabels",
  parameters: server,
  args: { kind: "block", sample: "wire-nested" },
};

export const BlockNestedWireLabelsCollapsed: Story = {
  name: "BlockNestedWireLabelsCollapsed",
  parameters: server,
  args: {
    kind: "block",
    sample: "wire-nested",
    collapsed: '["application_receipt_and_review"]',
  },
};

export const BlockNestedWireLabelsEntered: Story = {
  name: "BlockNestedWireLabelsEntered",
  parameters: server,
  args: {
    kind: "block",
    sample: "wire-nested",
    entered: "application_receipt_and_review",
    trail: '{"right": 225, "bottom": 26}',
  },
};
