import { afterEach, expect, inject, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import type { MdmarkNodeClickDetail } from "../../../src/index.ts";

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
  stylesheetLoaded ??= new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = distUrl("index.css");
    link.onload = () => resolve();
    link.onerror = reject;
    document.head.append(link);
  });
  await stylesheetLoaded;
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await built;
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
  await vi.waitFor(() =>
    expect(
      element.querySelector('figure.mdmark-diagram[data-diagram="map"]') ??
        element.querySelector(".mdmark-notice"),
    ).not.toBeNull(),
  );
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
const must = <T>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) {
    throw new Error(`${what}が無い`);
  }
  return value;
};

// Mermaid と補足から構成図を描き、ノードを押すとノードの ID を持つノードの押下のイベントを送信する（正常系）
test("test_normal", async () => {
  // 準備
  await loadBuilt();
  const element = place(document.createElement("mdmark-map") as MapElement);
  const ids: string[] = [];
  element.addEventListener("mdmark-node-click", (event) => {
    ids.push((event as CustomEvent<MdmarkNodeClickDetail>).detail.id);
  });
  element.source = SOURCE;
  element.data = { version: 1, notes: { api: { text: "認証を受け持つ" } } };
  element.options = { title: "全体の構成" };
  // 実行
  await settled(element);
  // 検証: 図の枠とノード・線
  const figure = must(
    element.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    "map の図",
  );
  expect(figure.querySelector(".mdmark-diagram-title")?.textContent).toContain(
    "全体の構成",
  );
  expect(
    figure.querySelectorAll(".mdmark-diagram-node[data-node]"),
  ).toHaveLength(3);
  expect(figure.querySelectorAll(".map-wire-hit[data-wire]")).toHaveLength(2);
  // 検証: api のノードにポインターを重ねると補足の説明のツールチップが出る
  const apiNode = must(
    figure.querySelector<HTMLElement>('.mdmark-diagram-node[data-node="api"]'),
    "api のノード",
  );
  await userEvent.hover(apiNode);
  const info = apiNode.querySelector<HTMLElement>(".mdmark-diagram-info");
  if (info) {
    await userEvent.hover(info);
  }
  await vi.waitFor(() =>
    expect(
      [...figure.querySelectorAll<HTMLElement>('[role="tooltip"]')].some(
        (tip) => !tip.hidden && tip.textContent?.includes("認証を受け持つ"),
      ),
    ).toBe(true),
  );
  // 実行: api のノードを押す
  const node = must(
    figure.querySelector('.mdmark-diagram-node[data-node="api"]'),
    "api のノード",
  );
  press(node);
  // 検証
  expect(ids).toEqual(["api"]);
  expect(node.hasAttribute("data-selected")).toBe(true);
  // 実行: フォーカスして Enter を押す
  must(
    figure.querySelector<HTMLElement>(
      '[data-node="api"] > .mdmark-diagram-node-hit',
    ),
    "api のノードの押せる要素",
  ).focus();
  await userEvent.keyboard("{Enter}");
  // 検証
  expect(ids).toEqual(["api", "api"]);
  // 実行: 拡大・縮小のボタンと線を押す
  for (const tool of ["in", "out"]) {
    must(
      figure.querySelector<HTMLButtonElement>(`[data-tool="${tool}"]`),
      `${tool} のボタン`,
    ).click();
  }
  press(must(figure.querySelector('.map-wire-hit[data-wire="ui->api"]'), "線"));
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
    ];
  for (const { assign, name } of cases) {
    const element = place(document.createElement("mdmark-map") as MapElement);
    // 実行
    expect(() => assign(element)).not.toThrow();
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
const changed = (root: Element, change: string): string[] => [
  ...new Set(
    [...root.querySelectorAll<HTMLElement>(`[data-change="${change}"]`)]
      .map((item) => item.dataset.node ?? item.dataset.wire ?? "")
      .filter((name) => name !== ""),
  ),
];

// 変更前の Mermaid を指定すると、追加・削除したノードと線を差分の外観で描き、図の枠の中に凡例を出す（正常系（差分を出す））
test("test_normal_when_diff_given", async () => {
  // 準備
  await loadBuilt();
  const element = place(document.createElement("mdmark-map") as MapElement);
  // 実行
  element.source = DIFF_SOURCE;
  element.options = { title: "全体の構成", before: DIFF_BEFORE };
  await settled(element);
  // 検証
  const figure = must(
    element.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    "map の図",
  );
  expect(changed(figure, "added").sort()).toEqual(["api->cache", "cache"]);
  expect(changed(figure, "removed").sort()).toEqual(["api->db", "db"]);
  expect(figure.querySelector('[data-node="db"]')).not.toBeNull();
  const legend = must(figure.querySelector(".mdmark-diagram-legend"), "凡例");
  expect(legend.querySelector('[data-sample="change-added"]')).not.toBeNull();
  expect(legend.querySelector('[data-sample="change-removed"]')).not.toBeNull();
  // 実行: 種類が違う before
  const other = place(document.createElement("mdmark-map") as MapElement);
  other.source = DIFF_SOURCE;
  other.options = { before: "sequenceDiagram\n  A->>B: 呼ぶ\n" };
  await settled(other);
  // 検証
  const otherFigure = must(
    other.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    "map の図",
  );
  const warning = must(
    other.querySelector(".mdmark-syntax-warning"),
    "記載の警告",
  );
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
    must(figure.querySelector(".mdmark-diagram-zoom"), "倍率").textContent ??
      "",
  );

// Raw のボタンで図と記法を切り替え、ホイールで拡大・縮小する（正常系（Raw とホイールの拡大））
test("test_normal_when_raw_and_wheel_enabled", async () => {
  // 準備
  await loadBuilt();
  const spacer = document.createElement("div");
  spacer.style.height = "2000px";
  const element = place(document.createElement("mdmark-map") as MapElement);
  element.after(spacer);
  element.source = SOURCE;
  element.options = { title: "全体の構成", raw: true, wheelZoom: true };
  await settled(element);
  const figure = must(
    element.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    "map の図",
  );
  const raw = must(
    figure.querySelector<HTMLButtonElement>(
      ".mdmark-diagram-tools .mdmark-code-raw",
    ),
    "Raw のボタン",
  );
  // 検証: 倍率の前の Raw のボタン
  expect(raw.textContent?.trim()).toMatch(/^Raw/);
  expect(
    raw.compareDocumentPosition(
      must(figure.querySelector(".mdmark-diagram-zoom"), "倍率"),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  // 実行・検証: Raw を押す
  raw.click();
  await vi.waitFor(() => expect(raw.getAttribute("aria-pressed")).toBe("true"));
  const pre = must(
    figure.querySelector<HTMLElement>("pre.mdmark-diagram-raw"),
    "記法",
  );
  expect(pre.textContent?.trimEnd()).toBe(SOURCE.trimEnd());
  expect(pre.getBoundingClientRect().height).toBeGreaterThan(0);
  const graphic = figure.querySelector<HTMLElement>(
    '.mdmark-diagram-node[data-node="api"]',
  );
  expect(graphic?.getBoundingClientRect().height ?? 0).toBe(0);
  // 実行・検証: もう一度押す
  raw.click();
  await vi.waitFor(() =>
    expect(raw.getAttribute("aria-pressed")).toBe("false"),
  );
  expect(figure.querySelector("pre.mdmark-diagram-raw")).toBeNull();
  expect(
    figure
      .querySelector('.mdmark-diagram-node[data-node="api"]')
      ?.getBoundingClientRect().height ?? 0,
  ).toBeGreaterThan(0);
  // 実行・検証: ホイールで拡大する
  const node = must(
    figure.querySelector('.mdmark-diagram-node[data-node="api"]'),
    "api のノード",
  );
  const scrollY = window.scrollY;
  const prevented = wheelUp(node);
  await vi.waitFor(() => expect(zoomPercent(figure)).toBeGreaterThan(100));
  expect(prevented).toBe(true);
  expect(window.scrollY).toBe(scrollY);
  // 実行・検証: raw・wheelZoom を省いた要素
  const plain = place(document.createElement("mdmark-map") as MapElement);
  plain.source = SOURCE;
  plain.options = { title: "全体の構成" };
  await settled(plain);
  const plainFigure = must(
    plain.querySelector('figure.mdmark-diagram[data-diagram="map"]'),
    "map の図",
  );
  expect(plainFigure.querySelector(".mdmark-code-raw")).toBeNull();
  const before = zoomPercent(plainFigure);
  expect(
    wheelUp(
      must(
        plainFigure.querySelector('.mdmark-diagram-node[data-node="api"]'),
        "api のノード",
      ),
    ),
  ).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(zoomPercent(plainFigure)).toBe(before);
});

/** mermaid の図を描き終えるまでの待ちの上限（5MB の mermaid のモジュールを読み込む） */
const MERMAID_WAIT_MS = 60_000;
/** 配布物が既定で読み込む mermaid の URL の頭 */
const MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/";

/** CDP の送信と受信（`vitest/browser` の `cdp()` を使用する型） */
type CdpSession = {
  send: (method: string, params?: unknown) => Promise<unknown>;
  on: (event: string, handler: (params: unknown) => void) => void;
};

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
  const session = cdp() as unknown as CdpSession;
  session.on("Fetch.requestPaused", (params: unknown) => {
    const { requestId, request } = params as {
      requestId: string;
      request: { url: string };
    };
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
      const element = place(document.createElement("mdmark-map") as MapElement);
      // 実行
      element.source =
        'pie title 内訳\n  "設計" : 3\n  "実装" : 5\n  "確認" : 2\n';
      element.options = { unsupported: "mermaid" };
      // 検証
      await vi.waitFor(
        () =>
          expect(
            element.querySelectorAll(
              "figure.mdmark-diagram svg path.pieCircle",
            ),
          ).toHaveLength(3),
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
