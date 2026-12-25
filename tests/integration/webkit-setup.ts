import { beforeEach } from "vitest";

// WebKit のプロジェクト（integration-browser-webkit）では、名前が _across_browsers で終わるテストだけを動かす
beforeEach((context) => {
  if (!context.task.name.endsWith("_across_browsers")) {
    context.skip();
  }
});
