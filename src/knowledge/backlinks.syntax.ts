import type { StateCore } from "markdown-it";
import { envOf, featureOn, ownBlock } from "../shared/tokens.syntax.ts";
import { renderBacklinks } from "./backlinks.part.ts";
import { readRelated } from "./index-shape.ts";
import { fileTitle, relativeHref } from "./paths.ts";

/** 関連文書の一覧のタイトルの `id`（ページで一意にするのは `attachTermTips`） */
const TITLE_ID = "mdmark-backlinks-title";

/** `backlinks` がオンで描く文書を参照している文書があれば、本文の末尾に関連文書の一覧を追加する */
export const backlinksRule = (state: StateCore): void => {
  const env = envOf(state);
  const { index, docId } = env;
  if (
    !featureOn({ state, name: "backlinks" }) ||
    !index ||
    docId === undefined
  ) {
    return;
  }
  // 参照の表があればその被参照、無ければ索引の `related` の相手に描く文書を持つ文書
  const ids =
    env.mdmarkReferences?.backlinks[docId] ??
    index.docs
      .filter((doc) =>
        (doc.related ?? []).some((item) => readRelated(item).to === docId),
      )
      .map((doc) => doc.id);
  const ownPath = index.docs.find((doc) => doc.id === docId)?.path;
  const docs = [...new Set(ids)]
    .filter((id) => id !== docId)
    .flatMap((id) => index.docs.filter((doc) => doc.id === id))
    .map((doc) => ({
      title: doc.title ?? fileTitle(doc.path),
      href: relativeHref({ fromPath: ownPath, toPath: doc.path }),
    }));
  const html = renderBacklinks({ id: TITLE_ID, docs });
  if (html !== "") {
    state.tokens.push(ownBlock({ state, html }));
  }
};
