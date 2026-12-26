import type { StateCore, Token } from "markdown-it";
import { outsideFootnoteDefinitions } from "../footnote/footnote.syntax.ts";
import { holdHtml, markOwn } from "../shared/own.logic.ts";
import { envOf } from "../shared/tokens.syntax.ts";
import type { MdmarkAlias } from "./aliases.ts";
import {
  type DescriptionSource,
  type DrawDescription,
  descriptionDrawerOf,
} from "./description.ts";
import {
  buildDictionary,
  type Dictionary,
  findWords,
  forEachInline,
  matchableChildren,
} from "./dictionary.ts";
import { fileTitle, relativeHref } from "./paths.ts";
import { type DrawTipValue, renderTermTip } from "./term-tip.part.ts";

/** 用語のツールチップの `id` の頭 */
const TIP_ID_PREFIX = "mdmark-term-";

/** 本文の文字を辞書の単語で区切った 1 つ分: 文字のままの部分と、単語に下線を付けてツールチップを配置した HTML */
export type TermSegment =
  | { kind: "text"; content: string }
  | { kind: "tip"; html: string };

/** 用語・文書の別名に下線を、やめた言い方にマーカーを付けた場所（付けたら、同じ範囲の同じ単語には付けない）。やめた言い方は用語の下線とは別に、言い方ごとに数える */
export type SeenTerms = {
  terms: Set<string>;
  docs: Set<string>;
  avoided: Set<string>;
};

/** 用語・文書の別名の単語の後ろに、やめた言い方の単語を追加した並びを返却する。同じ長さなら先の単語が該当する */
const matchWords = (dictionary: Dictionary): string[] => {
  return dictionary.avoided.size === 0
    ? dictionary.words
    : [...new Set([...dictionary.words, ...dictionary.avoided.keys()])];
};

/** 単語にツールチップを付けるときに、文字の中の全ての単語で共通に使用するもの */
type TipContext = {
  text: string;
  dictionary: Dictionary;
  ownPath: string | undefined;
  seen: SeenTerms;
  nextTipId: () => string;
  draw: DrawDescription;
};

/** 用語の意味の、記法を保った値と出所 */
type MeaningSource = {
  meaningMarkdown?: string | undefined;
  source: DescriptionSource;
};

/** 用語の意味には用語の出所を、関連文書の説明には索引の出所を付けて描く関数を作る */
const tipDrawer =
  ({
    draw,
    meaning,
  }: {
    draw: DrawDescription;
    /** 意味の出所（意味を持たない関連文書だけのツールチップでは `undefined`） */
    meaning: MeaningSource | undefined;
  }): DrawTipValue =>
  ({ value, slot }) =>
    draw(
      slot === "doc" || meaning === undefined
        ? { text: value, source: { kind: "index" } }
        : {
            text: value,
            markdown: meaning.meaningMarkdown,
            source: meaning.source,
          },
    );

/** 描いた説明の HTML を受け取り、代わりに出す文字列を返却する関数 */
export type HoldHtml = (html: string) => string;

/** 文字の中で辞書の単語が該当した場所 */
type FoundWord = ReturnType<typeof findWords>[number];

/** やめた言い方に、言い換えのツールチップを付ける。同じ言い方に付けてあれば `undefined` */
const avoidedTip = ({
  found,
  replacement,
  context,
}: {
  found: FoundWord;
  replacement: MeaningSource & {
    term: string;
    meaning?: string | undefined;
  };
  context: TipContext;
}): string | undefined => {
  const { text, seen, nextTipId, draw } = context;
  if (seen.avoided.has(found.word)) {
    return undefined;
  }
  seen.avoided.add(found.word);
  return renderTermTip({
    text: text.slice(found.start, found.end),
    id: nextTipId(),
    replacement: {
      term: replacement.term,
      ...(replacement.meaning === undefined
        ? {}
        : { meaning: replacement.meaning }),
    },
    drawValue: tipDrawer({ draw, meaning: replacement }),
  });
};

/** エイリアスは、文書の別名と同じ単語でも関連文書を出さず、エイリアスごとに最初の 1 回だけ下線を付ける */
const aliasTip = ({
  found,
  term,
  context,
}: {
  found: FoundWord;
  term: { id: string; alias: MdmarkAlias };
  context: TipContext;
}): string | undefined => {
  const { text, seen, nextTipId, draw } = context;
  if (seen.terms.has(term.id)) {
    return undefined;
  }
  seen.terms.add(term.id);
  return renderTermTip({
    text: text.slice(found.start, found.end),
    id: nextTipId(),
    alias: term.alias,
    drawValue: tipDrawer({ draw, meaning: { source: { kind: "alias" } } }),
  });
};

/** 用語の意味と、単語を別名に持つ関連文書のツールチップを付ける。用語にも文書にも付けてあれば `undefined` */
const meaningTip = ({
  found,
  term,
  context,
}: {
  found: FoundWord;
  term: (MeaningSource & { id: string; meaning: string }) | undefined;
  context: TipContext;
}): string | undefined => {
  const { text, dictionary, ownPath, seen, nextTipId, draw } = context;
  const activeTerm =
    term !== undefined && !seen.terms.has(term.id) ? term : undefined;
  const docs = (dictionary.docs.get(found.word) ?? []).filter(
    (doc) => !seen.docs.has(doc.id),
  );
  if (activeTerm === undefined && docs.length === 0) {
    return undefined;
  }
  if (activeTerm) {
    seen.terms.add(activeTerm.id);
  }
  for (const doc of docs) {
    seen.docs.add(doc.id);
  }
  return renderTermTip({
    text: text.slice(found.start, found.end),
    id: nextTipId(),
    meaning: activeTerm?.meaning ?? "",
    docs: docs.map((doc) => ({
      title: doc.title ?? fileTitle(doc.path),
      href: relativeHref({ fromPath: ownPath, toPath: doc.path }),
      ...(doc.description === undefined
        ? {}
        : { description: doc.description }),
    })),
    drawValue: tipDrawer({ draw, meaning: activeTerm }),
  });
};

/** 該当した単語 1 つのツールチップの HTML。用語 → やめた言い方 → 文書の別名の順に参照する。文書の別名と同じやめた言い方は、関連文書を出さずにやめた言い方にする */
const tipOf = ({
  found,
  context,
}: {
  found: FoundWord;
  context: TipContext;
}): string | undefined => {
  const term = context.dictionary.terms.get(found.word);
  const replacement =
    term === undefined ? context.dictionary.avoided.get(found.word) : undefined;
  if (replacement !== undefined) {
    return avoidedTip({ found, replacement, context });
  }
  if (term?.alias !== undefined) {
    return aliasTip({
      found,
      term: { id: term.id, alias: term.alias },
      context,
    });
  }
  return meaningTip({ found, term, context });
};

/** 部品『Markdownの値』の HTML の頭 */
const VALUE_HEAD = '<span class="mdmark-value">';

/** ツールチップの中の、部品『Markdownの値』で描いた説明を、描いた順に `hold` の返却値へ置き換える */
const holdValues = ({
  html,
  values,
  hold,
}: {
  html: string;
  values: string[];
  hold: HoldHtml;
}): string => {
  let rest = html;
  let done = "";
  for (const value of values) {
    const at = value.startsWith(VALUE_HEAD) ? rest.indexOf(value) : -1;
    if (at >= 0) {
      done += rest.slice(0, at) + hold(value);
      rest = rest.slice(at + value.length);
    }
  }
  return done + rest;
};

/** 文字を辞書の単語で区切る。同じ用語・文書は `seen` にあれば付けず、付けたら `seen` に追加する。ツールチップの `id` は `nextTipId` が決める。単語が 1 つも該当しなければ文字 1 つだけを返却する */
export const termSegments = ({
  text,
  dictionary,
  nonce,
  ownPath,
  seen,
  nextTipId,
  draw,
  hold = (html) => html,
}: {
  /** 照合する文字 */
  text: string;
  /** 辞書 */
  dictionary: Dictionary;
  /** 描く文書の索引のパス（関連文書のリンクの基準） */
  ownPath: string | undefined;
  /** すでに下線を付けた用語・文書 */
  seen: SeenTerms;
  /** 次のツールチップの `id` */
  nextTipId: () => string;
  /** mdmark が出した要素のマーカーの値 */
  nonce: string;
  /** 意味と説明を描く関数 */
  draw: DrawDescription;
  /** 描いた説明の HTML を、許可の検査から外して保留する関数。省くとそのまま出す */
  hold?: HoldHtml | undefined;
}): TermSegment[] => {
  const segments: TermSegment[] = [];
  let cursor = 0;
  for (const found of findWords({ text, words: matchWords(dictionary) })) {
    const values: string[] = [];
    const drawValue: DrawDescription = (value) => {
      const drawn = draw(value);
      values.push(drawn);
      return drawn;
    };
    const html = tipOf({
      found,
      context: { text, dictionary, ownPath, seen, nextTipId, draw: drawValue },
    });
    if (html === undefined) {
      continue;
    }
    if (found.start > cursor) {
      segments.push({ kind: "text", content: text.slice(cursor, found.start) });
    }
    segments.push({
      kind: "tip",
      html: markOwn({ html: holdValues({ html, values, hold }), nonce }),
    });
    cursor = found.end;
  }
  if (cursor < text.length || segments.length === 0) {
    segments.push({ kind: "text", content: text.slice(cursor) });
  }
  return segments;
};

/** `glossary` か `backlinks` がオンなら、本文の文字を辞書の単語と照合し、該当した単語を単語とツールチップの組に置き換える */
export const termsRule = (state: StateCore): void => {
  const env = envOf(state);
  if (env.features["glossary"] !== true && env.features["backlinks"] !== true) {
    return;
  }
  const dictionary = buildDictionary({
    index: env.index,
    docId: env.docId,
    ownGlossary: env.ownGlossary,
    references: env.mdmarkReferences,
    aliases: env.aliases,
    features: env.features,
  });
  if (dictionary.words.length === 0 && dictionary.avoided.size === 0) {
    return;
  }
  const ownPath = env.index?.docs.find((doc) => doc.id === env.docId)?.path;
  // 同じ用語・文書は、セクションごとに最初に出たところだけに下線を付ける
  let seenSection = -1;
  let seen: SeenTerms = {
    terms: new Set(),
    docs: new Set(),
    avoided: new Set(),
  };
  // 埋め込んだ HTML が先に使用した番号の続きから振る
  let tipNumber = env.termTipCount ?? 0;
  const nextTipId = (): string => {
    tipNumber += 1;
    env.termTipCount = tipNumber;
    return `${TIP_ID_PREFIX}${String(tipNumber)}`;
  };

  env.heldHtml ??= [];
  const held = env.heldHtml;
  const hold: HoldHtml = (html) => holdHtml({ html, held, nonce: env.nonce });

  // 脚注の定義の中身には用語の下線を付けない
  forEachInline({
    tokens: outsideFootnoteDefinitions(state.tokens),
    callback: ({ inline, section }) => {
      if (section !== seenSection) {
        seenSection = section;
        seen = { terms: new Set(), docs: new Set(), avoided: new Set() };
      }
      const children = inline.children ?? [];
      const matchable = new Set(matchableChildren(inline));
      const rebuilt: Token[] = [];
      children.forEach((...[child, position]) => {
        if (!matchable.has(position)) {
          rebuilt.push(child);
          return;
        }
        const segments = termSegments({
          text: child.content,
          dictionary,
          ownPath,
          seen,
          nextTipId,
          nonce: env.nonce,
          draw: descriptionDrawerOf(env),
          hold,
        });
        if (segments.every((segment) => segment.kind === "text")) {
          rebuilt.push(child);
          return;
        }
        for (const segment of segments) {
          if (segment.kind === "text") {
            rebuilt.push(textToken({ state, content: segment.content }));
          } else {
            const tip = new state.Token("html_inline", "", 0);
            tip.content = segment.html;
            rebuilt.push(tip);
          }
        }
      });
      inline.children = rebuilt;
    },
  });
};

/** 文字だけのトークンを作る */
const textToken = ({
  state,
  content,
}: {
  state: StateCore;
  content: string;
}): Token => {
  const token = new state.Token("text", "", 0);
  token.content = content;
  return token;
};
