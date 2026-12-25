/** 範囲の中のフォーカスできる要素の情報 */
export type FocusItem = {
  /** 小文字のタグ名 */
  tag: string;
  /** 読み上げ用の名前（無ければ空の文字） */
  name: string;
};

/** 前の並びのうち今も残るキーを、同じキー・後ろの近い順・前の近い順に並べて返却する */
export const nearestKeys = ({
  key,
  before,
  after,
}: {
  key: string;
  before: string[];
  after: string[];
}): string[] => {
  const position = before.indexOf(key);
  const ordered =
    position === -1
      ? [key]
      : [...before.slice(position), ...before.slice(0, position).reverse()];
  const remaining = new Set(after);
  return ordered.filter((candidate) => remaining.has(candidate));
};

/** タグ名と名前が同じか */
const isSameItem = (...[one, other]: [FocusItem, FocusItem]): boolean =>
  one.tag === other.tag && one.name === other.name;

/** タグ名と名前が同じ要素のうち、同じ要素の中での順番が同じものの位置（1 つのみなら順番を問わない） */
const sameItemIndex = ({
  item,
  before,
  index,
  after,
}: {
  item: FocusItem;
  before: FocusItem[];
  index: number;
  after: FocusItem[];
}): number | undefined => {
  const matches = after.flatMap((...[other, position]) =>
    isSameItem(other, item) ? [position] : [],
  );
  const order = before
    .slice(0, index)
    .filter((other) => isSameItem(other, item)).length;
  return matches.length === 1 ? matches[0] : matches[order];
};

/** 前の範囲の要素の並びと今の範囲の要素の並びから、フォーカスを戻す要素の位置を決める。対応する要素が無ければ `undefined` */
export const matchingItemIndex = ({
  before,
  index,
  after,
}: {
  before: FocusItem[];
  index: number;
  after: FocusItem[];
}): number | undefined => {
  const item = before[index];
  if (!item) {
    return undefined;
  }
  const same =
    item.name === ""
      ? undefined
      : sameItemIndex({ item, before, index, after });
  if (same !== undefined) {
    return same;
  }
  const candidate = after[index];
  if (before.length !== after.length || candidate?.tag !== item.tag) {
    return undefined;
  }
  // 前の範囲の別の順番にある要素は、別の操作の要素とみなす
  const isOther =
    candidate.name !== "" &&
    before.some(
      (...[other, position]) =>
        position !== index && isSameItem(other, candidate),
    );
  return isOther ? undefined : index;
};
