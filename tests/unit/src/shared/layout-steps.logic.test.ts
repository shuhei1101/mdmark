import { expect, test } from "vitest";
import type * as LayoutStepsLogicModule from "../../../../src/shared/layout-steps.logic.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 工程の種類 */
type StepKind = "write" | "read";

/** 処理を書き込みと読み取りにまとめて進める処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSteps = () =>
  loadSource(
    import.meta.glob<typeof LayoutStepsLogicModule>(
      "../../../../src/shared/layout-steps.logic.ts",
    ),
  );

/** 工程ごとに名前と工程の番号を `log` に記録し、名前を返却する処理。`rest` は 2 つ目からの工程の種類（1 つ目は書き込み） */
const recordSteps = function* ({
  name,
  rest,
  log,
}: {
  name: string;
  rest: StepKind[];
  log: string[];
}): Generator<StepKind, string, void> {
  log.push(`${name}1`);
  for (const [index, kind] of rest.entries()) {
    yield kind;
    log.push(`${name}${String(index + 2)}`);
  }
  return name;
};

// 全ての処理の書き込みを終えてから、全ての処理の読み取りへ進む（正常系）
test("test_run_layout_steps", async () => {
  // 準備
  const { runLayoutSteps } = await loadSteps();
  const log: string[] = [];
  // 実行
  runLayoutSteps([
    recordSteps({ name: "a", rest: ["read", "write"], log }),
    recordSteps({ name: "b", rest: ["read", "write"], log }),
  ]);
  // 検証
  expect(log).toEqual(["a1", "b1", "a2", "b2", "a3", "b3"]);
});

// 工程の数と種類の並びが違う処理でも、書き込みと読み取りを交互に実行しない（正常系）
test("test_run_layout_steps_when_kinds_differ", async () => {
  // 準備
  const { runLayoutSteps } = await loadSteps();
  const log: string[] = [];
  // 実行
  runLayoutSteps([
    recordSteps({ name: "a", rest: ["read", "write", "read"], log }),
    recordSteps({ name: "b", rest: ["read", "read"], log }),
    recordSteps({ name: "c", rest: ["write", "read"], log }),
  ]);
  // 検証
  expect(log).toEqual([
    "a1",
    "b1",
    "c1",
    "c2",
    "a2",
    "b2",
    "c3",
    "b3",
    "a3",
    "a4",
  ]);
});

// 工程の数が違う処理の戻り値を並びの順で返却する（正常系）
test("test_run_layout_steps_when_lengths_differ", async () => {
  // 準備
  const { runLayoutSteps } = await loadSteps();
  const log: string[] = [];
  // 実行
  const results = runLayoutSteps([
    recordSteps({ name: "a", rest: [], log }),
    recordSteps({ name: "b", rest: ["read", "write"], log }),
    recordSteps({ name: "c", rest: ["read"], log }),
  ]);
  // 検証
  expect(results).toEqual(["a", "b", "c"]);
});

// 処理が無ければ空の配列を返却する（正常系）
test("test_run_layout_steps_when_empty", async () => {
  // 準備
  const { runLayoutSteps } = await loadSteps();
  // 実行
  const results = runLayoutSteps([]);
  // 検証
  expect(results).toEqual([]);
});

// まとめた処理どうしをまとめても、書き込みと読み取りを交互に実行しない（正常系）
test("test_join_layout_steps_when_nested", async () => {
  // 準備
  const { joinLayoutSteps, runLayoutSteps } = await loadSteps();
  const log: string[] = [];
  const stepsOf = (name: string) =>
    recordSteps({ name, rest: ["read", "write"], log });
  // 実行
  const results = runLayoutSteps([
    joinLayoutSteps([stepsOf("a"), stepsOf("b")]),
    joinLayoutSteps([stepsOf("c"), stepsOf("d")]),
  ]);
  // 検証
  expect(log).toEqual(
    ["1", "2", "3"].flatMap((step) =>
      ["a", "b", "c", "d"].map((name) => `${name}${step}`),
    ),
  );
  expect(results).toEqual([
    ["a", "b"],
    ["c", "d"],
  ]);
});

// 次に進める処理が無い種類は yield しない（正常系）
test("test_join_layout_steps_when_kinds_skipped", async () => {
  // 準備
  const { joinLayoutSteps } = await loadSteps();
  // 実行
  const [writeOnly, writeAndRead] = [[], ["read" as const]].map((rest) => [
    ...joinLayoutSteps([recordSteps({ name: "a", rest, log: [] })]),
  ]);
  // 検証
  expect(writeOnly).toEqual([]);
  expect(writeAndRead).toEqual(["read"]);
});

// 処理が投げた例外をそのまま送出し、残りの処理を進めない（異常系）
test("test_join_layout_steps_when_failed", async () => {
  // 準備
  const { joinLayoutSteps, runLayoutSteps } = await loadSteps();
  const error = new Error("計測の失敗");
  const log: string[] = [];
  const failing = function* (): Generator<StepKind, string, void> {
    yield "read";
    throw error;
  };
  // 実行・検証
  expect(() =>
    runLayoutSteps([
      joinLayoutSteps([
        failing(),
        recordSteps({ name: "b", rest: ["read", "write"], log }),
      ]),
    ]),
  ).toThrow(error);
  expect(log).toEqual(["b1"]);
});

// 例外を投げた処理だけを終えて通知し、ほかの処理を最後まで進める（正常系）
test("test_guard_steps", async () => {
  // 準備
  const { guardSteps, runLayoutSteps } = await loadSteps();
  const error = new Error("計測の失敗");
  const failures: unknown[] = [];
  const log: string[] = [];
  const failing = function* (): Generator<StepKind, string, void> {
    yield "read";
    throw error;
  };
  // 実行
  runLayoutSteps(
    [failing(), recordSteps({ name: "b", rest: ["read", "write"], log })].map(
      (steps) =>
        guardSteps({ steps, onError: (thrown) => failures.push(thrown) }),
    ),
  );
  // 検証
  expect(failures).toEqual([error]);
  expect(log).toEqual(["b1", "b2", "b3"]);
});
