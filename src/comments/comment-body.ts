import { renderMarkdownValue } from "../markdown-value/markdown-value.part.ts";
import { type ResolveIdLink, resolveIdHref } from "../render/sanitize.ts";
import type { DrawCommentBody } from "./comment.part.ts";

// `dist/comments.js` に Markdown の処理を含めないため、`src/comments/index.ts` から import せず、`dist/index.js` に入る呼び出し元が作って指定する
/** コメントの本文を Markdown で描く関数を作る。段落の中の改行を保ち、`id:` のリンク先のみを利用側の関数で解決する */
export const createCommentBodyDrawer = ({
  resolveIdLink,
}: {
  /** `id:` のリンク先を URL に変える利用側の関数。省くと、`id:` のリンクは文字のみになる */
  resolveIdLink?: ResolveIdLink | undefined;
} = {}): DrawCommentBody => {
  return (body) =>
    renderMarkdownValue({
      markdown: body,
      breaks: true,
      resolveHref: (href) =>
        /^id:/i.test(href) ? resolveIdHref({ href, resolveIdLink }) : href,
    });
};
