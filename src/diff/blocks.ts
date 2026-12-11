import { splitFrontmatter } from "../frontmatter/frontmatter.logic.ts";
import {
  computeDiff,
  type DiffEngine,
  type DiffResult,
  jsdiffEngine,
} from "./compute.ts";
import { renderDiffBlock } from "./diff-blocks.part.ts";
import type { SideBySideRow } from "./diff-side-by-side.part.ts";
import {
  checkRevisions,
  type DiffRevision,
  type DiffSource,
} from "./source.ts";

/** ブロックの色分けのために取り出した結果。`pair` は 2 番目（前）と 1 番目（後）のリビジョンの Markdown、`single` はリビジョンが 1 つ以下、`failed` は一覧か本文を取り出せなかった */
export type DiffPair =
  | { kind: "pair"; before: string; after: string }
  | { kind: "single" }
  | { kind: "failed" };

/** 色を適用する単位。`block` は本文のブロック、`item` はリストの項目、`row` は表の行 */
type BlockUnit = "block" | "item" | "row";

/** 色分けの単位のブロック 1 つと、その元の行の範囲 */
export type BlockRange = {
  /** ブロックの要素（本文かセクションの中身の直下の要素、いちばん外の `li`、`tbody` の `tr`） */
  element: HTMLElement;
  /** 部品『差分のブロック』の `unit` に指定する値 */
  unit: BlockUnit;
  /** ブロックの `data-source-line`（0 始まり） */
  start: number;
  /** 次のブロックの `data-source-line` の 1 つ前。最後のブロックは文書の最後の行 */
  end: number;
};

/** 色分けの片側（前か後）の Markdown と、それを今の描き方で描いた中身 */
type Side = {
  /** 描いた中身（画面に配置する前の `template` の中身） */
  root: ParentNode;
  /** 描いた Markdown */
  markdown: string;
};

/** 削除したブロックとして差し込む前の文書の要素 */
type Removal = {
  /** 差し込む前の文書の要素（セクションごと削除したときは見出しとセクションの中身） */
  elements: HTMLElement[];
  /** 部品『差分のブロック』の `unit` に指定する値 */
  unit: BlockUnit;
  /** 変えた塊の番号 */
  chunk: number;
  /** 要素の文字（書き換えの見分けに使用する） */
  text: string;
};

/** 行の比較の結果を行番号で参照できるようにしたもの */
type LineMap = {
  /** 前と後の行の文字 */
  texts: { before: string[]; after: string[] };
  /** 削除した前の行番号 */
  deleted: Set<number>;
  /** 追加した後の行番号 */
  added: Set<number>;
  /** 同じ行の、前の行番号から後の行番号 */
  same: Map<number, number>;
  /** 削除した前の行番号が属する変えた塊の番号 */
  chunkBefore: Map<number, number>;
  /** 追加した後の行番号が属する変えた塊の番号 */
  chunkAfter: Map<number, number>;
};

/** セクションの中身 */
const SECTION_BODY = ".mdmark-section-body";

/** 表（表の記法の外側か、記法の外の表） */
const TABLE = "table, .mdmark-table";

/** 見出しの要素 */
const HEADING = /^H[1-6]$/;

/** HTML 文字列から要素を作る（`li`・`tr` も作れる） */
const parseElement = (html: string): HTMLElement => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
};

/** 要素か、最初の子孫が持つ `data-source-line`（無ければ `undefined`） */
const lineOf = (element: Element): number | undefined => {
  const value = (
    element.hasAttribute("data-source-line")
      ? element
      : element.querySelector("[data-source-line]")
  )?.getAttribute("data-source-line");
  return value === null || value === undefined ? undefined : Number(value);
};

/** 空白だけの行か */
const isBlank = (text: string | undefined): boolean => {
  return (text ?? "").trim() === "";
};

/** 取り出し元の一覧を 1 回、前と後の本文を 1 回ずつ呼び、ブロックの色分けに使用する 2 つの Markdown を返却する。取り出せないときは `console.error` に出し、`failed` を返却する */
export const loadDiffPair = async (options: {
  /** `mount` に指定された取り出し元 */
  source: DiffSource;
  /** 文書の `id` */
  docId: string;
}): Promise<DiffPair> => {
  const { source, docId } = options;
  let revisions: DiffRevision[];
  try {
    revisions = checkRevisions(await source.revisions(docId));
  } catch (error) {
    console.error(
      "[mdmark] 差分のリビジョンの一覧を取り出せません: revisions",
      docId,
      error,
    );
    return { kind: "failed" };
  }
  const [newest, previous] = revisions;
  if (newest === undefined || previous === undefined) {
    return { kind: "single" };
  }
  const pair = [previous, newest];
  const settled = await Promise.allSettled(
    pair.map(async (revision) =>
      source.content({ docId, revisionId: revision.id }),
    ),
  );
  const texts: string[] = [];
  let failed = false;
  settled.forEach((...[item, position]) => {
    const revision: DiffRevision = pair[position];
    if (item.status === "rejected" || typeof item.value !== "string") {
      failed = true;
      console.error(
        "[mdmark] 差分の本文を取り出せません: content",
        docId,
        revision.id,
        item.status === "rejected" ? item.reason : item.value,
      );
    } else {
      texts.push(item.value);
    }
  });
  if (failed) {
    return { kind: "failed" };
  }
  return {
    kind: "pair",
    before: texts[0] satisfies string,
    after: texts[1] satisfies string,
  };
};

/** 描いた文書の 1 つの要素を色分けの単位に分ける: リストは項目ごと、表は表と行ごと、それ以外は 1 つのブロック */
const blockEntries = ({
  child,
  start,
}: {
  child: HTMLElement;
  start: number;
}): Omit<BlockRange, "end">[] => {
  if (child.matches("ul, ol")) {
    return [...child.children]
      .filter(
        (item): item is HTMLElement =>
          item instanceof HTMLElement && item.matches("li"),
      )
      .map((item) => ({
        element: item,
        unit: "item" as const,
        start: lineOf(item) ?? start,
      }));
  }
  const entries: Omit<BlockRange, "end">[] = [
    { element: child, unit: "block", start },
  ];
  if (child.matches(TABLE)) {
    for (const row of child.querySelectorAll<HTMLElement>("tbody > tr")) {
      const rowStart = lineOf(row);
      if (rowStart !== undefined) {
        entries.push({ element: row, unit: "row", start: rowStart });
      }
    }
  }
  return entries;
};

/** 描いた文書の要素を色分けの単位のブロックに分け、元の行の範囲を付けて上から順に返却する */
export const collectBlockRanges = (options: {
  /** 描いた文書の中身 */
  root: ParentNode;
  /** その Markdown の行の数 */
  lineCount: number;
}): BlockRange[] => {
  const { root, lineCount } = options;
  const entries: Omit<BlockRange, "end">[] = [];
  const walk = (parent: ParentNode): void => {
    for (const child of parent.children) {
      if (!(child instanceof HTMLElement)) {
        continue;
      }
      if (child.matches(SECTION_BODY)) {
        walk(child);
        continue;
      }
      const start = lineOf(child);
      if (start !== undefined) {
        entries.push(...blockEntries({ child, start }));
      }
    }
  };
  walk(root);
  return entries.map((...[entry, position]) => ({
    ...entry,
    end: (entries[position + 1]?.start ?? lineCount) - 1,
  }));
};

/** 対の 2 つのブロックの文字を単語ごとに比べ、同じ文字の数が長い方の文字の数の半分以上なら true（書き換え）を返却する。どちらも空なら true */
export const isRewrite = (options: {
  /** 削除の候補の文字 */
  before: string;
  /** 追加のブロックの文字 */
  after: string;
  /** 単語の区切り。持たないブラウザでは `undefined` */
  segmenter: Intl.Segmenter | undefined;
  /** 比較の計算 */
  engine: DiffEngine;
}): boolean => {
  const { before, after, segmenter, engine } = options;
  const longer = Math.max(before.length, after.length);
  if (longer === 0) {
    return true;
  }
  const same = engine
    .words({ before, after, segmenter })
    .filter((change) => !change.added && !change.removed)
    .reduce((...[total, change]) => total + change.value.length, 0);
  return same * 2 >= longer;
};

/** Markdown の行。末尾の改行で出る空の行は数えない */
const splitSourceLines = (markdown: string): string[] => {
  const lines = markdown.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  return lines;
};

/** 比べた結果を、前と後の行番号で参照できる構造にする。`same` でない行が続くところを 1 つの変えた塊にする */
const classifyLines = (options: {
  /** 前と後の比較の結果 */
  diff: DiffResult;
  /** 前と後の行の文字 */
  texts: { before: string[]; after: string[] };
}): LineMap => {
  const { diff, texts } = options;
  const map: LineMap = {
    texts,
    deleted: new Set(),
    added: new Set(),
    same: new Map(),
    chunkBefore: new Map(),
    chunkAfter: new Map(),
  };
  let beforeLine = 0;
  let afterLine = 0;
  let chunk = -1;
  let inChunk = false;
  for (const block of diff.blocks) {
    for (const line of block.lines) {
      if (line.kind === "same") {
        map.same.set(beforeLine, afterLine);
        beforeLine += 1;
        afterLine += 1;
        inChunk = false;
        continue;
      }
      if (!inChunk) {
        chunk += 1;
        inChunk = true;
      }
      if (line.kind === "del") {
        map.deleted.add(beforeLine);
        map.chunkBefore.set(beforeLine, chunk);
        beforeLine += 1;
      } else {
        map.added.add(afterLine);
        map.chunkAfter.set(afterLine, chunk);
        afterLine += 1;
      }
    }
  }
  return map;
};

/** ブロックの範囲の、空白だけでない行番号 */
const contentLines = ({
  texts,
  range,
}: {
  texts: string[];
  range: BlockRange;
}): number[] => {
  const result: number[] = [];
  const last = Math.min(range.end, texts.length - 1);
  for (let line = range.start; line <= last; line += 1) {
    if (!isBlank(texts[line])) {
      result.push(line);
    }
  }
  return result;
};

/** 同じ単位のブロックのうち、行を範囲に含む最も狭いもの */
const ownerOf = ({
  ranges,
  unit,
  line,
}: {
  ranges: BlockRange[];
  unit: BlockUnit;
  line: number;
}): BlockRange | undefined => {
  return ranges
    .filter(
      (candidate) =>
        candidate.unit === unit &&
        candidate.start <= line &&
        line <= candidate.end,
    )
    .reduce<BlockRange | undefined>(
      (...[narrowest, candidate]) =>
        narrowest === undefined ||
        candidate.end - candidate.start < narrowest.end - narrowest.start
          ? candidate
          : narrowest,
      undefined,
    );
};

/** ブロックの開始の行が動いた（空行で分けた・つないだ）後のブロック */
const regroupedRanges = (options: {
  lines: LineMap;
  beforeRanges: BlockRange[];
  afterRanges: BlockRange[];
}): Set<BlockRange> => {
  const { lines, beforeRanges, afterRanges } = options;
  /** `same` の後の行番号から前の行番号 */
  const sameAfter = new Map(
    [...lines.same].map(([beforeLine, afterLine]) => [afterLine, beforeLine]),
  );
  const regrouped = new Set<BlockRange>();
  for (const range of afterRanges) {
    const beforeLine = sameAfter.get(range.start);
    const owner =
      beforeLine === undefined
        ? undefined
        : ownerOf({ ranges: beforeRanges, unit: range.unit, line: beforeLine });
    if (owner === undefined || owner.start === beforeLine) {
      continue;
    }
    // 前の 1 つのブロックの途中から始まる後のブロックと、そのブロックの頭から始まる後のブロック
    regrouped.add(range);
    const head = lines.same.get(owner.start);
    const headRange =
      head === undefined
        ? undefined
        : ownerOf({ ranges: afterRanges, unit: range.unit, line: head });
    if (headRange !== undefined) {
      regrouped.add(headRange);
    }
  }
  for (const owner of splitOwners({ lines, beforeRanges, afterRanges })) {
    regrouped.add(owner);
  }
  return regrouped;
};

/** 前のブロックの開始の行を途中に含む後のブロック */
const splitOwners = (options: {
  lines: LineMap;
  beforeRanges: BlockRange[];
  afterRanges: BlockRange[];
}): BlockRange[] => {
  const { lines, beforeRanges, afterRanges } = options;
  return beforeRanges.flatMap((range) => {
    const afterLine = lines.same.get(range.start);
    const owner =
      afterLine === undefined
        ? undefined
        : ownerOf({ ranges: afterRanges, unit: range.unit, line: afterLine });
    return owner !== undefined && owner.start !== afterLine ? [owner] : [];
  });
};

/** 同じ変えた塊の中で、削除の候補と追加のブロックを前から順に対にし、書き換えの対の削除の候補を返却する */
const rewrittenRemovals = (options: {
  removals: Removal[];
  adds: BlockRange[];
  chunkOf: (range: BlockRange) => number;
  compare: { segmenter: Intl.Segmenter | undefined; engine: DiffEngine };
}): Set<Removal> => {
  const { removals, adds, chunkOf, compare } = options;
  const chunks = new Map<number, { removals: Removal[]; adds: BlockRange[] }>();
  const chunkEntry = (chunk: number) => {
    const entry = chunks.get(chunk) ?? { removals: [], adds: [] };
    chunks.set(chunk, entry);
    return entry;
  };
  for (const removal of removals) {
    chunkEntry(removal.chunk).removals.push(removal);
  }
  for (const range of adds) {
    chunkEntry(chunkOf(range)).adds.push(range);
  }
  const dropped = new Set<Removal>();
  for (const entry of chunks.values()) {
    entry.removals.forEach((...[removal, position]) => {
      const range = entry.adds[position];
      if (
        range !== undefined &&
        isRewrite({
          before: removal.text,
          after: range.element.textContent ?? "",
          ...compare,
        })
      ) {
        dropped.add(removal);
      }
    });
  }
  return dropped;
};

/** 追加のブロックに色を適用する。本文のブロックは元の要素を包みの中へ移し（中の項目・行の範囲が指す要素を保つ）、項目と行は要素そのものに色を適用する */
const colorAddedRanges = (ranges: BlockRange[]): void => {
  for (const range of ranges) {
    if (range.unit === "block") {
      const wrapper = parseElement(
        renderDiffBlock({ kind: "add", unit: "block", html: "" }),
      );
      range.element.replaceWith(wrapper);
      wrapper.append(range.element);
      range.element = wrapper;
      continue;
    }
    const colored = parseElement(
      renderDiffBlock({
        kind: "add",
        unit: range.unit,
        html: range.element.outerHTML,
      }),
    );
    range.element.replaceWith(colored);
    range.element = colored;
  }
};

/** 前と後の Markdown を行で比べ、後の文書を描いた中身に追加の色を当て、前の文書から削除したブロックを前の位置に差し込む。`after.root` を書き換え、`before.root` の要素を `after.root` へ複製する */
export const colorDiffBlocks = (options: {
  before: Side;
  after: Side;
  /** 単語の区切り。持たないブラウザでは `undefined` */
  segmenter: Intl.Segmenter | undefined;
  /** 比較の計算。既定は `jsdiffEngine` */
  engine?: DiffEngine;
  /** 元の機能 `frontmatter` のオン・オフ（前と後の中身は機能 `frontmatter` をオンにして描いたもの。既定 `false`） */
  frontmatter?: boolean;
}): void => {
  const kept = takeFrontmatter({
    before: options.before,
    after: options.after,
    shown: options.frontmatter === true,
  });
  colorBodyBlocks(options);
  if (kept) {
    options.after.root.prepend(kept);
  }
};

/** 前と後の中身の直下のフロントマターの折りたたみを取り外し、本文の先頭に戻す要素を返却する。中身が違えば後を追加の色、前にだけあれば前を削除の色で包み、同じか両方に無ければ `shown` のときだけ後をそのまま返却する */
const takeFrontmatter = (options: {
  before: Side;
  after: Side;
  shown: boolean;
}): Element | undefined => {
  const { before, after, shown } = options;
  const beforeDetails = frontmatterDetails(before.root);
  const afterDetails = frontmatterDetails(after.root);
  beforeDetails?.remove();
  afterDetails?.remove();
  const beforeContent = splitFrontmatter(before.markdown).content;
  const afterContent = splitFrontmatter(after.markdown).content;
  if (afterDetails && afterContent !== beforeContent) {
    if (!shown) {
      afterDetails.setAttribute("open", "");
    }
    return parseElement(
      renderDiffBlock({
        kind: "add",
        unit: "block",
        html: afterDetails.outerHTML,
      }),
    );
  }
  if (beforeDetails && !afterDetails) {
    beforeDetails.setAttribute("open", "");
    return parseElement(
      renderDiffBlock({
        kind: "del",
        unit: "block",
        html: beforeDetails.outerHTML,
      }),
    );
  }
  return shown ? afterDetails : undefined;
};

/** 中身の直下のフロントマターの折りたたみ（無ければ `undefined`） */
const frontmatterDetails = (root: ParentNode): Element | undefined => {
  return [...root.children].find((child) =>
    child.matches("details.mdmark-frontmatter"),
  );
};

/** 前と後の本文のブロックを比べ、追加・変更したブロックと削除したブロックに色を適用する */
const colorBodyBlocks = (options: {
  before: Side;
  after: Side;
  segmenter: Intl.Segmenter | undefined;
  engine?: DiffEngine;
}): void => {
  const { before, after, segmenter, engine = jsdiffEngine } = options;
  const texts = {
    before: splitSourceLines(before.markdown),
    after: splitSourceLines(after.markdown),
  };
  const diff = computeDiff({
    before: before.markdown,
    after: after.markdown,
    segmenter,
    engine,
  });
  if (diff.counts.del === 0 && diff.counts.add === 0) {
    return;
  }
  const lines = classifyLines({ diff, texts });
  const beforeRanges = collectBlockRanges({
    root: before.root,
    lineCount: lines.texts.before.length,
  });
  const afterRanges = collectBlockRanges({
    root: after.root,
    lineCount: lines.texts.after.length,
  });
  const regrouped = regroupedRanges({ lines, beforeRanges, afterRanges });
  /** 後のブロックの範囲に空白だけでない追加した行があるか、分け直したブロックか */
  const isAdded = (range: BlockRange): boolean =>
    contentLines({ texts: lines.texts.after, range }).some((line) =>
      lines.added.has(line),
    ) || regrouped.has(range);
  /** 前のブロックの範囲の行が全て削除した行か */
  const isRemoved = (range: BlockRange): boolean => {
    const content = contentLines({ texts: lines.texts.before, range });
    return content.length > 0 && content.every((l) => lines.deleted.has(l));
  };
  /** ブロックが属する変えた塊の番号 */
  const chunkOf = ({
    range,
    side,
  }: {
    range: BlockRange;
    side: "before" | "after";
  }): number => {
    const chunks = side === "before" ? lines.chunkBefore : lines.chunkAfter;
    const line = contentLines({ texts: lines.texts[side], range }).find((l) =>
      chunks.has(l),
    );
    return line === undefined ? -1 : (chunks.get(line) ?? -1);
  };

  const removals = collectRemovals({
    root: before.root,
    ranges: beforeRanges,
    byElement: new Map(beforeRanges.map((range) => [range.element, range])),
    isRemoved,
    chunkOf: (range) => chunkOf({ range, side: "before" }),
  });

  // 追加のブロック: 外側のブロックが追加なら、その中の項目と行には重ねて色を適用しない
  const added = afterRanges.filter(isAdded);
  const outermostAdded = added.filter(
    (range) =>
      !added.some(
        (other) => other !== range && other.element.contains(range.element),
      ),
  );
  // 書き換えなら削除を出さない
  const dropped = rewrittenRemovals({
    removals,
    adds: outermostAdded,
    chunkOf: (range) => chunkOf({ range, side: "after" }),
    compare: { segmenter, engine },
  });
  colorAddedRanges(outermostAdded);
  insertRemovals({
    removals: removals.filter((removal) => !dropped.has(removal)),
    afterRoot: after.root,
    afterRanges,
    same: lines.same,
  });
};

/** 前の文書から、削除したブロックにする要素を文書の順に集める。セクションごと・リストごと・表ごと消えたときは 1 つにまとめる */
const collectRemovals = (options: {
  root: ParentNode;
  ranges: BlockRange[];
  byElement: Map<Element, BlockRange>;
  isRemoved: (range: BlockRange) => boolean;
  chunkOf: (range: BlockRange) => number;
}): Removal[] => {
  const visit = (parent: ParentNode): void => {
    for (const child of [...parent.children]) {
      if (child instanceof HTMLElement && !child.matches(SECTION_BODY)) {
        visitChild(child);
      }
    }
  };
  const { root, ranges, byElement, isRemoved, chunkOf } = options;
  const result: Removal[] = [];
  /** 要素の中のブロックが全て消えたか */
  const allRemoved = (container: Element): boolean =>
    ranges
      .filter((range) => container.contains(range.element))
      .every(isRemoved);
  const push = ({
    elements,
    unit,
    range,
  }: {
    elements: HTMLElement[];
    unit: BlockUnit;
    range: BlockRange;
  }): void => {
    result.push({
      elements,
      unit,
      chunk: chunkOf(range),
      text: elements.map((element) => element.textContent ?? "").join(""),
    });
  };
  /** 見出しとセクションの中身: 見出しと中身が全て消えたら 1 つにまとめる */
  const visitSection = ({
    heading,
    body,
    range,
  }: {
    heading: HTMLElement;
    body: HTMLElement;
    range: BlockRange | undefined;
  }): void => {
    const headingRemoved = range !== undefined && isRemoved(range);
    if (headingRemoved && allRemoved(body)) {
      push({ elements: [heading, body], unit: "block", range });
      return;
    }
    if (headingRemoved) {
      push({ elements: [heading], unit: "block", range });
    }
    visit(body);
  };
  /** リスト: 項目が全て消えたら 1 つにまとめ、それ以外は消えた項目ごと */
  const visitList = (list: HTMLElement): void => {
    const items = [...list.children]
      .map((item) => byElement.get(item))
      .filter((item): item is BlockRange => item !== undefined);
    const first = items[0];
    if (first !== undefined && items.every(isRemoved)) {
      push({ elements: [list], unit: "block", range: first });
      return;
    }
    for (const item of items.filter(isRemoved)) {
      push({ elements: [item.element], unit: "item", range: item });
    }
  };
  /** 表: 表と行が全て消えたら 1 つにまとめ、それ以外は消えた行ごと */
  const visitTable = ({
    table,
    range,
  }: {
    table: HTMLElement;
    range: BlockRange | undefined;
  }): void => {
    const rows = ranges.filter(
      (item) => item.unit === "row" && table.contains(item.element),
    );
    if (range !== undefined && isRemoved(range) && rows.every(isRemoved)) {
      push({ elements: [table], unit: "block", range });
      return;
    }
    for (const row of rows.filter(isRemoved)) {
      push({ elements: [row.element], unit: "row", range: row });
    }
  };
  /** 要素 1 つを、種類ごとに消えたブロックにする */
  const visitChild = (child: HTMLElement): void => {
    const range = byElement.get(child);
    const body = child.nextElementSibling;
    if (HEADING.test(child.tagName) && body?.matches(SECTION_BODY)) {
      visitSection({ heading: child, body: body as HTMLElement, range });
    } else if (child.matches("ul, ol")) {
      visitList(child);
    } else if (child.matches(TABLE)) {
      visitTable({ table: child, range });
    } else if (range !== undefined && isRemoved(range)) {
      push({ elements: [child], unit: "block", range });
    }
  };
  visit(root);
  return result;
};

/** 削除したブロックを、前の文書で直前にあった変えていないブロックの後ろに差し込む */
const insertRemovals = (options: {
  removals: Removal[];
  afterRoot: ParentNode;
  afterRanges: BlockRange[];
  /** 同じ行の、前の行番号から後の行番号 */
  same: Map<number, number>;
}): void => {
  const { removals, afterRoot, afterRanges, same } = options;
  /** 同じ場所へ続けて差し込むときの、最後に差し込んだ要素 */
  const lastAfter = new Map<Element, HTMLElement>();
  const lastFirst = new Map<ParentNode, HTMLElement>();

  /** 後の文書で、行を範囲に持つブロックを参照する */
  const rangeAt = ({
    line,
    unit,
  }: {
    line: number;
    unit?: BlockUnit;
  }): BlockRange | undefined =>
    afterRanges.find(
      (range) =>
        (unit === undefined || range.unit === unit) &&
        range.start <= line &&
        line <= range.end,
    );
  /** 前のブロックの開始行に対応する後のブロック */
  const counterpart = ({
    element,
    unit,
  }: {
    element: Element;
    unit?: BlockUnit;
  }): BlockRange | undefined => {
    const line = lineOf(element);
    const mapped = line === undefined ? undefined : same.get(line);
    return mapped === undefined ? undefined : rangeAt({ line: mapped, unit });
  };
  /** セクションの中身の直下まで、要素の親をたどる */
  const topOf = (element: HTMLElement): HTMLElement => {
    let node = element;
    while (
      node.parentElement !== null &&
      !node.parentElement.matches(SECTION_BODY)
    ) {
      node = node.parentElement;
    }
    return node;
  };
  /** 見出しなら、そのセクションの中身までを 1 つとして扱う */
  const withSection = (element: HTMLElement): HTMLElement => {
    const next = element.nextElementSibling;
    return HEADING.test(element.tagName) && next?.matches(SECTION_BODY)
      ? (next as HTMLElement)
      : element;
  };
  const insertAfter = ({
    anchor,
    inserted,
  }: {
    anchor: HTMLElement;
    inserted: HTMLElement;
  }): void => {
    (lastAfter.get(anchor) ?? anchor).after(inserted);
    lastAfter.set(anchor, inserted);
  };
  const insertFirst = ({
    parent,
    inserted,
  }: {
    parent: ParentNode;
    inserted: HTMLElement;
  }): void => {
    const last = lastFirst.get(parent);
    if (last === undefined) {
      parent.prepend(inserted);
    } else {
      last.after(inserted);
    }
    lastFirst.set(parent, inserted);
  };

  /** 項目と行: 前の文書で直前にあった項目・行の後ろ。無ければ、対応する項目・行を持つリスト・表の先頭 */
  const insertItem = ({
    first,
    inserted,
    unit,
  }: {
    first: HTMLElement;
    inserted: HTMLElement;
    unit: BlockUnit;
  }): void => {
    for (
      let sibling = first.previousElementSibling;
      sibling !== null;
      sibling = sibling.previousElementSibling
    ) {
      const range = counterpart({ element: sibling, unit });
      if (range !== undefined) {
        insertAfter({ anchor: range.element, inserted });
        return;
      }
    }
    for (
      let sibling = first.nextElementSibling;
      sibling !== null;
      sibling = sibling.nextElementSibling
    ) {
      const parent = counterpart({ element: sibling, unit })?.element
        .parentElement;
      if (parent !== null && parent !== undefined) {
        insertFirst({ parent, inserted });
        return;
      }
    }
  };
  /** 前の文書で同じ親の直前にあった、変えていないブロック（見出しならセクションの中身まで） */
  const previousAnchor = (first: HTMLElement): HTMLElement | undefined => {
    for (
      let sibling = first.previousElementSibling;
      sibling !== null;
      sibling = sibling.previousElementSibling
    ) {
      const range = sibling.matches(SECTION_BODY)
        ? undefined
        : counterpart({ element: sibling });
      if (range !== undefined) {
        return withSection(topOf(range.element));
      }
    }
    return undefined;
  };
  /** ブロック: 前の文書で同じ親の直前にあった変えていないブロックの後ろ。直前に無ければ、前の文書で属していたセクションの中身の先頭。セクションに属さなければ本文の先頭 */
  const insertBlock = ({
    first,
    inserted,
  }: {
    first: HTMLElement;
    inserted: HTMLElement;
  }): void => {
    const anchor = previousAnchor(first);
    if (anchor !== undefined) {
      insertAfter({ anchor, inserted });
      return;
    }
    const parent = first.parentElement;
    const heading = parent?.matches(SECTION_BODY)
      ? parent.previousElementSibling
      : null;
    const headingRange =
      heading === null ? undefined : counterpart({ element: heading });
    if (headingRange === undefined) {
      insertFirst({ parent: afterRoot, inserted });
      return;
    }
    const top = topOf(headingRange.element);
    const body = withSection(top);
    if (body === top) {
      insertAfter({ anchor: top, inserted });
    } else {
      insertFirst({ parent: body, inserted });
    }
  };

  for (const removal of removals) {
    const first = removal.elements[0] as HTMLElement;
    const inserted = parseElement(
      renderDiffBlock({
        kind: "del",
        unit: removal.unit,
        html: removal.elements.map((element) => element.outerHTML).join(""),
      }),
    );
    if (removal.unit === "block") {
      insertBlock({ first, inserted });
    } else {
      insertItem({ first, inserted, unit: removal.unit });
    }
  }
};

/** 左右に並べるブロックを上から順に集める: 本文かセクションの中身の直下の要素を 1 つずつ（リスト・表は全体を 1 つ、見出しは見出しだけ）にし、元の行の範囲を付ける */
const pairRanges = ({
  root,
  lineCount,
}: {
  root: ParentNode;
  lineCount: number;
}): BlockRange[] => {
  const entries: Omit<BlockRange, "end">[] = [];
  const walk = (parent: ParentNode): void => {
    for (const child of parent.children) {
      if (!(child instanceof HTMLElement)) {
        continue;
      }
      if (child.matches(SECTION_BODY)) {
        walk(child);
        continue;
      }
      const start = lineOf(child);
      if (start !== undefined) {
        entries.push({ element: child, unit: "block", start });
      }
    }
  };
  walk(root);
  return entries.map((...[entry, position]) => ({
    ...entry,
    end: (entries[position + 1]?.start ?? lineCount) - 1,
  }));
};

/** ブロックの HTML（見出しはセクションの中身を含めない） */
const blockHtml = (range: BlockRange): string => range.element.outerHTML;

/** 左右に並べるための、前と後のブロックと比べた結果 */
type PairContext = {
  beforeRanges: BlockRange[];
  afterRanges: BlockRange[];
  /** 後のブロックの範囲に空白だけでない追加した行があるか、分け直したブロックか */
  isAdded: (range: BlockRange) => boolean;
  /** 後のブロックの変えていない行を範囲に持つ前のブロック */
  ownersOf: (range: BlockRange) => BlockRange[];
  /** ブロックが属する変えた塊の番号（無ければ -1） */
  chunkOf: (args: { range: BlockRange; side: "before" | "after" }) => number;
  /** 2 つのブロックの文字が書き換えか */
  rewritten: (args: { before: BlockRange; after: BlockRange }) => boolean;
};

/** 前と後の Markdown を行で比べ、左右に並べるブロックと判定の関数を用意する */
const pairContext = (options: {
  before: Side;
  after: Side;
  segmenter: Intl.Segmenter | undefined;
  engine: DiffEngine;
}): PairContext => {
  const { before, after, segmenter, engine } = options;
  const texts = {
    before: splitSourceLines(before.markdown),
    after: splitSourceLines(after.markdown),
  };
  const diff = computeDiff({
    before: before.markdown,
    after: after.markdown,
    segmenter,
    engine,
  });
  const lines = classifyLines({ diff, texts });
  const beforeRanges = pairRanges({
    root: before.root,
    lineCount: texts.before.length,
  });
  const afterRanges = pairRanges({
    root: after.root,
    lineCount: texts.after.length,
  });
  const regrouped = regroupedRanges({ lines, beforeRanges, afterRanges });
  const sameAfter = new Map(
    [...lines.same].map(([beforeLine, afterLine]) => [afterLine, beforeLine]),
  );
  const ownersOf = (range: BlockRange): BlockRange[] => {
    const owners = contentLines({ texts: texts.after, range })
      .map((line) => sameAfter.get(line))
      .map((line) =>
        line === undefined
          ? undefined
          : ownerOf({ ranges: beforeRanges, unit: "block", line }),
      )
      .filter((owner): owner is BlockRange => owner !== undefined);
    return [...new Set(owners)];
  };
  return {
    beforeRanges,
    afterRanges,
    isAdded: (range) =>
      contentLines({ texts: texts.after, range }).some((line) =>
        lines.added.has(line),
      ) || regrouped.has(range),
    ownersOf,
    chunkOf: ({ range, side }) => {
      const chunks = side === "before" ? lines.chunkBefore : lines.chunkAfter;
      const line = contentLines({ texts: texts[side], range }).find((l) =>
        chunks.has(l),
      );
      return line === undefined ? -1 : (chunks.get(line) ?? -1);
    },
    rewritten: ({ before: from, after: to }) =>
      isRewrite({
        before: from.element.textContent ?? "",
        after: to.element.textContent ?? "",
        segmenter,
        engine,
      }),
  };
};

/** 後のブロックと組にする前のブロック。変えていない行を持つ前のブロックか、変えていない行を持たない追加のブロックは同じ変えた塊の残っている前のブロックの先頭のうち書き換えのもの */
const counterpartOf = ({
  context,
  range,
  used,
}: {
  context: PairContext;
  range: BlockRange;
  used: Set<BlockRange>;
}): BlockRange | undefined => {
  const owners = context.ownersOf(range);
  const owner = owners.find((candidate) => !used.has(candidate));
  if (owner !== undefined || owners.length > 0 || !context.isAdded(range)) {
    return owner;
  }
  const chunk = context.chunkOf({ range, side: "after" });
  const candidate = context.beforeRanges.find(
    (item) =>
      !used.has(item) &&
      chunk !== -1 &&
      context.chunkOf({ range: item, side: "before" }) === chunk,
  );
  return candidate !== undefined &&
    context.rewritten({ before: candidate, after: range })
    ? candidate
    : undefined;
};

/** 後のブロック 1 つと、組にした前のブロックの行 */
const rowOfPair = ({
  range,
  pair,
  added,
}: {
  range: BlockRange;
  pair: BlockRange | undefined;
  added: boolean;
}): SideBySideRow => {
  if (pair !== undefined) {
    return {
      kind: added ? "change" : "same",
      before: blockHtml(pair),
      after: blockHtml(range),
    };
  }
  return added
    ? { kind: "add", after: blockHtml(range) }
    : { kind: "same", before: blockHtml(range), after: blockHtml(range) };
};

/** 前と後の文書を描いた中身を、`colorDiffBlocks` と同じ比べ方で、向かい合う 1 組のブロックの並びにする（`root` は書き換えない） */
export const pairSideBySide = (options: {
  before: Side;
  after: Side;
  /** 単語の区切り。持たないブラウザでは `undefined` */
  segmenter: Intl.Segmenter | undefined;
  /** 比較の計算。既定は `jsdiffEngine` */
  engine?: DiffEngine;
}): SideBySideRow[] => {
  const context = pairContext({
    ...options,
    engine: options.engine ?? jsdiffEngine,
  });
  const used = new Set<BlockRange>();
  /** 前のブロックごとの、組にした後の行 */
  const rowOf = new Map<BlockRange, SideBySideRow>();
  const rows = context.afterRanges.map((range) => {
    const pair = counterpartOf({ context, range, used });
    const row = rowOfPair({ range, pair, added: context.isAdded(range) });
    if (pair !== undefined) {
      used.add(pair);
      rowOf.set(pair, row);
    }
    return row;
  });
  // 組にならなかった前のブロックは、前の文書で直前にあった組にしたブロックの行の後ろに削除の行で入れる
  let insertAt = 0;
  for (const range of context.beforeRanges) {
    const row = rowOf.get(range);
    if (row === undefined) {
      rows.splice(insertAt, 0, { kind: "del", before: blockHtml(range) });
      insertAt += 1;
    } else {
      insertAt = rows.indexOf(row) + 1;
    }
  }
  return rows;
};
