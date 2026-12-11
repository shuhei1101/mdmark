/** `null` でも `undefined` でもないことを確認して返却する。どちらかなら、作りの誤りとして例外を投げる */
export const defined = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) {
    throw new Error("値がありません");
  }
  return value;
};
