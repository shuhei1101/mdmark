import { expect, test } from "vitest";
import { DEFAULT_FEATURES } from "../../../../src/config.ts";
import type * as DictionaryModule from "../../../../src/knowledge/dictionary.ts";
import type { MdmarkIndex } from "../../../../src/knowledge/index-shape.ts";
import type { MdmarkReferences } from "../../../../src/knowledge/references.ts";
import { objectContaining } from "../../../matchers.ts";
import { unchecked } from "../../../unchecked.ts";
import {
  expectFindWords,
  expectFindWordsWhenNotationDiffers,
} from "../../helpers/find-words-cases.ts";

/** 照合の辞書の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDictionary = () => import("../../../../src/knowledge/dictionary.ts");

/** 文書 `api`（別名 `公開関数`）だけを持つ索引 */
const API_INDEX: MdmarkIndex = {
  schema: 2,
  docs: [{ id: "api", path: "api.md", title: "API", aliases: ["公開関数"] }],
};

// 同じ単語は索引 → 描く文書の表 → ほかの文書の表の順で選ぶ（正常系）
test("test_build_dictionary", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "g1", path: "g1.md", title: "G1" },
      { id: "g2", path: "g2.md", title: "G2" },
      { id: "cur", path: "cur.md", title: "描く文書" },
    ],
    terms: [{ id: "mark", term: "印", meaning: "索引の意味" }],
  };
  // 参照の表は索引の `docs` で後の文書から並べ、並びでなく `docs` の順で選ぶことを確認する
  const references: MdmarkReferences = {
    backlinks: {},
    glossary: [
      { term: "印", aliases: [], meaning: "g2 の印", docId: "g2" },
      { term: "マーク", aliases: [], meaning: "g2 のマーク", docId: "g2" },
      { term: "印", aliases: [], meaning: "g1 の印", docId: "g1" },
      { term: "マーク", aliases: [], meaning: "g1 のマーク", docId: "g1" },
    ],
  };
  // 実行
  const dictionary = buildDictionary({
    index,
    docId: "cur",
    ownGlossary: [
      { term: "印", aliases: [], meaning: "描く文書の印", docId: "cur" },
    ],
    references,
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  expect(dictionary.terms.get("印")?.meaning).toBe("索引の意味");
  expect(dictionary.terms.get("マーク")).toEqual({
    id: "glossary:g1:マーク",
    meaning: "g1 のマーク",
    source: { kind: "glossary", docId: "g1" },
  });
  expect(dictionary.words).toEqual(["マーク", "印"]);
});

// 正規化した後に同じになる単語を 1 つの単語にまとめ、優先の順で先の用語と表記を残す（正常系）
test("test_build_dictionary_when_notation_differs", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [{ id: "api", path: "api.md", title: "API", aliases: ["ＡＰＩ"] }],
    terms: [
      { id: "mcp", term: "MCP", meaning: "索引の意味" },
      {
        id: "ws",
        term: "ワークスペース",
        aliases: ["WS"],
        meaning: "作業の置き場所",
        avoid: ["ws"],
      },
    ],
  };
  // 実行
  const dictionary = buildDictionary({
    index,
    ownGlossary: [
      { term: "ｍｃｐ", aliases: [], meaning: "表の意味", docId: "cur" },
    ],
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  // 正規化した単語だけが入り、記載したままの表記は入らない
  expect(dictionary.words).toContain("mcp");
  expect(dictionary.words).toContain("api");
  for (const word of ["MCP", "ｍｃｐ", "ＡＰＩ"]) {
    expect(dictionary.words).not.toContain(word);
  }
  // 同じ単語は索引の `terms` の用語を選び、記載した表記も先の側
  expect(dictionary.terms.get("mcp")).toEqual({
    id: "mcp",
    meaning: "索引の意味",
    source: { kind: "index" },
  });
  expect(dictionary.term("Ｍｃｐ")).toEqual({
    id: "mcp",
    meaning: "索引の意味",
  });
  expect(dictionary.written.get("mcp")).toBe("MCP");
  expect(dictionary.docs.get("api")?.map((doc) => doc.id)).toEqual(["api"]);
  // `ws` は用語の別名 `WS` と同じ単語なので、やめた言い方に入らない
  expect(dictionary.avoided.size).toBe(0);
});

// backlinks がオフなら文書の別名を入れない（正常系）
test("test_build_dictionary_when_backlinks_disabled", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  // 実行
  const dictionary = buildDictionary({
    index: API_INDEX,
    ownGlossary: [],
    features: { ...DEFAULT_FEATURES, backlinks: false },
  });
  // 検証
  expect(dictionary.docs.size).toBe(0);
  expect(dictionary.words).not.toContain("公開関数");
});

// 描く文書自身の別名は入れない（正常系）
test("test_build_dictionary_excludes_self", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  // 実行
  const dictionary = buildDictionary({
    index: API_INDEX,
    docId: "api",
    ownGlossary: [],
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  expect(dictionary.docs.has("公開関数")).toBe(false);
});

/** やめた言い方 `作業場` を 2 つの用語が持ち、`WS` は用語の別名と同じやめた言い方でもある索引 */
const AVOID_INDEX: MdmarkIndex = {
  schema: 2,
  docs: [],
  terms: [
    {
      id: "ws",
      term: "ワークスペース",
      aliases: ["WS"],
      meaning: "話し合いの記録を置くフォルダ",
      avoid: ["作業場", "WS"],
    },
    {
      id: "area",
      term: "作業スペース",
      meaning: "作業の場所",
      avoid: ["作業場"],
    },
  ],
};

// 索引の用語のやめた言い方を `avoided` に入れ、`words` には入れない（正常系）
test("test_build_dictionary_avoided", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  // 実行
  const dictionary = buildDictionary({
    index: AVOID_INDEX,
    ownGlossary: [],
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  // 同じやめた言い方は索引の `terms` で先の用語が代わりの用語で、別名と同じ `WS` は入らない
  expect([...dictionary.avoided]).toEqual([
    [
      "作業場",
      {
        id: "ws",
        term: "ワークスペース",
        meaning: "話し合いの記録を置くフォルダ",
        source: { kind: "index" },
      },
    ],
  ]);
  expect(dictionary.words).not.toContain("作業場");
});

// glossary がオフならやめた言い方を入れない（正常系）
test("test_build_dictionary_avoided_when_glossary_disabled", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  // 実行
  const dictionary = buildDictionary({
    index: AVOID_INDEX,
    ownGlossary: [],
    features: { ...DEFAULT_FEATURES, glossary: false },
  });
  // 検証
  expect(dictionary.avoided.size).toBe(0);
});

/** 索引の `docs` が `glossary`・`guide` の順で、用語 `フォルダ` が `作業場` をやめた言い方に持つ索引 */
const AVOID_TABLE_INDEX: MdmarkIndex = {
  schema: 2,
  docs: [
    { id: "glossary", path: "glossary.md", title: "用語集" },
    { id: "guide", path: "guide.md", title: "ガイド" },
  ],
  terms: [
    { id: "folder", term: "フォルダ", meaning: "置き場所", avoid: ["作業場"] },
  ],
};

// 用語集の表のやめた言い方を `avoided` に入れ、索引の `terms`、索引の `docs` の順の文書の表の順で代わりの用語を選ぶ（正常系）
test("test_build_dictionary_avoided_from_glossary", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const references: MdmarkReferences = {
    backlinks: {},
    glossary: [
      {
        term: "ワークスペース",
        aliases: [],
        meaning: "作業の置き場所",
        docId: "glossary",
        avoid: ["作業場", "ワーク場"],
      },
      // 描く文書の表の用語も参照の表に入っている（描く文書の表と同じ用語）
      {
        term: "下書き",
        aliases: [],
        meaning: "書きかけの文書",
        docId: "guide",
        avoid: ["草稿", "ワーク場"],
      },
    ],
  };
  // 実行
  const dictionary = buildDictionary({
    index: AVOID_TABLE_INDEX,
    docId: "guide",
    ownGlossary: [
      {
        term: "下書き",
        aliases: [],
        meaning: "書きかけの文書",
        docId: "guide",
        avoid: ["草稿", "ワーク場"],
      },
    ],
    references,
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  // `作業場` は索引の `フォルダ`、`ワーク場` は索引の `docs` で先の `glossary` の表の `ワークスペース`、`草稿` は描く文書の表の `下書き`
  expect(Object.fromEntries(dictionary.avoided)).toEqual({
    作業場: {
      id: "folder",
      term: "フォルダ",
      meaning: "置き場所",
      source: { kind: "index" },
    },
    ワーク場: {
      id: "glossary:glossary:ワークスペース",
      term: "ワークスペース",
      meaning: "作業の置き場所",
      source: { kind: "glossary", docId: "glossary" },
    },
    草稿: {
      id: "glossary:guide:下書き",
      term: "下書き",
      meaning: "書きかけの文書",
      source: { kind: "glossary", docId: "guide" },
    },
  });
  expect(dictionary.avoided.size).toBe(3);
  for (const word of ["作業場", "ワーク場", "草稿"]) {
    expect(dictionary.words).not.toContain(word);
  }
});

// 描く文書が索引の `docs` に無いときは、描く文書の表のやめた言い方をほかの文書の表より先にする（正常系）
test("test_build_dictionary_avoided_own_table_first_when_not_in_index", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [{ id: "glossary", path: "glossary.md", title: "用語集" }],
  };
  const references: MdmarkReferences = {
    backlinks: {},
    glossary: [
      {
        term: "ワークスペース",
        aliases: [],
        meaning: "作業の置き場所",
        docId: "glossary",
        avoid: ["ワーク場"],
      },
    ],
  };
  // 実行
  const dictionary = buildDictionary({
    index,
    ownGlossary: [
      {
        term: "下書き",
        aliases: [],
        meaning: "書きかけの文書",
        docId: "",
        avoid: ["ワーク場"],
      },
    ],
    references,
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  expect(dictionary.avoided.get("ワーク場")?.term).toBe("下書き");
});

// `avoid` が無い用語集の表の用語は、やめた言い方を持たないものとして扱う（正常系）
test("test_build_dictionary_avoided_when_glossary_entry_without_avoid", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [{ id: "glossary", path: "glossary.md", title: "用語集" }],
  };
  const references: MdmarkReferences = {
    backlinks: {},
    glossary: [
      {
        term: "ワークスペース",
        aliases: [],
        meaning: "作業の置き場所",
        docId: "glossary",
      },
      {
        term: "下書き",
        aliases: [],
        meaning: "書きかけの文書",
        docId: "glossary",
        avoid: ["草稿"],
      },
    ],
  };
  // 実行
  const dictionary = buildDictionary({
    index,
    ownGlossary: [],
    references,
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  expect([...dictionary.avoided.keys()]).toEqual(["草稿"]);
  expect(dictionary.avoided.get("草稿")?.term).toBe("下書き");
  expect(dictionary.words).toContain("ワークスペース");
});

/** `command` の `単体テスト`（別名 `ユニットテスト`） */
const UNIT_TEST_ALIAS = {
  alias_type: "command",
  id: "unit-test",
  name: "単体テスト",
  aliases: ["ユニットテスト"],
  description: "ライブラリ本体の単体テストを流す",
  command: "npm run test:unit",
};

// エイリアスの名前と別名を、索引の後・描く文書の表の前の優先で入れ、term では参照しない（正常系）
test("test_build_dictionary_when_aliases", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [],
    terms: [{ id: "index-mark", term: "印", meaning: "索引の意味" }],
  };
  const aliases = [
    {
      alias_type: "term",
      id: "mark",
      name: "印",
      description: "エイリアスの意味",
    },
    UNIT_TEST_ALIAS,
  ];
  // 実行
  const dictionary = buildDictionary({
    index,
    ownGlossary: [
      { term: "単体テスト", aliases: [], meaning: "表の意味", docId: "" },
    ],
    aliases,
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  // 索引の用語が先で、エイリアスを持たない
  expect(dictionary.terms.get("印")).toEqual({
    id: "index-mark",
    meaning: "索引の意味",
    source: { kind: "index" },
  });
  // エイリアスが描く文書の表より先で、名前と別名の両方の単語から参照できる
  for (const word of ["単体テスト", "ユニットテスト"]) {
    expect(dictionary.terms.get(word)).toMatchObject({
      id: "alias:unit-test",
      meaning: "ライブラリ本体の単体テストを流す",
      alias: UNIT_TEST_ALIAS,
    });
  }
  // term は、エイリアスを入れずに描く文書の表の用語を参照する
  expect(dictionary.term("単体テスト")).toEqual({
    id: "glossary::単体テスト",
    meaning: "表の意味",
  });
});

// avoid の種類と term の種類の avoid をやめた言い方に入れ、索引のやめた言い方を先にする（正常系）
test("test_build_dictionary_avoided_from_aliases", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [],
    terms: [
      {
        id: "folder",
        term: "フォルダ",
        meaning: "置き場所",
        avoid: ["作業場"],
      },
    ],
  };
  const aliases = [
    {
      alias_type: "avoid",
      id: "workplace",
      name: "作業場",
      aliases: ["作業所"],
      replacement: "ワークスペース",
    },
    {
      alias_type: "term",
      id: "review",
      name: "レビュー",
      description: "変更を別の人が確かめること",
      avoid: ["査読会"],
    },
  ];
  // 実行
  const dictionary = buildDictionary({
    index,
    ownGlossary: [],
    aliases,
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  // 同じ `作業場` は索引の用語が先で、`作業所` の代わりの用語は意味を持たない
  expect(Object.fromEntries(dictionary.avoided)).toEqual({
    作業場: {
      id: "folder",
      term: "フォルダ",
      meaning: "置き場所",
      source: { kind: "index" },
    },
    作業所: {
      id: "alias:workplace",
      term: "ワークスペース",
      source: { kind: "alias" },
      alias: objectContaining({ id: "workplace" }),
    },
    査読会: {
      id: "alias:review",
      term: "レビュー",
      meaning: "変更を別の人が確かめること",
      source: { kind: "alias" },
      alias: objectContaining({ id: "review" }),
    },
  });
  expect(dictionary.avoided.get("作業所")).not.toHaveProperty("meaning");
  for (const word of ["作業場", "作業所", "査読会"]) {
    expect(dictionary.words).not.toContain(word);
  }
});

// 使用できないエイリアスと、glossary がオフのときのエイリアスを入れない（正常系）
test("test_build_dictionary_skips_unusable_aliases", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  const aliases = [
    {
      alias_type: "env",
      id: "dev-server",
      name: "開発サーバー",
      url: "http://127.0.0.1:8767/",
    },
    {
      alias_type: "command",
      id: "empty-command",
      name: "単体テスト",
      command: "",
    },
    {
      alias_type: "url",
      id: "issues",
      name: "課題の一覧",
      url: "https://github.com/shuhei1101/mdmark/issues",
    },
  ];
  // 実行
  const enabled = buildDictionary({
    ownGlossary: [],
    aliases,
    features: { ...DEFAULT_FEATURES },
  });
  const disabled = buildDictionary({
    ownGlossary: [],
    aliases,
    features: { ...DEFAULT_FEATURES, glossary: false },
  });
  // 検証
  expect(enabled.words).toEqual(["課題の一覧"]);
  expect(disabled.words).toEqual([]);
});

// 単語の区切りに一致する単語だけを返却する（正常系）
test("test_find_words", async () => {
  // 準備
  const { findWords } = await loadDictionary();
  // 実行・検証
  expectFindWords(findWords);
});

// 同じ単語の配列で繰り返し呼んでも、新規の配列で呼んだときと同じ位置を返却する（正常系）
test("test_find_words_when_words_reused", async () => {
  // 準備
  const { findWords } = await loadDictionary();
  const shared = ["印", "ワークスペース", "WS"];
  // 実行・検証: 同じ配列を 2 回ずつ渡す
  expectFindWords(({ text }) => findWords({ text, words: shared }));
  expectFindWords(({ text }) => findWords({ text, words: shared }));
  // 実行・検証: 同じ中身の新規の配列を渡す
  expectFindWords(({ text }) => findWords({ text, words: [...shared] }));
});

// 重なる単語は長い単語を選ぶ（正常系）
test("test_find_words_prefers_longer", async () => {
  // 準備
  const { findWords } = await loadDictionary();
  // 実行
  const found = findWords({
    text: "オン・オフの印を書く",
    words: ["オン・オフの印", "印"],
  });
  // 検証
  expect(found.map((item) => item.word)).toEqual(["オン・オフの印"]);
});

// 全角と半角・英字の大文字と小文字だけが違う単語を、元の文字列の位置で返却する（正常系）
test("test_find_words_when_notation_differs", async () => {
  // 準備
  const { findWords } = await loadDictionary();
  // 実行・検証
  expectFindWordsWhenNotationDiffers(findWords);
});

// 照合・点検・検索の前に、全角と半角・英字の大文字と小文字・前後の空白をそろえる（正常系）
test("test_normalize_word", async () => {
  // 準備
  const { normalizeWord } = await loadDictionary();
  // 実行・検証
  expect(normalizeWord("　Ｗｏｒｋ Place ")).toBe("work place");
  expect(normalizeWord("ﾜｰｸｽﾍﾟｰｽ")).toBe("ワークスペース");
  expect(normalizeWord("㍻")).toBe("平成");
});

/** `Intl.Segmenter` を取り除いた間だけ `run` を実行し、終わったら戻す */
const withoutIntlSegmenter = async (
  run: () => Promise<void>,
): Promise<void> => {
  const original = Intl.Segmenter;
  Reflect.deleteProperty(Intl, "Segmenter");
  try {
    await run();
  } finally {
    Object.defineProperty(Intl, "Segmenter", {
      value: original,
      configurable: true,
      writable: true,
    });
  }
};

/** ほかのテストと共有しない新しいモジュールとして、照合の辞書の処理を読み込む（`key` ごとに別のモジュールになる） */
const loadFreshDictionary = async (key: string) =>
  unchecked<typeof DictionaryModule>(
    await import(
      /* @vite-ignore */ `../../../../src/knowledge/dictionary.ts?${key}`
    ),
  );

// `Intl.Segmenter` を持たない環境で、英数字の単語の一部を照合しない（正常系）
test("test_find_words_without_intl_segmenter", async () => {
  await withoutIntlSegmenter(async () => {
    // 準備・実行
    const { findWords } = await loadFreshDictionary(
      "without-intl-segmenter-find-words",
    );
    const found: unknown = findWords({
      text: "ワークスペースをWSLに置く",
      words: ["ワークスペース", "WS"],
    });
    // 検証
    expect(found).toEqual([{ start: 0, end: 7, word: "ワークスペース" }]);
  });
});

// `Intl.Segmenter` を持たない環境で、英数字の連なりを 1 単語、それ以外を 1 文字ずつ区切る（正常系）
test("test_word_starts_without_intl_segmenter", async () => {
  await withoutIntlSegmenter(async () => {
    // 準備・実行
    const { wordStarts } = await loadFreshDictionary(
      "without-intl-segmenter-word-starts",
    );
    const starts: unknown = wordStarts("印刷をWSL2で😀見る");
    // 検証
    expect(starts).toEqual([0, 1, 2, 3, 7, 8, 10, 11]);
  });
});

// `Intl.Segmenter` を持たない環境で、全角の英数字の連なりも 1 単語にする（正常系）
test("test_word_starts_without_intl_segmenter_when_fullwidth", async () => {
  await withoutIntlSegmenter(async () => {
    // 準備・実行
    const { wordStarts } = await loadFreshDictionary(
      "without-intl-segmenter-word-starts-fullwidth",
    );
    const starts: unknown = wordStarts("ＷＳＬ2を見る");
    // 検証
    expect(starts).toEqual([0, 4, 5, 6]);
  });
});

// 用語とやめた言い方に、意味の出所と記法を保った意味を持たせる（正常系）
test("test_build_dictionary_when_sources", async () => {
  // 準備
  const { buildDictionary } = await loadDictionary();
  // 実行
  const dictionary = buildDictionary({
    index: {
      schema: 2,
      docs: [{ id: "glossary", path: "glossary.md", title: "用語集" }],
      terms: [{ id: "a", term: "A", meaning: "意味 a", avoid: ["旧a"] }],
    },
    ownGlossary: [],
    aliases: [
      {
        id: "b",
        alias_type: "term",
        name: "B",
        aliases: [],
        description: "意味 b",
        avoid: ["旧b"],
      },
    ],
    references: {
      backlinks: {},
      glossary: [
        {
          term: "C",
          aliases: [],
          meaning: "意味 c",
          meaningMarkdown: "**意味** c",
          docId: "glossary",
          avoid: ["旧c"],
        },
      ],
    },
    features: { ...DEFAULT_FEATURES },
  });
  // 検証
  const sources = [
    { kind: "index" },
    { kind: "alias" },
    { kind: "glossary", docId: "glossary" },
  ];
  const terms = ["a", "b", "c"].map((word) => dictionary.terms.get(word));
  const avoided = ["旧a", "旧b", "旧c"].map((word) =>
    dictionary.avoided.get(word),
  );
  for (const values of [terms, avoided]) {
    expect(values.map((value) => value?.source)).toEqual(sources);
    expect(values.map((value) => value?.meaningMarkdown)).toEqual([
      undefined,
      undefined,
      "**意味** c",
    ]);
  }
});
