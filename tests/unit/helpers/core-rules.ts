import MarkdownIt, {
  type MarkdownIt as MarkdownItParser,
  type StateCore,
  type Token,
} from "markdown-it";
import {
  resolveDocumentFeatures,
  takeMarks,
} from "../../../src/render/marks.ts";
import { createEnv } from "./env.ts";

/** マーカーを取得して機能を重ねた後に `rules` だけを適用した解析器で Markdown を解析し、トークンを返却する（`features` で機能を上書きする） */
export const parseWithRules = ({
  markdown,
  rules,
  features = {},
  plugins = [],
}: {
  markdown: string;
  rules: Array<(state: StateCore) => void>;
  features?: Record<string, boolean>;
  /** 解析器に追加する記法（脚注など） */
  plugins?: Array<(parser: MarkdownItParser) => void>;
}): Token[] => {
  const parser = new MarkdownIt({ html: true, linkify: true });
  for (const plugin of plugins) {
    plugin(parser);
  }
  parser.core.ruler.push("test_take_marks", takeMarks);
  parser.core.ruler.push("test_resolve_features", resolveDocumentFeatures);
  for (const [position, rule] of rules.entries()) {
    parser.core.ruler.push(`test_rule_${String(position)}`, rule);
  }
  const env = createEnv();
  env.defaults = { ...env.defaults, ...features };
  return parser.parse(markdown, env);
};

/** トークンと、その `inline` の子のトークンを、現れた順に全て返却する */
export const flattenTokens = (tokens: Token[]): Token[] => {
  return tokens.flatMap((token) => [token, ...(token.children ?? [])]);
};
