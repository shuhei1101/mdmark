import type { MdmarkParamDefinition } from "../diagram/definition.ts";
import { tagParams } from "../diagram/param.interact.ts";
import { deferMediaLoads } from "../media/media-load.interact.ts";
import { defined } from "../shared/narrow.logic.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { SEPARATE_RANGE_ATTRIBUTE } from "../shared/own-scope.interact.ts";
import { pairSideBySide } from "./blocks.ts";
import { computeDiff, type DiffBlock } from "./compute.ts";
import { renderDiffLines } from "./diff-lines.part.ts";
import { renderDiffMessage } from "./diff-message.part.ts";
import { renderDiffSideBySide } from "./diff-side-by-side.part.ts";
import { renderDiffToggle } from "./diff-toggle.part.ts";
import { attachMinimap } from "./minimap.ts";
import {
  describeRevision,
  renderRevisionPicker,
} from "./revision-picker.part.ts";
import {
  checkRevisions,
  type DiffRevision,
  type DiffSource,
} from "./source.ts";

/** 差分のプレビューの前と後の HTML を文書と同じ描き方で描き、配置した要素に文書と同じ操作を付ける関数を返却する関数 */
export type DiffHtmlRenderer = (html: string) => {
  /** 描いた範囲の中身 */
  html: string;
  /** 配置した要素に図の拡大・ツールチップ・操作できる部品などの操作を付け、削除する関数を返却する */
  attach: (root: HTMLElement) => () => void;
};

/** 左右に並べる差分の前と後の本文を文書と同じ描き方で描き、配置した要素に文書と同じ操作を付ける関数の組 */
export type DiffMarkdownRenderer = {
  /** Markdown を描いた HTML と、文書のマーカーを重ねた機能のオン・オフと、HTML の中の並びの順の操作できる部品の定義を返却する */
  render: (markdown: string) => {
    html: string;
    features: Record<string, boolean>;
    paramDefinitions: MdmarkParamDefinition[];
  };
  /** 配置した要素に、オンの機能の操作を操作できる部品の定義で付け、削除する関数を返却する */
  attach: (target: {
    root: HTMLElement;
    features: Record<string, boolean>;
    paramDefinitions: MdmarkParamDefinition[];
  }) => () => void;
};

/** プレビューの前と後の、描いた中身に操作を付ける関数 */
type RangeAttaches = {
  before: ReturnType<DiffHtmlRenderer>["attach"] | null;
  after: ReturnType<DiffHtmlRenderer>["attach"] | null;
};

/** 差分を描く場所と、選んだ前と後のリビジョン */
type DiffView = {
  revisions: DiffRevision[];
  /** 選んだ前と後のリビジョンの `id` */
  selected: () => [string, string];
  summary: HTMLElement;
  result: HTMLElement;
};

/** `id` を指す、空白で区切った `id` を持つ属性 */
const ID_LIST_ATTRIBUTES = [
  "aria-labelledby",
  "aria-describedby",
  "aria-controls",
  "for",
];

/** `url(#id)` の参照 */
const URL_REFERENCE = /url\(#([^)\s]+)\)/g;

/** 取り出し元の待ちがこれを過ぎたら読み込み中の文を出す（ミリ秒） */
const LOADING_DELAY_MS = 1000;

/** 取り出し元の待ちがこれを過ぎたら回る表示を追加する（ミリ秒） */
const SPINNER_DELAY_MS = 2000;

/** 差分の場所の `id` と選ぶ欄の `id` の頭。ページの中で一意にする通し番号を続ける */
const ID_PREFIX = "mdmark-diff-panel-";

/** 差分の場所の `id` に使用する通し番号 */
let serial = 0;

/** 差分を開いている間に隠す本文の要素と右側の目次に付ける属性。`index.css` が `display: none !important` で隠す */
export const DIFF_HIDDEN_ATTRIBUTE = "data-mdmark-diff-hidden";

/** HTML 文字列から要素を作る */
const parseElement = (html: string): HTMLElement => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
};

/** 単語の区切り。`Intl.Segmenter` を持たないブラウザでは `undefined` */
export const createSegmenter = (): Intl.Segmenter | undefined => {
  if (typeof Intl.Segmenter !== "undefined") {
    return new Intl.Segmenter("ja", { granularity: "word" });
  }
  return undefined;
};

/** 要素の中の `id` に頭を付け、その `id` を指す属性も書き換えて、前と後のプレビューと本文の間で `id` を重ならせない。表に無い `id`（範囲の外を指すもの）は変えない */
export const scopeIds = ({
  root,
  prefix,
}: {
  /** プレビューの側の中身 */
  root: HTMLElement;
  /** 付ける頭 */
  prefix: string;
}): void => {
  const scoped = new Map<string, string>();
  for (const element of root.querySelectorAll("[id]")) {
    scoped.set(element.id, `${prefix}${element.id}`);
    element.id = `${prefix}${element.id}`;
  }
  if (scoped.size === 0) {
    return;
  }
  for (const element of [root, ...root.querySelectorAll("*")]) {
    for (const { name, value } of [...element.attributes]) {
      const next = scopedValue({ name, value, scoped });
      if (next !== undefined) {
        element.setAttribute(name, next);
      }
    }
  }
};

/** `id` を指す属性の値を、頭を付けた `id` を指す値にする。`id` を指さない属性は `undefined` */
const scopedValue = ({
  name,
  value,
  scoped,
}: {
  name: string;
  value: string;
  scoped: Map<string, string>;
}): string | undefined => {
  if (ID_LIST_ATTRIBUTES.includes(name)) {
    return value
      .split(/\s+/)
      .map((id) => scoped.get(id) ?? id)
      .join(" ");
  }
  if ((name === "href" || name === "xlink:href") && value[0] === "#") {
    return `#${scoped.get(value.slice(1)) ?? value.slice(1)}`;
  }
  if (value.includes("url(#")) {
    return value.replace(
      URL_REFERENCE,
      (...[match, id]: [match: string, id: string]) =>
        scoped.has(id) ? `url(#${String(scoped.get(id))})` : match,
    );
  }
  return undefined;
};

/** 2 つの本文のどちらかでオンの機能をオンにした、機能のオン・オフ */
const mergeFeatures = ({
  before,
  after,
}: {
  before: Record<string, boolean>;
  after: Record<string, boolean>;
}): Record<string, boolean> =>
  Object.fromEntries(
    Object.keys({ ...before, ...after }).map((name) => [
      name,
      before[name] === true || after[name] === true,
    ]),
  );

/** 埋め込んだ HTML の範囲の塊の前と後を、今の描画で描く。描いた中身に置き換えたブロックと、範囲ごとの操作を付ける関数を返却する */
const renderBlocks = ({
  blocks,
  renderHtml,
}: {
  blocks: DiffBlock[];
  renderHtml: DiffHtmlRenderer;
}): { blocks: DiffBlock[]; ranges: RangeAttaches[] } => {
  const ranges: RangeAttaches[] = [];
  const render = (html: string | null) =>
    html === null ? null : renderHtml(html);
  const rendered = blocks.map((block) => {
    if (block.type !== "html") {
      return block;
    }
    const before = render(block.before);
    const after = render(block.after);
    ranges.push({
      before: before?.attach ?? null,
      after: after?.attach ?? null,
    });
    return {
      ...block,
      before: before?.html ?? null,
      after: after?.html ?? null,
    };
  });
  return { blocks: rendered, ranges };
};

/** 描いた文書に「変更表示」と差分の場所を配置し、開く・もう一度選ぶ・閉じるを受け取って取り出し元を呼び、差分を描く。差分を閉じ、待ちと受け取りとミニマップを片付け、配置した要素を取り除く関数を返却する */
export const attachDiff = ({
  root,
  source,
  docId,
  renderHtml,
  hideWith = [],
  controls = true,
  markdownRenderer,
  open: openOption,
  layout: layoutOption,
}: {
  /** 描いた本文（右側の目次を配置したときは本文の列） */
  root: HTMLElement;
  /** 利用側の取り出し元 */
  source: DiffSource;
  /** 取り出し元に指定する文書の `id` */
  docId: string;
  /** 埋め込んだ HTML を文書と同じ描き方で描き、操作を付ける関数を返却する関数 */
  renderHtml: DiffHtmlRenderer;
  /** 差分を開いている間、`root` の外で一緒に隠す要素（右側の目次） */
  hideWith?: HTMLElement[];
  /** 配置した時点で開くか（既定 `false`。`mount` の `diffMode` が `open` のとき `true`） */
  open?: boolean;
  /** 「変更表示」のボタンとリビジョンの選択を配置するか（既定 `true`。`false` のときは配置せず、配置した時点で開く） */
  controls?: boolean;
  /** 差分の出し方（既定 `lines`。`side-by-side` は `markdownRenderer` を指定したときだけ左右に並べる） */
  layout?: "lines" | "side-by-side";
  /** 左右に並べる前と後の本文を文書と同じ描き方で描き、操作を付ける関数の組 */
  markdownRenderer?: DiffMarkdownRenderer;
}): (() => void) => {
  /** 前と後を文書と同じ描き方で描いて向かい合う行にし、左右に並べる差分を描く（ミニマップと数の文は付けない） */
  const renderSideBySide = (target: {
    texts: [string, string];
    pair: [DiffRevision, DiffRevision];
    result: HTMLElement;
    renderer: DiffMarkdownRenderer;
  }): void => {
    const { texts, pair, result, renderer } = target;
    // 列と狭い幅の並びへ複製した部品も自分の定義を参照できるよう、前と後の定義をつないだ並びの番号を付ける
    const paramDefinitions: MdmarkParamDefinition[] = [];
    const sideOf = (markdown: string) => {
      const template = document.createElement("template");
      const rendered = renderer.render(markdown);
      template.innerHTML = rendered.html;
      deferMediaLoads(template.content);
      tagParams({ root: template.content, offset: paramDefinitions.length });
      paramDefinitions.push(...rendered.paramDefinitions);
      return { root: template.content, markdown, features: rendered.features };
    };
    const before = sideOf(texts[0]);
    const after = sideOf(texts[1]);
    const rows = pairSideBySide({
      before,
      after,
      segmenter: createSegmenter(),
    });
    if (rows.every((row) => row.kind === "same")) {
      result.innerHTML = renderDiffMessage({ kind: "same" });
      return;
    }
    result.innerHTML = renderDiffSideBySide({
      before: { label: describeRevision(pair[0]) },
      after: { label: describeRevision(pair[1]) },
      rows,
      idPrefix: panelId,
    });
    // 隠した本文と、広い幅の前の列・後の列と、狭い幅の並びの `id` を重ならせない（列ごとに付け、列の中で別のセルを指す参照もそろえる）
    result
      .querySelectorAll<HTMLElement>(".mdmark-diff-pair-col")
      .forEach((...[column, side]) => {
        scopeIds({
          root: column,
          prefix: `${panelId}-${side === 0 ? "before" : "after"}-`,
        });
      });
    const stacked = result.querySelector<HTMLElement>(
      ".mdmark-diff-pair-stacked",
    );
    if (stacked !== null) {
      scopeIds({ root: stacked, prefix: `${panelId}-stacked-` });
    }
    const features = mergeFeatures({
      before: before.features,
      after: after.features,
    });
    for (const layout of result.querySelectorAll<HTMLElement>(
      ".mdmark-diff-pair, .mdmark-diff-pair-stacked",
    )) {
      // 本文に付けた操作と二重に処理させない
      layout.setAttribute(SEPARATE_RANGE_ATTRIBUTE, "");
      detachPreviews.push(
        renderer.attach({ root: layout, features, paramDefinitions }),
      );
    }
  };
  const openAtStart = openOption === true || !controls;
  const sideBySide =
    layoutOption === "side-by-side" && markdownRenderer !== undefined;
  serial += 1;
  const panelId = `${ID_PREFIX}${String(serial)}`;
  const bar = parseElement(renderDiffToggle({ controls: panelId }));
  const toggle = bar.querySelector<HTMLButtonElement>(".mdmark-diff-toggle");
  const panel = document.createElement("div");
  panel.className = "mdmark-diff";
  panel.id = panelId;
  panel.hidden = true;
  if (toggle === null) {
    throw new Error("差分を開くボタンが無い");
  }
  const title = [...root.children].find((child) => child.tagName === "H1");
  const placed = controls ? [bar, panel] : [panel];
  if (title === undefined) {
    root.prepend(...placed);
  } else {
    title.after(...placed);
  }

  // 開いている間に隠した本文の要素
  let hidden: HTMLElement[] = [];

  /** 開いている間に隠した要素と `hideWith` の要素の属性を削除する */
  const showHidden = (): void => {
    for (const element of [...hidden, ...hideWith]) {
      element.removeAttribute(DIFF_HIDDEN_ATTRIBUTE);
    }
    hidden = [];
  };
  // 開いた世代と再選択の世代: 進めるたびに、前の待ちの結果を捨てる
  let openGeneration = 0;
  let selectGeneration = 0;
  let loadingTimer: ReturnType<typeof setTimeout> | undefined;
  let spinnerTimer: ReturnType<typeof setTimeout> | undefined;
  let detachMinimap: (() => void) | undefined;
  // プレビューの前と後に付けた操作を削除する関数
  let detachPreviews: (() => void)[] = [];

  /** 読み込み中の文を出す待ちのタイマーを止める */
  const clearTimers = (): void => {
    clearTimeout(loadingTimer);
    clearTimeout(spinnerTimer);
  };

  /** 差分の行のミニマップと、プレビューに付けた操作を削除する */
  const clearMinimap = (): void => {
    detachMinimap?.();
    detachMinimap = undefined;
    for (const detach of detachPreviews) {
      detach();
    }
    detachPreviews = [];
  };

  /** 配置した前と後のプレビューの中身ごとに、`id` に側ごとの頭を付けてから操作を付ける */
  const attachPreviews = ({
    result,
    ranges,
  }: {
    result: HTMLElement;
    ranges: RangeAttaches[];
  }): void => {
    result
      .querySelectorAll<HTMLElement>(".mdmark-diff-html")
      .forEach((...[range, position]) => {
        const attaches = ranges[position];
        const sides = range.querySelectorAll<HTMLElement>(".mdmark-diff-side");
        (["before", "after"] as const).forEach((...[name, side]) => {
          const attach = attaches?.[name];
          const root = sides[side]?.querySelector<HTMLElement>(".mdmark-html");
          if (!attach || !root) {
            return;
          }
          scopeIds({ root, prefix: `${panelId}-${String(position)}-${name}-` });
          detachPreviews.push(attach(root));
        });
      });
  };

  /** 選んだ 2 つのリビジョンの本文を取り出して差分を描く */
  const refresh = async (view: DiffView): Promise<void> => {
    const { revisions, summary, result } = view;
    selectGeneration += 1;
    const mine = selectGeneration;
    const current = openGeneration;
    const [beforeId, afterId] = view.selected();
    const revisionOf = (id: string): DiffRevision =>
      defined(revisions.find((revision) => revision.id === id));
    const pair: [DiffRevision, DiffRevision] = [
      revisionOf(beforeId),
      revisionOf(afterId),
    ];
    // 本文の待ちが長いときは、前の差分に替えて読み込み中を出す
    clearTimers();
    loadingTimer = setTimeout(() => {
      clearMinimap();
      summary.textContent = "";
      result.innerHTML = renderDiffMessage({ kind: "loading" });
    }, LOADING_DELAY_MS);
    spinnerTimer = setTimeout(() => {
      result.innerHTML = renderDiffMessage({ kind: "loading", spinner: true });
    }, SPINNER_DELAY_MS);
    const settled = await Promise.allSettled(
      pair.map(async (revision) =>
        source.content({ docId, revisionId: revision.id }),
      ),
    );
    if (openGeneration !== current || selectGeneration !== mine) {
      return;
    }
    clearTimers();
    clearMinimap();
    const failed: DiffRevision[] = [];
    const texts: string[] = [];
    settled.forEach((...[item, position]) => {
      const revision: DiffRevision = defined(pair[position]);
      if (item.status === "rejected" || typeof item.value !== "string") {
        failed.push(revision);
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
    summary.textContent = "";
    if (failed.length > 0) {
      result.innerHTML = renderNotice({
        name: failed.map(describeRevision).join("」と「"),
        source: "diff-content",
      });
      return;
    }
    if (sideBySide) {
      renderSideBySide({
        texts: [defined(texts[0]), defined(texts[1])],
        pair,
        result,
        renderer: markdownRenderer,
      });
      return;
    }
    const diff = computeDiff({
      before: defined(texts[0]) satisfies string,
      after: defined(texts[1]) satisfies string,
      segmenter: createSegmenter(),
    });
    if (diff.counts.del === 0 && diff.counts.add === 0) {
      result.innerHTML = renderDiffMessage({ kind: "same" });
      return;
    }
    const prepared = renderBlocks({ blocks: diff.blocks, renderHtml });
    result.innerHTML = renderDiffLines({
      blocks: prepared.blocks,
      sides: "side",
      labels: {
        before: describeRevision(pair[0]),
        after: describeRevision(pair[1]),
      },
    });
    attachPreviews({ result, ranges: prepared.ranges });
    summary.textContent = `削除した行 ${String(diff.counts.del)}・追加した行 ${String(diff.counts.add)}`;
    const lines = result.querySelector<HTMLElement>(".mdmark-diff-lines");
    if (lines !== null) {
      detachMinimap = attachMinimap(lines);
    }
  };

  /** リビジョンの選択を配置し、選び直すと差分を描き直す。差分を描く場所を返却する */
  const placePicker = (revisions: DiffRevision[]): DiffView => {
    const newest = defined(revisions[0]);
    const previous = defined(revisions[1]);
    panel.innerHTML = `${renderRevisionPicker({
      revisions,
      before: previous.id,
      after: newest.id,
      idPrefix: `${panelId}-picker`,
    })}<div class="mdmark-diff-result"></div>`;
    const before = panel.querySelector<HTMLSelectElement>(
      `#${CSS.escape(`${panelId}-picker-before`)}`,
    );
    const after = panel.querySelector<HTMLSelectElement>(
      `#${CSS.escape(`${panelId}-picker-after`)}`,
    );
    const summary = panel.querySelector<HTMLElement>(".mdmark-diff-summary");
    const result = panel.querySelector<HTMLElement>(".mdmark-diff-result");
    if (!before || !after || !summary || !result) {
      throw new Error("リビジョンの選択が描かれていない");
    }
    const view: DiffView = {
      revisions,
      selected: () => [before.value, after.value],
      summary,
      result,
    };
    /** 前の欄の選択に合わせて、後の欄の選べない項目を修正する。後が前以前になったら、前の 1 つ新しいリビジョンに移す */
    const constrain = (): void => {
      const limit = before.selectedIndex;
      for (const option of after.options) {
        option.disabled = option.index >= limit;
      }
      if (after.selectedIndex >= limit) {
        after.selectedIndex = limit - 1;
      }
    };
    before.addEventListener("change", () => {
      constrain();
      void refresh(view);
    });
    after.addEventListener("change", () => {
      void refresh(view);
    });
    return view;
  };

  /** ボタンと選択を配置しないときの、一番新しいリビジョンとその 1 つ前の差分を描く場所を返却する */
  const placeLatest = (revisions: DiffRevision[]): DiffView => {
    const newest = defined(revisions[0]);
    const previous = defined(revisions[1]);
    panel.innerHTML =
      '<div class="mdmark-diff-summary" role="status"></div><div class="mdmark-diff-result"></div>';
    const summary = panel.querySelector<HTMLElement>(".mdmark-diff-summary");
    const result = panel.querySelector<HTMLElement>(".mdmark-diff-result");
    if (!summary || !result) {
      throw new Error("差分の場所が描かれていない");
    }
    return {
      revisions,
      selected: () => [previous.id, newest.id],
      summary,
      result,
    };
  };

  /** 開く: 本文を隠し、取り出し元からリビジョンの一覧を受けて選ぶ欄と差分を出す */
  const open = async (): Promise<void> => {
    openGeneration += 1;
    selectGeneration += 1;
    const current = openGeneration;
    hidden = [...root.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child !== title &&
        child !== bar &&
        child !== panel,
    );
    for (const element of [...hidden, ...hideWith]) {
      element.setAttribute(DIFF_HIDDEN_ATTRIBUTE, "");
    }
    panel.hidden = false;
    panel.replaceChildren();
    toggle.setAttribute("aria-expanded", "true");
    loadingTimer = setTimeout(() => {
      panel.innerHTML = renderDiffMessage({ kind: "loading" });
    }, LOADING_DELAY_MS);
    spinnerTimer = setTimeout(() => {
      panel.innerHTML = renderDiffMessage({ kind: "loading", spinner: true });
    }, SPINNER_DELAY_MS);
    let revisions: DiffRevision[];
    try {
      revisions = checkRevisions(await source.revisions(docId));
    } catch (error) {
      if (openGeneration !== current) {
        return;
      }
      clearTimers();
      console.error(
        "[mdmark] 差分のリビジョンの一覧を取り出せません: revisions",
        docId,
        error,
      );
      panel.innerHTML = renderNotice({ name: docId, source: "diff-revisions" });
      return;
    }
    if (openGeneration !== current) {
      return;
    }
    clearTimers();
    if (revisions.length < 2) {
      panel.innerHTML = renderDiffMessage({ kind: "single" });
      return;
    }
    const view = controls ? placePicker(revisions) : placeLatest(revisions);
    await refresh(view);
  };

  /** 閉じる: 世代を進めて待ちを捨て、ミニマップを削除し、場所を空にして隠し、隠した本文を戻す */
  const close = (): void => {
    openGeneration += 1;
    selectGeneration += 1;
    clearTimers();
    clearMinimap();
    panel.replaceChildren();
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    showHidden();
  };

  /** 埋め込んだ HTML の「ソース」「プレビュー」のボタンを押したとき、押した見方の中身だけを出す */
  const switchView = (event: Event): void => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("[data-view]")
        : null;
    const range = button?.closest<HTMLElement>(".mdmark-diff-html");
    if (!button || !range) {
      return;
    }
    for (const other of range.querySelectorAll<HTMLElement>("[data-view]")) {
      other.setAttribute("aria-pressed", String(other === button));
    }
    for (const pane of range.querySelectorAll<HTMLElement>("[data-pane]")) {
      pane.hidden = pane.dataset["pane"] !== button.dataset["view"];
    }
  };

  toggle.addEventListener("click", () => {
    if (panel.hidden) {
      void open();
    } else {
      close();
    }
  });
  panel.addEventListener("click", switchView);
  if (openAtStart) {
    void open();
  }

  return () => {
    if (!panel.hidden) {
      close();
    }
    openGeneration += 1;
    selectGeneration += 1;
    bar.remove();
    panel.remove();
  };
};
