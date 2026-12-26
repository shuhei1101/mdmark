import { resolveConfig } from "../../../src/config.ts";
import type { MdmarkAlias } from "../../../src/knowledge/aliases.ts";
import type { MdmarkIndex } from "../../../src/knowledge/index-shape.ts";
import type { MdmarkReferences } from "../../../src/knowledge/references.ts";
import { renderDocument } from "../../../src/render/index.ts";
import { stripSourceLine } from "./source-line.ts";

/** 索引・描く文書の `id`・参照の表・エイリアス（どれも省ける） */
export type IndexOptions = {
  index?: MdmarkIndex;
  docId?: string;
  references?: MdmarkReferences;
  aliases?: MdmarkAlias[];
  /** 取り込む文書の表（`render` の `includes`） */
  includes?: Record<string, string>;
  /** まとめていない名前のアイコンの形状の表（`render` の `icons`） */
  icons?: Record<string, Array<[string, Record<string, string>]>>;
};

/** 機能のオン・オフを重ねた設定で Markdown を描き、元の行番号の属性を除いた HTML と機能を返却する */
export const renderDoc = ({
  markdown,
  features = {},
  indexOptions = {},
  breaks,
  headingIds,
}: {
  markdown: string;
  features?: Record<string, boolean>;
  indexOptions?: IndexOptions;
  /** 1 つの改行を `<br />` として描くか（`render` の `breaks`） */
  breaks?: boolean;
  /** 見出しの ID を出力するか（`render` の `headingIds`） */
  headingIds?: boolean;
}): ReturnType<typeof renderDocument> => {
  const config = resolveConfig({ config: { features } });
  const rendered = renderDocument({
    markdown,
    config,
    breaks,
    headingIds,
    ...indexOptions,
  });
  return { ...rendered, html: stripSourceLine(rendered.html) };
};
