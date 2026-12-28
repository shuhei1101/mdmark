import { configure } from "@testing-library/react";
import { setupWorker } from "msw/browser";
import { afterEach, test as base, beforeEach, expect } from "vitest";
import { WAIT_TIMEOUT_MS } from "../../../../timeouts.ts";

// Testing Library の `findBy*`・`waitFor` の既定（1 秒）を、ほかの条件の待ちと同じ値にする
configure({ asyncUtilTimeout: WAIT_TIMEOUT_MS });

/** MSW の Service Worker（ハンドラは各テストが `worker.use` で追加する） */
const worker = setupWorker();

/** 配布物の配信元（jsDelivr） */
const DIST_ORIGIN = "https://cdn.jsdelivr.net";

/** ハンドラに該当せず、配布物の配信元へ出た要求の URL */
const unhandledUrls: string[] = [];
worker.events.on("request:unhandled", ({ request }) => {
  if (new URL(request.url).origin === DIST_ORIGIN) {
    unhandledUrls.push(request.url);
  }
});

// 読み込んだテストファイルの各テストの間だけ Service Worker を動かす
beforeEach(async () => {
  unhandledUrls.length = 0;
  await worker.start({ quiet: true, onUnhandledFrame: "bypass" });
});
afterEach(() => {
  worker.resetHandlers();
  void worker.stop();
  // 配布物の要求は、外部へ出さずにハンドラで応答する
  expect(unhandledUrls).toEqual([]);
});

/** テストの引数で MSW の Service Worker を受け取れる `test` */
export const test = base.extend<{ worker: typeof worker }>({ worker });
