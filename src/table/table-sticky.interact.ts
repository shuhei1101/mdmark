import {
  joinLayoutSteps,
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { ownedElements } from "../shared/own-scope.interact.ts";
import { watchResize } from "../shared/resize-watch.interact.ts";
import {
  clearStickyHeights,
  stickyHeightSteps,
} from "../shared/sticky-heights.interact.ts";
import { readStickyTop, stickyTopSteps } from "../shared/sticky-top.ts";
import { stickyRange, stickyShift } from "./table.logic.ts";
import {
  clearFillMinHeight,
  fillMinHeightSteps,
  isFillScroller,
  overflowsFill,
} from "./table-fill.interact.ts";

/** `attachStickyRows` が表ごとの留める要素（表を包む横のスクロールの要素。無ければ `table`）に付ける属性。値は `timeline`（`animation-timeline` でずらす）・`script`（JS でずらす量を入れる）・`self`（留める要素自身のスクロールに `position: sticky` で従わせる）で、CSS はこの属性で適用する規則を分ける */
export const STICKY_MODE_ATTRIBUTE = "data-mdmark-sticky";

/** 表のメニューのボタンを持つ囲む要素に付ける属性。値は留め方（`timeline`・`script`・`self`）で、CSS はこの属性でボタンを見出し行と同じだけずらす（`self` はずらさない） */
export const STICKY_MENU_ATTRIBUTE = "data-mdmark-sticky-menu";

/** スクロール連動のアニメーションと、その範囲の指定と、タイムラインの名前を祖先へ持ち上げる指定を持つブラウザか */
const TIMELINE_SUPPORT =
  "(animation-timeline: view()) and (animation-range: 0% 100%) and (timeline-scope: none)";

/** 集計の行のアニメーションの名前を入れる CSS カスタムプロパティ */
const FOOT_ANIMATION_VARIABLE = "--mdmark-sticky-foot-animation";

/** 集計の行のアニメーションの名前。中身は同じで、切り替えるとアニメーションが作り直される */
const FOOT_ANIMATION = "mdmark-table-foot";
const FOOT_ANIMATION_AGAIN = "mdmark-table-foot-again";

/** 表に入れる CSS カスタムプロパティの名前 */
const TIMELINE_VARIABLES = [
  "--mdmark-sticky-head-start",
  "--mdmark-sticky-head-max",
  "--mdmark-sticky-foot-max",
  "--mdmark-sticky-foot-end",
  FOOT_ANIMATION_VARIABLE,
] as const;
const SCRIPT_VARIABLES = [
  "--mdmark-sticky-head-shift",
  "--mdmark-sticky-foot-shift",
  "--mdmark-sticky-foot-reach",
] as const;

/** 表を包む横のスクロールの要素の class（部品『表』の HTML） */
const SCROLL_CLASS = "mdmark-table-scroll";

/** 留める要素（属性と `view-timeline` を付ける要素）。表を包む要素があればそれにする（包む要素は横にスクロールする要素のため、表に付けるとタイムラインがページでなく包む要素のスクロールに従う） */
const timelineSubject = (table: HTMLTableElement): HTMLElement => {
  const parent = table.parentElement;
  return parent?.classList.contains(SCROLL_CLASS) === true ? parent : table;
};

/** 縦にスクロールする要素として扱う `overflow-y` の計算値 */
const SCROLLING_OVERFLOW = new Set(["auto", "scroll", "hidden"]);

/** 留める要素の親から祖先へたどって、最初に条件を満たす要素を返却する。無ければ画面（`null`） */
const closestAncestor = ({
  subject,
  matches,
}: {
  subject: HTMLElement;
  matches: (element: HTMLElement) => boolean;
}): HTMLElement | null => {
  for (
    let element = subject.parentElement;
    element !== null && element !== document.body;
    element = element.parentElement
  ) {
    if (matches(element)) {
      return element;
    }
  }
  return null;
};

/** スクロールする場所: 縦にはみ出していて縦にスクロールする最も近い祖先（横にだけスクロールする要素は選ばない）。無ければ画面（`null`） */
const scrollContainerOf = (subject: HTMLElement): HTMLElement | null => {
  return closestAncestor({
    subject,
    matches: (element) =>
      SCROLLING_OVERFLOW.has(getComputedStyle(element).overflowY) &&
      element.scrollHeight > element.clientHeight,
  });
};

/** `view-timeline` が従う、最も近いスクロールコンテナ。無ければ画面（`null`） */
const timelineContainerOf = (subject: HTMLElement): HTMLElement | null => {
  return closestAncestor({
    subject,
    matches: (element) => {
      const overflow = getComputedStyle(element).overflowY;
      return overflow !== "visible" && overflow !== "clip";
    },
  });
};

/** スクロールする場所の上端と下端の、画面の中の位置 */
const scrollEdges = (
  container: HTMLElement | null,
): {
  top: number;
  bottom: number;
} => {
  if (container === null) {
    return { top: 0, bottom: document.documentElement.clientHeight };
  }
  const top = container.getBoundingClientRect().top + container.clientTop;
  return { top, bottom: top + container.clientHeight };
};

/** 表の見出し行・本文・集計の行の、ずらす前の画面の中の位置を測る */
const measure = (table: HTMLTableElement) => {
  const body = table.tBodies[0]?.getBoundingClientRect();
  if (!table.tHead || !body) {
    return undefined;
  }
  const head = table.tHead.getBoundingClientRect();
  const foot = table.tFoot?.getBoundingClientRect();
  return {
    tableRect: timelineSubject(table).getBoundingClientRect(),
    head,
    body,
    foot,
  };
};

/** 表ごとの留め方（`self` は、留める要素自身のスクロールに CSS の `position: sticky` で従わせる） */
type StickyMode = "timeline" | "script" | "self";

/** 留め方ごとに、表と囲む要素に入れる CSS 変数 */
const MODE_VARIABLES: Readonly<Record<StickyMode, readonly string[]>> = {
  timeline: TIMELINE_VARIABLES,
  script: SCRIPT_VARIABLES,
  self: [],
};

/** 表を囲む要素のうち、表のメニューのボタンを持つもの（無ければ `undefined`） */
const menuWrapperOf = (table: HTMLTableElement): HTMLElement | undefined => {
  const wrapper = table.closest<HTMLElement>(".mdmark-table");
  const hasButton = [
    ...(wrapper?.querySelectorAll("button.mdmark-table-menu") ?? []),
  ].some((button) => button.closest(".mdmark-table") === wrapper);
  return wrapper && hasButton ? wrapper : undefined;
};

/** 表と、表のメニューのボタンを持つ囲む要素（CSS 変数を入れる要素） */
const variableTargets = (table: HTMLTableElement): HTMLElement[] => {
  const wrapper = menuWrapperOf(table);
  return wrapper ? [table, wrapper] : [table];
};

/** 表と囲む要素に CSS 変数を入れる */
const setVariable = ({
  table,
  name,
  value,
}: {
  table: HTMLTableElement;
  name: string;
  value: string;
}): void => {
  for (const target of variableTargets(table)) {
    target.style.setProperty(name, value);
  }
};

/** 留め方の CSS 変数を表と囲む要素から取り除く */
const clearVariables = ({
  table,
  mode,
}: {
  table: HTMLTableElement;
  mode: StickyMode;
}): void => {
  for (const target of variableTargets(table)) {
    for (const name of MODE_VARIABLES[mode]) {
      target.style.removeProperty(name);
    }
  }
};

/** 受け取りの `px` の文字にする */
const px = (value: number): string => `${String(value)}px`;

/** 集計の行の動ける範囲が前の値から変わるときに、アニメーションの名前を切り替えて作り直す（開始したアニメーションに、変わった範囲を反映しないブラウザがある）。前の値と比べるため、新しい範囲を入れる前に呼ぶ */
const restartFootAnimation = ({
  table,
  footMax,
  footEnd,
}: {
  table: HTMLTableElement;
  footMax: string;
  footEnd: string;
}): void => {
  const { style } = table;
  if (
    style.getPropertyValue("--mdmark-sticky-foot-max") === footMax &&
    style.getPropertyValue("--mdmark-sticky-foot-end") === footEnd
  ) {
    return;
  }
  // 外側の表の値を受け継ぐ計算値ではなく、この表に入れた名前から決める
  const isFirst =
    style.getPropertyValue(FOOT_ANIMATION_VARIABLE) === FOOT_ANIMATION;
  setVariable({
    table,
    name: FOOT_ANIMATION_VARIABLE,
    value: isFirst ? FOOT_ANIMATION_AGAIN : FOOT_ANIMATION,
  });
};

/** `animation-timeline` を持つブラウザで、見出し行と集計の行が動ける範囲を CSS 変数に入れる */
const updateTimelineRange = function* (
  table: HTMLTableElement,
): LayoutSteps<void> {
  yield "read";
  const measured = measure(table);
  yield "write";
  if (!measured) {
    return;
  }
  const { tableRect, head, body, foot } = measured;
  const range = stickyRange({
    tableTop: tableRect.top,
    tableBottom: tableRect.bottom,
    headTop: head.top,
    headBottom: head.bottom,
    bodyTop: body.top,
    bodyBottom: body.bottom,
    footTop: foot?.top,
    footBottom: foot?.bottom,
  });
  setVariable({
    table,
    name: "--mdmark-sticky-head-start",
    value: px(range.headStart),
  });
  setVariable({
    table,
    name: "--mdmark-sticky-head-max",
    value: px(range.headMax),
  });
  if (foot) {
    restartFootAnimation({
      table,
      footMax: px(range.footMax),
      footEnd: px(range.footEnd),
    });
    setVariable({
      table,
      name: "--mdmark-sticky-foot-max",
      value: px(range.footMax),
    });
    setVariable({
      table,
      name: "--mdmark-sticky-foot-end",
      value: px(range.footEnd),
    });
  }
};

/** `animation-timeline` を持たないブラウザで、見出し行と集計の行をずらす量を CSS 変数に入れる */
const updateShift = function* ({
  table,
  stickyTop,
}: {
  table: HTMLTableElement;
  stickyTop: number;
}): LayoutSteps<void> {
  yield "read";
  const measured = measure(table);
  if (!measured) {
    return;
  }
  const { head, body, foot } = measured;
  const edges = scrollEdges(scrollContainerOf(timelineSubject(table)));
  yield "write";
  const shift = stickyShift({
    stickyTop: edges.top + stickyTop,
    viewportBottom: edges.bottom,
    headTop: head.top,
    headBottom: head.bottom,
    bodyTop: body.top,
    bodyBottom: body.bottom,
    footTop: foot?.top,
    footBottom: foot?.bottom,
  });
  setVariable({
    table,
    name: "--mdmark-sticky-head-shift",
    value: px(shift.head),
  });
  if (foot) {
    setVariable({
      table,
      name: "--mdmark-sticky-foot-shift",
      value: px(shift.foot),
    });
    // 下端に留めている間だけ、最後の行の面を下へはみ出させる
    setVariable({
      table,
      name: "--mdmark-sticky-foot-reach",
      value: shift.foot < 0 ? "2px" : "0px",
    });
  }
};

/** Tab キーで表の本文の入力欄へ移ったときに、入力欄を留めた行に隠れない位置までスクロールする。取り除く関数を返却する（Tab キーで入力欄へ移るときに `scroll-margin` を適用しないブラウザがある） */
const attachFocusReveal = (root: HTMLElement): (() => void) => {
  let isTabbing = false;
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Tab") {
      return;
    }
    isTabbing = true;
    // フォーカスは、このキーの既定の動作で次のタスクより前に移る
    setTimeout(() => {
      isTabbing = false;
    });
  };
  const onFocusin = ({ target }: FocusEvent): void => {
    if (
      isTabbing &&
      target instanceof Element &&
      target.matches("tbody :is(input, select, textarea)")
    ) {
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };
  document.addEventListener("keydown", onKeydown, { capture: true });
  root.addEventListener("focusin", onFocusin);
  return () => {
    document.removeEventListener("keydown", onKeydown, { capture: true });
    root.removeEventListener("focusin", onFocusin);
  };
};

/** `attachStickyRows` の処理を、レイアウトの書き込みと読み取りの工程に区切って返却する。`root` の中の本文の行を持つ全ての表の見出し行をスクロールする場所の上端（`--mdmark-sticky-top`）に、集計の行をその下端に、表がスクロールする場所にかかっている間だけ留める。受け取りと `ResizeObserver` を削除し、属性と CSS 変数を取り除く関数を返却する */
export const attachStickyRowsSteps = function* (
  root: HTMLElement,
): LayoutSteps<() => void> {
  /** 表 1 つの留め方を選び、動ける範囲かずらす量を入れる */
  const updateSteps = function* (table: HTMLTableElement): LayoutSteps<void> {
    const mode = yield* chooseMode(table);
    yield* fillMinHeightSteps({ table, scroller: timelineSubject(table) });
    yield* stickyHeightSteps(table);
    switch (mode) {
      case "timeline":
        yield* updateTimelineRange(table);
        break;
      case "script": {
        const stickyTop = yield* stickyTopSteps(table);
        stickyTops.set(table, stickyTop);
        yield* updateShift({ table, stickyTop });
        break;
      }
      case "self":
        // CSS の `position: sticky` で留めるため、ずらす量を入れない
        break;
      default:
        return mode satisfies never;
    }
  };
  /** 全ての表の処理を、表ごとに 1 つの処理として返却する */
  const updateAll = (): Array<LayoutSteps<void>> => tables.map(updateSteps);
  const timelineSupported = CSS.supports(TIMELINE_SUPPORT);
  const tables = ownedElements<HTMLTableElement>({
    root,
    selector: "table",
  }).filter(
    (table) => table.tHead !== null && (table.tBodies[0]?.rows.length ?? 0) > 0,
  );
  /** 表ごとの留め方。スクロールする場所が変わると選び直す */
  const modes = new Map<HTMLTableElement, StickyMode>();
  /** 表ごとの留める位置（px）。付けたときと大きさが変わったときだけ求め、スクロールでは保持した値を使用する */
  const stickyTops = new Map<HTMLTableElement, number>();
  /** 大きさの変化を監視している、表とスクロールする場所の要素と、監視を止める関数 */
  const observed = new Map<Element, () => void>();
  const observe = (target: Element): void => {
    if (!observed.has(target)) {
      observed.set(
        target,
        watchResize({ target, phase: "sticky", update: updateAll }),
      );
    }
  };
  /** 表の留め方とスクロールする場所を選び直し、留め方が変わった表は前の留め方の CSS 変数を取り除く */
  const chooseMode = function* (
    table: HTMLTableElement,
  ): LayoutSteps<StickyMode> {
    yield "read";
    const subject = timelineSubject(table);
    const isSelf = overflowsFill(subject);
    const container = scrollContainerOf(subject);
    const timelineContainer = timelineSupported
      ? timelineContainerOf(subject)
      : undefined;
    yield "write";
    if (container !== null) {
      // 区画の高さが変わると留める下端が変わるため、スクロールする場所の要素も監視する
      observe(container);
    }
    const scrolled =
      timelineSupported && timelineContainer === container
        ? "timeline"
        : "script";
    const mode: StickyMode = isSelf ? "self" : scrolled;
    const previous = modes.get(table);
    if (previous !== mode) {
      if (previous !== undefined) {
        clearVariables({ table, mode: previous });
      }
      modes.set(table, mode);
      subject.setAttribute(STICKY_MODE_ATTRIBUTE, mode);
      menuWrapperOf(table)?.setAttribute(STICKY_MENU_ATTRIBUTE, mode);
    }
    return mode;
  };
  // 動かすのが JS の表は、スクロールのたびに 1 フレームに 1 回だけもう一度求める
  let frame: number | undefined;
  const onScroll = (): void => {
    if (frame !== undefined) {
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = undefined;
      runLayoutSteps(
        [...modes].flatMap(([table, mode]) =>
          mode === "script"
            ? [updateShift({ table, stickyTop: stickyTops.get(table) ?? 0 })]
            : [],
        ),
      );
    });
  };
  const onResize = (): void => {
    for (const [table, mode] of modes) {
      if (mode === "script") {
        stickyTops.set(table, readStickyTop(table));
      }
    }
    onScroll();
  };
  const detachFocusReveal = attachFocusReveal(root);
  /** 監視・受け取り・属性・CSS 変数を取り除く */
  const detach = (): void => {
    for (const release of observed.values()) {
      release();
    }
    observed.clear();
    window.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("resize", onResize);
    detachFocusReveal();
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
    for (const [table, mode] of modes) {
      timelineSubject(table).removeAttribute(STICKY_MODE_ATTRIBUTE);
      menuWrapperOf(table)?.removeAttribute(STICKY_MENU_ATTRIBUTE);
      clearVariables({ table, mode });
      clearStickyHeights(table);
      clearFillMinHeight(timelineSubject(table));
    }
    modes.clear();
  };
  try {
    for (const table of tables) {
      observe(table);
      const subject = timelineSubject(table);
      if (isFillScroller(subject)) {
        // 要素の高さだけが変わっても、留め方を判定し直す
        observe(subject);
        // 表を縮めても収まらない場合にスクロールする要素。通知の途中で監視を始めると、`ResizeObserver` の通知が次のフレームに残る
        const area = subject.parentElement?.parentElement;
        if (area) {
          observe(area);
        }
      }
    }
    yield* joinLayoutSteps(updateAll());
  } catch (error) {
    detach();
    throw error;
  }
  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("resize", onResize);
  return detach;
};

/** `root` の中の全ての表の見出し行と集計の行を留め、取り除く関数を返却する（`attachStickyRowsSteps` を最後まで進める） */
export const attachStickyRows = (root: HTMLElement): (() => void) => {
  const [detach = () => {}] = runLayoutSteps([attachStickyRowsSteps(root)]);
  return detach;
};
