import { afterEach, expect, test, vi } from "vitest";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import type { ZoomControl } from "../../../../src/shared/zoom.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { countLayouts } from "../../helpers/layout-steps.ts";

/** はみ出すラベルの計測を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadOverflow = () =>
  import("../../../../src/diagram/label-overflow.interact.ts");

const controllers: AbortController[] = [];

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.abort();
  removeRoots();
  vi.restoreAllMocks();
});

type Box = { left: number; top: number; width: number; height: number };

/** 位置と大きさを決めたラベル */
const labelHtml = ({ left, top, width, height }: Box): string =>
  `<span class="mdmark-diagram-label" style="position:absolute;left:${String(left)}px;top:${String(top)}px;width:${String(width)}px;height:${String(height)}px"></span>`;

/** 図の中に収まるラベル */
const INSIDE: Box = { left: 100, top: 50, width: 80, height: 20 };
/** 左へ 30px はみ出すラベル */
const LEFT: Box = { left: -30, top: 50, width: 80, height: 20 };

/** 幅 400px・高さ 200px の図の枠 */
const figureHtml = (html: string): string =>
  `<figure class="mdmark-diagram" data-diagram="map"><div class="mdmark-diagram-stage" style="position:absolute;left:100px;top:100px;transform-origin:0 0;width:400px;height:200px">${html}</div></figure>`;

/** 図の枠と図の本体を配置する */
const setUp = (html: string) => {
  const root = createRootFromHtml(figureHtml(html));
  const figure = root.querySelector<HTMLElement>("figure");
  const stage = root.querySelector<HTMLElement>(".mdmark-diagram-stage");
  if (!figure || !stage) throw new Error("図の枠が無い");
  return { root, figure, stage };
};

/** `setInsetSteps` に指定された値を記録する倍率の操作 */
const recordZoom = () => {
  const calls: Array<Parameters<ZoomControl["setInsetSteps"]>[0]> = [];
  const zoom: Pick<ZoomControl, "setInsetSteps"> = {
    // 工程を持たない処理
    // biome-ignore lint/correctness/useYield: 記録のみをする代わりの処理
    setInsetSteps: function* (args) {
      calls.push(args);
    },
  };
  return { calls, zoom };
};

/** 計測を付ける */
const attach = async (html: string) => {
  const { attachLabelOverflowSteps } = await loadOverflow();
  const { root, figure, stage } = setUp(html);
  const { calls, zoom } = recordZoom();
  const controller = new AbortController();
  controllers.push(controller);
  runLayoutSteps([
    attachLabelOverflowSteps({
      figure,
      stage,
      zoom,
      signal: controller.signal,
    }),
  ]);
  return { root, figure, stage, calls, controller };
};

/** 監視の通知と、その後の計測が終わるまで待つ */
const settle = async (): Promise<void> => {
  for (let frame = 0; frame < 3; frame += 1)
    await new Promise((resolve) => requestAnimationFrame(resolve));
};

// 四方へはみ出す（正常系）
test("test_measure_label_overflow", async () => {
  // 準備: 左へ 30px・上へ 10px、右へ 50px、下へ 5px はみ出す
  const { measureLabelOverflow } = await loadOverflow();
  const { stage } = setUp(
    [
      labelHtml({ left: -30, top: -10, width: 80, height: 20 }),
      labelHtml({ left: -5, top: 50, width: 80, height: 20 }),
      labelHtml({ left: 370, top: 185, width: 80, height: 20 }),
    ].join(""),
  );
  // 実行・検証: 最も外側のラベルの端に、図の端の余白 24px を加える
  expect(measureLabelOverflow(stage)).toEqual({
    left: 54,
    right: 74,
    top: 34,
    bottom: 29,
  });
});

// はみ出さない（正常系）
test("test_measure_label_overflow_when_inside", async () => {
  // 準備: 図の端に接するラベルを含む
  const { measureLabelOverflow } = await loadOverflow();
  const { stage } = setUp(
    labelHtml({ left: 0, top: 0, width: 400, height: 200 }),
  );
  // 実行・検証
  expect(measureLabelOverflow(stage)).toEqual({
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  });
});

// 倍率の影響を除く（正常系）
test("test_measure_label_overflow_when_scaled", async () => {
  // 準備
  const { measureLabelOverflow } = await loadOverflow();
  const { stage } = setUp(labelHtml(LEFT));
  stage.style.transform = "scale(2)";
  // 実行・検証
  expect(measureLabelOverflow(stage)?.left).toBe(54);
});

// 表示していないラベルは含めない（正常系）
test("test_measure_label_overflow_when_hidden_label", async () => {
  // 準備
  const { measureLabelOverflow } = await loadOverflow();
  const { stage } = setUp(labelHtml(LEFT));
  const label = stage.querySelector<HTMLElement>(".mdmark-diagram-label");
  if (label) label.style.display = "none";
  // 実行・検証
  expect(measureLabelOverflow(stage)?.left).toBe(0);
});

// 図の幅が 0（異常系）
test("test_measure_label_overflow_when_no_width", async () => {
  // 準備
  const { measureLabelOverflow } = await loadOverflow();
  const { figure, stage } = setUp(labelHtml(LEFT));
  figure.style.display = "none";
  // 実行・検証
  expect(measureLabelOverflow(stage)).toBeUndefined();
});

// 図の枠へ通知する（正常系）
test("test_notify_diagram_move", async () => {
  // 準備
  const { DIAGRAM_MOVE_EVENT, notifyDiagramMove } = await loadOverflow();
  const { figure } = setUp("");
  const details: unknown[] = [];
  figure.addEventListener(DIAGRAM_MOVE_EVENT, (event) => {
    if (event instanceof CustomEvent) details.push(event.detail);
  });
  // 実行
  notifyDiagramMove({ figure, phase: "start" });
  notifyDiagramMove({ figure, phase: "end" });
  // 検証
  expect(details).toEqual([{ phase: "start" }, { phase: "end" }]);
});

// 付けたときに測る（正常系）
test("test_attach_label_overflow_steps", async () => {
  // 準備・実行
  const { stage, calls } = await attach(labelHtml(LEFT));
  // 検証
  expect(calls).toEqual([
    { inset: { left: 54, right: 0, top: 0, bottom: 0 }, keep: false },
  ]);
  expect(stage.style.getPropertyValue("--mdmark-diagram-inset-left")).toBe(
    "54px",
  );
  expect(stage.style.getPropertyValue("--mdmark-diagram-inset-right")).toBe(
    "0px",
  );
});

// 中身の差し替え（正常系）
test("test_attach_label_overflow_steps_when_redrawn", async () => {
  // 準備
  const { stage, calls } = await attach(labelHtml(INSIDE));
  await settle();
  // 実行
  stage.innerHTML = labelHtml(LEFT);
  await settle();
  // 検証
  expect(calls.at(-1)).toEqual({
    inset: { left: 54, right: 0, top: 0, bottom: 0 },
    keep: false,
  });
});

// ラベルの大きさの変化（正常系）
test("test_attach_label_overflow_steps_when_label_resized", async () => {
  // 準備
  const { stage, calls } = await attach(labelHtml(INSIDE));
  await settle();
  // 実行
  const label = stage.querySelector<HTMLElement>(".mdmark-diagram-label");
  if (label) label.style.width = "350px";
  await settle();
  // 検証: 右の端が 450px で、50px はみ出す
  expect(calls.at(-1)?.inset.right).toBe(74);
});

// 図の幅が 0 の間は測らず、表示された時点で測る（正常系）
test("test_attach_label_overflow_steps_when_shown", async () => {
  // 準備
  const { attachLabelOverflowSteps } = await loadOverflow();
  const { figure, stage } = setUp(labelHtml(LEFT));
  figure.style.display = "none";
  const { calls, zoom } = recordZoom();
  const controller = new AbortController();
  controllers.push(controller);
  runLayoutSteps([
    attachLabelOverflowSteps({
      figure,
      stage,
      zoom,
      signal: controller.signal,
    }),
  ]);
  await settle();
  const before = calls.length;
  // 実行
  figure.style.display = "";
  await settle();
  // 検証
  expect(before).toBe(0);
  expect(calls.at(-1)?.inset.left).toBe(54);
});

// 動かしている間は測らず、離した後に位置と倍率を保って測る（正常系）
test("test_attach_label_overflow_steps_when_moving", async () => {
  // 準備
  const { notifyDiagramMove } = await loadOverflow();
  const { figure, stage, calls } = await attach(labelHtml(INSIDE));
  await settle();
  const before = calls.length;
  // 実行
  notifyDiagramMove({ figure, phase: "start" });
  stage.innerHTML = labelHtml(LEFT);
  await settle();
  const moving = calls.length;
  notifyDiagramMove({ figure, phase: "end" });
  await settle();
  // 検証
  expect(moving).toBe(before);
  expect(calls[before]).toEqual({
    inset: { left: 54, right: 0, top: 0, bottom: 0 },
    keep: true,
  });
});

// 離した後の差し替えでは、位置と倍率を保つ指定を引き継がない（正常系）
test("test_attach_label_overflow_steps_when_redrawn_after_move", async () => {
  // 準備
  const { notifyDiagramMove } = await loadOverflow();
  const { figure, stage, calls } = await attach(labelHtml(INSIDE));
  notifyDiagramMove({ figure, phase: "start" });
  notifyDiagramMove({ figure, phase: "end" });
  await settle();
  // 実行
  stage.innerHTML = labelHtml(LEFT);
  await settle();
  // 検証
  expect(calls.at(-1)?.keep).toBe(false);
  expect(calls.at(-1)?.inset.left).toBe(54);
});

// 監視を解除する（正常系）
test("test_attach_label_overflow_steps_when_aborted", async () => {
  // 準備
  const { stage, calls, controller } = await attach(labelHtml(INSIDE));
  await settle();
  const before = calls.length;
  // 実行
  controller.abort();
  stage.innerHTML = labelHtml(LEFT);
  await settle();
  // 検証
  expect(calls).toHaveLength(before);
});

// 同じ時点に集まった図をまとめて測る（正常系）
test("test_attach_label_overflow_steps_when_many", async () => {
  // 準備: 計測のたびに中身の大きさを書き込む図を 1 件と 8 件並べ、増えたレイアウトの計算の回数を比べる
  const { attachLabelOverflowSteps } = await loadOverflow();
  const countOf = async (total: number): Promise<number> => {
    const root = createRootFromHtml(
      Array.from({ length: total }, () => figureHtml(labelHtml(INSIDE))).join(
        "",
      ),
    );
    const controller = new AbortController();
    controllers.push(controller);
    const stages = [
      ...root.querySelectorAll<HTMLElement>(".mdmark-diagram-stage"),
    ];
    runLayoutSteps(
      stages.map((stage) => {
        const figure = stage.closest<HTMLElement>("figure") ?? stage;
        const zoom: Pick<ZoomControl, "setInsetSteps"> = {
          setInsetSteps: function* ({ inset }) {
            stage.style.paddingLeft = `${String(inset.left)}px`;
            yield "read";
            stage.getBoundingClientRect();
          },
        };
        return attachLabelOverflowSteps({
          figure,
          stage,
          zoom,
          signal: controller.signal,
        });
      }),
    );
    await settle();
    // 実行
    const { layouts } = await countLayouts(async () => {
      for (const stage of stages) stage.innerHTML = labelHtml(LEFT);
      await settle();
    });
    controller.abort();
    root.remove();
    return layouts;
  };
  const single = await countOf(1);
  const many = await countOf(8);
  // 検証
  expect(many).toBe(single);
});
