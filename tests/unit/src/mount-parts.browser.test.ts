import { afterEach, expect, test, vi } from "vitest";
import type * as ModuleLimitModule from "../../../src/module-limit.ts";
import type * as MountPartsModule from "../../../src/mount-parts.ts";
import type * as PartModulesModule from "../../../src/part-modules.ts";
import type * as TimeoutModule from "../../../src/shared/timeout.logic.ts";
import { unchecked } from "../../unchecked.ts";
import { valueAt } from "../../value-at.ts";
import { loadSource } from "../helpers/lazy.ts";
import { settlePart } from "../helpers/part-modules.ts";
import { createSignal, isSettled } from "../helpers/signal.ts";

/** 公開関数と部品を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMountParts = () =>
  loadSource(
    import.meta.glob<typeof MountPartsModule>("../../../src/mount-parts.ts"),
  );

/** 部品のモジュールを読み込む処理を読み込む */
const loadPartModules = () =>
  loadSource(
    import.meta.glob<typeof PartModulesModule>("../../../src/part-modules.ts"),
  );

/** 待ちの上限の処理を読み込む */
const loadTimeout = () =>
  loadSource(
    import.meta.glob<typeof TimeoutModule>(
      "../../../src/shared/timeout.logic.ts",
    ),
  );

/** 読み込みの上限の処理を読み込む */
const loadModuleLimit = () =>
  loadSource(
    import.meta.glob<typeof ModuleLimitModule>("../../../src/module-limit.ts"),
  );

/** 代役の部品のモジュールが呼ばれたことを記録する場所 */
type Recorder = {
  imports: string[];
  drawView: Array<{ el: unknown; opts: unknown }>;
  drawViewDetached: number;
  attachView: unknown[];
  attachViewDetached: number;
  attachComments: unknown[];
  attachCommentsDetached: number;
  reload: number;
  focus: string[];
  gate?: Promise<void>;
  commentsGate?: Promise<void>;
};

/** 代役の部品のモジュールが書き込む記録の配置場所（グローバル） */
declare global {
  var __mdmarkPartTest: Recorder | undefined;
}

/** ビューの代役のモジュールのコード */
const VIEW_MODULE_CODE = `
const rec = globalThis.__mdmarkPartTest;
rec.imports.push("view");
await rec.gate;
export function drawView({ el, opts }) {
  rec.drawView.push({ el, opts });
  return () => { rec.drawViewDetached += 1; };
}
export function attachView(view) {
  rec.attachView.push(view);
  return () => { rec.attachViewDetached += 1; };
}
`;

/** コメントの代役のモジュールのコード */
const COMMENTS_MODULE_CODE = `
const rec = globalThis.__mdmarkPartTest;
rec.imports.push("comments");
export async function attachComments(options) {
  rec.attachComments.push(options);
  await rec.commentsGate;
  return {
    detach: () => { rec.attachCommentsDetached += 1; },
    reload: async () => { rec.reload += 1; },
    focus: (id) => { rec.focus.push(id); },
  };
}
`;

const hosts: HTMLElement[] = [];
const blobUrls: string[] = [];

/** 記録を空にして、部品のモジュールの読み込み済みと URL の差し替えを空にする */
const resetParts = async (): Promise<Recorder> => {
  const recorder: Recorder = {
    imports: [],
    drawView: [],
    drawViewDetached: 0,
    attachView: [],
    attachViewDetached: 0,
    attachComments: [],
    attachCommentsDetached: 0,
    reload: 0,
    focus: [],
  };
  globalThis.__mdmarkPartTest = recorder;
  const { clearPartModules, partModuleLoaders } = await loadPartModules();
  clearPartModules();
  partModuleLoaders.clear();
  return recorder;
};

/** コードを持つモジュールの URL を作る */
const moduleUrl = (code: string): string => {
  const url = URL.createObjectURL(
    new Blob([code], { type: "text/javascript" }),
  );
  blobUrls.push(url);
  return url;
};

/** 部品のモジュールを代役のモジュールに差し替える */
const useFakeModule = async (name: "view" | "comments"): Promise<string> => {
  const { setPartModuleLoader } = await loadPartModules();
  const url = moduleUrl(
    name === "view" ? VIEW_MODULE_CODE : COMMENTS_MODULE_CODE,
  );
  setPartModuleLoader({ name, loader: () => import(/* @vite-ignore */ url) });
  return url;
};

/** 読み込みが必ず失敗する URL に差し替える */
const useBrokenModule = async (
  name: "view" | "comments" | "map",
): Promise<string> => {
  const { setPartModuleLoader } = await loadPartModules();
  const url = URL.createObjectURL(
    new Blob(["export {};"], { type: "text/javascript" }),
  );
  URL.revokeObjectURL(url);
  setPartModuleLoader({ name, loader: () => import(/* @vite-ignore */ url) });
  return url;
};

/** HTML を入れた要素をページに配置する */
const createHost = (html = ""): HTMLElement => {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  hosts.push(host);
  return host;
};

/** 少し待つ（読み込みが起きないことを確認する前に、非同期の処理が動き終わるのを待つ） */
const settle = (): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, 50));
};

/** `console.error` に出た引数を 1 つの文字にする */
const loggedText = (spy: { mock: { calls: unknown[][] } }): string => {
  return spy.mock.calls
    .flat()
    .map((value) => (value instanceof Error ? value.message : String(value)))
    .join(" ");
};

/** ビューのマーカーの囲みを 2 つ持つ HTML */
const TWO_VIEWS =
  '<div class="mdmark-view"></div><div class="mdmark-view"></div>';

/** 描く対象の項目 */
const VIEW_OPTIONS = {
  columns: ["タイトル", "状態"],
  items: [{ タイトル: "配色を修正する", 状態: "未着手" }],
  group: "状態",
};

afterEach(() => {
  for (const host of hosts.splice(0)) {
    host.remove();
  }
  for (const url of blobUrls.splice(0)) {
    URL.revokeObjectURL(url);
  }
  globalThis.__mdmarkPartTest = undefined;
  vi.restoreAllMocks();
});

/** ビューのマーカーの囲みと map の範囲を 1 つずつ持つ HTML */
const VIEW_AND_MAP =
  '<div class="mdmark-view"></div><div class="mdmark-map"><div class="mdmark-code"><pre><code>flowchart LR</code></pre></div></div>';

// モジュールの drawView を呼んで destroy を返却する（正常系）
test("test_mount_view", async () => {
  // 準備
  const { mountView } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("view");
  const el = createHost();
  // 実行
  const handle = await mountView({ el, ...VIEW_OPTIONS });
  handle.destroy();
  handle.destroy();
  // 検証
  expect(recorder.drawView).toHaveLength(1);
  expect(recorder.drawView[0]?.el).toBe(el);
  expect(recorder.drawView[0]?.opts).toEqual(VIEW_OPTIONS);
  expect(recorder.drawViewDetached).toBe(1);
});

// 引数が合わないと同期で投げ、モジュールを読み込まない（異常系）
test("test_mount_view_when_invalid", async () => {
  // 準備
  const { mountView } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("view");
  const el = createHost("前の中身");
  // 実行・検証
  expect(() => mountView({ el, ...VIEW_OPTIONS, group: "優先度" })).toThrow(
    TypeError,
  );
  await settle();
  expect(recorder.imports).toEqual([]);
  expect(el.innerHTML).toBe("前の中身");
});

// 読み込めないと通知ブロックを配置して reject する（異常系）
test("test_mount_view_when_module_unavailable", async () => {
  // 準備
  const { mountView } = await loadMountParts();
  await resetParts();
  const url = await useBrokenModule("view");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const el = createHost();
  // 実行・検証
  await expect(mountView({ el, ...VIEW_OPTIONS })).rejects.toBeDefined();
  expect(
    el.querySelector(".mdmark .mdmark-notice .mdmark-notice-title")
      ?.textContent,
  ).toBe("この箇所を表示できません");
  expect(loggedText(spy)).toContain("view");
  expect(loggedText(spy)).toContain(url);
});

/** 代役の `attachComments` が受け取った、本文を描く関数の結果 */
const drawnBody = ({
  recorder,
  body,
}: {
  recorder: Recorder;
  body: string;
}): string => {
  const draw = valueAt({
    value: recorder.attachComments[0],
    path: ["drawBody"],
  });
  return typeof draw === "function"
    ? unchecked<(value: string) => string>(draw)(body)
    : "";
};

// モジュールの attachComments を呼んで destroy を返却する（正常系）
test("test_mount_comments", async () => {
  // 準備
  const { mountComments } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("comments");
  const el = createHost();
  const store = { load: vi.fn(() => Promise.resolve([])), save: vi.fn() };
  // 実行
  const handle = await mountComments({ el, store, docId: "panel-setup" });
  handle.destroy();
  handle.destroy();
  // 検証
  expect(recorder.attachComments).toHaveLength(1);
  expect(recorder.attachComments[0]).toMatchObject({
    docId: "panel-setup",
  });
  expect(valueAt({ value: recorder.attachComments[0], path: ["root"] })).toBe(
    el,
  );
  expect(valueAt({ value: recorder.attachComments[0], path: ["store"] })).toBe(
    store,
  );
  expect(drawnBody({ recorder, body: "**a**" })).toContain(
    "<strong>a</strong>",
  );
  expect(recorder.attachCommentsDetached).toBe(1);
});

// matchIgnore を attachComments へ指定する（正常系）
test("test_mount_comments_when_match_ignore", async () => {
  // 準備
  const { mountComments } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("comments");
  const el = createHost();
  const store = { load: vi.fn(() => Promise.resolve([])), save: vi.fn() };
  // 実行
  const handle = await mountComments({
    el,
    store,
    docId: "panel-setup",
    matchIgnore: "「」",
  });
  handle.destroy();
  // 検証
  expect(
    valueAt({ value: recorder.attachComments[0], path: ["matchIgnore"] }),
  ).toBe("「」");
});

// 読み込みと保存の関数が無いと同期で投げる（異常系）
test("test_mount_comments_when_invalid", async () => {
  // 準備
  const { mountComments } = await loadMountParts();
  await resetParts();
  const el = createHost();
  const store = { load: vi.fn(() => Promise.resolve([])) };
  // 実行・検証
  expect(() =>
    mountComments({ el, store: unchecked<never>(store), docId: "panel-setup" }),
  ).toThrow(TypeError);
  expect(() =>
    mountComments({ el, store: unchecked<never>(store), docId: "panel-setup" }),
  ).toThrow("store");
});

// 読み込めないと el を書き換えずに reject する（異常系）
test("test_mount_comments_when_module_unavailable", async () => {
  // 準備
  const { mountComments } = await loadMountParts();
  await resetParts();
  await useBrokenModule("comments");
  const el = createHost("前の中身");
  const store = { load: vi.fn(() => Promise.resolve([])), save: vi.fn() };
  // 実行・検証
  await expect(
    mountComments({ el, store, docId: "panel-setup" }),
  ).rejects.toBeDefined();
  expect(el.innerHTML).toBe("前の中身");
  expect(store.load).not.toHaveBeenCalled();
});

// 上限まで読み込みが完了しない場合は、上限と変更方法を出して reject する（異常系）
test("test_mount_comments_when_stalled", async () => {
  // 準備
  const { mountComments } = await loadMountParts();
  await resetParts();
  const { setPartModuleLoader } = await loadPartModules();
  const { setDefaultTimeouts } = await loadModuleLimit();
  const { TimeoutError } = await loadTimeout();
  setPartModuleLoader({
    name: "comments",
    loader: () => new Promise(() => {}),
  });
  setDefaultTimeouts({ moduleSec: 1 });
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const store = { load: vi.fn(() => Promise.resolve([])), save: vi.fn() };
  try {
    // 実行・検証
    await expect(
      mountComments({ el: createHost(), store, docId: "panel-setup" }),
    ).rejects.toBeInstanceOf(TimeoutError);
    for (const expected of ["comments", "1 秒", "setDefaultTimeouts"]) {
      expect(loggedText(spy)).toContain(expected);
    }
  } finally {
    setDefaultTimeouts({ moduleSec: 60 });
    spy.mockRestore();
  }
});

// ビューのマーカーごとに attachView を呼ぶ（正常系）
test("test_attach_parts", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("view");
  const root = createHost(TWO_VIEWS);
  // 実行
  const { detach } = attachParts({
    root,
    features: { views: true },
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  await settlePart("view");
  detach();
  // 検証
  expect(recorder.attachView).toEqual([
    ...root.querySelectorAll(".mdmark-view"),
  ]);
  expect(recorder.attachViewDetached).toBe(2);
});

// マーカーも機能も無ければモジュールを読み込まない（正常系）
test("test_attach_parts_when_no_marks", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("view");
  await useFakeModule("comments");
  const root = createHost("<p>マーカーの無い文書</p>");
  // 実行
  attachParts({
    root,
    features: { views: true, comments: false },
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  await settle();
  // 検証
  expect(recorder.imports).toEqual([]);
});

// comments がオンでも読み込みと保存の関数が無ければ読み込まず、console.error に 1 回だけ出す（正常系）
test("test_attach_parts_when_comments_without_store", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("comments");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createHost("<p>文書</p>");
  const warned = { missingStore: false };
  const options = {
    root,
    features: { comments: true },
    isCurrent: () => true,
    warned,
  };
  // 実行
  attachParts(options);
  attachParts(options);
  await settle();
  // 検証
  expect(recorder.imports).toEqual([]);
  expect(spy).toHaveBeenCalledTimes(1);
});

// 読み込みを待つ間に削除すると付けない（正常系）
test("test_attach_parts_when_detached_while_loading", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  let release: () => void = () => {};
  recorder.gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await useFakeModule("view");
  const root = createHost(TWO_VIEWS);
  // 実行
  const { detach } = attachParts({
    root,
    features: { views: true },
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  detach();
  release();
  await settlePart("view");
  // 検証
  expect(recorder.attachView).toEqual([]);
});

// 読み込めないと表を残して console.error に 1 回出す（異常系）
test("test_attach_parts_when_module_unavailable", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  await resetParts();
  const url = await useBrokenModule("view");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createHost(TWO_VIEWS);
  const before = root.innerHTML;
  // 実行
  attachParts({
    root,
    features: { views: true },
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  await settlePart("view");
  // 検証
  expect(root.innerHTML).toBe(before);
  expect(spy).toHaveBeenCalledTimes(1);
  expect(loggedText(spy)).toContain("view");
  expect(loggedText(spy)).toContain(url);
});

// map を読み込めないと、map の範囲ごとにコードブロックの前へ通知ブロックを配置する（異常系）
test("test_attach_parts_when_map_module_unavailable", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const { resolveConfig } = await import("../../../src/config.ts");
  await resetParts();
  const url = await useBrokenModule("map");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const code =
    '<div class="mdmark-code"><pre><code>flowchart LR</code></pre></div>';
  const root = createHost(
    `<div class="mdmark-map" data-map-plain="">${code}</div><div class="mdmark-map">${code}</div>`,
  );
  // 実行
  attachParts({
    root,
    features: { map: true },
    isCurrent: () => true,
    warned: { missingStore: false },
    config: resolveConfig({}),
  });
  await settlePart("map");
  // 検証
  const maps = [...root.querySelectorAll<HTMLElement>("div.mdmark-map")];
  expect(maps).toHaveLength(2);
  for (const map of maps) {
    const codeBlock = map.querySelector<HTMLElement>(
      ":scope > div.mdmark-code",
    );
    expect(codeBlock).not.toBeNull();
    const notice = codeBlock?.previousElementSibling;
    expect(notice?.classList.contains("mdmark-notice")).toBe(true);
    expect(notice?.textContent).toContain("この図を表示できません");
  }
  expect(spy).toHaveBeenCalledTimes(1);
  expect(loggedText(spy)).toContain("map");
  expect(loggedText(spy)).toContain(url);
});

// map の図 1 件を描く処理が失敗すると、その範囲のみに通知ブロックを配置する（異常系）
test("test_attach_parts_when_map_range_fails", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const { setPartModuleLoader } = await loadPartModules();
  const { resolveConfig } = await import("../../../src/config.ts");
  await resetParts();
  const failure = new Error("描けない図");
  const detached = vi.fn();
  setPartModuleLoader({
    name: "map",
    loader: () =>
      Promise.resolve({
        attachMap: ({
          root,
          hooks,
        }: {
          root: HTMLElement;
          hooks?: { onError?: (error: unknown) => void };
        }) => {
          root
            .querySelector("div.mdmark-map")
            ?.replaceChildren(document.createElement("figure"));
          hooks?.onError?.(failure);
          return detached;
        },
      }),
  });
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const range =
    '<div class="mdmark-map"><div class="mdmark-code"><pre><code>flowchart LR</code></pre></div></div>';
  const root = createHost(range.repeat(2));
  // 実行
  const { detach } = attachParts({
    root,
    features: { map: true },
    isCurrent: () => true,
    warned: { missingStore: false },
    config: resolveConfig({}),
  });
  await settlePart("map");
  // 検証
  const notices = root.querySelectorAll(".mdmark-notice");
  expect(notices).toHaveLength(1);
  expect(notices[0]?.textContent).toContain("この図を表示できません");
  expect(notices[0]?.nextElementSibling?.matches("div.mdmark-code")).toBe(true);
  expect(notices[0]?.closest(".mdmark-map")).toBe(
    root.querySelectorAll(".mdmark-map")[1],
  );
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0]).toContain(failure);
  // 実行
  detach();
  // 検証
  expect(detached).toHaveBeenCalledTimes(1);
});

// root の中に mountView・mountComments で付けた部品も削除する関数で片付け、root の外の部品は片付けない（正常系）
test("test_attach_parts_when_parts_mounted_inside", async () => {
  // 準備
  const { attachParts, mountView, mountComments } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("view");
  await useFakeModule("comments");
  const root = createHost("<div></div><div></div>");
  const outside = createHost();
  const [viewHost, commentsHost] = [...root.querySelectorAll("div")];
  const store = { load: vi.fn(() => Promise.resolve([])), save: vi.fn() };
  await mountView({ el: viewHost as HTMLElement, ...VIEW_OPTIONS });
  await mountComments({
    el: commentsHost as HTMLElement,
    store,
    docId: "panel-setup",
  });
  await mountView({ el: outside, ...VIEW_OPTIONS });
  const { detach } = attachParts({
    root,
    features: {},
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  // 実行
  detach();
  // 検証
  expect(recorder.attachCommentsDetached).toBe(1);
  expect(recorder.drawViewDetached).toBe(1);
});

/** 部品を開閉する処理を読み込む（`reveal` に指定する関数を比べる） */
const loadSections = () => import("../../../src/section/section.interact.ts");

/** コメントの読み込みと保存の関数 */
const createStore = () => {
  return { load: vi.fn(() => Promise.resolve([])), save: vi.fn() };
};

// reloadComments と focusComment を付けたコメントに任せる（正常系）
test("test_attach_parts_when_comments_reloaded", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const { openEnclosing } = await loadSections();
  const recorder = await resetParts();
  await useFakeModule("comments");
  const root = createHost("<p>文書</p>");
  const handle = attachParts({
    root,
    features: { comments: true },
    commentStore: createStore(),
    docId: "panel-setup",
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  // 実行
  await handle.reloadComments();
  handle.focusComment("c1");
  // 検証
  expect(recorder.attachComments).toHaveLength(1);
  expect(valueAt({ value: recorder.attachComments[0], path: ["reveal"] })).toBe(
    openEnclosing,
  );
  expect(recorder.reload).toBe(1);
  expect(recorder.focus).toEqual(["c1"]);
  handle.detach();
});

// コメントを付けていないとき・読み込めないときは load を呼ばずに解決する（正常系）
test("test_attach_parts_when_comments_reload_disabled", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("comments");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const off = attachParts({
    root: createHost("<p>文書</p>"),
    features: { comments: false },
    commentStore: createStore(),
    docId: "panel-setup",
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  // 実行・検証: コメントの機能がオフ
  await expect(off.reloadComments()).resolves.toBeUndefined();
  expect(recorder.imports).toEqual([]);
  off.detach();
  // 準備: 読み込めないモジュール
  await resetParts();
  await useBrokenModule("comments");
  const broken = attachParts({
    root: createHost("<p>文書</p>"),
    features: { comments: true },
    commentStore: createStore(),
    docId: "panel-setup",
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  // 実行・検証
  await expect(broken.reloadComments()).resolves.toBeUndefined();
  expect(spy).toHaveBeenCalled();
  broken.detach();
});

// 削除した後の reloadComments は reload を呼ばずに解決する（正常系）
test("test_attach_parts_when_comments_reload_after_detach", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  let release: () => void = () => {};
  recorder.commentsGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await useFakeModule("comments");
  const handle = attachParts({
    root: createHost("<p>文書</p>"),
    features: { comments: true },
    commentStore: createStore(),
    docId: "panel-setup",
    isCurrent: () => true,
    warned: { missingStore: false },
  });
  await settlePart("comments");
  expect(recorder.attachComments).toHaveLength(1);
  // 実行: attachComments の解決の前に削除し、その後に再読み込みする
  handle.detach();
  release();
  // 検証
  await expect(handle.reloadComments()).resolves.toBeUndefined();
  expect(recorder.reload).toBe(0);
  expect(recorder.attachCommentsDetached).toBe(1);
});

// コメントの本文の id: のリンクを利用側の関数で解決する（正常系）
test("test_attach_parts_when_comment_body_id_link", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const recorder = await resetParts();
  await useFakeModule("comments");
  const handle = attachParts({
    root: createHost("<p>文書</p>"),
    features: { comments: true },
    commentStore: createStore(),
    docId: "panel-setup",
    isCurrent: () => true,
    warned: { missingStore: false },
    resolveIdLink: () => "/docs/a",
  });
  // 実行
  await handle.reloadComments();
  // 検証
  expect(drawnBody({ recorder, body: "[a](id:A)" })).toContain(
    '<a href="/docs/a">a</a>',
  );
  handle.detach();
});

// ビューと map を付け終え、図のアイコンの待ちが終わるまで whenDrawn が解決しない（正常系）
test("test_attach_parts_when_drawn_awaited", async () => {
  const { attachParts } = await loadMountParts();
  const { setPartModuleLoader } = await loadPartModules();
  const { resolveConfig } = await import("../../../src/config.ts");
  for (const last of ["view", "map", "icons"] as const) {
    // 準備
    await resetParts();
    const signals = {
      view: createSignal(),
      map: createSignal(),
      icons: createSignal(),
    };
    setPartModuleLoader({
      name: "view",
      loader: () =>
        signals.view.promise.then(() => ({
          drawView: () => () => {},
          attachView: () => () => {},
        })),
    });
    setPartModuleLoader({
      name: "map",
      loader: () =>
        signals.map.promise.then(() => ({
          attachMap: ({
            hooks,
          }: {
            hooks: {
              onIcons?: (whenIconsReady: () => Promise<void>) => void;
            };
          }) => {
            hooks.onIcons?.(() => signals.icons.promise);
            return () => {};
          },
        })),
    });
    const { detach, whenDrawn } = attachParts({
      root: createHost(VIEW_AND_MAP),
      features: { views: true, map: true },
      isCurrent: () => true,
      warned: { missingStore: false },
      config: resolveConfig({}),
    });
    // 実行
    const drawn = whenDrawn();
    // 検証: 最後の合図を除く 2 つでは解決しない
    for (const name of ["view", "map", "icons"] as const) {
      if (name !== last) signals[name].resolve();
    }
    expect(await isSettled(drawn), last).toBe(false);
    signals[last].resolve();
    await expect(drawn, last).resolves.toBeUndefined();
    detach();
  }
});

// 部品のモジュールを読み込めなくても whenDrawn が解決する（異常系）
test("test_attach_parts_when_drawn_awaited_unavailable", async () => {
  // 準備
  const { attachParts } = await loadMountParts();
  const { resolveConfig } = await import("../../../src/config.ts");
  await resetParts();
  await useBrokenModule("view");
  await useBrokenModule("map");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createHost(VIEW_AND_MAP);
  const { detach, whenDrawn } = attachParts({
    root,
    features: { views: true, map: true },
    isCurrent: () => true,
    warned: { missingStore: false },
    config: resolveConfig({}),
  });
  // 実行・検証
  await expect(whenDrawn()).resolves.toBeUndefined();
  expect(root.querySelectorAll(".mdmark-map .mdmark-notice")).toHaveLength(1);
  detach();
});
