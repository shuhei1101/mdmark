import { type Engine, expect, test } from "claude-code/testing";
import { checked } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import {
  allTexts,
  DOCUMENT_PARTS_REPLY,
  type DrawnNode,
  GLOSSARY_CONFIG,
  GLOSSARY_FILES,
  installWorld,
  isDrawnNode,
  nodesOf,
  PLUGIN,
  settingsFile,
  textOf,
  textProps,
} from "./world.ts";

/** 描き換えを確認する画面の種類 */
const SURFACES = ["terminal", "desktop"] as const;

/** 見出しを持つ返答 */
const HEADING_REPLY = "## 見出し";

/** 表を持つ返答 */
const TABLE_REPLY = ["| 名前 | 種類 |", "| --- | --- |", "| a | b |"].join(
  "\n",
);

/** 注意書きを持つ返答 */
const CALLOUT_REPLY = ["> [!WARNING]", "> 注意の文"].join("\n");

/** 行末のマーカーを持つコードブロックの返答 */
const CODE_REPLY = [
  "```ts",
  "const a = 1; // [!code ++]",
  "const b = 2;",
  "```",
].join("\n");

/** 開閉の範囲を持つ返答 */
const FOLD_REPLY = [
  '<!-- details: {"title": "詳細"} -->',
  "",
  "中身",
  "",
  "<!-- /details -->",
].join("\n");

/** 番号を付けた表 2 つと、番号を付けない表を持つ返答 */
const FIGURE_REPLY = [
  '<!-- fig: {"id": "price"} -->',
  TABLE_REPLY,
  "",
  '<!-- fig: {"id": "stock"} -->',
  TABLE_REPLY,
  "",
  TABLE_REPLY,
].join("\n");

/** 罫線を解釈できないファイルツリーの返答 */
const UNREADABLE_TREE_REPLY = [
  "```tree",
  "mdmark/",
  "├── src/ # ソース",
  "│   │   └── index.ts",
  "```",
].join("\n");

/** 用語を段落と注意書きに持つ返答 */
const TERM_REPLY = ["WS を作る", "", "> [!NOTE]", "> mdmark で描く"].join("\n");

/** 用語を持つ発言 */
const TERM_MESSAGE = "WS を作る";

/** 用語 `WS` の意味 */
const TERM_MEANING = "話し合いの記録を配置するフォルダ";

/** 描く部品と本文 */
type Target = { component: "AssistantMessage" | "UserMessage"; text: string };

/** 用語のマーカーを付ける返答と発言 */
const TERM_TARGETS: Target[] = [
  { component: "AssistantMessage", text: TERM_REPLY },
  { component: "UserMessage", text: TERM_MESSAGE },
];

/** 返答か発言の描画を配置する */
const mount = ({
  $,
  options,
}: {
  $: Engine;
  options: Target & { surface: (typeof SURFACES)[number] };
}) =>
  $.ui.mount({
    plugin: PLUGIN,
    surface: options.surface,
    component: options.component,
    viewport: { columns: 88, rows: 40 },
    props: unchecked<never>(
      options.component === "UserMessage"
        ? { text: options.text, origin: { kind: "composer" } }
        : { text: options.text, isFirstOfReply: true },
    ),
  });

/** 配置した描画 */
type Ui = Awaited<ReturnType<typeof mount>>;

/** 画面の種類ごとに描き、`check` で確認する */
const checkOnSurfaces = async ({
  $,
  targets,
  check,
}: {
  $: Engine;
  targets: Target[];
  check: (ui: Ui) => Promise<void>;
}): Promise<void> => {
  for (const target of targets) {
    for (const surface of SURFACES) {
      const ui = await mount({ $, options: { ...target, surface } });
      await check(ui);
      await ui.unmount();
    }
  }
};

/** 返答 1 つを描く対象にする */
const reply = (text: string): Target[] => [
  { component: "AssistantMessage", text },
];

/** `parts` の部品 1 つをオフにする設定ファイル */
const partOff = (part: string): Record<string, string> =>
  settingsFile("parts:", `  ${part}: false`);

/** 用語集を指定した設定ファイル */
const glossarySettings = (...lines: string[]): Record<string, string> =>
  settingsFile(`glossary: ${GLOSSARY_CONFIG}`, ...lines);

/** 用語集を指定した設定ファイルと用語集のファイル */
const glossaryWorld = (): Record<string, string> => ({
  ...glossarySettings(),
  ...GLOSSARY_FILES,
});

/** 文字が一致する Text */
const textsOf = async ({
  ui,
  text,
}: {
  ui: Ui;
  text: string;
}): Promise<DrawnNode[]> =>
  nodesOf({
    node: await ui.drawn(),
    match: (node) => node.type === "Text" && textOf(node) === text,
  });

/** 文字が一致する最初の Text の属性（無ければ空） */
const propsOf = async ({
  ui,
  text,
}: {
  ui: Ui;
  text: string;
}): Promise<Record<string, unknown>> =>
  textProps({ tree: await ui.drawn(), text });

/** 全ての Button のラベル */
const labelsOf = async (ui: Ui): Promise<unknown[]> =>
  (await ui.findAll({ type: "Button" })).map((node) => node.props.label);

/** 最初の Button を押す */
const pressFirst = async (ui: Ui): Promise<void> => {
  const button = await ui.find({ type: "Button" });
  await ui.press({ key: String(button?.key) });
};

/** 全ての Markdown の文字 */
const markdownsOf = async (ui: Ui): Promise<string> =>
  (await ui.findAll({ type: "Markdown" })).map((node) => node.text).join("\n");

/** 描いた全ての文字 */
const drawnTextOf = async (ui: Ui): Promise<string> =>
  allTexts(await ui.drawn()).join("\n");

/** 下線の付いた文字 */
const underlinesOf = async (ui: Ui): Promise<string[]> =>
  nodesOf({
    node: await ui.drawn(),
    match: (node) => node.props?.underline === true,
  }).map(textOf);

/** 用語のカード */
const cardsOf = async (ui: Ui): Promise<DrawnNode[]> =>
  nodesOf({
    node: await ui.drawn(),
    match: (node) => node.props?.position === "absolute",
  });

/** `text` を含む、2 桁字下げした Box */
const indentedOf = async ({
  ui,
  text,
}: {
  ui: Ui;
  text: string;
}): Promise<DrawnNode[]> =>
  nodesOf({
    node: await ui.drawn(),
    match: (node) =>
      node.type === "Box" &&
      node.props?.paddingLeft === 2 &&
      allTexts(node).join("").includes(text),
  });

// 表: `parts.table` が true の場合のみ、罫線の表で描く（正常系（表示条件））
test("test_reply_table_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(TABLE_REPLY),
    check: async (ui) => {
      expect(await ui.find({ type: "Box", key: "table-1" })).toBeDefined();
    },
  });
  Object.assign(files, partOff("table"));
  await checkOnSurfaces({
    $,
    targets: reply(TABLE_REPLY),
    check: async (ui) => {
      expect(await ui.find({ type: "Box", key: "table-1" })).toBeUndefined();
      expect(await markdownsOf(ui)).toContain(TABLE_REPLY);
    },
  });
});

// 見出し: `parts.heading` が true の場合のみ、`#` の無い太字で描く（正常系（表示条件））
test("test_reply_heading_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(HEADING_REPLY),
    check: async (ui) => {
      expect((await propsOf({ ui, text: "見出し" })).bold).toBe(true);
      expect(await drawnTextOf(ui)).not.toContain("#");
    },
  });
  Object.assign(files, partOff("heading"));
  await checkOnSurfaces({
    $,
    targets: reply(HEADING_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "見出し" })).toEqual([]);
      expect(await markdownsOf(ui)).toContain(HEADING_REPLY);
    },
  });
});

// 注意書き: 5 種のラベルは種類の名前で、タイトルを記載した場合はタイトルになる（正常系（表示文言））
test("test_reply_callout_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  for (const type of ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]) {
    await checkOnSurfaces({
      $,
      targets: reply(`> [!${type}]\n> 注意の文`),
      check: async (ui) => {
        expect(await textsOf({ ui, text: type })).toHaveLength(1);
      },
    });
  }
  await checkOnSurfaces({
    $,
    targets: reply("> [!NOTE] 前提\n> 注意の文"),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "前提" })).toHaveLength(1);
      expect(await drawnTextOf(ui)).not.toContain("NOTE");
    },
  });
});

// 注意書き: `parts.callout` が true の場合のみ、縦線とラベルで描く（正常系（表示条件））
test("test_reply_callout_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(CALLOUT_REPLY),
    check: async (ui) => {
      const callout = await ui.find({ type: "Box", key: "callout-1" });
      expect(callout?.text).toContain("┃");
      expect(await textsOf({ ui, text: "WARNING" })).toHaveLength(1);
    },
  });
  Object.assign(files, partOff("callout"));
  await checkOnSurfaces({
    $,
    targets: reply(CALLOUT_REPLY),
    check: async (ui) => {
      expect(await ui.find({ type: "Box", key: "callout-1" })).toBeUndefined();
      expect(await textsOf({ ui, text: "WARNING" })).toEqual([]);
    },
  });
});

// コードブロック: タイトルの行に言語を出す（正常系（表示文言））
test("test_reply_code_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "ts" })).toHaveLength(1);
    },
  });
});

// コードブロック: `parts.code` が true の場合のみ、背景の面にコードを描く（正常系（表示条件））
test("test_reply_code_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      const code = await ui.find({ type: "Box", key: "code-1" });
      expect(code?.props.backgroundColor).toBeDefined();
      expect(
        await ui.find({ type: "Code", text: "const b = 2;" }),
      ).toBeDefined();
    },
  });
  Object.assign(files, partOff("code"));
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      expect(await ui.find({ type: "Box", key: "code-1" })).toBeUndefined();
      expect(await ui.find({ type: "Code" })).toBeUndefined();
      expect(await markdownsOf(ui)).toContain("const b = 2;");
    },
  });
});

// コピーボタン: ラベルは「コピー」（正常系（表示文言））
test("test_reply_code_copy_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toEqual(["コピー"]);
    },
  });
});

// コピーボタン: `parts.code` が true の場合のみ出す（正常系（表示条件））
test("test_reply_code_copy_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toHaveLength(1);
    },
  });
  Object.assign(files, partOff("code"));
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toEqual([]);
    },
  });
});

// コピーボタン: 押すとマーカーを除いたコードをコピーする（正常系（アクション））
test("test_reply_code_copy_action", async (...[$, on]) => {
  const recorded = installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(CODE_REPLY),
    check: async (ui) => {
      recorded.copies.length = 0;
      await pressFirst(ui);
      expect(recorded.copies).toEqual(["const a = 1;\nconst b = 2;"]);
    },
  });
});

// 開閉のボタン: 閉じている場合は `▸`、開いている場合は `▾` をタイトルの前に付ける（正常系（表示文言））
test("test_reply_fold_toggle_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(FOLD_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toEqual(["▸ 詳細"]);
      await pressFirst(ui);
      expect(await labelsOf(ui)).toEqual(["▾ 詳細"]);
    },
  });
});

// 開閉のボタン: `parts.fold` が true の場合のみ出し、false の場合は中身をそのまま描く（正常系（表示条件））
test("test_reply_fold_toggle_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(FOLD_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toHaveLength(1);
    },
  });
  Object.assign(files, partOff("fold"));
  await checkOnSurfaces({
    $,
    targets: reply(FOLD_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toEqual([]);
      expect(await markdownsOf(ui)).toContain("中身");
    },
  });
});

// 開閉のボタン: 描いた直後は閉じていて、中身を描かない（正常系（初期値））
test("test_reply_fold_toggle_initial_value", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(FOLD_REPLY),
    check: async (ui) => {
      expect(await drawnTextOf(ui)).not.toContain("中身");
    },
  });
});

// 開閉のボタン: 押すと中身を描き、もう一度押すと中身を描かない（正常系（アクション））
test("test_reply_fold_toggle_action", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(FOLD_REPLY),
    check: async (ui) => {
      await pressFirst(ui);
      expect(await markdownsOf(ui)).toContain("中身");
      await pressFirst(ui);
      expect(await drawnTextOf(ui)).not.toContain("中身");
    },
  });
});

// 用語の下線: `parts.terms` が true で、用語集の用語が本文にある場合のみ付ける（正常系（表示条件））
test("test_term_underline_visible_when", async (...[$, on]) => {
  const files = glossaryWorld();
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(TERM_REPLY),
    check: async (ui) => {
      expect(await underlinesOf(ui)).toEqual(["WS", "mdmark"]);
    },
  });
  await checkOnSurfaces({
    $,
    targets: [{ component: "UserMessage", text: TERM_MESSAGE }],
    check: async (ui) => {
      expect(await underlinesOf(ui)).toEqual(["WS"]);
    },
  });
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS.map((target) => ({
      ...target,
      text: "README を修正する",
    })),
    check: async (ui) => {
      expect(await underlinesOf(ui)).toEqual([]);
    },
  });
  Object.assign(files, glossarySettings("parts:", "  terms: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await underlinesOf(ui)).toEqual([]);
    },
  });
});

// 用語のカード: 下線の用語に、ポインターを乗せている間のみ出るカードを付け、`parts.hover_card` が false の場合は付けない（正常系（表示条件））
test("test_term_card_visible_when", async (...[$, on]) => {
  const files = glossaryWorld();
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      const cards = await cardsOf(ui);
      expect(cards).toHaveLength((await underlinesOf(ui)).length);
      expect(cards.map((card) => card.props?.display)).toEqual(
        cards.map(() => "none"),
      );
      expect(cards.map((card) => card.hover)).toEqual(
        cards.map(() => ({ display: "flex" })),
      );
      expect(textOf(cards[0])).toBe(`WS${TERM_MEANING}`);
    },
  });
  Object.assign(files, glossarySettings("parts:", "  hover_card: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await underlinesOf(ui)).toContain("WS");
      expect(await cardsOf(ui)).toEqual([]);
    },
  });
  Object.assign(files, glossarySettings("parts:", "  terms: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await cardsOf(ui)).toEqual([]);
    },
  });
});

// 脚注の番号: 用語の出た順の番号を `[{番号}]` で出す（正常系（表示文言））
test("test_term_footnote_ref_label", async (...[$, on]) => {
  installWorld({ on, options: { files: glossaryWorld() } });
  await checkOnSurfaces({
    $,
    targets: reply(TERM_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "[1]" })).toHaveLength(1);
      expect(await textsOf({ ui, text: "[2]" })).toHaveLength(1);
    },
  });
});

// 脚注の番号: 下線の用語に付け、`parts.footnote` が false の場合は付けない（正常系（表示条件））
test("test_term_footnote_ref_visible_when", async (...[$, on]) => {
  const files = glossaryWorld();
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await textsOf({ ui, text: "[1]" })).toHaveLength(1);
    },
  });
  Object.assign(files, glossarySettings("parts:", "  footnote: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await underlinesOf(ui)).toContain("WS");
      expect(await textsOf({ ui, text: "[1]" })).toEqual([]);
    },
  });
  Object.assign(files, glossarySettings("parts:", "  terms: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await textsOf({ ui, text: "[1]" })).toEqual([]);
    },
  });
});

// 脚注の一覧: 番号・名前・意味を `[{番号}] {名前}: {意味}` で並べる（正常系（表示文言））
test("test_term_footnotes_label", async (...[$, on]) => {
  installWorld({ on, options: { files: glossaryWorld() } });
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(
        (await propsOf({ ui, text: `[1] WS: ${TERM_MEANING}` })).dimColor,
      ).toBe(true);
    },
  });
});

// 脚注の一覧: 下線の用語がある場合に並べ、`parts.footnote` が false の場合は並べない（正常系（表示条件））
test("test_term_footnotes_visible_when", async (...[$, on]) => {
  const files = glossaryWorld();
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await drawnTextOf(ui)).toContain("[1] WS: ");
    },
  });
  Object.assign(files, glossarySettings("parts:", "  footnote: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await underlinesOf(ui)).toContain("WS");
      expect(await drawnTextOf(ui)).not.toContain("[1] WS: ");
    },
  });
  Object.assign(files, glossarySettings("parts:", "  terms: false"));
  await checkOnSurfaces({
    $,
    targets: TERM_TARGETS,
    check: async (ui) => {
      expect(await drawnTextOf(ui)).not.toContain("[1] WS: ");
    },
  });
});

// 発言の背景の帯: 用語のマーカーを付けた発言のみを、配色に合う背景の帯と行頭の `❯` で描く（正常系（表示条件））
test("test_user_band_visible_when", async (...[$, on]) => {
  const options = { files: glossaryWorld(), theme: "dark" };
  installWorld({ on, options });
  const message: Target = { component: "UserMessage", text: TERM_MESSAGE };
  for (const [theme, color] of [
    ["dark", "#3a3a3a"],
    ["light", "#f0f0f0"],
  ] as const) {
    options.theme = theme;
    await checkOnSurfaces({
      $,
      targets: [message],
      check: async (ui) => {
        const band = checked({ value: await ui.drawn(), is: isDrawnNode });
        expect(band.props?.backgroundColor).toBe(color);
        expect(await ui.find({ type: "Text", text: "❯" })).toBeDefined();
      },
    });
  }
  await checkOnSurfaces({
    $,
    targets: [{ ...message, text: "README を修正する" }],
    check: async (ui) => {
      expect(await ui.keepsBeneath()).toBe(true);
    },
  });
});

// 行の詳細のボタン: 閉じている場合は `[ ▸ ]`、開いている場合は `[ ▾ ]`（正常系（表示文言））
test("test_reply_row_detail_toggle_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toEqual(["[ ▸ ]"]);
      await pressFirst(ui);
      expect(await labelsOf(ui)).toEqual(["[ ▾ ]"]);
    },
  });
});

// 行の詳細のボタン: `parts.row_detail` が true の場合のみ出す（正常系（表示条件））
test("test_reply_row_detail_toggle_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).toHaveLength(1);
    },
  });
  Object.assign(files, partOff("row_detail"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await labelsOf(ui)).not.toContain("[ ▸ ]");
    },
  });
});

// 行の詳細のボタン: 描いた直後は閉じていて、詳細の中身を描かない（正常系（初期値））
test("test_reply_row_detail_toggle_initial_value", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await drawnTextOf(ui)).not.toContain("りんごは青森県から届く。");
    },
  });
});

// 行の詳細のボタン: 押すと行の下に中身を 2 桁字下げして描き、もう一度押すと描かない（正常系（アクション））
test("test_reply_row_detail_toggle_action", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  const detail = "りんごは青森県から届く。";
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      await pressFirst(ui);
      const opened = await drawnTextOf(ui);
      expect(opened.indexOf(detail)).toBeGreaterThan(opened.indexOf("りんご"));
      expect(opened.indexOf(detail)).toBeLessThan(opened.indexOf("みかん"));
      expect(await indentedOf({ ui, text: detail })).toHaveLength(1);
      await pressFirst(ui);
      expect(await drawnTextOf(ui)).not.toContain(detail);
    },
  });
});

// ステップ: `parts.steps` が true の場合のみ、太字の番号と項目の間の縦線で描く（正常系（表示条件））
test("test_reply_steps_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect((await propsOf({ ui, text: "1" })).bold).toBe(true);
      expect(await textsOf({ ui, text: "│" })).toHaveLength(1);
    },
  });
  Object.assign(files, partOff("steps"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "│" })).toEqual([]);
      expect(await markdownsOf(ui)).toContain("1. 依存を入れる\n2. ビルドする");
    },
  });
});

// ファイルツリー: `parts.tree` が true で罫線を解釈できる場合のみ、注釈を薄い色で描く。それ以外はコードブロックで描く（正常系（表示条件））
test("test_reply_tree_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect((await propsOf({ ui, text: "ソース" })).dimColor).toBe(true);
    },
  });
  await checkOnSurfaces({
    $,
    targets: reply(UNREADABLE_TREE_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "ソース" })).toEqual([]);
      expect(
        await ui.find({ type: "Code", text: "├── src/ # ソース" }),
      ).toBeDefined();
    },
  });
  Object.assign(files, partOff("tree"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "ソース" })).toEqual([]);
      expect(
        await ui.find({ type: "Code", text: "├── src/ # ソース" }),
      ).toBeDefined();
    },
  });
});

// バッジ: `parts.inline` が true の場合のみ、前後に空白を付けた文言を背景色で描く（正常系（表示条件））
test("test_reply_badge_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(
        (await propsOf({ ui, text: " 完了 " })).backgroundColor,
      ).toBeDefined();
    },
  });
  Object.assign(files, partOff("inline"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: " 完了 " })).toEqual([]);
      expect(await drawnTextOf(ui)).toContain("badge:green:完了");
    },
  });
});

// 文字の色・蛍光ペン: `parts.inline` が true の場合のみ、文字色の太字と背景色で描く（正常系（表示条件））
test("test_reply_text_color_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      const colored = await propsOf({ ui, text: "注意" });
      expect(colored.bold).toBe(true);
      expect(colored.color).toBeDefined();
      expect(
        (await propsOf({ ui, text: "決め手" })).backgroundColor,
      ).toBeDefined();
    },
  });
  Object.assign(files, partOff("inline"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      const drawn = await drawnTextOf(ui);
      expect(drawn).toContain("[注意]{color=red}");
      expect(drawn).toContain("==決め手==");
    },
  });
});

// キー: `+` で区切ったキーごとに `[{キー}]` で出す（正常系（表示文言））
test("test_reply_kbd_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "[Ctrl]" })).toHaveLength(1);
      expect(await textsOf({ ui, text: "[C]" })).toHaveLength(1);
    },
  });
});

// キー: `parts.inline` が true の場合のみ、太字のキーで描く（正常系（表示条件））
test("test_reply_kbd_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect((await propsOf({ ui, text: "[Ctrl]" })).bold).toBe(true);
    },
  });
  Object.assign(files, partOff("inline"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "[Ctrl]" })).toEqual([]);
      expect(await drawnTextOf(ui)).toContain("kbd:Ctrl+C");
    },
  });
});

// タブ名の見出し: `parts.stack` が true の場合のみ、太字のタブ名の下に中身を 2 桁字下げして描く（正常系（表示条件））
test("test_reply_stack_heading_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect((await propsOf({ ui, text: "macOS" })).bold).toBe(true);
      expect(
        await indentedOf({ ui, text: "brew で入れる。" }),
      ).not.toHaveLength(0);
    },
  });
  Object.assign(files, partOff("stack"));
  await checkOnSurfaces({
    $,
    targets: reply(DOCUMENT_PARTS_REPLY),
    check: async (ui) => {
      expect(await indentedOf({ ui, text: "brew で入れる。" })).toEqual([]);
    },
  });
});

// 表の番号: 通し番号を `表 {番号}` で出す（正常系（表示文言））
test("test_reply_figure_label_label", async (...[$, on]) => {
  installWorld({ on, options: { files: {} } });
  await checkOnSurfaces({
    $,
    targets: reply(FIGURE_REPLY),
    check: async (ui) => {
      expect(
        nodesOf({
          node: await ui.drawn(),
          match: (node) =>
            node.type === "Text" && textOf(node).startsWith("表 "),
        }).map(textOf),
      ).toEqual(["表 1", "表 2"]);
    },
  });
});

// 表の番号: `parts.figure` が true で、直前に番号のマーカーがある表のみに付ける（正常系（表示条件））
test("test_reply_figure_label_visible_when", async (...[$, on]) => {
  const files: Record<string, string> = {};
  installWorld({ on, options: { files } });
  await checkOnSurfaces({
    $,
    targets: reply(FIGURE_REPLY),
    check: async (ui) => {
      expect((await propsOf({ ui, text: "表 1" })).dimColor).toBe(true);
    },
  });
  await checkOnSurfaces({
    $,
    targets: reply(TABLE_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "表 1" })).toEqual([]);
    },
  });
  Object.assign(files, partOff("figure"));
  await checkOnSurfaces({
    $,
    targets: reply(FIGURE_REPLY),
    check: async (ui) => {
      expect(await textsOf({ ui, text: "表 1" })).toEqual([]);
    },
  });
});
