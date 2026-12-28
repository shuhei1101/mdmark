/** 待ち始めてからこのミリ秒が経っても終わらない場合に、プレビューの読み込み中の表示と、書き出しの進捗の通知を出す */
export const LOADING_DELAY_MS = 1000;

/** 待ち始めた時刻から `LOADING_DELAY_MS` までの残りのミリ秒を返却する。過ぎていれば 0 */
export const remainingDelayMs = ({
  startedAt,
  now,
}: {
  /** 待ち始めた時刻（`Date.now()` の値） */
  startedAt: number;
  /** 今の時刻（`Date.now()` の値） */
  now: number;
}): number =>
  Math.min(LOADING_DELAY_MS, Math.max(0, startedAt + LOADING_DELAY_MS - now));

/** 進捗の通知を出す関数。`done` が解決したら閉じ、閉じ終えたら解決する */
export type ShowProgress = (done: Promise<void>) => PromiseLike<unknown>;

/** `LOADING_DELAY_MS` が経っても `finish` が呼ばれなければ `show` を 1 回呼び、`finish` で通知を閉じ終えるまで待つ */
export const startSlowProgress = ({
  show,
}: {
  show: ShowProgress;
}): { finish: () => Promise<void> } => {
  let close = (): void => undefined;
  const done = new Promise<void>((resolve) => {
    close = resolve;
  });
  let shown: PromiseLike<unknown> | undefined;
  const timer = setTimeout(() => {
    shown = show(done);
  }, LOADING_DELAY_MS);
  return {
    finish: async () => {
      clearTimeout(timer);
      close();
      await shown;
    },
  };
};
