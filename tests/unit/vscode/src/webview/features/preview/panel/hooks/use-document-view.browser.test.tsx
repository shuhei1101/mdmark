import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { defined } from "../../../../../../../../../src/shared/narrow.logic.ts";
import { unchecked } from "../../../../../../../../unchecked.ts";
import { createMdmark, renderMessage } from "../../../../webview-helpers.ts";

/** 描いた文書の hook を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadHook = () =>
  import(
    "../../../../../../../../../vscode/src/webview/features/preview/panel/hooks/use-document-view.ts"
  );

afterEach(() => {
  cleanup();
});

// 再描画しても同じ view で文書を残し、削除すると detach する（正常系）
test("test_use_document_view", async () => {
  // 準備: hook の ref を描く先の要素に指定する部品で描く
  const { useDocumentView } = await loadHook();
  const root = document.createElement("div");
  const { mdmark, record } = createMdmark();
  const views: Array<ReturnType<typeof useDocumentView>["view"]> = [];
  const Probe = () => {
    const { view, documentRef } = useDocumentView({ root });
    views.push(view);
    return <div ref={documentRef} />;
  };
  const { rerender, unmount } = render(<Probe />);
  rerender(<Probe />);
  rerender(<Probe />);
  // 実行
  const view = defined(views[0]);
  view.useMdmark(unchecked<never>(mdmark));
  view.render(renderMessage({ markdown: "# 本文" }));
  rerender(<Probe />);
  rerender(<Probe />);
  const destroyedBeforeUnmount = record.destroy.mock.calls.length;
  unmount();
  // 検証
  expect(new Set(views).size).toBe(1);
  expect(destroyedBeforeUnmount).toBe(0);
  expect(record.destroy).toHaveBeenCalledTimes(1);
});
