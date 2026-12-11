// #928 の 2 つの文を比べる部品のモックの見本の文。rows は向かい合うブロックの組で、kind は same・change・del・add

const yamlLines = [
  { kind: "same", text: "cache:" },
  { kind: "same", text: "  enabled: true" },
  { kind: "del", text: "  ttl: 60" },
  { kind: "add", text: "  ttl: 300" },
  { kind: "same", text: "  size: 100" },
  { kind: "add", text: "  watch: true" },
];

const settingsTable = {
  head: ["キー", "既定"],
  rows: [
    { kind: "del", cells: ["<code>cache.ttl</code>", "60"] },
    { kind: "add", cells: ["<code>cache.ttl</code>", "300"] },
    { kind: "same", cells: ["<code>cache.size</code>", "100"] },
  ],
};

const manyLines = [];
for (let index = 1; index <= 40; index += 1) {
  const kind = index % 4 === 0 ? "del" : index % 4 === 1 && index > 1 ? "add" : "same";
  manyLines.push({ kind, text: `  rule_${String(index).padStart(2, "0")}: ${kind === "add" ? "warn" : "error"}` });
}

window.compareSamples = {
  basic: {
    names: ["変更前", "変更後"],
    rows: [
      { kind: "same", before: "<p>設定ファイルは <code>mdmark.config.yaml</code> です。</p>", after: "<p>設定ファイルは <code>mdmark.config.yaml</code> です。</p>" },
      { kind: "change", before: "<p>設定は起動のときに 1 回だけ読み込みます。</p>", after: "<p>設定は起動のときと、ファイルを保存したときに読み込みます。</p>" },
      { kind: "del", before: "<p>設定を変えたら、プレビューを開き直します。</p>" },
      { kind: "add", after: "<p>保存したときの読み込みは、<code>watch: false</code> で止められます。</p>" },
      { kind: "same", before: "<p>読み込めないキーは、記載の警告に出します。</p>", after: "<p>読み込めないキーは、記載の警告に出します。</p>" },
    ],
  },
  code: {
    names: ["変更前", "変更後"],
    rows: [
      { kind: "same", before: "<p>キャッシュの設定です。</p>", after: "<p>キャッシュの設定です。</p>" },
      { kind: "change", type: "code", lines: yamlLines },
      { kind: "change", type: "table", table: settingsTable },
    ],
  },
  same: {
    names: ["変更前", "変更後"],
    same: true,
    rows: [
      { kind: "same", before: "<p>設定は起動のときに 1 回だけ読み込みます。</p>", after: "<p>設定は起動のときに 1 回だけ読み込みます。</p>" },
      { kind: "same", before: "<p>読み込めないキーは、記載の警告に出します。</p>", after: "<p>読み込めないキーは、記載の警告に出します。</p>" },
    ],
  },
  long: {
    names: [
      "2026 年 12 月の設定の読み込みの見直しの前の、起動のときに 1 回だけ読み込む変更前の動作",
      "2026 年 12 月の設定の読み込みの見直しの後の、保存したときにも読み込む変更後の動作",
    ],
    rows: [
      {
        kind: "change",
        before: "<p>詳しくは https://github.com/shuhei1101/mdmark/blob/develop/docs/%E4%BD%BF%E3%81%84%E6%96%B9/%E6%9B%B8%E3%81%8D%E5%87%BA%E3%81%99/settings-loading-before.md を参照します。</p>",
        after: "<p>詳しくは https://github.com/shuhei1101/mdmark/blob/develop/docs/%E4%BD%BF%E3%81%84%E6%96%B9/%E6%9B%B8%E3%81%8D%E5%87%BA%E3%81%99/settings-loading-after-watch.md を参照します。</p>",
      },
      {
        kind: "change",
        type: "code",
        lines: [
          { kind: "del", text: "loader: { path: ./config/very/deep/nested/folder/mdmark.config.yaml, watch: false, retry: 0, timeoutMs: 1000 }" },
          { kind: "add", text: "loader: { path: ./config/very/deep/nested/folder/mdmark.config.yaml, watch: true, retry: 3, timeoutMs: 30000 }" },
        ],
      },
    ],
  },
  many: {
    names: ["変更前", "変更後"],
    rows: [{ kind: "change", type: "code", lines: [{ kind: "same", text: "lint:" }, ...manyLines] }],
  },
  empty: {
    names: ["変更前", "変更後"],
    rows: [
      { kind: "add", after: "<p>設定は起動のときと、ファイルを保存したときに読み込みます。</p>" },
      { kind: "add", after: "<p>保存したときの読み込みは、<code>watch: false</code> で止められます。</p>" },
    ],
  },
};
