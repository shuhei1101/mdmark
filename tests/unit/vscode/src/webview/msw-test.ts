import { setupWorker } from "msw/browser";
import { afterEach, test as base, beforeEach } from "vitest";

/** MSW の Service Worker（ハンドラは各テストが `worker.use` で追加する） */
const worker = setupWorker();

// 読み込んだテストファイルの各テストの間だけ Service Worker を動かす
beforeEach(async () => {
  await worker.start({ quiet: true, onUnhandledFrame: "bypass" });
});
afterEach(() => {
  worker.resetHandlers();
  void worker.stop();
});

/** テストの引数で MSW の Service Worker を受け取れる `test` */
export const test = base.extend<{ worker: typeof worker }>({ worker });
