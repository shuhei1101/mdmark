import { COPIED_NOTICE_MS, copyText } from "../shared/clipboard.interact.ts";
import { ownedElements } from "../shared/own-scope.interact.ts";
import {
  type PartStates,
  partKey,
  recordOpen,
  startOpen,
} from "../shared/part-states.interact.ts";
import { renderCopyPanel } from "../table/table.part.ts";
import {
  folderOpenByDefault,
  renderTreeBar,
  renderTreeCopyContent,
  type TreeCopyState,
} from "./tree.part.ts";

// 開閉の対象の `ul` の id と、コピーのパネルの id を文書の中で重ならせないための通し番号
let treeCounter = 0;

/** 注釈の左端の手前に空ける幅（名前の後ろの点線の最小の幅と、その前後の余白。単位は文字の高さ） */
const NOTE_GAP_EM = 2;

/** コピーできたことのスクリーンリーダー */
const COPIED_ANNOUNCEMENT = "ツリーのテキストをコピーしました";

/** コピーできなかったことのスクリーンリーダー */
const COPY_FAILED_ANNOUNCEMENT =
  "クリップボードにコピーできませんでした。選択したツリーのテキストを手動でコピーできます";

/** 注釈の列を測る canvas の文脈 */
const measureContext =
  typeof document === "undefined"
    ? undefined
    : document.createElement("canvas").getContext("2d");

/** 開閉のボタンが開閉する入れ子の `ul` を返却する */
const controlledList = (toggle: Element): HTMLElement | null => {
  return (
    toggle.closest("li")?.querySelector<HTMLElement>(":scope > ul") ?? null
  );
};

/** フォルダを開く・閉じる。閉じた入れ子の `ul` は `hidden="until-found"` にして、ページ内検索が中を見つけられるようにする */
export const setFolderOpen = ({
  toggle,
  open,
}: {
  toggle: Element;
  open: boolean;
}): void => {
  toggle.setAttribute("aria-expanded", String(open));
  const list = controlledList(toggle);
  if (open) {
    list?.removeAttribute("hidden");
  } else {
    list?.setAttribute("hidden", "until-found");
  }
};

/** 押したフォルダを開閉する。`deep` が真なら、入れ子のフォルダも同じ向きにする */
const toggleFolder = ({
  toggle,
  deep,
}: {
  toggle: Element;
  deep: boolean;
}): void => {
  const open = toggle.getAttribute("aria-expanded") !== "true";
  setFolderOpen({ toggle, open });
  if (!deep) {
    return;
  }
  for (const inner of controlledList(toggle)?.querySelectorAll(
    ".mdmark-tree-toggle",
  ) ?? []) {
    setFolderOpen({ toggle: inner, open });
  }
};

/** リストの中の要素の、ルートを 0 とした深さ（入れ子の `ul` の数）を返却する */
const depthOf = ({
  element,
  list,
}: {
  element: Element;
  list: Element;
}): number => {
  let depth = 0;
  for (
    let parent = element.parentElement;
    parent && parent !== list;
    parent = parent.parentElement
  ) {
    if (parent.tagName === "UL") {
      depth += 1;
    }
  }
  return depth;
};

/** 入れ子のリストの字下げの幅（左の余白・線・内側の余白）。入れ子が無ければ 0 */
const nestedIndent = (list: HTMLElement): number => {
  const nested = list.querySelector("ul");
  if (!nested) {
    return 0;
  }
  const style = getComputedStyle(nested);
  return (
    Number.parseFloat(style.marginInlineStart) +
    Number.parseFloat(style.borderInlineStartWidth) +
    Number.parseFloat(style.paddingInlineStart)
  );
};

/** 行の名前の文字の幅（「ほかにもある」はスクリーンリーダーの文だけなので 0） */
const nameWidth = ({
  row,
  context,
}: {
  row: HTMLElement;
  context: CanvasRenderingContext2D;
}): number => {
  if (row.closest(".mdmark-tree-more")) {
    return 0;
  }
  const name = row.querySelector(".mdmark-tree-name")?.textContent.trim();
  return context.measureText(name ?? "").width;
};

/** 名前の塊の種類（開閉のボタンか、ボタンでない名前か） */
const headKind = (head: Element | null): "toggle" | "plain" => {
  return head?.classList.contains("mdmark-tree-toggle") ? "toggle" : "plain";
};

/** 見えている行の名前の塊の幅から文字の幅（注釈を持つ行は注釈の前の間も）を引き、名前の塊の種類ごとに文字の前の幅を求める */
const measureLeads = ({
  rows,
  measure,
}: {
  rows: HTMLElement[];
  measure: { textWidth: (row: HTMLElement) => number; gap: number };
}): Map<string, number> => {
  const leads = new Map<string, number>();
  for (const row of rows) {
    const head = row.firstElementChild;
    const kind = headKind(head);
    if (
      !(head instanceof HTMLElement) ||
      !head.offsetParent ||
      leads.has(kind)
    ) {
      continue;
    }
    const noted = row.querySelector(":scope > .mdmark-tree-note");
    leads.set(
      kind,
      head.getBoundingClientRect().width -
        measure.textWidth(row) -
        (noted ? measure.gap : 0),
    );
  }
  return leads;
};

/** 注釈の左端を、注釈を持つ全ての行で同じ位置にそろえる値（`--mdmark-tree-note-start`・`--mdmark-tree-indent` と各行の `--mdmark-tree-depth`）を `tree` に入れ、取り除く関数を返却する */
const alignNotes = ({
  tree,
  list,
}: {
  tree: HTMLElement;
  list: HTMLElement;
}): (() => void) => {
  const rows = [...list.querySelectorAll<HTMLElement>(".mdmark-tree-row")];
  const noted = rows.filter((row) =>
    row.querySelector(":scope > .mdmark-tree-note"),
  );
  const reset = (): void => {
    tree.style.removeProperty("--mdmark-tree-note-start");
    tree.style.removeProperty("--mdmark-tree-indent");
    for (const row of rows) {
      row.style.removeProperty("--mdmark-tree-depth");
    }
  };
  if (noted.length === 0 || !measureContext) {
    return reset;
  }
  const style = getComputedStyle(list);
  measureContext.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const em = Number.parseFloat(style.fontSize);
  const indent = nestedIndent(list);
  const context = measureContext;
  const textWidth = (row: HTMLElement): number => nameWidth({ row, context });
  // 注釈の列の最小の幅を削除してから、見えている行の名前の塊の幅（山形・アイコンを含む）から文字の幅を参照して、名前の塊の種類ごとに文字の前の幅を求める
  tree.style.removeProperty("--mdmark-tree-note-start");
  const leads = measureLeads({
    rows,
    measure: { textWidth, gap: NOTE_GAP_EM * em },
  });
  /** 行の名前の塊の、文字の前の幅 */
  const leadOf = (row: HTMLElement): number =>
    leads.get(headKind(row.firstElementChild)) ?? [...leads.values()][0] ?? 0;
  tree.style.setProperty("--mdmark-tree-indent", `${String(indent)}px`);
  let widest = 0;
  for (const row of noted) {
    const depth = depthOf({ element: row, list });
    row.style.setProperty("--mdmark-tree-depth", String(depth));
    widest = Math.max(
      widest,
      depth * indent + leadOf(row) + textWidth(row) + NOTE_GAP_EM * em,
    );
  }
  tree.style.setProperty(
    "--mdmark-tree-note-start",
    `${String(Math.ceil(widest))}px`,
  );
  return reset;
};

/** `render` が出したファイルツリーの注釈の列の位置を測って入れる（Storybook が帯と開閉のボタンを描いたツリーに使用する） */
export const alignFileTreeNotes = (tree: HTMLElement): void => {
  const list = tree.querySelector<HTMLElement>(":scope > .mdmark-tree-list");
  if (list) {
    alignNotes({ tree, list });
  }
};

/** ファイルツリー 1 つに、帯・開閉のボタン・コピーを付け、取り除く関数を返却する */
const attachTree = ({
  tree,
  root,
  states,
}: {
  tree: HTMLElement;
  root: HTMLElement;
  states: PartStates | undefined;
}): (() => void) => {
  const list = tree.querySelector<HTMLElement>(":scope > .mdmark-tree-list");
  if (!list) {
    return () => {};
  }
  const source = tree.dataset["source"] ?? "";
  const prefix = `mdmark-tree-${String(treeCounter++)}`;
  const cleanups: Array<() => void> = [];
  let detached = false;

  // 帯: 記載した言語とコピーのボタン（部品『コードブロック』の帯と共通）
  list.insertAdjacentHTML(
    "beforebegin",
    renderTreeBar({ language: tree.dataset["treeLanguage"] ?? "tree" }),
  );
  const bar = tree.querySelector<HTMLElement>(":scope > .mdmark-code-bar");
  const copyButton = bar?.querySelector<HTMLButtonElement>(".mdmark-code-copy");
  const status = bar?.querySelector<HTMLElement>(".mdmark-code-status");
  cleanups.push(() => bar?.remove());

  const marker = tree.dataset["open"] ?? "";
  /** フォルダのルートからのパス（`/` でつないだ名前） */
  const pathOf = (folder: Element): string => {
    const names: string[] = [];
    for (
      let current: Element | null = folder;
      current && current !== list;
      current = current.parentElement
    ) {
      if (current.matches("li.mdmark-tree-folder")) {
        names.unshift(
          current
            .querySelector(":scope > .mdmark-tree-row .mdmark-tree-name")
            ?.textContent.trim() ?? "",
        );
      }
    }
    return names.join("/");
  };
  /** ツリーの記録の鍵（記録しないときは作らない） */
  const base =
    states === undefined ? "" : partKey({ root, part: tree, kind: "tree" });
  /** 開閉のボタンのフォルダの記録の鍵 */
  const keyOf = (toggle: Element): string =>
    `${base}|${pathOf(toggle.closest("li.mdmark-tree-folder") ?? toggle)}`;
  /** 開閉のボタンの今の開閉を記録する */
  const record = (toggle: Element): void => {
    recordOpen({
      states,
      key: keyOf(toggle),
      open: toggle.getAttribute("aria-expanded") === "true",
      marker,
    });
  };

  // フォルダの名前を開閉のボタンで包み、開く階層より深いフォルダを閉じる
  list
    .querySelectorAll<HTMLElement>("li.mdmark-tree-folder")
    .forEach((...[folder, index]) => {
      const nested = folder.querySelector<HTMLElement>(":scope > ul");
      const name = folder.querySelector<HTMLElement>(
        ":scope > .mdmark-tree-row > .mdmark-tree-name",
      );
      const row = name?.parentElement;
      if (!nested || !name || !row) {
        return;
      }
      const button = document.createElement("button");
      button.className = "mdmark-tree-toggle";
      button.type = "button";
      nested.id = `${prefix}-${String(index)}`;
      button.setAttribute("aria-controls", nested.id);
      row.insertBefore(button, name);
      button.append(name);
      setFolderOpen({
        toggle: button,
        open: startOpen({
          states,
          key: keyOf(button),
          marker,
          markerOpen: folderOpenByDefault({
            depth: depthOf({ element: folder, list }),
            open: tree.dataset["open"],
          }),
        }),
      });
      cleanups.push(() => {
        row.insertBefore(name, button);
        button.remove();
        nested.removeAttribute("hidden");
        nested.removeAttribute("id");
      });
    });

  // 開閉: 押す・Enter・Space。Shift を押しながらなら入れ子も同じ向きにする
  const onClick = (event: MouseEvent): void => {
    const toggle =
      event.target instanceof Element
        ? event.target.closest(".mdmark-tree-toggle")
        : null;
    if (toggle && list.contains(toggle)) {
      toggleFolder({ toggle, deep: event.shiftKey });
      record(toggle);
      if (event.shiftKey) {
        for (const inner of controlledList(toggle)?.querySelectorAll(
          ".mdmark-tree-toggle",
        ) ?? []) {
          record(inner);
        }
      }
    }
  };
  list.addEventListener("click", onClick);
  cleanups.push(() => {
    list.removeEventListener("click", onClick);
  });

  // ページ内検索が閉じたフォルダの中に該当したとき、そのフォルダと外のフォルダを開いた状態にする
  const onBeforeMatch = (event: Event): void => {
    for (
      let element = event.target instanceof Element ? event.target : null;
      element && element !== list;
      element = element.parentElement
    ) {
      const toggle =
        element.tagName === "UL"
          ? element
              .closest("li")
              ?.querySelector(":scope > .mdmark-tree-row > .mdmark-tree-toggle")
          : null;
      if (toggle) {
        setFolderOpen({ toggle, open: true });
      }
    }
  };
  list.addEventListener("beforematch", onBeforeMatch);
  cleanups.push(() => {
    list.removeEventListener("beforematch", onBeforeMatch);
  });

  // コピー: 元の罫線のテキストを書き込み、書き込めなければ手でコピーさせるパネルを出す
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  const setCopyState = (state: TreeCopyState): void => {
    if (copyButton) {
      const content = renderTreeCopyContent(state);
      copyButton.dataset["state"] = state;
      copyButton.innerHTML = content.html;
      copyButton.setAttribute("aria-label", content.label);
      copyButton.setAttribute("title", content.label);
    }
  };
  const announce = (message: string): void => {
    if (status) {
      status.textContent = message;
    }
  };
  /** 手でコピーさせるパネルを取り除く。`returnFocus` が真なら、コピーのボタンへフォーカスを戻す */
  const closePanel = (returnFocus: boolean): void => {
    tree.querySelector(":scope > .mdmark-copy-panel")?.remove();
    if (returnFocus) {
      copyButton?.focus();
    }
  };
  const copyTree = async (): Promise<void> => {
    clearTimeout(copyTimer);
    closePanel(false);
    const copied = await copyText(source);
    if (detached) {
      return;
    }
    if (copied) {
      setCopyState("copied");
      announce(COPIED_ANNOUNCEMENT);
      copyTimer = setTimeout(() => {
        setCopyState("idle");
        announce("");
      }, COPIED_NOTICE_MS);
      return;
    }
    setCopyState("idle");
    tree.insertAdjacentHTML(
      "beforeend",
      renderCopyPanel({ id: `${prefix}-panel`, format: "tree", text: source }),
    );
    const textarea = tree.querySelector<HTMLTextAreaElement>(
      ".mdmark-copy-panel-text",
    );
    textarea?.focus();
    textarea?.select();
    announce(COPY_FAILED_ANNOUNCEMENT);
  };
  const onTreeClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".mdmark-code-copy")) {
      void copyTree();
    } else if (target?.closest(".mdmark-copy-panel-close")) {
      closePanel(true);
    }
  };
  const onTreeKeydown = (event: KeyboardEvent): void => {
    if (
      event.key === "Escape" &&
      event.target instanceof Element &&
      event.target.closest(".mdmark-copy-panel")
    ) {
      closePanel(true);
    }
  };
  tree.addEventListener("click", onTreeClick);
  tree.addEventListener("keydown", onTreeKeydown);
  cleanups.push(() => {
    tree.removeEventListener("click", onTreeClick);
    tree.removeEventListener("keydown", onTreeKeydown);
    clearTimeout(copyTimer);
    closePanel(false);
  });

  // 注釈の列: 書体を読み込み終えてからももう一度測る
  let resetNotes = alignNotes({ tree, list });
  // jsdom は `document.fonts` を持たない
  if ("fonts" in document) {
    void document.fonts.ready.then(() => {
      if (!detached) {
        resetNotes();
        resetNotes = alignNotes({ tree, list });
      }
    });
  }
  cleanups.push(() => {
    resetNotes();
  });

  return () => {
    detached = true;
    for (const cleanup of cleanups.reverse()) {
      cleanup();
    }
  };
};

/** 描いた要素の中のファイルツリーに、帯とコピーのボタン・フォルダの開閉・注釈の列の位置を付け、まとめて削除して `render` の出した状態に戻す関数を返却する */
export const attachFileTrees = ({
  root,
  states,
}: {
  root: HTMLElement;
  states?: PartStates | undefined;
}): (() => void) => {
  const detachers = ownedElements<HTMLElement>({
    root,
    selector: "div.mdmark-tree",
  }).map((tree) => attachTree({ tree, root, states }));
  return () => {
    for (const detach of detachers.reverse()) {
      detach();
    }
  };
};
