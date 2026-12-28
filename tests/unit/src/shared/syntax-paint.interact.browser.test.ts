import { expect, test } from "vitest";
import type * as SyntaxPaintModule from "../../../../src/shared/syntax-paint.interact.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 色分けの前後の通知を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSyntaxPaint = () =>
  loadSource(
    import.meta.glob<typeof SyntaxPaintModule>(
      "../../../../src/shared/syntax-paint.interact.ts",
    ),
  );

/** 祖先の要素で 2 つの通知を記録する、色分けする要素を作る */
const createRecorded = async (): Promise<{
  root: HTMLElement;
  records: string[];
}> => {
  const { SYNTAX_PAINT_END, SYNTAX_PAINT_START } = await loadSyntaxPaint();
  const parent = document.createElement("div");
  const root = document.createElement("div");
  parent.append(root);
  const records: string[] = [];
  parent.addEventListener(SYNTAX_PAINT_START, () => {
    records.push("start");
  });
  parent.addEventListener(SYNTAX_PAINT_END, () => {
    records.push("end");
  });
  return { root, records };
};

// 置き換えの前後に祖先へ通知する（正常系）
test("test_paint_syntax", async () => {
  // 準備
  const { paintSyntax } = await loadSyntaxPaint();
  const { root, records } = await createRecorded();
  // 実行
  paintSyntax({
    root,
    paint: () => {
      records.push("paint");
    },
  });
  // 検証
  expect(records).toEqual(["start", "paint", "end"]);
});

// 置き換えが失敗しても終了を通知する（異常系）
test("test_paint_syntax_when_thrown", async () => {
  // 準備
  const { paintSyntax } = await loadSyntaxPaint();
  const { root, records } = await createRecorded();
  const error = new Error("置き換えの失敗");
  // 実行・検証
  expect(() => {
    paintSyntax({
      root,
      paint: () => {
        throw error;
      },
    });
  }).toThrow(error);
  expect(records).toEqual(["start", "end"]);
});
