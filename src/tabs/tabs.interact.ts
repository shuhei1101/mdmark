import { iconSvg } from "../shared/icons.part.ts";
import { ownedElements } from "../shared/own-scope.interact.ts";
import { partKey } from "../shared/part-states.interact.ts";
import { rowIdFromHash } from "../shared/row-hash.logic.ts";
import { findScrollContainer } from "../shared/scroller.interact.ts";
import { updateStickyHeights } from "../shared/sticky-heights.interact.ts";

// 矢印キーで移る向き
const ARROW_STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/** 選んだタブ名を残す localStorage のキーの頭。キーは `{頭}{group}` */
export const TAB_CHOICE_KEY_PREFIX = "mdmark-tabs:";

// タブの id を文書の中で重ならせないための通し番号
let tabsCounter = 0;

/** 読者が選んだ組の無いタブのタブ名を、`partKey`（種類 `tabs`）の鍵で参照する記録 */
export type TabStates = Map<string, { name: string; marker: string }>;

/** 操作を付けた `mdmark-tabs` から、タブ名でタブを選ぶ関数を参照する記録し。別の `mount` のタブも同じ記録しから参照して統一する */
const tabSelectors = new WeakMap<HTMLElement, (name: string) => void>();

/** 操作を付けた `mdmark-tabs` から、中身（`mdmark-tab-panel`）を指定してそのタブを選ぶ関数を参照する記録し。選んだタブ名は残さず、同じ組のほかのタブ群も切り替えない */
const tabPanelSelectors = new WeakMap<
  HTMLElement,
  (panel: HTMLElement) => void
>();

/** localStorage に残したタブ名を読み込む。取り出しと読み込み出しで例外が出たら `console.warn` に出して `undefined` を返却する */
export const loadTabChoice = (group: string): string | undefined => {
  try {
    return (
      window.localStorage.getItem(`${TAB_CHOICE_KEY_PREFIX}${group}`) ??
      undefined
    );
  } catch (error) {
    console.warn("選んだタブを読み込めませんでした", error);
    return undefined;
  }
};

/** 選んだタブ名を localStorage に残す。取り出しと書き込みで例外が出たら `console.warn` に出して続ける */
export const saveTabChoice = (choice: {
  group: string;
  name: string;
}): void => {
  try {
    window.localStorage.setItem(
      `${TAB_CHOICE_KEY_PREFIX}${choice.group}`,
      choice.name,
    );
  } catch (error) {
    console.warn("選んだタブを残せませんでした", error);
  }
};

/** ページの中の、操作を付けた `group` の `mdmark-tabs`（`tabs` を除く）を同じタブ名へ切り替える。そのタブ名が無いタブは変えない */
const syncTabGroup = ({
  tabs,
  group,
  name,
}: {
  tabs: HTMLElement;
  group: string;
  name: string;
}): void => {
  // 組の名前に記号が入っても照合できるよう、セレクタに入れず dataset で絞る
  for (const other of document.querySelectorAll<HTMLElement>(
    ".mdmark-tabs[data-group]",
  )) {
    if (other !== tabs && other.dataset["group"] === group) {
      tabSelectors.get(other)?.(name);
    }
  }
};

/** 組の無いタブの記録したタブ名と、選んだタブ名を記録する関数を返却する。組を持つタブか、記録を指定しないときは何も記録しない */
const tabRecord = ({
  tabs,
  titles,
  record,
}: {
  /** 対象のタブ群 */
  tabs: HTMLElement;
  /** タブ名の並び */
  titles: string[];
  /** 鍵の基準の要素と記録 */
  record: { root: HTMLElement; states: TabStates } | undefined;
}): { recorded: string | undefined; save: (name: string) => void } => {
  if (record === undefined || tabs.dataset["group"] !== undefined) {
    return { recorded: undefined, save: () => undefined };
  }
  // タブ名の並びが同じときだけ記録した選択を戻す
  const marker = JSON.stringify(titles);
  const key = partKey({ root: record.root, part: tabs, kind: "tabs" });
  const stored = record.states.get(key);
  return {
    recorded: stored?.marker === marker ? stored.name : undefined,
    save: (name) => {
      record.states.set(key, { name, marker });
    },
  };
};

/** タブ 1 組に、タブの並びと切り替えを付け、削除する関数を返却する。`record` を指定すると、組の無いタブの選んだタブ名を記録から戻して記録する */
export const attachTabGroup = ({
  tabs,
  record,
}: {
  tabs: HTMLElement;
  record?: { root: HTMLElement; states: TabStates } | undefined;
}): (() => void) => {
  tabsCounter += 1;
  const base = `mdmark-tabs-${String(tabsCounter)}`;
  const panels = [
    ...tabs.querySelectorAll<HTMLElement>(":scope > .mdmark-tab-panel"),
  ];
  const tablist = document.createElement("div");
  tablist.className = "mdmark-tablist";
  tablist.setAttribute("role", "tablist");
  const buttons = panels.map((...[panel, index]) => {
    const title = panel.querySelector(":scope > .mdmark-tab-title");
    const button = document.createElement("button");
    button.className = "mdmark-tab";
    button.type = "button";
    button.id = `${base}-tab-${String(index)}`;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", `${base}-panel-${String(index)}`);
    // タブ名の強調（`strong`）を残すよう、タブ名の要素の子のノードのコピーを入れる。ボタンの中に対話的な要素を配置しないよう、リンクは中身の文字にする
    button.append(
      ...[...(title?.childNodes ?? [])].map((node) => node.cloneNode(true)),
    );
    for (const link of button.querySelectorAll("a")) {
      link.replaceWith(...link.childNodes);
    }
    panel.id = `${base}-panel-${String(index)}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    return button;
  });
  tablist.append(...buttons);
  tabs.prepend(tablist);
  // 折り返す指定のタブ群は並びが横にスクロールしないため、端のボタンも見える範囲へ入れる処理も付けない
  const scrollable = !tabs.hasAttribute("data-wrap");
  const detachScroll = scrollable ? attachTablistScroll(tablist) : undefined;
  const titles = buttons.map((button) => button.textContent);
  const group = tabs.dataset["group"];
  const recorder = tabRecord({ tabs, titles, record });

  /** タブを選び、選んだタブの中身だけを出す。`focus` が真ならフォーカスも移す */
  const select = ({
    selected,
    focus,
  }: {
    selected: number;
    focus: boolean;
  }): void => {
    buttons.forEach((...[button, index]) => {
      button.setAttribute("aria-selected", String(index === selected));
      button.tabIndex = index === selected ? 0 : -1;
      panels[index]?.toggleAttribute("hidden", index !== selected);
    });
    if (scrollable) {
      revealSelectedTab(tablist);
    }
    if (focus) {
      buttons[selected]?.focus();
    }
  };
  /** 読者が選んだタブを選び、組を持つなら同じ組のタブを統一して、タブ名を残す */
  const choose = (selected: number): void => {
    const pressed = buttons[selected];
    const before = pressed?.getBoundingClientRect().top;
    select({ selected, focus: true });
    const name = titles[selected];
    if (name !== undefined) {
      if (group !== undefined) {
        syncTabGroup({ tabs, group, name });
        saveTabChoice({ group, name });
      }
      recorder.save(name);
    }
    // 押したタブのボタンの画面の位置を、選ぶ前と同じに戻す（戻しきれない分はスクロール位置の上限で止まる）
    if (pressed !== undefined && before !== undefined) {
      const delta = pressed.getBoundingClientRect().top - before;
      if (delta !== 0) {
        const { target, page } = findScrollContainer(tabs);
        if (page) {
          window.scrollBy(0, delta);
        } else {
          target.scrollTop += delta;
        }
      }
    }
  };
  /** 押したタブを選ぶ */
  const onClick = (event: Event): void => {
    const index = buttons.indexOf(
      (event.target as HTMLElement).closest<HTMLButtonElement>(
        "[role=tab]",
      ) as HTMLButtonElement,
    );
    if (index >= 0) {
      choose(index);
    }
  };
  /** 左右の矢印・Home・End で、選ぶタブを移す */
  const onKeydown = (event: KeyboardEvent): void => {
    const current = buttons.indexOf(
      (event.target as HTMLElement).closest<HTMLButtonElement>(
        "[role=tab]",
      ) as HTMLButtonElement,
    );
    if (current < 0) {
      return;
    }
    let next: number | undefined;
    const step = ARROW_STEPS[event.key];
    if (step !== undefined) {
      next = (current + step + buttons.length) % buttons.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = buttons.length - 1;
    }
    if (next !== undefined) {
      event.preventDefault();
      choose(next);
    }
  };
  tablist.addEventListener("click", onClick);
  tablist.addEventListener("keydown", onKeydown);
  // 組を持つタブは残したタブ名のタブ、組の無いタブは記録したタブ名のタブ（無ければ 1 つ目）を選ぶ。描いたときの選択は残さない
  const saved = group === undefined ? recorder.recorded : loadTabChoice(group);
  select({ selected: Math.max(0, titles.indexOf(saved ?? "")), focus: false });
  tabPanelSelectors.set(tabs, (panel) => {
    const position = panels.indexOf(panel);
    if (position >= 0) {
      select({ selected: position, focus: false });
    }
  });
  if (group !== undefined) {
    // 統一して切り替えるときは、フォーカスを動かさず残しもしない
    tabSelectors.set(tabs, (name) => {
      const position = titles.indexOf(name);
      if (position >= 0) {
        select({ selected: position, focus: false });
      }
    });
  }
  return () => {
    tabSelectors.delete(tabs);
    tabPanelSelectors.delete(tabs);
    detachScroll?.();
    tablist.remove();
    for (const panel of panels) {
      panel.removeAttribute("role");
      panel.removeAttribute("id");
      panel.removeAttribute("aria-labelledby");
      panel.removeAttribute("hidden");
    }
  };
};

/** 端のボタンの幅（ボタンが無いか `hidden` なら 0） */
const scrollButtonWidth = ({
  tablist,
  dir,
}: {
  tablist: HTMLElement;
  dir: "start" | "end";
}): number => {
  return (
    tablist.parentElement?.querySelector<HTMLElement>(
      `:scope > .mdmark-tablist-scroll[data-dir="${dir}"]`,
    )?.offsetWidth ?? 0
  );
};

/** 並びの選んだタブのボタンが見える範囲（左右から端のボタンの幅を除いた範囲）の外にあれば、並びの横のスクロール位置だけを動かして全体を入れる（最初・最後のタブは並びの端まで動かす）。配置が無い（`clientWidth` が 0）ときは何もしない */
export const revealSelectedTab = (tablist: HTMLElement): void => {
  const selected = tablist.querySelector<HTMLElement>(
    ':scope > [role="tab"][aria-selected="true"]',
  );
  if (!selected || tablist.clientWidth === 0) {
    return;
  }
  const list = tablist.getBoundingClientRect();
  const tab = selected.getBoundingClientRect();
  const left = list.left + scrollButtonWidth({ tablist, dir: "start" });
  const right = list.right - scrollButtonWidth({ tablist, dir: "end" });
  const tabs = tablist.querySelectorAll(':scope > [role="tab"]');
  if (tab.left < left) {
    // 最初のタブは並びの端（余白を含む）まで動かし、その側のボタンを消す
    tablist.scrollLeft =
      selected === tabs[0] ? 0 : tablist.scrollLeft - (left - tab.left);
  } else if (tab.right > right) {
    // 最後のタブは並びの端（余白を含む）まで動かし、その側のボタンを消す
    tablist.scrollLeft =
      selected === tabs[tabs.length - 1]
        ? tablist.scrollWidth
        : tablist.scrollLeft + (tab.right - right);
  }
};

/** 並びを `div.mdmark-tablist-wrap` で包み、残りのタブがある側の端にだけ、押すと並びを見える幅の 8 割だけ動かすボタンを出す。外す関数を返却する */
export const attachTablistScroll = (tablist: HTMLElement): (() => void) => {
  const wrap = document.createElement("div");
  wrap.className = "mdmark-tablist-wrap";
  tablist.before(wrap);
  const scrollButton = (dir: "start" | "end"): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mdmark-tablist-scroll";
    button.dataset["dir"] = dir;
    button.tabIndex = -1;
    button.setAttribute("aria-hidden", "true");
    button.innerHTML = iconSvg(
      dir === "start" ? "chevron-left" : "chevron-right",
    );
    // 選んだタブとフォーカスは変えず、並びだけを動かす
    button.addEventListener("click", () => {
      const step = tablist.clientWidth * 0.8;
      tablist.scrollBy({
        left: dir === "start" ? -step : step,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
    return button;
  };
  const start = scrollButton("start");
  const end = scrollButton("end");
  wrap.append(start, tablist, end);
  /** 残りのタブがある側のボタンだけを出す */
  const update = (): void => {
    start.hidden = tablist.scrollLeft <= 1;
    end.hidden =
      tablist.scrollWidth - tablist.clientWidth - tablist.scrollLeft <= 1;
  };
  let width = tablist.clientWidth;
  // 並びの見える幅が 0 から変わったとき（取り付けた・開いた）に、選んだタブを入れる
  const observer = new ResizeObserver(() => {
    const before = width;
    width = tablist.clientWidth;
    update();
    if (before === 0 && width > 0) {
      revealSelectedTab(tablist);
      update();
    }
  });
  observer.observe(tablist);
  tablist.addEventListener("scroll", update, { passive: true });
  update();
  return () => {
    observer.disconnect();
    tablist.removeEventListener("scroll", update);
    wrap.replaceWith(tablist);
  };
};

/** 要素を含む `role="tabpanel"` を外側から順にたどり、その中身のタブを選ぶ。選んだタブ名は残さず、同じ組のタブも統一しない。タブの中に無ければ何もしない */
export const revealTabTarget = (target: Element): void => {
  const panels: HTMLElement[] = [];
  for (
    let panel = target.closest<HTMLElement>('[role="tabpanel"]');
    panel;
    panel =
      panel.parentElement?.closest<HTMLElement>('[role="tabpanel"]') ?? null
  ) {
    panels.unshift(panel);
  }
  for (const panel of panels) {
    const tabs = panel.parentElement;
    if (tabs) {
      tabPanelSelectors.get(tabs)?.(panel);
    }
  }
};

/** 各 `mdmark-tabs` の頭にタブの並びを配置し、中身を `role="tabpanel"` にして 1 つ目（組を持つなら残したタブ名のタブ）を選ぶ。URL の `#ID` が選ばれていない中身の中を指すときは、残したタブ名より先にそのタブを選んで要素へ移る。タブの並びを取り除き、中身を `render` の構造に戻す関数を返却する */
export const attachTabs = ({
  root,
  options = {},
}: {
  root: HTMLElement;
  options?: {
    /** URL の `#ID` を追うか。`false` なら `#ID` の指すタブを選ばない（既定 `true`） */
    followHash?: boolean;
    /** 組の無いタブの選択の記録（省くと記録しない） */
    states?: TabStates | undefined;
  };
}): (() => void) => {
  const { states } = options;
  const detachers = ownedElements<HTMLElement>({
    root,
    selector: ".mdmark-tabs",
  }).map((tabs) =>
    attachTabGroup({
      tabs,
      record: states === undefined ? undefined : { root, states },
    }),
  );
  const id = options.followHash === false ? "" : rowIdFromHash(location.hash);
  const target = id
    ? [...root.querySelectorAll<HTMLElement>("[id]")].find(
        (element) => element.id === id,
      )
    : undefined;
  if (target?.closest('[role="tabpanel"][hidden]')) {
    revealTabTarget(target);
    updateStickyHeights(target);
    target.scrollIntoView();
  }
  return () => {
    for (const detach of detachers) {
      detach();
    }
  };
};
