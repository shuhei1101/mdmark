import type { TooltipPlacement } from "../config.ts";
import { COPIED_NOTICE_MS, copyText } from "../shared/clipboard.interact.ts";
import { contentsOf } from "../shared/focus-target.interact.ts";
import { ownedElements, ownsElement } from "../shared/own-scope.interact.ts";
import { chooseTipSide } from "../shared/placement.logic.ts";
import {
  COMMAND_COPY_STATES,
  renderTermTipCopy,
  type TermTipCopyState,
} from "./term-tip.part.ts";

// ポインターが単語とツールチップの間を移る間、閉じるのを待つ時間（ミリ秒）
const CLOSE_DELAY_MS = 150;

// ツールチップと画面の端との間に空ける幅（px）
const VIEWPORT_MARGIN_PX = 16;

// 開いているツールチップを持つ単語の枠に付ける class
const OPEN_CLASS = "is-open";
const BELOW_CLASS = "is-below";
const DISMISSED_CLASS = "is-dismissed";

// 開いたツールチップを持つ表のセルに付ける class（留めたセルの重なりのまとまりの中のツールチップを、見出し行・ピン止めした列より手前に描く）
const TIP_OPEN_CELL_CLASS = "is-tip-open";

// 同じセルの中の開いたツールチップ（用語と脚注）
const OPEN_TIP_SELECTOR = ".mdmark-term-wrap.is-open, .mdmark-fn-ref.is-open";

/** 開いたツールチップを持つ要素が表のセルの中にあれば、セルに `is-tip-open` を付ける */
const markTipCell = (element: HTMLElement): void => {
  element.closest("th, td")?.classList.add(TIP_OPEN_CELL_CLASS);
};

/** 閉じた後、表のセルの中に開いたツールチップが残っていなければ、セルの `is-tip-open` を削除する */
const unmarkTipCell = (element: HTMLElement): void => {
  const cell = element.closest("th, td");
  if (cell && !cell.querySelector(OPEN_TIP_SELECTOR)) {
    cell.classList.remove(TIP_OPEN_CELL_CLASS);
  }
};

// `id` を重ならせないための、操作を付けた回数の通し番号
let attachCounter = 0;

/** 単語に付けた `aria-describedby`・`aria-details` を、もう一度振った `id` に合わせる */
const renameReferences = ({
  term,
  oldId,
  newId,
}: {
  term: Element;
  oldId: string;
  newId: string;
}): void => {
  for (const name of ["aria-describedby", "aria-details"]) {
    const value = term.getAttribute(name);
    if (value === oldId) {
      term.setAttribute(name, newId);
    } else if (value === `${oldId}-meaning`) {
      term.setAttribute(name, `${newId}-meaning`);
    }
  }
};

/** ツールチップと関連文書の一覧のタイトルの `id` を、ページの中で一意な値にもう一度振る */
const renumberIds = ({
  root,
  base,
}: {
  root: HTMLElement;
  base: number;
}): void => {
  root
    .querySelectorAll<HTMLElement>(".mdmark-term-wrap")
    .forEach((...[wrap, i]) => {
      const tip = wrap.querySelector<HTMLElement>(".mdmark-term-tip");
      const term = wrap.querySelector(".mdmark-term");
      if (!tip || !term) {
        return;
      }
      const oldId = tip.id;
      const newId = `mdmark-term-${String(base)}-${String(i)}`;
      renameReferences({ term, oldId, newId });
      tip.id = newId;
      const meaning = tip.querySelector<HTMLElement>(
        ".mdmark-term-tip-meaning[id]",
      );
      if (meaning) {
        meaning.id = `${newId}-meaning`;
      }
    });
  root
    .querySelectorAll<HTMLElement>(".mdmark-backlinks")
    .forEach((...[nav, i]) => {
      const title = nav.querySelector<HTMLElement>(".mdmark-backlinks-title");
      if (title) {
        title.id = `mdmark-backlinks-title-${String(base)}${i === 0 ? "" : `-${String(i)}`}`;
        nav.setAttribute("aria-labelledby", title.id);
      }
    });
};

/** ツールチップを単語の上か下（`placement` の側を先に、収まらなければ反対側）に、画面からはみ出さないよう配置する。行をまたぐ単語は、下なら最後の行、上なら最初の行に付ける */
const place = ({
  wrap,
  placement,
}: {
  wrap: HTMLElement;
  placement: TooltipPlacement;
}): void => {
  const rects = wrap.querySelector(".mdmark-term")?.getClientRects();
  const tip = wrap.querySelector<HTMLElement>(".mdmark-term-tip");
  const first = rects?.[0];
  const last = rects?.[rects.length - 1];
  if (!tip || !first || !last) {
    return;
  }
  tip.style.position = "fixed";
  const { width, height } = tip.getBoundingClientRect();
  const below =
    chooseTipSide({
      anchorTop: first.top,
      anchorBottom: last.bottom,
      height,
      gap: 0,
      viewportHeight: window.innerHeight,
      placement,
    }) === "bottom";
  wrap.classList.toggle(BELOW_CLASS, below);
  const anchor = below ? last : first;
  const left = Math.min(
    anchor.left,
    window.innerWidth - width - VIEWPORT_MARGIN_PX,
  );
  tip.style.top = `${String(below ? last.bottom : first.top - height)}px`;
  tip.style.bottom = "auto";
  tip.style.left = `${String(Math.max(left, VIEWPORT_MARGIN_PX))}px`;
};

/** 長い枠をフォーカスできるようにする属性 */
const FRAME_ATTRIBUTES = ["tabindex", "role", "aria-label"];

/** 縦にスクロールする枠の中に移れる要素が無ければ、キーボードでスクロールできるよう枠をフォーカスできるようにする */
const openFrame = (wrap: HTMLElement): void => {
  const frame = wrap.querySelector<HTMLElement>(".mdmark-term-tip-frame");
  if (
    !frame ||
    frame.scrollHeight <= frame.clientHeight ||
    contentsOf(frame).length > 0
  ) {
    return;
  }
  const word = wrap.querySelector(".mdmark-term")?.textContent ?? "";
  frame.setAttribute("tabindex", "0");
  frame.setAttribute("role", "group");
  frame.setAttribute("aria-label", `「${word}」の説明`);
};

/** 枠をフォーカスできるようにした属性を取り除く */
const closeFrame = (wrap: HTMLElement): void => {
  const frame = wrap.querySelector(".mdmark-term-tip-frame");
  for (const name of FRAME_ATTRIBUTES) {
    frame?.removeAttribute(name);
  }
};

/** ツールチップの配置した位置を削除する */
const clearPlace = (wrap: HTMLElement): void => {
  const tip = wrap.querySelector<HTMLElement>(".mdmark-term-tip");
  if (tip) {
    tip.style.position = "";
    tip.style.top = "";
    tip.style.bottom = "";
    tip.style.left = "";
  }
};

/** コピーのボタンの状態・中身と、同じ区分のスクリーンリーダー向けの要素の文字を適用する */
const setCopyState = ({
  button,
  state,
}: {
  button: HTMLElement;
  state: TermTipCopyState;
}): void => {
  button.dataset["state"] = state;
  button.innerHTML = renderTermTipCopy(state);
  const status = button
    .closest(".mdmark-term-tip-section")
    ?.querySelector(".mdmark-term-tip-status");
  if (status) {
    status.textContent =
      state === "idle" ? "" : `コマンドを${COMMAND_COPY_STATES[state].text}`;
  }
};

/** mount が描いた用語の下線に、ツールチップを開閉する操作を付け、削除する関数を返却する */
export const attachTermTips = ({
  root,
  placement,
}: {
  /** 描いた文書の要素 */
  root: HTMLElement;
  /** ツールチップを先に出す側 */
  placement: TooltipPlacement;
}): (() => void) => {
  attachCounter += 1;
  renumberIds({ root, base: attachCounter });
  const wraps = ownedElements<HTMLElement>({
    root,
    selector: ".mdmark-term-wrap",
  });
  const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  /** ツールチップを閉じ、配置した位置を削除する */
  const close = (wrap: HTMLElement): void => {
    clearTimeout(timers.get(wrap));
    wrap.classList.remove(OPEN_CLASS, BELOW_CLASS);
    closeFrame(wrap);
    clearPlace(wrap);
    unmarkTipCell(wrap);
  };
  /** ほかのツールチップを閉じてから開く。Esc で閉じた後は、単語を離れるまでもう一度開かない */
  const open = (wrap: HTMLElement): void => {
    clearTimeout(timers.get(wrap));
    if (wrap.classList.contains(DISMISSED_CLASS)) {
      return;
    }
    for (const other of wraps) {
      if (other !== wrap) {
        close(other);
      }
    }
    wrap.classList.add(OPEN_CLASS);
    markTipCell(wrap);
    place({ wrap, placement });
    openFrame(wrap);
  };
  /** ポインターもフォーカスも単語とツールチップを離れたら、少し待って閉じる */
  const closeLater = (wrap: HTMLElement): void => {
    clearTimeout(timers.get(wrap));
    timers.set(
      wrap,
      setTimeout(() => {
        if (wrap.matches(":hover, :focus-within")) {
          return;
        }
        close(wrap);
        wrap.classList.remove(DISMISSED_CLASS);
      }, CLOSE_DELAY_MS),
    );
  };

  /** 単語のタッチの `pointerdown`: 開閉を切り替える。閉じたときは `is-dismissed` を付け、続く `focusin` と、iOS の Safari が残す `:hover` の間の `pointerenter` でもう一度開かない */
  const toggleByTouch = ({
    wrap,
    event,
  }: {
    wrap: HTMLElement;
    event: PointerEvent;
  }): void => {
    if (
      event.pointerType !== "touch" ||
      !(event.target instanceof Element) ||
      !event.target.closest(".mdmark-term")
    ) {
      return;
    }
    if (wrap.classList.contains(OPEN_CLASS)) {
      close(wrap);
      wrap.classList.add(DISMISSED_CLASS);
    } else {
      wrap.classList.remove(DISMISSED_CLASS);
      open(wrap);
    }
  };

  const listeners = wraps.map((wrap) => {
    // タッチは `pointerenter`・`pointerleave` で開閉せず、単語の `pointerdown` で切り替える
    const handlers: Array<[string, (event: Event) => void]> = [
      [
        "pointerenter",
        (event) => {
          if ((event as PointerEvent).pointerType !== "touch") {
            open(wrap);
          }
        },
      ],
      [
        "pointerleave",
        (event) => {
          if ((event as PointerEvent).pointerType !== "touch") {
            closeLater(wrap);
          }
        },
      ],
      [
        "pointerdown",
        (event) => {
          toggleByTouch({ wrap, event: event as PointerEvent });
        },
      ],
      [
        "focusin",
        () => {
          open(wrap);
        },
      ],
      [
        "focusout",
        () => {
          closeLater(wrap);
        },
      ],
    ];
    for (const [type, handler] of handlers) {
      wrap.addEventListener(type, handler);
    }
    return { wrap, handlers };
  });

  /** Esc: 開いているツールチップを閉じる。フォーカスは単語に残し、ツールチップの中のリンクにあったときは単語へ戻す */
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") {
      return;
    }
    for (const wrap of wraps) {
      if (!wrap.classList.contains(OPEN_CLASS)) {
        continue;
      }
      const tip = wrap.querySelector(".mdmark-term-tip");
      if (tip?.contains(document.activeElement)) {
        wrap.querySelector<HTMLElement>(".mdmark-term")?.focus();
      }
      close(wrap);
      wrap.classList.add(DISMISSED_CLASS);
    }
  };
  /** 開いている単語の枠（単語とツールチップ）の外の `pointerdown`: 閉じて `is-dismissed` を付ける。iOS の Safari はタップした単語に `:hover` を残し、`pointerleave`・`focusout` だけでは閉じず、単語に残る `:hover`・`:focus-within` では CSS がツールチップを出し続けるため。単語の `pointerdown` より先に受けるため、キャプチャーフェーズで受ける */
  const onPointerdown = (event: PointerEvent): void => {
    if (!(event.target instanceof Node)) {
      return;
    }
    for (const wrap of wraps) {
      if (wrap.classList.contains(OPEN_CLASS) && !wrap.contains(event.target)) {
        close(wrap);
        wrap.classList.add(DISMISSED_CLASS);
      }
    }
  };
  /** 画面のスクロールと幅の変化: 開いているツールチップを単語に付いて動かす */
  const placeOpen = (): void => {
    for (const wrap of wraps) {
      if (wrap.classList.contains(OPEN_CLASS)) {
        place({ wrap, placement });
      }
    }
  };
  /** 印刷の前: 開いているツールチップを閉じる */
  const closeAll = (): void => {
    for (const wrap of wraps) {
      close(wrap);
    }
  };
  /** コマンドのコピーのボタン: 同じ区分のコマンドをクリップボードへ書き込み、ボタンとスクリーンリーダー向けの要素で通知する */
  const copyTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const copyOnClick = async (event: Event): Promise<void> => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("button.mdmark-term-tip-copy")
        : null;
    if (!button || !ownsElement({ root, element: button })) {
      return;
    }
    clearTimeout(copyTimers.get(button));
    const command =
      button.closest(".mdmark-term-tip-command")?.querySelector("code")
        ?.textContent ?? "";
    if (await copyText(command)) {
      setCopyState({ button, state: "copied" });
      copyTimers.set(
        button,
        setTimeout(() => {
          setCopyState({ button, state: "idle" });
        }, COPIED_NOTICE_MS),
      );
    } else {
      setCopyState({ button, state: "failed" });
    }
  };
  /** 押したボタンのコマンドの写しを始める（写し終えるのは待たない） */
  const onCopyClick = (event: Event): void => {
    void copyOnClick(event);
  };
  root.addEventListener("click", onCopyClick);
  document.addEventListener("keydown", onKeydown);
  document.addEventListener("pointerdown", onPointerdown, { capture: true });
  window.addEventListener("scroll", placeOpen, {
    capture: true,
    passive: true,
  });
  window.addEventListener("resize", placeOpen);
  window.addEventListener("beforeprint", closeAll);

  return () => {
    root.removeEventListener("click", onCopyClick);
    for (const timer of copyTimers.values()) {
      clearTimeout(timer);
    }
    document.removeEventListener("keydown", onKeydown);
    document.removeEventListener("pointerdown", onPointerdown, {
      capture: true,
    });
    window.removeEventListener("scroll", placeOpen, { capture: true });
    window.removeEventListener("resize", placeOpen);
    window.removeEventListener("beforeprint", closeAll);
    for (const { wrap, handlers } of listeners) {
      for (const [type, handler] of handlers) {
        wrap.removeEventListener(type, handler);
      }
      close(wrap);
      wrap.classList.remove(DISMISSED_CLASS);
    }
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
  };
};
