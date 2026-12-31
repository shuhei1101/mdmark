import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/DiagramFrame" } satisfies Meta<
  Record<string, unknown>
>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const Fit: Story = {
  name: "Fit",
  parameters: { server: { id: "diagram-frame" } },
};

export const Zoomed: Story = {
  name: "Zoomed",
  parameters: { server: { id: "diagram-frame" } },
  args: { zoom: 1.25, panelOpen: true },
};

export const Max: Story = {
  name: "Max",
  parameters: { server: { id: "diagram-frame" } },
  args: { zoom: 5, panelOpen: true },
};

export const Min: Story = {
  name: "Min",
  parameters: { server: { id: "diagram-frame" } },
  args: { zoom: 0.25, panelOpen: true },
};

export const Narrow: Story = {
  name: "Narrow",
  parameters: { server: { id: "diagram-frame" } },
  args: { zoom: 0.6, fit: 0.48, panelOpen: true },
};

export const Fullscreen: Story = {
  name: "Fullscreen",
  parameters: { server: { id: "diagram-frame" } },
  args: { modal: true },
};

export const InFramedSurface: Story = {
  name: "InFramedSurface",
  parameters: { server: { id: "diagram-frame" } },
  args: { surface: true },
};

export const InFramedSurfaceFullscreen: Story = {
  name: "InFramedSurfaceFullscreen",
  parameters: { server: { id: "diagram-frame" } },
  args: { modal: true, surface: true },
};

export const Resized: Story = {
  name: "Resized",
  parameters: { server: { id: "diagram-frame" } },
  args: { height: 240 },
};

export const ResizedToFit: Story = {
  name: "ResizedToFit",
  parameters: { server: { id: "diagram-frame" } },
  args: { zoom: 1.25, fitHeight: true },
};

export const ResizeHandleFocused: Story = {
  name: "ResizeHandleFocused",
  parameters: { server: { id: "diagram-frame" } },
  args: { focusResize: true },
};

export const ResizeHandleHover: Story = {
  name: "ResizeHandleHover",
  parameters: { server: { id: "diagram-frame" } },
};

export const ResizeOff: Story = {
  name: "ResizeOff",
  parameters: { server: { id: "diagram-frame" } },
  args: { resizable: false },
};

export const FitTall: Story = {
  name: "FitTall",
  parameters: { server: { id: "diagram-frame" } },
  args: { kind: "mermaid", svg: "er", title: "データの関係", maxHeight: 160 },
};

export const Fill: Story = {
  name: "Fill",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "mermaid",
    svg: "er",
    title: "データの関係",
    maxHeight: 160,
    fill: true,
    fillHeight: 480,
  },
};

export const FillNoHeight: Story = {
  name: "FillNoHeight",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "mermaid",
    svg: "er",
    title: "データの関係",
    maxHeight: 160,
    fill: true,
  },
};

export const Mermaid: Story = {
  name: "Mermaid",
  parameters: { server: { id: "diagram-frame" } },
  args: { kind: "mermaid", title: "問い合わせの受付", legend: "[]" },
};

export const MapTools: Story = {
  name: "Map",
  parameters: { server: { id: "diagram-frame" } },
  args: { kind: "map", mapTools: true, panelOpen: true },
};

export const MapInGroup: Story = {
  name: "MapInGroup",
  parameters: { server: { id: "diagram-frame" } },
  args: { kind: "map", mapTools: true, entered: 0 },
};

export const PlainMap: Story = {
  name: "PlainMap",
  parameters: { server: { id: "diagram-frame" } },
  args: { kind: "map", title: "シーケンス図" },
};

export const SequenceHeadsStuck: Story = {
  name: "SequenceHeadsStuck",
  parameters: { server: { id: "diagram-frame" } },
  args: { kind: "map", attach: true },
};

export const MapExportOpen: Story = {
  name: "MapExportOpen",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    source: "flow",
    mapTools: true,
    panelOpen: true,
    exportable: true,
    exportOpen: true,
    listable: true,
  },
};

export const MapListView: Story = {
  name: "MapListView",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    source: "flow",
    mapTools: true,
    exportable: true,
    listable: true,
    listView: true,
  },
};

export const MapListViewNarrow: Story = {
  name: "MapListViewNarrow",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    source: "flow",
    mapTools: true,
    exportable: true,
    listable: true,
    listView: true,
    list: "changes",
    narrow: true,
  },
};

export const MapNoList: Story = {
  name: "MapNoList",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    source: "gantt",
    mapTools: true,
    panelOpen: true,
    exportable: true,
  },
};

export const MapExportFailed: Story = {
  name: "MapExportFailed",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    source: "flow",
    mapTools: true,
    panelOpen: true,
    exportable: true,
    exportOpen: true,
    exportFailed: true,
    listable: true,
  },
};

export const MapRaw: Story = {
  name: "MapRaw",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    legend: "[]",
    wide: "true",
    exportable: "true",
    rawable: "true",
    rawShown: "true",
    rawSource:
      "flowchart LR\n  screen[画面] --> api[API]\n  api --> cache[(キャッシュ)]",
  },
};

export const MapRawOff: Story = {
  name: "MapRawOff",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    legend: "[]",
    wide: "true",
    exportable: "true",
    rawable: "true",
    rawSource: "flowchart LR\n  screen[画面] --> api[API]",
  },
};

export const MapDiffLegend: Story = {
  name: "MapDiffLegend",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    // 表示する枠には部品『mapの構成図』の PlannedChanges と同じ図を差し込む
    source: "flow",
    changes:
      '{"user": "added", "user->mount": "added", "mount": "changed", "legacy": "removed", "mount->legacy": "removed"}',
    kind: "map",
    legend:
      '[{"sample":"change-added","label":"追加したもの"},{"sample":"change-removed","label":"削除したもの"}]',
    wide: "true",
    exportable: "true",
  },
};

export const MapLabelOverflow: Story = {
  name: "MapLabelOverflow",
  parameters: { server: { id: "diagram-frame" } },
  args: {
    kind: "map",
    source: "label-overflow",
    fitMin: 1,
    legend: "[]",
    wide: "true",
  },
};
