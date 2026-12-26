import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/MapFlow" } satisfies Meta<Record<string, unknown>>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Default: Story = {
  name: "Default",
  parameters: { server: { id: "map-flow" } },
  args: {},
};

export const Entered: Story = {
  name: "Entered",
  parameters: { server: { id: "map-flow" } },
  args: { entered: "lib" },
};

export const Collapsed: Story = {
  name: "Collapsed",
  parameters: { server: { id: "map-flow" } },
  args: { collapsed: '["read"]' },
};

export const SelectedOne: Story = {
  name: "SelectedOne",
  parameters: { server: { id: "map-flow" } },
  args: { selected: '["mount"]' },
};

export const SelectedTwo: Story = {
  name: "SelectedTwo",
  parameters: { server: { id: "map-flow" } },
  args: { selected: '["mount", "marker"]' },
};

export const Focused: Story = {
  name: "Focused",
  parameters: { server: { id: "map-flow" } },
  args: { focus: '{"nodes": ["layout", "route"], "wires": ["layout->route"]}' },
};

export const NodeFitWidth: Story = {
  name: "NodeFitWidth",
  parameters: { server: { id: "map-flow" } },
  args: { node_fit: "width", source: "long" },
};

export const WireReattached: Story = {
  name: "WireReattached",
  parameters: { server: { id: "map-flow" } },
  args: { ends: '{"to": "top"}' },
};

export const LinkedNode: Story = {
  name: "LinkedNode",
  parameters: { server: { id: "map-flow" } },
  args: { links: '{"mount": "https://example.com/spec"}' },
};

export const GroupNote: Story = {
  name: "GroupNote",
  parameters: { server: { id: "map-flow" } },
  args: { notes: '{"lib": "記法を読み取る部分"}' },
};

export const HintsOff: Story = {
  name: "HintsOff",
  parameters: { server: { id: "map-flow" } },
  args: {
    notes: '{"lib": "記法を読み取る部分", "mount": "文書を描く入口"}',
    hints: "false",
  },
};

export const Narrow: Story = {
  name: "Narrow",
  parameters: { server: { id: "map-flow" } },
  args: {},
};

export const Plain: Story = {
  name: "Plain",
  parameters: { server: { id: "map-flow" } },
  args: { source: "plain" },
};

export const ParallelWires: Story = {
  name: "ParallelWires",
  parameters: { server: { id: "map-flow" } },
  args: { source: "parallel" },
};

export const SharedSide: Story = {
  name: "SharedSide",
  parameters: { server: { id: "map-flow" } },
  args: { source: "shared-side" },
};

export const WrappedName: Story = {
  name: "WrappedName",
  parameters: { server: { id: "map-flow" } },
  args: { source: "wrapped" },
};

export const NameLineBreaks: Story = {
  name: "NameLineBreaks",
  parameters: { server: { id: "map-flow" } },
  args: { source: "line-breaks" },
};

export const PlannedChanges: Story = {
  name: "PlannedChanges",
  parameters: { server: { id: "map-flow" } },
  args: {
    changes:
      '{"user": "added", "user->mount": "added", "mount": "changed", "legacy": "removed", "mount->legacy": "removed"}',
  },
};

export const Styled: Story = {
  name: "Styled",
  parameters: { server: { id: "map-flow" } },
  args: { source: "styled" },
};

export const WireEndsAndShapes: Story = {
  name: "WireEndsAndShapes",
  parameters: { server: { id: "map-flow" } },
  args: { source: "wire-ends" },
};

export const GroupResized: Story = {
  name: "GroupResized",
  parameters: { server: { id: "map-flow" } },
  args: { source: "nested", groupSizes: '{"page": {"w": 336, "h": 274}}' },
};

export const IconsAndShapes: Story = {
  name: "IconsAndShapes",
  parameters: { server: { id: "map-flow" } },
  args: { source: "icons-shapes" },
};

export const DecisionNode: Story = {
  name: "DecisionNode",
  parameters: { server: { id: "map-flow" } },
  args: { source: "decision" },
};

export const PacketVariety: Story = {
  name: "PacketVariety",
  parameters: { server: { id: "map-flow" } },
  args: { source: "packet-variety", selected: '["hub"]' },
};

export const PacketFills: Story = {
  name: "PacketFills",
  parameters: { server: { id: "map-flow" } },
  args: { source: "packet-variety", selected: '["hub"]', packet_fills: "all" },
};

export const PacketPalettes: Story = {
  name: "PacketPalettes",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "packet-variety",
    selected: '["hub"]',
    packet_palettes: "all",
  },
};

export const PacketSourceColor: Story = {
  name: "PacketSourceColor",
  parameters: { server: { id: "map-flow" } },
  args: { source: "packet-source", selected: '["hub"]' },
};

export const LongWireLabel: Story = {
  name: "LongWireLabel",
  parameters: { server: { id: "map-flow" } },
  args: { source: "long-label" },
};

export const WireRouteAfterDrag: Story = {
  name: "WireRouteAfterDrag",
  parameters: { server: { id: "map-flow" } },
  args: { source: "route", moved: "true" },
};

export const LabelLineBreaks: Story = {
  name: "LabelLineBreaks",
  parameters: { server: { id: "map-flow" } },
  args: { source: "label-line-breaks", collapsed: '["closed"]' },
};

export const HeadlessWires: Story = {
  name: "HeadlessWires",
  parameters: { server: { id: "map-flow" } },
  args: { source: "headless" },
};

export const LongGroupTitle: Story = {
  name: "LongGroupTitle",
  parameters: { server: { id: "map-flow" } },
  args: { source: "long-title" },
};

export const WireLabelsClear: Story = {
  name: "WireLabelsClear",
  parameters: { server: { id: "map-flow" } },
  args: { source: "wire-labels" },
};

export const WireLabelInTooltip: Story = {
  name: "WireLabelInTooltip",
  parameters: { server: { id: "map-flow" } },
  args: { source: "unplaced-label" },
};

export const WireCrossesTitle: Story = {
  name: "WireCrossesTitle",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "wire-crosses-title",
    notes: '{"inner": "保存と完了の工程"}',
  },
};

export const GroupTitleWidths: Story = {
  name: "GroupTitleWidths",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "group-title-widths",
  },
};
