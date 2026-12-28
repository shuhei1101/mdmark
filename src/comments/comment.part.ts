import {
  CircleAlert,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Trash2,
  X,
} from "lucide";
import { escapeHtml } from "../shared/escape.logic.ts";
import { iconNodeBody, iconSvgOf } from "../shared/icon-node.logic.ts";
import { shortenText } from "../shared/shorten.logic.ts";
import type { MdmarkSelectionAction } from "./spec.ts";

/** 入力欄に出す通知し。`empty` は本文が空のまま保存したとき、`failed` は保存できなかったとき。`updateFailed`・`removeFailed` は吹き出しで修正・削除できなかったとき、`removeConfirm` は削除の確認の文 */
export const COMMENT_MESSAGES = {
  empty: "コメントを記載してから保存してください。",
  failed:
    "コメントを保存できませんでした。記載したコメントは残っています。もう一度「コメントを保存」を押してください。",
  updateFailed:
    "コメントを保存できませんでした。記載したコメントは残っています。もう一度「保存」を押してください。",
  removeFailed:
    "コメントを削除できませんでした。もう一度「削除」を押してください。",
  removeConfirm: "このコメントを削除しますか? 削除すると元に戻せません。",
};

/** コメントのマーカーを指すスクリーンリーダーの説明の `id` */
export const COMMENT_HINT_ID = "mdmark-comment-hint";

/** 余白のマーカーのスクリーンリーダー向けの名前とツールチップに入れる、選んだ文字の上限 */
const MARKER_QUOTE_MAX_CHARS = 50;

/** 余白のマーカーのスクリーンリーダー向けの名前に添える、閉じた中の種類ごとの文言 */
export const CLOSED_LABELS = {
  section: "閉じたセクションの中",
  tab: "選ばれていないタブの中",
  row: "閉じた行の詳細の中",
} as const satisfies Record<string, string>;

/** 箇所を包む、いちばん外側の閉じた要素の種類 */
export type CommentClosedKind = keyof typeof CLOSED_LABELS;

/** 入力欄の状態 */
export type CommentFormState = "idle" | "saving" | "empty" | "failed";

/** 削除の確認の状態 */
export type CommentRemoveState = "idle" | "removing" | "failed";

/** 吹き出しの本文の欄の通知を指す `id` の頭の既定 */
const EDIT_FIELD_ID = "mdmark-comment-edit";

/** 入力した文字のままの本文から HTML を返却する関数。`dist/comments.js` は Markdown の処理を持たないため、呼ぶ側が指定する */
export type DrawCommentBody = (body: string) => string;

/** コメントの本文の要素。値はブロックを持つため、段落でなく `div` に入れる */
const renderBody = ({
  body,
  drawBody,
}: {
  body: string;
  drawBody: DrawCommentBody;
}): string => `<div class="mdmark-comment-body">${drawBody(body)}</div>`;

/** 「コメント」のボタンの HTML を返却する */
export const renderCommentButton = (): string => {
  const icon = iconSvgOf(iconNodeBody(MessageSquarePlus));
  return `<button class="mdmark-comment-add" type="button">${icon}コメント</button>`;
};

/** コメントを記載して保存する入力欄の HTML を返却する */
export const renderCommentForm = ({
  quote,
  body = "",
  state = "idle",
  id,
}: {
  /** 選んだ文字 */
  quote: string;
  /** 本文の欄に入っている文字 */
  body?: string | undefined;
  /** 入力欄の状態（既定 `idle`） */
  state?: CommentFormState | undefined;
  /** 入力欄の要素の `id` の頭 */
  id: string;
}): string => {
  const message =
    state === "empty" || state === "failed" ? COMMENT_MESSAGES[state] : "";
  const invalid = message !== "";
  const saving = state === "saving";
  const errorId = `${escapeHtml(id)}-error`;
  const icon = iconSvgOf(iconNodeBody(CircleAlert));
  return `<div class="mdmark-comment-popover mdmark-comment-form" role="dialog" aria-label="コメント追加"${saving ? ' aria-busy="true"' : ""}><form novalidate><p class="mdmark-comment-quote" title="${escapeHtml(quote)}">「${escapeHtml(quote)}」へのコメント</p><label class="mdmark-comment-field">コメント<textarea name="body" rows="3" aria-describedby="${errorId}"${invalid ? ' aria-invalid="true"' : ""}>${escapeHtml(body)}</textarea></label><p class="mdmark-comment-error" id="${errorId}" role="alert"${invalid ? "" : " hidden"}>${icon}<span>${escapeHtml(message)}</span></p><div class="mdmark-comment-actions"><button class="mdmark-comment-button" type="button" data-action="cancel">キャンセル</button><button class="mdmark-comment-button is-primary" type="submit"${saving ? " disabled" : ""}>${saving ? "保存しています…" : "コメントを保存"}</button></div></form></div>`;
};

/** コメントが付いた本文の文字を包むマーカーの HTML を返却する */
export const renderCommentMark = ({
  text,
  expanded = false,
  focused = false,
  overlap = false,
  interactive = true,
  joinStart = false,
  joinEnd = false,
}: {
  /** 包む本文の文字 */
  text: string;
  /** 吹き出しを開いているか（既定 `false`） */
  expanded?: boolean;
  /** `focusComment` で移ったマーカーか（既定 `false`） */
  focused?: boolean;
  /** 2 件以上のコメントを持つか（既定 `false`） */
  overlap?: boolean;
  /** 持つコメントの組み合わせが同じマーカーのうち、本文で最初のものか（既定 `true`）。偽なら Tab で止めない */
  interactive?: boolean;
  /** 直前のマーカーと線をつなぐか（既定 `false`） */
  joinStart?: boolean;
  /** 直後のマーカーと線をつなぐか（既定 `false`） */
  joinEnd?: boolean;
}): string => {
  const operation = interactive
    ? ` tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="${String(expanded)}" aria-describedby="${COMMENT_HINT_ID}"`
    : "";
  const states = Object.entries({
    "data-focused": focused,
    "data-expanded": expanded,
    "data-overlap": overlap,
    "data-join-start": joinStart,
    "data-join-end": joinEnd,
  })
    .filter(([, on]) => on)
    .map(([name]) => ` ${name}`)
    .join("");
  return `<mark class="mdmark-comment-mark"${operation}${states}>${escapeHtml(text)}</mark>`;
};

/** 本文の欄の通知の HTML を返却する。`message` が空なら隠す */
const renderError = ({
  message,
  id,
}: {
  message: string;
  id?: string;
}): string => {
  const icon = iconSvgOf(iconNodeBody(CircleAlert));
  const idAttribute = id === undefined ? "" : ` id="${escapeHtml(id)}"`;
  return `<p class="mdmark-comment-error"${idAttribute} role="alert"${message === "" ? " hidden" : ""}>${icon}<span>${escapeHtml(message)}</span></p>`;
};

/** 本文を書き換える入力欄の項目 */
const renderEditItem = ({
  edit,
  idAttribute,
}: {
  edit: { draft: string; state: CommentFormState; fieldId: string };
  idAttribute: string;
}): string => {
  const message =
    edit.state === "empty"
      ? COMMENT_MESSAGES.empty
      : edit.state === "failed"
        ? COMMENT_MESSAGES.updateFailed
        : "";
  const saving = edit.state === "saving";
  const errorId = `${edit.fieldId}-error`;
  return `<li class="mdmark-comment-item"${idAttribute}><form novalidate${saving ? ' aria-busy="true"' : ""}><label class="mdmark-comment-field">コメント<textarea name="body" rows="3" aria-describedby="${escapeHtml(errorId)}"${message === "" ? "" : ' aria-invalid="true"'}>${escapeHtml(edit.draft)}</textarea></label>${renderError({ message, id: errorId })}<div class="mdmark-comment-actions"><button class="mdmark-comment-button" type="button" data-action="cancel-edit">キャンセル</button><button class="mdmark-comment-button is-primary" type="submit"${saving ? " disabled" : ""}>${saving ? "保存しています…" : "保存"}</button></div></form></li>`;
};

/** 削除の確認を出す項目 */
const renderConfirmItem = ({
  text,
  state,
  idAttribute,
}: {
  text: string;
  state: CommentRemoveState;
  idAttribute: string;
}): string => {
  const removing = state === "removing";
  const error =
    state === "failed"
      ? renderError({ message: COMMENT_MESSAGES.removeFailed })
      : "";
  return `<li class="mdmark-comment-item is-icon-actions"${idAttribute}>${text}${error}<div class="mdmark-comment-confirm"><p>${escapeHtml(COMMENT_MESSAGES.removeConfirm)}</p><div class="mdmark-comment-actions"><button class="mdmark-comment-button" type="button" data-action="cancel-remove">キャンセル</button><button class="mdmark-comment-button is-danger" type="button" data-action="confirm-remove"${removing ? " disabled" : ""}>${removing ? "削除しています…" : "削除"}</button></div></div></li>`;
};

/** 「編集」「削除」のアイコンのボタン */
const renderIconButtons = ({
  canEdit,
  canRemove,
}: {
  canEdit: boolean;
  canRemove: boolean;
}): string => {
  const iconButton = ({
    action,
    label,
    icon,
  }: {
    action: string;
    label: string;
    icon: string;
  }): string =>
    `<button class="mdmark-comment-icon-button" type="button" data-action="${action}" aria-label="${label}" title="${label}">${icon}</button>`;
  return [
    canEdit
      ? iconButton({
          action: "edit",
          label: "編集",
          icon: iconSvgOf(iconNodeBody(Pencil)),
        })
      : "",
    canRemove
      ? iconButton({
          action: "remove",
          label: "削除",
          icon: iconSvgOf(iconNodeBody(Trash2)),
        })
      : "",
  ].join("");
};

/** 吹き出しのコメント 1 件の `li` の HTML を、本文の表示・入力欄・削除の確認のどれかで返却する */
export const renderCommentItem = ({
  body,
  drawBody,
  id,
  canEdit = false,
  canRemove = false,
  edit,
  confirm,
}: {
  /** コメントの本文 */
  body: string;
  /** 本文を描く関数 */
  drawBody: DrawCommentBody;
  /** コメントの `id` */
  id?: string | undefined;
  /** 「編集」を配置するか */
  canEdit?: boolean | undefined;
  /** 「削除」を配置するか */
  canRemove?: boolean | undefined;
  /** 入力欄にするときの本文の欄の文字・状態・通知を指す `id` */
  edit?:
    | { draft: string; state: CommentFormState; fieldId: string }
    | undefined;
  /** 削除の確認を出すときの状態 */
  confirm?: { state: CommentRemoveState } | undefined;
}): string => {
  const idAttribute =
    id === undefined ? "" : ` data-comment-id="${escapeHtml(id)}"`;
  if (edit) {
    return renderEditItem({ edit, idAttribute });
  }
  const text = renderBody({ body, drawBody });
  if (confirm) {
    return renderConfirmItem({ text, state: confirm.state, idAttribute });
  }
  if (!canEdit && !canRemove) {
    return `<li${idAttribute}>${text}</li>`;
  }
  return `<li class="mdmark-comment-item is-icon-actions"${idAttribute}>${text}<div class="mdmark-comment-icon-actions">${renderIconButtons({ canEdit, canRemove })}</div></li>`;
};

/** 吹き出しのタイトル。まとまりが 1 つなら選んだ文字、2 つ以上なら件数を出す（エスケープしない） */
export const commentBubbleTitle = (
  groups: Array<{ quote: string; count: number }>,
): string => {
  const [first] = groups;
  return groups.length === 1 && first
    ? `「${first.quote}」へのコメント`
    : `コメント ${String(groups.reduce((...[sum, { count }]) => sum + count, 0))} 件`;
};

/** 吹き出しの、同じ範囲のコメントのまとまりの HTML を返却する */
export const renderCommentGroup = ({
  quote,
  items,
  id,
  labelled,
}: {
  /** 選んだ文字 */
  quote: string;
  /** `li` の HTML */
  items: string;
  /** 先頭の文字の `id` */
  id: string;
  /** 先頭の文字を出すか（まとまりが 2 つ以上か） */
  labelled: boolean;
}): string => {
  const label = escapeHtml(id);
  const text = escapeHtml(quote);
  return `<section class="mdmark-comment-group"${labelled ? ` aria-labelledby="${label}"` : ""}><p class="mdmark-comment-quote" id="${label}" title="${text}"${labelled ? "" : " hidden"}>「${text}」へのコメント</p><ul class="mdmark-comment-list">${items}</ul></section>`;
};

/** マーカーの下に開く、その箇所に付いたコメントの本文を並べた吹き出しの HTML を返却する */
export const renderCommentBubble = ({
  quote,
  bodies,
  drawBody,
  ids,
  groups,
  canEdit,
  canRemove,
  editIndex,
  draft,
  editState = "idle",
  confirmIndex,
  removeState = "idle",
  id = EDIT_FIELD_ID,
}: {
  /** 選んだ文字（まとまりが 2 つ以上なら最初のまとまりのもの） */
  quote: string;
  /** 付いたコメントの本文（まとまりの順、まとまりの中は保存した順） */
  bodies: string[];
  /** 本文を描く関数 */
  drawBody: DrawCommentBody;
  /** コメントの `id`（`bodies` と同じ順） */
  ids?: string[];
  /** 同じ範囲のコメントのまとまり。`bodies` を先頭から `count` 件ずつ区切る。省くと 1 つにまとめる */
  groups?: Array<{ quote: string; count: number }> | undefined;
  /** 「編集」を配置するか */
  canEdit?: boolean;
  /** 「削除」を配置するか */
  canRemove?: boolean;
  /** 入力欄にするコメントの位置 */
  editIndex?: number | undefined;
  /** 入力欄の本文の欄の文字（既定はそのコメントの本文） */
  draft?: string | undefined;
  /** 入力欄の状態（既定 `idle`） */
  editState?: CommentFormState | undefined;
  /** 削除の確認を出すコメントの位置 */
  confirmIndex?: number | undefined;
  /** 削除の確認の状態（既定 `idle`） */
  removeState?: CommentRemoveState | undefined;
  /** 本文の欄の通知を指す `id` の頭（既定 `mdmark-comment-edit`） */
  id?: string;
}): string => {
  const close = iconSvgOf(iconNodeBody(X));
  const items = bodies.map((...[body, index]) =>
    renderCommentItem({
      body,
      drawBody,
      id: ids?.[index],
      canEdit,
      canRemove,
      edit:
        index === editIndex
          ? {
              draft: draft ?? (editState === "empty" ? "" : body),
              state: editState,
              fieldId: id,
            }
          : undefined,
      confirm: index === confirmIndex ? { state: removeState } : undefined,
    }),
  );
  const parts =
    groups && groups.length > 1 ? groups : [{ quote, count: bodies.length }];
  const labelled = parts.length > 1;
  let taken = 0;
  const sections = parts
    .map((...[part, index]) => {
      const from = taken;
      taken += part.count;
      return renderCommentGroup({
        quote: part.quote,
        items: items.slice(from, taken).join(""),
        id: `${id}-group-${String(index)}`,
        labelled,
      });
    })
    .join("");
  const title = labelled ? "" : ` title="${escapeHtml(quote)}"`;
  return `<div class="mdmark-comment-popover mdmark-comment-bubble" role="dialog" aria-label="コメント" tabindex="-1"><div class="mdmark-comment-head"><p class="mdmark-comment-quote"${title}>${escapeHtml(commentBubbleTitle(parts))}</p><button class="mdmark-comment-close" type="button" aria-label="閉じる" title="閉じる">${close}</button></div><div class="mdmark-comment-groups">${sections}</div></div>`;
};

/** 箇所が見つからないコメントを、選んだ文字と本文の組で並べた一覧の HTML を返却する。空なら空の文字 */
export const renderCommentOrphans = ({
  comments,
  id,
  drawBody,
}: {
  /** 箇所が見つからないコメント */
  comments: Array<{ quote: string; body: string }>;
  /** タイトルの `id` */
  id: string;
  /** 本文を描く関数 */
  drawBody: DrawCommentBody;
}): string => {
  if (comments.length === 0) {
    return "";
  }
  const items = comments
    .map(
      ({ quote, body }) =>
        `<li><p class="mdmark-comment-quote">「${escapeHtml(quote)}」へのコメント</p>${renderBody({ body, drawBody })}</li>`,
    )
    .join("");
  const label = escapeHtml(id);
  return `<section class="mdmark-comment-orphans" aria-labelledby="${label}"><h2 id="${label}">箇所が見つからないコメント</h2><p class="mdmark-comment-orphans-lead">本文が書き換わり、コメントを付けた文字が見つかりません。</p><ul>${items}</ul></section>`;
};

/** 本文の右の余白の列に、コメントの箇所の行の高さで配置するボタンの HTML を返却する */
export const renderCommentMarker = ({
  quote,
  count = 1,
  current = false,
  closed,
}: {
  /** 行の最初の箇所の選んだ文字 */
  quote: string;
  /** 同じ行の箇所の、異なる範囲の数（既定 1） */
  count?: number;
  /** 箇所のうち吹き出しを開いているものがあるか（既定 `false`） */
  current?: boolean;
  /** 箇所を包む、いちばん外側の閉じた要素の種類 */
  closed?: CommentClosedKind;
}): string => {
  const merged = count > 1;
  const where = closed === undefined ? "" : `（${CLOSED_LABELS[closed]}）`;
  // 複数のブロックにまたがる文字は、改行と長さで名前が聞き取りにくくなるため、1 行に省略する
  const shown = shortenText({
    text: quote.replace(/\s+/gu, " "),
    max: MARKER_QUOTE_MAX_CHARS,
  });
  const label = escapeHtml(
    `コメント ${merged ? `${String(count)} 件、` : ""}「${shown}」${where}`,
  );
  const icon = iconSvgOf(iconNodeBody(MessageSquare));
  const attributes = `${closed === undefined ? "" : ` data-closed="${closed}"`}${current ? " data-current" : ""}`;
  return `<button class="mdmark-comment-marker" type="button" aria-label="${label}" title="${label}"${attributes}>${icon}</button>`;
};

/** 本文を選んだときにコメントのボタンの右に並べる、利用側が指定したアイコンだけのボタンの並びの HTML を返却する */
export const renderSelectionActions = ({
  actions,
  wrapped = false,
}: {
  /** 指定の順のボタン。`svg` は探したアイコン（見つからなければ持たない） */
  actions: Array<MdmarkSelectionAction & { svg?: string }>;
  /** コメントのボタンの下に折り返して並べるか（既定 `false`） */
  wrapped?: boolean;
}): string => {
  const buttons = actions
    .map(({ id, label, svg }) => {
      const name = escapeHtml(label);
      const [initial = ""] = label;
      const content = svg ?? escapeHtml(initial);
      return `<button class="mdmark-selection-action" type="button" aria-label="${name}" title="${name}" data-action-id="${escapeHtml(id)}">${content}</button>`;
    })
    .join("");
  return `<div class="mdmark-selection-actions"${wrapped ? " data-wrapped" : ""}>${buttons}</div>`;
};
