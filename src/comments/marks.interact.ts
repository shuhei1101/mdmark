import {
  COMMENT_BLOCKS,
  type CommentAnchor,
  type CommentText,
} from "./anchor.ts";
import { renderCommentMark } from "./comment.part.ts";
import type { MdmarkComment } from "./spec.ts";

/** このどれかを直下に持つ要素の、直下の空白のみの文字を、ブロックの間の空白とみなす */
const BLOCK_ELEMENTS =
  "p, ul, ol, li, pre, table, thead, tbody, tfoot, tr, td, th, blockquote, details, section, div, figure, dl, dt, dd, hr, h1, h2, h3, h4, h5, h6";

/** 1 つの範囲に付いたコメントのまとまり */
export type CommentGroup = {
  /** 範囲を見分ける値（`{始まり}:{終わり}`） */
  key: string;
  /** 最初のコメントの `quote` */
  quote: string;
  /** 付いたコメント（`load` が返却した順） */
  comments: MdmarkComment[];
};

/** 付けたマーカーの操作 */
export type CommentMarks = {
  /** 本文に出る順の、マーカーと、持つコメント（まとまりの順、まとまりの中は `load` の順） */
  marked: ReadonlyMap<HTMLElement, MdmarkComment[]>;
  /** 箇所にマーカーを付ける。先に `clear` を呼んでから集めた本文の文字を指定する */
  apply: (args: { anchors: CommentAnchor[]; collected: CommentText }) => void;
  /** マーカーを中の文字に戻し、線の状態も初期に戻す */
  clear: () => void;
  /** その `id` のコメントの本文を書き換える */
  update: (comment: { id: string; body: string }) => void;
  /** その `id` のコメントを全てのマーカーから除き、コメントが残らないマーカーを中の文字に戻す */
  remove: (id: string) => void;
  /** マーカーが持つコメントのまとまり。取り除いたマーカーは空の配列 */
  groupsOf: (mark: HTMLElement) => CommentGroup[];
  /** 持つコメントの組み合わせが同じマーカー（本文に出る順。先頭が Tab で止まるマーカー） */
  sameAs: (mark: HTMLElement) => HTMLElement[];
  /** その `id` のコメントを持つマーカー（本文に出る順。先頭は必ず Tab で止まるマーカー） */
  withId: (id: string) => HTMLElement[];
  /** 吹き出しを開いているマーカーを記録し、線と `aria-expanded` を合わせる */
  setOpened: (mark: HTMLElement | undefined) => void;
  /** 強調するコメントを記録し、線を合わせる */
  setFocused: (id: string | undefined) => void;
  /** 強調しているコメントの `id` */
  focusedId: () => string | undefined;
};

/** 文字のセクションの中の範囲と、その範囲を含む箇所 */
type Piece = { node: Text; from: number; to: number; anchors: CommentAnchor[] };

/** ブロックの間の空白のみのセクションか（`pre` の中の空白は本文の文字として扱う） */
const isBlockGap = (node: Text): boolean => {
  const parent = node.parentElement;
  return (
    parent !== null &&
    node.data.trim() === "" &&
    parent.closest("pre") === null &&
    [...parent.children].some((child) => child.matches(BLOCK_ELEMENTS))
  );
};

/** 文字のセクションの中で区切る位置を、重なりなく昇順に並べる */
const cutsOf = ({
  node,
  start,
  anchors,
}: {
  node: Text;
  start: number;
  anchors: CommentAnchor[];
}): number[] => {
  const cuts = [0, node.length];
  for (const anchor of anchors) {
    cuts.push(anchor.start - start, anchor.end - start);
  }
  // コードブロックは行ごとに線を閉じるため、改行の前後でも区切る
  if (node.parentElement?.closest("pre")) {
    for (const { index } of node.data.matchAll(/\n/g)) {
      cuts.push(index, index + 1);
    }
  }
  return [...new Set(cuts)]
    .filter((cut) => cut >= 0 && cut <= node.length)
    .sort((...[a, b]) => a - b);
};

/** 箇所の境界と文字のセクションの境界で文字を区切り、区切りごとに、持つ箇所を返却する */
export const splitAnchors = ({
  anchors,
  collected,
}: {
  /** `locateComments` の箇所 */
  anchors: CommentAnchor[];
  /** `commentText` の本文の文字 */
  collected: CommentText;
}): Piece[] => {
  const sorted = [...anchors].sort(
    (...[a, b]) => a.start - b.start || a.end - b.end,
  );
  const blocked = new Set(collected.blocked.map(({ start }) => start));
  return collected.nodes.flatMap(({ node, start }): Piece[] => {
    const end = start + node.length;
    const inside = sorted.filter(
      (anchor) => anchor.start < end && start < anchor.end,
    );
    if (inside.length === 0 || blocked.has(start) || isBlockGap(node)) {
      return [];
    }
    const cuts = cutsOf({ node, start, anchors: inside });
    return cuts.slice(1).flatMap((...[to, index]): Piece[] => {
      const from = cuts[index] ?? 0;
      const covering = inside.filter(
        (anchor) => anchor.start <= start + from && start + to <= anchor.end,
      );
      const isLineBreak =
        node.data.slice(from, to) === "\n" &&
        node.parentElement?.closest("pre") != null;
      return covering.length === 0 || isLineBreak
        ? []
        : [{ node, from, to, anchors: covering }];
    });
  });
};

/** 線をつなげるマーカーどうしかを決める、マーカーを囲む要素 */
type Surroundings = {
  block: Element | null;
  code: Element | null;
};

/** マーカー 1 つの記録 */
type Entry = Surroundings & {
  mark: HTMLElement;
  /** 本文の文字の中の始まりの位置 */
  start: number;
  /** 本文の文字の中の終わりの位置 */
  end: number;
  groups: CommentGroup[];
};

/** マーカーを囲む要素。`pre` の中では、単語ごとに分かれた要素が異なってもつなげるため `code` を記録しない */
const surroundingsOf = (mark: HTMLElement): Surroundings => ({
  block: mark.closest(COMMENT_BLOCKS),
  code: mark.closest("pre") ? null : mark.closest("code"),
});

/** 文字のセクションの範囲を `mark` で包む。`Range` は残っている数だけ DOM の変更のたびに更新されて遅くなるため、使用しない */
const wrap = ({ node, from, to }: Omit<Piece, "anchors">): HTMLElement => {
  if (to < node.length) {
    node.splitText(to);
  }
  const target = from > 0 ? node.splitText(from) : node;
  const mark = document.createElement("mark");
  target.replaceWith(mark);
  mark.append(target);
  return mark;
};

/** 持つコメントの組み合わせを見分ける値 */
const combinationOf = ({ groups }: Entry): string =>
  groups.map(({ key }) => key).join("|");

/** マーカーの外観と操作を決める、`renderCommentMark` の引数 */
type Look = Omit<Parameters<typeof renderCommentMark>[0], "text">;

/** 線の種類。強調は吹き出しの線より優先する */
const lineOf = ({ focused, expanded }: Look): string =>
  focused ? "focused" : expanded ? "expanded" : "";

/** 隣り合う 2 つのマーカーの線をつなげるか */
const isJoined = ({
  before,
  after,
}: {
  before: { entry: Entry; look: Look };
  after: { entry: Entry; look: Look };
}): boolean =>
  before.entry.end === after.entry.start &&
  before.entry.block === after.entry.block &&
  before.entry.code === after.entry.code &&
  lineOf(before.look) !== "" &&
  lineOf(before.look) === lineOf(after.look);

/** `root` の中のマーカーを付ける・取り除く・書き換える操作を返却する */
export const createCommentMarks = (root: HTMLElement): CommentMarks => {
  let entries: Entry[] = [];
  const byMark = new Map<HTMLElement, Entry>();
  const marked = new Map<HTMLElement, MdmarkComment[]>();
  let opened: HTMLElement | undefined;
  let focused: string | undefined;
  // マーカーに今付いている属性の見本と、引数の値の組ごとに 1 つ保持する見本
  const applied = new Map<HTMLElement, Element>();
  const samples = new Map<string, Element>();

  /** 引数の値の組に合う、属性の見本の要素を返却する */
  const sampleOf = (look: Look): Element | undefined => {
    const key = JSON.stringify(look);
    const known = samples.get(key);
    if (known) {
      return known;
    }
    const template = document.createElement("template");
    template.innerHTML = renderCommentMark({ ...look, text: "" });
    const sample = template.content.firstElementChild ?? undefined;
    if (sample) {
      samples.set(key, sample);
    }
    return sample;
  };
  /** 見本が変わったマーカーのみ、属性を見本に合わせる */
  const paint = ({ mark, look }: { mark: HTMLElement; look: Look }): void => {
    const previous = applied.get(mark);
    const sample = sampleOf(look);
    if (!sample || sample === previous) {
      return;
    }
    for (const { name } of previous?.attributes ?? []) {
      if (!sample.hasAttribute(name)) {
        mark.removeAttribute(name);
      }
    }
    for (const { name, value } of sample.attributes) {
      if (mark.getAttribute(name) !== value) {
        mark.setAttribute(name, value);
      }
    }
    applied.set(mark, sample);
  };
  /** 全てのマーカーの引数の値を求め、変わったマーカーの属性を書き換える */
  const sync = (): void => {
    const openedEntry = opened && byMark.get(opened);
    const openedKey = openedEntry && combinationOf(openedEntry);
    const seen = new Set<string>();
    const looks = entries.map((entry) => {
      const key = combinationOf(entry);
      const interactive = !seen.has(key);
      seen.add(key);
      const comments = entry.groups.flatMap((group) => group.comments);
      const look: Look = {
        interactive,
        overlap: comments.length > 1,
        focused: comments.some(({ id }) => id === focused),
        expanded: key === openedKey,
      };
      return { entry, look };
    });
    const joins = looks.map((...[after, index]) => {
      const before = looks[index - 1];
      return before !== undefined && isJoined({ before, after });
    });
    looks.forEach((...[{ entry, look }, index]) => {
      paint({
        mark: entry.mark,
        look: {
          ...look,
          joinStart: joins[index] ?? false,
          joinEnd: joins[index + 1] ?? false,
        },
      });
    });
  };
  /** 記録したまとまりから、マーカーごとのコメントを作り直す */
  const refresh = (): void => {
    marked.clear();
    for (const { mark, groups } of entries) {
      marked.set(
        mark,
        groups.flatMap((group) => group.comments),
      );
    }
  };
  /** マーカーを中の文字に戻す */
  const unwrap = (mark: HTMLElement): void => {
    mark.replaceWith(...mark.childNodes);
    byMark.delete(mark);
    applied.delete(mark);
  };
  /** 全てのまとまりのコメントを変える */
  const changeComments = (
    change: (comments: MdmarkComment[]) => MdmarkComment[],
  ): void => {
    for (const group of new Set(entries.flatMap(({ groups }) => groups))) {
      group.comments = change(group.comments);
      group.quote = group.comments[0]?.quote ?? group.quote;
    }
  };

  return {
    marked,
    apply: ({ anchors, collected }) => {
      const groups = new Map(
        anchors.map((anchor): [CommentAnchor, CommentGroup] => [
          anchor,
          {
            key: `${String(anchor.start)}:${String(anchor.end)}`,
            quote: anchor.comments[0]?.quote ?? "",
            comments: anchor.comments,
          },
        ]),
      );
      const starts = new Map(
        collected.nodes.map(({ node, start }) => [node, start]),
      );
      // 文字のセクションの中の位置がずれないよう、後ろの区切りから包む
      entries = splitAnchors({ anchors, collected })
        .reverse()
        .map((piece): Entry => {
          const start = starts.get(piece.node) ?? 0;
          const mark = wrap(piece);
          return {
            mark,
            start: start + piece.from,
            end: start + piece.to,
            groups: piece.anchors.flatMap((anchor) => groups.get(anchor) ?? []),
            ...surroundingsOf(mark),
          };
        })
        .reverse();
      for (const entry of entries) {
        byMark.set(entry.mark, entry);
      }
      refresh();
      sync();
    },
    clear: () => {
      for (const { mark } of entries) {
        unwrap(mark);
      }
      entries = [];
      opened = undefined;
      focused = undefined;
      marked.clear();
      root.normalize();
    },
    update: ({ id, body }) => {
      changeComments((comments) =>
        comments.map((comment) =>
          comment.id === id ? { ...comment, body } : comment,
        ),
      );
      refresh();
    },
    remove: (id) => {
      changeComments((comments) =>
        comments.filter((comment) => comment.id !== id),
      );
      for (const entry of entries) {
        entry.groups = entry.groups.filter(
          ({ comments }) => comments.length > 0,
        );
        if (entry.groups.length === 0) {
          unwrap(entry.mark);
        }
      }
      entries = entries.filter(({ groups }) => groups.length > 0);
      root.normalize();
      refresh();
      sync();
    },
    groupsOf: (mark) => [...(byMark.get(mark)?.groups ?? [])],
    sameAs: (mark) => {
      const target = byMark.get(mark);
      const key = target && combinationOf(target);
      return entries
        .filter((entry) => combinationOf(entry) === key)
        .map((entry) => entry.mark);
    },
    withId: (id) =>
      entries
        .filter(({ groups }) =>
          groups.some(({ comments }) =>
            comments.some((comment) => comment.id === id),
          ),
        )
        .map(({ mark }) => mark),
    setOpened: (mark) => {
      opened = mark;
      sync();
    },
    setFocused: (id) => {
      focused = id;
      sync();
    },
    focusedId: () => focused,
  };
};
