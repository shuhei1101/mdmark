import { afterEach, expect, test, vi } from "vitest";
import type { MapState } from "../../../../src/map/state.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { runSteps } from "../../helpers/layout-steps.ts";
import {
  CONFIG,
  enlargeMap,
  mapRange,
  mapViewportOf,
  SEQUENCE,
} from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";
import {
  expectLinesPlaced,
  expectTextInside,
  rectsOverlap,
  settleFrames,
} from "../../helpers/wrapped-text.ts";

/** シーケンス図を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSequenceView = () => import("../../../../src/map/sequence-view.ts");
const loadSpec = () => import("../../../../src/map/spec.ts");
const loadConfig = () => import("../../../../src/config.ts");

const handles: Array<{ destroy: () => void }> = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  removeRoots();
  states.clear();
  vi.restoreAllMocks();
  history.replaceState(null, "", location.pathname);
});

/** 図の状態の記録（`attachMap` の `hooks.states` の代わり。鍵は図の番号の文字） */
const states = new Map<string, Partial<MapState>>();

/** 保った 1 つ目の図の状態 */
const saved = () => states.get("1") ?? {};

/** シーケンス図を描いて付ける */
const setUp = async (
  ...[mermaid = SEQUENCE, prepare]: [
    mermaid?: string,
    prepare?: (root: HTMLElement) => void,
  ]
) => {
  const { attachMapSequence } = await loadSequenceView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid }) }).html,
  );
  prepare?.(root);
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapSequence({
        range,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs("").args,
          states,
        },
      }),
    ),
  );
  return root;
};

// Alt + →（正常系）
test("test_attach_map_sequence_when_reorder", async () => {
  // 準備
  const root = await setUp();
  const first = root.querySelector<HTMLElement>(
    '.map-participant[data-participant="user"] .mdmark-diagram-node-hit',
  ) as HTMLElement;
  first.focus();
  // 実行
  first.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
    }),
  );
  // 検証
  expect(saved().order?.slice(0, 2)).toEqual(["mount", "user"]);
  expect(document.activeElement).toBe(
    root.querySelector(
      '.map-participant[data-participant="user"] .mdmark-diagram-node-hit',
    ),
  );
});

// Enter で参加者を選ぶ（正常系）
test("test_attach_map_sequence_when_select_by_key", async () => {
  // 準備
  const root = await setUp();
  const hit = root.querySelector<HTMLElement>(
    '.map-participant[data-participant="mount"] .mdmark-diagram-node-hit',
  ) as HTMLElement;
  hit.focus();
  // 実行
  hit.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  // 検証
  expect(saved().selected).toEqual(["mount"]);
});

// 中だけを描く（正常系）
test("test_attach_map_sequence_when_enter_block", async () => {
  // 準備
  const root = await setUp();
  // 実行
  root
    .querySelector<HTMLButtonElement>(
      'button[aria-label="loop「map の範囲ごと」の中だけを見る"]',
    )
    ?.click();
  // 検証
  expect(saved().entered).toBe("1");
  const shown = [...root.querySelectorAll("[data-participant]")].map((item) =>
    item.getAttribute("data-participant"),
  );
  expect(shown).toEqual(["mount", "marker", "mermaid", "layout"]);
});

// 選んだ参加者の印（正常系）
test("test_attach_map_sequence_when_packets", async () => {
  // 準備
  const root = await setUp();
  const head = root.querySelector<HTMLElement>(
    '.map-participant[data-participant="mount"]',
  ) as HTMLElement;
  // 実行
  head.click();
  // 検証
  const lines = [...root.querySelectorAll(".map-packet[data-message]")].map(
    (item) => Number(item.getAttribute("data-message")),
  );
  expect(lines.length).toBeGreaterThan(0);
  const { parseSequence } = await import("../../../../src/map/sequence.ts");
  const { SEQUENCE: source } = await import("../../helpers/map.ts");
  const messages = parseSequence(source).messages;
  for (const at of lines) {
    const message = messages[at];
    expect(message?.from === "mount" || message?.to === "mount").toBe(true);
  }
});

// 並べ替えのドラッグを pointercancel で止めたとき、並び順を変えない（正常系）
test("test_attach_map_sequence_when_reorder_cancelled", async () => {
  // 準備: 参加者を列に並べるため、描いた文書の CSS を読み込む
  addStyles();
  const root = await setUp();
  const heads = [...root.querySelectorAll<HTMLElement>(".map-participant")];
  const first = heads[0] as HTMLElement;
  const fourth = heads[3] as HTMLElement;
  const start = first.getBoundingClientRect();
  const goal = fourth.getBoundingClientRect();
  const point = (x: number) => ({
    bubbles: true,
    pointerId: 1,
    button: 0,
    pointerType: "touch",
    clientX: x,
    clientY: start.y + 2,
  });
  // 実行: 4 人目の列まで動かしてから pointercancel、続けて pointerup
  first.dispatchEvent(new PointerEvent("pointerdown", point(start.x + 2)));
  window.dispatchEvent(
    new PointerEvent("pointermove", point(goal.x + goal.width / 2)),
  );
  window.dispatchEvent(
    new PointerEvent("pointercancel", point(goal.x + goal.width / 2)),
  );
  window.dispatchEvent(
    new PointerEvent("pointerup", point(goal.x + goal.width / 2)),
  );
  // 検証
  expect(saved().order).toBeUndefined();
  expect(root.querySelector(".map-insert-line")).toBeNull();
  expect(
    root.querySelector<HTMLElement>('[data-participant="user"]')?.style
      .translate,
  ).toBe("");
});

// 設定に無くても actor に人のアイコンを付ける（正常系）
test("test_attach_map_sequence_when_actor_default", async () => {
  // 準備
  const { attachMapSequence } = await loadSequenceView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const mermaid =
    "sequenceDiagram\n  actor U as 読者\n  participant P\n  U->>P: 開く\n";
  const iconOf = ({ root, id }: { root: HTMLElement; id: string }) =>
    root
      .querySelector(`[data-participant="${id}"] .mdmark-map-icon`)
      ?.getAttribute("data-icon") ?? null;
  const attachWith = (kinds: Record<string, { icon: string }>) => {
    const root = createRootFromHtml(
      renderDoc({ markdown: mapRange({ mermaid }) }).html,
    );
    const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
    handles.push(
      runSteps(
        attachMapSequence({
          range,
          config: resolveConfig({ config: { map: { ...CONFIG, kinds } } }),
          options: { args: parseMapArgs("").args, states },
        }),
      ),
    );
    return root;
  };
  // 実行
  const withoutActor = attachWith({});
  const withActor = attachWith({ actor: { icon: "smile" } });
  // 検証
  expect(iconOf({ root: withoutActor, id: "U" })).toBe("user");
  expect(iconOf({ root: withoutActor, id: "P" })).toBeNull();
  expect(iconOf({ root: withActor, id: "U" })).toBe("smile");
  // 人のアイコンは種類の行に svg で描かれる
  expect(
    withoutActor.querySelector(
      '[data-participant="U"] .mdmark-diagram-node-kind svg',
    ),
  ).not.toBeNull();
});

/** 強調で薄くした要素を、要素の種類と持ち主で並べる */
const dimmedKeys = (root: HTMLElement): string[] =>
  [...root.querySelectorAll(".map-dim")]
    .map((element) =>
      [
        element.tagName,
        element.getAttribute("data-participant") ?? "",
        element.getAttribute("data-lifeline") ?? "",
        element.getAttribute("data-message") ?? "",
        element.classList.contains("mdmark-diagram-label") ? "label" : "",
      ].join("|"),
    )
    .sort();

/** 参加者を押して選び、Esc で解いて、選んだときに薄くした要素を返却する */
const dimmedWhenSelected = ({
  root,
  id,
}: {
  root: HTMLElement;
  id: string;
}): string[] => {
  const head = root.querySelector<HTMLElement>(
    `.map-participant[data-participant="${id}"]`,
  ) as HTMLElement;
  head.click();
  const keys = dimmedKeys(root);
  root
    .querySelector(".mdmark-map figure")
    ?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  return keys;
};

/** その参加者が送る・受けるメッセージの線の数 */
const messageCountOf = async (id: string): Promise<number> => {
  const { parseSequence } = await import("../../../../src/map/sequence.ts");
  return parseSequence(SEQUENCE).messages.filter(
    (message) => message.from === id || message.to === id,
  ).length;
};

/** ポインターの出来事を発火する */
const point = ({
  target,
  type,
  options = {},
}: {
  target: Element;
  type: "pointerover" | "pointerout";
  options?: { pointerType?: string; relatedTarget?: Element | null };
}) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerId: 1,
      pointerType: options.pointerType ?? "mouse",
      relatedTarget: options.relatedTarget ?? null,
    }),
  );

const lifelineHitOf = ({ root, id }: { root: HTMLElement; id: string }) =>
  root.querySelector(`.map-lifeline-hit[data-lifeline="${id}"]`) as Element;
const headOf = ({ root, id }: { root: HTMLElement; id: string }) =>
  root.querySelector(`.map-participant[data-participant="${id}"]`) as Element;

// ライフラインのポインターの強調（正常系）
test("test_attach_map_sequence_when_participant_hovered", async () => {
  // 準備
  const root = await setUp();
  const expected = dimmedWhenSelected({ root, id: "mount" });
  const stored = JSON.stringify(states.get("1"));
  const hit = lifelineHitOf({ root, id: "mount" });
  // 実行
  point({ target: hit, type: "pointerover" });
  const hovered = dimmedKeys(root);
  const packets = root.querySelectorAll(".map-packets-hover").length;
  point({
    target: hit,
    type: "pointerout",
    options: { relatedTarget: document.body },
  });
  // 検証
  expect(expected.length).toBeGreaterThan(0);
  expect(hovered).toEqual(expected);
  expect(packets).toBe(await messageCountOf("mount"));
  expect(dimmedKeys(root)).toEqual([]);
  expect(root.querySelector(".map-packets-hover")).toBeNull();
  expect(JSON.stringify(states.get("1"))).toBe(stored);
});

// 選んでいる間はポインターで変えない（正常系）
test("test_attach_map_sequence_when_hovered_while_selected", async () => {
  // 準備
  const root = await setUp();
  (headOf({ root, id: "mount" }) as HTMLElement).click();
  const before = dimmedKeys(root);
  // 実行
  point({
    target: root.querySelector(
      '.map-participant[data-participant="layout"] .mdmark-diagram-node-hit',
    ) as Element,
    type: "pointerover",
  });
  // 検証
  expect(dimmedKeys(root)).toEqual(before);
  expect(root.querySelector(".map-packets-hover")).toBeNull();
});

// 選択を解いた直後は出さない（正常系）
test("test_attach_map_sequence_when_hovered_after_unselect", async () => {
  // 準備
  const root = await setUp();
  const expected = dimmedWhenSelected({ root, id: "mount" });
  // 実行: 箱を押して選び、もう一度押して解き、同じ箱にポインターを合わせる
  point({ target: headOf({ root, id: "mount" }), type: "pointerover" });
  (headOf({ root, id: "mount" }) as HTMLElement).click();
  (headOf({ root, id: "mount" }) as HTMLElement).click();
  point({ target: headOf({ root, id: "mount" }), type: "pointerover" });
  const afterUnselect = dimmedKeys(root);
  point({
    target: headOf({ root, id: "mount" }),
    type: "pointerout",
    options: { relatedTarget: document.body },
  });
  point({ target: headOf({ root, id: "mount" }), type: "pointerover" });
  // 検証
  expect(afterUnselect).toEqual([]);
  expect(dimmedKeys(root)).toEqual(expected);
});

// タッチでは出さない（正常系）
test("test_attach_map_sequence_when_hovered_by_touch", async () => {
  // 準備
  const root = await setUp();
  // 実行
  point({
    target: lifelineHitOf({ root, id: "mount" }),
    type: "pointerover",
    options: { pointerType: "touch" },
  });
  // 検証
  expect(dimmedKeys(root)).toEqual([]);
  expect(root.querySelector(".map-packets-hover")).toBeNull();
});

// 名前の文字の上も箱に含める（正常系）
test("test_attach_map_sequence_when_hovered_on_name", async () => {
  // 準備
  const root = await setUp();
  const expected = dimmedWhenSelected({ root, id: "mount" });
  const name = root.querySelector(
    '.map-participant[data-participant="mount"] .mdmark-diagram-node-name',
  ) as Element;
  const hit = root.querySelector(
    '.map-participant[data-participant="mount"] .mdmark-diagram-node-hit',
  ) as Element;
  // 実行
  point({ target: name, type: "pointerover" });
  const onName = dimmedKeys(root);
  point({ target: hit, type: "pointerover" });
  point({ target: hit, type: "pointerout", options: { relatedTarget: name } });
  // 検証
  expect(onName).toEqual(expected);
  expect(dimmedKeys(root)).toEqual(expected);
});

// Esc で解いた直後は出さない（正常系）
test("test_attach_map_sequence_when_hovered_after_escape", async () => {
  // 準備
  const root = await setUp();
  (headOf({ root, id: "mount" }) as HTMLElement).click();
  // 実行
  point({ target: headOf({ root, id: "mount" }), type: "pointerover" });
  root
    .querySelector(".mdmark-map figure")
    ?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  point({ target: headOf({ root, id: "mount" }), type: "pointerover" });
  // 検証
  expect(dimmedKeys(root)).toEqual([]);
  expect(root.querySelector(".map-packets-hover")).toBeNull();
});

// シーケンス図の一覧の表示（正常系）
test("test_attach_map_sequence_when_list", async () => {
  // 準備
  addStyles();
  const { attachMapSequence } = await loadSequenceView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const mermaid =
    "sequenceDiagram\n  participant user as 利用側のページ\n  participant mount as mount\n  participant parse as 記法の読み取り\n  user->>mount: 設定と Markdown\n  mount->>parse: map の範囲\n  parse-->>mount: 読み取った図\n  mount-->>user: 描いた文書\n";
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid }) }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapSequence({
        range,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs("").args,
          states,
        },
      }),
    ),
  );
  // 実行
  root.querySelector<HTMLButtonElement>('[data-tool="list"]')?.click();
  // 検証
  const items = [
    ...root.querySelectorAll<HTMLElement>('[role="tree"] [role="treeitem"]'),
  ];
  expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
    "利用側のページ → mount: 設定と Markdown",
    "mount → 記法の読み取り: map の範囲",
    "記法の読み取り → mount: 読み取った図",
    "mount → 利用側のページ: 描いた文書",
  ]);
  expect(items.some((item) => item.hasAttribute("aria-expanded"))).toBe(false);
});

// 設定の塗り方と色合いを参加者のホバーの印にも当てる（正常系）
test("test_attach_map_sequence_when_packet_style", async () => {
  // 準備: map.packets を指定して描く
  const { attachMapSequence } = await loadSequenceView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid: SEQUENCE }) }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapSequence({
        range,
        config: resolveConfig({
          config: {
            map: { ...CONFIG, packets: { fill: "glow", palette: "vivid" } },
          },
        }),
        options: { args: parseMapArgs("").args, states },
      }),
    ),
  );
  // 実行: mount の参加者の箱にポインターを乗せる
  point({ target: lifelineHitOf({ root, id: "mount" }), type: "pointerover" });
  // 検証
  const packets = root.querySelectorAll(".map-packets-hover .map-packet");
  expect(packets.length).toBeGreaterThan(0);
  for (const packet of packets) {
    expect(packet.getAttribute("data-fill")).toBe("glow");
  }
  expect(root.querySelector('[data-packet-palette="vivid"]')).not.toBeNull();
});

/** 要素の中央を押し、動かさずに離す（ブラウザと同じく離した後に click も送る。イベントは要素から window まで伝わる） */
const pressStill = (element: Element): void => {
  const box = element.getBoundingClientRect();
  const point = {
    bubbles: true,
    pointerId: 1,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  element.dispatchEvent(new PointerEvent("pointerdown", point));
  element.dispatchEvent(new PointerEvent("pointerup", point));
  element.dispatchEvent(new MouseEvent("click", point));
};

/** 参加者 `id` の箱 */
const participantBox = ({ root, id }: { root: HTMLElement; id: string }) =>
  root.querySelector(`.map-participant[data-participant="${id}"]`) as Element;

// 参加者を動かさずに押しても移動のボタンを出さない（正常系）
test("test_attach_map_sequence_when_click_without_drag", async () => {
  // 準備
  const root = await setUp();
  // 実行: 2 人目の参加者の箱を動かさずに押す
  pressStill(participantBox({ root, id: "mount" }));
  // 検証: 選ばれ、移動のボタンも popover のメニューも無く、並び順が変わらない
  await vi.waitFor(() => {
    expect(saved().selected).toEqual(["mount"]);
  });
  expect(root.querySelector(".map-move")).toBeNull();
  expect(document.querySelector("[popover]")).toBeNull();
  expect(saved().order?.slice(0, 3) ?? ["user", "mount", "marker"]).toEqual([
    "user",
    "mount",
    "marker",
  ]);
});

// 改行を持つメッセージの再生（正常系）
test("test_attach_map_sequence_when_line_breaks", async () => {
  // 準備
  const root = await setUp(
    "sequenceDiagram\n  participant a as 元の一<br>元の二\n  participant b as 先の一<br>先の二\n  a->>b: 文の一<br>文の二\n",
  );
  // 実行
  root.querySelector<HTMLElement>(".map-band-seg")?.click();
  // 検証
  const band = ["title", "text"].map(
    (name) => root.querySelector(`.map-band-${name}`)?.textContent ?? "",
  );
  expect(band.join(" ")).toContain("文の一 文の二");
  expect(band.join(" ")).toContain("元の一 元の二");
  expect(band.join(" ")).toContain("先の一 先の二");
  for (const text of band) expect(text.split("\n")[0]).not.toContain("<br>");
});

// 変えた高さを、開閉の後にもう一度付けても保つ（正常系）
test("test_attach_map_sequence_when_height_restored", async () => {
  // 準備
  addStyles();
  /** 付けた図を片付け、同じ範囲をもう一度付ける */
  const attachAgain = async () => {
    for (const handle of handles.splice(0)) handle.destroy();
    removeRoots();
    return setUp();
  };
  const first = await attachAgain();
  const initial = mapViewportOf(first).clientHeight;
  // 実行
  const changed = enlargeMap(first);
  first.querySelector<HTMLButtonElement>('[data-fragment-toggle="2"]')?.click();
  const again = await attachAgain();
  // 検証
  expect(Number.parseFloat(changed)).toBeGreaterThan(initial);
  expect(mapViewportOf(again).style.height).toBe(changed);
  expect(saved().collapsed).toEqual(["2"]);
  expect(
    again
      .querySelector('[data-fragment-toggle="2"]')
      ?.getAttribute("aria-expanded"),
  ).toBe("false");
  // 実行: 新規の記録で付ける
  states.clear();
  const plain = await attachAgain();
  // 検証
  expect(mapViewportOf(plain).clientHeight).toBe(initial);
});

/** 改行を持たない長いノートの文 */
const LONG_NOTE =
  "範囲のマーカーと補足を読み取り、図の種類ごとの部品を選んでから配置を決める";

/** 長い名前の参加者と長いノートを持つシーケンス図 */
const LONG_LABELS = [
  "sequenceDiagram",
  "  participant a as 画面",
  "  participant b as 利用者の登録から請求の確定までを受け持つサービス",
  "  participant c as 保存先",
  "  a->>b: 送る",
  `  Note right of b: ${LONG_NOTE}`,
  "  b->>c: 次のメッセージ",
  "",
].join("\n");

/** 図のノートの要素 */
const noteOf = (root: HTMLElement): HTMLElement =>
  root.querySelector<HTMLElement>(".map-seq-note") as HTMLElement;

/** 図のメッセージのラベル */
const messageLabelOf = ({ root, at }: { root: HTMLElement; at: number }) =>
  root.querySelector<HTMLElement>(
    `.mdmark-diagram-label[data-message="${String(at)}"]`,
  ) as HTMLElement;

// 改行を持たない長い参加者の名前とノート（正常系）
test("test_attach_map_sequence_when_long_labels", async () => {
  // 準備・実行
  addStyles();
  const root = await setUp(LONG_LABELS);
  // 検証
  for (const box of root.querySelectorAll(".map-participant"))
    expectTextInside({
      text: box.querySelector(".mdmark-diagram-node-name") as Element,
      box,
    });
  const note = noteOf(root);
  expectTextInside({ text: note, box: note });
  expectLinesPlaced(root);
  expect(
    rectsOverlap({
      a: note.getBoundingClientRect(),
      b: messageLabelOf({ root, at: 1 }).getBoundingClientRect(),
    }),
  ).toBe(false);
});

// 並べ替えでノートの幅が変わる（正常系）
test("test_attach_map_sequence_when_reordered_note", async () => {
  // 準備
  addStyles();
  const root = await setUp(
    `sequenceDiagram\n  participant a\n  participant b\n  participant c\n  a->>b: 送る\n  Note over a,b: ${LONG_NOTE}${LONG_NOTE}\n  b->>c: 次\n`,
  );
  const linesOf = () => Number(noteOf(root).dataset["wrapLines"]);
  const gapOf = () =>
    messageLabelOf({ root, at: 1 }).getBoundingClientRect().top -
    noteOf(root).getBoundingClientRect().top;
  const before = { lines: linesOf(), gap: gapOf() };
  // 実行: b を c の右へ移し、ノートの幅を 1 列分広げる
  root
    .querySelector<HTMLElement>(
      '.map-participant[data-participant="b"] .mdmark-diagram-node-hit',
    )
    ?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        altKey: true,
        bubbles: true,
      }),
    );
  // 検証
  expect(linesOf()).toBeLessThan(before.lines);
  expect(gapOf() - before.gap).toBeCloseTo((linesOf() - before.lines) * 18, 0);
  expectLinesPlaced(root);
});

// 書体を読み込み終えた後の再計測（正常系）
test("test_attach_map_sequence_when_fonts_ready", async () => {
  // 準備
  addStyles();
  let resolveReady: (fonts: FontFaceSet) => void = () => undefined;
  const ready = new Promise<FontFaceSet>((resolve) => {
    resolveReady = resolve;
  });
  vi.spyOn(document.fonts, "ready", "get").mockReturnValue(ready);
  const changed = await setUp(LONG_LABELS);
  const kept = await setUp(LONG_LABELS);
  const destroyed = await setUp(LONG_LABELS);
  for (const root of [changed, destroyed])
    root
      .querySelector<HTMLElement>("figure")
      ?.style.setProperty("letter-spacing", "6px");
  handles.splice(2, 1)[0]?.destroy();
  const headOf = (root: HTMLElement) => root.querySelector(".map-participant");
  const heads = [kept, destroyed].map(headOf);
  const before = Number(noteOf(changed).dataset["wrapLines"]);
  // 実行: 後に登録した処理の時点で、再配置を終えている
  const after = ready.then(() => {
    expectLinesPlaced(changed);
    return Number(noteOf(changed).dataset["wrapLines"]);
  });
  resolveReady(document.fonts);
  // 検証
  expect(await after).toBeGreaterThan(before);
  await settleFrames();
  for (const [at, root] of [kept, destroyed].entries())
    expect(headOf(root)).toBe(heads[at]);
});

// 閉じた折りたたみの中の図（正常系）
test("test_attach_map_sequence_when_shown_later", async () => {
  // 準備
  addStyles();
  const root = await setUp(LONG_LABELS, (element) => {
    element.style.display = "none";
  });
  // 実行
  root.style.display = "";
  await settleFrames();
  // 検証
  const note = noteOf(root);
  expectTextInside({ text: note, box: note });
  expectLinesPlaced(root);
});

// 参加者を並べ替えたときに、図の枠へ通知する（正常系）
test("test_attach_map_sequence_when_reorder_notified", async () => {
  // 準備
  const { DIAGRAM_MOVE_EVENT } = await import(
    "../../../../src/diagram/label-overflow.interact.ts"
  );
  const root = await setUp();
  const phases: unknown[] = [];
  root.addEventListener(
    DIAGRAM_MOVE_EVENT,
    (event) => {
      if (event instanceof CustomEvent) phases.push(event.detail);
    },
    { capture: true },
  );
  // 実行
  root
    .querySelector<HTMLElement>(
      '.map-participant[data-participant="user"] .mdmark-diagram-node-hit',
    )
    ?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        altKey: true,
        bubbles: true,
      }),
    );
  // 検証
  expect(phases).toEqual([{ phase: "start" }, { phase: "end" }]);
});
