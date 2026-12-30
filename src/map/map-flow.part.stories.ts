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

export const NodeShapes: Story = {
  name: "NodeShapes",
  parameters: { server: { id: "map-flow" } },
  args: { source: "shapes" },
};

export const NodeShapesLongName: Story = {
  name: "NodeShapesLongName",
  parameters: { server: { id: "map-flow" } },
  args: { source: "shapes-long" },
};

export const DecisionWithKind: Story = {
  name: "DecisionWithKind",
  parameters: { server: { id: "map-flow" } },
  args: { source: "decision-kind" },
};

export const PersonNode: Story = {
  name: "PersonNode",
  parameters: { server: { id: "map-flow" } },
  args: { source: "person" },
};

export const UnnamedShapes: Story = {
  name: "UnnamedShapes",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "unnamed",
    notes: '{"sm_circ": "受け付けた時点", "fork": "並行して進める"}',
  },
};

export const ShapeSelected: Story = {
  name: "ShapeSelected",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "shape-marks",
    selected: '["begin", "check", "done", "buyer"]',
  },
};

export const ShapeChangesAndNotes: Story = {
  name: "ShapeChangesAndNotes",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "shape-marks",
    notes:
      '{"check": "担当者が確認する", "done": "控えを送る", "buyer": "会員を含む", "save": "台帳へ保存する"}',
    changes:
      '{"begin": "added", "check": "changed", "done": "removed", "buyer": "added", "save": "changed"}',
  },
};

export const CyclicLayout: Story = {
  name: "CyclicLayout",
  parameters: { server: { id: "map-flow" } },
  args: { source: "cyclic" },
};

export const RoundTripWires: Story = {
  name: "RoundTripWires",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "round-trip",
    notes: '{"api->app": "受け付けられなかった場合は理由を返却する"}',
  },
};

export const RoundTripVertical: Story = {
  name: "RoundTripVertical",
  parameters: { server: { id: "map-flow" } },
  args: { source: "round-trip-vertical" },
};

export const RoundTripLabels: Story = {
  name: "RoundTripLabels",
  parameters: { server: { id: "map-flow" } },
  args: { source: "round-trip-labels" },
};

export const RoundTripSeparate: Story = {
  name: "RoundTripSeparate",
  parameters: { server: { id: "map-flow" } },
  args: { source: "round-trip-separate" },
};

export const RoundTripFocused: Story = {
  name: "RoundTripFocused",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "round-trip",
    focus: '{"nodes": ["app", "api"], "wires": ["app->api"]}',
  },
};

export const RoundTripCollapsed: Story = {
  name: "RoundTripCollapsed",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "round-trip-collapsed",
    collapsed: '["back"]',
    notes: '{"api->app": "受付番号を返却する"}',
  },
};

export const RoundTripLabelInTooltip: Story = {
  name: "RoundTripLabelInTooltip",
  parameters: { server: { id: "map-flow" } },
  args: {
    source: "round-trip-unplaced",
    notes: '{"q->p": "座標は図の左上から数える"}',
  },
};
