import { afterEach, expect, inject, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import {
  defined,
  isString,
  objectOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import { preloadParts } from "../part-modules.ts";
import {
  expectFocusAfter,
  type FocusCase,
  placeAfter,
  selectIn,
} from "./focus-check.ts";

/** map の図のカスタム要素のプロパティ */
type MapElement = HTMLElement & {
  source?: unknown;
  data?: unknown;
  options?: unknown;
};

/** ノード 3 つ（`api`・`db`・`ui`）と線 2 本の構成図 */
const SOURCE = "flowchart LR\n  ui[画面] --> api[API]\n  api --> db[(DB)]\n";

const placed: HTMLElement[] = [];
let built: Promise<unknown> | undefined;
let stylesheetLoaded: Promise<void> | undefined;

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
  window.getSelection()?.removeAllRanges();
  sessionStorage.clear();
});

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string =>
  `/@fs${inject("builtRoot")}/dist/${file}`;

/** ビルドした CSS と JS を 1 度だけ読み込み、部品のカスタム要素を登録した状態にする */
const loadBuilt = async (): Promise<void> => {
  stylesheetLoaded ??= new Promise((...[resolve, reject]) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = distUrl("index.css");
    link.onload = () => {
      resolve();
    };
    link.onerror = reject;
    document.head.append(link);
  });
  await stylesheetLoaded;
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await built;
  await preloadParts(["map.js"]);
};

/** 要素をページに配置し、後ろに文字 `後ろの段落` の `p` を続ける */
const place = <T extends HTMLElement>(element: T): T => {
  const wrapper = document.createElement("div");
  const after = document.createElement("p");
  after.className = "after";
  after.textContent = "後ろの段落";
  wrapper.append(element, after);
  document.body.append(wrapper);
  placed.push(wrapper);
  return element;
};

/** 図か通知ブロックを描き終えるまで待つ */
const settled = async (element: HTMLElement): Promise<void> => {
  await vi.waitFor(() => {
    expect(
      element.querySelector('figure.mdmark-diagram[data-diagram="map"]') ??
        element.querySelector(".mdmark-notice"),
    ).not.toBeNull();
  });
};

/** 要素の中央をポインターで押す */
const press = (target: Element): void => {
  const box = target.getBoundingClientRect();
  const point = {
    bubbles: true,
    pointerId: 1,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  target.dispatchEvent(new PointerEvent("pointerdown", point));
  window.dispatchEvent(new PointerEvent("pointerup", point));
  target.dispatchEvent(new MouseEvent("click", point));
};

/** 値が無ければ、無いものの名前で例外を投げる */
const must = <T>({
  value,
  what,
}: {
  value: T | null | undefined;
  what: string;
}): T => {
  if (value === null || value === undefined) {
    throw new Error(`${what}が無い`);
  }
  return value;
};

// Mermaid と補足から構成図を描き、ノードを押すとノードの ID を持つノードの押下のイベントを送信する（正常系）
test("test_normal", async () => {
  // 準備
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-map") satisfies MapElement,
  );
  const ids: string[] = [];
  element.addEventListener("mdmark-node-click", (event) => {
    ids.push(event.detail.id);
  });
  element.source = SOURCE;
  element.data = { version: 1, notes: { api: { text: "認証を受け持つ" } } };
  element.options = { title: "全体の構成" };
  // 実行
  await settled(element);
  // 検証: 図の枠とノード・線
  const figure = must({
    value: element.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    what: "map の図",
  });
  expect(figure.querySelector(".mdmark-diagram-title")?.textContent).toContain(
    "全体の構成",
  );
  expect(
    figure.querySelectorAll(".mdmark-diagram-node[data-node]"),
  ).toHaveLength(3);
  expect(figure.querySelectorAll(".map-wire-hit[data-wire]")).toHaveLength(2);
  // 検証: api のノードにポインターを重ねると補足の説明のツールチップが出る
  const apiNode = must({
    value: figure.querySelector<HTMLElement>(
      '.mdmark-diagram-node[data-node="api"]',
    ),
    what: "api のノード",
  });
  await userEvent.hover(apiNode);
  const info = apiNode.querySelector<HTMLElement>(".mdmark-diagram-info");
  if (info) {
    await userEvent.hover(info);
  }
  await vi.waitFor(() => {
    expect(
      [...figure.querySelectorAll<HTMLElement>('[role="tooltip"]')].some(
        (tip) => !tip.hidden && tip.textContent.includes("認証を受け持つ"),
      ),
    ).toBe(true);
  });
  // 実行: api のノードを押す
  const node = must({
    value: figure.querySelector('.mdmark-diagram-node[data-node="api"]'),
    what: "api のノード",
  });
  press(node);
  // 検証
  expect(ids).toEqual(["api"]);
  expect(node.hasAttribute("data-selected")).toBe(true);
  // 実行: フォーカスして Enter を押す
  must({
    value: figure.querySelector<HTMLElement>(
      '[data-node="api"] > .mdmark-diagram-node-hit',
    ),
    what: "api のノードの押せる要素",
  }).focus();
  await userEvent.keyboard("{Enter}");
  // 検証
  expect(ids).toEqual(["api", "api"]);
  // 実行: 拡大・縮小のボタンと線を押す
  for (const tool of ["in", "out"]) {
    must({
      value: figure.querySelector<HTMLButtonElement>(`[data-tool="${tool}"]`),
      what: `${tool} のボタン`,
    }).click();
  }
  press(
    must({
      value: figure.querySelector('.map-wire-hit[data-wire="ui->api"]'),
      what: "線",
    }),
  );
  // 検証: 届かない
  expect(ids).toEqual(["api", "api"]);
});

// Mermaid を読み込めないか指定に誤りがあると、例外を投げずに通知ブロックを配置する（異常系）
test("test_error_when_data_invalid", async () => {
  // 準備
  await loadBuilt();
  const cases: Array<{ assign: (element: MapElement) => void; name: string }> =
    [
      {
        assign: (element) => {
          element.source = 'pie title 内訳\n  "A" : 1\n';
        },
        name: "source",
      },
      {
        assign: (element) => {
          element.source = SOURCE;
          element.options = { collapse: { open: false } };
        },
        name: "options.collapse",
      },
      {
        assign: (element) => {
          element.source = SOURCE;
          element.options = { fill: "yes" };
        },
        name: "options.fill",
      },
    ];
  for (const { assign, name } of cases) {
    const element = place(
      document.createElement("mdmark-map") satisfies MapElement,
    );
    // 実行
    expect(() => {
      assign(element);
    }).not.toThrow();
    await settled(element);
    // 検証
    const notice = element.querySelector(".mdmark-notice");
    expect(notice?.textContent).toContain("この図を表示できません");
    expect(notice?.innerHTML).toContain(`<code>${name}</code>`);
    expect(element.parentElement?.querySelector(".after")?.textContent).toBe(
      "後ろの段落",
    );
  }
});

/** 差分の今の図（`cache` を追加し `db` を削除した構成） */
const DIFF_SOURCE =
  "flowchart LR\n  screen[画面] --> api[API]\n  api --> cache[(キャッシュ)]\n";
/** 差分の変更前の図 */
const DIFF_BEFORE =
  "flowchart LR\n  screen[画面] --> api[API]\n  api --> db[(DB)]\n";

/** 図の枠の中で `data-change` が `change` の要素の `data-node`・`data-wire` */
const changed = ({
  root,
  change,
}: {
  root: Element;
  change: string;
}): string[] => [
  ...new Set(
    [...root.querySelectorAll<HTMLElement>(`[data-change="${change}"]`)]
      .map((item) => item.dataset["node"] ?? item.dataset["wire"] ?? "")
      .filter((name) => name !== ""),
  ),
];

// 変更前の Mermaid を指定すると、追加・削除したノードと線を差分の外観で描き、図の枠の中に凡例を出す（正常系（差分を出す））
test("test_normal_when_diff_given", async () => {
  // 準備
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-map") satisfies MapElement,
  );
  // 実行
  element.source = DIFF_SOURCE;
  element.options = { title: "全体の構成", before: DIFF_BEFORE };
  await settled(element);
  // 検証
  const figure = must({
    value: element.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    what: "map の図",
  });
  expect(changed({ root: figure, change: "added" }).sort()).toEqual([
    "api->cache",
    "cache",
  ]);
  expect(changed({ root: figure, change: "removed" }).sort()).toEqual([
    "api->db",
    "db",
  ]);
  expect(figure.querySelector('[data-node="db"]')).not.toBeNull();
  const legend = must({
    value: figure.querySelector(".mdmark-diagram-legend"),
    what: "凡例",
  });
  expect(legend.querySelector('[data-sample="change-added"]')).not.toBeNull();
  expect(legend.querySelector('[data-sample="change-removed"]')).not.toBeNull();
  // 実行: 種類が違う before
  const other = place(
    document.createElement("mdmark-map") satisfies MapElement,
  );
  other.source = DIFF_SOURCE;
  other.options = { before: "sequenceDiagram\n  A->>B: 呼ぶ\n" };
  await settled(other);
  // 検証
  const otherFigure = must({
    value: other.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    what: "map の図",
  });
  const warning = must({
    value: other.querySelector(".mdmark-syntax-warning"),
    what: "記載の警告",
  });
  expect(
    warning.compareDocumentPosition(otherFigure) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(other.querySelector("[data-change]")).toBeNull();
  expect(other.querySelector('[data-sample="change-added"]')).toBeNull();
  expect(otherFigure.querySelector('[data-node="cache"]')).not.toBeNull();
});

/** 図の上でホイールを上へ回す wheel を送信し、既定の動作を止めたかを返却する */
const wheelUp = (target: Element): boolean => {
  const box = target.getBoundingClientRect();
  const event = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    deltaY: -120,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

/** 倍率のボタンの文字の数（%） */
const zoomPercent = (figure: Element): number =>
  Number.parseFloat(
    must({ value: figure.querySelector(".mdmark-diagram-zoom"), what: "倍率" })
      .textContent,
  );

// Raw のボタンで図と記法を切り替え、ホイールで拡大・縮小する（正常系（Raw とホイールの拡大））
test("test_normal_when_raw_and_wheel_enabled", async () => {
  // 準備
  await loadBuilt();
  const spacer = document.createElement("div");
  spacer.style.height = "2000px";
  const element = place(
    document.createElement("mdmark-map") satisfies MapElement,
  );
  element.after(spacer);
  element.source = SOURCE;
  element.options = { title: "全体の構成", raw: true, wheelZoom: true };
  await settled(element);
  const figure = must({
    value: element.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    what: "map の図",
  });
  const raw = must({
    value: figure.querySelector<HTMLButtonElement>(
      ".mdmark-diagram-tools .mdmark-code-raw",
    ),
    what: "Raw のボタン",
  });
  // 検証: 倍率の前の Raw のボタン
  expect(raw.textContent.trim()).toMatch(/^Raw/);
  expect(
    raw.compareDocumentPosition(
      must({
        value: figure.querySelector(".mdmark-diagram-zoom"),
        what: "倍率",
      }),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  // 実行・検証: Raw を押す
  raw.click();
  await vi.waitFor(() => {
    expect(raw.getAttribute("aria-pressed")).toBe("true");
  });
  const pre = must({
    value: figure.querySelector<HTMLElement>("pre.mdmark-diagram-raw"),
    what: "記法",
  });
  expect(pre.textContent.trimEnd()).toBe(SOURCE.trimEnd());
  expect(pre.getBoundingClientRect().height).toBeGreaterThan(0);
  const graphic = figure.querySelector<HTMLElement>(
    '.mdmark-diagram-node[data-node="api"]',
  );
  expect(graphic?.getBoundingClientRect().height ?? 0).toBe(0);
  // 実行・検証: もう一度押す
  raw.click();
  await vi.waitFor(() => {
    expect(raw.getAttribute("aria-pressed")).toBe("false");
  });
  expect(figure.querySelector("pre.mdmark-diagram-raw")).toBeNull();
  expect(
    figure
      .querySelector('.mdmark-diagram-node[data-node="api"]')
      ?.getBoundingClientRect().height ?? 0,
  ).toBeGreaterThan(0);
  // 実行・検証: ホイールで拡大する
  const node = must({
    value: figure.querySelector('.mdmark-diagram-node[data-node="api"]'),
    what: "api のノード",
  });
  const scrollY = window.scrollY;
  const prevented = wheelUp(node);
  await vi.waitFor(() => {
    expect(zoomPercent(figure)).toBeGreaterThan(100);
  });
  expect(prevented).toBe(true);
  expect(window.scrollY).toBe(scrollY);
  // 実行・検証: raw・wheelZoom を省いた要素
  const plain = place(
    document.createElement("mdmark-map") satisfies MapElement,
  );
  plain.source = SOURCE;
  plain.options = { title: "全体の構成" };
  await settled(plain);
  const plainFigure = must({
    value: plain.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    what: "map の図",
  });
  expect(plainFigure.querySelector(".mdmark-code-raw")).toBeNull();
  const before = zoomPercent(plainFigure);
  expect(
    wheelUp(
      must({
        value: plainFigure.querySelector(
          '.mdmark-diagram-node[data-node="api"]',
        ),
        what: "api のノード",
      }),
    ),
  ).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(zoomPercent(plainFigure)).toBe(before);
});

/** mermaid の図を描き終えるまでの待ちの上限（5MB の mermaid のモジュールを読み込む） */
const MERMAID_WAIT_MS = 60_000;
/** 配布物が既定で読み込む mermaid の URL の頭 */
const MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/";

/** ArrayBuffer を base64 の文字にする */
const toBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
};

/** jsDelivr の mermaid への要求を、結合テストの開発サーバーが配る同じ版の mermaid に差し替える。返却する関数で差し替えを削除する */
const serveMermaidLocally = async (): Promise<() => Promise<void>> => {
  const session = cdp();
  session.on("Fetch.requestPaused", (params: unknown) => {
    const { requestId, request } = checked({
      value: params,
      is: objectOf({
        required: {
          requestId: isString,
          request: objectOf({ required: { url: isString } }),
        },
      }),
    });
    const rest = request.url.slice(MERMAID_CDN.length);
    void fetch(`/fixtures/mermaid/map/${rest}`)
      .then((response) => response.arrayBuffer())
      .then((body) =>
        session.send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: "Content-Type", value: "text/javascript" },
            { name: "Access-Control-Allow-Origin", value: "*" },
          ],
          body: toBase64(body),
        }),
      );
  });
  await session.send("Fetch.enable", {
    patterns: [{ urlPattern: `${MERMAID_CDN}*` }],
  });
  return async () => {
    await session.send("Fetch.disable");
  };
};

// map が描かない種類を、代わりの表示に Mermaid を指定したときは mermaid の図で描く（正常系（描かない種類を Mermaid で描く））
test(
  "test_normal_when_unsupported_drawn_by_mermaid",
  async () => {
    // 準備
    await loadBuilt();
    const restore = await serveMermaidLocally();
    try {
      const element = place(
        document.createElement("mdmark-map") satisfies MapElement,
      );
      // 実行
      element.source =
        'pie title 内訳\n  "設計" : 3\n  "実装" : 5\n  "確認" : 2\n';
      element.options = { unsupported: "mermaid" };
      // 検証
      await vi.waitFor(
        () => {
          expect(
            element.querySelectorAll(
              "figure.mdmark-diagram svg path.pieCircle",
            ),
          ).toHaveLength(3);
        },
        { timeout: MERMAID_WAIT_MS },
      );
      expect(element.querySelectorAll("figure.mdmark-diagram")).toHaveLength(1);
      expect(element.querySelector(".mdmark-notice")).toBeNull();
    } finally {
      await restore();
    }
  },
  MERMAID_WAIT_MS + 10_000,
);

/** ノード 20 個を一列につないだ縦長の図 */
const TALL_SOURCE = `flowchart TB\n${Array.from(
  { length: 19 },
  (...[, index]) =>
    `  n${String(index)}[項目 ${String(index)}] --> n${String(index + 1)}[項目 ${String(index + 1)}]`,
).join("\n")}\n`;

/** 図の枠の中の表示する枠 */
const viewportIn = (element: Element): HTMLElement =>
  must({
    value: element.querySelector<HTMLElement>(
      '[role="group"][aria-roledescription="図"]',
    ),
    what: "表示する枠",
  });

/** 倍率の表示 */
const zoomTextIn = (element: Element): string =>
  must({
    value: element.querySelector<HTMLButtonElement>(
      'button[aria-label^="倍率"]',
    ),
    what: "倍率のボタン",
  }).textContent;

/** 図の中身に掛かる倍率（`transform` の `scale()`） */
const stageScaleIn = (element: Element): number =>
  Number.parseFloat(
    /scale\(([^)]+)\)/.exec(
      element.querySelector<HTMLElement>(".mdmark-diagram-stage")?.style
        .transform ?? "",
    )?.[1] ?? "NaN",
  );

/** 描き終えた図の枠を、配置と大きさが落ち着くまで待って返す */
const settledFigure = async (element: HTMLElement): Promise<HTMLElement> => {
  await settled(element);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return must({
    value: element.querySelector<HTMLElement>("figure.mdmark-diagram"),
    what: "図の枠",
  });
};

/** 表示する枠の中に図の全体が収まり、縦にも横にもスクロールできない */
const expectFits = (element: Element): void => {
  const viewport = viewportIn(element);
  const outer = viewport.getBoundingClientRect();
  const inner = must({
    value: viewport.querySelector<HTMLElement>(".mdmark-diagram-stage"),
    what: "図の中身",
  }).getBoundingClientRect();
  expect(inner.top).toBeGreaterThanOrEqual(outer.top - 1);
  expect(inner.bottom).toBeLessThanOrEqual(outer.bottom + 1);
  expect(inner.left).toBeGreaterThanOrEqual(outer.left - 1);
  expect(inner.right).toBeLessThanOrEqual(outer.right + 1);
  const style = getComputedStyle(viewport);
  expect(
    viewport.scrollHeight <= viewport.clientHeight + 1 ||
      style.overflowY === "hidden",
  ).toBe(true);
  expect(
    viewport.scrollWidth <= viewport.clientWidth + 1 ||
      style.overflowX === "hidden",
  ).toBe(true);
};

// fill: true のとき、図の枠を要素の高さいっぱいに広げ、図の全体を表示する枠の幅と高さの両方で収める倍率で描く（正常系（要素の高さいっぱいに描く））
test(
  "test_normal_when_fill_given",
  async () => {
    // 準備
    await loadBuilt();
    const restore = await serveMermaidLocally();
    try {
      for (const source of [SOURCE, TALL_SOURCE]) {
        const element = place(
          document.createElement("mdmark-map") satisfies MapElement,
        );
        element.style.width = "800px";
        element.style.height = "600px";
        // 実行
        element.source = source;
        element.options = { fill: true };
        // 検証
        const figure = await settledFigure(element);
        expect(getComputedStyle(element).display).toBe("flex");
        expect(getComputedStyle(element).flexDirection).toBe("column");
        const host = element.getBoundingClientRect();
        const frame = figure.getBoundingClientRect();
        expect(Math.abs(frame.top - host.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(frame.bottom - host.bottom)).toBeLessThanOrEqual(1);
        const viewport = viewportIn(element);
        const head = figure.querySelector(".mdmark-diagram-head");
        const legend = figure.querySelector(".mdmark-diagram-legend");
        const others =
          (head?.getBoundingClientRect().height ?? 0) +
          (legend?.getBoundingClientRect().height ?? 0);
        expect(viewport.getBoundingClientRect().height).toBeLessThanOrEqual(
          host.height - others,
        );
        expect(viewport.clientHeight).toBeGreaterThan(host.height / 2);
        expectFits(element);
        expect(zoomTextIn(element)).toBe("100%");
        expect(
          element.querySelector(".mdmark-diagram-resize:not([hidden])"),
        ).toBeNull();
      }
      // 実行: 縦長の図の要素の高さを 400px に変える
      const tall = defined(placed.at(-1)?.querySelector("mdmark-map"));
      const before = stageScaleIn(tall);
      tall.style.height = "400px";
      // 検証
      await vi.waitFor(() => {
        expect(stageScaleIn(tall)).toBeLessThan(before);
      });
      expect(zoomTextIn(tall)).toBe("100%");
      expectFits(tall);
      // 実行: 拡大のボタンを押してから高さを 500px に変える
      must({
        value: tall.querySelector<HTMLButtonElement>(
          'button[aria-label="拡大"]',
        ),
        what: "拡大のボタン",
      }).click();
      const zoomed = stageScaleIn(tall);
      tall.style.height = "500px";
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      // 検証: 倍率を保つ
      expect(stageScaleIn(tall)).toBeCloseTo(zoomed, 5);

      // 実行: 高さを指定しない要素と fill を省いた要素
      const loose = place(
        document.createElement("mdmark-map") satisfies MapElement,
      );
      loose.style.width = "800px";
      loose.source = TALL_SOURCE;
      loose.options = { fill: true };
      const plain = place(
        document.createElement("mdmark-map") satisfies MapElement,
      );
      plain.style.width = "800px";
      plain.source = TALL_SOURCE;
      // 検証
      await settledFigure(loose);
      await settledFigure(plain);
      expect(viewportIn(loose).clientHeight).toBe(
        viewportIn(plain).clientHeight,
      );
      expect(stageScaleIn(loose)).toBeCloseTo(stageScaleIn(plain), 5);

      // 実行: map が描かない種類
      const pie = place(
        document.createElement("mdmark-map") satisfies MapElement,
      );
      pie.style.width = "800px";
      pie.style.height = "600px";
      pie.source = 'pie title 内訳\n  "設計" : 3\n  "実装" : 5\n  "確認" : 2\n';
      pie.options = { fill: true, unsupported: "mermaid" };
      // 検証
      await vi.waitFor(
        () => {
          expect(
            pie.querySelectorAll("figure.mdmark-diagram svg path.pieCircle"),
          ).toHaveLength(3);
        },
        { timeout: MERMAID_WAIT_MS },
      );
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const pieFigure = must({
        value: pie.querySelector<HTMLElement>("figure.mdmark-diagram"),
        what: "図の枠",
      });
      expect(
        Math.abs(
          pieFigure.getBoundingClientRect().bottom -
            pie.getBoundingClientRect().bottom,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        pie.querySelector(".mdmark-diagram-resize:not([hidden])"),
      ).toBeNull();
    } finally {
      await restore();
    }
  },
  MERMAID_WAIT_MS + 20_000,
);

/** ノード `a`・`b` と、グループ `g1` の中の `c`。`a` から `b` への線が 2 本と、`b` から `c` への線が 1 本 */
const FOCUS_SOURCE = `flowchart LR
  a
  b
  subgraph g1 [中]
    c
  end
  a --> b
  a --> b
  b --> c
`;

/** 結合テストの開発サーバーが配る mermaid のモジュール */
const MERMAID_FIXTURE = "/fixtures/mermaid/focus/mermaid.esm.min.mjs";

/** 配布物の公開関数 `setPartModuleLoader` */
type LoaderModule = {
  setPartModuleLoader: (options: {
    name: "mermaid";
    loader: () => Promise<Record<string, unknown>>;
  }) => void;
};

// source・data の代入の前後で、ノード・線・グループ・図の枠の操作の要素のフォーカスを保つ（正常系（図のデータを代入し直してもフォーカスを保つ））
test(
  "test_normal_when_focus_kept_on_source_assigned_across_browsers",
  async () => {
    // 準備
    await loadBuilt();
    const element = place(
      document.createElement("mdmark-map") satisfies MapElement,
    );
    const outside = placeAfter(element);
    const clicks: string[] = [];
    element.addEventListener("mdmark-node-click", (event) => {
      clicks.push(event.detail.id);
    });
    const data = { version: 1, notes: { a: { text: "始めに実行する" } } };
    Object.assign(element, { source: FOCUS_SOURCE, data });
    await settled(element);
    const at = selectIn(element);
    const node = (id: string) =>
      at(`[data-node="${id}"] .mdmark-diagram-node-hit`);
    const wire = (id: string) =>
      at(`.map-wire-hit[data-wire="${id}"] [tabindex]`);
    const toggle = (id: string) =>
      at(`.map-group[data-group="${id}"] .map-disclosure`);
    const tool = (name: string) => at(`[data-tool="${name}"]`);
    const viewport = at(".mdmark-diagram-viewport");
    const check = (
      focusCase: Omit<FocusCase, "assign" | "replaced"> & { spec?: object },
    ): Promise<void> => {
      const { spec = { source: FOCUS_SOURCE, data }, ...rest } = focusCase;
      return expectFocusAfter({
        ...rest,
        assign: () => {
          Object.assign(element, spec);
        },
        replaced: at("figure.mdmark-diagram"),
      });
    };
    // 実行・検証: 同じ内容
    for (const [label, target] of Object.entries({
      説明のボタン: at('[data-node="a"] .mdmark-diagram-info'),
      線: wire("a->b#2"),
      開閉のボタン: toggle("g1"),
      倍率のボタン: tool("fit"),
      表示する枠: viewport,
      リサイズハンドル: at(".mdmark-diagram-resize"),
      ノード: node("b"),
    })) {
      await check({ label, from: target, to: target });
    }
    expect(clicks).toEqual([]);
    await userEvent.keyboard("{Enter}");
    expect(clicks).toEqual(["b"]);
    clicks.length = 0;
    // 実行・検証: 無くなったノード
    await check({
      label: "b を除く",
      from: node("b"),
      spec: {
        source: "flowchart LR\n  a\n  subgraph g1 [中]\n    c\n  end\n",
      },
      to: node("c"),
    });
    await check({
      label: "c を除く",
      spec: { source: "flowchart LR\n  a\n" },
      to: node("a"),
    });
    await check({
      label: "ノードが無い",
      spec: { source: "flowchart LR\n" },
      to: viewport,
    });
    // 実行・検証: 無くなった線
    await check({
      label: "元に戻す",
      from: () => outside,
      to: () => outside,
    });
    await check({
      label: "b --> c を除く",
      from: wire("b->c"),
      spec: { source: FOCUS_SOURCE.replace("  b --> c\n", "") },
      to: wire("a->b#2"),
    });
    await check({
      label: "線が無い",
      spec: { source: FOCUS_SOURCE.replaceAll(/^.*-->.*\n/gm, "") },
      to: viewport,
    });
    // 実行・検証: 閉じたグループの中のノードと、無くなったグループ
    await check({
      label: "g1 を閉じる",
      from: node("c"),
      spec: {
        source: FOCUS_SOURCE,
        data: { ...data, layout: { g1: { collapsed: true } } },
      },
      to: at('.map-closed-group[data-group="g1"] .map-group-title'),
    });
    await check({ label: "g1 を開く", from: () => outside, to: () => outside });
    await check({
      label: "g2 を残す",
      from: toggle("g1"),
      spec: {
        source: "flowchart LR\n  a\n  subgraph g2 [外]\n    b\n  end\n",
      },
      to: toggle("g2"),
    });
    await check({
      label: "グループが無い",
      spec: { source: "flowchart LR\n  a\n" },
      to: viewport,
    });
    // 実行・検証: パネルを開いた間のみ出るボタン
    press(tool("more")());
    await check({ label: "拡大", from: tool("in"), to: tool("more") });
    // 実行・検証: mermaid で描く種類
    const { setPartModuleLoader } = unchecked<LoaderModule>(await built);
    setPartModuleLoader({
      name: "mermaid",
      loader: () => import(/* @vite-ignore */ MERMAID_FIXTURE),
    });
    const pie = {
      source: 'pie\n  "設計" : 3\n  "実装" : 5\n',
      data: undefined,
      options: { unsupported: "mermaid" },
    };
    Object.assign(element, pie);
    await vi.waitFor(
      () => {
        expect(
          element.querySelector('figure[data-diagram="mermaid"]'),
        ).not.toBeNull();
      },
      { timeout: MERMAID_WAIT_MS },
    );
    await check({
      label: "mermaid の倍率のボタン",
      from: tool("fit"),
      spec: pie,
      to: tool("fit"),
    });
    expect(clicks).toEqual([]);
  },
  MERMAID_WAIT_MS * 2,
);
