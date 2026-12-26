/** 部品設計『Markdownの値』の状態ごとの引数 */
export const VALUE_STATES = {
  Default: {
    markdown: [
      "話し合いの**記録**を配置するフォルダ。",
      "",
      "- 設定は `workspace.yaml`",
      "- 記録は `threads/`",
      "",
      "作成方法は [ワークスペースの作成](https://example.com/workspace) を参照。",
    ].join("\n"),
  },
  Blocks: {
    markdown: [
      "次の順で作成する。",
      "",
      "3. フォルダを作る",
      "4. 設定を配置する",
      "",
      "> 名前は後から変更できない。",
      "",
      "```bash",
      "npx mdmark init --config docs/mdmark.config.yaml --out dist/handbook",
      "```",
    ].join("\n"),
  },
  Nested: {
    markdown: [
      "- 色は `--mdmark-color-text`",
      "- 角丸は `--mdmark-radius`",
      "  - 既定は 4px",
    ].join("\n"),
  },
  Breaks: {
    markdown:
      "**変数の名前**を一覧にしてほしい。\nダークの値も同じ表に並べてください。",
    breaks: true,
  },
  Literal: {
    markdown: [
      "ここは <b>太字</b> にしたい &amp;",
      "",
      "# 見出し",
      "",
      "| 項目 | 値 |",
      "| --- | --- |",
      "",
      "![図](a.png)",
    ].join("\n"),
    breaks: true,
  },
  NotInteractive: {
    markdown: "**JSON** の値。[例](https://example.com/)",
    interactive: false,
  },
  Long: {
    markdown: [
      "- 記録の場所: https://example.com/inquiry/records/2026/10/second-week/all-channels-including-phone-and-chat-with-response-time",
      "- `all_channels_including_phone_and_chat_all_channels_including_phone_and_chat`",
    ].join("\n"),
  },
} satisfies Record<
  string,
  { markdown: string; breaks?: boolean; interactive?: boolean }
>;

/** sanitize-html が変える表記（`<br />`・文字の引用符の文字参照）をそろえる */
export const sameNotation = (html: string): string =>
  html
    .replaceAll("<br />", "<br>")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
