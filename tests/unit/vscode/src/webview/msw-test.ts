import { setupWorker } from "msw/browser";
import { afterEach, test as base, beforeEach, expect } from "vitest";

/** MSW の Service Worker（ハンドラは各テストが `worker.use` で追加する） */
const worker = setupWorker();

/** 配布物の配信元（jsDelivr） */
const DIST_ORIGIN = "https://cdn.jsdelivr.net";

/** ハンドラに該当せず、配布物の配信元へ出た要求の URL */
const unhandledUrls: string[] = [];

// 読み込んだテストファイルの各テストの間だけ Service Worker を動かす
beforeEach(async () => {
  unhandledUrls.length = 0;
  await worker.start({
    quiet: true,
    onUnhandledFrame: ({ frame }) => {
      if (frame.protocol !== "http") {
        return;
      }
      const { url } = frame.data.request;
      if (new URL(url).origin === DIST_ORIGIN) {
        unhandledUrls.push(url);
      }
    },
  });
});
afterEach(() => {
  worker.resetHandlers();
  void worker.stop();
  // 配布物の要求は、外部へ出さずにハンドラで応答する
  expect(unhandledUrls).toEqual([]);
});

/** テストの引数で MSW の Service Worker を受け取れる `test` */
export const test = base.extend<{ worker: typeof worker }>({ worker });
