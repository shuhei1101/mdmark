import { createRequire } from "node:module";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import { expect, inject, onTestFinished } from "vitest";
import { toRgb } from "./colors.ts";
import { CONNECT_TIMEOUT_MS } from "./storybook-setup.ts";

export { toRgb };

// ストーリーを開く画面の大きさ（狭い幅で折り返しを確認する）
const VIEWPORT = { width: 420, height: 360 };

/** ストーリーを開く画面の大きさ */
export type Viewport = { width: number; height: number };

/** テストファイルの間で使用する、共有の Chromium への接続と切断 */
export const createBrowserHolder = (): {
  launch: () => Promise<void>;
  close: () => Promise<void>;
  openStory: (args: {
    id: string;
    viewport?: Viewport | undefined;
  }) => Promise<Page>;
} => {
  let browser: Browser | undefined;
  return {
    // storybook-setup.ts がプロジェクトで 1 つ起動し、温めを済ませた Chromium に接続する
    launch: async () => {
      browser = await chromium.connect(inject("browserWsEndpoint"), {
        timeout: CONNECT_TIMEOUT_MS,
      });
    },
    // 接続だけを切る（Chromium は storybook-setup.ts が閉じる）
    close: async () => {
      await browser?.close();
    },
    // ストーリーを単独で開き、部品が描かれるまで待つ。開いたページはテストの終わりに閉じる
    openStory: async ({ id, viewport = VIEWPORT }) => {
      if (!browser) {
        throw new Error("ブラウザに接続していない");
      }
      const page = await browser.newPage({ viewport });
      // テストの中で閉じたページを閉じ直しても失敗しない
      onTestFinished(() => page.close());
      await page.goto(
        `${inject("storybookUrl")}/iframe.html?id=${id}&viewMode=story`,
      );
      // 部品の HTML のストーリーは `.mdmark`、VS Code の React の部品は `.mdmark-panel-part` を根に持つ
      await page.waitForSelector(
        "#storybook-root .mdmark, #storybook-root .mdmark-panel-part",
      );
      return page;
    },
  };
};

/** 色の式（CSS 変数・color-mix など）を、ページの中で解決した computed の色の文字列にする */
export const resolveColor = ({
  page,
  expression,
}: {
  page: Page;
  expression: string;
}): Promise<string> => {
  return page.evaluate((value) => {
    const probe = document.createElement("div");
    probe.style.color = value;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, expression);
};

/** ページ座標の細い帯を撮り、指定した色（`rgb(r, g, b)`）と同じ色の画素の数を返却する */
export const countColorPixels = async ({
  color,
  page,
  clip,
}: {
  page: Page;
  clip: { x: number; y: number; width: number; height: number };
  color: string;
}): Promise<number> => {
  const target = (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  const png = await page.screenshot({
    clip,
    fullPage: true,
  });
  return page.evaluate(
    async ({ data, rgb }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      context?.drawImage(image, 0, 0);
      const pixels = context?.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let index = 0; index < (pixels?.data.length ?? 0); index += 4) {
        // 圧縮や端数の位置で 1〜2 ずれた画素も同じ色として数える
        const near = rgb.every(
          (...[value, channel]) =>
            Math.abs((pixels?.data[index + channel] ?? 0) - value) <= 2,
        );
        if (near) {
          count += 1;
        }
      }
      return count;
    },
    { data: png.toString("base64"), rgb: target },
  );
};

/** ページが横にはみ出しているか（横スクロールが出るか） */
export const pageOverflows = (page: Page): Promise<boolean> => {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
};

/** 色の式を、`selector` に該当する要素の中で解決した computed の色の文字列にする（`.mdmark` の中だけで決まる CSS 変数を解決する） */
export const resolveColorIn = ({
  page,
  selector,
  expression,
}: {
  page: Page;
  selector: string;
  expression: string;
}): Promise<string> => {
  return page.evaluate(
    ({ selector, value }) => {
      const host = document.querySelector(selector) ?? document.body;
      const probe = document.createElement("span");
      probe.style.color = value;
      host.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    },
    { selector, value: expression },
  );
};

/** 2 つの `rgb(r, g, b)`（または `color(srgb r g b)`）の色のコントラスト比（WCAG 2） */
export const contrastRatio = ({
  first,
  second,
}: {
  first: string;
  second: string;
}): number => {
  const luminance = (color: string) => {
    const [r, g, b] = (toRgb(color).match(/[\d.]+/g) ?? [])
      .slice(0, 3)
      .map((value) => {
        const channel = Number(value) / 255;
        return channel <= 0.03928
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  };
  const [light, dark] = [luminance(first), luminance(second)].sort(
    (...[a, b]) => b - a,
  );
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

/** `selector` に該当する要素のうち表示した文字を持つものごとの、文字の色（SVG の文字は `fill`）と、その下の面（透明なら外側の要素の面）の色のコントラスト比 */
export const textContrastsOf = async ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<{ id: string; ratio: number }[]> => {
  const pairs = await page.locator(selector).evaluateAll((elements) => {
    // computed の色（`rgb()`・`rgba()`・`color(srgb …)`）を、`rgb(r, g, b)` と不透明度にする
    const channels = (color: string): { rgb: string; alpha: number } => {
      const values = (color.match(/[\d.]+/g) ?? []).map(Number);
      const scale = color.startsWith("color(") ? 255 : 1;
      const [r = 0, g = 0, b = 0] = values.map((value) => value * scale);
      const translucent = color.includes("/") || color.startsWith("rgba");
      return {
        rgb: `rgb(${String(r)}, ${String(g)}, ${String(b)})`,
        alpha: translucent ? (values[3] ?? 1) : 1,
      };
    };
    // 文字の要素（ノードは名前の要素、ほかは要素そのもの）
    const textOf = (element: Element): Element =>
      element.querySelector(".mdmark-diagram-node-name") ?? element;
    // 文字の色（SVG の文字は fill）
    const inkOf = (text: Element): string =>
      channels(
        text instanceof SVGElement
          ? getComputedStyle(text).fill
          : getComputedStyle(text).color,
      ).rgb;
    // 要素の下の面の色（透明なら外側の要素の面。全て透明なら白）
    const surfaceOf = (element: Element): string => {
      let surface: Element | null = element;
      let background = channels(getComputedStyle(element).backgroundColor);
      while (background.alpha === 0 && surface.parentElement) {
        surface = surface.parentElement;
        background = channels(getComputedStyle(surface).backgroundColor);
      }
      return background.alpha === 0 ? "rgb(255, 255, 255)" : background.rgb;
    };
    const idOf = (element: Element): string =>
      ["data-node", "data-group", "data-wire", "data-wire-mark"]
        .map((name) => element.getAttribute(name))
        .find((value) => value !== null) ?? "";
    return elements
      .filter((element) => {
        const text = textOf(element);
        return text.checkVisibility() && text.textContent.trim() !== "";
      })
      .map((element) => ({
        id: idOf(element),
        text: inkOf(textOf(element)),
        surface: surfaceOf(element),
      }));
  });
  return pairs.map(({ id, text, surface }) => ({
    id,
    ratio: contrastRatio({ first: text, second: surface }),
  }));
};

/** 色の式を、明るい配色の `.mdmark` の中で解決した computed の色の文字列にする */
export const resolveLightColor = ({
  page,
  expression,
}: {
  page: Page;
  expression: string;
}): Promise<string> => {
  return page.evaluate((value) => {
    const host = document.createElement("div");
    host.className = "mdmark mdmark-theme-light";
    const probe = document.createElement("span");
    probe.style.color = value;
    host.append(probe);
    document.body.append(host);
    const resolved = getComputedStyle(probe).color;
    host.remove();
    return resolved;
  }, expression);
};

/** map の閉じたグループの、ノード・タイトルの行・数の行の矩形と数の行の文字 */
export const closedGroupRows = ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}) => {
  return page.locator(selector).evaluate((element) => {
    const box = (target: Element | null) => {
      const rect = target?.getBoundingClientRect();
      return {
        top: rect?.top ?? Number.NaN,
        bottom: rect?.bottom ?? Number.NaN,
        left: rect?.left ?? Number.NaN,
        right: rect?.right ?? Number.NaN,
      };
    };
    const count = element.querySelector(".map-closed-count");
    return {
      node: box(element),
      head: box(element.querySelector(".map-group-head")),
      count: box(count),
      text: count?.textContent ?? "",
    };
  });
};

/** 閉じたグループのタイトルの行の下に数の行があり、2 つの行が重ならず、どちらもノードに収まるかを確かめる */
export const expectCountBelowTitle = async ({
  page,
  selector,
  text,
}: {
  page: Page;
  selector: string;
  text: string;
}): Promise<void> => {
  const rows = await closedGroupRows({ page, selector });
  expect(rows.text).toBe(text);
  expect(rows.count.top).toBeGreaterThanOrEqual(rows.head.bottom - 0.5);
  expect(rows.head.top).toBeGreaterThanOrEqual(rows.node.top - 0.5);
  expect(rows.count.bottom).toBeLessThanOrEqual(rows.node.bottom + 0.5);
};

/** 要素の矩形（ページの座標） */
export type Box = { left: number; top: number; right: number; bottom: number };

/** 辺が接するだけは重ならない扱いで、2 つの矩形が重なるか */
export const overlaps = ({ a, b }: { a: Box; b: Box }): boolean =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

/** 押せる要素の大きさの下限（WCAG 2.5.8・axe の target-size） */
export const MIN_TARGET_SIZE = 24;

/** セレクタに該当する押せる要素が 1 つ以上あり、どれも幅と高さが MIN_TARGET_SIZE 以上かを確認する */
export const expectTargetSize = async ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}): Promise<void> => {
  const sizes = await page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return { width: box.width, height: box.height };
    }),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const size of sizes) {
    expect(size.width).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
    expect(size.height).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
  }
};

/** map の図の、同じ向きの区間が同じ直線の上で重なる 2 本の線の組（「{線} と {線}」。同じ点から出る・入る線の端の区間は除く） */
export const mapWireOverlaps = (page: Page): Promise<string[]> => {
  return page
    .locator("path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) => {
      // ブラウザで実行する関数のため、テストの import（defined）を参照できない
      const must = <T>(value: T | undefined): T => {
        if (value === undefined) {
          throw new Error("値がありません");
        }
        return value;
      };
      type Segment = {
        wire: string;
        from: [number, number];
        to: [number, number];
      };
      const pointsOf = (path: Element) =>
        [
          ...(path.getAttribute("d") ?? "").matchAll(
            /[ML](-?[\d.]+)[ ,](-?[\d.]+)/g,
          ),
        ].map(
          (match) =>
            [Number(match[1]), Number(match[2])] satisfies [number, number],
        );
      const ends = new Map<string, number>();
      for (const points of paths.map(pointsOf))
        for (const end of [points[0], points.at(-1)])
          if (end) ends.set(String(end), (ends.get(String(end)) ?? 0) + 1);
      const sharedEnd = (end: [number, number]) =>
        (ends.get(String(end)) ?? 0) > 1;
      const segments: Segment[] = paths.flatMap((path) => {
        const points = pointsOf(path);
        const last = points.length - 2;
        return points
          .slice(1)
          .map((...[to, index]) => ({
            wire: path.getAttribute("data-wire") ?? "",
            from: must(points[index]) satisfies [number, number],
            to,
            index,
          }))
          .filter(
            (segment) =>
              !(segment.index === 0 && sharedEnd(must(segment.from))) &&
              !(segment.index === last && sharedEnd(segment.to)),
          );
      });
      const axisOf = (s: Segment): number | undefined => {
        if (s.from[1] === s.to[1] && s.from[0] !== s.to[0]) return 0;
        if (s.from[0] === s.to[0] && s.from[1] !== s.to[1]) return 1;
        return undefined;
      };
      const overlap = ({ a, b }: { a: Segment; b: Segment }): number => {
        const axis = axisOf(a);
        if (axis === undefined || axis !== axisOf(b)) return 0;
        const other = 1 - axis;
        if (Math.abs(must(a.from[other]) - must(b.from[other])) > 0.5) return 0;
        const low = (s: Segment) =>
          Math.min(must(s.from[axis]), must(s.to[axis]));
        const high = (s: Segment) =>
          Math.max(must(s.from[axis]), must(s.to[axis]));
        return Math.min(high(a), high(b)) - Math.max(low(a), low(b));
      };
      const pairs = new Set<string>();
      for (const [index, a] of segments.entries())
        for (const b of segments.slice(index + 1))
          if (a.wire !== b.wire && overlap({ a, b }) > 1)
            pairs.add(`${a.wire} と ${b.wire}`);
      return [...pairs];
    });
};

/** axe-core の検査の結果のうち、使用する項目の型 */
type AxeResult = {
  violations: Array<{
    nodes: Array<{ target: string[]; failureSummary?: string }>;
  }>;
};

/** ページに読み込んだ axe-core の、使用する関数だけの型 */
type Axe = {
  run: (...args: [context: Element, options: object]) => Promise<AxeResult>;
};

/** ページに axe-core を読み込み、`selector` の要素の中の、`rule` の違反の要素（`target` のセレクタと説明）を返却する */
export const axeViolationsIn = async ({
  page,
  selector,
  rule,
}: {
  page: Page;
  selector: string;
  rule: string;
}): Promise<string[]> => {
  const path = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  await page.addScriptTag({ path });
  return page.evaluate(
    async (target) => {
      const axe: unknown = Reflect.get(window, "axe");
      const isAxe = (value: unknown): value is Axe =>
        typeof value === "object" &&
        value !== null &&
        typeof Reflect.get(value, "run") === "function";
      if (!isAxe(axe)) throw new Error("axe-core が読み込まれていない");
      const root = document.querySelector(target.selector);
      if (!root) throw new Error(`要素が無い: ${target.selector}`);
      /** 検査する。Storybook の a11y の検査が同じ axe を実行中なら、終わるまで最大 10 秒待つ */
      const check = async (left: number): Promise<AxeResult> => {
        try {
          return await axe.run(root, {
            runOnly: { type: "rule", values: [target.rule] },
          });
        } catch (error) {
          if (left === 0 || !String(error).includes("already running"))
            throw error;
          await new Promise((resolve) => setTimeout(resolve, 100));
          return check(left - 1);
        }
      };
      const result = await check(100);
      return result.violations.flatMap((violation) =>
        violation.nodes.map(
          (node) => `${node.target.join(" ")} ${node.failureSummary ?? ""}`,
        ),
      );
    },
    { selector, rule },
  );
};

/** 図の中身（`.mdmark-diagram-stage`）の target-size の違反の要素を返却する */
export const targetSizeViolations = (page: Page): Promise<string[]> =>
  axeViolationsIn({
    page,
    selector: ".mdmark-diagram-stage",
    rule: "target-size",
  });

/** 線のラベルが、ノード・多重度の文字・ほかのラベルと 1px を超えて重なる組の名前と、描いたラベルの数。`except` に該当する文字のラベルは、ノードとの重なりを数えない */
export const wireLabelOverlaps = ({
  page,
  except = "",
}: {
  page: Page;
  except?: string;
}): Promise<{ count: number; hits: string[] }> =>
  page.evaluate((excepted) => {
    const boxesOf = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)]
        .filter((item) => item.checkVisibility({ visibilityProperty: true }))
        .map((item) => ({
          name: item.dataset["node"] ?? item.textContent,
          box: item.getBoundingClientRect(),
        }));
    const labels = boxesOf(
      ".mdmark-diagram-label, .map-er-label, .map-state-loop-label",
    );
    const obstacles = boxesOf(
      ".mdmark-diagram-stage [data-node], .map-er-cardinality",
    );
    const hits = labels.flatMap((...[a, index]) =>
      [
        ...(excepted !== "" && a.name.includes(excepted) ? [] : obstacles),
        ...labels.slice(index + 1),
      ]
        .filter(
          (b) =>
            Math.min(a.box.right, b.box.right) -
              Math.max(a.box.left, b.box.left) >
              1 &&
            Math.min(a.box.bottom, b.box.bottom) -
              Math.max(a.box.top, b.box.top) >
              1,
        )
        .map((b) => `${a.name} と ${b.name}`),
    );
    return { count: labels.length, hits };
  }, except);

/** ラベルを描かない線の押せる帯が、ラベルで始まるツールチップの持ち主であることを確認する */
export const expectLabelInTooltip = async ({
  page,
  label,
}: {
  page: Page;
  label: string;
}): Promise<void> => {
  await expect(wireLabelOverlaps({ page })).resolves.toEqual({
    count: 0,
    hits: [],
  });
  // ストーリーは操作を付けない HTML のため、閉じたツールチップの中身で確認する
  await expect(
    page.locator(".map-wire-hit [data-tip-owner]").count(),
  ).resolves.toBe(1);
  const tips = await page.locator('[role="tooltip"]').allTextContents();
  expect(tips.filter((tip) => tip.startsWith(label))).toHaveLength(1);
};

/** 要素の中の文字の行の数と、装飾の要素の 1 行ごとの最大の高さと文字の行の高さを読む。続けて行内のコードを除く装飾を取り除き、文字のみの場合の行の数も読む */
export const inlineMarkupLines = (
  target: Locator,
): Promise<{
  marked: number;
  plain: number;
  tallest: number;
  lineHeight: number;
}> =>
  target.evaluate((element) => {
    const countLines = (): number => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const boxes = [...range.getClientRects()]
        .filter(({ width }) => width > 0)
        .sort((...[a, b]) => a.bottom - b.bottom);
      // 行内のコードは文字の大きさが違うため、縦に重なる矩形を 1 行と数える
      let bottom = Number.NEGATIVE_INFINITY;
      return boxes.filter((box) => {
        const starts = (box.top + box.bottom) / 2 > bottom;
        if (starts) bottom = box.bottom;
        return starts;
      }).length;
    };
    const marked = countLines();
    const heights = [
      ...element.querySelectorAll("strong, code, a, mark"),
    ].flatMap((part) => [...part.getClientRects()].map(({ height }) => height));
    const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
    // 行内のコードは余白の分だけ幅が広いため、比べる側にも残す
    for (const part of element.querySelectorAll("strong, a, mark")) {
      part.replaceWith(...part.childNodes);
    }
    element.normalize();
    return {
      marked,
      plain: countLines(),
      tallest: Math.max(...heights),
      lineHeight,
    };
  });
