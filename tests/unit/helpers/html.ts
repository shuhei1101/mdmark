/** HTML の中の開始タグを、現れた順に全て返却する */
export const startTags = (html: string): string[] => {
  return html.match(/<[a-zA-Z][^>]*>/g) ?? [];
};

/** `needle` を含む最初の開始タグを返却する（無ければ例外） */
export const findTag = ({
  html,
  needle,
}: {
  html: string;
  needle: string;
}): string => {
  const tag = startTags(html).find((candidate) => candidate.includes(needle));
  if (tag === undefined) {
    throw new Error(`開始タグが無い: ${needle}`);
  }
  return tag;
};

/** `needle` を含む開始タグを全て返却する */
export const findTags = ({
  html,
  needle,
}: {
  html: string;
  needle: string;
}): string[] => {
  return startTags(html).filter((candidate) => candidate.includes(needle));
};

/** 開始タグのタグ名を返却する */
const tagName = (tag: string): string => {
  const name = /^<([a-zA-Z0-9]+)/.exec(tag)?.[1];
  if (name === undefined) {
    throw new Error(`タグ名が読み込めない: ${tag}`);
  }
  return name;
};

/** `needle` を含む最初の開始タグの要素の中身を、同じ名前の入れ子を数えて返却する */
export const innerHtml = ({
  html,
  needle,
}: {
  html: string;
  needle: string;
}): string => {
  const tag = findTag({ html, needle });
  const name = tagName(tag);
  const start = html.indexOf(tag) + tag.length;
  const pattern = new RegExp(`<${name}\\b[^>]*>|</${name}>`, "g");
  pattern.lastIndex = start;
  let depth = 1;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) {
      return html.slice(start, match.index);
    }
  }
  throw new Error(`閉じタグが無い: ${tag}`);
};

/** `needle` を含む最初の開始タグから、その要素の閉じタグまでを返却する */
export const outerHtml = ({
  html,
  needle,
}: {
  html: string;
  needle: string;
}): string => {
  const tag = findTag({ html, needle });
  return `${tag}${innerHtml({ html, needle })}</${tagName(tag)}>`;
};

/** タグを取り除き、`&lt;`・`&gt;`・`&amp;` を文字に戻して、画面に出る文字だけにする */
export const plainText = (html: string): string => {
  return html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
};

/** 正規表現（`g` 付き）に合う文字列を全て返却する（合わなければ空） */
export const matches = ({
  text,
  pattern,
}: {
  text: string;
  pattern: RegExp;
}): string[] => {
  return text.match(pattern) ?? [];
};
