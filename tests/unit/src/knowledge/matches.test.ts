import { expect, test, vi } from "vitest";
import { DEFAULT_FEATURES } from "../../../../src/config.ts";
import type { MdmarkAlias } from "../../../../src/knowledge/aliases.ts";
import type * as DictionaryModule from "../../../../src/knowledge/dictionary.ts";
import { buildDictionary } from "../../../../src/knowledge/dictionary.ts";
import type { MdmarkIndex } from "../../../../src/knowledge/index-shape.ts";
import { parseDocument } from "../../../../src/knowledge/references.ts";
import { unchecked } from "../../../unchecked.ts";
import { glossaryDocument } from "../../helpers/index-fixtures.ts";

// 辞書を作った回数を数えるため、元の関数を包む
vi.mock("../../../../src/knowledge/dictionary.ts", async (importOriginal) => {
  const original = await importOriginal<typeof DictionaryModule>();
  return { ...original, buildDictionary: vi.fn(original.buildDictionary) };
});

/** 本文の取り出しの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMatches = () => import("../../../../src/knowledge/matches.ts");

/** 用語 `ワークスペース`（別名 `WS`）と、別名 `公開関数` の文書 `api` を持つ索引 */
const MATCH_INDEX: MdmarkIndex = {
  schema: 2,
  docs: [
    {
      id: "api",
      path: "api.md",
      title: "API",
      description: "公開関数の一覧",
      aliases: ["公開関数"],
    },
    { id: "guide", path: "使い方/guide.md", title: "使い方" },
  ],
  terms: [
    {
      id: "ws",
      term: "ワークスペース",
      aliases: ["WS"],
      meaning: "話し合いの記録を置くフォルダ",
    },
  ],
};

/** 用語 `ワークスペース` の参照先 */
const WS_TARGET = {
  kind: "term",
  id: "ws",
  title: "ワークスペース",
  description: "話し合いの記録を置くフォルダ",
};

/** 文書 `api` の参照先 */
const API_TARGET = {
  kind: "doc",
  id: "api",
  title: "API",
  description: "公開関数の一覧",
};

/** JSON の `\u` の 4 桁のエスケープ（`ア`）。ソースに記載すると整形で文字に戻るため、組み立てる */
const UNICODE_ESCAPE = ["\\", "u30a2"].join("");

/** 系列 1 つのグラフの定義の行（系列の名前を `name` にする） */
const chartDefinition = (name: string): string[] => {
  return [
    "{",
    '  "title": "件数",',
    '  "scope": "範囲",',
    '  "updated": "2026-10-23",',
    '  "x": { "label": "曜日", "ticks": ["月", "火"] },',
    '  "y": { "label": "件" },',
    `  "series": [{ "name": "${name}", "points": [1, 2] }]`,
    "}",
  ];
};

/** 一致の行・始まり・終わりで本文を切り出した文字 */
const cut = ({
  body,
  match,
}: {
  body: string;
  match: { line: number; start: number; end: number };
}): string => {
  return (body.split("\n")[match.line - 1] ?? "").slice(match.start, match.end);
};

/** 本文の頭からの位置を、1 から数える行に修正する */
const lineOf = ({ body, offset }: { body: string; offset: number }): number => {
  return body.slice(0, offset).split("\n").length;
};

/** 本文を読み込んだトークンと、文書 `guide` の辞書 */
const prepare = ({
  body,
  index = MATCH_INDEX,
}: {
  body: string;
  index?: MdmarkIndex;
}) => {
  const { tokens, features } = parseDocument({
    body,
    docId: "guide",
    defaults: DEFAULT_FEATURES,
  });
  const dictionary = buildDictionary({
    index,
    docId: "guide",
    ownGlossary: [],
    features,
  });
  return { tokens, dictionary };
};

// 本文に出たやめた言い方を一致にも参照先にも入れない（正常系）
test("test_collect_matches_ignores_avoided_terms", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [{ id: "guide", path: "使い方/guide.md", title: "使い方" }],
    terms: [
      {
        id: "ws",
        term: "ワークスペース",
        meaning: "話し合いの記録を置くフォルダ",
        avoid: ["作業場"],
      },
    ],
  };
  const documents = {
    "使い方/guide.md": "# 使い方\n\nワークスペースと作業場を使う。",
  };
  // 実行
  const result = collectMatches({ index, documents });
  // 検証
  expect((result.byDocument["guide"] ?? []).map((match) => match.text)).toEqual(
    ["ワークスペース"],
  );
  expect(result.targets.map((target) => target.id)).toEqual(["ws"]);
});

/** 用語 `ワークスペース`（`ws`）に、やめた言い方 `avoid` を持たせた、文書 `guide`・`api` の索引 */
const avoidIndex = (avoid: string[]): MdmarkIndex => {
  return {
    schema: 2,
    docs: [
      { id: "api", path: "api.md", title: "API" },
      { id: "guide", path: "使い方/guide.md", title: "使い方" },
    ],
    terms: [
      {
        id: "ws",
        term: "ワークスペース",
        meaning: "話し合いの記録を置くフォルダ",
        avoid,
      },
    ],
  };
};

// 本文に出たやめた言い方の全ての出現を、代わりの用語と位置つきで avoided に返却する（正常系）
test("test_collect_matches_returns_avoided_terms", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const guideBody =
    "# 作業場の使い方\n\n作業場を開き、作業場を閉じる。`作業場` は書き換えない。\n";
  const documents = {
    "使い方/guide.md": guideBody,
    "api.md": "# API\n\nワークスペースを使う。\n",
  };
  // 実行
  const result = collectMatches({ index: avoidIndex(["作業場"]), documents });
  // 検証
  const guide = result.avoided["guide"] ?? [];
  expect(guide).toHaveLength(2);
  for (const match of guide) {
    expect(match).toMatchObject({ ...WS_TARGET, text: "作業場", line: 3 });
  }
  expect(guide.map((match) => cut({ body: guideBody, match }))).toEqual([
    "作業場",
    "作業場",
  ]);
  expect(guide.map((match) => match.start)).toEqual(
    guide.map((match) => match.start).sort((...[a, b]) => a - b),
  );
  expect(result.avoided["api"]).toEqual([]);
});

// 用語を含む長いやめた言い方が出ても、byDocument はやめた言い方を加えない照合のまま変えない（正常系）
test("test_collect_matches_when_avoided_contains_term", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const guideBody = "# 使い方\n\n共有ワークスペースを使う。\n";
  // 実行
  const result = collectMatches({
    index: avoidIndex(["共有ワークスペース"]),
    documents: { "使い方/guide.md": guideBody },
  });
  // 検証
  const byDocument = result.byDocument["guide"] ?? [];
  expect(byDocument).toHaveLength(1);
  expect(byDocument[0]).toMatchObject({ ...WS_TARGET, text: "ワークスペース" });
  expect(byDocument.map((match) => cut({ body: guideBody, match }))).toEqual([
    "ワークスペース",
  ]);
  const avoided = result.avoided["guide"] ?? [];
  expect(avoided).toHaveLength(1);
  expect(avoided[0]).toMatchObject({
    ...WS_TARGET,
    text: "共有ワークスペース",
  });
  expect(avoided.map((match) => cut({ body: guideBody, match }))).toEqual([
    "共有ワークスペース",
  ]);
});

// glossary がオフの文書はやめた言い方を返却しない（正常系）
test("test_collect_matches_when_avoided_and_glossary_disabled", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const guideBody =
    '<!-- features: {"glossary": false} -->\n\n作業場を使う。\n';
  // 実行
  const result = collectMatches({
    index: avoidIndex(["作業場"]),
    documents: { "使い方/guide.md": guideBody },
  });
  // 検証
  expect(result.avoided["guide"]).toEqual([]);
});

// 索引の用語・別名と文書の別名の一致を、参照先と位置つきで返却する（正常系）
test("test_collect_matches", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index = structuredClone(MATCH_INDEX);
  const [term] = index.terms ?? [];
  if (term) {
    term.avoid = ["作業場"];
  }
  const indexBefore = structuredClone(index);
  const documents = {
    "使い方/guide.md": "# 使い方\n\nWS で公開関数を呼ぶ。作業場は使わない。",
  };
  const documentsBefore = structuredClone(documents);
  // 実行
  const matches = collectMatches({ index, documents });
  // 検証
  expect(matches).toEqual({
    byDocument: {
      guide: [
        {
          ...WS_TARGET,
          text: "WS",
          line: 3,
          start: 0,
          end: 2,
        },
        {
          ...API_TARGET,
          text: "公開関数",
          line: 3,
          start: 4,
          end: 8,
        },
      ],
    },
    avoided: {
      guide: [{ ...WS_TARGET, text: "作業場", line: 3, start: 12, end: 15 }],
    },
    targets: [WS_TARGET, API_TARGET],
  });
  expect(index).toEqual(indexBefore);
  expect(documents).toEqual(documentsBefore);
});

// 用語集の表と別名を持たない文書が辞書を共有しても、文書ごとに作ったときと同じ一致を返却する（正常系）
test("test_collect_matches_when_dictionary_shared", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "a", path: "a.md", title: "A" },
      { id: "b", path: "b.md", title: "B" },
      { id: "c", path: "c.md", title: "C" },
      { id: "api", path: "api.md", title: "API", aliases: ["公開関数"] },
    ],
    terms: [
      {
        id: "ws",
        term: "ワークスペース",
        aliases: ["WS"],
        meaning: "記録の置き場",
      },
      { id: "mk", term: "マーカー", meaning: "HTML コメントの指定" },
    ],
  };
  const documents = {
    "a.md": "# A\n\nワークスペースで公開関数を呼ぶ。",
    "b.md": "# B\n\nWS にマーカーを書く。",
    "c.md":
      '<!-- features: {"backlinks": false} -->\n\n# C\n\nマーカーと公開関数と WS。',
    "api.md": "# API\n\nワークスペースのマーカー。",
  };
  // 文書を 1 つずつ照合した結果をまとめる
  const byDocument: Record<string, unknown> = {};
  const targets = new Map<string, unknown>();
  for (const [path, body] of Object.entries(documents)) {
    const one = collectMatches({ index, documents: { [path]: body } });
    Object.assign(byDocument, one.byDocument);
    for (const target of one.targets) {
      targets.set(`${target.kind}:${target.id}`, target);
    }
  }
  vi.mocked(buildDictionary).mockClear();
  // 実行
  const matches = collectMatches({ index, documents });
  // 検証
  expect(matches.byDocument).toEqual(byDocument);
  expect(matches.targets).toHaveLength(targets.size);
  expect(matches.targets).toEqual(
    expect.arrayContaining([...targets.values()]),
  );
  expect(vi.mocked(buildDictionary)).toHaveBeenCalledTimes(3);
});

// 全角と半角・英字の大文字と小文字だけが違う単語の一致を、本文の位置と記載した表記の text で返却する（正常系）
test("test_collect_matches_when_notation_differs", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index = structuredClone(MATCH_INDEX);
  const [term] = index.terms ?? [];
  if (term) {
    term.avoid = ["workplace"];
  }
  // 1 行目の半角カナ `ﾜｰｸｽﾍﾟｰｽ`（8 文字）は正規化すると 7 文字になり、正規化した位置と本文の位置がずれる
  const documents = {
    "使い方/guide.md": "ﾜｰｸｽﾍﾟｰｽとＷＳ\n\nws と WorkPlace\n",
  };
  // 実行
  const result = collectMatches({ index, documents });
  // 検証
  expect(result).toEqual({
    byDocument: {
      guide: [
        { ...WS_TARGET, text: "ワークスペース", line: 1, start: 0, end: 8 },
        { ...WS_TARGET, text: "WS", line: 1, start: 9, end: 11 },
        { ...WS_TARGET, text: "WS", line: 3, start: 0, end: 2 },
      ],
    },
    avoided: {
      guide: [{ ...WS_TARGET, text: "workplace", line: 3, start: 5, end: 14 }],
    },
    targets: [WS_TARGET],
  });
});

// 同じセクションに同じ用語が何度出ても全ての出現を並べ、targets には 1 回だけ入れる（正常系）
test("test_collect_matches_lists_every_occurrence", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const body =
    "# 使い方\n\nワークスペースを開き、WS を確かめ、ワークスペースを閉じる。\n";
  // 実行
  const matches = collectMatches({
    index: MATCH_INDEX,
    documents: { "使い方/guide.md": body },
  });
  // 検証
  const guide = matches.byDocument["guide"] ?? [];
  expect(
    guide.map((match) => [match.text, match.line, match.start, match.end]),
  ).toEqual([
    ["ワークスペース", 3, 0, 7],
    ["WS", 3, 11, 13],
    ["ワークスペース", 3, 19, 26],
  ]);
  expect(guide.map((match) => cut({ body, match }))).toEqual([
    "ワークスペース",
    "WS",
    "ワークスペース",
  ]);
  expect(matches.targets).toEqual([WS_TARGET]);
});

// コード・リンクの文字・見出し・用語集の表の中の単語と、文書自身の別名を一致にしない（正常系）
test("test_collect_matches_ignores_code_links_and_headings", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const guide = [
    "# ワークスペース",
    "",
    "`ワークスペース` と [ワークスペース](./ws.md)",
    "",
    glossaryDocument([["印", "ワークスペースに付ける指定"]]),
  ].join("\n");
  const api = "# API\n\n自身の別名 公開関数 を書く。\n";
  // 実行
  const matches = collectMatches({
    index: MATCH_INDEX,
    documents: { "使い方/guide.md": guide, "api.md": api },
  });
  // 検証
  expect(matches.byDocument).toEqual({ guide: [], api: [] });
  expect(matches.targets).toEqual([]);
});

// ほかの文書の用語集の表の用語を glossary の参照先として返却する（正常系）
test("test_collect_matches_when_glossary_table", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "glossary", path: "用語集.md", title: "用語集" },
      { id: "guide", path: "使い方/guide.md", title: "使い方" },
    ],
    terms: [],
  };
  const documents = {
    "用語集.md": glossaryDocument([["印", "HTML コメントで書く指定"]]),
    "使い方/guide.md": "# 使い方\n\n印を付け、印刷する。\n",
  };
  const target = {
    kind: "glossary",
    id: "glossary:glossary:印",
    title: "印",
    description: "HTML コメントで書く指定",
  };
  // 実行
  const matches = collectMatches({ index, documents });
  // 検証
  // `印刷` は 1 単語なので、その中の `マーカー` は一致にならない
  expect(matches.byDocument["guide"]).toEqual([
    { ...target, text: "印", line: 3, start: 0, end: 1 },
  ]);
  // 用語集の表の中の `マーカー` は、表を持つ文書の一致にならない
  expect(matches.byDocument["glossary"]).toEqual([]);
  expect(matches.targets).toEqual([target]);
});

// 文書のマーカーでオフにした機能の種類の一致を返却しない（正常系）
test("test_collect_matches_when_disabled", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index: MdmarkIndex = {
    ...MATCH_INDEX,
    docs: [...MATCH_INDEX.docs, { id: "memo", path: "memo.md", title: "メモ" }],
  };
  const paragraph = "ワークスペースと公開関数を使う。";
  const guide = `<!-- features: {"glossary": false} -->\n\n${paragraph}\n`;
  const memo = `<!-- features: {"glossary": false, "backlinks": false} -->\n\n${paragraph}\n`;
  // 実行
  const matches = collectMatches({
    index,
    documents: { "使い方/guide.md": guide, "memo.md": memo },
  });
  // 検証
  // glossary がオフの guide は、用語を返却せず文書の別名だけを返却する
  expect(matches.byDocument["guide"]).toEqual([
    { ...API_TARGET, text: "公開関数", line: 3, start: 8, end: 12 },
  ]);
  // 両方がオフの memo は何も返却しない
  expect(matches.byDocument["memo"]).toEqual([]);
  expect(matches.targets).toEqual([API_TARGET]);
});

// Schema に合わない用語・文書を除いて照合し、例外を投げない（正常系）
test("test_collect_matches_when_invalid_index", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  // `meaning` を持たない用語 `マーカー` と、`path` を持たない文書 `broken` を追加した索引
  const index = unchecked<MdmarkIndex>({
    schema: 2,
    docs: [
      ...MATCH_INDEX.docs,
      { id: "broken", title: "壊れた", aliases: ["壊れた文書"] },
    ],
    terms: [...(MATCH_INDEX.terms ?? []), { id: "mark", term: "印" }],
  });
  const documents = {
    "使い方/guide.md": "# 使い方\n\nWS・印・壊れた文書を並べる。\n",
  };
  // 実行
  let matches: Awaited<ReturnType<typeof collectMatches>> | undefined;
  expect(() => {
    matches = collectMatches({ index, documents });
  }).not.toThrow();
  // 検証
  expect(matches?.byDocument["guide"]?.map((match) => match.text)).toEqual([
    "WS",
  ]);
  expect(matches?.targets.map((target) => target.id)).toEqual(["ws"]);
});

// 図の部品の {{単語}} は、単語が文書の別名でもあるときも用語の参照先だけを返却する（正常系）
test("test_collect_matches_when_diagram_term_is_alias", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  // 用語 `公開関数`（`fn`）と、別名 `公開関数` を持つ文書 `api`
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      {
        id: "api",
        path: "api.md",
        title: "API",
        description: "公開関数の一覧",
        aliases: ["公開関数"],
      },
      { id: "guide", path: "使い方/guide.md", title: "使い方" },
    ],
    terms: [{ id: "fn", term: "公開関数", meaning: "配布物から呼べる関数" }],
  };
  const body = [
    "<!-- chart -->",
    "",
    "```json",
    ...chartDefinition("{{公開関数}}"),
    "```",
    "",
    "<!-- /chart -->",
    "",
  ].join("\n");
  // 実行
  const matches = collectMatches({
    index,
    documents: { "使い方/guide.md": body },
  });
  // 検証
  // 系列の `{{公開関数}}` は用語の 1 件だけで、文書 `api` は返らない
  const guide = matches.byDocument["guide"] ?? [];
  expect(
    guide.map((match) => [match.kind, match.id, cut({ body, match })]),
  ).toEqual([["term", "fn", "公開関数"]]);
  expect(matches.targets).toEqual([
    {
      kind: "term",
      id: "fn",
      title: "公開関数",
      description: "配布物から呼べる関数",
    },
  ]);
});

// 埋め込んだ HTML の文字の用語の位置だけを返却し、属性の値・落ちる要素・照合しない要素が直接持つ同じ綴りは返却しない（正常系）
test("test_embedded_html_matches", async () => {
  // 準備
  const { embeddedHtmlMatches } = await loadMatches();
  const body = [
    "<!-- html -->",
    "",
    "```html",
    "<p>&amp;&lt;b&gt; の後ろのワークスペース</p>",
    '<span title="ワークスペース">ワークスペース</span>',
    "<script>ワークスペース</script>WS",
    "<code>ワークスペース</code> とワークスペース",
    '<a href="#">ワークスペース</a>',
    '<a href="#"><span>ワークスペース</span></a>',
    "```",
    "",
    "<!-- /html -->",
    "",
  ].join("\n");
  const { tokens, dictionary } = prepare({ body });
  // 実行
  const matches = embeddedHtmlMatches({ body, tokens, dictionary });
  // 検証
  // p の文字・span の要素の文字・script の後ろの WS・code の後ろの文字・a の中の span の文字
  expect(matches.map((match) => match.word)).toEqual([
    "ワークスペース",
    "ワークスペース",
    "WS",
    "ワークスペース",
    "ワークスペース",
  ]);
  expect(
    matches.map((match) => lineOf({ body, offset: match.offset })),
  ).toEqual([4, 5, 6, 7, 9]);
  // 本文の位置で切り出した文字が、一致した文字と同じ
  for (const match of matches) {
    expect(body.slice(match.offset, match.end)).toBe(match.word);
  }
  // 5 行目は属性の値でなく、要素の文字を指す
  expect(body[(matches[1]?.offset ?? 0) - 1]).toBe(">");
});

// 定義の {{単語}} の用語の位置を返却し、用語でない単語は返却しない（正常系）
test("test_diagram_term_matches", async () => {
  // 準備
  const { diagramTermMatches } = await loadMatches();
  const body = [
    "<!-- chart -->",
    "",
    "```json",
    // JSON のエスケープ（\" と \u の 4 桁）の後ろの単語
    ...chartDefinition(
      `\\"鍵\\" ${UNICODE_ESCAPE} {{ワークスペース}} と {{公開関数}}`,
    ),
    "```",
    "",
    "<!-- /chart -->",
    "",
    "<!-- html -->",
    "",
    "```html",
    "<mdmark-chart>",
    ...chartDefinition("{{ワークスペース}}"),
    "</mdmark-chart>",
    "```",
    "",
    "<!-- /html -->",
    "",
    "<!-- flow -->",
    "",
    "```json",
    '{ "title": "廃止した図", "nodes": [{ "id": "a", "kind": "script", "name": "{{ワークスペース}}" }], "wires": [] }',
    "```",
    "",
    "<!-- /flow -->",
    "",
  ].join("\n");
  const { tokens, dictionary } = prepare({ body });
  // 実行
  const matches = diagramTermMatches({ body, tokens, dictionary, html: true });
  // 検証
  // `{{公開関数}}` は文書の別名で用語ではないため返らない
  expect(matches.map((match) => match.word)).toEqual([
    "ワークスペース",
    "ワークスペース",
  ]);
  for (const match of matches) {
    expect(body.slice(match.offset, match.end)).toBe("ワークスペース");
  }
  // 1 つ目は er の範囲の定義、2 つ目は埋め込んだ HTML の中の定義で、廃止した flow の範囲の単語は返らない
  expect(body.slice(0, matches[1]?.offset ?? 0)).toContain("<!-- html -->");
  expect(body.slice(0, matches[0]?.offset ?? 0)).not.toContain("<!-- html -->");
});

// 表記の違う {{単語}} も用語の位置として返却する（正常系）
test("test_diagram_term_matches_when_notation_differs", async () => {
  // 準備
  const { diagramTermMatches } = await loadMatches();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [],
    terms: [{ id: "mcp", term: "MCP", meaning: "Model Context Protocol" }],
  };
  const body = [
    "<!-- chart -->",
    "",
    "```json",
    ...chartDefinition("{{ｍｃｐ}}"),
    "```",
    "",
    "<!-- /chart -->",
    "",
  ].join("\n");
  const { tokens, dictionary } = prepare({ body, index });
  // 実行
  const found = diagramTermMatches({ body, tokens, dictionary, html: false });
  // 検証
  expect(found).toHaveLength(1);
  expect(body.slice(found[0]?.offset, found[0]?.end)).toBe("ｍｃｐ");
});

// ノードの名前の用語の位置を返却し、ID・文書の別名・範囲の外は返却しない（正常系）
test("test_map_term_matches", async () => {
  // 準備
  const { mapTermMatches } = await loadMatches();
  const body = [
    "<!-- map -->",
    "",
    "```mermaid",
    "flowchart LR",
    "  ws[ワークスペース] --> fn[公開関数]",
    "```",
    "",
    "<!-- /map -->",
    "",
    "```mermaid",
    "flowchart LR",
    "  a[ワークスペース]",
    "```",
    "",
  ].join("\n");
  const { tokens, dictionary } = prepare({ body });
  // 実行
  const matches = mapTermMatches({ body, tokens, dictionary });
  // 検証
  expect(matches.map((match) => match.word)).toEqual(["ワークスペース"]);
  const [match] = matches;
  expect(body.slice(match?.offset, match?.end)).toBe("ワークスペース");
  expect(lineOf({ body, offset: match?.offset ?? 0 })).toBe(5);
});

// シーケンス図の参加者の名前とメッセージ・注記の文を照合する（正常系）
test("test_map_term_matches_when_sequence", async () => {
  // 準備
  const { mapTermMatches } = await loadMatches();
  const body = [
    "<!-- map -->",
    "",
    "```mermaid",
    "sequenceDiagram",
    "  participant W as ワークスペース",
    "  participant M as 移行",
    "  W->>M: ワークスペースを読む",
    "  Note over W: ワークスペース",
    "```",
    "",
    "<!-- /map -->",
    "",
  ].join("\n");
  const { tokens, dictionary } = prepare({ body });
  // 実行
  const matches = mapTermMatches({ body, tokens, dictionary });
  // 検証
  expect(matches).toHaveLength(3);
  for (const match of matches) {
    expect(body.slice(match.offset, match.end)).toBe("ワークスペース");
  }
});

/** 文書 `guide`（`使い方/guide.md`）だけを持ち、用語を持たない索引 */
const GUIDE_ONLY_INDEX: MdmarkIndex = {
  schema: 2,
  docs: [{ id: "guide", path: "使い方/guide.md", title: "使い方" }],
};

// 指定したエイリアスの一致を alias の参照先として返却し、avoid の種類を avoided に返却する（正常系）
test("test_collect_matches_when_aliases", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const aliases: MdmarkAlias[] = [
    {
      alias_type: "command",
      id: "unit-test",
      name: "単体テスト",
      aliases: [],
      description: "ライブラリ本体の単体テストを流す",
      command: "npm run test:unit",
    },
    {
      alias_type: "avoid",
      id: "workplace",
      name: "作業場",
      aliases: [],
      replacement: "ワークスペース",
    },
    // `env` は `buildAliases` を経由せずに指定されても照合しない
    unchecked<MdmarkAlias>({
      alias_type: "env",
      id: "dev-server",
      name: "開発サーバー",
      aliases: [],
      url: "http://127.0.0.1:8767/",
    }),
  ];
  const documents = {
    "使い方/guide.md":
      "# 使い方\n\n単体テストを流す。もう一度単体テストを流す。作業場と開発サーバーは使わない。\n",
  };
  const before = structuredClone({
    index: GUIDE_ONLY_INDEX,
    documents,
    aliases,
  });
  // 実行
  const result = collectMatches({
    index: GUIDE_ONLY_INDEX,
    documents,
    aliases,
  });
  // 検証
  // 単体テストの 2 件は同じ参照先で、開発サーバーは返らない
  const guide = result.byDocument["guide"] ?? [];
  expect(guide.map((match) => match.text)).toEqual([
    "単体テスト",
    "単体テスト",
  ]);
  for (const match of guide) {
    expect(match).toMatchObject({
      kind: "alias",
      aliasType: "command",
      id: "unit-test",
      title: "単体テスト",
      description: "ライブラリ本体の単体テストを流す",
    });
  }
  expect(result.targets.map((target) => target.id)).toEqual(["unit-test"]);
  // avoid の種類は avoided に返却し、置き換え先を title にして description を持たない
  const avoided = result.avoided["guide"] ?? [];
  expect(avoided).toHaveLength(1);
  expect(avoided[0]).toMatchObject({
    kind: "alias",
    aliasType: "avoid",
    id: "workplace",
    title: "ワークスペース",
    text: "作業場",
  });
  expect(avoided[0]).not.toHaveProperty("description");
  expect(JSON.stringify(result)).not.toContain("開発サーバー");
  expect({ index: GUIDE_ONLY_INDEX, documents, aliases }).toEqual(before);
});

// 図の部品の {{単語}} はエイリアスを参照しない（正常系）
test("test_collect_matches_when_diagram_term_is_alias_word", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const aliases: MdmarkAlias[] = [
    {
      alias_type: "term",
      id: "fn",
      name: "公開関数",
      aliases: [],
      description: "配布物から呼べる関数",
    },
  ];
  const body = [
    "<!-- chart -->",
    "",
    "```json",
    ...chartDefinition("{{公開関数}}"),
    "```",
    "",
    "<!-- /chart -->",
    "",
    "公開関数を呼ぶ。",
    "",
  ].join("\n");
  // 実行
  const result = collectMatches({
    index: GUIDE_ONLY_INDEX,
    documents: { "使い方/guide.md": body },
    aliases,
  });
  // 検証
  // 段落の `公開関数` の 1 件だけで、定義の `{{公開関数}}` の位置は無い
  const guide = result.byDocument["guide"] ?? [];
  expect(guide.map((match) => cut({ body, match }))).toEqual(["公開関数"]);
  expect(guide[0]?.line).toBe(body.split("\n").indexOf("公開関数を呼ぶ。") + 1);
});

// フロントマターの別名とタイトルで照合し、参照先に補ったタイトルを返却する（正常系）
test("test_collect_matches_when_frontmatter_metadata", async () => {
  // 準備
  const { collectMatches } = await loadMatches();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "api", path: "api.md" },
      { id: "arch", path: "arch.md", title: "アーキテクチャ" },
    ],
  };
  const documents = {
    "api.md": "---\ntitle: 公開関数の一覧\naliases: [公開関数]\n---\n\n本文\n",
    "arch.md": "# アーキテクチャ\n\n公開関数を使用する。\n",
  };
  const frontmatter = {
    "api.md": { title: "公開関数の一覧", aliases: ["公開関数"] },
  };
  // 実行
  const result = collectMatches({ index, documents, frontmatter });
  // 検証
  const api = result.targets.find(
    (target) => target.kind === "doc" && target.id === "api",
  );
  expect(api?.title).toBe("公開関数の一覧");
  expect(result.byDocument["arch"]?.map((match) => match.text)).toContain(
    "公開関数",
  );
});
