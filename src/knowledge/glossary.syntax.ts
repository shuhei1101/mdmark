import type { StateCore, Token } from "markdown-it";
import type { MarkOptions } from "../render/mark-options.ts";
import { MARK_TOKEN, type Mark } from "../render/marks.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import {
  unclosedWarning,
  warningBlock,
} from "../shared/syntax-warning.syntax.ts";
import {
  envOf,
  featureOn,
  findClose,
  markOf,
  textOf,
} from "../shared/tokens.syntax.ts";
import { type MdmarkAlias, usableAliases } from "./aliases.ts";
import { meaningMarkdownOf } from "./meaning-markdown.ts";
import type { MdmarkGlossaryEntry } from "./references.ts";

/** 用語集の表の 1 行から読み込んだ用語と、その行の文書の中の行番号（1 から） */
export type GlossaryRow = {
  entry: MdmarkGlossaryEntry;
  line: number;
};

/** 別名・やめた言い方のセルを区切る文字（「、」と「,」。「・」は別名の中の文字として扱う） */
const ALIAS_SEPARATOR = /[、,]/;

/** 別名・やめた言い方のセルを区切り、前後の空白を落として空のものを除く */
const splitCell = (cell: string): string[] => {
  return cell
    .split(ALIAS_SEPARATOR)
    .map((word) => word.trim())
    .filter(Boolean);
};

/** 本文のセルの文字と、行内のトークン（空のセルは持たない） */
type ReadCell = { text: string; inline: Token | undefined };

/** 本文の行のセルと行番号 */
type ReadRow = { cells: ReadCell[]; line: number };

/** 表のトークンから読み込んだ、見出しのセルの文字と本文の行 */
type ReadTable = {
  columns: string[];
  rows: ReadRow[];
};

/** 表を読み進める途中の状態 */
type TableReader = {
  tables: ReadTable[];
  table: ReadTable | undefined;
  inHead: boolean;
  row: ReadRow | undefined;
};

/** 表・見出し・行の開閉のトークンを読む。開閉のトークンでなければ `false` */
const readStructure = ({
  reader,
  token,
}: {
  reader: TableReader;
  token: Token;
}): boolean => {
  switch (token.type) {
    case "table_open":
      reader.table = { columns: [], rows: [] };
      reader.tables.push(reader.table);
      return true;
    case "thead_open":
      reader.inHead = true;
      return true;
    case "thead_close":
      reader.inHead = false;
      return true;
    case "tr_open":
      if (!reader.inHead) {
        reader.row = { cells: [], line: (token.map?.[0] ?? 0) + 1 };
        reader.table?.rows.push(reader.row);
      }
      return true;
    default:
      return false;
  }
};

/** 見出しのセルの文字を列に、本文のセルの文字と行内のトークンを行に追加する */
const readCell = ({
  reader,
  token,
  inline,
}: {
  reader: TableReader;
  token: Token;
  inline: Token | undefined;
}): void => {
  if (token.type !== "th_open" && token.type !== "td_open") {
    return;
  }
  const text = inline ? textOf(inline).trim() : "";
  if (token.type === "th_open") {
    reader.table?.columns.push(text);
  } else {
    reader.row?.cells.push({ text, inline });
  }
};

/** トークンの並びの中の表を、見出しのセルの文字と本文の行（セルの文字・行内のトークンと行番号）に読み込む */
const readTables = (tokens: Token[]): ReadTable[] => {
  const reader: TableReader = {
    tables: [],
    table: undefined,
    inHead: false,
    row: undefined,
  };
  for (const [position, token] of tokens.entries()) {
    if (!readStructure({ reader, token })) {
      readCell({ reader, token, inline: tokens[position + 1] });
    }
  }
  return reader.tables;
};

/** 表に無い列名を指したときの記載の警告の本文 */
const unknownColumnMessage = ({
  argName,
  name,
  columns,
}: {
  argName: string;
  name: string;
  columns: string[];
}): string => {
  const list = columns.map((column) => `\`${column}\``).join("・");
  return `の \`${argName}.column\` の列 \`${name}\` が表にありません。表の列は ${list} です。列名を修正してください。この表からは用語を入れずに描いています。`;
};

/** 用語集の表の列を指す引数と、必須か */
const GLOSSARY_COLUMNS = [
  ["term", true],
  ["meaning", true],
  ["aliases", false],
  ["avoid", false],
] as const;

/** マーカーの設定が指す列名から、引数ごとの列の位置を読み込む。誤りがあれば最初の誤りを `problem` に返却する（必須の欠けは、マーカーの JSON Schema の記載の警告で通知してあるため空文字） */
const columnPositions = ({
  spec,
  columns,
}: {
  spec: MarkOptions;
  columns: string[];
}): { positions: Record<string, number> } | { problem: string } => {
  const positions: Record<string, number> = {};
  let problem: string | undefined;
  for (const [argName, required] of GLOSSARY_COLUMNS) {
    const arg = spec[argName];
    const name = isRecord(arg) ? arg["column"] : undefined;
    if (typeof name !== "string" || name === "") {
      if (required) {
        problem ??= "";
      }
      continue;
    }
    const position = columns.indexOf(name);
    if (position === -1) {
      problem ??= unknownColumnMessage({ argName, name, columns });
    } else {
      positions[argName] = position;
    }
  }
  return problem === undefined ? { positions } : { problem };
};

/** 表の本文の行から用語を読み込む。用語か意味が空の行は飛ばす */
const tableRows = ({
  table,
  positions,
  docId,
}: {
  table: ReadTable;
  positions: Record<string, number>;
  docId: string;
}): GlossaryRow[] => {
  const cellAt = ({
    cells,
    argName,
  }: {
    cells: ReadCell[];
    argName: string;
  }): ReadCell | undefined => cells[positions[argName] ?? -1];
  return table.rows.flatMap((row): GlossaryRow[] => {
    const textAt = (argName: string): string =>
      cellAt({ cells: row.cells, argName })?.text ?? "";
    const term = textAt("term");
    const meaning = textAt("meaning");
    if (term === "" || meaning === "") {
      return [];
    }
    const inline = cellAt({ cells: row.cells, argName: "meaning" })?.inline;
    const meaningMarkdown =
      inline === undefined ? undefined : meaningMarkdownOf({ inline, meaning });
    return [
      {
        entry: {
          term,
          aliases: splitCell(textAt("aliases")),
          meaning,
          ...(meaningMarkdown === undefined ? {} : { meaningMarkdown }),
          docId,
          avoid: splitCell(textAt("avoid")),
        },
        line: row.line,
      },
    ];
  });
};

/** 範囲の中のトークンの表から、用語・意味・別名・やめた言い方の列を読み込んで行ごとの用語を返却する。誤りがあれば表ごとに用語を入れず、最初の誤りを警告にする */
export const readGlossaryRows = ({
  options: spec,
  tokens,
  docId,
}: {
  options: MarkOptions;
  tokens: Token[];
  docId: string;
}): { rows: GlossaryRow[]; warning?: string } => {
  const rows: GlossaryRow[] = [];
  let warning: string | undefined;
  for (const table of readTables(tokens)) {
    const read = columnPositions({ spec, columns: table.columns });
    if ("problem" in read) {
      if (read.problem !== "") {
        warning ??= read.problem;
      }
      continue;
    }
    rows.push(...tableRows({ table, positions: read.positions, docId }));
  }
  return warning === undefined ? { rows } : { rows, warning };
};

/** 用語集の表を読み込んで用語を返却する。表に無い列名と必須の指定の欠けは、用語を返却せず記載の警告の本文を返却する */
export const readGlossaryTable = ({
  options,
  tokens,
  docId,
}: {
  /** マーカーの設定 */
  options: MarkOptions;
  /** 範囲の中のトークン */
  tokens: Token[];
  /** 表を持つ文書の `id`（索引を指定しないときは空文字） */
  docId: string;
}): { entries: MdmarkGlossaryEntry[]; warning?: string } => {
  const { rows, warning } = readGlossaryRows({ options, tokens, docId });
  const entries = rows.map((row) => row.entry);
  return warning === undefined ? { entries } : { entries, warning };
};

/** 範囲の中の表から用語を読み込んで `env.ownGlossary` に追加し、範囲の前に差し込む警告を返却する。表の中の単語には、下線を付けない */
const collectGlossary = ({
  state,
  range,
}: {
  state: StateCore;
  range: { token: Token; mark: Mark; tokens: Token[]; closed: boolean };
}): Token[] => {
  const env = envOf(state);
  const { token, mark, tokens, closed } = range;
  const { rows, warning } = readGlossaryRows({
    options: mark.options,
    tokens,
    docId: env.docId ?? "",
  });
  const out: Token[] = [];
  if (!closed) {
    out.push(
      warningBlock({ state, warning: unclosedWarning(mark), source: token }),
    );
  }
  if (warning !== undefined) {
    out.push(
      warningBlock({
        state,
        warning: { mark: mark.raw, message: warning },
        source: token,
      }),
    );
  }
  for (const row of rows) {
    env.ownGlossary.push(row.entry);
    env.glossaryLines?.push(row.line);
  }
  for (const inline of tokens) {
    for (const child of inline.children ?? []) {
      child.meta = { ...child.meta, mdmarkNoTerms: true };
    }
  }
  return out;
};

/** エイリアスの行から描く用語集の表の列 */
const ALIAS_TABLE_COLUMNS = [
  "用語",
  "別名",
  "使用しない言い方",
  "意味",
  "詳細",
];

/** `alias_row` と一緒に記載できない列の指定のキー */
const COLUMN_KEYS = ["term", "meaning", "aliases", "avoid"];

/** スキームで始まる URL か */
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** 表のセルに入れる文字にする（`|` と改行を打ち消す） */
const cellOf = (text: string): string => {
  return text.replaceAll("|", "\\|").replaceAll(/\r?\n/g, " ");
};

/** 設定ファイルのフォルダからの相対パス `to` を、文書 `from` のフォルダからの相対パスにする */
const relativeFrom = ({ from, to }: { from: string; to: string }): string => {
  const fromParts = from.split("/").slice(0, -1);
  const toParts = to.split("/");
  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }
  return [
    ...fromParts.slice(common).map(() => ".."),
    ...toParts.slice(common),
  ].join("/");
};

/** 詳細のページのリンク先を、描く文書からのリンク先にする */
const detailHref = ({
  href,
  path,
}: {
  href: string;
  path: string | undefined;
}): string => {
  if (path === undefined || SCHEME.test(href) || href.startsWith("#")) {
    return href;
  }
  const hash = href.indexOf("#");
  const target = hash === -1 ? href : href.slice(0, hash);
  const anchor = hash === -1 ? "" : href.slice(hash);
  return `${relativeFrom({ from: path, to: target })}${anchor}`;
};

/** エイリアス 1 件を表の 1 行の Markdown にする */
const aliasRowLine = ({
  alias,
  path,
}: {
  alias: MdmarkAlias;
  path: string | undefined;
}): string => {
  const details = (alias.details ?? [])
    .map(
      ({ title, href }) =>
        `[${cellOf(title).replaceAll(/[[\]]/g, "\\$&")}](<${detailHref({ href, path }).replaceAll(">", "%3E")}>)`,
    )
    .join("・");
  const cells = [
    cellOf(alias.name),
    cellOf(alias.aliases.join("、")),
    cellOf((alias.avoid ?? []).join("、")),
    cellOf(alias.description ?? ""),
    details,
  ];
  return `| ${cells.join(" | ")} |`;
};

/** 同じ位置・行に置く、表のマーカーの開きと閉じのトークン */
const tableMarkTokens = ({
  state,
  source,
}: {
  state: StateCore;
  source: Token;
}): [Token, Token] => {
  const make = (closing: boolean): Token => {
    const token = new state.Token(MARK_TOKEN, "", 0);
    token.block = true;
    token.level = source.level;
    token.map = source.map;
    const raw = closing
      ? "<!-- /table -->"
      : '<!-- table: {"kind": "data"} -->';
    const mark: Mark = {
      name: "table",
      options: closing ? {} : { kind: "data" },
      source: closing ? "none" : "json",
      problems: [],
      unknownKeys: [],
      raw,
      closing,
    };
    token.meta = mark;
    return token;
  };
  return [make(false), make(true)];
};

/** `env.aliases` のうち `alias_type` が `term` で `row` が `alias_row` のエイリアスから、用語・別名・使用しない言い方・意味・詳細の列の表のトークンと記載の警告を作る */
export const aliasGlossaryTokens = ({
  options: spec,
  state,
}: {
  /** マーカーの設定 */
  options: MarkOptions;
  /** マーカーの文字 */
  mark: string;
  /** markdown-it のコアの状態 */
  state: StateCore;
}): { tokens: Token[]; warning?: string } => {
  const env = envOf(state);
  const row = String(spec["alias_row"]);
  const mixed = COLUMN_KEYS.filter((key) => Object.hasOwn(spec, key));
  const aliases = usableAliases(env.aliases ?? []).filter(
    (alias) => alias.alias_type === "term" && alias.row === row,
  );
  if (aliases.length === 0) {
    return {
      tokens: [],
      warning: `の \`alias_row\` の行 \`${row}\` から作った用語がありません。設定の \`aliases\` に \`alias_type\` が \`term\` の行 \`${row}\` を記載するか、\`alias_row\` を行の \`id\` に修正してください。用語集の表を描いていません。`,
    };
  }
  const markdown = [
    `| ${ALIAS_TABLE_COLUMNS.join(" | ")} |`,
    `| ${ALIAS_TABLE_COLUMNS.map(() => "---").join(" | ")} |`,
    ...aliases.map((alias) => aliasRowLine({ alias, path: env.path })),
    "",
  ].join("\n");
  const parsed: Token[] = [];
  state.md.block.parse(markdown, state.md, state.env, parsed);
  for (const token of parsed) {
    if (token.type === "inline") {
      token.children = [];
      state.md.inline.parse(token.content, state.md, state.env, token.children);
      for (const child of token.children) {
        child.meta = { ...child.meta, mdmarkNoTerms: true };
      }
    }
  }
  const tokens = parsed;
  const keys = mixed.map((key) => `\`${key}\``).join("・");
  return mixed.length === 0
    ? { tokens }
    : {
        tokens,
        warning: `は \`alias_row\` と ${keys} を一緒に記載しています。\`alias_row\` を使用するときは ${keys} を削除してください。\`alias_row\` の行の用語で表を描いています。`,
      };
};

/** `alias_row` のマーカーのトークンを、表のマーカーで囲んだ表のトークンと記載の警告に置き換える */
const aliasGlossary = ({
  state,
  token,
  mark,
}: {
  state: StateCore;
  token: Token;
  mark: Mark;
}): Token[] => {
  const { tokens, warning } = aliasGlossaryTokens({
    options: mark.options,
    mark: mark.raw,
    state,
  });
  for (const item of tokens) {
    item.map = token.map;
    item.level += token.level;
  }
  const out: Token[] = [];
  if (warning !== undefined) {
    out.push(
      warningBlock({
        state,
        warning: { mark: mark.raw, message: warning },
        source: token,
      }),
    );
  }
  if (tokens.length > 0) {
    const [open, close] = tableMarkTokens({ state, source: token });
    out.push(open, ...tokens, close);
  }
  return out;
};

/** `glossary` のマーカーの範囲を取り除き、中の表を普通の表として残し、読み込んだ用語を `env.ownGlossary` に追加する（行番号は `env.glossaryLines` に同じ並びで追加する） */
export const glossaryRule = (state: StateCore): void => {
  const enabled = featureOn({ state, name: "glossary" });
  const tokens = state.tokens;
  const out: Token[] = [];
  for (let position = 0; position < tokens.length; position++) {
    const token = tokens[position];
    const mark = markOf(token);
    if (!token || mark?.name !== "glossary") {
      if (token) {
        out.push(token);
      }
      continue;
    }
    if (mark.closing) {
      continue;
    }
    if (Object.hasOwn(mark.options, "alias_row")) {
      out.push(...aliasGlossary({ state, token, mark }));
      continue;
    }
    const close = findClose({ tokens, openIndex: position, name: "glossary" });
    const end = close === -1 ? tokens.length : close;
    const range = tokens.slice(position + 1, end);
    if (enabled) {
      out.push(
        ...collectGlossary({
          state,
          range: {
            token,
            mark,
            tokens: range,
            closed: close !== -1,
          },
        }),
      );
    }
    out.push(...range);
    position = end;
  }
  state.tokens = out;
};
