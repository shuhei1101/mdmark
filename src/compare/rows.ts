import { isRewrite, pairSideBySide } from "../diff/blocks.ts";
import { computeDiff, type DiffEngine, jsdiffEngine } from "../diff/compute.ts";
import { defined } from "../shared/narrow.logic.ts";

// ブロックの組の対応付けは、差分の `pairSideBySide` を使用する。項目・コードブロックの行・表の行に分け直す処理は、`pairSideBySide` に入れると呼び出し元で切り替える引数が増えるため、ここに持つ
/** 向かい合う 1 組のブロック。`before`・`after` は 1 つ目・2 つ目の文のブロックの HTML */
export type CompareRow = {
  kind: "same" | "change" | "add" | "del";
  /** 比べた単位 */
  unit: "block" | "line" | "row";
  before?: string;
  after?: string;
  /** `unit` が `line`・`row` の `change` で、2 つの文の行を 1 つにまとめた HTML */
  merged?: string;
};

/** 行の比べた結果の種類 */
type LineKind = "same" | "del" | "add";

/** 2 つの行の文字の並びを行ごとに比べた種類の並び */
const lineKinds = ({
  before,
  after,
  segmenter,
  engine,
}: {
  before: string[];
  after: string[];
  segmenter: Intl.Segmenter | undefined;
  engine: DiffEngine;
}): LineKind[] => {
  return computeDiff({
    before: `${before.join("\n")}\n`,
    after: `${after.join("\n")}\n`,
    segmenter,
    engine,
  }).blocks.flatMap((block) => block.lines.map((line) => line.kind));
};

/** 行の種類の並びにそって、1 つ目・2 つ目の文の行を並べた組 */
type AlignedLines<T> = {
  before: Array<{ item: T; kind: "same" | "del" } | undefined>;
  after: Array<{ item: T; kind: "same" | "add" } | undefined>;
  merged: Array<{ item: T; kind: LineKind }>;
};

/** 種類の並びにそって行を並べる。反対の文だけにある行の位置は `undefined`（空きの行） */
const alignLines = <T>({
  kinds,
  before,
  after,
}: {
  kinds: LineKind[];
  before: T[];
  after: T[];
}): AlignedLines<T> => {
  const aligned: AlignedLines<T> = { before: [], after: [], merged: [] };
  let beforeIndex = 0;
  let afterIndex = 0;
  for (const kind of kinds) {
    const beforeItem = before[beforeIndex];
    const afterItem = after[afterIndex];
    if (
      kind === "same" &&
      beforeItem !== undefined &&
      afterItem !== undefined
    ) {
      aligned.before.push({ item: beforeItem, kind });
      aligned.after.push({ item: afterItem, kind });
      aligned.merged.push({ item: afterItem, kind });
      beforeIndex += 1;
      afterIndex += 1;
    } else if (kind === "del" && beforeItem !== undefined) {
      aligned.before.push({ item: beforeItem, kind });
      aligned.after.push(undefined);
      aligned.merged.push({ item: beforeItem, kind });
      beforeIndex += 1;
    } else if (kind === "add" && afterItem !== undefined) {
      aligned.before.push(undefined);
      aligned.after.push({ item: afterItem, kind });
      aligned.merged.push({ item: afterItem, kind });
      afterIndex += 1;
    }
  }
  return aligned;
};

/** 複製した行に種類を付ける（`same` は付けない） */
const marked = ({
  element,
  kind,
}: {
  element: Element;
  kind: LineKind;
}): Element => {
  const clone = element.cloneNode(true) as Element;
  if (kind !== "same") {
    clone.setAttribute("data-kind", kind);
  }
  return clone;
};

/** 要素の文字（前後の空白を除く） */
const textOf = (element: Element): string => element.textContent.trim();

/** 項目 1 つを元のリストと同じタグで包んだ HTML。`ol` は `start` を元の番号にする */
const wrapItem = ({
  list,
  item,
  number,
}: {
  list: HTMLElement;
  item: HTMLElement;
  number: number;
}) => {
  const tag = list.tagName.toLowerCase();
  const start = tag === "ol" ? ` start="${String(number)}"` : "";
  return `<${tag}${start}>${item.outerHTML}</${tag}>`;
};

/** リストの直下の項目 */
const itemsOf = (list: HTMLElement): HTMLElement[] =>
  [...list.children].filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.tagName === "LI",
  );

/** `ol` の最初の番号 */
const startOf = (list: HTMLElement): number =>
  list.tagName === "OL" ? Number(list.getAttribute("start") ?? "1") : 1;

/** 2 つのリストの項目の文字を 1 項目 1 行にして比べ、書き換えの対を `change`、残りを `same`・`add`・`del` の組にする */
export const pairListItems = ({
  before,
  after,
  segmenter,
  engine,
}: {
  before: HTMLElement;
  after: HTMLElement;
  segmenter: Intl.Segmenter | undefined;
  engine: DiffEngine;
}): CompareRow[] => {
  const beforeItems = itemsOf(before);
  const afterItems = itemsOf(after);
  const kinds = lineKinds({
    before: beforeItems.map((item) => textOf(item).replaceAll("\n", " ")),
    after: afterItems.map((item) => textOf(item).replaceAll("\n", " ")),
    segmenter,
    engine,
  });
  const beforeStart = startOf(before);
  const afterStart = startOf(after);
  const wrapBefore = (index: number) =>
    wrapItem({
      list: before,
      item: beforeItems[index] as HTMLElement,
      number: beforeStart + index,
    });
  const wrapAfter = (index: number) =>
    wrapItem({
      list: after,
      item: afterItems[index] as HTMLElement,
      number: afterStart + index,
    });
  const rows: CompareRow[] = [];
  /** 塊の中の、まだ組にしていない削除の項目の位置 */
  let pending: number[] = [];
  let beforeIndex = 0;
  let afterIndex = 0;
  const flushPending = () => {
    for (const index of pending) {
      rows.push({ kind: "del", unit: "block", before: wrapBefore(index) });
    }
    pending = [];
  };
  for (const kind of kinds) {
    if (kind === "same") {
      flushPending();
      rows.push({
        kind: "same",
        unit: "block",
        before: wrapBefore(beforeIndex),
        after: wrapAfter(afterIndex),
      });
      beforeIndex += 1;
      afterIndex += 1;
    } else if (kind === "del") {
      pending.push(beforeIndex);
      beforeIndex += 1;
    } else {
      const afterText = textOf(afterItems[afterIndex] as HTMLElement);
      const pairAt = pending.findIndex((index) =>
        isRewrite({
          before: textOf(beforeItems[index] as HTMLElement),
          after: afterText,
          segmenter,
          engine,
        }),
      );
      if (pairAt === -1) {
        rows.push({ kind: "add", unit: "block", after: wrapAfter(afterIndex) });
      } else {
        // 組にした削除の項目より前の削除の項目は、組の前に配置する
        const earlier = pending.slice(0, pairAt);
        for (const index of earlier) {
          rows.push({ kind: "del", unit: "block", before: wrapBefore(index) });
        }
        rows.push({
          kind: "change",
          unit: "block",
          before: wrapBefore(defined(pending[pairAt]) satisfies number),
          after: wrapAfter(afterIndex),
        });
        pending = pending.slice(pairAt + 1);
        // 残りの削除の項目は、組にした項目の後ろに配置する
        flushPending();
      }
      afterIndex += 1;
    }
  }
  flushPending();
  return rows;
};

/** 空きの行の `aria-hidden` を付けた要素 */
const blankOf = (template: Element): Element => {
  const blank = template.cloneNode(false) as Element;
  for (const name of [...blank.getAttributeNames()]) {
    if (name !== "class") {
      blank.removeAttribute(name);
    }
  }
  blank.setAttribute("aria-hidden", "true");
  return blank;
};

/** コードブロックの行の要素。行に分けていない `code` は文字を改行で分けて行の要素にする */
const codeLinesOf = (pre: HTMLElement): HTMLElement[] => {
  const code = pre.querySelector("code");
  const split = [
    ...(code?.querySelectorAll<HTMLElement>(":scope > .mdmark-code-line") ??
      []),
  ];
  if (split.length > 0) {
    return split;
  }
  const text = (code?.textContent ?? "").replace(/\n$/, "");
  return text.split("\n").map((line) => {
    const element = pre.ownerDocument.createElement("span");
    element.className = "mdmark-code-line";
    const inner = pre.ownerDocument.createElement("span");
    inner.className = "mdmark-code-text";
    inner.textContent = line;
    element.append(inner);
    return element;
  });
};

/** 空きの行（中身の無い `mdmark-code-text` を持つ） */
const blankCodeLine = (document: Document): Element => {
  const line = document.createElement("span");
  line.className = "mdmark-code-line";
  line.setAttribute("aria-hidden", "true");
  const inner = document.createElement("span");
  inner.className = "mdmark-code-text";
  line.append(inner);
  return line;
};

/** `pre` を複製し、`code` の中身を行の並びにした HTML */
const codeWith = ({
  pre,
  lines,
}: {
  pre: HTMLElement;
  lines: Element[];
}): string => {
  const clone = pre.cloneNode(true) as HTMLElement;
  const code = clone.querySelector("code");
  if (code !== null) {
    code.replaceChildren();
    lines.forEach((...[line, index]) => {
      if (index > 0) {
        code.append("\n");
      }
      code.append(line);
    });
  }
  clone.classList.add("mdmark-code-lines");
  if (lines.some((line) => line.hasAttribute("data-kind"))) {
    clone.classList.add("mdmark-code-signs");
  }
  return clone.outerHTML;
};

/** 2 つのコードブロックの行を比べ、`unit` が `line` の `change` の組にする */
export const pairCodeLines = ({
  before,
  after,
  engine,
}: {
  before: HTMLElement;
  after: HTMLElement;
  engine: DiffEngine;
}): CompareRow => {
  const beforeLines = codeLinesOf(before);
  const afterLines = codeLinesOf(after);
  const text = (line: HTMLElement) =>
    line.querySelector(".mdmark-code-text")?.textContent ?? line.textContent;
  const aligned = alignLines({
    kinds: lineKinds({
      before: beforeLines.map(text),
      after: afterLines.map(text),
      segmenter: undefined,
      engine,
    }),
    before: beforeLines,
    after: afterLines,
  });
  const document = after.ownerDocument;
  const side = (
    lines: Array<{ item: HTMLElement; kind: LineKind } | undefined>,
  ): Element[] =>
    lines.map((line) =>
      line === undefined
        ? blankCodeLine(document)
        : marked({ element: line.item, kind: line.kind }),
    );
  return {
    kind: "change",
    unit: "line",
    before: codeWith({ pre: before, lines: side(aligned.before) }),
    after: codeWith({ pre: after, lines: side(aligned.after) }),
    merged: codeWith({ pre: after, lines: side(aligned.merged) }),
  };
};

/** 表の `tbody` の直下の行 */
const tableRowsOf = (table: HTMLElement): HTMLTableRowElement[] => [
  ...table.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr"),
];

/** 空きの行（列の数の空のセル） */
const blankTableRow = (template: HTMLTableRowElement): Element => {
  const row = blankOf(template);
  for (const cell of template.cells) {
    row.append(cell.cloneNode(false));
  }
  return row;
};

/** 表を複製し、`tbody` の中身を行の並びにした HTML */
const tableWith = ({
  table,
  rows,
}: {
  table: HTMLElement;
  rows: Element[];
}): string => {
  const clone = table.cloneNode(true) as HTMLElement;
  clone.querySelector(":scope > tbody")?.replaceChildren(...rows);
  return clone.outerHTML;
};

/** 2 つの表の行を比べ、`unit` が `row` の `change` の組にする */
export const pairTableRows = ({
  before,
  after,
  engine,
}: {
  before: HTMLElement;
  after: HTMLElement;
  engine: DiffEngine;
}): CompareRow => {
  const beforeRows = tableRowsOf(before);
  const afterRows = tableRowsOf(after);
  const text = (row: HTMLTableRowElement) =>
    [...row.cells].map((cell) => textOf(cell)).join(" | ");
  const aligned = alignLines({
    kinds: lineKinds({
      before: beforeRows.map(text),
      after: afterRows.map(text),
      segmenter: undefined,
      engine,
    }),
    before: beforeRows,
    after: afterRows,
  });
  const template = afterRows[0] ?? beforeRows[0];
  const side = (
    rows: Array<{ item: HTMLTableRowElement; kind: LineKind } | undefined>,
  ): Element[] =>
    rows.flatMap((row) => {
      if (row !== undefined)
        return [marked({ element: row.item, kind: row.kind })];
      return template === undefined ? [] : [blankTableRow(template)];
    });
  return {
    kind: "change",
    unit: "row",
    before: tableWith({ table: before, rows: side(aligned.before) }),
    after: tableWith({ table: after, rows: side(aligned.after) }),
    merged: tableWith({ table: after, rows: side(aligned.merged) }),
  };
};

/** HTML の文字列の最初の要素 */
const elementOf = (html: string | undefined): HTMLElement | undefined => {
  const template = document.createElement("template");
  template.innerHTML = html ?? "";
  const element = template.content.firstElementChild;
  return element instanceof HTMLElement ? element : undefined;
};

/** ブロックの中の、比べる単位を分け直す要素（ブロックそのものか、包む要素の中の要素） */
const innerOf = ({
  element,
  selector,
}: {
  element: HTMLElement;
  selector: string;
}): HTMLElement | undefined =>
  element.matches(selector)
    ? element
    : (element.querySelector<HTMLElement>(selector) ?? undefined);

/** ブロックを複製し、中の要素を分け直した HTML に置き換えた HTML */
const replaceInner = ({
  block,
  inner,
  html,
}: {
  block: HTMLElement;
  inner: HTMLElement;
  html: string | undefined;
}): string => {
  if (block === inner) {
    return html ?? "";
  }
  const clone = block.cloneNode(true) as HTMLElement;
  const holder = document.createElement("template");
  holder.innerHTML = html ?? "";
  const path: number[] = [];
  for (
    let node: Element | null = inner;
    node !== null && node !== block;
    node = node.parentElement
  ) {
    const parent = node.parentElement;
    path.unshift(parent === null ? 0 : [...parent.children].indexOf(node));
  }
  let target: Element | undefined = clone;
  for (const index of path) {
    target = target?.children[index];
  }
  target?.replaceWith(holder.content);
  return clone.outerHTML;
};

/** `change` の組を、リストは項目・コードブロックは行・表は行の単位の組に分け直す */
const splitChange = ({
  row,
  segmenter,
  engine,
}: {
  row: CompareRow;
  segmenter: Intl.Segmenter | undefined;
  engine: DiffEngine;
}): CompareRow[] => {
  const before = elementOf(row.before);
  const after = elementOf(row.after);
  if (before === undefined || after === undefined) {
    return [row];
  }
  const isList = (element: HTMLElement) => /^(UL|OL)$/.test(element.tagName);
  if (isList(before) && isList(after)) {
    return pairListItems({ before, after, segmenter, engine });
  }
  for (const [selector, pair] of [
    ["pre", pairCodeLines],
    ["table", pairTableRows],
  ] as const) {
    const beforeInner = innerOf({ element: before, selector });
    const afterInner = innerOf({ element: after, selector });
    if (beforeInner !== undefined && afterInner !== undefined) {
      const split = pair({ before: beforeInner, after: afterInner, engine });
      return [
        {
          ...split,
          before: replaceInner({
            block: before,
            inner: beforeInner,
            html: split.before,
          }),
          after: replaceInner({
            block: after,
            inner: afterInner,
            html: split.after,
          }),
          merged: replaceInner({
            block: after,
            inner: afterInner,
            html: split.merged,
          }),
        },
      ];
    }
  }
  return [row];
};

/** 2 つの文を `pairSideBySide` でブロックの組にし、`change` の組をリストは項目、コードブロックは行、表は行の単位に分け直す */
export const pairCompareRows = (
  options: Parameters<typeof pairSideBySide>[0],
): CompareRow[] => {
  const engine = options.engine ?? jsdiffEngine;
  return pairSideBySide({ ...options, engine }).flatMap((row) => {
    const block: CompareRow = { ...row, unit: "block" };
    return row.kind === "change"
      ? splitChange({ row: block, segmenter: options.segmenter, engine })
      : [block];
  });
};
