import { escapeHtml } from "../shared/escape.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";

/** `renderCommentList` の `comments` の要素 */
export type CommentListEntry = {
  /** コメントの ID */
  id: string;
  /** 文書の ID。同じ値のコメントを 1 つのまとまりにする（無いコメントは文書に紐付かないまとまりに並べる） */
  docId?: string | undefined;
  /** まとまりの見出しに出す文書のタイトル */
  docTitle?: string | undefined;
  /** 選んだ文字（無いコメントは引用を出さない） */
  quote?: string | undefined;
  /** コメントの本文 */
  body: string;
  /** ISO 8601 の作成日時（`time` の `datetime`） */
  createdAt: string;
  /** 利用者の言語の書式にした作成日時（`time` の中の文字） */
  createdAtText: string;
  /** コメントを付けた箇所の場所（無いコメントは場所を出さない） */
  location?: string | undefined;
};

/** コメントが 0 件のときの既定の文言 */
const DEFAULT_EMPTY_TEXT = "コメントはありません。";

/** 修正と削除のアイコンのボタン */
const itemActions = (entry: CommentListEntry): string => {
  const button = ({
    action,
    label,
    icon,
  }: {
    action: "edit" | "delete";
    label: string;
    icon: "pencil" | "trash-2";
  }): string =>
    `<button type="button" class="mdmark-comment-list-icon" data-item-action="${action}" data-id="${escapeHtml(entry.id)}" aria-label="${label}" title="${label}">${iconSvg(icon)}</button>`;
  return `<div class="mdmark-comment-list-item-actions">${button({ action: "edit", label: "修正", icon: "pencil" })}${button({ action: "delete", label: "削除", icon: "trash-2" })}</div>`;
};

/** 文書に紐付かないまとまりの見出しを持たないときの名前 */
const UNANCHORED_LABEL = "その他のコメント";

/** 引用の無い行の名前に使う本文の文字数 */
const LABEL_LENGTH = 20;

/** 行の名前（`quote`、無ければ本文の先頭 20 文字） */
const nameOf = (entry: CommentListEntry): string => {
  if (entry.quote !== undefined) {
    return entry.quote;
  }
  const chars = Array.from(entry.body);
  return chars.length > LABEL_LENGTH
    ? `${chars.slice(0, LABEL_LENGTH).join("")}…`
    : entry.body;
};

/** 引用の `span`（`quote` が無ければ空） */
const quoteHtml = (entry: CommentListEntry): string =>
  entry.quote === undefined
    ? ""
    : `<span class="mdmark-comment-quote">${escapeHtml(entry.quote)}</span>`;

/** 場所の `span`（`location` が無ければ空） */
const locationHtml = (entry: CommentListEntry): string =>
  entry.location === undefined
    ? ""
    : `<span class="mdmark-comment-list-location">${escapeHtml(entry.location)}</span>`;

/** 箇所へ移るボタンの名前（`location` を持つ行は頭に場所を付ける） */
const locateLabel = (entry: CommentListEntry): string =>
  entry.location === undefined
    ? nameOf(entry)
    : `${entry.location}、${nameOf(entry)}`;

/** 行に配置するスロット */
type Slots = { lead: boolean; body: boolean; footer: boolean };

/** 修正中のコメントの入力欄と「キャンセル」「保存」 */
const editor = ({
  entry,
  value,
}: {
  entry: CommentListEntry;
  value: string;
}): string =>
  `<div class="mdmark-comment-list-editor">${locationHtml(entry)}${quoteHtml(entry)}<textarea class="mdmark-comment-list-textarea" data-id="${escapeHtml(entry.id)}" aria-label="本文を修正する">${escapeHtml(value)}</textarea><div class="mdmark-comment-list-editor-actions"><button type="button" class="mdmark-comment-list-cancel" data-item-action="cancel" data-id="${escapeHtml(entry.id)}">キャンセル</button><button type="button" class="mdmark-comment-list-save" data-item-action="save" data-id="${escapeHtml(entry.id)}">保存</button></div></div>`;

/** 元に戻す行の `li` */
const removedItem = (entry: CommentListEntry): string => {
  const id = escapeHtml(entry.id);
  return `<li class="mdmark-comment-list-item is-removed" data-id="${id}"><p class="mdmark-comment-list-removed">削除しました<button type="button" data-restore="${id}" aria-label="${escapeHtml(nameOf(entry))} のコメントを元に戻す">元に戻す</button></p></li>`;
};

/** スロットの空の `div` */
const slot = ({
  name,
  id,
}: {
  name: "lead" | "body" | "footer";
  id: string;
}): string => `<div class="mdmark-comment-list-${name}" data-id="${id}"></div>`;

/** `show` のときだけスロットの空の `div` */
const slotIf = ({
  show,
  name,
  id,
}: {
  show: boolean;
  name: "lead" | "body" | "footer";
  id: string;
}): string => (show ? slot({ name, id }) : "");

/** 箇所へ移るボタン（本文のスロットを配置するときは本文を入れない） */
const mainButton = ({
  entry,
  withBody,
}: {
  entry: CommentListEntry;
  withBody: boolean;
}): string => {
  const id = escapeHtml(entry.id);
  const name = escapeHtml(locateLabel(entry));
  const body = withBody
    ? `<span class="mdmark-comment-body">${escapeHtml(entry.body)}</span>`
    : "";
  return `<button type="button" class="mdmark-comment-list-main" data-id="${id}" aria-label="${name} のコメントの箇所へ移る">${locationHtml(entry)}${quoteHtml(entry)}${body}<time datetime="${escapeHtml(entry.createdAt)}">${escapeHtml(entry.createdAtText)}</time></button>`;
};

/** スロットを持つ行の中身（行の頭と、ボタン・本文・本文の下の縦の並び） */
const slottedContent = ({
  entry,
  state,
}: {
  entry: CommentListEntry;
  state: { editing: string | undefined; slots: Slots };
}): string => {
  const id = escapeHtml(entry.id);
  const { slots, editing } = state;
  const stack =
    editing === undefined
      ? `${mainButton({ entry, withBody: !slots.body })}${slotIf({ show: slots.body, name: "body", id })}${slotIf({ show: slots.footer, name: "footer", id })}`
      : `${editor({ entry, value: editing })}${slotIf({ show: slots.footer, name: "footer", id })}`;
  const actions = editing === undefined ? itemActions(entry) : "";
  return `<div class="mdmark-comment-list-row">${slotIf({ show: slots.lead, name: "lead", id })}<div class="mdmark-comment-list-stack">${stack}</div></div>${actions}`;
};

/** コメント 1 件の `li` */
const item = ({
  entry,
  state,
}: {
  entry: CommentListEntry;
  state: { selected: boolean; editing: string | undefined; slots: Slots };
}): string => {
  const id = escapeHtml(entry.id);
  const name = escapeHtml(nameOf(entry));
  const { slots, editing } = state;
  const check = `<label class="mdmark-comment-list-check"><input type="checkbox" data-id="${id}" aria-label="${name} のコメントを選ぶ"${state.selected ? " checked" : ""}></label>`;
  let content: string;
  if (slots.lead || slots.body || slots.footer) {
    content = slottedContent({ entry, state: { editing, slots } });
  } else {
    content =
      editing === undefined
        ? `${mainButton({ entry, withBody: true })}${itemActions(entry)}`
        : editor({ entry, value: editing });
  }
  return `<li class="mdmark-comment-list-item${state.selected ? " is-selected" : ""}" data-id="${id}">${check}${content}</li>`;
};

/** 選択のバー（すべて選択・件数・選んだコメントへの操作） */
const bar = ({
  count,
  total,
  actions,
  id: idProp,
}: {
  count: number;
  total: number;
  actions: Array<{ key: string; label: string }>;
  id: string;
}): string => {
  const id = escapeHtml(idProp);
  const all = count > 0 && count === total;
  const partial = count > 0 && count < total;
  const selectAll = `<label class="mdmark-comment-list-check"><input type="checkbox" data-select-all aria-label="すべて選択"${all ? " checked" : ""}${partial ? " data-indeterminate" : ""}></label>`;
  const buttons = actions
    .map(
      (action) =>
        `<button type="button" data-action="${escapeHtml(action.key)}" aria-describedby="${id}-count"${count === 0 ? " disabled" : ""}>${escapeHtml(action.label)}</button>`,
    )
    .join("");
  return `<div class="mdmark-comment-list-bar">${selectAll}<span class="mdmark-comment-list-count" id="${id}-count" aria-live="polite">${String(count)} 件選択中</span><div class="mdmark-comment-list-actions">${buttons}</div></div>`;
};

/** 一覧の `div` の開始タグ（`quoteLines` を持つときは選んだ文字を切る行数を付ける） */
const listOpenTag = (quoteLines: number | undefined): string =>
  quoteLines === undefined
    ? `<div class="mdmark-comment-list">`
    : `<div class="mdmark-comment-list has-quote-lines" style="--mdmark-comment-quote-lines: ${String(quoteLines)}">`;

/** 部品設計『コメントの一覧』の HTML を返却する。ブラウザと Node で同じ出力になる */
export const renderCommentList = ({
  comments,
  actions = [],
  editing,
  emptyText,
  removed: removedProp,
  selected: selectedProp,
  leadSlots,
  bodySlots,
  footerSlots,
  unanchoredTitle,
  quoteLines,
  id: idProp,
}: {
  comments: CommentListEntry[];
  selected?: string[];
  actions?: Array<{ key: string; label: string }>;
  editing?: { id: string; value: string };
  emptyText?: string;
  id: string;
  /** 文書に紐付かないまとまりの見出し */
  unanchoredTitle?: string | undefined;
  /** 元に戻す行で描くコメントの `id` */
  removed?: string[] | undefined;
  /** 行の頭のスロットを配置するか */
  leadSlots?: boolean | undefined;
  /** 本文のスロットを配置するか */
  bodySlots?: boolean | undefined;
  /** 本文の下のスロットを配置するか */
  footerSlots?: boolean | undefined;
  /** 一覧の中の選んだ文字を切る行数 */
  quoteLines?: number | undefined;
}): string => {
  if (comments.length === 0) {
    return `<div class="mdmark-comment-list"><p class="mdmark-comment-list-empty">${escapeHtml(emptyText ?? DEFAULT_EMPTY_TEXT)}</p></div>`;
  }
  const removed = new Set(removedProp ?? []);
  const selected = new Set(
    (selectedProp ?? []).filter((id) => !removed.has(id)),
  );
  const live = comments.filter((entry) => !removed.has(entry.id));
  const count = live.filter((entry) => selected.has(entry.id)).length;
  const slots: Slots = {
    lead: leadSlots === true,
    body: bodySlots === true,
    footer: footerSlots === true,
  };
  const unanchored = comments.filter((entry) => entry.docId === undefined);
  const groups = new Map<string, CommentListEntry[]>();
  for (const entry of comments) {
    if (entry.docId !== undefined) {
      groups.set(entry.docId, [...(groups.get(entry.docId) ?? []), entry]);
    }
  }
  const items = (entries: CommentListEntry[]): string =>
    entries
      .map((entry) =>
        removed.has(entry.id)
          ? removedItem(entry)
          : item({
              entry,
              state: {
                selected: selected.has(entry.id),
                editing: editing?.id === entry.id ? editing.value : undefined,
                slots,
              },
            }),
      )
      .join("");
  const head = ({ title, total }: { title: string; total: number }): string =>
    `<h3 class="mdmark-comment-list-doc-head">${title}<span class="mdmark-comment-list-doc-count">${String(total)} 件</span></h3>`;
  const unanchoredHtml =
    unanchored.length === 0
      ? ""
      : (() => {
          const title =
            unanchoredTitle === undefined
              ? undefined
              : escapeHtml(unanchoredTitle);
          return `<div class="mdmark-comment-list-doc is-unanchored" role="group" aria-label="${title ?? UNANCHORED_LABEL}">${title === undefined ? "" : head({ title, total: unanchored.length })}<ul class="mdmark-comment-list-items">${items(unanchored)}</ul></div>`;
        })();
  const docs = [...groups.values()]
    .map((entries) => {
      const title = escapeHtml(entries[0]?.docTitle ?? "");
      return `<div class="mdmark-comment-list-doc" role="group" aria-label="${title}">${head({ title, total: entries.length })}<ul class="mdmark-comment-list-items">${items(entries)}</ul></div>`;
    })
    .join("");
  return `${listOpenTag(quoteLines)}${bar({ count, total: live.length, actions, id: idProp })}${unanchoredHtml}${docs}</div>`;
};
