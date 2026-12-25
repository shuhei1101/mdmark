import {
  captureContent,
  contentIn,
  type FocusableElement,
  type FocusContent,
  focusedElementIn,
  focusFirst,
} from "../shared/focus-target.interact.ts";
import { nearestKeys } from "../shared/focus-target.logic.ts";

/** 行の要素の種類ごとの、行の中で探すセレクター */
const ROW_CONTROLS = {
  check: '.mdmark-comment-list-check input[type="checkbox"]',
  main: "button.mdmark-comment-list-main",
  edit: 'button[data-item-action="edit"]',
  delete: 'button[data-item-action="delete"]',
  restore: "button[data-restore]",
  editor: "textarea.mdmark-comment-list-textarea",
  save: 'button[data-item-action="save"]',
  cancel: 'button[data-item-action="cancel"]',
} as const;

/** 行の要素の種類 */
type RowControl = keyof typeof ROW_CONTROLS;

/** 行の要素の種類の名前か */
const isRowControl = (name: string): name is RowControl =>
  Object.hasOwn(ROW_CONTROLS, name);

/** スロットの種類 */
const SLOT_NAMES = ["lead", "body", "footer"] as const;
type SlotName = (typeof SLOT_NAMES)[number];

/** 一覧の中でフォーカスを持つ要素の場所 */
export type CommentListFocusPlace =
  | { kind: "row"; id: string; control: RowControl }
  | { kind: "slot"; id: string; name: SlotName; content: FocusContent }
  /** 操作のボタン（`actions[].key`） */
  | { kind: "action"; key: string }
  | { kind: "selectAll" }
  /** どの種類でもない要素 */
  | { kind: "list" };

/** 描き直しの前に記録する、行の並びとフォーカスの場所 */
export type CommentListFocusRecord = {
  /** 行のコメントの `id` の、文書のまとまりをまたいだ上からの並び */
  order: string[];
  /** フォーカスの場所 */
  place: CommentListFocusPlace;
};

/** コメントの行 */
const ROW = "li.mdmark-comment-list-item[data-id]";

/** 「すべて選択」のチェックボックス */
const SELECT_ALL = "input[data-select-all]";

/** 行のコメントの `id` から、行の要素を参照する対応（上からの並び） */
const rowsIn = (root: HTMLElement): Map<string, HTMLElement> =>
  new Map(
    [...root.querySelectorAll<HTMLElement>(ROW)].map((row) => [
      row.dataset["id"] ?? "",
      row,
    ]),
  );

/** スロットのセレクター */
const slotSelector = (name: SlotName): string =>
  `.mdmark-comment-list-${name}[data-id]`;

/** スロットの中の要素の場所（スロットの外の要素なら `undefined`） */
const slotPlaceOf = ({
  id,
  element,
}: {
  id: string;
  element: FocusableElement;
}): CommentListFocusPlace | undefined => {
  for (const name of SLOT_NAMES) {
    const slot = element.closest<HTMLElement>(slotSelector(name));
    if (slot && element instanceof HTMLElement) {
      const content = captureContent({ area: slot, element });
      return { kind: "slot", id, name, content };
    }
  }
  return undefined;
};

/** 行の中の要素の場所 */
const rowPlaceOf = ({
  id,
  element,
}: {
  id: string;
  element: FocusableElement;
}): CommentListFocusPlace | undefined => {
  const slot = slotPlaceOf({ id, element });
  if (slot) {
    return slot;
  }
  const control = Object.keys(ROW_CONTROLS)
    .filter(isRowControl)
    .find((name) => element.matches(ROW_CONTROLS[name]));
  return control && { kind: "row", id, control };
};

/** 一覧の中の要素の場所 */
const placeOf = (element: FocusableElement): CommentListFocusPlace => {
  const id = element.closest<HTMLElement>(ROW)?.dataset["id"];
  if (id !== undefined) {
    return rowPlaceOf({ id, element }) ?? { kind: "list" };
  }
  if (element.matches(SELECT_ALL)) {
    return { kind: "selectAll" };
  }
  const key = element.closest<HTMLElement>("button[data-action]")?.dataset[
    "action"
  ];
  return key === undefined ? { kind: "list" } : { kind: "action", key };
};

/** 行の並びと、フォーカスを持つ要素の場所を記録する */
export const captureCommentListFocus = (
  root: HTMLElement,
): CommentListFocusRecord | undefined => {
  const element = focusedElementIn(root);
  return (
    element && { order: [...rowsIn(root).keys()], place: placeOf(element) }
  );
};

/** 記録した要素の種類ごとの、対象の行の中で探す種類の順 */
const controlsFor = ({
  control,
  isSameRow,
}: {
  control: RowControl;
  /** 対象の行が、記録した行と同じか */
  isSameRow: boolean;
}): RowControl[] => {
  switch (control) {
    case "editor":
    case "save":
    case "cancel":
      return [control, "edit"];
    case "restore":
      return isSameRow ? ["restore", "delete"] : ["restore"];
    case "check":
    case "main":
    case "edit":
    case "delete":
      return [control];
  }
};

/** 行かスロットの中の要素を戻す候補（最初の候補の行の中の要素） */
const rowTargets = ({
  root,
  order,
  place,
}: {
  root: HTMLElement;
  order: string[];
  place: Extract<CommentListFocusPlace, { id: string }>;
}): Array<HTMLElement | null | undefined> => {
  const rows = rowsIn(root);
  const [id = [...rows.keys()][0] ?? ""] = nearestKeys({
    key: place.id,
    before: order,
    after: [...rows.keys()],
  });
  const row = rows.get(id);
  if (!row) {
    return [];
  }
  const find = (control: RowControl): HTMLElement | null =>
    row.querySelector<HTMLElement>(ROW_CONTROLS[control]);
  const targets =
    place.kind === "slot"
      ? [
          contentIn({
            area:
              row.querySelector<HTMLElement>(slotSelector(place.name)) ??
              undefined,
            content: place.content,
          }),
        ]
      : controlsFor({
          control: place.control,
          isSameRow: id === place.id,
        }).map(find);
  return [...targets, find("restore"), find("main")];
};

/** 記録した場所を戻す候補 */
const targetsOf = ({
  root,
  record: { order, place },
}: {
  root: HTMLElement;
  record: CommentListFocusRecord;
}): Array<HTMLElement | null | undefined> => {
  switch (place.kind) {
    case "row":
    case "slot":
      return rowTargets({ root, order, place });
    case "action":
      return [
        root.querySelector<HTMLElement>(
          `button[data-action="${CSS.escape(place.key)}"]`,
        ),
        root.querySelector<HTMLElement>(SELECT_ALL),
      ];
    case "selectAll":
      return [root.querySelector<HTMLElement>(SELECT_ALL)];
    case "list":
      return [];
  }
};

/** 同じ行、次、前、先頭の行の同じ種類の要素へ移し、無ければ一覧へ移す（スロットの中身を入れた後に呼ぶ） */
export const restoreCommentListFocus = ({
  root,
  record,
}: {
  root: HTMLElement;
  record: CommentListFocusRecord;
}): void => {
  if (focusFirst(targetsOf({ root, record }))) {
    return;
  }
  const list = root.querySelector<HTMLElement>(".mdmark-comment-list");
  list?.setAttribute("tabindex", "-1");
  list?.focus({ preventScroll: true });
};
