import { afterEach, beforeAll, expect, test } from "vitest";
import type * as CommentListFocusModule from "../../../../src/comments/mdmark-comment-list-focus.interact.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { elementOf } from "../../../checked.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  addOutsideButton,
  removeOutsideButtons,
} from "../../helpers/unpressable-table.ts";

/** 一覧のフォーカスの記録と復元を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFocus = () =>
  loadSource(
    import.meta.glob<typeof CommentListFocusModule>(
      "../../../../src/comments/mdmark-comment-list-focus.interact.ts",
    ),
  );

/** 一覧の部品を読み込む */
const loadPart = () => import("../../../../src/comments/comment-list.part.ts");

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  removeOutsideButtons();
  removeRoots();
});

type DrawOptions = {
  /** コメントの `id`（2 件目までと 3 件目からで文書を分ける） */
  ids?: string[];
  removed?: string[];
  /** 修正中のコメントの `id` */
  editing?: string;
  selected?: string[];
  actions?: Array<{ key: string; label: string }>;
  /** 本文の下のスロットに入れるボタンの文字（省くとスロットを配置しない） */
  footer?: string;
};

const IDS = ["c-1", "c-2", "c-3"];

/** コメントの一覧を描く */
const drawList = async ({
  ids = IDS,
  removed = [],
  editing,
  selected = ["c-1"],
  actions = [{ key: "copy", label: "コピー" }],
  footer,
}: DrawOptions = {}): Promise<HTMLElement> => {
  const { renderCommentList } = await loadPart();
  const root = createRootFromHtml(
    renderCommentList({
      comments: ids.map((...[id, index]) => ({
        id,
        docId: index < 2 ? "install" : "settings",
        docTitle: index < 2 ? "導入" : "設定",
        quote: "導入の手順",
        body: `${id} の本文`,
        createdAt: "2026-11-28T10:12:00+09:00",
        createdAtText: "2026/11/28 10:12",
      })),
      selected,
      actions,
      id: "list",
      removed,
      footerSlots: footer !== undefined,
      ...(editing === undefined ? {} : { editing: { id: editing, value: "" } }),
    }),
  );
  if (footer !== undefined) {
    for (const slot of root.querySelectorAll(".mdmark-comment-list-footer")) {
      const button = document.createElement("button");
      button.textContent = footer;
      slot.replaceChildren(button);
    }
  }
  return root;
};

/** 一覧の中の要素 */
const find = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): HTMLElement =>
  elementOf({ value: root.querySelector(selector), type: HTMLElement });

/** セレクターの要素へフォーカスを移す */
const focusOn = (place: { root: HTMLElement; selector: string }): void => {
  const target = find(place);
  target.focus();
  expect(document.activeElement).toBe(target);
};

/** 行の操作のボタン */
const itemButton = ({
  id,
  action,
}: {
  id: string;
  action: "edit" | "delete" | "save" | "cancel";
}): string => `button[data-item-action="${action}"][data-id="${id}"]`;
const mainOf = (id: string): string =>
  `.mdmark-comment-list-main[data-id="${id}"]`;
const slotButtonOf = (id: string): string =>
  `.mdmark-comment-list-footer[data-id="${id}"] button`;

const LIST = ".mdmark-comment-list";
const SELECT_ALL = "input[data-select-all]";
const COPY = 'button[data-action="copy"]';

// 行の要素・スロット・操作のボタンを見分けて記録する（正常系）
test("test_capture_comment_list_focus", async () => {
  // 準備
  const { captureCommentListFocus } = await loadFocus();
  const root = await drawList({ footer: "返信" });
  const id = "c-2";
  // 実行
  const records = [
    `input[type="checkbox"][data-id="${id}"]`,
    mainOf(id),
    itemButton({ id, action: "edit" }),
    itemButton({ id, action: "delete" }),
    slotButtonOf(id),
    SELECT_ALL,
    COPY,
  ].map((selector) => {
    focusOn({ root, selector });
    return captureCommentListFocus(root);
  });
  addOutsideButton({ root, place: "after" }).focus();
  const outside = captureCommentListFocus(root);
  // 検証
  expect(records.map((record) => record?.place)).toMatchObject([
    { kind: "row", id, control: "check" },
    { kind: "row", id, control: "main" },
    { kind: "row", id, control: "edit" },
    { kind: "row", id, control: "delete" },
    { kind: "slot", id, name: "footer", content: { index: 0 } },
    { kind: "selectAll" },
    { kind: "action", key: "copy" },
  ]);
  for (const record of records) {
    expect(record?.order).toEqual(IDS);
  }
  expect(outside).toBeUndefined();
});

// 同じ行、次、前、先頭の行の同じ種類の要素へ戻す（正常系）
test("test_restore_comment_list_focus_when_row", async () => {
  // 準備
  const { captureCommentListFocus, restoreCommentListFocus } =
    await loadFocus();
  const before = await drawList();
  focusOn({
    root: before,
    selector: itemButton({ id: "c-2", action: "delete" }),
  });
  const record = defined(captureCommentListFocus(before));
  const cases = [
    { ids: ["c-3", "c-1", "c-2"], expected: "c-2" },
    { ids: ["c-1", "c-3"], expected: "c-3" },
    { ids: ["c-1"], expected: "c-1" },
    { ids: ["x-1"], expected: "x-1" },
  ];
  for (const { ids, expected } of cases) {
    const root = await drawList({ ids });
    // 実行
    restoreCommentListFocus({ root, record });
    // 検証
    expect(document.activeElement).toBe(
      find({ root, selector: itemButton({ id: expected, action: "delete" }) }),
    );
  }
  // 実行
  const empty = await drawList({ ids: [] });
  restoreCommentListFocus({ root: empty, record });
  // 検証
  const list = find({ root: empty, selector: LIST });
  expect(document.activeElement).toBe(list);
  expect(list.getAttribute("tabindex")).toBe("-1");
});

// 元に戻す行へ変わった行と、元に戻った行の要素へ移す（正常系）
test("test_restore_comment_list_focus_when_removed", async () => {
  // 準備
  const { captureCommentListFocus, restoreCommentListFocus } =
    await loadFocus();
  const before = await drawList();
  focusOn({
    root: before,
    selector: itemButton({ id: "c-2", action: "edit" }),
  });
  const removed = await drawList({ removed: ["c-2"] });
  // 実行
  restoreCommentListFocus({
    root: removed,
    record: defined(captureCommentListFocus(before)),
  });
  // 検証
  expect(document.activeElement).toBe(
    find({ root: removed, selector: 'button[data-restore="c-2"]' }),
  );
  // 実行
  const restored = await drawList();
  restoreCommentListFocus({
    root: restored,
    record: defined(captureCommentListFocus(removed)),
  });
  // 検証
  expect(document.activeElement).toBe(
    find({
      root: restored,
      selector: itemButton({ id: "c-2", action: "delete" }),
    }),
  );
});

// 修正中の入力欄は、残っていれば同じ要素、無ければ修正のボタンへ戻す（正常系）
test("test_restore_comment_list_focus_when_editor", async () => {
  // 準備
  const { captureCommentListFocus, restoreCommentListFocus } =
    await loadFocus();
  const before = await drawList({ editing: "c-2" });
  const save = itemButton({ id: "c-2", action: "save" });
  focusOn({ root: before, selector: save });
  const record = defined(captureCommentListFocus(before));
  const cases = [
    { root: await drawList({ editing: "c-2" }), expected: save },
    {
      root: await drawList(),
      expected: itemButton({ id: "c-2", action: "edit" }),
    },
  ];
  for (const { root, expected } of cases) {
    // 実行
    restoreCommentListFocus({ root, record });
    // 検証
    expect(document.activeElement).toBe(find({ root, selector: expected }));
  }
});

// スロットの対応する要素と操作のボタンへ戻し、無ければ中身のボタンと「すべて選択」へ移す（正常系）
test("test_restore_comment_list_focus_when_slot_or_action", async () => {
  // 準備
  const { captureCommentListFocus, restoreCommentListFocus } =
    await loadFocus();
  const before = await drawList({ footer: "返信" });
  const [slot, action] = [slotButtonOf("c-2"), COPY].map((selector) => {
    focusOn({ root: before, selector });
    return defined(captureCommentListFocus(before));
  });
  const same = await drawList({ footer: "返信" });
  const plain = await drawList({ actions: [] });
  const disabled = await drawList({ selected: [] });
  const cases = [
    { root: same, record: slot, expected: slotButtonOf("c-2") },
    { root: plain, record: slot, expected: mainOf("c-2") },
    { root: same, record: action, expected: COPY },
    { root: plain, record: action, expected: SELECT_ALL },
    { root: disabled, record: action, expected: SELECT_ALL },
  ];
  for (const { root, record, expected } of cases) {
    // 実行
    restoreCommentListFocus({ root, record: defined(record) });
    // 検証
    expect(document.activeElement).toBe(find({ root, selector: expected }));
  }
});
