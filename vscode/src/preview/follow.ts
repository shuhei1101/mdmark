/** アクティブなエディタの文書へ、差分でないパネルの描く Markdown を替えるかを返却する。描いている Markdown と同じ文書には、切り替えに失敗したままのときだけ追従する */
export const shouldFollowEditor = ({
  languageId,
  uri,
  current,
  diffOriginal,
  switchFailed,
}: {
  languageId: string;
  uri: string;
  current: string;
  diffOriginal: string | undefined;
  switchFailed: boolean;
}): boolean =>
  languageId === "markdown" &&
  uri !== diffOriginal &&
  (uri !== current || switchFailed);
