/** 再生の開始の指定を 1 回呼び、再生を始めるかを返却する。`false` を返却した場合と例外を投げた場合のみ始めず、例外は `console.error` に出す */
export const shouldAutoplay = (
  mediaAutoplay: (() => boolean) | undefined,
): boolean => {
  if (mediaAutoplay === undefined) {
    return true;
  }
  try {
    // 利用側の関数は型の検査を経ていないことがあり、何も返却しない関数も `true` として扱う
    const result: unknown = mediaAutoplay();
    return result !== false;
  } catch (error) {
    console.error(
      "[mdmark] 再生の開始の指定が例外を投げました",
      "mediaAutoplay",
      error,
    );
    return false;
  }
};
