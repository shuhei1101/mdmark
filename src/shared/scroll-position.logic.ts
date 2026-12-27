import { isRecord } from "./narrow.logic.ts";

/** スクロール位置の扱いの指定（`<mdmark-table>` と `<mdmark-view>` の `scrollPosition`） */
export type MdmarkScrollPosition = {
  /** 表示する行か項目の範囲を表す文字列。前に描いた値と違うと、縦の位置を先頭へ戻す */
  resetKey?: string | undefined;
};

/** 誤りの指定の名前と、名前の後ろに続ける内容と修正方法 */
type ScrollPositionIssue = { name: string; reason: string };

/** `scrollPosition` を確認し、最初に見つけた誤りを返却する（誤りが無ければ `undefined`） */
export const checkScrollPosition = (
  value: unknown,
): ScrollPositionIssue | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    return {
      name: "scrollPosition",
      reason: " に `resetKey` を持つオブジェクトを指定してください。",
    };
  }
  const unknownKey = Object.keys(value).find((key) => key !== "resetKey");
  if (unknownKey !== undefined) {
    return {
      name: `scrollPosition.${unknownKey}`,
      reason: " は指定できません。`resetKey` を指定してください。",
    };
  }
  const resetKey = value["resetKey"];
  return resetKey === undefined || typeof resetKey === "string"
    ? undefined
    : {
        name: "scrollPosition.resetKey",
        reason: " に文字列を指定してください。",
      };
};
