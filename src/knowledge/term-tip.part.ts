import { renderMarkdownValue } from "../markdown-value/markdown-value.part.ts";
import { hasValueFocusTarget } from "../markdown-value/value-html.logic.ts";
import { escapeHtml } from "../shared/escape.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";
import { entryOf } from "../shared/narrow.logic.ts";
import type { MdmarkAlias } from "./aliases.ts";

/** コマンドのコピーのボタンの状態 */
export type TermTipCopyState = "idle" | "copied" | "failed";

/** エイリアスの種類ごとの区分の見出し（`avoid` は「代わりの用語」の区分で出す） */
const ALIAS_HEADINGS = {
  term: "用語",
  doc: "文書",
  command: "コマンド",
  url: "URL",
  skill: "スキル",
  tool: "ツール",
  path: "パス",
} as const;

/** コピーのボタンの状態ごとの文言とアイコン（コードブロックのコピーと同じ） */
export const COMMAND_COPY_STATES = {
  idle: { text: "コピー", icon: "copy" },
  copied: { text: "コピーしました", icon: "check" },
  failed: { text: "コピーできませんでした", icon: "circle-alert" },
} as const;

/** コピーのボタンの中に配置する、状態のアイコンと文言の HTML を返却する */
export const renderTermTipCopy = (state: TermTipCopyState): string => {
  const { text, icon } = COMMAND_COPY_STATES[state];
  return `${iconSvg(icon)}${text}`;
};

/** URL を `a` のリンクにしてよいか（http・https だけ） */
const isHttpUrl = (url: string): boolean => {
  return /^https?:\/\//i.test(url);
};

/** ツールチップの「関連文書」に並べる文書 1 つ */
export type TermTipDoc = {
  /** 文書のタイトル */
  title: string;
  /** 描く文書を基準にした相対パス */
  href: string;
  /** 索引の `description` */
  description?: string;
};

/** 意味か説明の文字から HTML を返却する関数。`slot` は値の場所（`doc` は関連文書の `description`、ほかは `meaning`） */
export type DrawTipValue = (options: {
  value: string;
  slot: "meaning" | "doc";
}) => string;

/** 区分 1 つ（見出しと中身）の HTML */
const renderSection = ({
  heading,
  body,
}: {
  heading: string;
  body: string;
}): string => {
  return `<span class="mdmark-term-tip-section"><span class="mdmark-term-tip-heading">${heading}</span>${body}</span>`;
};

/** 本文の単語に破線の下線を付け、直後に「用語」の意味と「関連文書」のツールチップを配置する HTML を返却する。意味も関連文書も無ければ単語をそのまま返却する。`replacement` を指定すると、単語に波線のマーカーを引き、「代わりの用語」だけのツールチップを配置する（`meaning`・`docs` は使用しない） */
export const renderTermTip = ({
  text,
  id,
  meaning = "",
  docs = [],
  replacement,
  alias,
  copy = "idle",
  below = false,
  drawValue = ({ value }) => renderMarkdownValue({ markdown: value }),
}: {
  /** 下線を付ける本文の単語 */
  text: string;
  /** ツールチップの要素の `id` */
  id: string;
  /** 「用語」に出す意味。空なら「用語」の区分を出さない */
  meaning?: string | undefined;
  /** 「関連文書」に並べる文書。空なら「関連文書」の区分を出さない */
  docs?: TermTipDoc[] | undefined;
  /** `text` がやめた言い方のときの代わりの用語。`meaning` が無ければ意味を配置しない */
  replacement?: { term: string; meaning?: string } | undefined;
  /** `text` が一致したエイリアス。指定すると種類ごとの区分を出し、`meaning`・`docs` は使用しない */
  alias?: MdmarkAlias | undefined;
  /** コマンドのコピーのボタンの状態（`mount` が付けた状態）。省くと `idle` */
  copy?: TermTipCopyState | undefined;
  /** 単語の下に開いた外観にするか。ストーリーが下に開いた状態を出すために使用し、`render` は指定しない */
  below?: boolean;
  /** 意味と説明を描く関数。省くと Markdown の値として描く */
  drawValue?: DrawTipValue | undefined;
}): string => {
  const word = escapeHtml(text);
  if (alias !== undefined && replacement === undefined) {
    return renderAliasTip({ text, id, alias, copy, below, drawValue });
  }
  if (replacement !== undefined) {
    return renderAvoidedTip({ word, id, replacement, below, drawValue });
  }
  return renderWordTip({ word, id, meaning, docs, below, drawValue });
};

/** 単語とツールチップの組の HTML。`group` は、中へ Tab で移れるツールチップの名前（無ければ、意味だけの `tooltip` にする） */
const renderTipPair = ({
  word,
  id,
  sections,
  group,
  described,
  termClass = "",
  below,
}: {
  word: string;
  id: string;
  sections: string;
  group: string | undefined;
  /** `group` のときに、意味か説明の要素を単語の説明にするか */
  described: boolean;
  termClass?: string;
  below: boolean;
}): string => {
  const tipId = escapeHtml(id);
  const reference =
    group === undefined
      ? ` aria-describedby="${tipId}"`
      : `${termDescribedBy({ described, target: `${tipId}-meaning` })} aria-details="${tipId}"`;
  const role =
    group === undefined
      ? 'role="tooltip"'
      : `role="group" aria-label="${group}"`;
  const wrapClass = below ? "mdmark-term-wrap is-below" : "mdmark-term-wrap";
  return `<span class="${wrapClass}"><span class="mdmark-term${termClass}" tabindex="0"${reference}>${word}</span><span class="mdmark-term-tip" id="${tipId}" ${role}><span class="mdmark-term-tip-frame">${sections}</span></span></span>`;
};

/** 代わりの用語のツールチップを、やめた言い方の直後に配置した HTML を返却する */
const renderAvoidedTip = ({
  word,
  id,
  replacement,
  below,
  drawValue,
}: {
  word: string;
  id: string;
  replacement: { term: string; meaning?: string };
  below: boolean;
  drawValue: DrawTipValue;
}): string => {
  const html =
    replacement.meaning === undefined
      ? undefined
      : drawValue({ value: replacement.meaning, slot: "meaning" });
  const group = hasValueFocusTarget(html ?? "");
  return renderTipPair({
    word,
    id,
    sections: renderReplacementSection({
      term: replacement.term,
      html,
      meaningId: group ? `${escapeHtml(id)}-meaning` : undefined,
    }),
    group: group ? `「${word}」の代わりの用語` : undefined,
    described: true,
    termClass: " mdmark-term-avoided",
    below,
  });
};

/** 意味・関連文書のツールチップを単語の直後に配置した HTML を返却する。意味も関連文書も無ければ単語のみにする */
const renderWordTip = ({
  word,
  id,
  meaning,
  docs,
  below,
  drawValue,
}: {
  word: string;
  id: string;
  meaning: string;
  docs: TermTipDoc[];
  below: boolean;
  drawValue: DrawTipValue;
}): string => {
  if (meaning === "" && docs.length === 0) {
    return word;
  }
  const html =
    meaning === "" ? "" : drawValue({ value: meaning, slot: "meaning" });
  const group = docs.length > 0 || hasValueFocusTarget(html);
  const meaningId = group ? `${escapeHtml(id)}-meaning` : undefined;
  const termSection =
    meaning === ""
      ? ""
      : renderSection({
          heading: "用語",
          body: renderMeaning({ html, meaningId }),
        });
  const sections = `${termSection}${renderDocsSection({ docs, drawValue })}`;
  return renderTipPair({
    word,
    id,
    sections,
    group: group ? wordTipLabel({ word, meaning, docs }) : undefined,
    described: meaning !== "",
    below,
  });
};

/** 中へ Tab で移れるツールチップの名前を返却する */
const wordTipLabel = ({
  word,
  meaning,
  docs,
}: {
  word: string;
  meaning: string;
  docs: TermTipDoc[];
}): string => {
  if (docs.length === 0) {
    return `「${word}」の用語`;
  }
  return `「${word}」の${meaning === "" ? "" : "用語と"}関連文書`;
};

/** 描いた意味か説明の要素。`meaningId` は、単語の説明として指すときだけ付ける */
const renderMeaning = ({
  html,
  meaningId,
}: {
  html: string;
  meaningId: string | undefined;
}): string => {
  const idAttribute = meaningId === undefined ? "" : ` id="${meaningId}"`;
  return `<span class="mdmark-term-tip-meaning"${idAttribute}>${html}</span>`;
};

/** 単語に付ける `aria-describedby` の属性を返却する（説明が無ければ空） */
const termDescribedBy = ({
  described,
  target,
}: {
  described: boolean;
  target: string;
}): string => {
  return described ? ` aria-describedby="${target}"` : "";
};

/** 「代わりの用語」の区分の HTML を返却する */
const renderReplacementSection = ({
  term,
  html,
  meaningId,
}: {
  term: string;
  /** 描いた意味（意味を持たなければ `undefined`） */
  html: string | undefined;
  meaningId: string | undefined;
}): string => {
  const meaning = html === undefined ? "" : renderMeaning({ html, meaningId });
  return renderSection({
    heading: "代わりの用語",
    body: `<span class="mdmark-term-tip-replacement">${escapeHtml(term)}</span>${meaning}`,
  });
};

/** 「関連文書」の区分の HTML を返却する（文書が無ければ空） */
const renderDocsSection = ({
  docs,
  drawValue,
}: {
  docs: TermTipDoc[];
  drawValue: DrawTipValue;
}): string => {
  if (docs.length === 0) {
    return "";
  }
  const items = docs
    .map((doc) => {
      const description = doc.description
        ? `<span class="mdmark-term-tip-doc-desc">${drawValue({ value: doc.description, slot: "doc" })}</span>`
        : "";
      return `<span class="mdmark-term-tip-doc" role="listitem"><a href="${escapeHtml(doc.href)}">${escapeHtml(doc.title)}</a>${description}</span>`;
    })
    .join("");
  return renderSection({
    heading: "関連文書",
    body: `<span class="mdmark-term-tip-docs" role="list">${items}</span>`,
  });
};

/** エイリアスの種類ごとの区分の中身（名前・説明・種類の項目）と、ツールチップの役割・単語に付ける属性を返却する */
const renderAliasTip = ({
  text,
  alias,
  copy,
  below,
  id,
  drawValue,
}: {
  text: string;
  id: string;
  alias: MdmarkAlias;
  copy: TermTipCopyState;
  below: boolean;
  drawValue: DrawTipValue;
}): string => {
  const word = escapeHtml(text);
  const heading =
    entryOf({ table: ALIAS_HEADINGS, key: alias.alias_type }) ?? "";
  const description = alias.description ?? "";
  const html =
    description === ""
      ? ""
      : drawValue({ value: description, slot: "meaning" });
  const kind = renderAliasKind({ alias, copy, word });
  const label =
    kind.label === "" && hasValueFocusTarget(html)
      ? `「${word}」の${heading}`
      : kind.label;
  const name = `<span class="mdmark-term-tip-name">${escapeHtml(alias.name)}</span>`;
  const meaning =
    description === ""
      ? ""
      : renderMeaning({ html, meaningId: `${escapeHtml(id)}-meaning` });
  return renderTipPair({
    word,
    id,
    sections: renderSection({
      heading,
      body: `${name}${meaning}${kind.body}`,
    }),
    group: label === "" ? undefined : label,
    described: description !== "",
    below,
  });
};

/** 種類の項目の HTML と、ツールチップの名前（中へ Tab で移れる `group` にするときだけ。それ以外は空）の組 */
type AliasKindPart = { body: string; label: string };

/** エイリアスの種類の項目（コマンド・リンク・値）の HTML と、ツールチップの名前を返却する */
const renderAliasKind = ({
  alias,
  copy,
  word,
}: {
  alias: MdmarkAlias;
  copy: TermTipCopyState;
  word: string;
}): AliasKindPart => {
  // コマンドとリンクを持つツールチップは、中へ Tab で移れるよう `group` にする
  if (alias.alias_type === "command" && alias.command !== undefined) {
    return renderAliasCommand({
      command: alias.command,
      cwd: alias.cwd,
      copy,
      word,
    });
  }
  if (alias.alias_type === "url" && alias.url !== undefined) {
    return renderAliasUrl({ url: alias.url, word });
  }
  const value = aliasValueOf(alias);
  return {
    body:
      value === undefined
        ? ""
        : `<code class="mdmark-term-tip-code">${escapeHtml(value)}</code>`,
    label: "",
  };
};

/** コマンドの種類の項目（コマンド・コピーのボタン・実行場所・通知）を返却する */
const renderAliasCommand = ({
  command,
  cwd,
  copy,
  word,
}: {
  command: string;
  cwd: string | undefined;
  copy: TermTipCopyState;
  word: string;
}): AliasKindPart => {
  const copyState = COMMAND_COPY_STATES[copy];
  let body = `<span class="mdmark-term-tip-command"><code>${escapeHtml(command)}</code><button class="mdmark-term-tip-copy" type="button" data-state="${copy}">${renderTermTipCopy(copy)}</button></span>`;
  if (cwd !== undefined && cwd !== "") {
    body += `<span class="mdmark-term-tip-fields"><span class="mdmark-term-tip-label">実行場所</span><span class="mdmark-term-tip-value">${escapeHtml(cwd)}</span></span>`;
  }
  const status = copy === "idle" ? "" : `コマンドを${copyState.text}`;
  body += `<span class="mdmark-visually-hidden mdmark-term-tip-status" role="status">${status}</span>`;
  return { body, label: `「${word}」のコマンド` };
};

/** URL の種類の項目を返却する。http・https 以外はリンクにしない */
const renderAliasUrl = ({
  url,
  word,
}: {
  url: string;
  word: string;
}): AliasKindPart => {
  if (isHttpUrl(url)) {
    return {
      body: `<a class="mdmark-term-tip-link" href="${escapeHtml(url)}">${escapeHtml(url)}</a>`,
      label: `「${word}」の URL`,
    };
  }
  return {
    body: `<span class="mdmark-term-tip-link">${escapeHtml(url)}</span>`,
    label: "",
  };
};

/** スキル・ツール・パスの種類の値を返却する（それ以外の種類は `undefined`） */
const aliasValueOf = (alias: MdmarkAlias): string | undefined => {
  switch (alias.alias_type) {
    case "skill":
      return alias.skill;
    case "tool":
      return alias.tool;
    case "path":
      return alias.path;
    case "avoid":
    case "command":
    case "doc":
    case "term":
    case "url":
      return undefined;
  }
};
