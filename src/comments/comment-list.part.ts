import { escapeHtml } from "../shared/escape.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";

/** `renderCommentList` の `comments` の要素 */
export type CommentListEntry = {
  /** コメントの ID */
  id: string;
  /** 文書の ID。同じ値のコメントを 1 つのまとまりにする */
  docId: string;
  /** まとまりの見出しに出す文書のタイトル */
  docTitle: string;
  /** 選んだ文字 */
  quote: string;
  /** コメントの本文 */
  body: string;
  /** ISO 8601 の作成日時（`time` の `datetime`） */
  createdAt: string;
  /** 利用者の言語の書式にした作成日時（`time` の中の文字） */
  createdAtText: string;
};

/** コメントが 0 件のときの既定の文言 */
const DEFAULT_EMPTY_TEXT = "コメントはありません。";

/** 修正と削除のアイコンのボタン */
const itemActions = (entry: CommentListEntry): string => {
  const button = (
    action: "edit" | "delete",
    label: string,
    icon: "pencil" | "trash-2",
  ): string =>
    `<button type="button" class="mdmark-comment-list-icon" data-item-action="${action}" data-id="${escapeHtml(entry.id)}" aria-label="${label}" title="${label}">${iconSvg(icon)}</button>`;
  return `<div class="mdmark-comment-list-item-actions">${button("edit", "修正", "pencil")}${button("delete", "削除", "trash-2")}</div>`;
};

/** 修正中のコメントの入力欄と「キャンセル」「保存」 */
const editor = (entry: CommentListEntry, value: string): string =>
  `<div class="mdmark-comment-list-editor"><span class="mdmark-comment-quote">${escapeHtml(entry.quote)}</span><textarea class="mdmark-comment-list-textarea" data-id="${escapeHtml(entry.id)}" aria-label="本文を修正する">${escapeHtml(value)}</textarea><div class="mdmark-comment-list-editor-actions"><button type="button" class="mdmark-comment-list-cancel" data-item-action="cancel" data-id="${escapeHtml(entry.id)}">キャンセル</button><button type="button" class="mdmark-comment-list-save" data-item-action="save" data-id="${escapeHtml(entry.id)}">保存</button></div></div>`;

/** コメント 1 件の `li` */
const item = (
  entry: CommentListEntry,
  state: { selected: boolean; editing: string | undefined },
): string => {
  const id = escapeHtml(entry.id);
  const quote = escapeHtml(entry.quote);
  const check = `<label class="mdmark-comment-list-check"><input type="checkbox" data-id="${id}" aria-label="${quote} のコメントを選ぶ"${state.selected ? " checked" : ""}></label>`;
  const content =
    state.editing === undefined
      ? `<button type="button" class="mdmark-comment-list-main" data-id="${id}" aria-label="${quote} のコメントの箇所へ移る"><span class="mdmark-comment-quote">${quote}</span><span class="mdmark-comment-body">${escapeHtml(entry.body)}</span><time datetime="${escapeHtml(entry.createdAt)}">${escapeHtml(entry.createdAtText)}</time></button>${itemActions(entry)}`
      : editor(entry, state.editing);
  return `<li class="mdmark-comment-list-item${state.selected ? " is-selected" : ""}">${check}${content}</li>`;
};

/** 選択のバー（すべて選択・件数・選んだコメントへの操作） */
const bar = (props: {
  count: number;
  total: number;
  actions: Array<{ key: string; label: string }>;
  id: string;
}): string => {
  const { count, total, actions } = props;
  const id = escapeHtml(props.id);
  const all = count > 0 && count === total;
  const partial = count > 0 && count < total;
  const selectAll = `<label class="mdmark-comment-list-check"><input type="checkbox" data-select-all aria-label="すべて選択"${all ? " checked" : ""}${partial ? " data-indeterminate" : ""}></label>`;
  const buttons = actions
    .map(
      (action) =>
        `<button type="button" data-action="${escapeHtml(action.key)}" aria-describedby="${id}-count"${count === 0 ? " disabled" : ""}>${escapeHtml(action.label)}</button>`,
    )
    .join("");
  return `<div class="mdmark-comment-list-bar">${selectAll}<span class="mdmark-comment-list-count" id="${id}-count" aria-live="polite">${count} 件選択中</span><div class="mdmark-comment-list-actions">${buttons}</div></div>`;
};

/** 部品設計『コメントの一覧』の HTML を返却する。ブラウザと Node で同じ出力になる */
export const renderCommentList = (props: {
  comments: CommentListEntry[];
  selected?: string[];
  actions?: Array<{ key: string; label: string }>;
  editing?: { id: string; value: string };
  emptyText?: string;
  id: string;
}): string => {
  const { comments, actions = [], editing } = props;
  if (comments.length === 0) {
    return `<div class="mdmark-comment-list"><p class="mdmark-comment-list-empty">${escapeHtml(props.emptyText ?? DEFAULT_EMPTY_TEXT)}</p></div>`;
  }
  const selected = new Set(props.selected ?? []);
  const count = comments.filter((entry) => selected.has(entry.id)).length;
  const groups = new Map<string, CommentListEntry[]>();
  for (const entry of comments) {
    groups.set(entry.docId, [...(groups.get(entry.docId) ?? []), entry]);
  }
  const docs = [...groups.values()]
    .map((entries) => {
      const title = escapeHtml(entries[0]?.docTitle ?? "");
      const items = entries
        .map((entry) =>
          item(entry, {
            selected: selected.has(entry.id),
            editing: editing?.id === entry.id ? editing.value : undefined,
          }),
        )
        .join("");
      return `<div class="mdmark-comment-list-doc" role="group" aria-label="${title}"><h3 class="mdmark-comment-list-doc-head">${title}<span class="mdmark-comment-list-doc-count">${entries.length} 件</span></h3><ul class="mdmark-comment-list-items">${items}</ul></div>`;
    })
    .join("");
  return `<div class="mdmark-comment-list">${bar({ count, total: comments.length, actions, id: props.id })}${docs}</div>`;
};
