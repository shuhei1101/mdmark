import { renderMarkdownValue } from "../markdown-value/markdown-value.part.ts";
import type { RenderEnv } from "../render/parser.ts";
import { type ResolveIdLink, resolveIdHref } from "../render/sanitize.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import type { MdmarkIndex } from "./index-shape.ts";
import { rebaseHref } from "./paths.ts";

/** 説明の出所。相対パスの基準と、文字の扱いを決める（`index` は索引、`glossary` は用語集の表、`alias` はエイリアス） */
export type DescriptionSource =
  | { kind: "index" }
  | { kind: "glossary"; docId: string }
  | { kind: "alias" };

/** 描く説明 */
export type DescriptionValue = {
  /** 記載した説明。`glossary` では文字のみの意味 */
  text: string;
  /** `glossary` の、記法を保った意味 */
  markdown?: string | undefined;
  /** 出所 */
  source: DescriptionSource;
};

/** 説明を HTML にする関数 */
export type DrawDescription = (value: DescriptionValue) => string;

/** `id:` で始まるリンク先を見分ける正規表現 */
const ID_LINK_PATTERN = /^id:/i;

/** 描く文書と索引から、同じ出所の同じ値を 1 回のみ描く関数を返却する */
export const createDescriptionDrawer = ({
  index,
  docId,
  resolveIdLink,
}: {
  /** 索引 */
  index?: MdmarkIndex | undefined;
  /** 描く文書の `id` */
  docId?: string | undefined;
  /** `id:` のリンク先を URL に変える利用側の関数 */
  resolveIdLink?: ResolveIdLink | undefined;
}): DrawDescription => {
  const pathOf = (id: string | undefined): string | undefined =>
    index?.docs.find((doc) => doc.id === id)?.path;
  const ownPath = pathOf(docId);
  const drawn = new Map<string, string>();

  /** 出所の基準で記載したリンク先を、描く文書からのリンク先にする */
  const rebase = ({
    href,
    source,
  }: {
    href: string;
    source: DescriptionSource;
  }): string => {
    if (source.kind === "alias") {
      return href;
    }
    if (source.kind === "index") {
      return rebaseHref({ href, basePath: undefined, ownPath });
    }
    const basePath = pathOf(source.docId);
    return source.docId === docId || basePath === undefined
      ? href
      : rebaseHref({ href, basePath, ownPath });
  };

  const draw: DrawDescription = ({ text, markdown, source }) => {
    if (source.kind === "glossary" && markdown === undefined) {
      return escapeHtml(text);
    }
    return renderMarkdownValue({
      markdown: markdown ?? text,
      resolveHref: (href) =>
        ID_LINK_PATTERN.test(href)
          ? resolveIdHref({ href, resolveIdLink })
          : rebase({ href, source }),
    });
  };

  return (value) => {
    const { text, markdown, source } = value;
    const key = JSON.stringify([
      source.kind,
      source.kind === "glossary" ? source.docId : "",
      markdown === undefined,
      markdown ?? text,
    ]);
    const found = drawn.get(key);
    if (found !== undefined) {
      return found;
    }
    const html = draw(value);
    drawn.set(key, html);
    return html;
  };
};

/** 描画の環境の説明を描く関数を返却する。無ければ作って `env` に入れ、1 回の描画の中で結果を共有する */
export const descriptionDrawerOf = (env: RenderEnv): DrawDescription => {
  env.drawDescription ??= createDescriptionDrawer({
    index: env.index,
    docId: env.docId,
    resolveIdLink: env.resolveIdLink,
  });
  return env.drawDescription;
};
