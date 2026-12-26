import {
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import type * as MdmarkMapElementModule from "../../../../src/map/mdmark-map.element.ts";
import { unchecked } from "../../../unchecked.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  appendReading,
  pageAnchor,
  readAt,
  topOf,
} from "../../helpers/reading.ts";

/** map の図のカスタム要素を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadElement = () =>
  loadSource(
    import.meta.glob<typeof MdmarkMapElementModule>(
      "../../../../src/map/mdmark-map.element.ts",
    ),
  );

/** 部品のモジュールを読み込む処理を読み込む */
const loadPartModules = () => import("../../../../src/part-modules.ts");

/** map の部品のモジュールを読み込む */
const loadMap = () => import("../../../../src/map/index.ts");

const elements: HTMLElement[] = [];

beforeAll(async () => {
  addStyles();
  // map の部品の初回の読み込みを、各テストの待ちに含めない
  await loadMap();
  const { defineMapElement } = await loadElement().catch(() => ({
    defineMapElement: undefined,
  }));
  defineMapElement?.(customElements);
});

beforeEach(async () => {
  const {
    clearPartModules,
    mermaidByLoader,
    partModuleLoaders,
    setPartModuleLoader,
  } = await loadPartModules();
  clearPartModules();
  partModuleLoaders.clear();
  mermaidByLoader.clear();
  setPartModuleLoader({ name: "map", loader: loadMap });
});

afterEach(() => {
  for (const element of elements.splice(0)) {
    element.remove();
  }
  sessionStorage.clear();
});

/** ノード 3 つ・線 2 本の構成図 */
const SOURCE = "flowchart LR\n  ui[画面] --> api[API]\n  api --> db[(DB)]\n";

/** 型 MdmarkMapElement のプロパティを持つ要素 */
type MapElement = HTMLElement & {
  source?: unknown;
  data?: unknown;
  options?: unknown;
};

/** ページに配置した <mdmark-map> */
const createMap = (): MapElement => {
  const element: MapElement = document.createElement("mdmark-map");
  document.body.append(element);
  elements.push(element);
  return element;
};

/** 描き終えるまで待つ（部品のモジュールの読み込みを含む） */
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

/** 図の外に描かれた本文（図の枠と通知ブロックのほかの段落） */
const strayParagraphs = (element: HTMLElement): Element[] => {
  return [...element.querySelectorAll("p")].filter(
    (paragraph) =>
      !paragraph.closest("figure.mdmark-diagram") &&
      !paragraph.closest(".mdmark-notice"),
  );
};

// Mermaid と補足から構成図を描き、ノードの押下を送信する（正常系）
test("test_render_now", async () => {
  // 準備
  await loadElement();
  const element = createMap();
  const clicks = vi.fn();
  element.addEventListener("mdmark-node-click", (event) => {
    clicks((event as CustomEvent).detail);
  });
  element.source = SOURCE;
  element.data = { version: 1, notes: { api: { text: "認証を受け持つ" } } };
  element.options = { title: "全体の構成" };
  await settled(element);
  const node = element.querySelector('.mdmark-diagram-node[data-node="api"]');
  // 実行
  if (node) {
    press(node);
  }
  // 検証
  expect(
    element.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
  ).toHaveLength(1);
  expect(clicks).toHaveBeenCalledTimes(1);
  expect(clicks).toHaveBeenCalledWith({ id: "api" });
});

// 誤った指定は通知ブロックを描く（異常系）
test("test_render_now_when_invalid", async () => {
  // 準備
  await loadElement();
  const element = createMap();
  // 実行
  const assign = () => {
    element.source = SOURCE;
    element.options = { collapse: { open: false } };
  };
  expect(assign).not.toThrow();
  await settled(element);
  // 検証
  const notice = element.querySelector(".mdmark-notice");
  expect(notice?.innerHTML).toContain("この図を表示できません");
  expect(notice?.innerHTML).toContain("<code>options.collapse</code>");
});

// `-->` を持つ補足の文字でも、map の範囲を閉じずに図を描く（正常系）
test("test_render_now_when_data_has_comment_end", async () => {
  // 準備
  await loadElement();
  const element = createMap();
  // 実行
  element.source = SOURCE;
  element.data = {
    version: 1,
    notes: { api: { text: "API --> DB の順に呼ぶ" } },
  };
  await settled(element);
  // 検証
  expect(
    element.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
  ).toHaveLength(1);
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(strayParagraphs(element)).toEqual([]);
  // 補足の説明は、図を付けた後にノードのヒントとして図の中に入る
  expect(element.querySelector("figure.mdmark-diagram")?.textContent).toContain(
    "API --> DB の順に呼ぶ",
  );
});

// 負の数値を持つ補足でも、補足を読み込んで図を描く（正常系）
test("test_render_now_when_data_has_negative_number", async () => {
  // 準備
  await loadElement();
  const element = createMap();
  // 実行
  element.source = SOURCE;
  element.data = { version: 1, layout: { api: { order: -1 } } };
  await settled(element);
  // 検証
  expect(
    element.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
  ).toHaveLength(1);
  expect(element.querySelector(".mdmark-notice")).toBeNull();
});

// ``` の行を持つ source でも、コードブロックを途中で閉じずに図を描く（正常系）
test("test_render_now_when_source_has_fence", async () => {
  // 準備
  await loadElement();
  const element = createMap();
  // 実行
  element.source =
    "flowchart LR\n  ui[画面] --> api[API]\n%% ```\n  api --> db[(DB)]\n";
  await settled(element);
  // 検証
  expect(
    element.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]'),
  ).toHaveLength(1);
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(strayParagraphs(element)).toEqual([]);
  expect(
    element.querySelector('.mdmark-diagram-node[data-node="db"]'),
  ).not.toBeNull();
});

// 未登録なら登録し、登録済みなら何もしない（正常系）
test("test_define_map_element", async () => {
  // 準備
  const { defineMapElement, MdmarkMapElement } = await loadElement();
  const define = vi.fn();
  const registered: Array<CustomElementConstructor | undefined> = [
    undefined,
    class extends HTMLElement {},
  ];
  const registry = unchecked<CustomElementRegistry>({
    get: vi.fn(() => registered.shift()),
    define,
  });
  // 実行
  defineMapElement(registry);
  defineMapElement(registry);
  // 検証
  expect(define).toHaveBeenCalledTimes(1);
  expect(define).toHaveBeenCalledWith("mdmark-map", MdmarkMapElement);
});

/** 手元の mermaid のモジュール */
const MERMAID_URL = "/node_modules/mermaid/dist/mermaid.esm.min.mjs";

/** mermaid の図を描き終えるまでの待ちの上限（5MB の mermaid のモジュールの読み込みを待つ） */
const MERMAID_WAIT_MS = 60_000;

// before・raw・wheelZoom を attachMap に指定する（正常系）
test("test_render_now_when_options_extended", async () => {
  // 準備
  await loadElement();
  const map = await loadMap();
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  const calls: Array<{ html: string; hooks: unknown }> = [];
  setPartModuleLoader({
    name: "map",
    loader: () =>
      Promise.resolve({
        ...map,
        attachMap: (...args: Parameters<typeof map.attachMap>) => {
          calls.push({ html: args[0].root.innerHTML, hooks: args[0].hooks });
          return map.attachMap(...args);
        },
      }),
  });
  const element = createMap();
  // 実行
  element.source = SOURCE;
  element.options = {
    before: "flowchart LR\n  a --> b",
    raw: true,
    wheelZoom: true,
  };
  await settled(element);
  // 検証
  expect(calls).toHaveLength(1);
  expect(calls[0]?.hooks).toMatchObject({
    before: "flowchart LR\n  a --> b",
    raw: true,
    wheelZoom: true,
  });
  expect(calls[0]?.html).not.toContain("before");
});

// 描かない種類を unsupported: mermaid では mermaid の図で描く（正常系）
test(
  "test_render_now_when_unsupported_drawn_by_mermaid",
  async () => {
    // 準備
    await loadElement();
    const { setPartModuleLoader } = await loadPartModules();
    setPartModuleLoader({
      name: "mermaid",
      loader: () => import(/* @vite-ignore */ MERMAID_URL),
    });
    const element = createMap();
    // 実行
    element.source = 'pie\n  "設計" : 3\n  "実装" : 5\n  "確認" : 2\n';
    element.options = { unsupported: "mermaid" };
    // 検証
    await vi.waitFor(
      () => {
        expect(
          element.querySelector(
            'figure.mdmark-diagram[data-diagram="mermaid"]',
          ),
        ).not.toBeNull();
      },
      { timeout: MERMAID_WAIT_MS },
    );
    expect(element.querySelector(".mdmark-notice")).toBeNull();
  },
  MERMAID_WAIT_MS + 5_000,
);

// 追加した指定の型の誤りは通知ブロックにする（異常系）
test("test_render_now_when_options_invalid", async () => {
  // 準備
  await loadElement();
  const notices: string[] = [];
  // 実行
  for (const options of [{ raw: "yes" }, { unsupported: "image" }]) {
    const element = createMap();
    const assign = () => {
      element.source = SOURCE;
      element.options = options;
    };
    expect(assign).not.toThrow();
    await settled(element);
    notices.push(element.querySelector(".mdmark-notice")?.innerHTML ?? "");
  }
  // 検証
  expect(notices.every((html) => html.includes("この図を表示できません"))).toBe(
    true,
  );
  expect(notices[0]).toContain("<code>options.raw</code>");
  expect(notices[1]).toContain("<code>options.unsupported</code>");
});

// fill で要素に data-fill を付け、図の枠を高さいっぱいに描く（正常系）
test(
  "test_render_now_when_fill",
  async () => {
    // 準備
    await loadElement();
    const { setPartModuleLoader } = await loadPartModules();
    setPartModuleLoader({
      name: "mermaid",
      loader: () => import(/* @vite-ignore */ MERMAID_URL),
    });
    const cases = [
      { source: SOURCE, options: { fill: true }, kind: "map" },
      {
        source: 'pie\n  "設計" : 3\n  "実装" : 5\n  "確認" : 2\n',
        options: { fill: true, unsupported: "mermaid" },
        kind: "mermaid",
      },
    ];
    for (const { source, options, kind } of cases) {
      const element = createMap();
      element.style.height = "600px";
      // 実行
      element.source = source;
      element.options = options;
      // 検証
      const figure = await vi.waitFor(
        () => {
          const found = element.querySelector<HTMLElement>(
            `figure.mdmark-diagram[data-diagram="${kind}"]`,
          );
          expect(found).not.toBeNull();
          return found as HTMLElement;
        },
        { timeout: MERMAID_WAIT_MS },
      );
      expect(element.hasAttribute("data-fill")).toBe(true);
      await vi.waitFor(() => {
        expect(figure.hasAttribute("data-fill")).toBe(true);
      });
      expect(figure.hasAttribute("data-fill-fallback")).toBe(false);
      expect(
        Math.abs(
          figure.getBoundingClientRect().bottom -
            element.getBoundingClientRect().bottom,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        figure.querySelector<HTMLElement>(".mdmark-diagram-resize")?.hidden ??
          true,
      ).toBe(true);
      // 実行: fill を省いて描き直す
      element.options = {};
      // 検証
      await vi.waitFor(() => {
        expect(element.hasAttribute("data-fill")).toBe(false);
      });
    }
  },
  MERMAID_WAIT_MS * 2 + 5_000,
);

/** マイクロタスクと次の描画を終えるまで待つ */
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

/** 要素の外に配置した、フォーカスを持つボタン */
const focusOutside = (): HTMLButtonElement => {
  const button = document.createElement("button");
  document.body.append(button);
  elements.push(button);
  button.focus();
  return button;
};

/** `a` → `b` → `c` の線を持ち、`b` を `g1` の中に配置した構成図 */
const GROUPED_SOURCE =
  "flowchart LR\n  subgraph g1 [中]\n    b\n  end\n  a --> b\n  b --> c\n";

// 描き直しの後に、対応するノードへフォーカスを戻す（正常系）
test("test_render_now_when_focused", async () => {
  // 準備
  await loadElement();
  const hitOf = (id: string) => `[data-node="${id}"] .mdmark-diagram-node-hit`;
  /** `b` のノードにフォーカスし、`assign` の後にフォーカスを持つ要素が `selector` の要素かを返却する */
  const redraw = async ({
    assign,
    selector,
  }: {
    assign: (element: MapElement) => void;
    selector: string;
  }): Promise<{ isFocused: boolean; clicks: number }> => {
    const element = createMap();
    element.source = GROUPED_SOURCE;
    await settled(element);
    let clicks = 0;
    element.addEventListener("mdmark-node-click", () => {
      clicks += 1;
    });
    const before = element.querySelector<HTMLElement>(hitOf("b"));
    before?.focus();
    expect(document.activeElement).toBe(before);
    // 実行
    assign(element);
    await vi.waitFor(() => {
      expect(before?.isConnected).toBe(false);
    });
    await flush();
    const target = element.querySelector(selector);
    return {
      isFocused: target !== null && document.activeElement === target,
      clicks,
    };
  };
  const results = [
    await redraw({
      assign: (element) => {
        element.source = GROUPED_SOURCE;
      },
      selector: hitOf("b"),
    }),
    await redraw({
      assign: (element) => {
        element.source = "flowchart LR\n  a --> c\n";
      },
      selector: hitOf("c"),
    }),
    await redraw({
      assign: (element) => {
        element.data = { version: 1, layout: { g1: { collapsed: true } } };
      },
      selector: '.map-closed-group[data-group="g1"] .map-group-title',
    }),
  ];
  // 検証
  expect(results).toEqual(
    Array.from({ length: 3 }, () => ({ isFocused: true, clicks: 0 })),
  );
});

/** mermaid が描く種類の図 */
const PIE = 'pie\n  "設計" : 3\n  "実装" : 5\n';

/** 決めた svg を返却する mermaid の代役。`hold` を呼んだ後の描画は、返却した関数を呼ぶまで終わらせない */
const stubMermaid = () => {
  const waiting: Array<() => void> = [];
  let isHeld = false;
  const module = {
    default: {
      initialize: () => {},
      render: async () => {
        if (isHeld) {
          await new Promise<void>((resolve) => {
            waiting.push(resolve);
          });
        }
        return {
          svg: '<svg viewBox="0 0 100 50" width="100" height="50"><rect width="100" height="50"></rect></svg>',
        };
      },
    },
  };
  return {
    module,
    hold: () => {
      isHeld = true;
      return () => {
        isHeld = false;
        for (const finish of waiting.splice(0)) {
          finish();
        }
      };
    },
  };
};

/** 図の倍率のボタン */
const zoomButton = (element: HTMLElement) =>
  element.querySelector<HTMLButtonElement>('[data-tool="fit"]');

/** mermaid の代役で `pie` の図を描き、倍率のボタンにフォーカスした要素 */
const drawFocusedPie = async () => {
  await loadElement();
  const { mermaidByLoader, setPartModuleLoader } = await loadPartModules();
  mermaidByLoader.clear();
  const stub = stubMermaid();
  setPartModuleLoader({
    name: "mermaid",
    loader: () => Promise.resolve(stub.module),
  });
  const element = createMap();
  element.source = PIE;
  element.options = { unsupported: "mermaid" };
  await vi.waitFor(() => {
    expect(zoomButton(element)).not.toBeNull();
  });
  await flush();
  zoomButton(element)?.focus();
  expect(document.activeElement).toBe(zoomButton(element));
  /** 描き終えるまで待つ */
  const drawn = async () => {
    await vi.waitFor(() => {
      expect(zoomButton(element)).not.toBeNull();
    });
    await flush();
  };
  return { element, stub, drawn };
};

// mermaid の図を描き終えた後に戻し、待つ間に移したフォーカスは変えない（正常系）
test("test_render_now_when_mermaid_focused", async () => {
  // 準備
  const { element, stub, drawn } = await drawFocusedPie();
  const before = zoomButton(element);
  // 実行
  element.source = PIE;
  await flush();
  await drawn();
  // 検証
  expect(before?.isConnected).toBe(false);
  expect(document.activeElement).toBe(zoomButton(element));
  // 実行: 描き終える前にもう一度代入する
  const release = stub.hold();
  element.source = PIE;
  await flush();
  expect(zoomButton(element)).toBeNull();
  element.source = PIE;
  await flush();
  release();
  await drawn();
  // 検証
  expect(document.activeElement).toBe(zoomButton(element));
  // 実行: 描き終える前に要素の外へ移す
  const finish = stub.hold();
  element.source = PIE;
  await flush();
  const outside = focusOutside();
  finish();
  await drawn();
  // 検証
  expect(document.activeElement).toBe(outside);
});

// 待つ間に別の要素へ移した後は、前の記録を次の代入で使用しない（正常系）
test("test_render_now_when_mermaid_focus_left", async () => {
  for (const isReassigned of [false, true]) {
    // 準備
    const { element, stub, drawn } = await drawFocusedPie();
    const release = stub.hold();
    element.source = PIE;
    await flush();
    const outside = focusOutside();
    if (isReassigned) {
      element.source = PIE;
      await flush();
    } else {
      release();
      await drawn();
    }
    outside.blur();
    // 実行
    element.source = PIE;
    await flush();
    release();
    await drawn();
    // 検証
    expect(document.activeElement).toBe(document.body);
    element.remove();
  }
  // 準備: mermaid のモジュールの読み込みに失敗する
  const { element, stub, drawn } = await drawFocusedPie();
  const { mermaidByLoader, setPartModuleLoader } = await loadPartModules();
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  mermaidByLoader.clear();
  setPartModuleLoader({
    name: "mermaid",
    loader: () => Promise.reject(new Error("読み込めません")),
  });
  element.source = PIE;
  await vi.waitFor(() => {
    expect(error).toHaveBeenCalled();
  });
  await flush();
  mermaidByLoader.clear();
  setPartModuleLoader({
    name: "mermaid",
    loader: () => Promise.resolve(stub.module),
  });
  expect(document.activeElement).toBe(document.body);
  // 実行
  element.source = PIE;
  await flush();
  await drawn();
  // 検証
  expect(document.activeElement).toBe(document.body);
  vi.restoreAllMocks();
});

/** 入れ子のグループを持つ構成図 */
const GROUPED = [
  "flowchart LR",
  "  subgraph lib[ライブラリ]",
  "    a[入口] --> b[出口]",
  "  end",
  "  subgraph place[置き場所]",
  "    c[棚] --> d[箱]",
  "  end",
  "  b --> c",
].join("\n");

/** 描画の予約と、部品のモジュールの読み込みの続きが終わるまで待つ */
const redrawn = async (element: HTMLElement): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await settled(element);
  await new Promise((resolve) => setTimeout(resolve, 0));
};

/** 図の中の、閉じたグループと、外へ戻るボタンを押せるか */
const viewOf = (element: HTMLElement) => ({
  closed: [...element.querySelectorAll<HTMLElement>(".map-closed-group")].map(
    (group) => group.dataset["group"],
  ),
  entered:
    element.querySelector<HTMLButtonElement>('[data-tool="back"]')?.disabled ===
    false,
});

/** 図の中のボタンを、名前で押す */
const clickNamed = ({
  element,
  name,
}: {
  element: HTMLElement;
  name: string;
}): void => {
  element
    .querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)
    ?.click();
};

// 代入と、要素を取り除いて戻した後も図の状態を保つ（正常系）
test("test_render_now_when_state_kept", async () => {
  // 準備（ライブラリを閉じ、置き場所の中へ入る）
  await loadElement();
  const element = createMap();
  element.source = GROUPED;
  await redrawn(element);
  clickNamed({ element, name: "ライブラリを閉じる" });
  clickNamed({ element, name: "置き場所の中へ入る" });
  const before = viewOf(element);
  const { search } = location;
  expect(before).toEqual({ closed: expect.any(Array), entered: true });
  const changes: Array<() => void> = [
    () => {
      element.data = { version: 1, notes: { a: { text: "説明" } } };
    },
    () => {
      element.source = `${GROUPED}\n  d --> e[追加]`;
    },
    () => {
      element.options = { title: "題名" };
    },
    () => {
      element.remove();
      document.body.append(element);
    },
  ];
  for (const change of changes) {
    // 実行
    change();
    await redrawn(element);
    // 検証
    expect(viewOf(element).entered).toBe(true);
    expect(location.search).toBe(search);
  }
  clickNamed({ element, name: "外へ戻る" });
  expect(viewOf(element)).toEqual({ closed: ["lib"], entered: false });
});

// 図の種類が変わったら状態を捨て、通知ブロックを経て同じ種類に戻ったら保つ（正常系）
test("test_render_now_when_kind_changed", async () => {
  // 準備
  await loadElement();
  const element = createMap();
  element.source = GROUPED;
  await redrawn(element);
  clickNamed({ element, name: "ライブラリを閉じる" });
  // 実行・検証（通知ブロックを経る）
  element.options = unchecked({ unknown: true });
  await redrawn(element);
  expect(element.querySelector(".mdmark-notice")).not.toBeNull();
  element.options = undefined;
  await redrawn(element);
  expect(viewOf(element).closed).toEqual(["lib"]);
  // 実行・検証（別の種類を経る）
  element.source =
    "stateDiagram-v2\n  state lib {\n    a --> b\n  }\n  lib --> c\n";
  await redrawn(element);
  expect(viewOf(element).closed).toEqual([]);
  element.source = GROUPED;
  await redrawn(element);
  expect(viewOf(element).closed).toEqual([]);
});

// 要素どうしと URL に影響しない（正常系）
test("test_render_now_when_two_elements", async () => {
  // 準備
  await loadElement();
  const { pathname, search } = location;
  onTestFinished(() => {
    history.replaceState(null, "", `${pathname}${search}`);
  });
  history.replaceState(null, "", `${pathname}?map-1=lib`);
  const replace = vi.spyOn(history, "replaceState");
  onTestFinished(() => {
    replace.mockRestore();
  });
  const [first, second] = [createMap(), createMap()];
  first.source = GROUPED;
  second.source = GROUPED;
  await redrawn(first);
  await redrawn(second);
  expect([viewOf(first).entered, viewOf(second).entered]).toEqual([
    false,
    false,
  ]);
  // 実行
  clickNamed({ element: first, name: "置き場所の中へ入る" });
  second.source = `${GROUPED}\n`;
  await redrawn(second);
  // 検証
  expect([viewOf(first).entered, viewOf(second).entered]).toEqual([
    true,
    false,
  ]);
  expect(replace).not.toHaveBeenCalled();
  expect(location.search).toBe("?map-1=lib");
});

// 描き直しても、要素より後ろの段落の位置を保つ（正常系）
test.each(["", "block"])(
  "test_render_now_when_reading_below (display: %s)",
  async (display) => {
    // 準備
    await loadElement();
    const element = createMap();
    element.style.display = display;
    element.source = SOURCE;
    await redrawn(element);
    const { paragraph, remove } = appendReading({ parent: document.body });
    onTestFinished(() => {
      remove();
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    readAt(paragraph);
    const before = topOf(paragraph);
    const changes: Array<() => void> = [
      () => {
        element.source = SOURCE;
      },
      () => {
        element.source = `${SOURCE}  ui --> x[追加 1]\n  ui --> y[追加 2]\n`;
      },
      () => {
        element.options = unchecked({ unknown: true });
      },
    ];
    for (const change of changes) {
      // 実行
      change();
      await redrawn(element);
      // 検証
      expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
      expect(pageAnchor()).toBe("");
    }
  },
);
