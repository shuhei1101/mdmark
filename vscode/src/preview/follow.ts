/** アクティブなエディタの文書へ、差分でないパネルの描く Markdown を替えるかを返却する */
export const shouldFollowEditor = (options: {
  languageId: string;
  uri: string;
  current: string;
  diffOriginal: string | undefined;
}): boolean =>
  options.languageId === "markdown" &&
  options.uri !== options.current &&
  options.uri !== options.diffOriginal;
