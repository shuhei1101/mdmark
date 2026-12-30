import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { parse } from "yaml";
import { slugify } from "../src/section/heading.syntax.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";
import { tableToMarkdown } from "../src/table/table.logic.ts";
import type { CssValues } from "./css-values.ts";
import { readCssValues } from "./css-values.ts";
import type {
  ConstraintSection,
  CssVariableSection,
  InterfaceSection,
  ReferenceLimit,
  ReferencePage,
  ReferenceSection,
  SettingsSection,
  UnpublishedSources,
} from "./reference-page-definitions.ts";
import {
  PUBLIC_DOCUMENT_LINKS,
  REFERENCE_PAGES,
  UNPUBLISHED_SOURCES,
} from "./reference-page-definitions.ts";
import {
  loadSettingDefaults,
  type SettingDefaults,
} from "./setting-defaults.ts";

/** リファレンスの元にする設計書のフォルダ（リポジトリの直下から） */
export const DESIGN_FOLDERS = [
  "docs/interface",
  "docs/config",
  "docs/data",
  "docs/nonfunctional",
] as const;

/** 生成したページの 1 行目に配置する HTML コメント */
export const GENERATED_NOTICE =
  "<!-- このページは npm run docs:reference が設計書から生成する。直接編集せず、設計書を修正して再実行する -->";

// 検出した場合は、設計書の側を修正する。利用者に要らない制約は、定義の `omitConstraints` に加える
/** 公開するページに残せない記載 */
export const INTERNAL_REFERENCE_PATTERNS = {
  design_id: /\b(?:IF|CFG|DATA|MOD|CMP|ER|SC|SCR|NFR|LIB|API)-\d+-\d+/gu,
  design_title:
    /(?:インターフェース定義|設定|データ|モデリング|モジュール構成|部品設計|画面設計|単一 ?UC|非機能要件|ER 図|デザイン方針|外部ライブラリ)『[^』]+』/gu,
  source_path:
    /`(?:src|scripts|tests|vscode\/src|docs\/(?:agent-flow|architecture|component|config|data|dev-command|er|external-api|guide|interface|layout|library|mcp-server|mock|module|nonfunctional|pr|scenario|screen|test-procedure))\//gu,
  issue_number: /(?<![\w&[`])#\d{1,4}(?![\w-])/gu,
  repository_issue: /\b[\w-]+\/[\w.-]+#\d{1,4}(?![\w-])/gu,
  design_self: /この設計書/gu,
  design_phase: /設計で決め/gu,
  design_kind: /(?:モジュール構成|画面設計|部品設計)(?!『)/gu,
  constraint_title: /制約(?:の)?[『「][^』」]+[』」]/gu,
  design_file: /[^\s`]+\.ts (?=[のがとはを])/gu,
  decision_log: /確認ログ/gu,
  test_method: /(?:単体|結合)テスト/gu,
} as const satisfies Record<string, RegExp>;

/** 設計書の ID から中身を参照する表 */
export type DesignDocuments = ReadonlyMap<string, Record<string, unknown>>;

/** 設計書の参照をリンクに変換するための、公開する先 1 つ */
export type ReferenceLink = {
  name: string;
  source: string | undefined;
  page: string;
  url: string;
  constraints: ReadonlyMap<string, string>;
};

/** `DESIGN_FOLDERS` の直下の YAML を読み込み、設計書の ID から中身を参照する表を返却する */
export const loadDesignDocuments = async ({
  root,
}: {
  root: string;
}): Promise<Map<string, Record<string, unknown>>> => {
  const documents = new Map<string, Record<string, unknown>>();
  for (const folder of DESIGN_FOLDERS) {
    const names = (await readdir(join(root, folder)))
      .filter((name) => name.endsWith(".yaml"))
      .sort();
    const values = await Promise.all(
      names.map(
        async (name): Promise<unknown> =>
          parse(await readFile(join(root, folder, name), "utf8")),
      ),
    );
    for (const value of values) {
      if (isRecord(value) && typeof value["id"] === "string") {
        documents.set(value["id"], value);
      }
    }
  }
  return documents;
};

/** 値を文字列にする。値が無いか、文字列・数・真偽値でなければ空の文字列 */
const textOf = (value: unknown): string =>
  typeof value === "string" ||
  typeof value === "number" ||
  typeof value === "boolean"
    ? String(value).trim()
    : "";

/** キーの値のうち、オブジェクトの要素を並べる。値が配列でなければ空 */
const recordsOf = ({
  value,
  key,
}: {
  value: Record<string, unknown> | undefined;
  key: string;
}): Record<string, unknown>[] => {
  const items = value?.[key];
  return Array.isArray(items) ? items.filter(isRecord) : [];
};

/** 空でない文を、空行を挟んでつなぐ */
const joinBlocks = (blocks: readonly string[]): string =>
  blocks
    .map((block) => block.trim())
    .filter((block) => block !== "")
    .join("\n\n");

/** 空でない文を、改行でつなぐ */
const joinLines = (lines: readonly string[]): string =>
  lines.filter((line) => line !== "").join("\n");

/** 型・既定の値を行内のコードにする。日本語の文と、行内のコードを持つ文はそのまま出す */
const codeOf = (text: string): string =>
  text === "" || /[`\n\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(text)
    ? text
    : `\`${text}\``;

/** セルに入れず、表の後ろに配置する値。入れ子の無い `- ` の箇条書きは、行頭の記号を替えてセルに入れる */
const BLOCK_PATTERN = /^(?:\s*(?:```|\d+\. |\|)|[ \t]+- )/mu;

const BLOCK_PLACEHOLDER = "表の後に記載";

/** `table` のマーカーで囲んで、絞り込みを付ける表の行の数の下限 */
const WRAPPED_ROWS = 6;

/** 列の名前と行から、Markdown の表を作る。行の多い表は `table` のマーカーで囲む */
export const renderTable = ({
  headings,
  rows,
}: {
  headings: readonly string[];
  rows: readonly (readonly string[])[];
}): string => {
  if (rows.length === 0) {
    return "";
  }
  const columns = [...headings.keys()].filter((index) =>
    rows.some((row) => (row[index] ?? "") !== ""),
  );
  const blocks: string[] = [];
  const cellsOf = (row: readonly string[]): string[] =>
    columns.map((index) => {
      const cell = (row[index] ?? "").trim();
      if (BLOCK_PATTERN.test(cell)) {
        blocks.push(`**${row[0] ?? ""}**`, cell);
        return BLOCK_PLACEHOLDER;
      }
      return cell
        .replaceAll("\\|", "|")
        .replace(/\n {2,}/gu, "")
        .replace(/^- /gmu, "・")
        .replace(/\n+/gu, "<br>");
    });
  const table = tableToMarkdown([
    columns.map((index) => headings[index] ?? ""),
    ...rows.map(cellsOf),
  ]);
  return joinBlocks([
    rows.length < WRAPPED_ROWS
      ? table
      : `<!-- table: {"kind": "data"} -->\n\n${table}\n\n<!-- /table -->`,
    ...blocks,
  ]);
};

/** 設計書の制約の `constraint` の中で、開発者のみに向けた補足の始まりに配置する HTML コメント。後ろをページに掲載しない */
export const UNPUBLISHED_NOTE_MARKER = "<!-- 公開しない補足 -->";

/** 制約の `constraint` のうち、ページに掲載する部分を返却する */
const publishedConstraintOf = (constraint: Record<string, unknown>): string =>
  (
    textOf(constraint["constraint"]).split(UNPUBLISHED_NOTE_MARKER)[0] ?? ""
  ).trim();

/** 設計書の制約のうち、ページに掲載する部分を取り出す。無ければ例外を投げる */
const constraintOf = ({
  heading,
  source,
  item,
  documents,
}: {
  heading: string;
  source: string;
  item: string;
  documents: DesignDocuments;
}): string => {
  const found = recordsOf({
    value: documents.get(source),
    key: "constraints",
  }).find((constraint) => constraint["item"] === item);
  if (found === undefined) {
    throw new Error(`${heading}: ${source} の ${item} がありません`);
  }
  return publishedConstraintOf(found);
};

/** 定義が持つ値か、非機能要件の値と単位を返却する */
export const readLimit = ({
  limit,
  documents,
}: {
  limit: ReferenceLimit;
  documents: DesignDocuments;
}): string => {
  if ("value" in limit) {
    return limit.value;
  }
  const found = recordsOf({
    value: documents.get(limit.source),
    key: "requirements",
  }).find((requirement) => requirement["id"] === limit.key);
  if (found === undefined) {
    throw new Error(`${limit.source} の ${limit.key} がありません`);
  }
  return `${textOf(found["value"])} ${textOf(found["unit"])}`.trim();
};

/** 見出しへの、同じページの中のリンク */
const headingLink = (heading: string): string =>
  `[${heading}](#${slugify({ text: heading, used: new Map() })})`;

/** 項目の説明に、制約を続ける */
const descriptionOf = (item: Record<string, unknown>): string =>
  joinLines([textOf(item["description"]), textOf(item["constraints"])]);

/** 引数の表と例を組み立てる */
const renderRequest = (document: Record<string, unknown>): string => {
  const rows = recordsOf({ value: document, key: "request" }).map((item) => [
    codeOf(textOf(item["name"])),
    item["required"] === true ? "必須" : "任意",
    codeOf(textOf(item["type"])),
    codeOf(textOf(item["default"])),
    descriptionOf(item),
    codeOf(textOf(item["example"])),
  ]);
  return rows.length === 0
    ? "なし。"
    : joinBlocks([
        renderTable({
          headings: ["名前", "必須 / 任意", "型", "既定", "説明", "例"],
          rows,
        }),
        textOf(document["request_example"]),
      ]);
};

/** 戻り値の表と例を組み立てる */
const renderResponse = (document: Record<string, unknown>): string => {
  const rows = recordsOf({ value: document, key: "response" }).map((item) => [
    codeOf(textOf(item["name"]).replace(/^-$/u, "")),
    codeOf(textOf(item["type"])),
    descriptionOf(item),
    codeOf(textOf(item["example"])),
  ]);
  return joinBlocks([
    renderTable({ headings: ["名前", "型", "説明", "例"], rows }),
    textOf(document["response_example"]),
    textOf(document["response_notes"]),
  ]);
};

/** エラーの表を組み立てる */
const renderExceptions = (document: Record<string, unknown>): string => {
  const rows = recordsOf({ value: document, key: "exceptions" }).map((item) => [
    textOf(item["name"]),
    textOf(item["condition"]),
  ]);
  return joinBlocks([
    renderTable({ headings: ["名前", "発生条件"], rows }),
    textOf(document["error_format"]),
  ]);
};

/** 小見出しの組。`output` が無い種類は、戻り値の小見出しを持たない */
const SECTION_HEADINGS = {
  call: {
    request: "リクエスト",
    output: "レスポンス",
    exceptions: "エラー",
    exclusivity: "重ねて呼んだ場合",
  },
  cli: {
    request: "引数",
    output: undefined,
    exceptions: "終了コード",
    exclusivity: "重ねて実行した場合",
  },
  command: {
    request: "引数",
    output: undefined,
    exceptions: "エラー",
    exclusivity: "重ねて呼んだ場合",
  },
} as const satisfies Record<
  InterfaceSection["style"],
  {
    request: string;
    output: string | undefined;
    exceptions: string;
    exclusivity: string;
  }
>;

/** 掲載する制約を、小見出しの付いた文にする */
const renderRules = ({
  section,
  document,
  documents,
}: {
  section: InterfaceSection;
  document: Record<string, unknown>;
  documents: DesignDocuments;
}): string[] => {
  const omitted = new Set(section.omitConstraints);
  for (const item of omitted) {
    constraintOf({
      heading: section.heading,
      source: section.source,
      item,
      documents,
    });
  }
  return recordsOf({ value: document, key: "constraints" })
    .filter((constraint) => !omitted.has(textOf(constraint["item"])))
    .map(
      (constraint) =>
        `#### ${textOf(constraint["item"])}\n\n${publishedConstraintOf(constraint)}`,
    );
};

/** `notes` のうち、`names` の補足だけを名前の順に並べる */
const notesOf = ({
  value,
  names,
}: {
  value: Record<string, unknown>;
  names: readonly string[];
}): string[] => {
  const notes = value["notes"];
  return isRecord(notes)
    ? names.map((name) => textOf(notes[name])).filter((note) => note !== "")
    : [];
};

/** 字数の上限で `{名前}（2）` のように分けた補足を、記載の順につなぐ */
const splitNotesOf = ({
  value,
  name,
}: {
  value: Record<string, unknown>;
  name: string;
}): string => {
  const notes = value["notes"];
  return isRecord(notes)
    ? joinBlocks(
        notesOf({
          value,
          names: Object.keys(notes).filter(
            (key) => key.replace(/（\d+）$/u, "") === name,
          ),
        }),
      )
    : "";
};

/** データの設計書のキーを表にし、項目の詳細を続ける */
const renderFields = ({
  heading,
  source,
  documents,
}: {
  heading: string;
  source: string;
  documents: DesignDocuments;
}): string => {
  const document = documents.get(source);
  if (document === undefined) {
    throw new Error(`${heading}: ${source} の fields がありません`);
  }
  const rows = recordsOf({ value: document, key: "fields" }).map((field) => [
    codeOf(textOf(field["key"])),
    field["required"] === true ? "必須" : "任意",
    codeOf(textOf(field["type"])),
    codeOf(textOf(field["default"])),
    descriptionOf(field),
  ]);
  return joinBlocks([
    `### ${heading}`,
    renderTable({
      headings: ["キー", "必須 / 任意", "型", "既定", "説明"],
      rows,
    }),
    splitNotesOf({ value: document, name: "項目の詳細" }),
  ]);
};

/** 見出しと、その下の文をつなぐ。文が空なら空の文字列 */
const renderPart = ({
  heading,
  blocks,
}: {
  heading: string;
  blocks: readonly string[];
}): string => {
  const body = joinBlocks(blocks);
  return body === "" ? "" : `### ${heading}\n\n${body}`;
};

/** ほかの見出しに任せる項目の代わりに出すリンク */
const sameAsLink = (section: InterfaceSection): string =>
  section.sameAs === undefined
    ? ""
    : `${headingLink(section.sameAs.heading)} と同じ。`;

/** 副作用と、重ねて呼んだ場合の扱いの小見出しを組み立てる。制約をほかの見出しに任せるセクションには出さない */
const renderEffects = ({
  section,
  document,
}: {
  section: InterfaceSection;
  document: Record<string, unknown>;
}): string[] => {
  const omitted = new Set(section.omitEffects);
  for (const key of omitted) {
    if (textOf(document[key]) === "") {
      throw new Error(
        `${section.heading}: ${section.source} の ${key} がありません`,
      );
    }
  }
  if (section.sameAs?.parts.includes("constraints") === true) {
    return [];
  }
  const effects = [
    { key: "side_effects", heading: "副作用" },
    {
      key: "exclusivity",
      heading: SECTION_HEADINGS[section.style].exclusivity,
    },
  ] as const;
  return effects
    .filter(({ key }) => !omitted.has(key))
    .map(({ key, heading }) =>
      renderPart({ heading, blocks: [textOf(document[key])] }),
    );
};

/** 引数・戻り値・エラーの小見出しを組み立てる */
const renderContract = ({
  section,
  document,
}: {
  section: InterfaceSection;
  document: Record<string, unknown>;
}): string[] => {
  const headings = SECTION_HEADINGS[section.style];
  const shared = new Set(section.sameAs?.parts);
  const link = sameAsLink(section);
  const response = renderResponse(document) || "なし。";
  return [
    renderPart({
      heading: headings.request,
      blocks: [shared.has("request") ? link : renderRequest(document)],
    }),
    headings.output === undefined
      ? ""
      : renderPart({
          heading: headings.output,
          blocks: [shared.has("response") ? link : response],
        }),
    renderPart({
      heading: headings.exceptions,
      blocks: [shared.has("exceptions") ? link : renderExceptions(document)],
    }),
  ];
};

/** インターフェース定義 1 つから、説明・リクエスト・レスポンス・エラー・決まりのセクションを組み立てる */
export const renderInterfaceSection = ({
  section,
  documents,
}: {
  section: InterfaceSection;
  documents: DesignDocuments;
}): string => {
  const document = documents.get(section.source);
  if (document === undefined) {
    throw new Error(
      `${section.heading}: ${section.source} の 設計書 がありません`,
    );
  }
  const rules = renderRules({ section, document, documents });
  const isShared = section.sameAs?.parts.includes("constraints") === true;
  const limits = (section.limits ?? []).map((limit) => [
    limit.name,
    readLimit({ limit, documents }),
  ]);
  return joinBlocks([
    `## ${section.heading}`,
    section.intro ?? textOf(document["lead"]),
    section.style === "cli" ? renderResponse(document) : "",
    renderPart({ heading: "使用方法", blocks: [section.usage ?? ""] }),
    ...renderContract({ section, document }),
    renderPart({
      heading: "決まり",
      blocks: isShared ? [sameAsLink(section)] : rules,
    }),
    ...renderEffects({ section, document }),
    ...(section.data ?? []).map((data) => renderFields({ ...data, documents })),
    renderPart({
      heading: "上限",
      blocks: [renderTable({ headings: ["名前", "値"], rows: limits })],
    }),
  ]);
};

/** 設定の反映の値と、ページに出す単語 */
const RELOAD_LABELS: ReadonlyMap<string, string> = new Map([
  ["immediate", "即時"],
  ["reload", "再読み込み"],
  ["restart", "再起動"],
]);

/** 設定の `reload` の値を、ページに出す単語にする。値が無ければ空の文字列 */
const reloadOf = ({
  heading,
  setting,
}: {
  heading: string;
  setting: Record<string, unknown>;
}): string => {
  const value = textOf(setting["reload"]);
  const label = value === "" ? "" : RELOAD_LABELS.get(value);
  if (label === undefined) {
    throw new Error(
      `${heading}: ${textOf(setting["key"])} の reload の値 ${value} に対応していません`,
    );
  }
  return label;
};

/** 設定の設計書の記載例を、`**`キー`**` の行で区切り、キーから参照する表にする */
const examplesOf = (
  document: Record<string, unknown>,
): ReadonlyMap<string, string> => {
  const [, ...parts] = splitNotesOf({
    value: document,
    name: "記載例",
  }).split(/^\*\*`([^`\n]+)`\*\*$/mu);
  return new Map(
    parts.flatMap((...[key, index]) =>
      index % 2 === 0 ? [[key, (parts[index + 1] ?? "").trim()]] : [],
    ),
  );
};

/** 掲載する設定のキー 1 つと、ページに出す既定値・記載例 */
type PublishedSetting = {
  setting: Record<string, unknown>;
  defaultText: string;
  example: string;
};

/** 設定のキー 1 つを、説明・属性の表・記載例にする */
const renderSetting = ({
  heading,
  setting,
  defaultText,
  example,
}: PublishedSetting & { heading: string }): string => {
  const rows = [
    ["型", codeOf(textOf(setting["type"]))],
    ["既定", defaultText],
    ["許可する値", textOf(setting["allowed"])],
    ["省いた場合", textOf(setting["missing"])],
    ["反映", reloadOf({ heading, setting })],
  ].filter(([, value]) => value !== "");
  return joinBlocks([
    textOf(setting["description"]),
    renderTable({ headings: ["項目", "内容"], rows }),
    example,
  ]);
};

/** 複数の設定のキーを 1 つの表にし、キーごとの記載例を続ける */
const renderSettingTable = ({
  heading,
  settings,
}: {
  heading: string;
  settings: readonly PublishedSetting[];
}): string => {
  const rows = settings.map(({ setting, defaultText }) => [
    `\`${textOf(setting["key"])}\``,
    codeOf(textOf(setting["type"])),
    defaultText,
    textOf(setting["allowed"]),
    textOf(setting["missing"]),
    textOf(setting["description"]),
    reloadOf({ heading, setting }),
  ]);
  return joinBlocks([
    renderTable({
      headings: [
        "キー",
        "型",
        "既定",
        "許可する値",
        "省いた場合",
        "説明",
        "反映",
      ],
      rows,
    }),
    ...settings.flatMap(({ setting, example }) =>
      example === "" ? [] : [`**\`${textOf(setting["key"])}\`**`, example],
    ),
  ]);
};

/** 設定の設計書のキーから、キーごとの属性の表か、複数のキーの 1 つの表を組み立てる */
export const renderSettingsSection = ({
  section,
  documents,
  defaults,
}: {
  section: SettingsSection;
  documents: DesignDocuments;
  defaults: SettingDefaults;
}): string => {
  const { heading, source } = section;
  const document = documents.get(source) ?? {};
  const unknownDefault = Object.keys(section.defaults ?? {}).find(
    (key) => !section.keys.includes(key),
  );
  if (unknownDefault !== undefined) {
    throw new Error(
      `${heading}: 既定値を指定した ${unknownDefault} が掲載するキーにありません`,
    );
  }
  const all = recordsOf({ value: document, key: "settings" });
  const examples = examplesOf(document);
  const settings = section.keys.map((key): PublishedSetting => {
    const found = all.find((setting) => setting["key"] === key);
    if (found === undefined) {
      throw new Error(`${heading}: ${source} の ${key} がありません`);
    }
    return {
      setting: found,
      defaultText:
        section.defaults?.[key] ?? defaults.get(`${source}#${key}`) ?? "",
      example: examples.get(key) ?? "",
    };
  });
  const documentNotes = (section.documentNotes ?? []).map((name) => {
    const [note] = notesOf({ value: document, names: [name] });
    if (note === undefined) {
      throw new Error(`${heading}: ${source} の ${name} がありません`);
    }
    return note;
  });
  const body =
    section.layout === "table"
      ? [renderSettingTable({ heading, settings })]
      : settings.flatMap((published) => [
          settings.length > 1
            ? `### \`${textOf(published.setting["key"])}\``
            : "",
          renderSetting({ heading, ...published }),
        ]);
  return joinBlocks([
    `## ${heading}`,
    section.intro ?? "",
    ...body,
    ...(section.constraints ?? []).flatMap((group) =>
      group.items.map((item) =>
        constraintOf({ heading, source: group.source, item, documents }),
      ),
    ),
    ...(section.data ?? []).map((data) => renderFields({ ...data, documents })),
    ...documentNotes,
  ]);
};

/** CSS 変数の一覧の設計書と CSS から読み込んだ値から、変数の表とテーマごとの値の表を組み立てる */
export const renderCssVariableSection = ({
  section,
  documents,
  cssValues,
}: {
  section: CssVariableSection;
  documents: DesignDocuments;
  cssValues: CssValues;
}): string => {
  const document = documents.get(section.source) ?? {};
  const fields = recordsOf({ value: document, key: "fields" });
  const names = fields.map((field) => textOf(field["key"]));
  const cellOf = (value: string | undefined): string =>
    value === undefined ? "" : `\`${value}\``;
  const defaults = fields.map((field) => {
    const name = textOf(field["key"]);
    const value = cssValues.light.get(name);
    if (value === undefined) {
      throw new Error(`${name} の既定の値を src/index.css から読み込めません`);
    }
    return [
      `\`${name}\``,
      cellOf(value),
      cellOf(cssValues.dark.get(name)),
      textOf(field["description"]),
    ];
  });
  const themes = [...cssValues.themes].map(([theme, { light, dark }]) =>
    joinBlocks([
      `#### ${theme}`,
      renderTable({
        headings: ["変数", "明るい配色", "ダークの配色"],
        rows: names
          .filter((name) => light.has(name) || dark.has(name))
          .map((name) => [
            `\`${name}\``,
            cellOf(light.get(name)),
            cellOf(dark.get(name)),
          ]),
      }),
    ]),
  );
  return joinBlocks([
    `## ${section.heading}`,
    section.intro ?? textOf(document["lead"]),
    ...notesOf({ value: document, names: ["記載例"] }),
    "### 変数",
    renderTable({
      headings: ["変数", "既定", "ダークの配色", "使用する場所"],
      rows: defaults,
    }),
    ...notesOf({ value: document, names: ["補足", "項目の詳細"] }),
    themes.length === 0 ? "" : "### 選べるテーマ",
    ...(themes.length === 0
      ? []
      : notesOf({ value: document, names: ["テーマ"] })),
    ...themes,
  ]);
};

/** インターフェース定義の制約のうち、`items` にある項目を、その順に段落で並べる */
export const renderConstraintSection = ({
  section,
  documents,
}: {
  section: ConstraintSection;
  documents: DesignDocuments;
}): string =>
  joinBlocks([
    `## ${section.heading}`,
    section.intro ?? "",
    ...section.items.map((item) =>
      constraintOf({
        heading: section.heading,
        source: section.source,
        item,
        documents,
      }),
    ),
  ]);

/** 正規表現で意味を持つ文字をエスケープする */
const escapePattern = (text: string): string =>
  text.replace(/[\\^$.*+?()[\]{}|]/gu, "\\$&");

/** `種類『名前』` の名前 */
const innerName = (name: string): string =>
  /『([^』]+)』$/u.exec(name)?.[1] ?? name;

/** コードブロックと行内のコード */
const CODE_PATTERN = /(^```[\s\S]*?^```[^\n]*$|`[^`\n]+`)/gmu;

/** 続けて並べた制約の項目の正規表現 */
const ITEMS = "(?:[『「][^』」]+[』」])+";

/** 参照の候補を、同じページのものに絞り、1 つの設計書に決まればそのリンクにする */
const pickLink = ({
  candidates,
  page,
}: {
  candidates: readonly ReferenceLink[];
  page: string;
}): ReferenceLink | undefined => {
  const samePage = candidates.filter((link) => link.page === page);
  const narrowed = samePage.length > 0 ? samePage : candidates;
  return new Set(narrowed.map((link) => link.source ?? link.url)).size === 1
    ? narrowed[0]
    : undefined;
};

/** 文の中の設計書と制約の参照を公開する先へのリンクに変換し、公開できない記載が残れば返却する */
export const linkDesignReferences = ({
  text,
  source,
  page,
  links,
}: {
  text: string;
  source: string;
  page: string;
  links: readonly ReferenceLink[];
}): { text: string; rest: string[] } => {
  const constraintLinks = ({
    items,
    matches,
  }: {
    items: string;
    matches: (link: ReferenceLink) => boolean;
  }): string | undefined => {
    const urls = [...items.matchAll(/[『「]([^』」]+)[』」]/gu)].map(
      ([, item = ""]) => {
        const candidates = links.filter(
          (link) => matches(link) && link.constraints.has(item),
        );
        const url = pickLink({ candidates, page })?.constraints.get(item);
        return url === undefined ? undefined : `[${item}](${url})`;
      },
    );
    return urls.includes(undefined) ? undefined : urls.join("・");
  };
  const names = [...new Set(links.map((link) => innerName(link.name)))]
    .sort((...[a, b]) => b.length - a.length)
    .map(escapePattern);
  const named =
    names.length === 0
      ? undefined
      : new RegExp(
          `(?:インターフェース定義『(${names.join("|")})』|(${names.join("|")})\\.ts) ?の ?制約の?(${ITEMS})`,
          "gu",
        );
  const files =
    names.length === 0
      ? undefined
      : new RegExp(`(${names.join("|")})\\.ts (?=[のがとはを])`, "gu");
  const convert = (part: string): string => {
    const first =
      named === undefined
        ? part
        : part.replace(
            named,
            (
              ...[match, title, file, items]: [
                string,
                string?,
                string?,
                string?,
              ]
            ) =>
              constraintLinks({
                items: items ?? "",
                matches: (link) =>
                  link.name ===
                  `インターフェース定義『${title ?? file ?? ""}』`,
              }) ?? match,
          );
    const second =
      files === undefined
        ? first
        : first.replace(files, (...[match, title]: [string, string]) => {
            const picked = pickLink({
              candidates: links.filter(
                (link) => link.name === `インターフェース定義『${title}』`,
              ),
              page,
            });
            return picked === undefined ? match : `[${title}](${picked.url}) `;
          });
    return second
      .replace(
        new RegExp(`(?<!』 ?の ?|\\.ts ?の ?)制約の?(${ITEMS})`, "gu"),
        (...[match, items]: [string, string]) =>
          constraintLinks({
            items,
            matches: (link) => link.source === source,
          }) ?? match,
      )
      .replace(
        /[^\s『』「」、。（）]+(?: 図)?『([^』]+)』/gu,
        (match: string) => {
          const candidates = links.filter((link) => match.endsWith(link.name));
          const picked = pickLink({ candidates, page });
          return picked === undefined
            ? match
            : `${match.slice(0, match.length - picked.name.length)}[${innerName(picked.name)}](${picked.url})`;
        },
      );
  };
  const converted = text
    .split(CODE_PATTERN)
    .map((...[part, index]) => (index % 2 === 0 ? convert(part) : part))
    .join("");
  const searched = converted
    .replace(/^```[\s\S]*?^```[^\n]*$/gmu, "")
    .replace(/\[[^\]\n]*\]\((?!id:)[^)\n]*\)/gu, "");
  const rest = Object.values(INTERNAL_REFERENCE_PATTERNS).flatMap((pattern) =>
    [...searched.matchAll(pattern)].map(([match]) => match),
  );
  return { text: converted, rest };
};

/** セクションが元にする設計書の ID */
const sourcesOf = (section: ReferenceSection): string[] => [
  section.source,
  ...(section.kind === "settings"
    ? (section.constraints ?? []).map(({ source }) => source)
    : []),
];

/** ページの定義にも公開しない一覧にも無いインターフェース定義と設定のキーを返却する */
export const findUncoveredSources = ({
  pages,
  unpublished,
  documents,
}: {
  pages: readonly ReferencePage[];
  unpublished: UnpublishedSources;
  documents: DesignDocuments;
}): string[] => {
  const sections = pages.flatMap((page) => page.sections);
  const published = new Set(sections.flatMap(sourcesOf));
  const publishedKeys = new Set(
    sections.flatMap((section) =>
      section.kind === "settings"
        ? section.keys.map((key) => `${section.source}#${key}`)
        : [],
    ),
  );
  const ids = [...documents.keys()];
  const interfaces = ids.filter((id) => id.startsWith("IF-"));
  const keys = ids
    .filter((id) => id.startsWith("CFG-"))
    .flatMap((id) =>
      recordsOf({ value: documents.get(id), key: "settings" }).map(
        (setting) => `${id}#${textOf(setting["key"])}`,
      ),
    );
  const isHidden = (name: string): boolean =>
    Object.hasOwn(unpublished.settings, name) ||
    Object.hasOwn(unpublished.settings, name.replace(/#.*$/u, "#*"));
  const judge = ({
    name,
    isPublished,
    isUnpublished,
  }: {
    name: string;
    isPublished: boolean;
    isUnpublished: boolean;
  }): string[] => {
    if (isPublished === isUnpublished) {
      return [
        isPublished
          ? `${name} がページの定義と公開しない一覧の両方にあります`
          : `${name} がページの定義にも公開しない一覧にもありません`,
      ];
    }
    return [];
  };
  const known = new Set([
    ...interfaces,
    ...keys,
    ...ids.filter((id) => id.startsWith("CFG-")).map((id) => `${id}#*`),
  ]);
  const listed = [
    ...Object.keys(unpublished.interfaces),
    ...Object.keys(unpublished.settings),
  ];
  return [
    ...interfaces.flatMap((name) =>
      judge({
        name,
        isPublished: published.has(name),
        isUnpublished: Object.hasOwn(unpublished.interfaces, name),
      }),
    ),
    ...keys.flatMap((name) =>
      judge({
        name,
        isPublished: publishedKeys.has(name),
        isUnpublished: isHidden(name),
      }),
    ),
    ...listed
      .filter((name) => !known.has(name))
      .map((name) => `公開しない一覧の ${name} が設計書にありません`),
  ];
};

/** 関連ページのリンクの小見出しを組み立てる */
const renderGuides = (section: ReferenceSection): string => {
  const links = (section.guides ?? []).map((guide) => {
    const title = basename(guide.replace(/#.*$/u, "")).replace(
      /(?:\.mark)?\.md$/u,
      "",
    );
    return `- [${title}](./${guide})`;
  });
  return renderPart({ heading: "関連ページ", blocks: [joinLines(links)] });
};

/** セクションの中身を、種類ごとの関数で組み立てる */
const renderSectionBody = ({
  section,
  documents,
  defaults,
  cssValues,
}: {
  section: ReferenceSection;
  documents: DesignDocuments;
  defaults: SettingDefaults;
  cssValues: CssValues;
}): string => {
  switch (section.kind) {
    case "interface":
      return renderInterfaceSection({ section, documents });
    case "settings":
      return renderSettingsSection({ section, documents, defaults });
    case "css_variables":
      return renderCssVariableSection({ section, documents, cssValues });
    case "constraints":
      return renderConstraintSection({ section, documents });
    default:
      return section satisfies never;
  }
};

/** セクションの中身に、関連ページのリンクを続ける */
const renderSection = (
  options: Parameters<typeof renderSectionBody>[0],
): string =>
  joinBlocks([renderSectionBody(options), renderGuides(options.section)]);

/** 設計書の ID の頭から、参照に記載する種類 */
const DESIGN_KINDS = [
  ["IF-", "インターフェース定義"],
  ["CFG-", "設定"],
  ["DATA-", "データ"],
] as const;

/** 設計書の参照の `種類『名前』` */
const referenceName = ({
  source,
  documents,
}: {
  source: string;
  documents: DesignDocuments;
}): string => {
  const title = textOf(documents.get(source)?.["title"]);
  const kind =
    DESIGN_KINDS.find(([prefix]) => source.startsWith(prefix))?.[1] ?? "";
  return `${kind}『${title.replace(/^(?:設定|データ): /u, "")}』`;
};

/** 文の見出しの行を、見出しの文字と ID の組にして並べる（コードブロックの中は除く） */
const headingIds = ({
  markdown,
  used,
}: {
  markdown: string;
  used: Map<string, number>;
}): { text: string; id: string }[] =>
  [
    ...markdown
      .replace(/^```[\s\S]*?^```[^\n]*$/gmu, "")
      .matchAll(/^#{1,6} (.+)$/gmu),
  ].map(([, text = ""]) => ({
    text,
    id: slugify({ text: text.replaceAll("`", ""), used }),
  }));

/** 掲載した制約の項目から、リンク先を参照する表を作る */
const constraintUrls = ({
  section,
  headings,
  urlOf,
  sectionUrl,
}: {
  section: ReferenceSection;
  headings: readonly { text: string; id: string }[];
  urlOf: (id: string) => string;
  sectionUrl: string;
}): Map<string, string> => {
  if (section.kind === "constraints") {
    return new Map(section.items.map((item) => [item, sectionUrl]));
  }
  return section.kind === "interface"
    ? new Map(headings.slice(1).map(({ text, id }) => [text, urlOf(id)]))
    : new Map<string, string>();
};

/** 組み立てたセクションから、公開する先の並びを作る */
const collectLinks = ({
  page,
  rendered,
  documents,
}: {
  page: ReferencePage;
  rendered: readonly { section: ReferenceSection; markdown: string }[];
  documents: DesignDocuments;
}): ReferenceLink[] => {
  const urlOf = (id: string): string => `./${basename(page.path)}#${id}`;
  const used = new Map<string, number>();
  headingIds({ markdown: `# ${page.title}\n\n## 一覧`, used });
  return rendered.flatMap(({ section, markdown }) => {
    const headings = headingIds({ markdown, used });
    const sectionUrl = urlOf(headings[0]?.id ?? "");
    const shared = {
      page: page.path,
      url: sectionUrl,
    };
    const extra =
      section.kind === "settings"
        ? (section.constraints ?? []).map(({ source, items }) => ({
            ...shared,
            name: referenceName({ source, documents }),
            source,
            constraints: new Map(items.map((item) => [item, sectionUrl])),
          }))
        : [];
    const data = "data" in section ? (section.data ?? []) : [];
    return [
      ...data.map(({ heading, source }) => ({
        page: page.path,
        url: urlOf(headings.find(({ text }) => text === heading)?.id ?? ""),
        name: referenceName({ source, documents }),
        source,
        constraints: new Map<string, string>(),
      })),
      {
        ...shared,
        name: referenceName({ source: section.source, documents }),
        source: section.source,
        constraints: constraintUrls({ section, headings, urlOf, sectionUrl }),
      },
      ...extra,
    ];
  });
};

/** `sameAs` の見出しが同じページにあることを確認する */
const assertSameAs = (page: ReferencePage): void => {
  const headings = new Set(page.sections.map((section) => section.heading));
  for (const section of page.sections) {
    if (
      section.kind === "interface" &&
      section.sameAs !== undefined &&
      !headings.has(section.sameAs.heading)
    ) {
      throw new Error(
        `${section.heading}: ${section.sameAs.heading} が同じページにありません`,
      );
    }
  }
};

/** ページの定義と設計書から、ページごとの Markdown と、修正が要る箇所の一覧を返却する */
export const renderReferencePages = ({
  pages,
  unpublished,
  publicLinks,
  documents,
  defaults,
  cssValues,
}: {
  pages: readonly ReferencePage[];
  unpublished: UnpublishedSources;
  publicLinks: Readonly<Record<string, string>>;
  documents: DesignDocuments;
  defaults: SettingDefaults;
  cssValues: CssValues;
}): { pages: { path: string; content: string }[]; problems: string[] } => {
  const drafts = pages.map((page) => {
    assertSameAs(page);
    const rendered = page.sections.map((section) => ({
      section,
      markdown: renderSection({ section, documents, defaults, cssValues }),
    }));
    return { page, rendered };
  });
  const links: ReferenceLink[] = [
    ...drafts.flatMap(({ page, rendered }) =>
      collectLinks({ page, rendered, documents }),
    ),
    ...Object.entries(publicLinks).map(([name, url]) => ({
      name,
      source: undefined,
      page: "",
      url,
      constraints: new Map<string, string>(),
    })),
  ];
  const problems: string[] = [];
  const outputs = drafts.map(({ page, rendered }) => {
    const used = new Map<string, number>();
    headingIds({ markdown: `# ${page.title}\n\n## 一覧`, used });
    const rows: string[][] = [];
    const sections = rendered.map(({ section, markdown }) => {
      const [heading] = headingIds({ markdown, used });
      rows.push([
        `[${section.heading}](#${heading?.id ?? ""})`,
        section.label,
        section.summary,
      ]);
      const { text, rest } = linkDesignReferences({
        text: markdown,
        source: section.source,
        page: page.path,
        links,
      });
      problems.push(
        ...rest.map(
          (item) =>
            `${page.path}「${section.heading}」: ${item} が残っています`,
        ),
      );
      return text;
    });
    const content = joinBlocks([
      `${GENERATED_NOTICE}\n\n# ${page.title}`,
      page.lead,
      "## 一覧",
      renderTable({ headings: ["名前", page.labelHeading, "説明"], rows }),
      ...sections,
    ]);
    return { path: page.path, content: `${content}\n` };
  });
  return {
    pages: outputs,
    problems: [
      ...problems,
      ...findUncoveredSources({ pages, unpublished, documents }),
    ],
  };
};

/** リファレンスのページを書き出す。問題があれば書き込まずに 1 を返却する */
export const main = async ({
  root,
  pages,
  unpublished,
  write,
  writeError,
}: {
  root: string;
  pages: readonly ReferencePage[];
  unpublished: UnpublishedSources;
  write: (line: string) => void;
  writeError: (line: string) => void;
}): Promise<0 | 1> => {
  const documents = await loadDesignDocuments({ root });
  const names = pages
    .flatMap((page) => page.sections)
    .filter((section) => section.kind === "css_variables")
    .flatMap((section) =>
      recordsOf({ value: documents.get(section.source), key: "fields" }).map(
        (field) => textOf(field["key"]),
      ),
    );
  const [css, packetSource] = await Promise.all([
    readFile(join(root, "src", "index.css"), "utf8"),
    readFile(join(root, "src", "map", "packet.ts"), "utf8"),
  ]);
  const result = renderReferencePages({
    pages,
    unpublished,
    publicLinks: PUBLIC_DOCUMENT_LINKS,
    documents,
    defaults: await loadSettingDefaults({ root, documents }),
    cssValues: readCssValues({ css, packetSource, names }),
  });
  if (result.problems.length > 0) {
    for (const problem of result.problems) {
      writeError(problem);
    }
    return 1;
  }
  for (const { path, content } of result.pages) {
    await writeFile(join(root, path), content);
    write(path);
  }
  return 0;
};

if (import.meta.main) {
  process.exitCode = await main({
    root: join(import.meta.dirname, ".."),
    pages: REFERENCE_PAGES,
    unpublished: UNPUBLISHED_SOURCES,
    write: (line) => process.stdout.write(`${line}\n`),
    writeError: (line) => process.stderr.write(`${line}\n`),
  });
}
