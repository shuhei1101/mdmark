import { setCodeFoldOpen } from "./code-block/code-fold.interact.ts";
import { setFolderOpen } from "./tree/tree.interact.ts";

/** 印刷の前に開いた折り畳み・セクション・行の詳細・ファイルツリーのフォルダ・コードブロックの畳んだ行・タブの中身 */
type Expanded = {
  details: HTMLDetailsElement[];
  sections: HTMLElement[];
  rows: HTMLElement[];
  panels: HTMLElement[];
  tabs: HTMLElement[];
  folders: Element[];
  codeFolds: Element[];
};

/** 何も開いていない状態 */
const nothingExpanded = (): Expanded => {
  return {
    details: [],
    sections: [],
    rows: [],
    panels: [],
    tabs: [],
    folders: [],
    codeFolds: [],
  };
};

/** 要素の中の、閉じた折り畳み・閉じたセクション・行の詳細・タブの中身・ファイルツリーの閉じたフォルダ・コードブロックの畳んだ行 */
const collectClosed = (root: HTMLElement): Expanded => {
  return {
    details: [...root.querySelectorAll("details")].filter(
      (details) => !details.open,
    ),
    sections: [
      ...root.querySelectorAll<HTMLElement>(".mdmark-section-body[hidden]"),
    ],
    rows: [...root.querySelectorAll<HTMLElement>(".mdmark-row-detail[hidden]")],
    panels: [
      ...root.querySelectorAll<HTMLElement>('[role="tabpanel"][hidden]'),
    ],
    tabs: [...root.querySelectorAll<HTMLElement>(".mdmark-tabs")],
    folders: [
      ...root.querySelectorAll(
        'div.mdmark-tree .mdmark-tree-toggle[aria-expanded="false"]',
      ),
    ],
    codeFolds: [
      ...root.querySelectorAll('.mdmark-code-fold[aria-expanded="false"]'),
    ],
  };
};

/** ファイルツリーのフォルダ・コードブロックの畳んだ行を開く・畳む */
const setFoldsOpen = ({
  expanded,
  open,
}: {
  expanded: Expanded;
  open: boolean;
}): void => {
  for (const folder of expanded.folders) {
    setFolderOpen({ toggle: folder, open });
  }
  for (const toggle of expanded.codeFolds) {
    setCodeFoldOpen({ toggle, open });
  }
};

/** 印刷の前に閉じていたものを全て開く。印刷の CSS がタブの並びを隠し、タブ名をタイトルにして中身を縦に並べる */
const openClosed = (expanded: Expanded): void => {
  setFoldsOpen({ expanded, open: true });
  for (const details of expanded.details) {
    details.open = true;
  }
  for (const element of [
    ...expanded.sections,
    ...expanded.rows,
    ...expanded.panels,
  ]) {
    element.removeAttribute("hidden");
  }
  for (const tabs of expanded.tabs) {
    tabs.setAttribute("data-printing", "");
  }
};

/** 印刷の前に開いたものだけを閉じ直す */
const closeExpanded = (expanded: Expanded): void => {
  for (const details of expanded.details) {
    details.open = false;
  }
  for (const section of expanded.sections) {
    section.setAttribute("hidden", "until-found");
  }
  for (const element of [...expanded.rows, ...expanded.panels]) {
    element.setAttribute("hidden", "");
  }
  for (const tabs of expanded.tabs) {
    tabs.removeAttribute("data-printing");
  }
  setFoldsOpen({ expanded, open: false });
};

/** 印刷の前に開く階層の表の部品 */
type TreeTargets = {
  /** 絞り込みに一致する、畳んだ行 */
  treeRows: HTMLElement[];
  /** 畳んだ行を開く表の、表示している一致なしの行 */
  emptyRows: HTMLElement[];
  /** 隠した YAML の見本の囲み */
  examples: HTMLElement[];
};

/** 要素の中の、印刷の前に開く階層の表の部品 */
const collectTree = (root: HTMLElement): TreeTargets => {
  const treeRows = [
    ...root.querySelectorAll<HTMLElement>(
      "tr.mdmark-tree-row[data-tree-folded]",
    ),
  ];
  const tables = new Set(treeRows.map((row) => row.closest("table")));
  return {
    treeRows,
    emptyRows: [...tables].flatMap((table) => [
      ...(table?.querySelectorAll<HTMLElement>(
        ":scope > tbody > tr.mdmark-table-empty:not([hidden])",
      ) ?? []),
    ]),
    examples: [
      ...root.querySelectorAll<HTMLElement>(
        ".mdmark-tree-layout.is-example-hidden",
      ),
    ],
  };
};

/** 畳んだ階層の表の行と、隠した YAML の見本を出す・隠す。一致なしの行は、畳んだ行を出す間だけ隠す */
const setTreeHidden = ({
  hidden,
  targets,
}: {
  hidden: boolean;
  targets: TreeTargets;
}): void => {
  for (const row of targets.treeRows) {
    row.hidden = hidden;
  }
  for (const row of targets.emptyRows) {
    row.hidden = !hidden;
  }
  for (const layout of targets.examples) {
    layout.classList.toggle("is-example-hidden", hidden);
    const aside = layout.querySelector<HTMLElement>(".mdmark-tree-example");
    if (aside) {
      aside.hidden = hidden;
    }
  }
};

/** 印刷の前に、要素の中の閉じた折り畳み・閉じたセクション・行の詳細・ファイルツリーの閉じたフォルダ・コードブロックの畳んだ行を開き、タブの全ての中身を出し、印刷の後に開いたものだけを戻す受け取りを `window` に付け、削除する関数を返却する */
export const attachPrint = ({
  root,
  isEnabled,
}: {
  /** 描いた要素 */
  root: HTMLElement;
  /** 印刷の機能がオンか（印刷のたびに読み込む） */
  isEnabled: () => boolean;
}): (() => void) => {
  let expanded = nothingExpanded();
  let tree: TreeTargets | undefined;
  /** 印刷の前: 閉じたものを全て開き、開いた分を記録する */
  const onBeforePrint = (): void => {
    if (!isEnabled()) {
      return;
    }
    expanded = collectClosed(root);
    tree = collectTree(root);
    openClosed(expanded);
    setTreeHidden({ hidden: false, targets: tree });
  };
  /** 印刷の後: 印刷の前に開いたものだけを戻す */
  const onAfterPrint = (): void => {
    closeExpanded(expanded);
    if (tree) {
      setTreeHidden({ hidden: true, targets: tree });
      tree = undefined;
    }
    expanded = nothingExpanded();
  };
  window.addEventListener("beforeprint", onBeforePrint);
  window.addEventListener("afterprint", onAfterPrint);
  return () => {
    window.removeEventListener("beforeprint", onBeforePrint);
    window.removeEventListener("afterprint", onAfterPrint);
  };
};
