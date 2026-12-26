import type { Token } from "markdown-it";
import MarkdownIt from "markdown-it";
import {
  readCodeSpec,
  splitInfoString,
} from "../code-block/code-block.syntax.ts";
import { DEFAULT_DETAILS_TITLE } from "../layout/details.syntax.ts";
import { type MarkOptions, readMarkArgs } from "../render/mark-options.ts";
import { isRecord, oneOf } from "../shared/narrow.logic.ts";
import { parseCsv } from "../table/csv.syntax.ts";
import {
  countTreeLines,
  isPlainTreeLanguage,
  PLAIN_TREE_MIN_LINES,
  parseTree,
  type TreeNode,
} from "../tree/tree.syntax.ts";
import type { StyleSettings } from "./settings.ts";

/** 引用の 1 行目の `[!種類]` として扱う値 */
export const CALLOUT_TYPES = [
  "NOTE",
  "TIP",
  "IMPORTANT",
  "WARNING",
  "CAUTION",
] as const;

/** 行末の `[!code …]` として扱う値 */
export const CODE_LINE_MARKS = [
  "++",
  "--",
  "highlight",
  "focus",
  "error",
  "warning",
] as const;

/** コードの行の印 */
export type CodeLineMark = (typeof CODE_LINE_MARKS)[number];

/** 表の種類 */
export type TableKind = "default" | "data" | "plain";

/** `stack` のブロックにする範囲のマーカーの名前 */
export const STACK_MARKERS = [
  "tabs",
  "columns",
  "cards",
  "wide",
  "view",
  "compare",
] as const;

/** 縦に並べる範囲の種類 */
export type StackKind = (typeof STACK_MARKERS)[number];

/** 返答のブロック 1 つ。`line` は返答の本文の頭からの、ブロックの先頭の行（1 から。注意書きの中のブロックも返答の本文の頭から数える） */
export type ReplyBlock = {
  kind:
    | "table"
    | "callout"
    | "heading"
    | "code"
    | "fold"
    | "steps"
    | "tree"
    | "stack"
    | "markdown";
  line: number;
  table?: {
    kind: TableKind;
    header: string[];
    rows: string[][];
    align: ("left" | "center" | "right")[];
    /** 直前の `fig` のマーカーの通し番号 */
    figure?: number;
    /** 直後の `row-detail` の範囲（`row` は見出しの行を除いて 0 から数えた行） */
    details?: { row: number; body: ReplyBlock[] }[];
  };
  callout?: {
    type: string;
    title?: string;
    closed: boolean;
    body: ReplyBlock[];
  };
  heading?: { level: 1 | 2 | 3 | 4 | 5 | 6; text: string };
  code?: {
    lang: string;
    title?: string;
    lineNumbers: boolean;
    lines: { text: string; mark?: CodeLineMark }[];
  };
  fold?: { title: string; index: number; body: ReplyBlock[] };
  /** 項目ごとの中身のブロック */
  steps?: { items: ReplyBlock[][] };
  /** 行ごとの罫線・名前・`#` を除いた注釈 */
  tree?: { lines: { rule: string; name: string; note?: string }[] };
  /** 区切りごとの中身。`title` はタブ名（タブだけ） */
  stack?: {
    kind: StackKind;
    sections: { title?: string; body: ReplyBlock[] }[];
  };
  markdown?: string;
  /** `markdown` の行ごとの、各文字の返答の本文の行での位置（行内のマーカーと注意書きの `> ` を除いた分のずれを戻す） */
  columns?: number[][];
};

/** 部品ごとのオン・オフ */
type Parts = StyleSettings["parts"];

/** 単独の行のマーカー */
type Marker = { name: string; args: string };

/** トークンの最上位の塊（開きから閉じまで、または 1 つのトークン） */
type Chunk = { tokens: Token[]; start: number; end: number };

/** 開いている範囲（details の範囲・`section` の JSON の `open` が `false` の見出しのセクション・行の詳細・縦に並べる範囲） */
type Frame = {
  kind: "details" | "section" | "row-detail" | "stack";
  title: string;
  level: number;
  index: number;
  line: number;
  body: ReplyBlock[];
  /** `row-detail` の `at` */
  at?: number;
  /** `row-detail` を付ける直前の表のブロック */
  table?: ReplyBlock;
  /** 縦に並べる範囲の種類 */
  stack?: StackKind;
  /** 段組みの `column` のマーカーの位置（`body` のブロックの数） */
  cuts?: number[];
};

/** 図と表の番号の数え方（返答の本文の頭から通しで数える） */
type Figures = { count: number; ids: Map<string, number> };

/** 分けている途中の状態 */
type State = {
  lines: string[];
  /** 本文の 1 行目の、返答の本文の頭からの行のずれ */
  lineBase: number;
  /** 行ごとの、返答の本文の行の頭から除いた文字数 */
  prefixes: number[];
  parts: Parts;
  out: ReplyBlock[];
  frames: Frame[];
  foldCount: { value: number };
  figures: Figures;
  pendingTable?: TableKind | undefined;
  /** 直前の `fig` のマーカーの `id`（`parts.figure` が真のとき） */
  pendingFigure?: string | undefined;
  /** `steps` の範囲の中で、最初の番号付きリストを待っている */
  inSteps?: boolean | undefined;
  /** 直前の `code` のマーカーの JSON の引数（今の書き方と JSON として読めない引数は空のオブジェクト） */
  pendingCode?: MarkOptions | undefined;
};

const MD = new MarkdownIt({ html: true });

const MARKER_LINE = /^<!--\s*(\/?[\w-]+)\s*(?::\s*([\s\S]*?))?\s*-->$/;

const INLINE_MARKER = /[ \t]*<!--.*?-->[ \t]*/g;

const CALLOUT_HEAD = /^\s*>\s*\[!(\w+)\]([-+]?)\s*(.*)$/;

const CODE_MARK =
  /\s*(?:\/\/|#|--|;|<!--|\/\*)?\s*\[!code (\+\+|--|highlight|focus|error|warning)\]\s*(?:-->|\*\/)?\s*$/;

/** 行内のマーカーを除き、前後の文字を 1 つの空白でつなぐ */
const stripInlineMarkers = (line: string): string =>
  line
    .replace(
      INLINE_MARKER,
      (...[, offset]: [_match: string, offset: number]) =>
        offset === 0 ? "" : " ",
    )
    .trimEnd();

/** 文字列と、各文字の元の行での位置 */
type MappedLine = { text: string; columns: number[] };

/** `stripInlineMarkers` と同じく行内のマーカーを除き、残した文字ごとに元の行での位置を添える */
const stripWithColumns = ({
  line,
  shift,
}: {
  line: string;
  shift: number;
}): MappedLine => {
  let text = "";
  const columns: number[] = [];
  let from = 0;
  const keep = (end: number) => {
    for (let at = from; at < end; at += 1) {
      text += line.charAt(at);
      columns.push(at + shift);
    }
  };
  for (const match of line.matchAll(INLINE_MARKER)) {
    keep(match.index);
    if (match.index !== 0) {
      text += " ";
      columns.push(match.index + shift);
    }
    from = match.index + match[0].length;
  }
  keep(line.length);
  const end = text.trimEnd().length;
  return { text: text.slice(0, end), columns: columns.slice(0, end) };
};

/** 行が単独の行のマーカーだけなら、名前と引数を返却する */
const readMarker = (text: string): Marker | undefined => {
  const match = MARKER_LINE.exec(text.trim());
  return match?.[1] === undefined
    ? undefined
    : { name: match[1], args: (match[2] ?? "").trim() };
};

/** トークンの並びを最上位の塊に分ける */
const chunksOf = (tokens: Token[]): Chunk[] => {
  const chunks: Chunk[] = [];
  let current: Token[] = [];
  let depth = 0;
  for (const token of tokens) {
    current.push(token);
    depth += token.nesting;
    if (depth === 0) {
      const first = current[0];
      const map = first?.map ?? current.find((item) => item.map)?.map;
      chunks.push({
        tokens: current,
        start: map?.[0] ?? 0,
        end: map?.[1] ?? 0,
      });
      current = [];
    }
  }
  return chunks;
};

/** ブロックを今開いている範囲か、最上位に追加する */
const push = ({ state, block }: { state: State; block: ReplyBlock }): void => {
  const frame = state.frames.at(-1);
  (frame === undefined ? state.out : frame.body).push(block);
};

/** 今開いている範囲か最上位の、ブロックの並び */
const currentList = (state: State): ReplyBlock[] =>
  state.frames.at(-1)?.body ?? state.out;

/** 行の詳細を直前の表に付ける。付けられなければ中身をその位置に並べる */
const closeRowDetail = ({
  state,
  frame,
}: {
  state: State;
  frame: Frame;
}): void => {
  const table = frame.table?.table;
  const at = frame.at;
  if (
    table !== undefined &&
    at !== undefined &&
    Number.isInteger(at) &&
    at >= 1 &&
    at <= table.rows.length
  ) {
    table.details = [
      ...(table.details ?? []),
      { row: at - 1, body: frame.body },
    ];
    return;
  }
  for (const block of frame.body) {
    push({ state, block });
  }
};

/** タブと 2 つの文を比べる範囲を、範囲の中で最初に出る見出しの階層で区切る */
const tabSections = (
  body: ReplyBlock[],
): { title?: string; body: ReplyBlock[] }[] => {
  const level = body.find((block) => block.kind === "heading")?.heading?.level;
  const sections: { title?: string; body: ReplyBlock[] }[] = [{ body: [] }];
  for (const block of body) {
    if (block.heading !== undefined && block.heading.level === level) {
      sections.push({ title: block.heading.text, body: [] });
    } else {
      sections.at(-1)?.body.push(block);
    }
  }
  return sections.filter(
    (section) => section.title !== undefined || section.body.length > 0,
  );
};

/** 段組みの範囲を、`column` のマーカーの位置で区切る */
const columnSections = ({
  body,
  cuts,
}: {
  body: ReplyBlock[];
  cuts: number[];
}): { body: ReplyBlock[] }[] =>
  [0, ...cuts].map((...[from, index]) => ({
    body: body.slice(from, cuts[index] ?? body.length),
  }));

/** カードの箇条書きの 1 項目を `タイトル — 説明` にする */
const cardLine = (item: string): string => {
  const text = item.replace(/`icon:[^`]*`\s*/g, "").trim();
  const link = /\[([^\]]*)\]\([^)]*\)/.exec(text);
  if (link === null) {
    return text;
  }
  const description =
    `${text.slice(0, link.index)} ${text.slice(link.index + link[0].length)}`
      .replace(/\s+/g, " ")
      .trim();
  const title = link[1] ?? "";
  return description === "" ? title : `${title} — ${description}`;
};

/** カードの範囲の箇条書きを、項目ごとに `- タイトル — 説明` の箇条書きにする */
const cardBlock = (block: ReplyBlock): ReplyBlock => {
  if (block.kind !== "markdown" || block.markdown === undefined) {
    return block;
  }
  const items: string[] = [];
  for (const line of block.markdown.split("\n")) {
    const head = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (head !== null) {
      items.push(head[1] ?? "");
    } else if (items.length > 0) {
      items[items.length - 1] = `${String(items.at(-1))} ${line.trim()}`;
    }
  }
  if (items.length === 0) {
    return block;
  }
  return {
    kind: "markdown",
    line: block.line,
    markdown: items.map((item) => `- ${cardLine(item)}`).join("\n"),
  };
};

/** 縦に並べる範囲を、区切りごとのブロックの並びを持つ `stack` にする */
const closeStack = ({ state, frame }: { state: State; frame: Frame }): void => {
  const kind = frame.stack ?? "wide";
  const sections =
    kind === "tabs" || kind === "compare"
      ? tabSections(frame.body)
      : kind === "columns"
        ? columnSections({ body: frame.body, cuts: frame.cuts ?? [] })
        : [{ body: kind === "cards" ? frame.body.map(cardBlock) : frame.body }];
  push({
    state,
    block: {
      kind: "stack",
      line: frame.body[0]?.line ?? 0,
      stack: { kind, sections },
    },
  });
};

/** 開いている範囲を閉じる */
const closeFrame = (state: State): void => {
  const frame = state.frames.pop();
  if (frame === undefined) {
    return;
  }
  if (frame.kind === "row-detail") {
    closeRowDetail({ state, frame });
    return;
  }
  if (frame.kind === "stack") {
    closeStack({ state, frame });
    return;
  }
  push({
    state,
    block: {
      kind: "fold",
      line: frame.line,
      fold: { title: frame.title, index: frame.index, body: frame.body },
    },
  });
};

/** 塊の先頭の、返答の本文の頭からの行 */
const lineOf = ({ state, chunk }: { state: State; chunk: Chunk }): number =>
  state.lineBase + chunk.start + 1;

/** 塊の元の行を、行内のマーカーと前後の空の行・空白を除き、各文字の返答の本文の行での位置を添えて返却する */
const rawOf = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): { line: number; lines: MappedLine[] } => {
  const lines = state.lines
    .slice(chunk.start, chunk.end)
    .map((...[line, offset]) =>
      stripWithColumns({
        line,
        shift: state.prefixes[chunk.start + offset] ?? 0,
      }),
    );
  let line = lineOf({ state, chunk });
  while (lines[0] !== undefined && lines[0].text.trim() === "") {
    lines.shift();
    line += 1;
  }
  while (lines.at(-1) !== undefined && lines.at(-1)?.text.trim() === "") {
    lines.pop();
  }
  const first = lines[0];
  if (first !== undefined) {
    const lead = first.text.length - first.text.trimStart().length;
    lines[0] = {
      text: first.text.slice(lead),
      columns: first.columns.slice(lead),
    };
  }
  return { line, lines };
};

/** `markdown` のブロックを追加する（空なら追加しない） */
const pushMarkdown = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  const { line, lines } = rawOf({ state, chunk });
  if (lines.length === 0) {
    return;
  }
  push({
    state,
    block: {
      kind: "markdown",
      line,
      markdown: lines.map((item) => item.text).join("\n"),
      columns: lines.map((item) => item.columns),
    },
  });
};

/** `table` のマーカーの JSON の引数から種類を読む。読めなければ既定 */
const tableKindOf = (args: string): TableKind => {
  try {
    const parsed: unknown = JSON.parse(args);
    const kind = isRecord(parsed) ? parsed["kind"] : undefined;
    return kind === "data" || kind === "plain" ? kind : "default";
  } catch {
    return "default";
  }
};

/** マーカーの引数が JSON のオブジェクトならその値。今の書き方と JSON として読めない引数は `undefined` */
const jsonArgsOf = (args: string): MarkOptions | undefined => {
  const read = readMarkArgs(args);
  return read.kind === "json" ? read.options : undefined;
};

/** マーカーの JSON の引数のキーの値。読めなければ返却しない */
const argOf = ({ args, key }: { args: string; key: string }): unknown => {
  try {
    const value: unknown = JSON.parse(args);
    return isRecord(value) ? value[key] : undefined;
  } catch {
    return undefined;
  }
};

/** 新しい範囲を開く */
const openFrame = ({
  state,
  frame,
}: {
  state: State;
  frame: Partial<Frame> & Pick<Frame, "kind">;
}) =>
  state.frames.push({
    title: "",
    level: 0,
    index: -1,
    line: 0,
    body: [],
    ...frame,
  });

/** 単独の行のマーカー 1 つを読み込む処理 */
type MarkerHandler = (args: { state: State; marker: Marker }) => void;

/** 今開いている範囲が `kind` なら閉じる */
const closeIfTop =
  ({
    kind,
    stack,
  }: {
    kind: Frame["kind"];
    stack?: StackKind;
  }): MarkerHandler =>
  ({ state }) => {
    const top = state.frames.at(-1);
    if (top?.kind === kind && (stack === undefined || top.stack === stack)) {
      closeFrame(state);
    }
  };

/** 縦に並べる範囲の開きと閉じのマーカーの処理 */
const stackHandlers = STACK_MARKERS.flatMap(
  (name): [string, MarkerHandler][] => [
    [
      name,
      ({ state }) => {
        if (state.parts.stack) {
          openFrame({ state, frame: { kind: "stack", stack: name, cuts: [] } });
        }
      },
    ],
    [`/${name}`, closeIfTop({ kind: "stack", stack: name })],
  ],
);

/** マーカーの名前ごとの処理。無い名前のマーカーは無視する */
const MARKER_HANDLERS = new Map<string, MarkerHandler>([
  [
    "table",
    ({ state, marker }) => {
      state.pendingTable = tableKindOf(marker.args);
    },
  ],
  [
    "code",
    ({ state, marker }) => {
      state.pendingCode = jsonArgsOf(marker.args) ?? {};
    },
  ],
  [
    "details",
    ({ state, marker }) => {
      if (state.parts.fold) {
        const title = jsonArgsOf(marker.args)?.["title"];
        openFrame({
          state,
          frame: {
            kind: "details",
            title:
              typeof title === "string" && title !== ""
                ? title
                : DEFAULT_DETAILS_TITLE,
            index: state.foldCount.value++,
          },
        });
      }
    },
  ],
  ["/details", closeIfTop({ kind: "details" })],
  [
    "section",
    ({ state, marker }) => {
      if (state.parts.fold) {
        openSection({ state, args: marker.args });
      }
    },
  ],
  [
    "fig",
    ({ state, marker }) => {
      if (state.parts.figure) {
        const id = argOf({ args: marker.args, key: "id" });
        state.pendingFigure = typeof id === "string" ? id : "";
      }
    },
  ],
  [
    "row-detail",
    ({ state, marker }) => {
      const last = currentList(state).at(-1);
      const at = argOf({ args: marker.args, key: "at" });
      openFrame({
        state,
        frame: {
          kind: "row-detail",
          ...(typeof at === "number" ? { at } : {}),
          ...(state.parts.row_detail && last?.kind === "table"
            ? { table: last }
            : {}),
        },
      });
    },
  ],
  ["/row-detail", closeIfTop({ kind: "row-detail" })],
  [
    "steps",
    ({ state }) => {
      state.inSteps = state.parts.steps;
    },
  ],
  [
    "/steps",
    ({ state }) => {
      state.inSteps = false;
    },
  ],
  [
    "column",
    ({ state }) => {
      const top = state.frames.at(-1);
      if (top?.stack === "columns") {
        top.cuts?.push(top.body.length);
      }
    },
  ],
  ...stackHandlers,
]);

/** 単独の行のマーカーを、次のブロックの属性・開いている範囲にする */
const applyMarker = ({
  state,
  marker,
}: {
  state: State;
  marker: Marker;
}): void => {
  MARKER_HANDLERS.get(marker.name)?.({ state, marker });
};

/** JSON の `open` が `false` の `section` のマーカーの直前の見出しから、閉じたセクションを開く */
const openSection = ({ state, args }: { state: State; args: string }): void => {
  const closed = jsonArgsOf(args)?.["open"] === false;
  const list = currentList(state);
  const heading = list.at(-1);
  if (!closed || heading?.kind !== "heading" || heading.heading === undefined) {
    return;
  }
  list.pop();
  state.frames.push({
    kind: "section",
    title: heading.heading.text,
    level: heading.heading.level,
    index: state.foldCount.value++,
    line: heading.line,
    body: [],
  });
};

/** 見出しの前に、同じか上の階層の見出しで終わるセクションを閉じる */
const closeSections = ({
  state,
  level,
}: {
  state: State;
  level: number;
}): void => {
  for (
    let frame = state.frames.at(-1);
    frame?.kind === "section" && frame.level >= level;
    frame = state.frames.at(-1)
  ) {
    closeFrame(state);
  }
};

/** html_block の塊を、マーカーか markdown として扱う */
const handleHtml = ({ state, chunk }: { state: State; chunk: Chunk }): void => {
  const text = chunk.tokens[0]?.content ?? "";
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  const markers = lines.map(readMarker);
  if (markers.every((marker) => marker !== undefined)) {
    for (const marker of markers) {
      applyMarker({ state, marker: marker satisfies Marker });
    }
    return;
  }
  pushMarkdown({ state, chunk });
};

/** 見出しの階層 */
const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;

/** 見出しの開きのトークンの `h1`〜`h6` の階層（読めなければ 6） */
const headingLevelOf = (
  token: Token | undefined,
): (typeof HEADING_LEVELS)[number] => {
  const level = Number(token?.tag.slice(1));
  return oneOf(HEADING_LEVELS)(level) ? level : 6;
};

/** 見出しの塊 */
const handleHeading = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  const level = headingLevelOf(chunk.tokens[0]);
  closeSections({ state, level });
  if (!state.parts.heading) {
    pushMarkdown({ state, chunk });
    return;
  }
  const text = stripInlineMarkers(chunk.tokens[1]?.content ?? "").trim();
  push({
    state,
    block: {
      kind: "heading",
      line: lineOf({ state, chunk }),
      heading: { level, text },
    },
  });
};

/** 見出しのセルの `style` から文字揃え */
const alignOf = (token: Token): "left" | "center" | "right" => {
  const style = String(token.attrGet("style") ?? "");
  if (style.includes("center")) {
    return "center";
  }
  return style.includes("right") ? "right" : "left";
};

/** 表のトークンから、行ごとのセルの文字と見出しの文字揃えを読み込む */
const readTable = (tokens: Token[]) => {
  const rows: string[][] = [];
  const align: ("left" | "center" | "right")[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type === "tr_open") {
      rows.push([]);
    } else if (token.type === "th_open" || token.type === "td_open") {
      const cell = stripInlineMarkers(tokens[index + 1]?.content ?? "").trim();
      rows.at(-1)?.push(cell);
    }
    if (token.type === "th_open") {
      align.push(alignOf(token));
    }
  }
  return { rows, align };
};

/** 表の塊 */
const handleTable = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  const kind = state.pendingTable ?? "default";
  state.pendingTable = undefined;
  if (!state.parts.table) {
    pushMarkdown({ state, chunk });
    return;
  }
  const { rows, align } = readTable(chunk.tokens);
  const [header = [], ...body] = rows;
  const id = state.pendingFigure;
  state.pendingFigure = undefined;
  let figure: number | undefined;
  if (id !== undefined) {
    state.figures.count += 1;
    figure = state.figures.count;
    if (id !== "") {
      state.figures.ids.set(id, figure);
    }
  }
  push({
    state,
    block: {
      kind: "table",
      line: lineOf({ state, chunk }),
      table: {
        kind,
        header,
        rows: body,
        align,
        ...(figure === undefined ? {} : { figure }),
      },
    },
  });
};

/** ツリーの 1 階層分の字下げ（`│   `・`|   ` か空白 4 つ） */
const TREE_INDENTS = ["│   ", "|   ", "    "];

/** ツリーの罫線の項目の頭（`├── `・`└── `・`|-- `・`` `-- ``） */
const TREE_CONNECTORS = ["├── ", "└── ", "|-- ", "`-- "];

/** 字下げの後ろに罫線が無い行があれば真 */
const hasBareIndent = (source: string): boolean =>
  source
    .split("\n")
    .filter((line) => line.trim() !== "")
    .some((line) => {
      let at = 0;
      while (TREE_INDENTS.some((unit) => line.startsWith(unit, at))) {
        at += 4;
      }
      return (
        at > 0 &&
        !TREE_CONNECTORS.some((connector) => line.startsWith(connector, at))
      );
    });

/** 入れ子の項目を行の順にたどり、罫線を階層と兄弟の有無から作り直す */
const treeLines = ({
  nodes,
  prefix,
  depth,
}: {
  nodes: TreeNode[];
  prefix: string;
  depth: number;
}): { rule: string; name: string; note?: string }[] =>
  nodes.flatMap((...[node, index]) => {
    const last = index === nodes.length - 1;
    const rule = depth === 0 ? "" : `${prefix}${last ? "└── " : "├── "}`;
    const childPrefix = depth === 0 ? "" : `${prefix}${last ? "    " : "│   "}`;
    return [
      {
        rule,
        name: node.name,
        ...(node.note === undefined ? {} : { note: node.note }),
      },
      ...treeLines({
        nodes: node.children ?? [],
        prefix: childPrefix,
        depth: depth + 1,
      }),
    ];
  });

/** 言語 `tree` のコードブロックを `tree` のブロックにする。罫線を解釈できなければ返却しない */
const treeBlockOf = ({
  source,
  line,
}: {
  source: string;
  line: number;
}): ReplyBlock | undefined => {
  if (hasBareIndent(source)) {
    return undefined;
  }
  const result = parseTree({ source, renderNote: (note) => note });
  if (!("nodes" in result)) {
    return undefined;
  }
  return {
    kind: "tree",
    line,
    tree: { lines: treeLines({ nodes: result.nodes, prefix: "", depth: 0 }) },
  };
};

/** 言語 `csv` のコードブロックを、1 行目を見出しにした表にする */
const csvBlockOf = ({
  source,
  line,
}: {
  source: string;
  line: number;
}): ReplyBlock => {
  const [header = [], ...rows] = parseCsv(source);
  return {
    kind: "table",
    line,
    table: {
      kind: "default",
      header,
      rows,
      align: header.map(() => "left" as const),
    },
  };
};

/** 言語 `tree`・`csv` のコードブロックを、ファイルツリーと表のブロックにする。どちらにもしなければ返却しない */
const partBlockOf = ({
  parts,
  lang,
  source,
  line,
  plainTree,
}: {
  parts: Parts;
  lang: string;
  source: string;
  line: number;
  plainTree: boolean;
}): ReplyBlock | undefined => {
  if (lang === "tree" && parts.tree) {
    return treeBlockOf({ source, line });
  }
  const tree = isPlainTree({ parts, lang, source, plainTree })
    ? treeBlockOf({ source, line })
    : undefined;
  if (tree) return tree;
  return lang === "csv" && parts.stack
    ? csvBlockOf({ source, line })
    : undefined;
};

/** 言語なしか文字のみの言語で、罫線の行を持つコードブロックは、ファイルツリーにする */
const isPlainTree = ({
  plainTree,
  parts,
  lang,
  source,
}: {
  parts: Parts;
  lang: string;
  source: string;
  plainTree: boolean;
}): boolean =>
  plainTree &&
  parts.tree &&
  parts.code &&
  isPlainTreeLanguage(splitInfoString(lang).language) &&
  countTreeLines(source) >= PLAIN_TREE_MIN_LINES;

/** コードブロックの塊 */
const handleFence = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  const pending = state.pendingCode;
  state.pendingCode = undefined;
  const token = chunk.tokens[0];
  const lang = (token?.info ?? "").trim().split(/\s+/)[0] ?? "";
  const source = (token?.content ?? "").replace(/\n$/, "");
  const spec = readCodeSpec({
    options: pending ?? {},
    lineCount: source.split("\n").length,
  });
  const part = partBlockOf({
    parts: state.parts,
    lang,
    source,
    line: lineOf({ state, chunk }),
    plainTree: spec.treeWarning,
  });
  if (part !== undefined) {
    push({ state, block: part });
    return;
  }
  if (!state.parts.code) {
    pushMarkdown({ state, chunk });
    return;
  }
  const lines = source.split("\n").map((...[text, index]) => {
    const match = CODE_MARK.exec(text);
    const found = match?.[1];
    const mark = oneOf(CODE_LINE_MARKS)(found) ? found : undefined;
    const line = { text: match === null ? text : text.slice(0, match.index) };
    if (mark !== undefined) {
      return { ...line, mark };
    }
    return spec.highlights.has(index + 1)
      ? { ...line, mark: "highlight" as const }
      : line;
  });
  push({
    state,
    block: {
      kind: "code",
      line: lineOf({ state, chunk }),
      code: {
        lang,
        ...(spec.title === "" ? {} : { title: spec.title }),
        lineNumbers: spec.lineNumbers,
        lines,
      },
    },
  });
};

/** 引用の 1 行目が `[!種類]` の注意書きなら、種類・閉じるか・タイトルを返却する */
const calloutHeadOf = ({
  line,
  parts,
}: {
  line: string;
  parts: Parts;
}): { type: string; closed: boolean; title: string } | undefined => {
  const [, rawType = "", sign = "", rawTitle = ""] =
    CALLOUT_HEAD.exec(line) ?? [];
  const type = rawType.toUpperCase();
  if (!parts.callout || !oneOf(CALLOUT_TYPES)(type)) {
    return undefined;
  }
  return { type, closed: sign === "-" && parts.fold, title: rawTitle.trim() };
};

/** 引用の塊。1 行目が `[!種類]` なら注意書きにする */
const handleQuote = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  const lines = state.lines.slice(chunk.start, chunk.end);
  const head = calloutHeadOf({ line: lines[0] ?? "", parts: state.parts });
  if (head === undefined) {
    pushMarkdown({ state, chunk });
    return;
  }
  const { type, closed, title } = head;
  const index = closed ? state.foldCount.value++ : -1;
  const inner = lines.slice(1).map((...[line, offset]) => {
    const prefix = /^\s*>\s?/.exec(line)?.[0].length ?? 0;
    return {
      text: line.slice(prefix),
      prefix: prefix + (state.prefixes[chunk.start + 1 + offset] ?? 0),
    };
  });
  const body = splitInto({
    text: inner.map((line) => line.text).join("\n"),
    parts: state.parts,
    foldCount: state.foldCount,
    figures: state.figures,
    lineBase: lineOf({ state, chunk }),
    prefixes: inner.map((line) => line.prefix),
  });
  push({
    state,
    block: {
      kind: "callout",
      line: lineOf({ state, chunk }),
      callout: { type, ...(title === "" ? {} : { title }), closed, body },
      ...(closed ? { fold: { title: title || type, index, body } } : {}),
    },
  });
};

/** 番号付きリストの項目の行から、番号と字下げを除いた中身と、除いた文字数 */
const itemLines = ({
  state,
  from,
  to,
}: {
  state: State;
  from: number;
  to: number;
}): { text: string; prefix: number }[] => {
  const lines = state.lines.slice(from, to);
  const width = /^\s*\d+[.)]\s*/.exec(lines[0] ?? "")?.[0].length ?? 0;
  return lines.map((...[line, offset]) => {
    const removed =
      offset === 0
        ? width
        : Math.min(width, line.length - line.trimStart().length);
    return {
      text: line.slice(removed),
      prefix: removed + (state.prefixes[from + offset] ?? 0),
    };
  });
};

/** `steps` の範囲の最初の番号付きリストを、項目ごとのブロックの並びを持つ `steps` にする */
const handleSteps = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  state.inSteps = false;
  const level = (chunk.tokens[0]?.level ?? 0) + 1;
  const items = chunk.tokens
    .filter((token) => token.type === "list_item_open" && token.level === level)
    .map((token) => {
      const [from = 0, to = from] = token.map ?? [];
      const inner = itemLines({ state, from, to });
      return splitInto({
        text: inner.map((line) => line.text).join("\n"),
        parts: state.parts,
        foldCount: state.foldCount,
        figures: state.figures,
        lineBase: state.lineBase + from,
        prefixes: inner.map((line) => line.prefix),
      });
    });
  push({
    state,
    block: { kind: "steps", line: lineOf({ state, chunk }), steps: { items } },
  });
};

/** 塊の最初のトークンの種類ごとの処理。無い種類は `markdown` にする */
const CHUNK_HANDLERS = new Map<
  string,
  (args: { state: State; chunk: Chunk }) => void
>([
  ["html_block", handleHtml],
  ["heading_open", handleHeading],
  ["table_open", handleTable],
  ["fence", handleFence],
  ["code_block", handleFence],
  ["blockquote_open", handleQuote],
]);

/** 塊の種類ごとにブロックへ分ける */
const handleChunk = ({
  state,
  chunk,
}: {
  state: State;
  chunk: Chunk;
}): void => {
  const type = chunk.tokens[0]?.type ?? "";
  if (type !== "html_block" && type !== "table_open") {
    state.pendingFigure = undefined;
  }
  if (type === "ordered_list_open" && state.inSteps === true) {
    handleSteps({ state, chunk });
    return;
  }
  (CHUNK_HANDLERS.get(type) ?? pushMarkdown)({ state, chunk });
};

/** 開閉の範囲の数え方を共有して、本文をブロックに分ける */
const splitInto = ({
  text,
  lineBase,
  prefixes,
  parts,
  foldCount,
  figures,
}: {
  text: string;
  parts: Parts;
  foldCount: { value: number };
  figures: Figures;
  lineBase: number;
  prefixes: number[];
}): ReplyBlock[] => {
  const lines = text.split("\n");
  const state: State = {
    lines,
    lineBase,
    prefixes,
    parts,
    out: [],
    frames: [],
    foldCount,
    figures,
  };
  for (const chunk of chunksOf(MD.parse(text, {}))) {
    handleChunk({ state, chunk });
  }
  while (state.frames.length > 0) {
    closeFrame(state);
  }
  return state.out;
};

/** 図と表を指すリンク `[文字](#fig-ID)` */
const FIGURE_LINK = /\[([^\]]*)\]\(#fig-([^)\s]+)\)/g;

/** 文字のリンクの文字を `表 {番号}` に替え、替えた文字の位置は元のリンクの文字の頭の位置にする */
const replaceFigureLinks = ({
  text,
  columns,
  ids,
}: {
  text: string;
  columns: number[] | undefined;
  ids: Map<string, number>;
}): { text: string; columns: number[] | undefined } => {
  let out = "";
  const mapped: number[] = [];
  let from = 0;
  const keep = (end: number) => {
    out += text.slice(from, end);
    for (let at = from; at < end; at += 1) {
      mapped.push(columns?.[at] ?? at);
    }
  };
  for (const match of text.matchAll(FIGURE_LINK)) {
    const figure = ids.get(match[2] ?? "");
    if (figure === undefined) {
      continue;
    }
    const labelAt = match.index + 1;
    keep(labelAt);
    const label = `表 ${String(figure)}`;
    out += label;
    for (let at = 0; at < label.length; at += 1) {
      mapped.push(columns?.[labelAt] ?? labelAt);
    }
    from = labelAt + (match[1] ?? "").length;
  }
  if (from === 0) {
    return { text, columns };
  }
  keep(text.length);
  return { text: out, columns: columns === undefined ? undefined : mapped };
};

/** ブロックの中に持つブロック（注意書き・開閉の範囲・ステップ・縦に並べる範囲・行の詳細の中身） */
const innerBlocks = (block: ReplyBlock): ReplyBlock[] => {
  const { callout, fold, steps, stack, table } = block;
  const lists: (ReplyBlock[] | undefined)[] = [
    callout === undefined ? fold?.body : callout.body,
    steps?.items.flat(),
    stack?.sections.flatMap((section) => section.body),
    table?.details?.flatMap((detail) => detail.body),
  ];
  return lists.flatMap((list) => list ?? []);
};

/** `markdown` のブロックの、図と表を指すリンクの文字を番号にする */
const numberMarkdown = ({
  block,
  ids,
}: {
  block: ReplyBlock;
  ids: Map<string, number>;
}): void => {
  if (block.markdown === undefined) {
    return;
  }
  const lines = block.markdown
    .split("\n")
    .map((...[line, index]) =>
      replaceFigureLinks({ text: line, columns: block.columns?.[index], ids }),
    );
  block.markdown = lines.map((line) => line.text).join("\n");
  if (block.columns !== undefined) {
    block.columns = lines.map((line) => line.columns ?? []);
  }
};

/** 表のセルの、図と表を指すリンクの文字を番号にする */
const numberTable = ({
  block,
  ids,
}: {
  block: ReplyBlock;
  ids: Map<string, number>;
}): void => {
  const table = block.table;
  if (table === undefined) {
    return;
  }
  const cell = (text: string) =>
    replaceFigureLinks({ text, columns: undefined, ids }).text;
  table.header = table.header.map(cell);
  table.rows = table.rows.map((row) => row.map(cell));
};

/** ブロックの中の `markdown` と表のセルの、図と表を指すリンクの文字を番号にする */
const numberFigureLinks = ({
  blocks,
  ids,
}: {
  blocks: ReplyBlock[];
  ids: Map<string, number>;
}): void => {
  for (const block of blocks) {
    numberMarkdown({ block, ids });
    numberTable({ block, ids });
    numberFigureLinks({ blocks: innerBlocks(block), ids });
  }
};

/** 返答の Markdown を `ReplyBlock` の並びにする。`parts` でオフにした種類は、その部品の飾りだけを除外したブロックにする */
export const splitBlocks = ({
  text,
  parts,
}: {
  text: string;
  parts: Parts;
}): ReplyBlock[] => {
  const figures: Figures = { count: 0, ids: new Map() };
  const blocks = splitInto({
    text,
    parts,
    foldCount: { value: 0 },
    figures,
    lineBase: 0,
    prefixes: [],
  });
  if (parts.figure && figures.ids.size > 0) {
    numberFigureLinks({ blocks, ids: figures.ids });
  }
  return blocks;
};
