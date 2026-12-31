import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { MdmarkFlowDefinition } from "../../../../src/diagram/definition.ts";
import {
  renderDiagramFrame,
  renderFlow,
} from "../../../../src/diagram/diagram.part.ts";
import { renderMermaidDiagram } from "../../../../src/diagram/mermaid.part.ts";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { countLayouts } from "../../helpers/layout-steps.ts";

/** 図の操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDiagrams = () =>
  import("../../../../src/diagram/diagram.interact.ts");

const detachers: Array<() => void> = [];

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** 幅 `width`・高さ `height` の mermaid の図を図の枠に描いた HTML（枠の id は `id`） */
const mermaidFigure = ({
  width,
  height,
  id,
}: {
  width: number;
  height: number;
  id: string;
}): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"><rect width="${String(width)}" height="${String(height)}" fill="none"></rect></svg>`;
  return renderDiagramFrame({
    frame: { kind: "mermaid", title: "大きさを決めた図", legend: [], id },
    body: renderMermaidDiagram({ svg, width, height }),
  });
};

/** 幅 `rootWidth`px の描く先の要素に、幅 `width`・高さ `height` の mermaid の図を描く */
const createSizedRoot = ({
  size,
  rootWidth = 600,
}: {
  size: { width: number; height: number };
  rootWidth?: number;
}): HTMLElement => {
  const root = createRootFromHtml(
    mermaidFigure({ width: size.width, height: size.height, id: "d1" }),
  );
  root.style.width = `${String(rootWidth)}px`;
  root.style.setProperty("--mdmark-padding", "0");
  return root;
};

/** 幅 600px の描く先の要素に、幅 1100 の mermaid の図を描く */
const createDiagramRoot = (): HTMLElement => {
  return createSizedRoot({ size: { width: 1100, height: 400 } });
};

/** 幅 600px の描く先の要素に、幅 600・高さ 1200 の mermaid の図（全体が収まる倍率が 1 になる縦長の図）を描く */
const createTallDiagramRoot = (): HTMLElement => {
  return createSizedRoot({ size: { width: 600, height: 1200 } });
};

/** 説明を持つノード 2 つの map の構成図（幅 1100） */
const TIP_FLOW: MdmarkFlowDefinition = {
  width: 1100,
  height: 160,
  nodes: [
    {
      id: "recv",
      name: "受け取り",
      hint: "問い合わせのメールを 1 通ずつ読む",
      x: 24,
      y: 40,
      w: 180,
      h: 72,
      style: { label: "処理", icon: "cog" },
    },
    {
      id: "store",
      name: "記録",
      hint: "本文と送信者のアドレスを保存する",
      x: 896,
      y: 40,
      w: 180,
      h: 72,
      style: { label: "保存先", icon: "database" },
    },
  ],
  wires: [],
};

/** 幅 600px の描く先の要素に、説明を持つノード 2 つの map の構成図を描く */
const createTipRoot = (): HTMLElement => {
  const root = createRootFromHtml(
    renderDiagramFrame({
      frame: { kind: "map", title: "問い合わせの処理", legend: [], id: "tips" },
      body: renderFlow({
        definition: TIP_FLOW,
        id: "tips",
        options: { hints: true },
      }),
    }),
  );
  root.style.width = "600px";
  root.style.setProperty("--mdmark-padding", "0");
  return root;
};

/** スクリーンリーダー向けの名前でボタンを探す */
const button = ({
  root,
  name,
}: {
  root: ParentNode;
  name: string;
}): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>(
    `button[aria-label="${name}"]`,
  );
  if (!found) {
    throw new Error(`ボタンが無い: ${name}`);
  }
  return found;
};

/** 倍率のボタン（スクリーンリーダー向けの名前が `倍率 {今の倍率}。全体が収まる倍率に戻す`） */
const zoomButton = (root: ParentNode): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>(
    'button[aria-label^="倍率"]',
  );
  if (!found) {
    throw new Error("倍率のボタンが無い");
  }
  return found;
};

/** 倍率の表示 */
const zoomText = (root: ParentNode): string => {
  return zoomButton(root).textContent;
};

/** 図の表示する枠 */
const viewportOf = (root: ParentNode): HTMLElement => {
  const found = root.querySelector<HTMLElement>(
    '[role="group"][aria-roledescription="図"]',
  );
  if (!found) {
    throw new Error("表示する枠が無い");
  }
  return found;
};

// 全体が収まる倍率で開き、拡大と戻すができる（正常系）
test("test_attach_diagrams", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  // 実行
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 検証
  expect(zoomText(root)).toBe("100%");
  expect(button({ root, name: "縮小" }).disabled).toBe(false);
  button({ root, name: "拡大" }).click();
  expect(zoomText(root)).toBe("125%");
  viewportOf(root).focus();
  await userEvent.keyboard("0");
  expect(zoomText(root)).toBe("100%");
});

// 上限で拡大を押せなくする（正常系）
test("test_attach_diagrams_when_max", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 実行
  for (let i = 0; i < 10; i += 1) {
    button({ root, name: "拡大" }).click();
  }
  // 検証
  expect(zoomText(root)).toBe("500%");
  expect(button({ root, name: "拡大" }).disabled).toBe(true);
});

// 拡大した間だけ表示する枠の data-at-fit を外し、矢印キーで動かす（正常系）
test("test_attach_diagrams_when_panned", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  expect(viewportOf(root).hasAttribute("data-at-fit")).toBe(true);
  button({ root, name: "拡大" }).click();
  button({ root, name: "拡大" }).click();
  const viewport = viewportOf(root);
  const before = viewport.scrollLeft;
  // 実行
  viewport.focus();
  await userEvent.keyboard("{ArrowRight}");
  // 検証
  expect(viewport.hasAttribute("data-at-fit")).toBe(false);
  expect(root.querySelector('[data-group="pan"]')).toBeNull();
  expect(viewport.scrollLeft - before).toBe(80);
});

// 倍率のボタンで開いたときの倍率と位置に戻す（正常系）
test("test_attach_diagrams_when_zoom_button", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  button({ root, name: "拡大" }).click();
  button({ root, name: "拡大" }).click();
  const viewport = viewportOf(root);
  viewport.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(viewport.scrollLeft).toBeGreaterThan(0);
  expect(zoomButton(root).getAttribute("aria-label")).toBe(
    "倍率 156%。全体が収まる倍率に戻す",
  );
  // 実行
  zoomButton(root).click();
  // 検証
  expect(zoomText(root)).toBe("100%");
  expect(viewport.scrollLeft).toBe(0);
  expect(zoomButton(root).getAttribute("aria-label")).toBe(
    "倍率 100%。全体が収まる倍率に戻す",
  );
  // 実行: 開いたときの倍率のままでも押せる
  expect(zoomButton(root).disabled).toBe(false);
  zoomButton(root).click();
  // 検証
  expect(zoomText(root)).toBe("100%");
});

// ホイールで倍率を変えず、開いたときの倍率では受け取らない（正常系）
test("test_attach_diagrams_when_wheel", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  const viewport = viewportOf(root);
  const event = new WheelEvent("wheel", {
    deltaY: -100,
    bubbles: true,
    cancelable: true,
  });
  // 実行
  viewport.dispatchEvent(event);
  // 検証
  expect(zoomText(root)).toBe("100%");
  expect(event.defaultPrevented).toBe(false);
});

// 開いたときの高さを --mdmark-diagram-max-height で抑え、上限を図の全体が収まる高さにする（正常系）
test("test_attach_diagrams_when_tall", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createTallDiagramRoot();
  // 実行
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 検証
  const viewport = viewportOf(root);
  expect(viewport.clientHeight).toBe(576);
  expect(viewport.style.maxHeight).toBe("1200px");
});

// 利用側が高さを変えると、36rem を超えて図の全体が収まる高さまで広がり、倍率に合わせて上限を付け替える（正常系）
test("test_attach_diagrams_when_resized", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createTallDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  const viewport = viewportOf(root);
  // 実行: 36rem を超える高さにする
  viewport.style.height = "1000px";
  // 検証
  expect(viewport.clientHeight).toBe(1000);
  // 実行: 図の全体が収まる高さを超える高さにする
  viewport.style.height = "1500px";
  // 検証: 上限で止まる
  expect(viewport.clientHeight).toBe(1200);
  // 実行: 拡大する
  button({ root, name: "拡大" }).click();
  // 検証: 上限を今の倍率に合わせる
  expect(viewport.style.maxHeight).toBe("1500px");
  // 実行: 開いたときの倍率に戻す
  viewport.focus();
  await userEvent.keyboard("0");
  // 検証
  expect(viewport.clientHeight).toBe(576);
  expect(viewport.style.maxHeight).toBe("1200px");
});

// 削除すると監視も削除される（正常系）
test("test_attach_diagrams_when_cleaned_up", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const disconnect = vi.spyOn(ResizeObserver.prototype, "disconnect");
  const root = createDiagramRoot();
  const detach = attachDiagrams({ root, placement: "top" });
  // 実行
  detach();
  button({ root, name: "拡大" }).click();
  // 検証
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(zoomText(root)).toBe("100%");
});

// 全画面を開いて Esc で閉じ、フォーカスを全画面のボタンへ戻す（正常系）
test("test_open_diagram_dialog", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  button({ root, name: "表示の操作を開く" }).click();
  const opener = button({ root, name: "全画面で開く" });
  // 実行
  opener.click();
  // 検証
  expect(root.querySelectorAll("dialog[open]")).toHaveLength(1);
  await userEvent.keyboard("{Escape}");
  expect(root.querySelector("dialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

// 複製した図に部品の操作を付け直し、閉じたら解除する（正常系）
test("test_open_diagram_dialog_when_attach_modal", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  const calls: Array<{ modal: HTMLElement; source: HTMLElement }> = [];
  let detached = 0;
  detachers.push(
    attachDiagrams({
      root,
      placement: "top",
      attachModal: ({ modal, source }) => {
        calls.push({ modal, source });
        return () => {
          detached += 1;
        };
      },
    }),
  );
  const figure = root.querySelector("figure.mdmark-diagram");
  button({ root, name: "表示の操作を開く" }).click();
  // 実行
  button({ root, name: "全画面で開く" }).click();
  const dialog = root.querySelector("dialog");
  // 検証
  expect(calls).toHaveLength(1);
  expect(dialog?.contains(calls[0]?.modal ?? null)).toBe(true);
  expect(calls[0]?.source).toBe(figure);
  expect(detached).toBe(0);
  button({ root: dialog as HTMLElement, name: "全画面を閉じる" }).click();
  // dialog の close イベントは非同期に届く
  await vi.waitFor(() => {
    expect(detached).toBe(1);
  });
});

// ツールチップを開いている間の Esc は、何度でもツールチップだけを閉じる（正常系）
test("test_open_diagram_dialog_when_tip_open", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createTipRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  button({ root, name: "表示の操作を開く" }).click();
  button({ root, name: "全画面で開く" }).click();
  const dialog = root.querySelector("dialog");
  if (!dialog) {
    throw new Error("全画面が開いていない");
  }
  const owners = [
    ...dialog.querySelectorAll<HTMLElement>(
      ".mdmark-diagram-info[aria-describedby]",
    ),
  ];
  expect(owners.length).toBeGreaterThanOrEqual(2);
  // 実行・検証
  for (const owner of owners.slice(0, 2)) {
    // 右上のパネルが重なるマーカーもあるため、フォーカスでツールチップを開く
    owner.focus();
    const tip = document.getElementById(
      owner.getAttribute("aria-describedby") ?? "",
    );
    expect(tip?.hidden).toBe(false);
    await userEvent.keyboard("{Escape}");
    expect(tip?.hidden).toBe(true);
    expect(dialog.open).toBe(true);
  }
});

/** 表示する枠の右下のリサイズハンドル */
const handleOf = (root: ParentNode): HTMLElement => {
  const found = root.querySelector<HTMLElement>(".mdmark-diagram-resize");
  if (!found) {
    throw new Error("リサイズハンドルが無い");
  }
  return found;
};

// リサイズハンドルで高さを変えると、全体が収まる倍率を幅と高さでもう一度求め、もう一度付けても保つ（正常系）
test("test_attach_diagrams_when_handle_resized", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const { attachDiagrams } = await loadDiagrams();
  // 幅 500・高さ 1600 の図（全体が収まる倍率は幅で決まり 1 になる縦長の図）
  const root = createSizedRoot({ size: { width: 500, height: 1600 } });
  const heights = new Map<string, number>();
  const detach = attachDiagrams({ root, placement: "bottom", heights });
  const viewport = viewportOf(root);
  const handle = handleOf(root);
  const point = { bubbles: true, pointerId: 1, button: 0, clientX: 10 };
  // 実行: 200px 下へドラッグする
  handle.dispatchEvent(
    new PointerEvent("pointerdown", { ...point, clientY: 100 }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", { ...point, clientY: 300 }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointerup", { ...point, clientY: 300 }),
  );
  // 検証: 高さが 576 + 200 になり、倍率は変わらない（全体が収まる倍率が下がった分、倍率の文字は 100% より大きい）
  expect(viewport.clientHeight).toBe(776);
  expect(zoomText(root)).not.toBe("100%");
  // 実行: 全体が収まる倍率に戻す
  viewport.focus();
  await userEvent.keyboard("0");
  // 検証
  expect(zoomText(root)).toBe("100%");
  expect(viewport.scrollHeight).toBeLessThanOrEqual(viewport.clientHeight + 1);
  // 実行: 削除してもう一度付ける
  detach();
  detachers.push(attachDiagrams({ root, placement: "bottom", heights }));
  // 検証
  expect(viewportOf(root).clientHeight).toBe(776);
});

// 指定した図だけに付け、倍率の下限を守る（正常系）
test("test_attach_diagrams_when_figures_given", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createRootFromHtml(
    `${mermaidFigure({ width: 1100, height: 400, id: "d1" })}\n${mermaidFigure({ width: 1100, height: 400, id: "d2" })}`,
  );
  root.style.width = "300px";
  root.style.setProperty("--mdmark-padding", "0");
  const [other, floored] = [
    ...root.querySelectorAll<HTMLElement>("figure.mdmark-diagram"),
  ];
  if (other === undefined || floored === undefined) {
    throw new Error("図が 2 つ無い");
  }
  floored.dataset["fitMin"] = "0.75";
  // 実行
  detachers.push(
    attachDiagrams({ root, placement: "bottom", figures: [floored] }),
  );
  // 検証
  const content = floored.querySelector<HTMLElement>(".mdmark-diagram-stage");
  expect(content?.style.transform).toBe("scale(0.75)");
  button({ root: floored, name: "拡大" }).click();
  expect(content?.style.transform).not.toBe("scale(0.75)");
  const before = zoomText(other);
  button({ root: other, name: "拡大" }).click();
  expect(zoomText(other)).toBe(before);
});

/** 幅 600・高さ 1200 の図に高さ 60px の参加者の行を入れた、表示する枠が高さ 400px の map のシーケンス図の描く先の要素 */
const createSequenceRoot = (): HTMLElement => {
  const root = createSizedRoot({ size: { width: 600, height: 1200 } });
  root.style.setProperty("--mdmark-diagram-max-height", "400px");
  root.style.setProperty("--mdmark-sticky-top", "48px");
  const figure = root.querySelector<HTMLElement>("figure.mdmark-diagram");
  if (figure) figure.dataset["diagram"] = "map";
  root
    .querySelector(".mdmark-diagram-stage")
    ?.insertAdjacentHTML(
      "afterbegin",
      '<div class="mdmark-diagram-seq-heads" style="width:600px;height:60px"></div>',
    );
  return root;
};

/** 参加者の行の `transform` */
const headsTransform = (root: ParentNode): string =>
  root.querySelector<HTMLElement>(".mdmark-diagram-seq-heads")?.style
    .transform ?? "";

// 文書をスクロールすると参加者の行を画面の上端に留め、下端で押し上げる（正常系）
test("test_attach_diagrams_when_page_scrolled", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createSequenceRoot();
  const spacer = document.createElement("div");
  spacer.style.height = "3000px";
  document.body.append(spacer);
  detachers.push(() => {
    spacer.remove();
  });
  detachers.push(attachDiagrams({ root, placement: "bottom" }));
  const viewport = viewportOf(root);
  const scrollBy = (target: number) => {
    window.scrollBy(0, viewport.getBoundingClientRect().top - target);
    window.dispatchEvent(new Event("scroll"));
  };
  // 実行: 表示する枠の上端を画面の上端より 100px 上に出す
  scrollBy(-100);
  // 検証
  await vi.waitFor(() => {
    expect(headsTransform(root)).toBe("translateY(148px)");
  });
  expect(
    root
      .querySelector(".mdmark-diagram-seq-heads")
      ?.classList.contains("is-stuck"),
  ).toBe(true);
  // 実行: 表示する枠の下端を画面の上端から 80px の位置にする
  scrollBy(80 - viewport.clientHeight);
  // 検証
  await vi.waitFor(() => {
    expect(headsTransform(root)).toBe("translateY(340px)");
  });
  window.scrollTo(0, 0);
});

// 全画面の中は表示する枠の上端だけに留める（正常系）
test("test_attach_diagrams_when_modal_heads", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createSequenceRoot();
  detachers.push(attachDiagrams({ root, placement: "bottom" }));
  button({ root, name: "全画面で開く" }).click();
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  const modalViewport = viewportOf(dialog as HTMLDialogElement);
  // 全画面の全体が収まる倍率では縦に動かせないため、拡大してから動かす
  button({ root: dialog as HTMLDialogElement, name: "拡大" }).click();
  button({ root: dialog as HTMLDialogElement, name: "拡大" }).click();
  const stage = (dialog as HTMLDialogElement).querySelector<HTMLElement>(
    ".mdmark-diagram-stage",
  );
  const scale = Number(
    /scale\(([\d.]+)\)/.exec(stage?.style.transform ?? "")?.[1] ?? "1",
  );
  // 実行
  modalViewport.scrollTop = 120;
  modalViewport.dispatchEvent(new Event("scroll"));
  // 検証（図の座標に直した 120px）
  await vi.waitFor(() => {
    expect(
      Number(
        /translateY\(([\d.]+)px\)/.exec(
          headsTransform(dialog as HTMLDialogElement),
        )?.[1],
      ),
    ).toBeCloseTo(120 / scale, 2);
  });
});

// mermaid の図の文字の上のドラッグは図を動かさない（正常系）
test("test_attach_diagrams_when_mermaid_text_drag", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  root
    .querySelector("svg")
    ?.insertAdjacentHTML(
      "beforeend",
      '<text x="40" y="40" class="nodeLabel">受付</text>',
    );
  detachers.push(attachDiagrams({ root, placement: "top" }));
  button({ root, name: "拡大" }).click();
  button({ root, name: "拡大" }).click();
  const viewport = viewportOf(root);
  const text = root.querySelector("svg text") as SVGTextElement;
  const drag = (target: Element) => {
    const point = { bubbles: true, pointerId: 1, button: 0, clientY: 100 };
    target.dispatchEvent(
      new PointerEvent("pointerdown", { ...point, clientX: 300 }),
    );
    target.dispatchEvent(
      new PointerEvent("pointermove", { ...point, clientX: 220 }),
    );
    target.dispatchEvent(
      new PointerEvent("pointerup", { ...point, clientX: 220 }),
    );
  };
  // 実行
  const before = viewport.scrollLeft;
  drag(text);
  const afterText = viewport.scrollLeft;
  drag(root.querySelector("svg rect") as Element);
  // 検証
  expect(afterText).toBe(before);
  expect(viewport.scrollLeft - afterText).toBe(80);
});

// 開閉のボタンでパネルを開き、もう一度押すと畳む（正常系）
test("test_attach_diagrams_when_panel_toggled", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createDiagramRoot();
  detachers.push(attachDiagrams({ root, placement: "top" }));
  const panel = root.querySelector<HTMLElement>(".mdmark-diagram-tools");
  const more = root.querySelector<HTMLButtonElement>(
    'button[data-tool="more"]',
  );
  if (!panel || !more) {
    throw new Error("パネルか開閉のボタンが無い");
  }
  // 実行
  more.click();
  // 検証
  expect(panel.hasAttribute("data-open")).toBe(true);
  expect(more.getAttribute("aria-expanded")).toBe("true");
  expect(more.getAttribute("aria-label")).toBe("表示の操作を閉じる");
  // 実行
  more.click();
  // 検証
  expect(panel.hasAttribute("data-open")).toBe(false);
  expect(more.getAttribute("aria-expanded")).toBe("false");
  expect(more.getAttribute("aria-label")).toBe("表示の操作を開く");
});

// id と、それを指す属性・矢じりと端の記号の参照を付け替える（正常系）
test("test_renumber_ids", async () => {
  // 準備
  const { renumberIds } = await loadDiagrams();
  const scope = document.createElement("div");
  scope.innerHTML = [
    '<svg><defs><marker id="map-1-head-0"></marker><marker id="map-1-head-0-from-circle"></marker></defs>',
    '<path marker-start="url(#map-1-head-0-from-circle)" marker-end="url(#map-1-head-0)"></path></svg>',
    '<span aria-describedby="map-1-tip-0" aria-details="map-1-term-tip-1"></span>',
  ].join("");
  // 実行
  renumberIds({ scope, from: "map-1", to: "map-1-modal" });
  // 検証
  expect(
    [...scope.querySelectorAll("marker")].map((marker) => marker.id),
  ).toEqual(["map-1-modal-head-0", "map-1-modal-head-0-from-circle"]);
  const path = scope.querySelector("path");
  expect(path?.getAttribute("marker-start")).toBe(
    "url(#map-1-modal-head-0-from-circle)",
  );
  expect(path?.getAttribute("marker-end")).toBe("url(#map-1-modal-head-0)");
  expect(scope.querySelector("span")?.getAttribute("aria-describedby")).toBe(
    "map-1-modal-tip-0",
  );
  expect(scope.querySelector("span")?.getAttribute("aria-details")).toBe(
    "map-1-modal-term-tip-1",
  );
});

/** 幅 1100 の mermaid の図を、図の枠の追加の引数を付けて描いた HTML */
const framedFigure = ({
  extra,
  id,
}: {
  extra: Record<string, unknown>;
  id: string;
}): string => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="400" viewBox="0 0 1100 400"><rect width="1100" height="400" fill="none"></rect></svg>';
  return renderDiagramFrame({
    frame: {
      kind: "mermaid",
      title: "大きさを決めた図",
      legend: [],
      id,
      ...extra,
    } satisfies Parameters<typeof renderDiagramFrame>[0]["frame"],
    body: renderMermaidDiagram({ svg, width: 1100, height: 400 }),
  });
};

// Raw のボタンで図と記法を切り替え、倍率を保つ（正常系）
test("test_attach_diagrams_when_raw_toggled", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createRootFromHtml(
    framedFigure({
      extra: { rawable: true, rawSource: "flowchart LR\n  a --> b" },
      id: "d1",
    }),
  );
  root.style.width = "600px";
  detachers.push(attachDiagrams({ root, placement: "top" }));
  button({ root, name: "拡大" }).click();
  const zoomed = zoomText(root);
  const raw = root.querySelector<HTMLButtonElement>(".mdmark-code-raw");
  // 実行
  raw?.click();
  const pressed = raw?.getAttribute("aria-pressed");
  const pre = root.querySelector<HTMLElement>("pre.mdmark-diagram-raw");
  const sizerHidden = root.querySelector<HTMLElement>(
    ".mdmark-diagram-sizer",
  )?.hidden;
  const preShown = pre !== null && !pre.hidden;
  raw?.click();
  // 検証
  expect(pressed).toBe("true");
  expect(preShown).toBe(true);
  expect(sizerHidden).toBe(true);
  expect(root.querySelector<HTMLElement>(".mdmark-diagram-sizer")?.hidden).toBe(
    false,
  );
  expect(zoomText(root)).toBe(zoomed);
  expect(zoomed).not.toBe("100%");
});

// data-wheel-zoom の図だけホイールで拡大し、ほかの図はページをスクロールさせる（正常系）
test("test_attach_diagrams_when_wheel_zoom", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const root = createRootFromHtml(
    `${framedFigure({ extra: { wheelZoom: true }, id: "d1" })}${framedFigure({ extra: {}, id: "d2" })}`,
  );
  root.style.width = "600px";
  detachers.push(attachDiagrams({ root, placement: "top" }));
  const [first, second] = [
    ...root.querySelectorAll<HTMLElement>("figure.mdmark-diagram"),
  ];
  if (!first || !second) {
    throw new Error("図が 2 つ無い");
  }
  const wheel = (figure: HTMLElement): WheelEvent => {
    const viewport = figure.querySelector<HTMLElement>(
      ".mdmark-diagram-viewport",
    );
    const rect = viewport?.getBoundingClientRect();
    const event = new WheelEvent("wheel", {
      deltaY: -100,
      bubbles: true,
      cancelable: true,
      clientX: (rect?.left ?? 0) + 10,
      clientY: (rect?.top ?? 0) + 10,
    });
    viewport?.dispatchEvent(event);
    return event;
  };
  const percent = (figure: HTMLElement): number =>
    Number.parseFloat(zoomText(figure));
  // 実行
  const firstEvent = wheel(first);
  const secondEvent = wheel(second);
  // 検証
  expect(first.hasAttribute("data-wheel-zoom")).toBe(true);
  expect(firstEvent.defaultPrevented).toBe(true);
  expect(percent(first)).toBeGreaterThan(100);
  expect(secondEvent.defaultPrevented).toBe(false);
  expect(percent(second)).toBe(100);
});

/** `tag` の要素（`data-fill` を付ける）の中に、幅 600・高さ 1200 の mermaid の図を描いた描く先の要素を入れる */
const createFillHost = ({
  tag,
  size,
}: {
  tag: string;
  size: { width: number; height?: number };
}): { host: HTMLElement; root: HTMLElement } => {
  const root = createTallDiagramRoot();
  root.style.removeProperty("width");
  const host = document.createElement(tag);
  host.dataset["fill"] = "";
  host.style.width = `${String(size.width)}px`;
  if (size.height !== undefined) {
    host.style.height = `${String(size.height)}px`;
  }
  document.body.append(host);
  host.append(root);
  detachers.push(() => {
    host.remove();
  });
  return { host, root };
};

/** 図の枠 */
const figureOf = (root: ParentNode): HTMLElement => {
  const found = root.querySelector<HTMLElement>("figure.mdmark-diagram");
  if (!found) {
    throw new Error("図の枠が無い");
  }
  return found;
};

/** 図の中身に掛けた倍率（`transform` の `scale()` の値） */
const stageScale = (root: ParentNode): number => {
  const transform =
    root.querySelector<HTMLElement>(".mdmark-diagram-stage")?.style.transform ??
    "";
  return Number.parseFloat(/scale\(([^)]+)\)/.exec(transform)?.[1] ?? "NaN");
};

/** 図の枠の下端と要素の下端の差 */
const bottomGap = ({
  figure,
  host,
}: {
  figure: HTMLElement;
  host: HTMLElement;
}): number => {
  return Math.abs(
    figure.getBoundingClientRect().bottom - host.getBoundingClientRect().bottom,
  );
};

// data-fill を持つ mdmark-map の要素の中の図を高さいっぱいに描き、高さの変化で全体が収まる倍率を求め直す（正常系）
test("test_attach_diagrams_when_fill", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { host, root } = createFillHost({
    tag: "mdmark-map",
    size: {
      width: 800,
      height: 600,
    },
  });
  // 実行
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 検証
  const figure = figureOf(root);
  const viewport = viewportOf(root);
  expect(figure.hasAttribute("data-fill")).toBe(true);
  expect(figure.hasAttribute("data-fill-fallback")).toBe(false);
  expect(bottomGap({ figure, host })).toBeLessThanOrEqual(1);
  expect(stageScale(root)).toBeCloseTo(viewport.clientHeight / 1200, 2);
  expect(zoomText(root)).toBe("100%");
  expect(handleOf(root).hidden).toBe(true);
  const scaleAt600 = stageScale(root);
  // 実行: 要素の高さを 400px にする
  host.style.height = "400px";
  // 検証: 倍率が小さくなり、表示は 100% のまま
  await vi.waitFor(() => {
    expect(stageScale(root)).toBeLessThan(scaleAt600);
  });
  expect(stageScale(root)).toBeCloseTo(viewport.clientHeight / 1200, 2);
  expect(zoomText(root)).toBe("100%");
  expect(bottomGap({ figure, host })).toBeLessThanOrEqual(1);
  // 実行: 拡大してから要素の高さを 500px にする
  button({ root, name: "拡大" }).click();
  expect(zoomText(root)).toBe("125%");
  host.style.height = "500px";
  // 検証: 拡大した倍率を保つ
  await vi.waitFor(() => {
    expect(bottomGap({ figure, host })).toBeLessThanOrEqual(1);
  });
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(zoomText(root)).toBe("125%");
});

// 高さの無い data-fill を持つ mdmark-map の要素では fill の無い図と同じ高さと倍率で描く（正常系）
test("test_attach_diagrams_when_fill_without_height", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { host, root } = createFillHost({
    tag: "mdmark-map",
    size: { width: 600 },
  });
  // 実行
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 検証
  const figure = figureOf(root);
  expect(figure.hasAttribute("data-fill-fallback")).toBe(true);
  expect(viewportOf(root).clientHeight).toBe(576);
  expect(handleOf(root).hidden).toBe(true);
  // 実行: 要素の高さを 400px にする
  host.style.height = "400px";
  // 検証
  await vi.waitFor(() => {
    expect(figure.hasAttribute("data-fill-fallback")).toBe(false);
  });
  expect(bottomGap({ figure, host })).toBeLessThanOrEqual(1);
});

// 要素に高さが無い図は、拡大した後に要素の幅が変わっても表示する枠の高さを保つ（正常系）
test("test_attach_diagrams_when_fill_without_height_after_zoom", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { host, root } = createFillHost({
    tag: "mdmark-map",
    size: { width: 600 },
  });
  detachers.push(attachDiagrams({ root, placement: "top" }));
  const figure = figureOf(root);
  const viewport = viewportOf(root);
  button({ root, name: "拡大" }).click();
  const height = viewport.style.height;
  // 実行: 要素の幅を 500px にする
  host.style.width = "500px";
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  expect(figure.hasAttribute("data-fill-fallback")).toBe(true);
  expect(height).not.toBe("");
  expect(viewport.style.height).toBe(height);
});

// mdmark-map の外の祖先の data-fill では今の描き方にする（正常系）
test("test_attach_diagrams_when_fill_outside_element", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { root } = createFillHost({
    tag: "div",
    size: { width: 600, height: 600 },
  });
  // 実行
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 検証
  const figure = figureOf(root);
  expect(figure.hasAttribute("data-fill")).toBe(false);
  expect(figure.hasAttribute("data-fill-fallback")).toBe(false);
  expect(handleOf(root).hidden).toBe(false);
  expect(viewportOf(root).clientHeight).toBe(576);
});

// data-fit-min を持つ図も、高さいっぱいに描く間は下限を使用せず全体を収める（正常系）
test("test_attach_diagrams_when_fill_with_fit_min", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { root } = createFillHost({
    tag: "mdmark-map",
    size: { width: 800, height: 600 },
  });
  figureOf(root).dataset["fitMin"] = "1";
  // 実行
  detachers.push(attachDiagrams({ root, placement: "top" }));
  // 検証
  const viewport = viewportOf(root);
  expect(stageScale(root)).toBeLessThan(1);
  expect(stageScale(root)).toBeCloseTo(viewport.clientHeight / 1200, 2);
  expect(zoomText(root)).toBe("100%");
});

/** 幅 600px の描く先の要素に、幅 1100 の図を `count` 件だけ描く */
const createManyDiagrams = (count: number): HTMLElement => {
  const root = createRootFromHtml(
    Array.from({ length: count }, (...[, index]) =>
      mermaidFigure({ width: 1100, height: 400, id: `m${String(index)}` }),
    ).join(""),
  );
  root.style.width = "600px";
  root.style.setProperty("--mdmark-padding", "0");
  return root;
};

/** 図ごとの、表示する枠の高さと中身の倍率 */
const figureStates = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>("figure.mdmark-diagram")].map(
    (figure) => ({
      height: viewportOf(figure).clientHeight,
      transform: figure.querySelector<HTMLElement>(".mdmark-diagram-stage")
        ?.style.transform,
    }),
  );

// 複数の図へまとめて付けても、レイアウトの計算の回数が図の数に比例しない（正常系）
test("test_attach_diagrams_when_many", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const attachAll = async (count: number) => {
    const root = createManyDiagrams(count);
    const { result, layouts } = await countLayouts(() =>
      attachDiagrams({ root, placement: "top" }),
    );
    detachers.push(result);
    return { layouts, states: figureStates(root) };
  };
  // 実行
  const one = await attachAll(1);
  const two = await attachAll(2);
  const six = await attachAll(6);
  // 検証
  expect(six.layouts).toBe(two.layouts);
  expect(six.states).toEqual(Array.from({ length: 6 }, () => one.states[0]));
});

// 参加者の行を持つ図へまとめて付けても、計算の回数が図の数に比例せず、行を留める位置が図ごとに決まる（正常系）
test("test_attach_diagram_steps_when_many", async () => {
  // 準備
  const { attachDiagramSteps } = await loadDiagrams();
  const spacer = document.createElement("div");
  spacer.style.height = "3000px";
  detachers.push(() => {
    spacer.remove();
    window.scrollTo(0, 0);
  });
  /** 図ごとの留める位置（2em は文字の大きさ 20px で 40px） */
  const topOf = (index: number) => (index % 2 === 0 ? 48 : 40);
  const attachAll = async (count: number) => {
    const roots = Array.from({ length: count }, (...[, index]) => {
      const root = createSequenceRoot();
      root.style.fontSize = "20px";
      root.style.setProperty(
        "--mdmark-sticky-top",
        index % 2 === 0 ? "48px" : "2em",
      );
      return root;
    });
    document.body.append(spacer);
    const { result, layouts } = await countLayouts(() =>
      runLayoutSteps(
        roots.map((root) =>
          attachDiagramSteps({
            root,
            figure: root.querySelector("figure.mdmark-diagram") as HTMLElement,
            placement: "bottom",
            heightRecord: { kept: undefined, save: () => {} },
          }),
        ),
      ),
    );
    detachers.push(...result);
    return { layouts, roots };
  };
  // 実行
  const two = await attachAll(2);
  const six = await attachAll(6);
  // 検証
  expect(six.layouts).toBe(two.layouts);
  for (const [index, root] of six.roots.entries()) {
    const viewport = viewportOf(root);
    window.scrollBy(0, viewport.getBoundingClientRect().top + 100);
    window.dispatchEvent(new Event("scroll"));
    const heads = root.querySelector(".mdmark-diagram-seq-heads");
    const top = heads?.getBoundingClientRect().top ?? Number.NaN;
    expect(Math.abs(top - topOf(index))).toBeLessThanOrEqual(1);
  }
});

// 指定した高さで開き、変えた高さを通知する（正常系）
test("test_attach_diagram_steps_when_height_record", async () => {
  // 準備
  const { attachDiagramSteps } = await loadDiagrams();
  const attach = (kept: number | undefined) => {
    const root = createSizedRoot({ size: { width: 500, height: 1600 } });
    const save = vi.fn<(height: number) => void>();
    detachers.push(
      ...runLayoutSteps([
        attachDiagramSteps({
          root,
          figure: root.querySelector("figure.mdmark-diagram") as HTMLElement,
          placement: "bottom",
          heightRecord: { kept, save },
        }),
      ]),
    );
    return { root, save };
  };
  // 実行: 保った高さで付ける
  const kept = attach(420);
  // 検証
  expect(viewportOf(kept.root).style.height).toBe("420px");
  expect(kept.save).not.toHaveBeenCalled();
  // 実行: ↓ を押す
  handleOf(kept.root).focus();
  await userEvent.keyboard("{ArrowDown}");
  // 検証
  expect(kept.save.mock.calls).toEqual([[452]]);
  // 実行: 保った高さが無い
  const initial = attach(undefined);
  // 検証: 既定の上限（36rem = 576px）で開く
  expect(viewportOf(initial.root).clientHeight).toBe(576);
  expect(initial.save).not.toHaveBeenCalled();
});

/** 左へ 30px・下へ 20px はみ出すラベルを持つ、幅 1100・高さ 160 の図を描く */
const createOverflowRoot = (): { root: HTMLElement; stage: HTMLElement } => {
  const root = createTipRoot();
  const stage = root.querySelector<HTMLElement>(".mdmark-diagram-stage");
  if (!stage) throw new Error("図の本体が無い");
  const label = document.createElement("span");
  label.className = "mdmark-diagram-label";
  label.style.cssText =
    "position:absolute;left:-30px;top:150px;width:80px;height:30px;max-width:none;transform:none;translate:none";
  stage.append(label);
  return { root, stage };
};

/** 図の本体の左上が、表示する枠の左上から離れた長さを、倍率で割った値 */
const stageOffset = (stage: HTMLElement): { x: number; y: number } => {
  const sizer = stage.parentElement ?? stage;
  const base = sizer.getBoundingClientRect();
  const rect = stage.getBoundingClientRect();
  const scale = rect.width / stage.offsetWidth;
  return { x: (rect.x - base.x) / scale, y: (rect.y - base.y) / scale };
};

// map の図の外へはみ出すラベルを図の大きさに含める（正常系）
test("test_attach_diagrams_when_label_overflows", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { root, stage } = createOverflowRoot();
  // 実行
  detachers.push(attachDiagrams({ root, placement: "bottom" }));
  // 検証: 左へ 54px、下へ 44px 広げる
  const viewport = root.querySelector<HTMLElement>(".mdmark-diagram-viewport");
  const scale = stage.getBoundingClientRect().width / stage.offsetWidth;
  expect(stageOffset(stage).x).toBeCloseTo(54, 0);
  expect(stageOffset(stage).y).toBeCloseTo(0, 0);
  expect(stage.parentElement?.offsetWidth).toBeCloseTo(1154 * scale, -1);
  expect(viewport?.clientHeight).toBeCloseTo((160 + 44) * scale, -1);
});

// 全画面でも含める（正常系）
test("test_open_diagram_dialog_when_label_overflows", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { root } = createOverflowRoot();
  detachers.push(attachDiagrams({ root, placement: "bottom" }));
  // 実行
  button({ root, name: "全画面で開く" }).click();
  // 検証
  const stage = document.querySelector<HTMLElement>(
    "dialog .mdmark-diagram-stage",
  );
  if (!stage) throw new Error("全画面の図が無い");
  expect(stageOffset(stage).x).toBeCloseTo(54, 0);
});

// map でない図には適用しない（正常系）
test("test_attach_diagrams_when_label_overflows_not_map", async () => {
  // 準備
  const { attachDiagrams } = await loadDiagrams();
  const { root, stage } = createOverflowRoot();
  const figure = root.querySelector<HTMLElement>("figure.mdmark-diagram");
  if (figure) figure.dataset["diagram"] = "graph";
  // 実行
  detachers.push(attachDiagrams({ root, placement: "bottom" }));
  // 検証
  expect(stageOffset(stage).x).toBeCloseTo(0, 0);
});
