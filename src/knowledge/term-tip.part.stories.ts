import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = { title: "Parts/TermTip" } satisfies Meta<Record<string, unknown>>;
export default meta;

/** ストーリー: 描画のインターフェース（`parameters.server.id`）の部品を `args` で描く */
type Story = StoryObj<Record<string, unknown>>;

export const TermOnly: Story = {
  name: "TermOnly",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "ワークスペース",
    id: "tip-term",
    meaning: "話し合いの記録を配置するフォルダ",
    open: true,
  },
};

export const DocsOnly: Story = {
  name: "DocsOnly",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "公開関数",
    id: "tip-docs",
    docs: '[{"title":"API","href":"../api.md","description":"mount・render などの公開関数と引数の一覧"}]',
    open: true,
  },
};

export const Both: Story = {
  name: "Both",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "索引",
    id: "tip-both",
    meaning: "文書と用語を並べた YAML のファイル",
    docs: '[{"title":"索引のリファレンス","href":"../リファレンス/索引.md","description":"索引のキー・型・必須・既定と、点検が返却するずれの種類"}]',
    open: true,
  },
};

export const ManyDocs: Story = {
  name: "ManyDocs",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "設定",
    id: "tip-many",
    meaning:
      "mdmark.config.yaml に書き込む、機能のオン・オフと外部ライブラリの読み込み方",
    docs: '[{"title":"設定の一覧","href":"../リファレンス/設定.md","description":"設定のキーと既定の一覧"},{"title":"機能をオン・オフする","href":"../使い方/カスタマイズ/機能をオン・オフする.md","description":"設定の features と文書のマーカーで、機能のオン・オフを切り替える"},{"title":"テーマを上書きする","href":"../使い方/カスタマイズ/テーマを上書きする.md","description":"CSS 変数と層の外の CSS で、描いた文書の外観を変える"},{"title":"文書を描く","href":"../使い方/導入/文書を描く.md","description":"配布物を読み込んだページで mount を呼び、要素の中に Markdown を描く"},{"title":"文書を描く仕組み","href":"../はじめに/コアコンセプト/文書を描く仕組み.md","description":"Markdown と設定を指定してから描かれるまでの流れと、機能のオン・オフの優先順"},{"title":"印刷する","href":"../使い方/カスタマイズ/印刷する.md","description":"印刷・PDF にしたときの文書の見え方"},{"title":"非機能要件","href":"../非機能要件.md","description":"配布物のサイズと対応ブラウザの決定値"}]',
    open: true,
  },
};

export const LongMeaning: Story = {
  name: "LongMeaning",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "サニタイズ",
    id: "tip-long",
    meaning:
      "描く前の HTML から、スクリプトと許可していない要素・属性を落とすこと。文書に記載した script 要素・イベント属性・javascript: の URL を実行しないための処理で、索引に記載したタイトルと意味にも適用する",
    open: true,
  },
};

export const Below: Story = {
  name: "Below",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "ワークスペース",
    id: "tip-below",
    meaning: "話し合いの記録を配置するフォルダ",
    below: true,
    open: true,
  },
};

export const Closed: Story = {
  name: "Closed",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "ワークスペース",
    id: "tip-closed",
    meaning: "話し合いの記録を配置するフォルダ",
  },
};

export const Avoided: Story = {
  name: "Avoided",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "作業場",
    id: "tip-avoided",
    replacement:
      '{"term":"ワークスペース","meaning":"話し合いの記録を配置するフォルダ"}',
    open: true,
  },
};

export const AvoidedClosed: Story = {
  name: "AvoidedClosed",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "作業場",
    id: "tip-avoided-closed",
    replacement:
      '{"term":"ワークスペース","meaning":"話し合いの記録を配置するフォルダ"}',
  },
};

export const AliasTerm: Story = {
  name: "AliasTerm",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "査読",
    id: "tip-alias-term",
    alias:
      '{"alias_type":"term","id":"review","name":"レビュー","aliases":["査読"],"description":"変更を別の人が確認すること"}',
    open: true,
  },
};

export const AliasDoc: Story = {
  name: "AliasDoc",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "設計書",
    id: "tip-alias-doc",
    alias:
      '{"alias_type":"doc","id":"design-doc","name":"設計書","aliases":[],"description":"仕様を記載した文書"}',
    open: true,
  },
};

export const AliasCommand: Story = {
  name: "AliasCommand",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "単体テスト",
    id: "tip-alias-command",
    alias:
      '{"alias_type":"command","id":"unit-test","name":"単体テスト","aliases":[],"description":"ライブラリ本体の単体テストを実行する","command":"npm run test:unit","cwd":"リポジトリの直下"}',
    open: true,
  },
};

export const AliasCommandCopied: Story = {
  name: "AliasCommandCopied",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "単体テスト",
    id: "tip-alias-command-copied",
    alias:
      '{"alias_type":"command","id":"unit-test","name":"単体テスト","aliases":[],"description":"ライブラリ本体の単体テストを実行する","command":"npm run test:unit","cwd":"リポジトリの直下"}',
    copy: "copied",
    open: true,
  },
};

export const AliasCommandFailed: Story = {
  name: "AliasCommandFailed",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "単体テスト",
    id: "tip-alias-command-failed",
    alias:
      '{"alias_type":"command","id":"unit-test","name":"単体テスト","aliases":[],"description":"ライブラリ本体の単体テストを実行する","command":"npm run test:unit","cwd":"リポジトリの直下"}',
    copy: "failed",
    open: true,
  },
};

export const AliasCommandLong: Story = {
  name: "AliasCommandLong",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "まとめた HTML の書き出し",
    id: "tip-alias-command-long",
    alias:
      '{"alias_type":"command","id":"build-handbook","name":"まとめた HTML の書き出し","aliases":[],"description":"設定の build の文書を 1 枚の HTML にまとめる","command":"npx mdmark build --config docs/mdmark.config.yaml --out dist/handbook/index.html --title \\"開発ハンドブック\\"","cwd":"リポジトリの直下"}',
    open: true,
  },
};

export const AliasUrl: Story = {
  name: "AliasUrl",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "課題の一覧",
    id: "tip-alias-url",
    alias:
      '{"alias_type":"url","id":"issues","name":"課題の一覧","aliases":[],"description":"Issue を並べたページ","url":"https://github.com/shuhei1101/mdmark/issues"}',
    open: true,
  },
};

export const AliasUrlLong: Story = {
  name: "AliasUrlLong",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "移行の手順書",
    id: "tip-alias-url-long",
    alias:
      '{"alias_type":"url","id":"upgrade-guide","name":"移行の手順書","aliases":[],"description":"設定・索引・文書を新しいバージョンに合わせる手順","url":"https://github.com/shuhei1101/mdmark/blob/develop/docs/%E4%BD%BF%E3%81%84%E6%96%B9/%E5%B0%8E%E5%85%A5/%E7%89%88%E3%82%92%E4%B8%8A%E3%81%92%E3%82%8B.md?plain=1#L12-L48"}',
    open: true,
  },
};

export const AliasUrlNotHttp: Story = {
  name: "AliasUrlNotHttp",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "危ないリンク",
    id: "tip-alias-url-not-http",
    alias:
      '{"alias_type":"url","id":"bad-link","name":"危ないリンク","aliases":[],"url":"javascript:alert(1)"}',
    open: true,
  },
};

export const AliasSkill: Story = {
  name: "AliasSkill",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "記録の取り込み",
    id: "tip-alias-skill",
    alias:
      '{"alias_type":"skill","id":"session","name":"記録の取り込み","aliases":[],"skill":"mindstella:session"}',
    open: true,
  },
};

export const AliasTool: Story = {
  name: "AliasTool",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "点検のツール",
    id: "tip-alias-tool",
    alias:
      '{"alias_type":"tool","id":"check-tool","name":"点検のツール","aliases":[],"description":"設定と索引のずれを返却する","tool":"check"}',
    open: true,
  },
};

export const AliasPath: Story = {
  name: "AliasPath",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "設定ファイル",
    id: "tip-alias-path",
    alias:
      '{"alias_type":"path","id":"config-file","name":"設定ファイル","aliases":[],"description":"機能のオン・オフと読み込む文書を記載する","path":"mdmark.config.yaml"}',
    open: true,
  },
};

export const AliasAvoid: Story = {
  name: "AliasAvoid",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "作業場",
    id: "tip-alias-avoid",
    replacement: '{"term":"ワークスペース"}',
    open: true,
  },
};

export const MarkdownMeaning: Story = {
  name: "MarkdownMeaning",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "ワークスペース",
    id: "tip-markdown",
    meaning:
      "話し合いの**記録**を配置するフォルダ。\n\n- 設定は `workspace.yaml`\n- 記録は `threads/`\n\n作成方法は [ワークスペースの作成](https://example.com/workspace) を参照。",
    open: true,
  },
};

export const MarkdownBlocks: Story = {
  name: "MarkdownBlocks",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "ワークスペース",
    id: "tip-markdown-blocks",
    meaning:
      "次の順で作成する。\n\n1. フォルダを作る\n2. 設定を配置する\n\n> 名前は後から変更できない。\n\n```bash\nnpx mdmark init --config docs/mdmark.config.yaml --out dist/handbook\n```",
    open: true,
  },
};

export const MarkdownDocs: Story = {
  name: "MarkdownDocs",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "公開関数",
    id: "tip-markdown-docs",
    docs: '[{"title":"API","href":"../api.md","description":"`mount` などの**公開関数**と引数の一覧"}]',
    open: true,
  },
};

export const MarkdownAvoided: Story = {
  name: "MarkdownAvoided",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "作業場",
    id: "tip-markdown-avoided",
    replacement:
      '{"term":"ワークスペース","meaning":"話し合いの**記録**を配置するフォルダ。[作成方法](https://example.com/workspace)"}',
    open: true,
  },
};

export const MarkdownAlias: Story = {
  name: "MarkdownAlias",
  parameters: { server: { id: "term-tip" } },
  args: {
    text: "査読",
    id: "tip-markdown-alias",
    alias:
      '{"alias_type":"term","id":"review","name":"レビュー","aliases":["査読"],"description":"変更を**別の人**が確認すること。[手順](https://example.com/review)"}',
    open: true,
  },
};
