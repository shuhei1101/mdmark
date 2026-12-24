import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { unchecked } from "../../../unchecked.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import {
  headBottomOf,
  longTableWithDetail,
  nextFrames,
} from "../../helpers/long-table.ts";
import { renderDoc } from "../../helpers/render.ts";

/** タブの操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadTabs = () => import("../../../../src/tabs/tabs.interact.ts");

const detachers: Array<() => void> = [];

/** 3 つの中身を持つタブの文書 */
const TABS_MARKDOWN = [
  "<!-- tabs -->",
  "",
  "### macOS",
  "",
  "macOS の手順",
  "",
  "### Windows",
  "",
  "Windows の手順",
  "",
  "### Linux",
  "",
  "Linux の手順",
  "",
  "<!-- /tabs -->",
  "",
].join("\n");

/** 今フォーカスのある要素にキーを押す */
const press = (key: string): void => {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true }),
  );
};

/** タブ 1 組の HTML（`group` が無ければ `data-group` を付けない） */
const tabsHtml = ({
  titles,
  group,
}: {
  titles: string[];
  group?: string;
}): string => {
  const attribute =
    group === undefined
      ? ""
      : ` data-group="${group.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`;
  const panels = titles
    .map(
      (title) =>
        `<div class="mdmark-tab-panel"><p class="mdmark-tab-title">${title}</p><p>${title} の手順</p></div>`,
    )
    .join("");
  return `<div class="mdmark-tabs"${attribute}>${panels}</div>`;
};

/** 描いた要素の中の `mdmark-tabs` のうち `index` 番目で、選んでいるタブの名前 */
const selectedTitle = ({
  root,
  index,
}: {
  root: HTMLElement;
  index: number;
}): string | undefined => {
  return root
    .querySelectorAll(".mdmark-tabs")
    [index]?.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
};

/** 描いた要素の中の `mdmark-tabs` のうち `index` 番目で、名前のタブ */
const tabOf = ({
  root,
  index,
  name,
}: {
  root: HTMLElement;
  index: number;
  name: string;
}): HTMLElement => {
  const tab = [
    ...(root
      .querySelectorAll(".mdmark-tabs")
      [index]?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []),
  ].find((candidate) => candidate.textContent === name);
  if (!tab) {
    throw new Error(`タブが無い: ${name}`);
  }
  return tab;
};

/** `window.localStorage` を読み込むと `SecurityError` を投げる状態にし、元に戻す関数を返却する */
const blockLocalStorage = (): (() => void) => {
  const original = Object.getOwnPropertyDescriptor(window, "localStorage");
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("denied", "SecurityError");
    },
  });
  return () => {
    if (original) {
      Object.defineProperty(window, "localStorage", original);
    } else {
      Reflect.deleteProperty(window, "localStorage");
    }
  };
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  localStorage.clear();
  vi.restoreAllMocks();
  history.replaceState(null, "", location.pathname);
});

// 押すと矢印キーで切り替わる（正常系）
test("test_attach_tabs", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const { root } = createRoot(TABS_MARKDOWN);
  detachers.push(attachTabs({ root }));
  const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
  const panels = [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  /** 位置のタブだけが選ばれ、フォーカスがあり、その中身だけが見えている */
  const expectSelected = (index: number): void => {
    tabs.forEach((...[tab, i]) => {
      expect(tab.getAttribute("aria-selected")).toBe(String(i === index));
    });
    expect(document.activeElement).toBe(tabs[index]);
    panels.forEach((...[panel, i]) => {
      expect(panel.hasAttribute("hidden")).toBe(i !== index);
    });
  };
  // 実行・検証
  expect(tabs).toHaveLength(3);
  defined(tabs[1]).click();
  expectSelected(1);
  press("ArrowRight");
  expectSelected(2);
  press("End");
  expectSelected(2);
  press("Home");
  expectSelected(0);
});

// 同じ組のタブを統一して残す（正常系）
test("test_attach_tabs_when_group_synced", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const first = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group: "os" }) +
      tabsHtml({ titles: ["macOS", "Linux"], group: "os" }),
  );
  const second = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group: "os" }) +
      tabsHtml({ titles: ["macOS", "Windows"] }),
  );
  detachers.push(attachTabs({ root: first }), attachTabs({ root: second }));
  // 実行
  tabOf({ root: first, index: 0, name: "Windows" }).click();
  // 検証
  expect(selectedTitle({ root: first, index: 0 })).toBe("Windows");
  expect(selectedTitle({ root: second, index: 0 })).toBe("Windows");
  expect(selectedTitle({ root: first, index: 1 })).toBe("macOS");
  expect(selectedTitle({ root: second, index: 1 })).toBe("macOS");
  expect(document.activeElement).toBe(
    tabOf({ root: first, index: 0, name: "Windows" }),
  );
  expect(localStorage.getItem("mdmark-tabs:os")).toBe("Windows");
});

// 残したタブ名のタブを選んで付ける（正常系）
test("test_attach_tabs_when_choice_saved", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  localStorage.setItem("mdmark-tabs:os", "Windows");
  localStorage.setItem("mdmark-tabs:lang", "Go");
  const root = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group: "os" }) +
      tabsHtml({ titles: ["Python", "TypeScript"], group: "lang" }),
  );
  // 実行
  detachers.push(attachTabs({ root }));
  // 検証
  expect(selectedTitle({ root, index: 0 })).toBe("Windows");
  expect(selectedTitle({ root, index: 1 })).toBe("Python");
  expect(localStorage.getItem("mdmark-tabs:os")).toBe("Windows");
  expect(localStorage.getItem("mdmark-tabs:lang")).toBe("Go");
});

// 削除したタブは統一する対象から削除される（正常系）
test("test_attach_tabs_when_detached", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const first = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group: "os" }),
  );
  const second = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group: "os" }),
  );
  const detachFirst = attachTabs({ root: first });
  detachers.push(attachTabs({ root: second }));
  detachFirst();
  // 実行
  tabOf({ root: second, index: 0, name: "Windows" }).click();
  // 検証
  expect(selectedTitle({ root: second, index: 0 })).toBe("Windows");
  expect(first.querySelector('[role="tablist"]')).toBeNull();
  expect(first.querySelector("[hidden]")).toBeNull();
  expect(localStorage.getItem("mdmark-tabs:os")).toBe("Windows");
});

// セレクタの記号を含む組の名前でも統一する（正常系）
test("test_attach_tabs_when_group_has_quote", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const group = 'a"b\\c]';
  const first = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group }),
  );
  const second = createRootFromHtml(
    tabsHtml({ titles: ["macOS", "Windows"], group }),
  );
  detachers.push(attachTabs({ root: first }), attachTabs({ root: second }));
  // 実行
  tabOf({ root: first, index: 0, name: "Windows" }).click();
  // 検証
  expect(selectedTitle({ root: first, index: 0 })).toBe("Windows");
  expect(selectedTitle({ root: second, index: 0 })).toBe("Windows");
  expect(localStorage.getItem(`mdmark-tabs:${group}`)).toBe("Windows");
});

// 残したタブ名を返却する（正常系）
test("test_load_tab_choice", async () => {
  // 準備
  const { loadTabChoice } = await loadTabs();
  localStorage.setItem("mdmark-tabs:os", "Windows");
  // 実行
  const name = loadTabChoice("os");
  // 検証
  expect(name).toBe("Windows");
});

// localStorage を取り出せなければ undefined を返却する（異常系）
test("test_load_tab_choice_when_storage_unavailable", async () => {
  // 準備
  const { loadTabChoice } = await loadTabs();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const restore = blockLocalStorage();
  try {
    // 実行
    const name = loadTabChoice("os");
    // 検証
    expect(name).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    restore();
  }
});

// タブ名を残す（正常系）
test("test_save_tab_choice", async () => {
  // 準備
  const { saveTabChoice } = await loadTabs();
  // 実行
  saveTabChoice({ group: "os", name: "Windows" });
  // 検証
  expect(localStorage.getItem("mdmark-tabs:os")).toBe("Windows");
});

// localStorage を取り出せなければ記載せずに続ける（異常系）
test("test_save_tab_choice_when_storage_unavailable", async () => {
  // 準備
  const { saveTabChoice } = await loadTabs();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const restore = blockLocalStorage();
  try {
    // 実行・検証
    expect(() => {
      saveTabChoice({ group: "os", name: "Windows" });
    }).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    restore();
  }
});

/** 見出しを 1 つ持つタブの中身の HTML */
const panelWithHeading = ({
  title,
  heading,
}: {
  title: string;
  heading?: string;
}): string => {
  const body =
    heading === undefined ? "" : `<h3 id="${heading}">${heading}</h3>`;
  return `<div class="mdmark-tab-panel"><p class="mdmark-tab-title">${title}</p><p>${title} の手順</p>${body}</div>`;
};

// URL の #ID が指す要素を含むタブを、残したタブ名より先に選ぶ（正常系）
test("test_attach_tabs_when_hash_in_tab", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  localStorage.setItem("mdmark-tabs:os", "macOS");
  const root = createRootFromHtml(
    `<div class="mdmark-tabs" data-group="os">${panelWithHeading({ title: "macOS" })}${panelWithHeading({ title: "Windows", heading: "注意" })}</div>`,
  );
  const scrolled = vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => undefined);
  history.replaceState(null, "", "#注意");
  // 実行
  detachers.push(attachTabs({ root }));
  // 検証
  expect(selectedTitle({ root, index: 0 })).toBe("Windows");
  expect(scrolled).toHaveBeenCalledTimes(1);
  expect(scrolled.mock.contexts[0]).toBe(root.querySelector("h3"));
  expect(localStorage.getItem("mdmark-tabs:os")).toBe("macOS");
});

// 入れ子のタブを外側から選ぶ（正常系）
test("test_reveal_tab_target", async () => {
  // 準備
  const { attachTabs, revealTabTarget } = await loadTabs();
  const inner = `<div class="mdmark-tabs">${panelWithHeading({ title: "新" })}${panelWithHeading({ title: "旧", heading: "注意" })}</div>`;
  const root = createRootFromHtml(
    `<div class="mdmark-tabs" data-group="os">${panelWithHeading({ title: "macOS" })}<div class="mdmark-tab-panel"><p class="mdmark-tab-title">Windows</p>${inner}</div></div>`,
  );
  detachers.push(attachTabs({ root }));
  const heading = root.querySelector("h3");
  if (!heading) {
    throw new Error("見出しが無い");
  }
  // 実行
  revealTabTarget(heading);
  // 検証
  const [outer, nested] = [...root.querySelectorAll(".mdmark-tabs")];
  const selected = (tabs: Element): string | undefined =>
    tabs.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  expect(selected(defined(outer))).toBe("Windows");
  expect(selected(defined(nested))).toBe("旧");
  expect(heading.closest("[hidden]")).toBeNull();
  expect(localStorage.getItem("mdmark-tabs:os")).toBeNull();
});

// タブの外の要素では何もしない（正常系）
test("test_reveal_tab_target_when_outside", async () => {
  // 準備
  const { attachTabs, revealTabTarget } = await loadTabs();
  const root = createRootFromHtml(
    `<h2 id="外">外</h2><div class="mdmark-tabs">${panelWithHeading({ title: "macOS" })}${panelWithHeading({ title: "Windows" })}</div>`,
  );
  detachers.push(attachTabs({ root }));
  const heading = root.querySelector("h2");
  if (!heading) {
    throw new Error("見出しが無い");
  }
  // 実行・検証
  expect(() => {
    revealTabTarget(heading);
  }).not.toThrow();
  expect(selectedTitle({ root, index: 0 })).toBe("macOS");
});

/** 外側の macOS の中に内側のタブを持ち、外側の 2 つ目のタブ名を強調した文書 */
const NESTED_TABS_MARKDOWN = [
  "<!-- tabs -->",
  "",
  "### macOS",
  "",
  "<!-- tabs -->",
  "",
  "#### zsh",
  "",
  "zsh の手順",
  "",
  "#### bash",
  "",
  "bash の手順",
  "",
  "<!-- /tabs -->",
  "",
  "### **Windows**",
  "",
  "Windows の手順",
  "",
  "<!-- /tabs -->",
  "",
].join("\n");

// 入れ子のタブをそれぞれの並びで切り替え、強調したタブ名をボタンに残す（正常系）
test("test_attach_tabs_when_nested", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const { root } = createRoot(NESTED_TABS_MARKDOWN);
  // 実行
  detachers.push(attachTabs({ root }));
  // 検証: 外側と内側の並びがあり、強調したタブ名の strong を残す
  const lists = [...root.querySelectorAll('[role="tablist"]')];
  expect(lists).toHaveLength(2);
  const tabsOf = (list: Element | undefined): HTMLButtonElement[] => [
    ...(list?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []),
  ];
  const [outer, inner] = lists.map((list) => tabsOf(list));
  expect(defined(outer).map((tab) => tab.textContent)).toEqual([
    "macOS",
    "Windows",
  ]);
  expect(defined(inner).map((tab) => tab.textContent)).toEqual(["zsh", "bash"]);
  expect(defined(outer)[1]?.querySelector("strong")).not.toBeNull();
  // 実行・検証: 内側の bash を押しても外側の選択は変わらない
  defined(inner)[1]?.click();
  expect(defined(inner)[1]?.getAttribute("aria-selected")).toBe("true");
  expect(defined(outer)[0]?.getAttribute("aria-selected")).toBe("true");
  // 実行・検証: 内側の矢印は内側の並びの中だけで動く
  defined(inner)[1]?.focus();
  press("ArrowRight");
  expect(document.activeElement).toBe(defined(inner)[0]);
});

// タブ名のリンクはボタンでは文字にし、中身のタブ名には残す（正常系）
test("test_attach_tabs_when_link_title", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const { root } = createRoot(
    [
      "<!-- tabs -->",
      "",
      "### [設定](https://example.com)",
      "",
      "設定の手順",
      "",
      "### **案 B**",
      "",
      "案 B の手順",
      "",
      "<!-- /tabs -->",
      "",
    ].join("\n"),
  );
  // 実行
  detachers.push(attachTabs({ root }));
  // 検証
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  expect(tabs.map((tab) => tab.textContent)).toEqual(["設定", "案 B"]);
  expect(tabs[0]?.querySelector("a")).toBeNull();
  expect(tabs[1]?.querySelector("strong")).not.toBeNull();
  expect(
    root.querySelector(".mdmark-tab-panel .mdmark-tab-title a"),
  ).not.toBeNull();
});

/** 段落を 30 個持つ `長文` と段落を 1 つ持つ `短文` のタブ 1 組の HTML（段落は高さ 40px） */
const heightTabsHtml = (group?: string): string => {
  const attribute = group === undefined ? "" : ` data-group="${group}"`;
  const paragraph = '<p style="height: 40px; margin: 0">段落</p>';
  return `<div class="mdmark-tabs"${attribute}><div class="mdmark-tab-panel"><p class="mdmark-tab-title">長文</p>${paragraph.repeat(30)}</div><div class="mdmark-tab-panel"><p class="mdmark-tab-title">短文</p>${paragraph}</div></div>`;
};

/** 高さ 1200px の空の要素の HTML */
const SPACER_HTML = '<div style="height: 1200px"></div>';

/** スクロールのアンカリングを持たないブラウザ（Safari）と同じく、画面全体のアンカリングを止め、戻す関数を返却する */
const disableScrollAnchoring = (): (() => void) => {
  document.documentElement.style.overflowAnchor = "none";
  return () => {
    document.documentElement.style.removeProperty("overflow-anchor");
  };
};

/** 要素の画面の上端からの位置 */
const topOf = (element: Element): number => {
  return element.getBoundingClientRect().top;
};

// 高さの違うタブへ切り替えても、押したタブのボタンの画面の位置を保つ（正常系）
test("test_attach_tabs_when_position_kept", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const root = createRootFromHtml(
    `<div class="scroller" style="height: 600px; overflow-y: auto; overflow-anchor: none">${SPACER_HTML}${heightTabsHtml()}${SPACER_HTML}</div>`,
  );
  detachers.push(attachTabs({ root }));
  const scroller = root.querySelector<HTMLElement>(".scroller");
  if (!scroller) {
    throw new Error("スクロールする要素が無い");
  }
  const short = tabOf({ root, index: 0, name: "短文" });
  scroller.scrollTop += topOf(short) - topOf(scroller) - 300;
  const before = topOf(short);
  // 実行
  short.click();
  // 検証
  expect(Math.abs(topOf(short) - before)).toBeLessThanOrEqual(1);
  // 実行
  const long = tabOf({ root, index: 0, name: "長文" });
  const beforeLong = topOf(long);
  long.click();
  // 検証
  expect(Math.abs(topOf(long) - beforeLong)).toBeLessThanOrEqual(1);
});

// 上にある同じ組のタブの高さが変わっても、押したタブのボタンの位置を保つ（正常系）
test("test_attach_tabs_when_group_above_shrinks", async () => {
  // 準備
  detachers.push(disableScrollAnchoring());
  const { attachTabs } = await loadTabs();
  const root = createRootFromHtml(
    `${heightTabsHtml("len")}${SPACER_HTML}${heightTabsHtml("len")}${SPACER_HTML}`,
  );
  detachers.push(attachTabs({ root }));
  const short = tabOf({ root, index: 1, name: "短文" });
  window.scrollBy(0, topOf(short) - 300);
  const before = topOf(short);
  // 実行
  short.click();
  // 検証
  expect(selectedTitle({ root, index: 0 })).toBe("短文");
  expect(selectedTitle({ root, index: 1 })).toBe("短文");
  expect(Math.abs(topOf(short) - before)).toBeLessThanOrEqual(1);
  window.scrollTo(0, 0);
});

// 文書が縮んで戻しきれないときはスクロール位置の上限で止まる（正常系）
test("test_attach_tabs_when_cannot_restore", async () => {
  // 準備
  detachers.push(disableScrollAnchoring());
  const { attachTabs } = await loadTabs();
  const root = createRootFromHtml(`${SPACER_HTML}${heightTabsHtml()}`);
  detachers.push(attachTabs({ root }));
  const short = tabOf({ root, index: 0, name: "短文" });
  window.scrollBy(0, topOf(short) - 300);
  // 実行
  short.click();
  // 検証
  const max = document.documentElement.scrollHeight - window.innerHeight;
  expect(Math.abs(window.scrollY - max)).toBeLessThanOrEqual(1);
  const top = topOf(short);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThan(window.innerHeight);
  window.scrollTo(0, 0);
});

// スクロールのアンカリングを持つブラウザでも、補正が二重に効かず押したタブのボタンの位置を保つ（正常系）
test("test_attach_tabs_when_position_kept_with_anchoring", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const root = createRootFromHtml(
    `${heightTabsHtml("len")}${SPACER_HTML}${heightTabsHtml("len")}${SPACER_HTML}`,
  );
  detachers.push(attachTabs({ root }));
  const short = tabOf({ root, index: 1, name: "短文" });
  window.scrollBy(0, topOf(short) - 300);
  const before = topOf(short);
  // 実行: 上にある同じ組のタブと押したタブがどちらも縮む
  short.click();
  await nextFrames();
  // 検証
  expect(Math.abs(topOf(short) - before)).toBeLessThanOrEqual(1);
  // 実行: 上にある同じ組のタブと押したタブがどちらも伸びる
  const long = tabOf({ root, index: 1, name: "長文" });
  const beforeLong = topOf(long);
  long.click();
  await nextFrames();
  // 検証
  expect(Math.abs(topOf(long) - beforeLong)).toBeLessThanOrEqual(1);
  window.scrollTo(0, 0);
});

/** 7 つのタブ（それぞれ幅 100px）を持つ、幅 320px・余白 0 の並びの HTML。並びは折り返さず並びの中で横にスクロールする */
const overflowTablistHtml = (selected: number): string => {
  const buttons = Array.from(
    { length: 7 },
    (...[, index]) =>
      `<button class="mdmark-tab" type="button" role="tab" aria-selected="${String(index === selected)}" tabindex="${String(index === selected ? 0 : -1)}" style="flex: none; width: 100px">第 ${String(index + 1)} 章</button>`,
  ).join("");
  return `<div class="mdmark-tabs"><div class="mdmark-tablist" role="tablist" style="display: flex; flex-wrap: nowrap; overflow-x: auto; width: 320px; padding: 0">${buttons}</div></div>`;
};

/** 描いた要素の中の並び */
const tablistOf = (root: HTMLElement): HTMLElement => {
  const tablist = root.querySelector<HTMLElement>('[role="tablist"]');
  if (!tablist) {
    throw new Error("並びが無い");
  }
  return tablist;
};

/** 並びを包む要素の、向きの端のボタン */
const scrollButtonOf = ({
  tablist,
  dir,
}: {
  tablist: HTMLElement;
  dir: "start" | "end";
}): HTMLButtonElement => {
  const button = tablist.parentElement?.querySelector<HTMLButtonElement>(
    `.mdmark-tablist-scroll[data-dir="${dir}"]`,
  );
  if (!button) {
    throw new Error(`端のボタンが無い: ${dir}`);
  }
  return button;
};

/** 並びの位置のタブを選んだ状態にする */
const markSelected = ({
  tablist,
  selected,
}: {
  tablist: HTMLElement;
  selected: number;
}): void => {
  tablist
    .querySelectorAll<HTMLElement>('[role="tab"]')
    .forEach((...[tab, index]) => {
      tab.setAttribute("aria-selected", String(index === selected));
    });
};

/** 位置のタブのボタン */
const tabAt = ({
  tablist,
  index,
}: {
  tablist: HTMLElement;
  index: number;
}): HTMLElement => {
  const tab = tablist.querySelectorAll<HTMLElement>('[role="tab"]')[index];
  if (!tab) {
    throw new Error(`タブが無い: ${String(index)}`);
  }
  return tab;
};

// 右の外にある選んだタブを入れる（正常系）
test("test_reveal_selected_tab", async () => {
  // 準備
  addStyles();
  const { attachTablistScroll, revealSelectedTab } = await loadTabs();
  const root = createRootFromHtml(overflowTablistHtml(0));
  const tablist = tablistOf(root);
  detachers.push(attachTablistScroll(tablist));
  tablist.scrollLeft = 0;
  markSelected({ tablist, selected: 4 });
  const scrollY = window.scrollY;
  // 実行
  revealSelectedTab(tablist);
  // 検証
  const end = scrollButtonOf({ tablist, dir: "end" });
  const right = tablist.getBoundingClientRect().right - end.offsetWidth;
  expect(
    Math.abs(
      tabAt({ tablist, index: 4 }).getBoundingClientRect().right - right,
    ),
  ).toBeLessThanOrEqual(1);
  expect(window.scrollY).toBe(scrollY);
});

// 見える範囲にあれば動かさない（正常系）
test("test_reveal_selected_tab_when_visible", async () => {
  // 準備
  addStyles();
  const { attachTablistScroll, revealSelectedTab } = await loadTabs();
  const root = createRootFromHtml(overflowTablistHtml(0));
  const tablist = tablistOf(root);
  detachers.push(attachTablistScroll(tablist));
  tablist.scrollLeft = 0;
  markSelected({ tablist, selected: 1 });
  // 実行
  revealSelectedTab(tablist);
  // 検証
  expect(tablist.scrollLeft).toBe(0);
});

// 配置の無い並びは動かさない（正常系）
test("test_reveal_selected_tab_when_not_laid_out", async () => {
  // 準備
  const { revealSelectedTab } = await loadTabs();
  const holder = document.createElement("div");
  holder.innerHTML = overflowTablistHtml(6);
  const tablist = tablistOf(holder);
  // 実行・検証
  expect(() => {
    revealSelectedTab(tablist);
  }).not.toThrow();
  expect(tablist.scrollLeft).toBe(0);
});

// 最後のタブは並びを右端まで動かして入れる（正常系）
test("test_reveal_selected_tab_when_last", async () => {
  // 準備
  addStyles();
  const { attachTablistScroll, revealSelectedTab } = await loadTabs();
  const root = createRootFromHtml(overflowTablistHtml(0));
  const tablist = tablistOf(root);
  detachers.push(attachTablistScroll(tablist));
  tablist.scrollLeft = 0;
  markSelected({ tablist, selected: 6 });
  // 実行
  revealSelectedTab(tablist);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  expect(
    Math.abs(tablist.scrollLeft - (tablist.scrollWidth - tablist.clientWidth)),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(
      tabAt({ tablist, index: 6 }).getBoundingClientRect().right -
        tablist.getBoundingClientRect().right,
    ),
  ).toBeLessThanOrEqual(1);
  expect(scrollButtonOf({ tablist, dir: "end" }).hidden).toBe(true);
});

// 残りがある側のボタンだけを出し、押すと並びを動かす（正常系）
test("test_attach_tablist_scroll", async () => {
  // 準備
  addStyles();
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) =>
    unchecked<MediaQueryList>({
      matches: query.includes("prefers-reduced-motion: reduce"),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  );
  const { attachTablistScroll } = await loadTabs();
  const root = createRootFromHtml(overflowTablistHtml(0));
  const tablist = tablistOf(root);
  detachers.push(attachTablistScroll(tablist));
  await nextFrames();
  const start = scrollButtonOf({ tablist, dir: "start" });
  const end = scrollButtonOf({ tablist, dir: "end" });
  // 検証: 付けた直後
  expect(start.hidden).toBe(true);
  expect(end.hidden).toBe(false);
  for (const button of [start, end]) {
    expect(button.getAttribute("aria-hidden")).toBe("true");
    expect(button.getAttribute("tabindex")).toBe("-1");
  }
  const first = tabAt({ tablist, index: 0 });
  first.focus();
  // 実行
  end.click();
  await nextFrames();
  // 検証: 押した後
  expect(
    Math.abs(tablist.scrollLeft - tablist.clientWidth * 0.8),
  ).toBeLessThanOrEqual(1);
  expect(start.hidden).toBe(false);
  expect(first.getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(first);
});

// 幅が 0 から変わったときに選んだタブを入れる（正常系）
test("test_attach_tablist_scroll_when_laid_out_later", async () => {
  // 準備
  addStyles();
  const { attachTablistScroll } = await loadTabs();
  const holder = document.createElement("div");
  holder.className = "mdmark";
  holder.innerHTML = overflowTablistHtml(6);
  const tablist = tablistOf(holder);
  const detach = attachTablistScroll(tablist);
  // 実行
  document.body.append(holder);
  await nextFrames();
  // 検証
  const list = tablist.getBoundingClientRect();
  const tab = tabAt({ tablist, index: 6 }).getBoundingClientRect();
  expect(tab.left).toBeGreaterThanOrEqual(list.left - 1);
  expect(tab.right).toBeLessThanOrEqual(list.right + 1);
  expect(scrollButtonOf({ tablist, dir: "end" }).hidden).toBe(true);
  expect(scrollButtonOf({ tablist, dir: "start" }).hidden).toBe(false);
  detach();
  holder.remove();
});

// 返った関数で並びを元に戻す（正常系）
test("test_attach_tablist_scroll_when_detached", async () => {
  // 準備
  const { attachTablistScroll } = await loadTabs();
  const root = createRootFromHtml(overflowTablistHtml(0));
  const tablist = tablistOf(root);
  const parent = tablist.parentElement;
  const detach = attachTablistScroll(tablist);
  // 実行
  detach();
  // 検証
  expect(root.querySelector(".mdmark-tablist-wrap")).toBeNull();
  expect(root.querySelector(".mdmark-tablist-scroll")).toBeNull();
  expect(tablist.parentElement).toBe(parent);
  expect(parent?.firstElementChild).toBe(tablist);
});

/** 7 つの長いタブ名のタブ 1 組の HTML（`attribute` を `mdmark-tabs` に付ける） */
const manyTabsHtml = (attribute: string): string => {
  const panels = Array.from(
    { length: 7 },
    (...[, index]) =>
      `<div class="mdmark-tab-panel"><p class="mdmark-tab-title">第 ${String(index + 1)} 章 とても長いタブ名</p><p>第 ${String(index + 1)} 章の中身</p></div>`,
  ).join("");
  return `<div class="mdmark-tabs"${attribute}>${panels}</div>`;
};

/** 並びが `mdmark-tablist-wrap` に包まれ、7 つ目のタブが並びの見える範囲に入っている */
const expectRevealedInWrap = ({
  root,
  lists,
  index,
}: {
  root: HTMLElement;
  lists: HTMLElement[];
  index: number;
}): void => {
  const tablist = lists[index];
  if (!tablist) {
    throw new Error(`並びが無い: ${String(index)}`);
  }
  expect(tablist.parentElement?.classList.contains("mdmark-tablist-wrap")).toBe(
    true,
  );
  const list = tablist.getBoundingClientRect();
  const tab = tabOf({
    root,
    index,
    name: "第 7 章 とても長いタブ名",
  }).getBoundingClientRect();
  expect(tab.left).toBeGreaterThanOrEqual(list.left - 1);
  expect(tab.right).toBeLessThanOrEqual(list.right + 1);
};

// はみ出す並びで選んだタブを見える範囲へ入れ、data-wrap のタブ群には付けない（正常系）
test("test_attach_tabs_when_tablist_overflows", async () => {
  // 準備
  addStyles();
  const { attachTabs } = await loadTabs();
  const root = createRootFromHtml(
    `<div style="width: 320px">${manyTabsHtml(' data-group="many"')}${manyTabsHtml(' data-group="many"')}${manyTabsHtml(" data-wrap")}</div>`,
  );
  detachers.push(attachTabs({ root }));
  await nextFrames();
  const scrollY = window.scrollY;
  tabOf({ root, index: 0, name: "第 1 章 とても長いタブ名" }).focus();
  // 実行
  press("End");
  await nextFrames();
  // 検証
  const lists = [...root.querySelectorAll<HTMLElement>('[role="tablist"]')];
  expect(lists).toHaveLength(3);
  expectRevealedInWrap({ root, lists, index: 0 });
  expectRevealedInWrap({ root, lists, index: 1 });
  const wrapped = root.querySelectorAll(".mdmark-tabs")[2];
  expect(wrapped?.querySelector(".mdmark-tablist-wrap")).toBeNull();
  expect(wrapped?.querySelector(".mdmark-tablist-scroll")).toBeNull();
  expect(lists[2]?.scrollLeft).toBe(0);
  expect(window.scrollY).toBe(scrollY);
});

// 組の無いタブで選んだタブを記録し、描き直しで戻す（正常系）
test("test_attach_tabs_when_states", async () => {
  // 準備
  const { attachTabs } = await loadTabs();
  const states = new Map<string, { name: string; marker: string }>();
  const first = createRootFromHtml(tabsHtml({ titles: ["macOS", "Windows"] }));
  const detachFirst = attachTabs({ root: first, options: { states } });
  tabOf({ root: first, index: 0, name: "Windows" }).click();
  detachFirst();
  removeRoots();
  // 実行: 同じ HTML を描き直して同じ記録で付ける
  const same = createRootFromHtml(tabsHtml({ titles: ["macOS", "Windows"] }));
  detachers.push(attachTabs({ root: same, options: { states } }));
  // 検証
  expect(selectedTitle({ root: same, index: 0 })).toBe("Windows");
  expect([...states.keys()]).toEqual(["tabs||0"]);
  // 実行: タブ名を変えた HTML に同じ記録で付ける
  const renamed = createRootFromHtml(tabsHtml({ titles: ["macOS", "Linux"] }));
  detachers.push(attachTabs({ root: renamed, options: { states } }));
  // 検証
  expect(selectedTitle({ root: renamed, index: 0 })).toBe("macOS");
  expect(localStorage.length).toBe(0);
});

// 選ばれていないタブの中の表の、行の詳細の中の見出しを、留めた見出し行に隠さない（正常系）
test("test_attach_tabs_when_hash_in_hidden_table", async () => {
  // 準備
  addStyles();
  const { attachTabs } = await loadTabs();
  const { attachStickyRows } = await import(
    "../../../../src/table/table-sticky.interact.ts"
  );
  const { html } = renderDoc({
    markdown: longTableWithDetail({ detail: "### 手順" }),
  });
  const root = createRootFromHtml(
    `<div class="mdmark-content"><div class="mdmark-tabs">${panelWithHeading({ title: "macOS" })}<div class="mdmark-tab-panel" hidden><p class="mdmark-tab-title">Windows</p>${html}</div></div></div>`,
  );
  detachers.push(attachStickyRows(root));
  await nextFrames();
  history.replaceState(null, "", "#手順");
  // 実行
  detachers.push(attachTabs({ root }));
  // 検証
  expect(selectedTitle({ root, index: 0 })).toBe("Windows");
  const heading = defined(root.querySelector('[id="手順"]'));
  // スクロールの位置と見出し行を動かす量の、それぞれの px 単位の丸めを許す
  await vi.waitFor(() => {
    expect(headBottomOf(root)).toBeGreaterThan(0);
    expect(
      Math.abs(heading.getBoundingClientRect().top - headBottomOf(root)),
    ).toBeLessThanOrEqual(2);
  });
});
