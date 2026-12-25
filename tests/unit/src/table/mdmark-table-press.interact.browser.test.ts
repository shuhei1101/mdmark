import { afterEach, expect, test, vi } from "vitest";
import type * as TablePressModule from "../../../../src/table/mdmark-table-press.interact.ts";
import { elementOf } from "../../../checked.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { holdMouse, pressMouse, releaseMouse } from "../../helpers/mouse.ts";

/** 編集中の押下の監視を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPress = () =>
  loadSource(
    import.meta.glob<typeof TablePressModule>(
      "../../../../src/table/mdmark-table-press.interact.ts",
    ),
  );

const stops: Array<() => void> = [];

afterEach(async () => {
  for (const stop of stops.splice(0)) {
    stop();
  }
  removeRoots();
  // 押した操作の処理の終わりを待つ状態を、次のテストへ残さない
  await nextTask();
});

/** 次のタスクまで待つ */
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 10));

/** 入力欄を持つセルと、セルの外の 2 つのボタンを配置し、フォーカスが外れたら `defer` を呼ぶ監視を付ける */
const setUp = async () => {
  const { watchCellPress } = await loadPress();
  const root = createRootFromHtml(
    '<table><tbody><tr><td><input value="佐藤"></td></tr></tbody></table><button type="button" class="press">押す</button><button type="button" class="other">離す</button>',
  );
  const find = <T extends HTMLElement>({
    selector,
    type,
  }: {
    selector: string;
    type: abstract new () => T;
  }): T => elementOf({ value: root.querySelector(selector), type });
  const cell = find({ selector: "td", type: HTMLTableCellElement });
  const input = find({ selector: "input", type: HTMLInputElement });
  const button = find({ selector: ".press", type: HTMLButtonElement });
  const other = find({ selector: ".other", type: HTMLButtonElement });
  /** 呼ばれた順の記録 */
  const calls: string[] = [];
  const commit = vi.fn(() => {
    calls.push("commit");
  });
  button.addEventListener("click", () => {
    calls.push("click");
  });
  const watch = watchCellPress({ cell, commit });
  stops.push(watch.stop);
  const deferred: boolean[] = [];
  input.addEventListener("focusout", () => {
    deferred.push(watch.defer());
  });
  input.focus();
  return { watch, input, button, other, calls, commit, deferred };
};

/** 主ボタンの `mousedown` を発生させる */
const mouseDown = ({
  target,
  button = 0,
}: {
  target: EventTarget;
  button?: number;
}): void => {
  target.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true, button }),
  );
};

/** 離したことが届かない押下を終えるイベント */
const INTERRUPTIONS: Record<string, (target: HTMLElement) => void> = {
  blur: () => {
    window.dispatchEvent(new FocusEvent("blur"));
  },
  contextmenu: (target) => {
    target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  },
  keydown: (target) => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
    );
  },
};

// 押した要素の click の処理より前に 1 回だけ確定する（正常系）
test("test_watch_cell_press_when_clicked", async () => {
  // 準備
  const { button, calls, deferred } = await setUp();
  // 実行
  await holdMouse(button);
  const held = [...calls];
  await releaseMouse(button);
  await nextTask();
  // 検証
  expect(deferred).toEqual([true]);
  expect(held).toEqual([]);
  expect(calls).toEqual(["commit", "click"]);
});

// click が発生しない押下は、離した後に確定する（正常系）
test("test_watch_cell_press_when_released_outside", async () => {
  // 準備
  const { button, other, calls } = await setUp();
  // 実行
  await holdMouse(button);
  const held = [...calls];
  await releaseMouse(other);
  await nextTask();
  // 検証
  expect(held).toEqual([]);
  expect(calls).toEqual(["commit"]);
});

// 離したことが届かない押下は、次のイベントで確定する（正常系）
test("test_watch_cell_press_when_interrupted", async () => {
  /** セルの外で押し、`interrupt` の処理の時点と、続けて発生した `click` の後の、確定した回数 */
  const countCommits = async (
    interrupt: (
      context: Awaited<ReturnType<typeof setUp>> & { seen: () => void },
    ) => void,
  ): Promise<{ atEvent: number[]; after: number }> => {
    // 準備
    const context = await setUp();
    const atEvent: number[] = [];
    mouseDown({ target: context.button });
    context.input.blur();
    expect(context.deferred).toEqual([true]);
    expect(context.commit).not.toHaveBeenCalled();
    // 実行
    interrupt({
      ...context,
      seen: () => {
        atEvent.push(context.commit.mock.calls.length);
      },
    });
    context.button.click();
    await nextTask();
    context.watch.stop();
    removeRoots();
    return { atEvent, after: context.commit.mock.calls.length };
  };
  const results = [
    await countCommits(({ seen }) => {
      window.addEventListener("blur", seen, { once: true });
      INTERRUPTIONS["blur"]?.(document.body);
    }),
    await countCommits(({ other, seen }) => {
      other.addEventListener("contextmenu", seen, { once: true });
      INTERRUPTIONS["contextmenu"]?.(other);
    }),
    await countCommits(({ other, seen }) => {
      other.addEventListener("keydown", seen, { once: true });
      INTERRUPTIONS["keydown"]?.(other);
    }),
    await countCommits(({ other, seen }) => {
      other.addEventListener("mousedown", seen, { once: true });
      mouseDown({ target: other });
    }),
    await countCommits(({ watch, seen }) => {
      watch.settle();
      seen();
    }),
  ];
  // 検証
  expect(results).toEqual(
    Array.from({ length: 5 }, () => ({ atEvent: [1], after: 1 })),
  );
});

// 押していない間・副ボタン・セルの中の押下では待たない（正常系）
test("test_watch_cell_press_when_not_pressed", async () => {
  // 準備
  const cases: Array<(context: Awaited<ReturnType<typeof setUp>>) => void> = [
    () => {},
    ({ button }) => {
      mouseDown({ target: button, button: 2 });
    },
    ({ input }) => {
      mouseDown({ target: input });
    },
    ({ watch, button }) => {
      watch.stop();
      mouseDown({ target: button });
    },
  ];
  for (const press of cases) {
    const context = await setUp();
    press(context);
    // 実行
    const deferred = context.watch.defer();
    await nextTask();
    // 検証
    expect(deferred).toBe(false);
    expect(context.commit).not.toHaveBeenCalled();
    context.watch.stop();
    removeRoots();
  }
});

// フォーカスが入力欄に残った押下は、離したことが届かなくても次のイベントで押している状態を解く（正常系）
test("test_watch_cell_press_when_focus_kept", async () => {
  for (const interrupt of Object.values(INTERRUPTIONS)) {
    // 準備
    const { watch, button, input, commit } = await setUp();
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    await holdMouse(button);
    expect(document.activeElement).toBe(input);
    // 実行
    interrupt(input);
    const deferred = watch.defer();
    await releaseMouse(button);
    await nextTask();
    // 検証
    expect(deferred).toBe(false);
    expect(commit).not.toHaveBeenCalled();
    watch.stop();
    removeRoots();
  }
});

// フォーカスが外れてから、click の処理の後の次のタスクまで true にする（正常系）
test("test_is_cell_press_pending", async () => {
  // 準備
  const { isCellPressPending } = await loadPress();
  const { button } = await setUp();
  const results = [isCellPressPending()];
  button.addEventListener("click", () => {
    results.push(isCellPressPending());
    queueMicrotask(() => {
      results.push(isCellPressPending());
    });
  });
  // 実行
  await holdMouse(button);
  results.push(isCellPressPending());
  await releaseMouse(button);
  await nextTask();
  results.push(isCellPressPending());
  // 検証
  expect(results).toEqual([false, true, true, true, false]);
});

// click の処理が終わった後に、予約した順に 1 回ずつ呼ぶ（正常系）
test("test_after_cell_press", async () => {
  // 準備
  const { afterCellPress, isCellPressPending } = await loadPress();
  const { button, calls } = await setUp();
  const pendings: boolean[] = [];
  button.addEventListener("click", () => {
    for (const name of ["first", "second"]) {
      afterCellPress(() => {
        calls.push(name);
        pendings.push(isCellPressPending());
      });
    }
    calls.push("reserved");
  });
  // 実行
  await pressMouse(button);
  await nextTask();
  // 検証
  expect(calls).toEqual(["commit", "click", "reserved", "first", "second"]);
  expect(pendings).toEqual([false, false]);
});
