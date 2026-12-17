import type { StateCore, Token } from "markdown-it";
import { splitFrontmatter } from "../frontmatter/frontmatter.logic.ts";
import { slugBase, splitHeadingName } from "../section/heading.syntax.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import {
  type SyntaxWarning,
  warningBlock,
} from "../shared/syntax-warning.syntax.ts";
import {
  envOf,
  featureOn,
  markOf,
  tabBoundaryBlock,
} from "../shared/tokens.syntax.ts";
import type { MarkOptions } from "./mark-options.ts";
import { takeMarks } from "./marks.ts";
import type { RenderEnv } from "./parser.ts";

/** 取り込む範囲: 全体・見出しの中・行の範囲 */
export type IncludeTarget =
  | { kind: "whole" }
  | { kind: "heading"; id: string }
  | { kind: "lines"; from: number; to: number };

/** Markdown として描くファイルの拡張子 */
const MARKDOWN_PATTERN = /\.(?:md|markdown)$/i;

/** `#L開始-L終了`・`#L開始` の行の範囲 */
const LINES_PATTERN = /^L(\d+)(?:-L(\d+))?$/;

/** パスが Markdown のファイルか */
export const isMarkdownPath = (path: string): boolean =>
  MARKDOWN_PATTERN.test(path);

/** `/` で区切ったパスの `.`・`..` を解く。先頭から上へ出る `..` は残す */
const normalizePath = (path: string): string => {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part === ".." && parts.length > 0 && parts.at(-1) !== "..") {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
};

/** マーカーを記載した文書のフォルダを基準に、記載した取り込み先を描く文書のフォルダからのパスと取り込む範囲にする */
export const resolveIncludePath = ({
  fromPath,
  written,
}: {
  fromPath: string;
  written: string;
}): { key: string; target: IncludeTarget } => {
  const hash = written.indexOf("#");
  const path = hash < 0 ? written : written.slice(0, hash);
  const fragment = hash < 0 ? "" : written.slice(hash + 1);
  const slash = fromPath.lastIndexOf("/");
  const dir = slash < 0 ? "" : fromPath.slice(0, slash);
  const key = normalizePath(dir ? `${dir}/${path}` : path);
  if (fragment === "") {
    return { key, target: { kind: "whole" } };
  }
  const lines = isMarkdownPath(key) ? null : LINES_PATTERN.exec(fragment);
  if (lines) {
    const from = Number(lines[1]);
    const to = lines[2] === undefined ? from : Number(lines[2]);
    return { key, target: { kind: "lines", from, to } };
  }
  return { key, target: { kind: "heading", id: fragment } };
};

/** 取り込みのマーカーの設定（`path`・`heading`・`lines`）を、`resolveIncludePath` に指定する取り込み先の文字（`パス`・`パス#見出しの ID`・`パス#L開始-L終了`）にする */
export const writtenOf = (options: Record<string, unknown>): string => {
  const path = typeof options["path"] === "string" ? options["path"] : "";
  if (typeof options["heading"] === "string") {
    return `${path}#${options["heading"]}`;
  }
  const lines = isRecord(options["lines"]) ? options["lines"] : undefined;
  if (typeof lines?.["from"] === "number") {
    const to = typeof lines["to"] === "number" ? lines["to"] : lines["from"];
    return `${path}#L${String(lines["from"])}-L${String(to)}`;
  }
  return path;
};

/** 見出しの名前が `id` と一致する最初の見出し（無ければ名前を除いた文字の ID が一致する最初の見出し）から、次の同じか上の階層の見出しの前までを返却する。無ければ `null` */
export const selectHeadingSection = ({
  tokens,
  id,
}: {
  tokens: Token[];
  id: string;
}): Token[] | null => {
  /** 見出しの開きのトークンの位置で、見出しの文字を名前と文字に分ける */
  const headingAt = ({ token, index }: { token: Token; index: number }) =>
    token.type === "heading_open"
      ? splitHeadingName(tokens[index + 1]?.content ?? "")
      : undefined;
  const byName = tokens.findIndex(
    (...[token, index]) => headingAt({ token, index })?.name === id,
  );
  const start =
    byName >= 0
      ? byName
      : tokens.findIndex((...[token, index]) => {
          const heading = headingAt({ token, index });
          return heading !== undefined && slugBase(heading.text) === id;
        });
  if (start < 0) {
    return null;
  }
  const depth = Number(tokens[start]?.tag.slice(1));
  const end = tokens.findIndex(
    (...[token, index]) =>
      index > start &&
      token.type === "heading_open" &&
      Number(token.tag.slice(1)) <= depth,
  );
  return tokens.slice(start, end < 0 ? tokens.length : end);
};

/** 本文の `from`〜`to` 行目（1 から）を返却する。範囲が行の数を越えるときは行の数を返却する */
export const selectLines = ({
  text,
  from,
  to,
}: {
  text: string;
  from: number;
  to: number;
}): { text: string } | { lineCount: number } => {
  const lines = text.replace(/\r?\n$/, "").split(/\r?\n/);
  if (from < 1 || to < from || to > lines.length) {
    return { lineCount: lines.length };
  }
  return { text: lines.slice(from - 1, to).join("\n") };
};

/** 取り込む Markdown を、同じパーサの block と inline のルールでトークンにし、マーカーを取得する（`features` のマーカーは使用しない） */
const tokenize = ({
  state,
  text,
}: {
  state: StateCore;
  text: string;
}): Token[] => {
  const env = envOf(state);
  const subEnv: RenderEnv = { ...env, featureOptions: [], markNotes: [] };
  const tokens: Token[] = [];
  // 取り込む Markdown の先頭のフロントマターは空白にして差し込まない
  const { body } = splitFrontmatter(text);
  state.md.block.parse(body.replace(/\r\n?/g, "\n"), state.md, subEnv, tokens);
  for (const token of tokens) {
    if (token.type !== "inline") {
      continue;
    }
    const children: Token[] = [];
    state.md.inline.parse(token.content, state.md, subEnv, children);
    // markdown-it の text_join と同じく、打ち消した文字を文字にする
    for (const child of children) {
      if (child.type === "text_special") {
        child.type = "text";
      }
    }
    token.children = children;
  }
  const sub = new state.md.core.State(text, state.md, subEnv);
  sub.tokens = tokens;
  takeMarks(sub);
  return sub.tokens;
};

/** 取り込めないマーカーの警告の本文 */
const problemMessage = (problem: {
  kind: "missing" | "heading" | "lines" | "circular";
  key: string;
  id?: string;
  lineCount?: number;
  from?: number;
  to?: number;
  chain?: string[];
}): string => {
  switch (problem.kind) {
    case "missing":
      return `の取り込み先 \`${problem.key}\` が見つかりません。パスを修正してください。`;
    case "heading":
      return `の \`${problem.key}\` に、ID が \`${String(problem.id)}\` の見出しがありません。見出しの ID を修正してください。`;
    case "lines":
      return `の \`${problem.key}\` は ${String(problem.lineCount)} 行で、${String(problem.from)}〜${String(problem.to)} 行目がありません。行の範囲を修正してください。`;
    case "circular":
      return `の取り込みが循環しています（\`${(problem.chain ?? []).join(" → ")}\`）。この場所では取り込んでいません。`;
    default: {
      const never: never = problem.kind;
      return never;
    }
  }
};

/** トークンの深さと元の行番号を、マーカーの場所に合わせる */
const placeAt = ({
  tokens,
  marker,
}: {
  tokens: Token[];
  marker: Token;
}): Token[] => {
  for (const token of tokens) {
    token.level += marker.level;
    if (token.map && marker.map) {
      token.map = [...marker.map];
    }
  }
  return tokens;
};

/** 取り込んだ中身のトークンか、取り込めない警告の本文 */
type Included = { tokens: Token[] } | { message: string };

/** 取り込む前に分かる誤り（`heading` と `lines` の同時の記載・Markdown への `lines`・循環）の警告の本文。誤りが無ければ `undefined` */
const specProblem = ({
  spec,
  key,
  chain,
}: {
  spec: MarkOptions;
  key: string;
  chain: string[];
}): string | undefined => {
  if (spec["lines"] !== undefined && spec["heading"] !== undefined) {
    return "の `heading` と `lines` は同時に記載できません。どちらか 1 つにしてください。この場所では取り込んでいません。";
  }
  if (spec["lines"] !== undefined && isMarkdownPath(key)) {
    return "の `lines` は Markdown 以外のファイルにだけ記載できます。Markdown のファイルは `heading` で見出しを指してください。この場所では取り込んでいません。";
  }
  if (chain.includes(key)) {
    return problemMessage({ kind: "circular", key, chain: [...chain, key] });
  }
  return undefined;
};

/** Markdown のファイルを解析し、`heading` の見出しの節を選んで、中の include のマーカーも取り込む */
const includeMarkdown = ({
  state,
  file,
  chain,
}: {
  state: StateCore;
  file: { key: string; text: string; target: IncludeTarget };
  chain: string[];
}): Included => {
  const { key, text, target } = file;
  const tokens = tokenize({ state, text });
  const selected =
    target.kind === "heading"
      ? selectHeadingSection({ tokens, id: target.id })
      : tokens;
  if (selected === null) {
    return {
      message: problemMessage({
        kind: "heading",
        key,
        id: target.kind === "heading" ? target.id : "",
      }),
    };
  }
  return {
    tokens: expandTokens({
      state,
      tokens: selected,
      fromPath: key,
      chain: [...chain, key],
    }),
  };
};

/** Markdown 以外のファイルの、`lines` の行の範囲を、拡張子を言語にしたコードブロックにする */
const includeFile = ({
  state,
  file,
}: {
  state: StateCore;
  file: { key: string; text: string; target: IncludeTarget };
}): Included => {
  const { key, text, target } = file;
  let content = text;
  if (target.kind === "lines") {
    const lines = selectLines({ text, from: target.from, to: target.to });
    if ("lineCount" in lines) {
      return {
        message: problemMessage({
          kind: "lines",
          key,
          lineCount: lines.lineCount,
          from: target.from,
          to: target.to,
        }),
      };
    }
    content = lines.text;
  }
  const fence = new state.Token("fence", "code", 0);
  fence.block = true;
  fence.markup = "```";
  fence.info = /\.([^./]+)$/.exec(key)?.[1] ?? "";
  fence.content = content.endsWith("\n") ? content : `${content}\n`;
  fence.map = [0, 1];
  return { tokens: [fence] };
};

/** 1 つの include のマーカーを、取り込んだ中身か記載の警告のトークンにする */
const expandMarker = ({
  state,
  marker,
  fromPath,
  chain,
}: {
  state: StateCore;
  marker: Token;
  fromPath: string;
  chain: string[];
}): Token[] => {
  const mark = markOf(marker);
  const spec = mark?.options ?? {};
  const written = writtenOf(spec);
  const { key, target } = resolveIncludePath({ fromPath, written });
  /** 取り込み先が無い警告（循環を除く）は `includeTarget` を付け、記法の点検が除けるようにする */
  const warn = ({
    message,
    includeTarget = true,
  }: {
    message: string;
    includeTarget?: boolean;
  }): Token[] => {
    const warning: SyntaxWarning = {
      mark: mark?.raw ?? "",
      message,
      ...(includeTarget ? { includeTarget } : {}),
    };
    const block = warningBlock({ state, warning });
    block.map = marker.map ? [...marker.map] : null;
    return [block];
  };
  const problem = specProblem({ spec, key, chain });
  if (problem !== undefined) {
    return warn({ message: problem, includeTarget: false });
  }
  const includes = envOf(state).includes ?? {};
  const text = Object.hasOwn(includes, key) ? includes[key] : undefined;
  if (text === undefined) {
    return warn({ message: problemMessage({ kind: "missing", key }) });
  }
  const included = isMarkdownPath(key)
    ? includeMarkdown({ state, file: { key, text, target }, chain })
    : includeFile({ state, file: { key, text, target } });
  if ("message" in included) {
    return warn({ message: included.message });
  }
  return [
    tabBoundaryBlock({
      state,
      html: `<div class="mdmark-include" data-include="${escapeHtml(written)}">`,
      boundary: "start",
      source: marker,
    }),
    ...placeAt({ tokens: included.tokens, marker }),
    tabBoundaryBlock({
      state,
      html: "</div>",
      boundary: "end",
      source: marker,
    }),
  ];
};

/** トークンの並びの include のマーカーを、取り込んだ中身にする */
const expandTokens = ({
  state,
  tokens,
  fromPath,
  chain,
}: {
  state: StateCore;
  tokens: Token[];
  fromPath: string;
  chain: string[];
}): Token[] => {
  return tokens.flatMap((token) => {
    const mark = markOf(token);
    if (mark?.name !== "include" || mark.closing) {
      return [token];
    }
    return expandMarker({ state, marker: token, fromPath, chain });
  });
};

/** `include` がオンなら、include のマーカーを `includes` の中身に置き換える（オフのマーカーは `dropMarks` が取り除く） */
export const expandIncludes = (state: StateCore): void => {
  if (!featureOn({ state, name: "include" })) {
    return;
  }
  state.tokens = expandTokens({
    state,
    tokens: state.tokens,
    fromPath: "",
    chain: [],
  });
};
