import type { Preview } from "@storybook/react-vite";
import { setupWorker } from "msw/browser";
import { mswLoader } from "msw-storybook-addon/csf3";
import type { LayoutSteps } from "../src/shared/layout-steps.logic.ts";
import { defined } from "../src/shared/narrow.logic.ts";
import { withServerHtml } from "./server-html.tsx";
import { withVsCodeTheme } from "./vscode-theme.tsx";

/** ハンドラの無い要求（描画のインターフェースの配信や配布物）は Service Worker に経由せずに MSW を始める */
const startWorker = async () => {
  const worker = setupWorker();
  await worker.start({ quiet: true, onUnhandledFrame: "bypass" });
  return worker;
};

/** ストーリーの既定 */
const preview: Preview = {
  decorators: [withServerHtml, withVsCodeTheme],
  loaders: [mswLoader(startWorker)],
  globalTypes: {
    scheme: {
      description: "VSCode/* のストーリーの配色",
      toolbar: { items: ["light", "dark"], dynamicTitle: true },
    },
  },
  initialGlobals: { scheme: "light" },
  parameters: { a11y: { test: "error" } },
};
export default preview;

// 右側の目次のストーリーは、描く先の要素に、`attachSideToc` が付けるのと同じ出し方の属性を付ける（ストーリーは右側の目次の HTML のみを配置する）
/** 直下に右側の目次を持つ描く先の要素に属性を付ける。読み込んだ時点でも 1 度呼ぶ */
const markStorySideTocs = (): void => {
  for (const aside of document.querySelectorAll<HTMLElement>(
    ".mdmark > aside.mdmark-side-toc",
  )) {
    aside.parentElement?.setAttribute(
      "data-mdmark-side-toc",
      aside.dataset["mode"] ?? "",
    );
  }
};
new MutationObserver(markStorySideTocs).observe(document.documentElement, {
  childList: true,
  subtree: true,
});
markStorySideTocs();

// 図のストーリー（`data-story-fit` のマーカーを持つもの）は、描いた直後に全体が収まる倍率にする操作を付ける
const fitted = new WeakSet<Element>();
/** マーカーを持つ図に操作を付ける。描いた後に DOM が変わらないストーリーもあるため、読み込んだ時点でも 1 度呼ぶ */
const attachStoryDiagrams = async (): Promise<void> => {
  for (const marker of document.querySelectorAll<HTMLElement>(
    "[data-story-fit]",
  )) {
    const root = marker.closest(".mdmark");
    if (!root || fitted.has(root)) {
      continue;
    }
    fitted.add(root);
    // 保った高さのストーリーは、付ける前に図の高さを高さの記録に入れる
    const title =
      root.querySelector(".mdmark-diagram-title")?.textContent ?? "";
    const heights = new Map<string, number>();
    if (marker.dataset["storyHeight"]) {
      heights.set(`0:${title}`, Number(marker.dataset["storyHeight"]));
    }
    const { attachDiagrams } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/diagram.js`
    );
    attachDiagrams({ root, placement: "bottom", heights });
    if (marker.dataset["storyFocus"]) {
      root.querySelector<HTMLElement>(marker.dataset["storyFocus"])?.focus();
    }
  }
};
new MutationObserver(attachStoryDiagrams).observe(document.documentElement, {
  childList: true,
  subtree: true,
});
attachStoryDiagrams();

// 動画のリサイズハンドルのストーリー（`data-story-media-resize` のマーカーを持つもの）は、描いた直後にハンドルを付け、マーカーの状態にする
const resizable = new WeakSet<Element>();
/** マーカーを持つ描く先の要素にリサイズハンドルを付ける。`hover` はテストが動画にポインターを乗せて確認する */
const attachStoryMediaResizes = async (): Promise<void> => {
  for (const marker of document.querySelectorAll<HTMLElement>(
    "[data-story-media-resize]",
  )) {
    const root = marker.closest<HTMLElement>(".mdmark");
    if (!root || resizable.has(root)) {
      continue;
    }
    resizable.add(root);
    const { attachMediaResizes } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/media-resize.js`
    );
    attachMediaResizes({ root, widths: new Map<string, number>() });
    const handle = root.querySelector<HTMLButtonElement>(
      ".mdmark-media-resize",
    );
    if (marker.dataset["storyMediaResize"] === "focus") {
      handle?.focus();
    }
  }
};
new MutationObserver(attachStoryMediaResizes).observe(
  document.documentElement,
  { childList: true, subtree: true },
);
attachStoryMediaResizes();

// 表のストーリー（`.mdmark-table` を持つもの）は、描いた直後に見出し行と集計の行を画面に留める操作を付け、列の幅を中身から決め、表のメニューのボタンと開いて描いた表のメニュー・パネルの位置を合わせる（`mount` が全ての表に付けるのと同じ）
/** 長文の列の最小の幅（em。`src/table/table.logic.ts` の `DEFAULT_LONG_COLUMN_MIN_EM` と同じ値） */
const STORY_LONG_COLUMN_MIN_EM = 45;
/** 1 列の幅の上限を決める割合（`src/table/table.logic.ts` の `DEFAULT_COLUMN_MAX_RATIO` と同じ値） */
const STORY_COLUMN_MAX_RATIO = 0.8;
const stuck = new WeakSet<Element>();
/** 表に見出し行と集計の行を留める操作を付ける。読み込んだ時点でも 1 度呼ぶ */
const attachStoryTables = async (): Promise<void> => {
  for (const table of document.querySelectorAll(".mdmark-table")) {
    const root = table.closest(".mdmark");
    if (!root || stuck.has(root)) {
      continue;
    }
    stuck.add(root);
    const { attachStickyRows } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/sticky.js`
    );
    attachStickyRows(root);
    const { placeTableMenuButton, placeOpenTablePanels } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/tables.js`
    );
    const { attachAutoColumnWidths } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/table-width.js`
    );
    const { runLayoutSteps } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/layout-steps.js`
    );
    // 印刷のストーリーは、印刷のイベントを送信しないため、引数の必要な幅で「列名: 値」の並びの規則を加える
    const printWidths = [
      ...root.querySelectorAll<HTMLElement>("table[data-print-width]"),
    ].map((printed) => Number(printed.dataset["printWidth"]));
    if (printWidths.length > 0) {
      const { addPrintStackRules } = await import(
        /* @vite-ignore */ `${window.location.origin}/render/table-print.js`
      );
      addPrintStackRules({ root: document, widths: printWidths });
    }
    for (const wrapper of root.querySelectorAll<HTMLElement>(".mdmark-table")) {
      const place = (): void => {
        placeTableMenuButton(wrapper);
        placeOpenTablePanels(wrapper);
      };
      /** 列の幅を入れた後に、位置を合わせる処理を 1 つの工程で進める */
      const placeSteps = function* (): LayoutSteps<void> {
        yield "read";
        place();
      };
      place();
      // 見出しが 1 段の表は、`mount` と同じく列の幅を中身から決める（多段の見出しの表は列ごとの見出しのセルを決められないため決めない。ストーリーの引数で列の幅を指定した表は、指定した幅のまま描く）
      const table = wrapper.querySelector("table");
      const scroller = wrapper.querySelector<HTMLElement>(
        ".mdmark-table-scroll",
      );
      const headRows = table?.tHead?.rows;
      const widthsGiven =
        table?.hasAttribute("data-auto-width") === true ||
        table?.querySelector("th.is-resized") !== null;
      if (table && scroller && headRows?.length === 1 && !widthsGiven) {
        runLayoutSteps([
          attachAutoColumnWidths({
            table,
            options: {
              wrapper,
              scroller,
              headCells: [...defined(headRows[0]).cells],
              longColumnMin: STORY_LONG_COLUMN_MIN_EM,
              columnMaxRatio: STORY_COLUMN_MAX_RATIO,
              // 表のメニューのボタンを持つ表は、最も右の見えている列に余白を取るか、はみ出すときに表の右へ場所を取る
              menuColumn: () => {
                if (!wrapper.querySelector("button.mdmark-table-menu")) {
                  return undefined;
                }
                return [...defined(headRows[0]).cells]
                  .flatMap((...[cell, column]) => (cell.hidden ? [] : [column]))
                  .at(-1);
              },
              onApply: placeSteps,
            },
          }),
        ]);
      }
      // `scrollLeft` を持つストーリーは、ピン止めした列に左の位置（行の中で前にあるピン止めした列の幅の合計）を入れ、表を指定した量だけ横にスクロールした状態にする
      for (const row of wrapper.querySelectorAll("tr")) {
        let left = 0;
        for (const cell of row.querySelectorAll<HTMLElement>(
          ":scope > .is-pinned-col",
        )) {
          cell.style.left = `${left}px`;
          left += cell.offsetWidth;
        }
      }
      const scrollLeft = wrapper.closest<HTMLElement>(
        "[data-story-scroll-left]",
      )?.dataset["storyScrollLeft"];
      if (scrollLeft !== undefined && scroller) {
        scroller.scrollLeft = Number(scrollLeft);
      }
      // 画面の幅が変わったら、ボタンと開いたメニュー・パネルの位置を合わせ直す
      new ResizeObserver(place).observe(wrapper);
    }
  }
};
new MutationObserver(attachStoryTables).observe(document.documentElement, {
  childList: true,
  subtree: true,
});
attachStoryTables();

// ファイルツリーのストーリー（`.mdmark-tree` を持つもの）は、描いた直後に注釈の列の位置を測って入れる（`mount` が測るのと同じ）
const aligned = new WeakSet<Element>();
new MutationObserver(async () => {
  for (const tree of document.querySelectorAll(".mdmark-tree")) {
    if (aligned.has(tree)) {
      continue;
    }
    aligned.add(tree);
    const { alignFileTreeNotes } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/trees.js`
    );
    await document.fonts.ready;
    alignFileTreeNotes(tree);
  }
}).observe(document.documentElement, { childList: true, subtree: true });

// コメントの一覧のストーリーは、`data-indeterminate` の「すべて選択」を途中の状態にする（`<mdmark-comment-list>` が入れるのと同じ）
new MutationObserver(() => {
  for (const box of document.querySelectorAll<HTMLInputElement>(
    "input[data-indeterminate]",
  )) {
    box.indeterminate = true;
  }
}).observe(document.documentElement, { childList: true, subtree: true });

// GIF の止めたストーリー（隠していない `canvas` を持つもの）は、画像を読み込んだ後に最初のフレームを `canvas` に描く（`mount` が描くのと同じ）
const drawn = new WeakSet<Element>();
new MutationObserver(() => {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>(
    ".mdmark-gif canvas:not([hidden])",
  )) {
    const img = canvas.parentElement?.querySelector("img");
    if (!img || drawn.has(canvas)) {
      continue;
    }
    drawn.add(canvas);
    img.decode().then(
      () => {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d")?.drawImage(img, 0, 0);
      },
      () => {},
    );
  }
}).observe(document.documentElement, { childList: true, subtree: true });

// タブのストーリー（折り返す指定の無い `.mdmark-tablist` を持つもの）は、描いた直後に並びを包んで端のボタンを付け、選んだタブを並びの見える範囲へ入れる（`mount` が付けるのと同じ）
const scrolled = new WeakSet<Element>();
new MutationObserver(async () => {
  for (const tablist of document.querySelectorAll<HTMLElement>(
    ".mdmark-tabs:not([data-wrap]) > .mdmark-tablist",
  )) {
    if (scrolled.has(tablist)) {
      continue;
    }
    scrolled.add(tablist);
    const { attachTablistScroll, revealSelectedTab } = await import(
      /* @vite-ignore */ `${window.location.origin}/render/tabs.js`
    );
    attachTablistScroll(tablist);
    revealSelectedTab(tablist);
  }
}).observe(document.documentElement, { childList: true, subtree: true });
