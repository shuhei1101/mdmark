import { setupWorker } from "msw/browser";
import { afterEach, test as base, beforeEach, expect } from "vitest";

/** MSW の Service Worker（ハンドラは各テストが `worker.use` で追加する） */
const worker = setupWorker();

/** ハンドラに該当せず、テストのサーバーの外へ出た要求の URL */
const externalUrls: string[] = [];

// 読み込んだテストファイルの各テストの間だけ Service Worker を動かす
beforeEach(async () => {
  externalUrls.length = 0;
  await worker.start({
    quiet: true,
    onUnhandledFrame: ({ frame }) => {
      if (frame.protocol !== "http") {
        return;
      }
      const { url } = frame.data.request;
      if (new URL(url).origin !== window.location.origin) {
        externalUrls.push(url);
      }
    },
  });
});
afterEach(() => {
  worker.resetHandlers();
  void worker.stop();
  // 応答が外部の速さに左右されるテストを残さない
  expect(externalUrls).toEqual([]);
});

/** テストの引数で MSW の Service Worker を受け取れる `test` */
export const test = base.extend<{ worker: typeof worker }>({ worker });
