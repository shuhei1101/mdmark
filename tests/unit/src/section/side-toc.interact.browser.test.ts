import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import indexCss from "../../../../src/index.css?inline";
import type { SideTocState } from "../../../../src/section/side-toc.interact.ts";
import { wrapHtml } from "../../helpers/charts.ts";
import { restoreClipboard, stubClipboard } from "../../helpers/clipboard.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { INTERACTION_SETTINGS } from "../../helpers/interact.ts";

/** 右側の目次の操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSideToc = () =>
  import("../../../../src/section/side-toc.interact.ts");

/** セクションの操作を読み込む */
const loadSections = () =>
  import("../../../../src/section/section.interact.ts");

/** 差分のブロックの部品を読み込む */
const loadDiffBlocks = () => import("../../../../src/diff/diff-blocks.part.ts");

/** 記法の操作をまとめて付ける処理を読み込む */
const loadInteractions = () => import("../../../../src/interact.ts");

const detachers: Array<() => void> = [];

/** 削除する関数を記録する（後始末で付けた順の逆に削除する） */
const track = (detach: () => void): void => {
  detachers.push(detach);
};

/** 付けたときの右側の目次の状態を作る */
const createState = (overrides: Partial<SideTocState> = {}): SideTocState => {
  return { open: false, pinned: false, ...overrides };
};

/** 本文の高さを稼ぐ段落を並べた Markdown を返却する（見出しを画面の上端へスクロールできるようにする） */
const filler = (count = 30): string => {
  return Array.from(
    { length: count },
    (...[, index]) => `段落 ${String(index + 1)}\n`,
  ).join("\n");
};

/** 右側の目次の中で `aria-current` を持つ項目の `href` を返却する */
const currentHrefs = (aside: HTMLElement): string[] => {
  return [...aside.querySelectorAll('a[aria-current="location"]')].map(
    (link) => link.getAttribute("href") ?? "",
  );
};

/** 右端の線が `data-current` を持つかを、上から順に返却する */
const currentBars = (aside: HTMLElement): boolean[] => {
  return [...aside.querySelectorAll(".mdmark-side-toc-bar")].map((bar) =>
    bar.hasAttribute("data-current"),
  );
};

/** 右側の目次の中の要素を返却する（無ければ例外） */
const find = <T extends HTMLElement>({
  aside,
  selector,
  type,
}: {
  aside: HTMLElement;
  selector: string;
  /** 参照する要素の種類（\`instanceof\` で確認する） */
  type: abstract new () => T;
}): T => {
  const element = aside.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error(`要素が無い: ${selector}`);
  }
  return element;
};

/** 本文の中の要素を返却する（無ければ例外） */
const queryContent = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): HTMLElement => {
  const element = root.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`要素が無い: ${selector}`);
  }
  return element;
};

/** セクションの ID の開閉のボタンの `aria-expanded` を、指定した順に返却する */
const expandedStates = ({
  root,
  ids,
}: {
  root: HTMLElement;
  ids: string[];
}): string[] => {
  return ids.map(
    (id) =>
      root
        .querySelector(`[aria-controls="section-${id}"]`)
        ?.getAttribute("aria-expanded") ?? "",
  );
};

afterEach(() => {
  vi.restoreAllMocks();
  for (const detach of detachers.splice(0).reverse()) {
    detach();
  }
  removeRoots();
  window.scrollTo(0, 0);
  history.replaceState(null, "", location.pathname);
});

// h1〜h3 を文書の順に集め、h4 と埋め込んだ HTML の中の見出しを除く（正常系）
test("test_collect_side_toc_headings", async () => {
  // 準備
  const { collectSideTocHeadings } = await loadSideToc();
  const { attachSections } = await loadSections();
  const { root } = createRoot(
    [
      "# 手引き",
      "",
      "## 導入",
      "",
      "### 注意",
      "",
      "#### 細目",
      "",
      wrapHtml({ html: '<h2 id="embedded">埋め込み</h2>' }),
    ].join("\n"),
  );
  track(attachSections({ root, sections: true, rowDetails: true }));
  // 実行
  const headings = collectSideTocHeadings(root);
  // 検証
  expect(headings).toEqual([
    { level: 1, id: "手引き", text: "手引き" },
    { level: 2, id: "導入", text: "導入" },
    { level: 3, id: "注意", text: "注意" },
  ]);
});

// 線より上にある最後の見出しを選ぶ（正常系）
test("test_pick_current_heading", async () => {
  // 準備
  const { pickCurrentHeading } = await loadSideToc();
  // 実行
  const id = pickCurrentHeading({
    headings: [
      { id: "a", top: -300 },
      { id: "b", top: 100 },
      { id: "c", top: 400 },
    ],
    line: 200,
    viewportHeight: 800,
  });
  // 検証
  expect(id).toBe("b");
});

// 線より上に見出しが無ければ画面の中の最初の見出しを選ぶ（正常系）
test("test_pick_current_heading_when_below_line", async () => {
  // 準備
  const { pickCurrentHeading } = await loadSideToc();
  // 実行
  const id = pickCurrentHeading({
    headings: [
      { id: "a", top: 300 },
      { id: "b", top: 600 },
    ],
    line: 200,
    viewportHeight: 800,
  });
  // 検証
  expect(id).toBe("a");
});

// 線より上にも画面の中にも見出しが無ければ選ばない（正常系）
test("test_pick_current_heading_when_none", async () => {
  // 準備
  const { pickCurrentHeading } = await loadSideToc();
  // 実行
  const id = pickCurrentHeading({
    headings: [{ id: "a", top: 900 }],
    line: 200,
    viewportHeight: 800,
  });
  // 検証
  expect(id).toBeUndefined();
});

// 本文を列に包み、見出しを入れ子にした右側の目次を配置する（正常系）
test("test_attach_side_toc", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot("# 手引き\n\n## 導入\n\n### 注意\n");
  // 実行
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  // 検証
  expect(root.children).toHaveLength(2);
  expect(root.children[0]?.matches("div.mdmark-content")).toBe(true);
  expect(root.children[1]?.matches("aside.mdmark-side-toc")).toBe(true);
  expect(result.content).toBe(root.children[0]);
  expect(result.aside).toBe(root.children[1]);
  const hrefs = [...root.querySelectorAll(".mdmark-side-toc-list a")].map(
    (link) => link.getAttribute("href"),
  );
  expect(hrefs).toEqual(["#手引き", "#導入", "#注意"]);
  expect(result.aside?.getAttribute("data-mode")).toBe("hover");
});

// 見出しが無ければ何も配置しない（正常系）
test("test_attach_side_toc_when_no_headings", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot("段落だけ\n");
  const before = root.innerHTML;
  // 実行
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  // 検証
  expect(result.content).toBe(root);
  expect(result.aside).toBeUndefined();
  expect(root.innerHTML).toBe(before);
});

// 目次を出すボタン・ピン止め・Esc で状態を切り替えて記録する（正常系）
test("test_attach_side_toc_when_toggled", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot("# 手引き\n\n## 導入\n");
  const state = createState();
  const result = attachSideToc({
    el: root,
    mode: "fixed",
    sections: true,
    state,
  });
  track(result.detach);
  const aside = result.aside as HTMLElement;
  const toggle = find({
    type: HTMLButtonElement,
    aside,
    selector: ".mdmark-side-toc-toggle",
  });
  const pin = find({
    type: HTMLButtonElement,
    aside,
    selector: ".mdmark-side-toc-pin",
  });
  const panel = find({
    type: HTMLElement,
    aside,
    selector: ".mdmark-side-toc-panel",
  });
  // 実行・検証
  toggle.click();
  expect(aside.hasAttribute("data-open")).toBe(true);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  pin.click();
  expect(aside.hasAttribute("data-pinned")).toBe(true);
  expect(pin.getAttribute("aria-pressed")).toBe("true");
  panel.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  expect(aside.hasAttribute("data-open")).toBe(false);
  expect(document.activeElement).toBe(toggle);
  expect(state).toEqual({ open: false, pinned: true });
});

// 保った状態でもう一度付けると同じ出し方で出す（正常系）
test("test_attach_side_toc_when_state_kept", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot("# 手引き\n\n## 導入\n");
  // 実行
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState({ open: true, pinned: true }),
  });
  track(result.detach);
  // 検証
  expect(result.aside?.hasAttribute("data-open")).toBe(true);
  expect(result.aside?.hasAttribute("data-pinned")).toBe(true);
});

// 閉じたセクションの中の見出しの項目を押すとセクションを開いて移る（正常系）
test("test_attach_side_toc_when_link_into_closed_section", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { attachSections } = await loadSections();
  const { root } = createRoot(
    '## 導入\n\n<!-- section: {"open": false} -->\n\n### 注意\n\n本文\n',
  );
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  track(
    attachSections({
      root: result.content,
      sections: true,
      rowDetails: true,
    }),
  );
  const scrollIntoView = vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => {});
  const link = find({
    type: HTMLAnchorElement,
    aside: result.aside as HTMLElement,
    selector: 'a[href="#注意"]',
  });
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  // 実行
  link.dispatchEvent(click);
  // 検証
  const body = queryContent({ root, selector: '[id="section-導入"]' });
  expect(body.hasAttribute("hidden")).toBe(false);
  expect(scrollIntoView.mock.contexts).toContain(
    queryContent({ root, selector: '[id="注意"]' }),
  );
  expect(click.defaultPrevented).toBe(false);
});

// 項目の href を書き換えても、data-heading-id の見出しへセクションを開いて移る（正常系）
test("test_attach_side_toc_when_href_rewritten", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { attachSections } = await loadSections();
  const { root } = createRoot(
    '## 導入\n\n<!-- section: {"open": false} -->\n\n### 注意\n\n本文\n',
  );
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  track(
    attachSections({
      root: result.content,
      sections: true,
      rowDetails: true,
    }),
  );
  const scrollIntoView = vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => {});
  const link = find({
    type: HTMLAnchorElement,
    aside: result.aside as HTMLElement,
    selector: 'a[data-heading-id="注意"]',
  });
  link.setAttribute("href", "#/a.md#注意");
  // 実行
  link.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true }),
  );
  // 検証
  expect(
    queryContent({ root, selector: '[id="section-導入"]' }).hasAttribute(
      "hidden",
    ),
  ).toBe(false);
  expect(scrollIntoView.mock.contexts).toContain(
    queryContent({ root, selector: '[id="注意"]' }),
  );
});

// すべて折りたたみ・すべて展開でセクションをまとめて開閉する（正常系）
test("test_attach_side_toc_when_fold_all", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { attachSections } = await loadSections();
  const { root } = createRoot(
    "# 手引き\n\n## 導入\n\n導入の段落\n\n### 前提\n\n前提の段落\n",
  );
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  track(
    attachSections({
      root: result.content,
      sections: true,
      rowDetails: true,
    }),
  );
  const aside = result.aside as HTMLElement;
  const ids = ["手引き", "導入", "前提"];
  // 実行・検証
  find({
    type: HTMLButtonElement,
    aside,
    selector: '[data-fold-all="close"]',
  }).click();
  expect(expandedStates({ root, ids })).toEqual(["true", "false", "false"]);
  find({
    type: HTMLButtonElement,
    aside,
    selector: '[data-fold-all="open"]',
  }).click();
  expect(expandedStates({ root, ids })).toEqual(["true", "true", "true"]);
});

// セクションの開閉がオフならすべて展開・すべて折りたたむを配置しない（正常系）
test("test_attach_side_toc_when_sections_off", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot("# 手引き\n\n## 導入\n");
  // 実行
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: false,
    state: createState(),
  });
  track(result.detach);
  // 検証
  expect(result.aside?.querySelector("[data-fold-all]")).toBeNull();
});

// スクロールすると今いるセクションの項目を付け替える（正常系）
test("test_attach_side_toc_when_scrolled", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot(
    ["一つ目", "二つ目", "三つ目"]
      .map((title) => `## ${title}\n\n${filler()}`)
      .join("\n"),
  );
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  const aside = result.aside as HTMLElement;
  // 実行
  queryContent({ root, selector: '[id="二つ目"]' }).scrollIntoView();
  // 検証
  await vi.waitFor(() => {
    expect(currentHrefs(aside)).toEqual(["#二つ目"]);
  });
  expect(currentBars(aside)).toEqual([false, true, false]);
});

// 削除すると包む前の子の並びへ戻す（正常系）
test("test_attach_side_toc_when_detached", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot("# 手引き\n\n## 導入\n");
  const before = [...root.children];
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  // 実行
  result.detach();
  // 検証
  expect([...root.children]).toEqual(before);
  expect(root.querySelector("aside")).toBeNull();
});

// 選ばれていないタブの中の見出しを今いるセクションに数えない（正常系）
test("test_attach_side_toc_when_heading_in_unselected_tab", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { attachInteractions } = await loadInteractions();
  const { root, features } = createRoot(
    [
      "# 手引き",
      "",
      filler(),
      "<!-- tabs -->",
      "",
      "## macOS",
      "",
      "### macOS の手順",
      "",
      filler(),
      "## Windows",
      "",
      "### Windows の手順",
      "",
      filler(),
      "<!-- /tabs -->",
      "",
    ].join("\n"),
  );
  track(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  const aside = result.aside as HTMLElement;
  const macos = queryContent({ root, selector: 'h3[id^="macos"]' });
  // 実行
  macos.scrollIntoView();
  // 検証
  await vi.waitFor(() => {
    expect(currentHrefs(aside)).toEqual([`#${macos.id}`]);
  });
});

// すべて折りたたむと、閉じたセクションに入った見出しから今いるセクションをもう一度決める（正常系）
test("test_attach_side_toc_when_fold_all_moves_current", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const { attachSections } = await loadSections();
  const { root } = createRoot(
    [
      "# 手引き",
      "",
      filler(),
      "## 導入",
      "",
      filler(),
      "### 前提",
      "",
      filler(),
    ].join("\n"),
  );
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  track(
    attachSections({
      root: result.content,
      sections: true,
      rowDetails: true,
    }),
  );
  const aside = result.aside as HTMLElement;
  queryContent({ root, selector: '[id="前提"]' }).scrollIntoView();
  await vi.waitFor(() => {
    expect(currentHrefs(aside)).toEqual(["#前提"]);
  });
  // 実行
  find({
    type: HTMLButtonElement,
    aside,
    selector: '[data-fold-all="close"]',
  }).click();
  // 検証
  await vi.waitFor(() => {
    const hrefs = currentHrefs(aside);
    expect(hrefs).toHaveLength(1);
    expect(["#手引き", "#導入"]).toContain(hrefs[0]);
  });
});

/** ルートの文字の大きさ（px）。`--mdmark-space` などの rem を px にする */
const rootFontSize = (): number => {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
};

/** 見出しが 3 つの、画面より長い本文の Markdown を返却する */
const longDocument = (): string => {
  return ["一つ目", "二つ目", "三つ目"]
    .map((title) => `## ${title}\n\n${filler()}`)
    .join("\n");
};

/** aside に入れた CSS 変数の値を返却する */
const panelVariable = ({
  aside,
  name,
}: {
  aside: HTMLElement;
  name: string;
}): string => {
  return aside.style.getPropertyValue(name);
};

// hover で開く目次の枠の位置を、見えている枠の上端と右端の線から決める（正常系）
test("test_attach_side_toc_when_hover_panel_placed", async () => {
  // 準備
  addStyles();
  const { attachSideToc } = await loadSideToc();
  const box = document.createElement("div");
  box.style.cssText =
    "position: fixed; top: 100px; left: 0; width: calc(100% - 40px); height: 400px; overflow-y: auto;";
  document.body.append(box);
  track(() => {
    box.remove();
  });
  const { root } = createRoot(longDocument());
  box.append(root);
  // aside の右端に依らないことを確認するため、描く先の要素をスクロールする要素より狭くして左に配置する
  root.style.width = "50%";
  root.style.setProperty("--mdmark-sticky-top", "8px");
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  const aside = result.aside as HTMLElement;
  const space =
    Number.parseFloat(
      getComputedStyle(root).getPropertyValue("--mdmark-space"),
    ) * rootFontSize();
  const expectedTop = `${String(100 + 8 + space)}px`;
  // スクロールする要素の右端（スクロールバーを除き、画面からはみ出す分は画面の端）から 1rem
  const { clientWidth } = document.documentElement;
  const boxRect = box.getBoundingClientRect();
  const boxRight = Math.min(
    boxRect.left + box.clientLeft + box.clientWidth,
    clientWidth,
  );
  const expectedEnd = () =>
    `${String(clientWidth - boxRight + rootFontSize())}px`;
  // 実行・検証: 付けた直後
  expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-top" })).toBe(
    expectedTop,
  );
  expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-end" })).toBe(
    expectedEnd(),
  );
  // 実行・検証: 要素を下へスクロールした後
  box.scrollTop = 300;
  box.dispatchEvent(new Event("scroll"));
  await vi.waitFor(() => {
    expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-top" })).toBe(
      expectedTop,
    );
  });
  // 実行・検証: 削除した後は、要素を動かしても値をもう一度決めない
  result.detach();
  box.style.top = "50px";
  window.dispatchEvent(new Event("resize"));
  box.dispatchEvent(new Event("scroll"));
  expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-top" })).toBe(
    expectedTop,
  );
});

// ピン止めしても枠の右端を変えず、本文の列を枠の左へ空ける（正常系）
test("test_attach_side_toc_when_pinned_keeps_end", async () => {
  // 準備
  addStyles();
  await page.viewport(1200, 800);
  const { attachSideToc } = await loadSideToc();
  for (const width of ["100%", "800px"]) {
    const { root } = createRoot(longDocument());
    root.style.width = width;
    root.style.margin = "0 auto";
    const result = attachSideToc({
      el: root,
      mode: "hover",
      sections: true,
      state: createState(),
    });
    track(result.detach);
    const aside = result.aside as HTMLElement;
    const panel = aside.querySelector<HTMLElement>(".mdmark-side-toc-panel");
    const pin = aside.querySelector<HTMLButtonElement>(".mdmark-side-toc-pin");
    const content = root.querySelector<HTMLElement>(".mdmark-content");
    if (!panel || !pin || !content) {
      throw new Error("目次の枠・ピン止めのボタン・本文の列が無い");
    }
    await vi.waitFor(() => {
      expect(
        panelVariable({ aside, name: "--mdmark-side-toc-panel-end" }),
      ).not.toBe("");
    });
    const before = panel.getBoundingClientRect().right;
    // 実行
    pin.click();
    // 検証
    await vi.waitFor(() => {
      expect(
        Math.abs(panel.getBoundingClientRect().right - before),
      ).toBeLessThanOrEqual(1);
      expect(content.getBoundingClientRect().right).toBeLessThanOrEqual(
        panel.getBoundingClientRect().left,
      );
      expect(
        panelVariable({ aside, name: "--mdmark-side-toc-pinned-space" }),
      ).not.toBe("");
    });
    // 実行: ピン止めを解く
    pin.click();
    // 検証
    await vi.waitFor(() => {
      expect(
        panelVariable({ aside, name: "--mdmark-side-toc-pinned-space" }),
      ).toBe("");
    });
    root.remove();
  }
});

// hover で開く目次の枠に、右端の線の上端から線 3 本分まで届く高さの下限を入れる（正常系）
test("test_attach_side_toc_when_hover_panel_reaches_rail", async () => {
  // 準備
  addStyles();
  const { attachSideToc } = await loadSideToc();
  const spacer = document.createElement("div");
  spacer.style.height = "200px";
  document.body.prepend(spacer);
  track(() => {
    spacer.remove();
  });
  const { root } = createRoot(longDocument());
  // 広い幅（48rem 以上）にして、右端の線を出す（テストの画面の既定の幅は狭い幅の帯になる）
  root.style.width = "1000px";
  // 文書の後ろの余白: 描いた文書が画面の上へ抜けるまでスクロールできるようにする
  const after = document.createElement("div");
  after.style.height = "3000px";
  document.body.append(after);
  track(() => {
    after.remove();
  });
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  const aside = result.aside as HTMLElement;
  const rail = find({
    type: HTMLElement,
    aside,
    selector: ".mdmark-side-toc-rail",
  });
  const top = Number.parseFloat(
    panelVariable({ aside, name: "--mdmark-side-toc-panel-top" }),
  );
  // 検証: 文書の先頭では、右端の線の上端から 2rem の位置まで届く高さ
  expect(rail.getBoundingClientRect().height).toBeGreaterThan(0);
  expect(
    panelVariable({ aside, name: "--mdmark-side-toc-panel-min-height" }),
  ).toBe(
    `${String(rail.getBoundingClientRect().top + 2 * rootFontSize() - top)}px`,
  );
  // 実行: 文書の末尾までスクロールする
  window.scrollTo(0, document.documentElement.scrollHeight);
  // 検証: 右端の線の上端が枠の上端に留まるため、線から 2rem の位置まで届く高さ
  await vi.waitFor(() => {
    expect(
      panelVariable({ aside, name: "--mdmark-side-toc-panel-min-height" }),
    ).toBe(`${String(2 * rootFontSize())}px`);
  });
});

// 右端の線の位置と高さを、aside の上端・見えている枠の上端と下端から決める（正常系）
test("test_attach_side_toc_when_hover_rail_placed", async () => {
  // 準備
  addStyles();
  const { attachSideToc } = await loadSideToc();
  const box = document.createElement("div");
  box.style.cssText =
    "position: fixed; top: 100px; left: 0; width: 1000px; height: 400px; overflow-y: auto;";
  document.body.append(box);
  track(() => {
    box.remove();
  });
  const before = document.createElement("div");
  before.style.height = "200px";
  const after = document.createElement("div");
  after.style.height = "450px";
  const { root } = createRoot(longDocument());
  box.append(before, root, after);
  root.style.setProperty("--mdmark-sticky-top", "8px");
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  track(result.detach);
  const aside = result.aside as HTMLElement;
  const rail = find({
    type: HTMLElement,
    aside,
    selector: ".mdmark-side-toc-rail",
  });
  const space =
    Number.parseFloat(
      getComputedStyle(root).getPropertyValue("--mdmark-space"),
    ) * rootFontSize();
  const fixedTop = 100 + 8 + space;
  // 検証: スクロールの前は aside の上端
  expect(panelVariable({ aside, name: "--mdmark-side-toc-rail-top" })).toBe(
    `${String(aside.getBoundingClientRect().top)}px`,
  );
  expect(
    Number.parseFloat(
      panelVariable({ aside, name: "--mdmark-side-toc-rail-top" }),
    ),
  ).toBeGreaterThan(
    Number.parseFloat(
      panelVariable({ aside, name: "--mdmark-side-toc-panel-top" }),
    ),
  );
  // 実行: 描く先の要素の下端が見えている枠の下端より 50px 下にある位置（文書の末尾の手前）までスクロールする
  box.scrollTop += root.getBoundingClientRect().bottom - (100 + 400) - 50;
  box.dispatchEvent(new Event("scroll"));
  // 検証
  await vi.waitFor(() => {
    expect(panelVariable({ aside, name: "--mdmark-side-toc-rail-top" })).toBe(
      `${String(fixedTop)}px`,
    );
  });
  expect(panelVariable({ aside, name: "--mdmark-side-toc-rail-height" })).toBe(
    `${String(100 + 400 - fixedTop - space)}px`,
  );
  expect(aside.hasAttribute("data-rail-outside")).toBe(false);
  expect(rail.getBoundingClientRect().top).toBeCloseTo(fixedTop, 0);
  // 実行: 描く先の要素の下の要素まで（要素の末尾まで）スクロールする
  box.scrollTop = box.scrollHeight;
  box.dispatchEvent(new Event("scroll"));
  // 検証: 描く先の要素の下端が線の上端より上にあるため、線を出さない
  await vi.waitFor(() => {
    expect(
      panelVariable({ aside, name: "--mdmark-side-toc-rail-height" }),
    ).toBe("0px");
  });
  expect(aside.hasAttribute("data-rail-outside")).toBe(true);
  expect(getComputedStyle(rail).display).toBe("none");
});

// 差分のミニマップの帯が出たときと消えたときに、スクロールせずに右端の位置をもう一度決める（正常系）
test("test_attach_side_toc_when_hover_edge_avoids_minimap", async () => {
  // 準備
  addStyles();
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot(longDocument());
  root.style.width = "600px";
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  const aside = result.aside as HTMLElement;
  const minimap = document.createElement("div");
  minimap.className = "mdmark-diff-minimap";
  minimap.style.cssText =
    "position: fixed; top: 0; right: 0; bottom: 0; width: 14px;";
  // 描いた直後のレイアウトで出る scroll を数えないよう、次の描画を待ってから受け取る
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const scroll = vi.fn();
  const resize = vi.fn();
  window.addEventListener("scroll", scroll);
  window.addEventListener("resize", resize);
  track(() => {
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("resize", resize);
  });
  // 実行・検証: 帯を追加した後は、帯の左端から 8px 左（画面の幅が小数のとき、`clientWidth` の丸めの差が出ないよう帯の左端から決める）
  document.body.append(minimap);
  track(() => {
    minimap.remove();
  });
  await vi.waitFor(() => {
    const { left } = minimap.getBoundingClientRect();
    expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-end" })).toBe(
      `${String(document.documentElement.clientWidth - (left - 8))}px`,
    );
  });
  // 実行・検証: 帯を削除した後は、画面の右端（スクロールバーを除く）から 1rem
  minimap.remove();
  await vi.waitFor(() => {
    expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-end" })).toBe(
      `${String(rootFontSize())}px`,
    );
  });
  expect(scroll).not.toHaveBeenCalled();
  expect(resize).not.toHaveBeenCalled();
  // 実行・検証: 削除した後は、帯を追加しても値をもう一度決めない
  const before = panelVariable({ aside, name: "--mdmark-side-toc-panel-end" });
  result.detach();
  document.body.append(minimap);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-end" })).toBe(
    before,
  );
});

// 画面の右端より右へはみ出すスクロールする要素では、画面の端から右端の位置を決める（正常系）
test("test_attach_side_toc_when_hover_edge_clamped", async () => {
  // 準備
  addStyles();
  const { attachSideToc } = await loadSideToc();
  const box = document.createElement("div");
  box.style.cssText =
    "position: fixed; top: 0; left: 0; width: calc(100% + 100px); height: 400px; overflow-y: auto;";
  document.body.append(box);
  track(() => {
    box.remove();
  });
  const { root } = createRoot(longDocument());
  box.append(root);
  // 実行
  const result = attachSideToc({
    el: root,
    mode: "hover",
    sections: true,
    state: createState(),
  });
  // 検証
  const aside = result.aside as HTMLElement;
  expect(panelVariable({ aside, name: "--mdmark-side-toc-panel-end" })).toBe(
    `${String(rootFontSize())}px`,
  );
});

/** 段落の HTML */
const paragraph = (text: string): string => {
  return `<p>${text}</p>`;
};

/** 見出しの HTML（`id` を持つ） */
const heading = ({
  level,
  text,
}: {
  level: 1 | 2 | 3;
  text: string;
}): string => {
  return `<h${String(level)} id="${text}">${text}</h${String(level)}>`;
};

/** `renderDiffBlock` で包んだブロックの HTML */
const diffBlock = async ({
  kind,
  html,
}: {
  kind: "add" | "del";
  html: string;
}): Promise<string> => {
  const { renderDiffBlock } = await loadDiffBlocks();
  return renderDiffBlock({ kind, unit: "block", html });
};

// 色分けしたブロックを持つセクションと、その祖先の見出しを集める（正常系）
test("test_find_changed_headings", async () => {
  // 準備
  const { findChangedHeadings } = await loadSideToc();
  const root = createRootFromHtml(
    [
      heading({ level: 1, text: "文書" }),
      heading({ level: 2, text: "A" }),
      paragraph("変えていない段落"),
      heading({ level: 2, text: "B" }),
      await diffBlock({ kind: "add", html: paragraph("書き換えた段落") }),
      heading({ level: 3, text: "B1" }),
      paragraph("変えていない段落"),
    ].join(""),
  );
  // 実行
  const changed = findChangedHeadings(root);
  // 検証
  expect([...changed].sort()).toEqual(["B", "文書"].sort());
});

// 見出しごと削除したセクションは祖先にだけ付け、前のセクションに付けない（正常系）
test("test_find_changed_headings_when_section_deleted", async () => {
  // 準備
  const { findChangedHeadings } = await loadSideToc();
  const root = createRootFromHtml(
    [
      heading({ level: 1, text: "文書" }),
      heading({ level: 2, text: "A" }),
      heading({ level: 3, text: "A1" }),
      paragraph("変えていない段落"),
      await diffBlock({ kind: "del", html: heading({ level: 2, text: "E" }) }),
      await diffBlock({ kind: "del", html: paragraph("削除した段落") }),
      heading({ level: 2, text: "C" }),
      paragraph("変えていない段落"),
    ].join(""),
  );
  // 実行
  const changed = findChangedHeadings(root);
  // 検証
  expect([...changed]).toEqual(["文書"]);
});

// 見出しの文字を書き換えたときは新しい見出しに付ける（正常系）
test("test_find_changed_headings_when_heading_rewritten", async () => {
  // 準備
  const { findChangedHeadings } = await loadSideToc();
  const root = createRootFromHtml(
    [
      heading({ level: 1, text: "文書" }),
      await diffBlock({
        kind: "del",
        html: heading({ level: 2, text: "古い名前" }),
      }),
      await diffBlock({
        kind: "add",
        html: heading({ level: 2, text: "新しい名前" }),
      }),
    ].join(""),
  );
  // 実行
  const changed = findChangedHeadings(root);
  // 検証
  expect([...changed].sort()).toEqual(["文書", "新しい名前"].sort());
});

// 埋め込んだ HTML の中の見出しを数えず、前にある見出しのセクションに付ける（正常系）
test("test_find_changed_headings_when_embedded_html", async () => {
  // 準備
  const { findChangedHeadings } = await loadSideToc();
  const root = createRootFromHtml(
    [
      heading({ level: 1, text: "文書" }),
      heading({ level: 2, text: "A" }),
      paragraph("変えていない段落"),
      heading({ level: 2, text: "B" }),
      await diffBlock({
        kind: "add",
        html: '<div class="mdmark-html"><h2 id="embedded">埋め込み</h2></div>',
      }),
    ].join(""),
  );
  // 実行
  const changed = findChangedHeadings(root);
  // 検証
  expect([...changed].sort()).toEqual(["B", "文書"].sort());
});

// 色分けしたブロックが無ければ何も集めない（正常系）
test("test_find_changed_headings_when_no_diff", async () => {
  // 準備
  const { findChangedHeadings } = await loadSideToc();
  const root = createRootFromHtml(
    [
      heading({ level: 1, text: "文書" }),
      heading({ level: 2, text: "A" }),
      paragraph("段落"),
    ].join(""),
  );
  // 実行
  const changed = findChangedHeadings(root);
  // 検証
  expect(changed.size).toBe(0);
});

// 色分けしたブロックを持つセクションの見出しに changed を付ける（正常系）
test("test_collect_side_toc_headings_when_changed", async () => {
  // 準備
  const { collectSideTocHeadings } = await loadSideToc();
  const root = createRootFromHtml(
    [
      heading({ level: 1, text: "手引き" }),
      heading({ level: 2, text: "導入" }),
      paragraph("変えていない段落"),
      heading({ level: 2, text: "使用方法" }),
      await diffBlock({ kind: "add", html: paragraph("追加した段落") }),
    ].join(""),
  );
  // 実行
  const headings = collectSideTocHeadings(root);
  // 検証
  expect(headings).toEqual([
    { level: 1, id: "手引き", text: "手引き", changed: true },
    { level: 2, id: "導入", text: "導入" },
    { level: 2, id: "使用方法", text: "使用方法", changed: true },
  ]);
});

/** 目次のマーカーを持つ文書 */
const MARKDOWN_DOCUMENT = "# 手引き\n\n<!-- toc -->\n\n## 導入\n\n本文。\n";

/** 変換する関数が返却する純粋な Markdown（変換そのものは `toPureMarkdown` の単体テストで確かめる） */
const CONVERTED = "# 手引き\n\n- [導入](#導入)\n\n## 導入\n\n本文。\n";

/** Markdown のボタンを出して右側の目次を付ける。変換する関数は CONVERTED を返却する */
const attachWithMarkdownButtons = async (markdown: string) => {
  const { attachSideToc } = await loadSideToc();
  const { root } = createRoot(markdown);
  const pureMarkdown = vi.fn(() =>
    Promise.resolve({
      markdown: CONVERTED,
      warnings: [],
    }),
  );
  const result = attachSideToc({
    el: root,
    mode: "fixed",
    sections: true,
    markdownButtons: true,
    pureMarkdown,
    state: createState({ open: true }),
  });
  track(result.detach);
  if (!result.aside) {
    throw new Error("右側の目次が無い");
  }
  return { root, aside: result.aside, pureMarkdown };
};

// 変換した Markdown をクリップボードへ書き込み、アイコンと読み上げの文を戻す（正常系）
test("test_attach_side_toc_when_markdown_copied", async () => {
  // 準備
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { aside } = await attachWithMarkdownButtons(MARKDOWN_DOCUMENT);
  const button = find({
    type: HTMLButtonElement,
    aside,
    selector: 'button[data-markdown="copy"]',
  });
  const status = find({
    type: HTMLElement,
    aside,
    selector: '.mdmark-side-toc-markdown [role="status"]',
  });
  const idleIcon = button.innerHTML;
  try {
    // 実行
    button.click();
    await vi.advanceTimersByTimeAsync(0);
    // 検証: 書き込んだ文字列とコピーした後のアイコン・読み上げの文
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(CONVERTED);
    expect(button.innerHTML).not.toBe(idleIcon);
    expect(status.textContent).toBe("Markdown をコピーしました");
    expect(aside.querySelector(".mdmark-copy-panel")).toBeNull();
    // 実行・検証: 2 秒たつと戻る
    await vi.advanceTimersByTimeAsync(2000);
    expect(button.innerHTML).toBe(idleIcon);
    expect(status.textContent).toBe("");
  } finally {
    vi.useRealTimers();
    restoreClipboard();
  }
});

// 書き込めないときは理由つきのパネルを出し、閉じると戻す（異常系）
test("test_attach_side_toc_when_markdown_clipboard_denied", async () => {
  // 準備
  stubClipboard(() =>
    Promise.reject(new DOMException("denied", "NotAllowedError")),
  );
  const { aside } = await attachWithMarkdownButtons(MARKDOWN_DOCUMENT);
  const button = find({
    type: HTMLButtonElement,
    aside,
    selector: 'button[data-markdown="copy"]',
  });
  try {
    // 実行
    button.click();
    await vi.waitFor(() => {
      expect(aside.querySelector(".mdmark-copy-panel")).not.toBeNull();
    });
    // 検証
    const panel = find({
      type: HTMLElement,
      aside,
      selector: ".mdmark-copy-panel",
    });
    expect(panel.textContent).toContain("許可されていません");
    const text = find({
      type: HTMLTextAreaElement,
      aside: panel,
      selector: "textarea",
    });
    expect(text.selectionStart).toBe(0);
    expect(text.selectionEnd).toBe(text.value.length);
    expect(text.value).toBe(CONVERTED);
    // 実行・検証: 閉じるとパネルが無くなり、フォーカスがコピーのボタンへ戻る
    find({
      type: HTMLButtonElement,
      aside: panel,
      selector: ".mdmark-copy-panel-close",
    }).click();
    expect(aside.querySelector(".mdmark-copy-panel")).toBeNull();
    expect(document.activeElement).toBe(button);
  } finally {
    restoreClipboard();
  }
});

// 最初の h1 を名前にして保存させる（正常系）
test("test_attach_side_toc_when_markdown_exported", async () => {
  // 準備
  const blobs: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    if (!(blob instanceof Blob)) {
      throw new TypeError("Blob ではない");
    }
    blobs.push(blob);
    return "blob:mdmark-test";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const clicked: HTMLAnchorElement[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push(this);
  });
  const { aside } = await attachWithMarkdownButtons(
    "# 返信/の手順\n\n## 導入\n\n本文。\n",
  );
  // 実行
  find({
    type: HTMLButtonElement,
    aside,
    selector: 'button[data-markdown="export"]',
  }).click();
  await vi.waitFor(() => {
    expect(clicked).toHaveLength(1);
  });
  // 検証
  expect(clicked[0]?.download).toBe("返信_の手順.md");
  expect(blobs[0]?.type).toContain("text/markdown");
  expect(await blobs[0]?.text()).toBe(CONVERTED);
});

// 使用できない文字と空の見出し（正常系）
test("test_markdown_file_name", async () => {
  // 準備
  const { markdownFileName } = await loadSideToc();
  // 実行・検証
  expect(markdownFileName("返信/の手順")).toBe("返信_の手順.md");
  expect(markdownFileName(" 手順. ")).toBe("手順.md");
  expect(markdownFileName(undefined)).toBe("document.md");
  expect(markdownFileName("***")).toBe("___.md");
});

// 右側の目次がある間のみ、描く先の要素に出し方の属性を付ける（正常系）
test("test_attach_side_toc_when_attribute", async () => {
  // 準備
  const { attachSideToc } = await loadSideToc();
  const attributeOf = (root: HTMLElement) =>
    root.getAttribute("data-mdmark-side-toc");
  const attachMode = ({
    markdown,
    mode,
  }: {
    markdown: string;
    mode: "hover" | "fixed";
  }) => {
    const { root } = createRoot(markdown);
    const { detach } = attachSideToc({
      el: root,
      mode,
      sections: true,
      state: createState(),
    });
    const attached = attributeOf(root);
    detach();
    return { attached, detached: attributeOf(root) };
  };
  const markdown = "# 手引き\n\n## 導入\n";
  // 実行
  const hover = attachMode({ markdown, mode: "hover" });
  const fixed = attachMode({ markdown, mode: "fixed" });
  const none = attachMode({ markdown: "段落だけ\n", mode: "hover" });
  // 検証
  expect(hover).toEqual({ attached: "hover", detached: null });
  expect(fixed).toEqual({ attached: "fixed", detached: null });
  expect(none).toEqual({ attached: null, detached: null });
});

// 右側の目次の有無を :has() で判定する規則が CSS に無い（正常系）
test("test_attach_side_toc_when_css_judged_by_attribute", () => {
  // 準備
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(indexCss);
  const selectorsOf = (rules: CSSRuleList): string[] =>
    [...rules].flatMap((rule) => [
      ...(rule instanceof CSSStyleRule ? [rule.selectorText] : []),
      ...("cssRules" in rule && rule.cssRules instanceof CSSRuleList
        ? selectorsOf(rule.cssRules)
        : []),
    ]);
  // 実行
  const selectors = selectorsOf(sheet.cssRules);
  // 検証
  expect(
    selectors.filter((selector) =>
      /:has\(\s*>\s*\.mdmark-side-toc(?![\w-])/.test(selector),
    ),
  ).toEqual([]);
  expect(
    selectors.some((selector) => selector.includes("[data-mdmark-side-toc]")),
  ).toBe(true);
});
