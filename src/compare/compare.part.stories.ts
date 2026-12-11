import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/Compare" } satisfies Meta<Record<string, unknown>>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

/** 2 つの文の名前 */
const NAMES = '["変更前","変更後"]';

/** 1 つの項目の箇条書き */
const item = (text: string): string => `<ul><li>${text}</li></ul>`;

/** 1 項目めが変えていない、2 項目めが書き換え、3 項目めが削除、追加した項目の組（描画のインターフェースへは JSON の文字列で指定する） */
const ROWS = JSON.stringify([
  {
    kind: "same",
    unit: "block",
    before: item("読み込みは 1 回"),
    after: item("読み込みは 1 回"),
  },
  {
    kind: "change",
    unit: "block",
    before: item("書き込みは 2 回"),
    after: item("書き込みは 1 回"),
  },
  { kind: "del", unit: "block", before: item("保存は手動") },
  { kind: "add", unit: "block", after: item("通知を出す") },
]);

/** 行の見本（`kind` を持つ行に色を付け、`blank` の行は空きの行） */
type SampleLine = { text: string; kind?: string; blank?: boolean };

/** yaml のコードブロック */
const codeBlock = (lines: SampleLine[]): string =>
  `<pre class="mdmark-code-lines mdmark-code-signs"><code class="language-yaml">${lines
    .map((line) =>
      line.blank === true
        ? '<span class="mdmark-code-line" aria-hidden="true"><span class="mdmark-code-text"></span></span>'
        : `<span class="mdmark-code-line"${line.kind === undefined ? "" : ` data-kind="${line.kind}"`}><span class="mdmark-code-text">${line.text}</span></span>`,
    )
    .join("\n")}</code></pre>`;

/** 2 列の表（`text` は行のセルの HTML） */
const table = (rows: SampleLine[]): string =>
  `<table><thead><tr><th>列</th><th>値</th></tr></thead><tbody>${rows
    .map((row) =>
      row.blank === true
        ? '<tr aria-hidden="true"><td></td><td></td></tr>'
        : `<tr${row.kind === undefined ? "" : ` data-kind="${row.kind}"`}>${row.text}</tr>`,
    )
    .join("")}</tbody></table>`;

/** 空きの行 */
const BLANK: SampleLine = { text: "", blank: true };

/** コードブロックの 3 行めと表の 2 行めを書き換えた組 */
const CODE_AND_TABLE_ROWS = JSON.stringify([
  {
    kind: "change",
    unit: "line",
    before: codeBlock([
      { text: "a: 1" },
      { text: "b: 2" },
      { text: "c: 3", kind: "del" },
      BLANK,
      { text: "d: 4" },
      { text: "e: 5" },
    ]),
    after: codeBlock([
      { text: "a: 1" },
      { text: "b: 2" },
      BLANK,
      { text: "c: 30", kind: "add" },
      { text: "d: 4" },
      { text: "e: 5" },
    ]),
    merged: codeBlock([
      { text: "a: 1" },
      { text: "b: 2" },
      { text: "c: 3", kind: "del" },
      { text: "c: 30", kind: "add" },
      { text: "d: 4" },
      { text: "e: 5" },
    ]),
  },
  {
    kind: "change",
    unit: "row",
    before: table([
      { text: "<td>x</td><td>1</td>" },
      { text: "<td>y</td><td>2</td>", kind: "del" },
      BLANK,
      { text: "<td>z</td><td>3</td>" },
    ]),
    after: table([
      { text: "<td>x</td><td>1</td>" },
      BLANK,
      { text: "<td>y</td><td>20</td>", kind: "add" },
      { text: "<td>z</td><td>3</td>" },
    ]),
    merged: table([
      { text: "<td>x</td><td>1</td>" },
      { text: "<td>y</td><td>2</td>", kind: "del" },
      { text: "<td>y</td><td>20</td>", kind: "add" },
      { text: "<td>z</td><td>3</td>" },
    ]),
  },
]);

/** 同じ段落だけの組 */
const IDENTICAL_ROWS = JSON.stringify([
  {
    kind: "same",
    unit: "block",
    before: "<p>同じ段落</p>",
    after: "<p>同じ段落</p>",
  },
]);

export const Unmounted: Story = {
  name: "Unmounted",
  parameters: { server: { id: "compare" } },
  args: { names: NAMES, mode: "tabs", frameWidth: "1280px" },
};

export const Tabs: Story = {
  name: "Tabs",
  parameters: { server: { id: "compare" } },
  args: { names: NAMES, shown: "tabs", selected: 0, frameWidth: "1280px" },
};

export const TabsSecond: Story = {
  name: "TabsSecond",
  parameters: { server: { id: "compare" } },
  args: { names: NAMES, shown: "tabs", selected: 1, frameWidth: "1280px" },
};

export const SideBySide: Story = {
  name: "SideBySide",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    mode: "side-by-side",
    shown: "side-by-side",
    rows: ROWS,
    frameWidth: "1280px",
  },
};

export const Inline: Story = {
  name: "Inline",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    mode: "inline",
    shown: "inline",
    rows: ROWS,
    frameWidth: "1280px",
  },
};

export const CodeAndTable: Story = {
  name: "CodeAndTable",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    shown: "inline",
    rows: CODE_AND_TABLE_ROWS,
    frameWidth: "1280px",
  },
};

export const CodeAndTableSideBySide: Story = {
  name: "CodeAndTableSideBySide",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    shown: "side-by-side",
    rows: CODE_AND_TABLE_ROWS,
    frameWidth: "1280px",
  },
};

export const Identical: Story = {
  name: "Identical",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    texts: '["<p>同じ段落</p>","<p>同じ段落</p>"]',
    shown: "inline",
    rows: IDENTICAL_ROWS,
    frameWidth: "1280px",
  },
};

export const Narrow: Story = {
  name: "Narrow",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    mode: "side-by-side",
    shown: "inline",
    rows: ROWS,
    frameWidth: "390px",
    narrow: true,
  },
};

export const NarrowLongNames: Story = {
  name: "NarrowLongNames",
  parameters: { server: { id: "compare" } },
  args: {
    names:
      '["設定ファイルを分ける前の読み込みの順番","設定ファイルを分けた後の読み込みの順番"]',
    shown: "tabs",
    selected: 0,
    frameWidth: "390px",
    narrow: true,
  },
};

export const Closed: Story = {
  name: "Closed",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    shown: "tabs",
    selected: 0,
    collapse: "closed",
    frameWidth: "1280px",
  },
};

export const OpenTitle: Story = {
  name: "OpenTitle",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    shown: "tabs",
    selected: 0,
    collapse: "open",
    title: "設定の読み込み",
    frameWidth: "1280px",
  },
};

export const Dark: Story = {
  name: "Dark",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    shown: "side-by-side",
    rows: ROWS,
    frameWidth: "1280px",
    scheme: "dark",
  },
};

export const SideBySidePrintNarrow: Story = {
  name: "SideBySidePrintNarrow",
  parameters: { server: { id: "compare" } },
  args: {
    names: NAMES,
    mode: "side-by-side",
    shown: "side-by-side",
    rows: ROWS,
    frameWidth: "390px",
  },
};
