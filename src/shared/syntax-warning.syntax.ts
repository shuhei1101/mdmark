import type { StateCore, Token } from "markdown-it";
import type { WarningItem } from "../extensions.ts";
import type { MarkNote } from "../render/mark-schema.ts";
import type { Mark } from "../render/marks.ts";
import type { RenderEnv } from "../render/parser.ts";
import { isRecord } from "./narrow.logic.ts";
import { renderSyntaxWarning } from "./syntax-warning.part.ts";
import { envOf, ownBlock } from "./tokens.syntax.ts";

/** 集める警告の種類。マーカーの注記（`MarkNote` の種類）は画面に出さず、点検だけが返却する */
export type WarningKind =
  | "diagram_invalid"
  | "retired_diagram"
  | "syntax_warning"
  | AnnotationWarningKind
  | MarkNote["kind"]
  | "map";

/** 注記の参照と定義が合わない警告の種類 */
export type AnnotationWarningKind =
  | "annotation_undefined"
  | "annotation_unused"
  | "annotation_duplicate";

/** 記載の警告に指定する値 */
export type SyntaxWarning = {
  /** 読み込めない指定を記載したマーカーの文字 */
  mark?: string | undefined;
  /** 本文 */
  message: string;
  /** 項目 */
  items?: WarningItem[];
  /** 枠の `id` */
  id?: string;
  /** 警告の種類（省くと `syntax_warning`） */
  kind?:
    | "diagram_invalid"
    | "retired_diagram"
    | "syntax_warning"
    | "map"
    | AnnotationWarningKind;
  /** 警告の元のマーカーのトークンの `map[0]`（マーカーのトークンを持たない警告は省く） */
  line?: number;
  /** include のマーカーの取り込み先が無い警告か（`mdmark check --text`・`--file` が除く） */
  includeTarget?: boolean;
  /** 今の書き方のマーカーの記載の警告か（`mdmark check --text`・`--file` が `legacy_mark` と別のずれに数えないように除く） */
  legacySyntax?: boolean;
};

/** トークンの `meta.warning` に入れる、集める警告の種類・文・マーカーの行 */
export type WarningMeta = {
  kind: WarningKind;
  message: string;
  line?: number;
  includeTarget?: boolean;
  legacySyntax?: boolean;
};

/** トークンの `meta` に入れた警告か（mdmark が `makeWarningToken` で入れた値だけを持つ） */
const isWarningMeta = (value: unknown): value is WarningMeta =>
  isRecord(value) &&
  typeof value["kind"] === "string" &&
  typeof value["message"] === "string";

/** 警告のトークンが持つ警告（`warningBlock` が作ったトークンから取り出す） */
export const warningOf = (token: Token): WarningMeta => {
  const warning = token.meta?.["warning"];
  if (!isWarningMeta(warning)) {
    throw new Error("警告のトークンではありません");
  }
  return warning;
};

/** トークンの `meta` が持つ警告（`meta.warning` と、埋め込んだ HTML の範囲の `meta.warnings`） */
const warningsOf = (token: Token): WarningMeta[] => {
  const { warning, warnings } = token.meta ?? {};
  return [
    ...(isWarningMeta(warning) ? [warning] : []),
    ...(Array.isArray(warnings) ? warnings.filter(isWarningMeta) : []),
  ];
};

/** 警告の本文と項目を、HTML のタグを除いた文字にして空白 1 つでつなぐ */
const plainMessage = (warning: SyntaxWarning): string => {
  const strip = (text: string) => text.replaceAll("`", "");
  return [
    `${warning.mark ?? ""}${strip(warning.message)}`,
    ...(warning.items ?? []).map(
      (item) => `${item.label ? `${item.label}: ` : ""}${strip(item.message)}`,
    ),
  ].join(" ");
};

/** 警告の `html_block` を作り、`meta.warning` に集める警告を入れる */
const makeWarningToken = ({
  state,
  warning,
  source,
}: {
  state: StateCore;
  warning: SyntaxWarning;
  source: Token | undefined;
}) => {
  const {
    kind = "syntax_warning",
    includeTarget,
    legacySyntax,
    ...view
  } = warning;
  delete view.line;
  const line = warning.line ?? source?.map?.[0];
  const token = ownBlock({ state, html: renderSyntaxWarning(view) });
  const meta: WarningMeta = {
    kind,
    message: plainMessage(warning),
    ...(line === undefined ? {} : { line }),
    ...(includeTarget ? { includeTarget } : {}),
    ...(legacySyntax ? { legacySyntax } : {}),
  };
  token.meta = { ...(token.meta ?? {}), warning: meta };
  return token;
};

/** 記載の警告の HTML にマーカーを掛けて `html_block` にし、`index` の位置に差し込む。`warning.source` は警告の元になったマーカーのトークン（範囲なら開きのマーカー）で、その行を警告の場所にする */
export const pushWarning = ({
  state,
  index,
  warning,
}: {
  state: StateCore;
  index: number;
  warning: SyntaxWarning & { source?: Token | undefined };
}): void => {
  const { source, ...rest } = warning;
  state.tokens.splice(
    index,
    0,
    makeWarningToken({ state, warning: rest, source }),
  );
};

/** 記載の警告の `html_block` を作る（差し込む位置を呼ぶ側が決めるとき）。`source` は `pushWarning` と同じ */
export const warningBlock = ({
  state,
  warning,
  source,
}: {
  state: StateCore;
  warning: SyntaxWarning;
  source?: Token | undefined;
}) => {
  return makeWarningToken({ state, warning, source });
};

/** 集めた記載の警告 1 つ（元の行番号は 1 から） */
export type CollectedWarning = {
  line: number;
  kind: WarningKind;
  message: string;
  /** include のマーカーの取り込み先が無い警告か */
  includeTarget?: boolean;
  /** 今の書き方のマーカーの記載の警告か */
  legacySyntax?: boolean;
};

/** 警告の元の行（0 から）: マーカーの行、無ければ後ろで最初に `map` を持つトークンの開始の行、それも無ければ前で最後に `map` を持つトークンの終わりの行 */
const warningLine = ({
  tokens,
  index,
  meta,
}: {
  tokens: Token[];
  index: number;
  meta: WarningMeta;
}): number => {
  if (meta.line !== undefined) {
    return meta.line;
  }
  const after = tokens.slice(index + 1).find((other) => other.map);
  if (after?.map) {
    return after.map[0];
  }
  const before = tokens
    .slice(0, index)
    .reverse()
    .find((other) => other.map);
  return before?.map ? before.map[1] - 1 : 0;
};

/** コアルール（最後に走る）: `meta.warning`（埋め込んだ HTML の範囲は `meta.warnings`）を持つトークンごとに、警告の元の行を 1 からの行番号にして `env.warnings` に集める */
export const collectWarningsRule = (state: StateCore): void => {
  const warnings: CollectedWarning[] = [];
  state.tokens.forEach((...[token, index]) => {
    const metas = warningsOf(token);
    for (const meta of metas) {
      warnings.push({
        line: warningLine({ tokens: state.tokens, index, meta }) + 1,
        kind: meta.kind,
        message: meta.message,
        ...(meta.includeTarget ? { includeTarget: true } : {}),
        ...(meta.legacySyntax ? { legacySyntax: true } : {}),
      });
    }
  });
  const env = envOf(state);
  // 注記は、同じ行の警告の後ろになるよう行の順に合わせる
  for (const note of env.markNotes) {
    const at = warnings.findIndex((warning) => warning.line > note.line);
    const item: CollectedWarning = {
      line: note.line,
      kind: note.kind,
      message: note.message,
    };
    if (at < 0) {
      warnings.push(item);
    } else {
      warnings.splice(at, 0, item);
    }
  }
  env.warnings = warnings;
};

/** マーカーの注記を、マーカーの行（1 から）と一緒に記載した順に記録する。トークンは差し込まない */
export const recordMarkNotes = ({
  env,
  options,
}: {
  env: RenderEnv;
  options: { notes: MarkNote[]; line: number };
}): void => {
  for (const note of options.notes) {
    env.markNotes.push({ ...note, line: options.line });
  }
};

/** 範囲のマーカーに閉じのマーカーが無いときの警告 */
export const unclosedWarning = (mark: Mark): SyntaxWarning => {
  return {
    mark: mark.raw,
    message: `の閉じのマーカー \`<!-- /${mark.name} -->\` がありません。範囲の終わりに閉じのマーカーを記載してください。マーカーから文書の終わりまでを範囲にして描いています。`,
  };
};
