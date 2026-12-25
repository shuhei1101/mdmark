import { beforeEach } from "vitest";

// ブラウザで動作が違う処理を確かめるプロジェクト（integration-browser-webkit・integration-browser-tap）では、名前が _across_browsers で終わるテストだけを動かす
beforeEach((context) => {
  if (!context.task.name.endsWith("_across_browsers")) {
    context.skip();
  }
});
