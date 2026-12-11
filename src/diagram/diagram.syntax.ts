import MarkdownIt, { type StateCore, type Token } from "markdown-it";
import { MARK_PATTERN } from "../render/marks.ts";
import { oneOf } from "../shared/narrow.logic.ts";
import {
  unclosedWarning,
  warningBlock,
} from "../shared/syntax-warning.syntax.ts";
import {
  envOf,
  featureOn,
  findClose,
  markOf,
  ownBlock,
} from "../shared/tokens.syntax.ts";
import {
  DIAGRAM_DIRECTIVE_NAMES,
  type DiagramDirective,
  definitionWarning,
  isParamDefinition,
  type MdmarkChartDefinition,
  type MdmarkParamDefinition,
  RETIRED_DIAGRAM_DIRECTIVES,
  type RetiredDiagramDirective,
  readDefinition,
} from "./definition.ts";
import { renderDiagram } from "./diagram.part.ts";
import { renderParam } from "./param.part.ts";

/** 図の `id` の頭 */
const DIAGRAM_ID_PREFIX = "mdmark-diagram";

/** 操作できる部品の `id` の頭 */
const PARAM_ID_PREFIX = "mdmark-param";

/** 図の部品の `html_block` に付ける `meta` のマーカー（図表の番号の対象にする） */
export const DIAGRAM_META = "diagram";

/** 操作できる部品を持つ `html_block` の `meta` に、持つ数を記載するキー（文書の中の並びを数えるのに使用する） */
export const PARAM_COUNT_META = "params";

/** 範囲の言語 `json` のコードブロック */
export const jsonFences = (tokens: Token[]): Token[] => {
  return tokens.filter(
    (token) =>
      token.type === "fence" && token.info.trim().split(/\s+/)[0] === "json",
  );
};

/** 範囲の言語 `json` のコードブロックの中身 */
const jsonBlocks = (tokens: Token[]): string[] => {
  return jsonFences(tokens).map((token) => token.content);
};

/** 廃止した図の範囲の記載の警告の本文 */
export const retiredDiagramMessage = (
  directive: RetiredDiagramDirective,
): string => {
  return `\`<!-- ${directive} -->\` の図の記載方法は廃止しました。\`mdmark upgrade\` を実行すると、map の範囲（Mermaid と補足）へ書き換えます。この図は描いていません。`;
};

/** 埋め込んだ HTML の中の廃止した図の要素（`<mdmark-flow>`・`<mdmark-sequence>`）の記載の警告の本文 */
export const retiredElementMessage = (
  directive: RetiredDiagramDirective,
): string => {
  return `\`<mdmark-${directive}>\` の要素は廃止しました。埋め込んだ HTML の外に \`<!-- map -->\` の範囲で記載し直してください。この図は描いていません。`;
};

/** 廃止した図の部品のマーカーの名前か */
export const isRetiredDiagram = (
  name: string,
): name is RetiredDiagramDirective => {
  return oneOf(RETIRED_DIAGRAM_DIRECTIVES)(name);
};

/** 拡張に無い廃止した図の範囲を、範囲の中身ごと廃止した図の記載の警告に置き換える（機能 `diagrams` のオン・オフによらない） */
const replaceRetiredDiagrams = (state: StateCore): void => {
  const tokens = state.tokens;
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const mark = markOf(token);
    if (!token || !mark || mark.closing || !isRetiredDiagram(mark.name)) {
      if (token) {
        out.push(token);
      }
      continue;
    }
    const closeIndex = findClose({ tokens, openIndex: index, name: mark.name });
    out.push(
      warningBlock({
        state,
        warning: {
          message: retiredDiagramMessage(mark.name),
          kind: "retired_diagram",
          ...(token.map ? { line: token.map[0] } : {}),
        },
      }),
    );
    index = closeIndex < 0 ? tokens.length : closeIndex;
  }
  state.tokens = out;
};

/** 図の部品を描くときに、文書の全ての図で共通に使用するもの */
type DiagramContext = {
  env: ReturnType<typeof envOf>;
  resizable: boolean;
};

/** 開きの図の部品のマーカーなら、マーカーの名前を返却する */
const openDiagramDirective = (
  token: Token | undefined,
): DiagramDirective | undefined => {
  const mark = markOf(token);
  if (!mark || mark.closing || !oneOf(DIAGRAM_DIRECTIVE_NAMES)(mark.name)) {
    return undefined;
  }
  return mark.name;
};

/** 読み込んだ定義を、図か操作できる部品の HTML にする。操作できる部品の定義は文書の環境に追加する */
const diagramHtml = ({
  directive,
  definition,
  context,
}: {
  directive: DiagramDirective;
  definition: NonNullable<ReturnType<typeof readDefinition>["definition"]>;
  context: DiagramContext;
}): string => {
  const { env, resizable } = context;
  env.diagramCount = (env.diagramCount ?? 0) + 1;
  const count = env.diagramCount;
  if (isParamDefinition(definition)) {
    const param = definition;
    env.paramDefinitions?.push(param);
    return renderParam({
      definition: param,
      state: {
        id: `${PARAM_ID_PREFIX}-${count}`,
        copyLabel: env.labels?.paramCopy,
        resizable,
      },
    });
  }
  return renderDiagram({
    kind: "chart",
    definition,
    id: `${DIAGRAM_ID_PREFIX}-${count}`,
    resizable,
  });
};

/** 図の部品の範囲 1 つの定義を読み込み、図か操作できる部品のトークンにする。読み込めない定義は記載の警告にする */
const diagramToken = ({
  state,
  range,
  context,
}: {
  state: StateCore;
  range: { token: Token; directive: DiagramDirective; blocks: string[] };
  context: DiagramContext;
}): Token => {
  const { token, directive, blocks } = range;
  const result = readDefinition({ directive, blocks });
  const definition = result.definition;
  if (!result.ok || definition === undefined) {
    return warningBlock({
      state,
      warning: {
        ...definitionWarning({ directive, problems: result.problems }),
        kind: "diagram_invalid",
        ...(token.map ? { line: token.map[0] } : {}),
      },
    });
  }
  const block = ownBlock({
    state,
    html: diagramHtml({ directive, definition, context }),
    source: token,
  });
  block.meta = {
    [DIAGRAM_META]: true,
    [PARAM_COUNT_META]: directive === "param" ? 1 : 0,
  };
  return block;
};

/** 拡張に無い廃止した図の範囲を記載の警告にする。`diagrams` がオンなら、図の部品のマーカーの範囲の `json` のコードブロックを定義として読み込み、図か操作できる部品の HTML にする。読み込めない定義は記載の警告にする。範囲の中身は出力に残さない。オフのときはマーカーだけを取り除く */
export const buildDiagrams = (state: StateCore): void => {
  replaceRetiredDiagrams(state);
  if (!featureOn({ state, name: "diagrams" })) {
    return;
  }
  const env = envOf(state);
  env.paramDefinitions ??= [];
  const context: DiagramContext = {
    env,
    resizable: featureOn({ state, name: "diagram-resize" }),
  };
  const tokens = state.tokens;
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const directive = openDiagramDirective(token);
    if (!token || !directive) {
      if (token) {
        out.push(token);
      }
      continue;
    }
    const closeIndex = findClose({ tokens, openIndex: index, name: directive });
    const end = closeIndex < 0 ? tokens.length : closeIndex;
    const mark = markOf(token);
    if (closeIndex < 0 && mark) {
      out.push(
        warningBlock({ state, warning: unclosedWarning(mark), source: token }),
      );
    }
    out.push(
      diagramToken({
        state,
        range: {
          token,
          directive,
          blocks: jsonBlocks(tokens.slice(index + 1, end)),
        },
        context,
      }),
    );
    index = end;
  }
  state.tokens = out;
};

/** 点検と移行の手順が読み込む図の部品の範囲: マーカーの名前・開きと閉じのマーカーの行の番号（1 から。閉じが無ければ文書の最後の行）・範囲の `json` のコードブロックの中身 */
export type DiagramBlocks = {
  directive: DiagramDirective | RetiredDiagramDirective;
  line: number;
  end: number;
  blocks: string[];
};

/** 生の HTML のブロックがマーカー 1 つだけのとき、そのマーカーの名前と閉じのマーカーか */
const blockMark = (
  token: Token,
): { name: string; closing: boolean } | undefined => {
  if (token.type !== "html_block") {
    return undefined;
  }
  const found = [...token.content.matchAll(MARK_PATTERN)];
  const [only] = found;
  if (
    found.length !== 1 ||
    !only ||
    token.content.replace(MARK_PATTERN, "").trim()
  ) {
    return undefined;
  }
  return { name: only[2] ?? "", closing: only[1] === "/" };
};

/** 図の部品か廃止した図の部品の開きのマーカーなら、そのマーカーを返却する */
const openBlockMark = (
  token: Token | undefined,
):
  | { name: DiagramDirective | RetiredDiagramDirective; closing: boolean }
  | undefined => {
  const mark = token ? blockMark(token) : undefined;
  if (!mark || mark.closing) {
    return undefined;
  }
  const { name } = mark;
  return oneOf(DIAGRAM_DIRECTIVE_NAMES)(name) || isRetiredDiagram(name)
    ? { name, closing: mark.closing }
    : undefined;
};

/** `index` の開きのマーカーと同じ名前・同じ深さの閉じのマーカーの位置を返却する。無ければ `tokens.length` */
const findBlockClose = ({
  tokens,
  index,
  name,
}: {
  tokens: Token[];
  index: number;
  name: string;
}): number => {
  const level = tokens[index]?.level;
  for (let next = index + 1; next < tokens.length; next++) {
    const candidate = tokens[next];
    const close = candidate ? blockMark(candidate) : undefined;
    if (close?.closing && close.name === name && candidate?.level === level) {
      return next;
    }
  }
  return tokens.length;
};

/** Markdown の図の部品のマーカーと廃止した図の部品のマーカーの範囲ごとに、マーカーの名前・開きと閉じのマーカーの行の番号・`json` のコードブロックの中身を返却する（`buildDiagrams` と同じ範囲の読み込み方。埋め込んだ HTML の中の custom element は返却しない） */
export const findDiagramBlocks = (markdown: string): DiagramBlocks[] => {
  const tokens = new MarkdownIt({ html: true }).parse(markdown, {});
  const lines = markdown.split("\n");
  const lastLine = lines.at(-1) === "" ? lines.length - 1 : lines.length;
  const found: DiagramBlocks[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const mark = openBlockMark(token);
    if (!token || !mark) {
      continue;
    }
    const end = findBlockClose({ tokens, index, name: mark.name });
    const closeToken = tokens[end];
    found.push({
      directive: mark.name,
      line: (token.map?.[0] ?? 0) + 1,
      end: closeToken?.map ? closeToken.map[0] + 1 : lastLine,
      blocks: jsonBlocks(tokens.slice(index + 1, end)).map((block) =>
        block.replace(/\n$/, ""),
      ),
    });
    index = end;
  }
  return found;
};
