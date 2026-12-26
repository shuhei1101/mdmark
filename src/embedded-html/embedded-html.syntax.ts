import type { StateCore, Token } from "markdown-it";
import {
  DIAGRAM_DIRECTIVE_NAMES,
  definitionWarning,
  isParamDefinition,
  type MdmarkParamDefinition,
  readDefinition,
} from "../diagram/definition.ts";
import { renderDiagram } from "../diagram/diagram.part.ts";
import {
  isRetiredDiagram,
  PARAM_COUNT_META,
  retiredElementMessage,
} from "../diagram/diagram.syntax.ts";
import { renderHintMarkup } from "../diagram/hint.part.ts";
import { renderParam } from "../diagram/param.part.ts";
import type { WarningItem } from "../extensions.ts";
import { descriptionDrawerOf } from "../knowledge/description.ts";
import { buildDictionary } from "../knowledge/dictionary.ts";
import { type SeenTerms, termSegments } from "../knowledge/term.syntax.ts";
import type { Mark } from "../render/marks.ts";
import type { RenderEnv } from "../render/parser.ts";
import {
  EMBED_PART_ATTRIBUTE,
  EMBED_PART_TAG,
  sanitizeEmbedded,
} from "../render/sanitize.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { defined, oneOf } from "../shared/narrow.logic.ts";
import { markOwn, SLOT_MARKER, splitSlots } from "../shared/own.logic.ts";
import {
  unclosedWarning,
  type WarningMeta,
  warningBlock,
  warningOf,
} from "../shared/syntax-warning.syntax.ts";
import {
  envOf,
  featureOn,
  findClose,
  markOf,
} from "../shared/tokens.syntax.ts";
import { renderEmbeddedHtml } from "./embedded-html.part.ts";
import { scopeCss } from "./scope-css.logic.ts";

/** 埋め込んだ HTML の中の図の部品の `id` の頭（範囲のマーカーの図と通し番号を共有する） */
const DIAGRAM_ID_PREFIX = "mdmark-diagram";

/** 埋め込んだ HTML の中の操作できる部品の `id` の頭 */
const PARAM_ID_PREFIX = "mdmark-param";

/** ヒントのツールチップの `id` の頭 */
const HINT_ID_PREFIX = "mdmark-hint-";

/** 埋め込んだ HTML の中の図の部品の custom element と、その中の定義の文字 */
export const PART_PATTERN =
  /<mdmark-(flow|sequence|chart|param)\b[^>]*>([\s\S]*?)<\/mdmark-\1\s*>/gi;

/** 中身を持たない要素 */
const VOID_TAGS = new Set(["img", "br", "hr", "input", "wbr"]);

/** 範囲に配置できる、外観と動きを追加するコードブロックの言語 */
const RANGE_SCRIPT_LANGUAGES = ["css", "ts", "js"] as const;

/** 範囲のスクリプトの言語 */
type RangeScriptLanguage = (typeof RANGE_SCRIPT_LANGUAGES)[number];

/** `fence` のトークンの言語 */
const fenceLanguage = (token: Token): string => {
  return token.type === "fence"
    ? (token.info.trim().split(/\s+/)[0] ?? "")
    : "";
};

/** 範囲の `css`・`ts`・`js` のコードブロックか */
const isRangeScriptFence = (token: Token): boolean => {
  return oneOf(RANGE_SCRIPT_LANGUAGES)(fenceLanguage(token));
};

/** 範囲のスクリプトの言語ごとに、2 つ以上あるコードブロックと、`ts` と `js` が両方ある組み合わせの警告を返却する */
const rangeScriptWarnings = (
  byLang: (lang: RangeScriptLanguage) => Token[],
): WarningItem[] => {
  const warnings: WarningItem[] = [];
  for (const lang of RANGE_SCRIPT_LANGUAGES) {
    if (byLang(lang).length > 1) {
      warnings.push({
        label: lang,
        message: `\`<!-- html -->\` の範囲に \`${lang}\` のコードブロックが ${String(byLang(lang).length)} つあります。1 つにしてください。スクリプトを動かさずに描いています。`,
      });
    }
  }
  if (byLang("ts").length > 0 && byLang("js").length > 0) {
    warnings.push({
      label: "ts",
      message:
        "`<!-- html -->` の範囲に `ts` と `js` のコードブロックが両方あります。どちらか 1 つにしてください。スクリプトを動かさずに描いています。",
    });
  }
  return warnings;
};

/** `<!-- html -->` の範囲の `fence` を言語ごとに数え、`html`・`css`・スクリプトと読み込めない組み合わせの警告を返却する */
export const readRangeScripts = (
  tokens: Token[],
): {
  html: Token | undefined;
  css: string | undefined;
  script: { lang: "ts" | "js"; code: string } | undefined;
  warnings: WarningItem[];
} => {
  const fences = tokens.filter((token) => token.type === "fence");
  const html = fences.filter(isHtmlFence);
  const byLang = (lang: RangeScriptLanguage): Token[] =>
    fences.filter((token) => fenceLanguage(token) === lang);
  const warnings = rangeScriptWarnings(byLang);
  const [ts] = byLang("ts");
  const [js] = byLang("js");
  const scripted = warnings.length === 0 ? (ts ?? js) : undefined;
  const css = byLang("css");
  return {
    html: html.length === 1 ? html[0] : undefined,
    css: css.length === 1 ? css[0]?.content : undefined,
    script: scripted
      ? { lang: scripted === ts ? "ts" : "js", code: scripted.content }
      : undefined,
    warnings,
  };
};

/** 範囲の言語 `html` のコードブロックか */
export const isHtmlFence = (token: Token): boolean => {
  return token.type === "fence" && token.info.trim().split(/\s+/)[0] === "html";
};

/** sanitize-html が逃がした文字（`&amp;`・`&lt;`・`&gt;`・`&quot;`）を文字に戻す */
export const unescapeHtml = (text: string): string => {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
};

/** 範囲の記載の警告。範囲の中身はそのまま描く */
const blockCountWarning = (): { message: string } => {
  return {
    message:
      "`<!-- html -->` の範囲に `html` のコードブロックを 1 つだけ配置してください。範囲の中身はそのまま描いています。",
  };
};

/** コードブロックの HTML の中の図の部品の custom element を、図の部品の HTML に置き換える準備: 要素の場所にマーカーの要素を配置し、図の部品の HTML を並べて返却する */
const takeParts = ({
  source,
  state,
  paramsBefore,
}: {
  source: string;
  state: StateCore;
  /** この範囲の前にある操作できる部品の数（文書の中の並びで定義を差し込む位置） */
  paramsBefore: number;
}): {
  html: string;
  parts: string[];
  params: number;
  warnings: WarningMeta[];
} => {
  const env = envOf(state);
  const diagrams = featureOn({ state, name: "diagrams" });
  const resizable = featureOn({ state, name: "diagram-resize" });
  const parts: string[] = [];
  const warnings: WarningMeta[] = [];
  const definitions: MdmarkParamDefinition[] = [];
  const html = source.replace(
    PART_PATTERN,
    (
      ...[, name, text]: [_match: string, name: string, text: string]
    ): string => {
      const lower = name.toLowerCase();
      // 廃止した図の要素は、中身ごと落として廃止した図の要素の記載の警告にする
      if (isRetiredDiagram(lower)) {
        const warning = warningBlock({
          state,
          warning: {
            message: retiredElementMessage(lower),
            kind: "retired_diagram",
          },
        });
        warnings.push(warningOf(warning));
        parts.push(warning.content);
        return `<${EMBED_PART_TAG} ${EMBED_PART_ATTRIBUTE}="${env.nonce}:${String(parts.length - 1)}"></${EMBED_PART_TAG}>`;
      }
      // 図の部品の機能がオフなら、要素を中身ごと落とす
      if (!diagrams) {
        return "";
      }
      if (!oneOf(DIAGRAM_DIRECTIVE_NAMES)(lower)) {
        return "";
      }
      const directive = lower;
      const result = readDefinition({ directive, blocks: [text.trim()] });
      const definition = result.definition;
      let part: string;
      if (!result.ok || definition === undefined) {
        const warning = warningBlock({
          state,
          warning: {
            ...definitionWarning({ directive, problems: result.problems }),
            kind: "diagram_invalid",
          },
        });
        warnings.push(warningOf(warning));
        part = warning.content;
      } else {
        env.diagramCount = (env.diagramCount ?? 0) + 1;
        const count = env.diagramCount;
        if (isParamDefinition(definition)) {
          const param = definition;
          definitions.push(param);
          part = renderParam({
            definition: param,
            state: {
              id: `${PARAM_ID_PREFIX}-${String(count)}`,
              copyLabel: env.labels?.paramCopy,
              resizable,
            },
          });
        } else {
          part = renderDiagram({
            kind: "chart",
            definition,
            id: `${DIAGRAM_ID_PREFIX}-${String(count)}`,
            resizable,
          });
        }
        part = markOwn({ html: part, nonce: env.nonce });
      }
      parts.push(part);
      return `<${EMBED_PART_TAG} ${EMBED_PART_ATTRIBUTE}="${env.nonce}:${String(parts.length - 1)}"></${EMBED_PART_TAG}>`;
    },
  );
  // 操作できる部品の定義は、文書の中の並びの位置へ差し込む（`attachParams` が並びで参照する）
  env.paramDefinitions ??= [];
  env.paramDefinitions.splice(paramsBefore, 0, ...definitions);
  return { html, parts, params: definitions.length, warnings };
};

/** 預けたマーカーの要素を、図の部品の HTML に戻す。戻せなかったマーカーの要素（記載した人が似せて記載したもの）は取り除く */
const restoreParts = ({
  html,
  parts,
  nonce,
}: {
  html: string;
  parts: string[];
  nonce: string;
}): string => {
  const tag = EMBED_PART_TAG;
  let restored = html;
  parts.forEach((...[part, index]) => {
    const pattern = new RegExp(
      `<${tag}[^>]*${EMBED_PART_ATTRIBUTE}="${nonce}:${String(index)}"[^>]*></${tag}>`,
    );
    restored = restored.replace(pattern, () => part);
  });
  return restored.replace(new RegExp(`</?${tag}[^>]*>`, "g"), "");
};

/** 要素の `data-hint` の属性 */
const HINT_ATTRIBUTE = /\sdata-hint="([^"]*)"/;

/** 閉じタグの前と後ろに配置する HTML を持った、開いている要素 */
type OpenElement = { name: string; inside: string; after: string };

/** 開きタグの記載 */
type OpenTag = {
  raw: string;
  rawName: string;
  attributes: string;
  selfClosing: string;
  name: string;
};

/** 開きタグの HTML と、閉じタグを待つ要素（中身を持たない要素は `undefined`） */
type OpenedTag = { text: string; open?: OpenElement };

/** 閉じタグで閉じる要素か */
const isContainer = (tag: OpenTag): boolean => {
  return tag.selfClosing === "" && !VOID_TAGS.has(tag.name);
};

/** ヒントのマーカー・下線・ツールチップの中身を付けた開きタグ */
const hintOpenTag = ({
  tag,
  text,
  env,
}: {
  tag: OpenTag;
  text: string;
  env: RenderEnv;
}): OpenedTag => {
  env.hintCount = (env.hintCount ?? 0) + 1;
  const markup = renderHintMarkup({
    tag: tag.name,
    text: unescapeHtml(text),
    id: `${HINT_ID_PREFIX}${String(env.hintCount)}`,
  });
  const added = Object.entries(markup.attributes)
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
    .join("");
  const start = `<${tag.rawName}${tag.attributes}${added}${tag.selfClosing === "/" ? " /" : ""}>`;
  if (!isContainer(tag)) {
    return { text: `${start}${markup.after}` };
  }
  return {
    text: start,
    open: { name: tag.name, inside: markup.inside, after: markup.after },
  };
};

/** 開きタグ 1 つを、`data-hint` があればヒントを付けた（`hints` がオフなら `data-hint` を削除した）HTML にする */
const openTagHtml = ({
  tag,
  env,
  hints,
}: {
  tag: OpenTag;
  env: RenderEnv;
  hints: boolean;
}): OpenedTag => {
  const found = HINT_ATTRIBUTE.exec(tag.attributes);
  if (found !== null && hints) {
    return hintOpenTag({ tag, text: found[1] ?? "", env });
  }
  const text = found === null ? tag.raw : tag.raw.replace(HINT_ATTRIBUTE, "");
  return isContainer(tag)
    ? { text, open: { name: tag.name, inside: "", after: "" } }
    : { text };
};

/** 閉じタグの前と後ろに、開いている要素のツールチップの中身を配置する */
const closeTagHtml = ({
  raw,
  open,
}: {
  raw: string;
  open: OpenElement | undefined;
}): string => {
  return `${open?.inside ?? ""}${raw}${open?.after ?? ""}`;
};

/** `data-hint` を持つ要素にマーカー・下線・ツールチップの中身を付ける。`hints` がオフなら `data-hint` を削除する。入力は `sanitizeEmbedded` の出力で、タグは閉じてある */
const applyHints = ({
  html,
  env,
  hints,
}: {
  html: string;
  env: RenderEnv;
  hints: boolean;
}): string => {
  const tag = /<(\/?)([a-z][a-z0-9-]*)\b([^>]*?)(\/?)>/gi;
  const stack: OpenElement[] = [];
  let out = "";
  let last = 0;
  for (const match of html.matchAll(tag)) {
    out += html.slice(last, match.index);
    last = match.index + match[0].length;
    const [raw, closing = "", rawName = "", attributes = "", selfClosing = ""] =
      match;
    if (closing === "/") {
      out += closeTagHtml({ raw, open: stack.pop() });
      continue;
    }
    const opened = openTagHtml({
      tag: {
        raw,
        rawName,
        attributes,
        selfClosing,
        name: rawName.toLowerCase(),
      },
      env,
      hints,
    });
    out += opened.text;
    if (opened.open) {
      stack.push(opened.open);
    }
  }
  return out + html.slice(last);
};

/** 中の文字の用語に下線を付ける関数を作る。`glossary` と `backlinks` が両方オフ・辞書が空なら、文字のままにする */
const termsFilter = (state: StateCore): ((text: string) => string) => {
  const env = envOf(state);
  if (env.features["glossary"] !== true && env.features["backlinks"] !== true) {
    return (text) => text;
  }
  const dictionary = buildDictionary({
    index: env.index,
    docId: env.docId,
    ownGlossary: env.ownGlossary,
    references: env.mdmarkReferences,
    aliases: env.aliases,
    features: env.features,
  });
  if (dictionary.words.length === 0 && dictionary.avoided.size === 0) {
    return (text) => text;
  }
  const ownPath = env.index?.docs.find((doc) => doc.id === env.docId)?.path;
  // 同じ用語・文書は、1 つの範囲で最初に出たところだけに下線を付ける
  const seen: SeenTerms = {
    terms: new Set(),
    docs: new Set(),
    avoided: new Set(),
  };
  const nextTipId = (): string => {
    env.termTipCount = (env.termTipCount ?? 0) + 1;
    return `mdmark-term-${String(env.termTipCount)}`;
  };
  return (text) =>
    termSegments({
      text: unescapeHtml(text),
      dictionary,
      ownPath,
      seen,
      nextTipId,
      nonce: env.nonce,
      draw: descriptionDrawerOf(env),
    })
      .map((segment) =>
        segment.kind === "text" ? escapeHtml(segment.content) : segment.html,
      )
      .join("");
};

/** コードブロックの HTML を、許可の検査にかけ、図の部品・ヒント・用語の下線を追加した、枠で包んだ HTML にする */
const buildHtml = ({
  state,
  source,
  paramsBefore,
  scripts,
}: {
  state: StateCore;
  source: string;
  paramsBefore: number;
  scripts?:
    | {
        scope: number;
        css: string | undefined;
        script: { lang: "ts" | "js"; code: string } | undefined;
      }
    | undefined;
}): { html: string; params: number; warnings: WarningMeta[] } => {
  const env = envOf(state);
  const taken = takeParts({ source, state, paramsBefore });
  const sanitized = sanitizeEmbedded({
    html: taken.html,
    onText: termsFilter(state),
    keepClasses: scripts !== undefined,
  });
  const hinted = applyHints({
    html: sanitized,
    env,
    hints: featureOn({ state, name: "hints" }),
  });
  const body = restoreParts({
    html: markOwn({ html: hinted, nonce: env.nonce }),
    parts: taken.parts,
    nonce: env.nonce,
  });
  const [rawOpen = "", close = ""] = splitSlots(
    renderEmbeddedHtml({ html: SLOT_MARKER }),
  );
  if (!scripts) {
    return {
      html: `${markOwn({ html: rawOpen, nonce: env.nonce })}${body}${close}`,
      params: taken.params,
      warnings: taken.warnings,
    };
  }
  // 範囲の通し番号を根の要素に付け、`css` を根の要素の中に限った `style` を先頭、スクリプトを実行しない `template` を末尾に配置する
  const open = rawOpen.replace(
    /^<div class="mdmark-html"/,
    `<div class="mdmark-html" data-html-scope="${String(scripts.scope)}"`,
  );
  const style =
    scripts.css === undefined
      ? ""
      : `<style class="mdmark-html-style">${scopeCss({ css: scripts.css, scope: scripts.scope })}</style>`;
  const template = scripts.script
    ? `<template class="mdmark-html-script" data-lang="${scripts.script.lang}">${escapeHtml(scripts.script.code)}</template>`
    : "";
  return {
    html: `${markOwn({ html: open, nonce: env.nonce })}${markOwn({ html: style, nonce: env.nonce })}${body}${markOwn({ html: template, nonce: env.nonce })}${close}`,
    params: taken.params,
    warnings: taken.warnings,
  };
};

/** 開きの `html` のマーカーなら、そのマーカーを返却する */
const openHtmlMark = (token: Token): Mark | undefined => {
  const mark = markOf(token);
  return mark && !mark.closing && mark.name === "html" ? mark : undefined;
};

/** トークンが持つ操作できる部品の数 */
const paramCountOf = (token: Token): number => {
  return Number(token.meta?.[PARAM_COUNT_META] ?? 0);
};

/** 範囲の言語 `html` のコードブロックが 1 つだけなら、そのコードブロックを返却する */
const onlyHtmlFence = (tokens: Token[]): Token | undefined => {
  const fences = tokens.filter(isHtmlFence);
  return fences.length === 1 ? fences[0] : undefined;
};

/** 組み立てた HTML を、範囲の開きのマーカーの行で埋め込んだ図の部品の警告を集める `html_block` にする */
const embeddedToken = ({
  state,
  token,
  built,
}: {
  state: StateCore;
  token: Token;
  built: ReturnType<typeof buildHtml>;
}): Token => {
  const block = new state.Token("html_block", "", 0);
  block.block = true;
  block.map = token.map;
  block.content = built.html;
  const line = token.map?.[0];
  block.meta = {
    [PARAM_COUNT_META]: built.params,
    warnings: built.warnings.map((warning) =>
      line === undefined ? warning : { ...warning, line },
    ),
  };
  return block;
};

/** `<!-- html -->` の範囲 1 つを、範囲のスクリプトの警告と埋め込んだ HTML のトークンにし、範囲の中の操作できる部品の数を返却する。範囲のスクリプトの機能がオフのときは、`css`・`ts`・`js` をコードのまま範囲の後ろに残す */
const embeddedRange = ({
  state,
  range,
  place,
}: {
  state: StateCore;
  range: { token: Token; inner: Token[]; fence: Token };
  place: { scripting: boolean; scope: number; params: number };
}): { tokens: Token[]; params: number } => {
  const { token, inner, fence } = range;
  const { scripting, scope, params } = place;
  const scripts = readRangeScripts(inner);
  const out = scripting
    ? scripts.warnings.map((item) =>
        warningBlock({
          state,
          warning: { message: item.message },
          source: token,
        }),
      )
    : [];
  const built = buildHtml({
    state,
    source: fence.content,
    paramsBefore: params,
    scripts: scripting
      ? { scope, css: scripts.css, script: scripts.script }
      : undefined,
  });
  out.push(embeddedToken({ state, token, built }));
  if (!scripting) {
    out.push(...inner.filter(isRangeScriptFence));
  }
  return { tokens: out, params: built.params };
};

/** `html` がオンなら、`<!-- html -->` の範囲の `html` のコードブロックを、コードでなく生の HTML として描く。範囲のコードブロックが 1 つでないときは記載の警告を配置し、範囲の中身はそのまま残す。オフのときは何もしない（マーカーは `dropMarks` が取り除く） */
export const buildEmbeddedHtml = (state: StateCore): void => {
  if (!featureOn({ state, name: "html" })) {
    return;
  }
  const tokens = state.tokens;
  const out: Token[] = [];
  // 出力の中の操作できる部品の数: 次の範囲の定義を差し込む位置になる
  let params = 0;
  const scripting = featureOn({ state, name: "html-scripts" });
  // 範囲のスクリプトを適用する範囲の、文書の中の通し番号
  let scope = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token: Token = defined(tokens[index]);
    const mark = openHtmlMark(token);
    if (!mark) {
      out.push(token);
      params += paramCountOf(token);
      continue;
    }
    const closeIndex = findClose({ tokens, openIndex: index, name: mark.name });
    const end = closeIndex < 0 ? tokens.length : closeIndex;
    if (closeIndex < 0) {
      out.push(
        warningBlock({ state, warning: unclosedWarning(mark), source: token }),
      );
    }
    const inner = tokens.slice(index + 1, end);
    const fence = onlyHtmlFence(inner);
    if (fence === undefined) {
      // 記載の警告を配置し、範囲の中身はそのまま残す
      out.push(
        warningBlock({ state, warning: blockCountWarning(), source: token }),
        token,
      );
      continue;
    }
    const built = embeddedRange({
      state,
      range: { token, inner, fence },
      place: { scripting, scope, params },
    });
    out.push(...built.tokens);
    params += built.params;
    if (scripting) {
      scope += 1;
    }
    index = end;
  }
  state.tokens = out;
};
