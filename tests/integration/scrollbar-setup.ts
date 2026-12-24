import { beforeEach } from "vitest";

// スクロールバーを表示するプロジェクト（integration-browser-scrollbar）では、名前が _with_scrollbar で終わるテストだけを動かす
beforeEach((context) => {
  if (!context.task.name.endsWith("_with_scrollbar")) {
    context.skip();
  }
});
