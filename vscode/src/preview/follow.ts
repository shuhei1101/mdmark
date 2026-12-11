/** アクティブなエディタの文書へ、差分でないパネルの描く Markdown を替えるかを返却する */
export const shouldFollowEditor = ({
  languageId,
  uri,
  current,
  diffOriginal,
}: {
  languageId: string;
  uri: string;
  current: string;
  diffOriginal: string | undefined;
}): boolean =>
  languageId === "markdown" && uri !== current && uri !== diffOriginal;
