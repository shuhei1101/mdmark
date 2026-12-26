import { expect } from "vitest";
import { page } from "vitest/browser";

/** スクロールする場所。`page` はページ、`smooth` は `scroll-behavior: smooth` を指定したページ、`box` は高さ 700px の `overflow: auto` の要素 */
export type ReadingPlace = "page" | "smooth" | "box";

/** 読んでいる箇所として上端を確認する、段落を後ろに並べた場所 */
export type Reading = {
  /** スクロールする場所 */
  target: HTMLElement;
  /** 段落を並べた要素 */
  after: HTMLElement;
  remove: () => void;
};

/** 後ろに並べる段落の数 */
const PARAGRAPHS = 60;
/** 位置を確認する画面の更新の回数 */
const FRAMES = 5;
/** 読んでいる箇所の位置の差の上限（px） */
const TOLERANCE = 1;

/** 段落 60 個の Markdown */
export const PARAGRAPHS_MARKDOWN = Array.from(
  { length: PARAGRAPHS },
  (...[, index]) => `本文の段落 ${String(index + 1)}。\n`,
).join("\n");

/** 画面を幅 414px・高さ 896px にして実行し、元の大きさへ戻す */
export const withPhoneViewport = async (
  run: () => Promise<void>,
): Promise<void> => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(414, 896);
  try {
    await run();
  } finally {
    window.scrollTo({ top: 0, behavior: "instant" });
    await page.viewport(original.width, original.height);
  }
};

/** 要素の後ろに段落 60 個を並べ、`place` のスクロールする場所に配置する */
export const placeForReading = ({
  elements,
  place,
}: {
  elements: HTMLElement[];
  place: ReadingPlace;
}): Reading => {
  const box = document.createElement("div");
  const after = document.createElement("div");
  for (let index = 0; index < PARAGRAPHS; index += 1) {
    const paragraph = document.createElement("p");
    paragraph.textContent = `後ろの段落 ${String(index + 1)}`;
    after.append(paragraph);
  }
  box.append(...elements, after);
  document.body.append(box);
  const root = document.documentElement;
  if (place === "box") {
    box.style.cssText = "height: 700px; overflow: auto";
  }
  if (place === "smooth") {
    root.style.scrollBehavior = "smooth";
  }
  return {
    target: place === "box" ? box : root,
    after,
    remove: () => {
      box.remove();
      root.style.removeProperty("scroll-behavior");
    },
  };
};

/** スクロールする場所の `style` の `overflow-anchor` */
export const anchorOf = (target: HTMLElement): string =>
  target.style.getPropertyValue("overflow-anchor");

/** 画面の次の更新を描き終えるまで待つ */
const nextPainted = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(undefined);
    });
  });

/** `parent` の直下の段落のうち、スクロールする場所の上端より下にある最初のもの */
const readParagraph = ({
  target,
  parent,
}: {
  target: HTMLElement;
  parent: ParentNode;
}): HTMLElement => {
  const edge =
    target === document.documentElement
      ? 0
      : target.getBoundingClientRect().top;
  const found = [...parent.querySelectorAll<HTMLElement>(":scope > p")].find(
    (paragraph) => paragraph.getBoundingClientRect().top >= edge,
  );
  if (!found) throw new Error("読んでいる段落が無い");
  return found;
};

/** `top` までスクロールし、`act` の前と、後の最初から 5 回目までの画面の更新で、`parent` の中の読んでいる段落の上端の位置が変わらず、`overflow-anchor` が元の値へ戻ることを確認する */
export const expectReadingKept = async ({
  label,
  target,
  parent,
  top = 1500,
  act,
}: {
  label: string;
  target: HTMLElement;
  /** 読んでいる段落の親。描き直しで段落が置き換わる場合も、同じ順番の段落で比べる */
  parent: () => ParentNode;
  top?: number;
  act: () => void;
}): Promise<void> => {
  // 前の描き直しの補正を終えてからスクロールする
  await nextPainted();
  target.scrollTo({ top, behavior: "instant" });
  await nextPainted();
  expect(target.scrollTop, `${label}（スクロール）`).toBeCloseTo(top, 0);
  const paragraph = readParagraph({ target, parent: parent() });
  const index = [...parent().querySelectorAll(":scope > p")].indexOf(paragraph);
  const before = paragraph.getBoundingClientRect().top;
  const anchor = anchorOf(target);
  // 実行
  act();
  // 検証
  for (let frame = 1; frame <= FRAMES; frame += 1) {
    await nextPainted();
    const now = parent().querySelectorAll(":scope > p").item(index);
    expect(
      Math.abs(now.getBoundingClientRect().top - before),
      `${label}（${String(frame)} 回目の更新）`,
    ).toBeLessThanOrEqual(TOLERANCE);
  }
  expect(anchorOf(target), `${label}（overflow-anchor）`).toBe(anchor);
};

/** `overflow-anchor` を指定する。機能の無いブラウザでは空のまま */
export const setAnchorAuto = (target: HTMLElement): void => {
  target.style.setProperty("overflow-anchor", "auto");
  expect(anchorOf(target)).toBe(
    CSS.supports("overflow-anchor", "auto") ? "auto" : "",
  );
};

/** カスタム要素を配置し、同じ内容と高さが変わる内容の代入の後に、読んでいる段落の位置を保つことを、`display` とスクロールする場所の組ごとに確認する */
export const expectElementReadingKept = async ({
  create,
  assigns,
}: {
  /** 要素を作り、最初の値を代入し、描き終えるのを待つ関数を返却する */
  create: () => { element: HTMLElement; drawn: () => Promise<void> };
  /** 代入。`taller` は高さが変わる代入 */
  assigns: Array<{
    label: string;
    taller?: boolean;
    assign: (element: HTMLElement) => void;
  }>;
}): Promise<void> => {
  await withPhoneViewport(async () => {
    for (const place of ["page", "box"] as const)
      for (const display of ["", "block"]) {
        const { element, drawn } = create();
        element.style.display = display;
        const reading = placeForReading({ elements: [element], place });
        try {
          await drawn();
          // 前のテストの指定が残っていると、ブラウザの表示位置の調整と重なる場合を確認できない
          expect(
            getComputedStyle(reading.target).getPropertyValue(
              "overflow-anchor",
            ),
            "ブラウザの表示位置の調整が有効",
          ).toBe(CSS.supports("overflow-anchor", "auto") ? "auto" : "");
          expect(anchorOf(reading.target)).toBe("");
          for (const { label, taller = false, assign } of assigns) {
            const name = `${place}・${display}・${label}`;
            const child = element.firstElementChild;
            const height = reading.target.scrollHeight;
            await expectReadingKept({
              label: name,
              target: reading.target,
              parent: () => reading.after,
              act: () => {
                assign(element);
              },
            });
            expect(child?.isConnected, `${name}（描き直し）`).toBe(false);
            expect(reading.target.scrollHeight !== height, name).toBe(taller);
          }
          // 実行・検証: 要素が画面の中にある間の、同じ内容の代入
          const [first] = assigns;
          if (!first) throw new Error("代入が無い");
          first.assign(element);
          await nextPainted();
          reading.target.scrollTo({ top: 40, behavior: "instant" });
          await nextPainted();
          first.assign(element);
          await nextPainted();
          expect(reading.target.scrollTop, `${place}・${display}・40`).toBe(40);
        } finally {
          reading.remove();
        }
      }
  });
};
