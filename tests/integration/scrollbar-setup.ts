import { beforeEach } from "vitest";
import { scrollbarWidth } from "./scrollbar.ts";

// スクロールバーを表示するプロジェクト（integration-browser-scrollbar）では、名前が _with_scrollbar で終わるテストだけを動かす
beforeEach((context) => {
  // 対象のテストは、スクロールバーが幅を占めないブラウザでは飛ばされる。どのテストも実行されないまま成功しないよう、先に失敗させる
  if (scrollbarWidth() === 0) {
    throw new Error(
      "スクロールバーが幅を占めていません。Chromium が --hide-scrollbars で起動していないかを確認してください。",
    );
  }
  if (!context.task.name.endsWith("_with_scrollbar")) {
    context.skip();
  }
});
