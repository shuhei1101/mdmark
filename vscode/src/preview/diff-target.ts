/** 差分ビューの変更前と変更後の URI の文字列 */
export type DiffTarget = {
  /** 変更前の URI */
  original: string;
  /** 変更後の URI */
  modified: string;
};

/** アクティブなタブが差分ビューで、`uri` が無いか変更前・変更後のどちらかと同じとき、差分のパネルで開く変更前・変更後を返却する。それ以外は `undefined` */
export const pickDiffTarget = (options: {
  /** アクティブなタブの `TabInputTextDiff` の変更前・変更後（差分ビューでなければ `undefined`） */
  tab: DiffTarget | undefined;
  /** コマンドに指定された URI */
  uri: string | undefined;
}): DiffTarget | undefined => {
  const { tab, uri } = options;
  if (tab === undefined) {
    return undefined;
  }
  if (uri !== undefined && uri !== tab.original && uri !== tab.modified) {
    return undefined;
  }
  return { original: tab.original, modified: tab.modified };
};

/** 差分のパネルのキー。差分のパネルを変更前と変更後の組ごとに持つ */
export const panelKey = (options: {
  /** 変更後の Markdown の URI */
  uri: string;
  /** 変更前の URI */
  original: string;
}): string => {
  const { uri, original } = options;
  return `diff:${original}|${uri}`;
};
