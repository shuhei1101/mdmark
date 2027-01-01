import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  isUnnamedShape,
  MERMAID_SHAPES,
} from "../../../src/map/node-outline.ts";
import { iconSvg } from "../../../src/shared/icons.part.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { itemsOf } from "../../checked.ts";
import { LONG_NAME } from "../../unit/helpers/map.ts";
import { valueAt } from "../../value-at.ts";
import {
  expectFlowApart,
  expectLineTexts,
  expectNoBreakTags,
  figureReaderOf,
} from "../map-lines.ts";
import { OPEN_SHAPES, outlineFactsOf } from "../map-outlines.ts";
import {
  contrastRatio,
  createBrowserHolder,
  expectCountBelowTitle,
  expectLabelInTooltip,
  expectTargetSize,
  mapWireOverlaps,
  overlaps,
  pageOverflows,
  resolveColorIn,
  targetSizeViolations,
  textContrastsOf,
  wireLabelOverlaps,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 構成図を開く画面の大きさ（図の全体を表示する）
const WIDE = { width: 1920, height: 720 };

/** map の構成図のストーリーを開く */
const openMap = ({
  id,
  viewport = WIDE,
}: {
  id: string;
  viewport?: { width: number; height: number };
}): Promise<Page> => {
  return holder.openStory({ id: `parts-mapflow--${id}`, viewport });
};

/** ノード・線・グループの要素の、薄くしたか・強調したか・選んだか */
const marksOf = (page: Page) => {
  return page
    .locator(
      ".mdmark-diagram-stage :is([data-node], path.mdmark-diagram-wire[data-wire], .map-group[data-group], .map-closed-group[data-group])",
    )
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id:
          element.getAttribute("data-node") ??
          element.getAttribute("data-wire") ??
          element.getAttribute("data-group") ??
          "",
        dim: element.classList.contains("map-dim"),
        faded: element.classList.contains("map-faded"),
        selected: element.hasAttribute("data-selected"),
        opacity: Number(getComputedStyle(element).opacity),
      })),
    );
};

/** データの印を流している線の ID */
const packetWires = (page: Page) => {
  return page
    .locator(".map-packets .map-packet")
    .evaluateAll((packets) => [
      ...new Set(packets.map((packet) => packet.getAttribute("data-wire"))),
    ]);
};

/** 要素の矩形（ページの座標） */
const rectOf = ({ page, selector }: { page: Page; selector: string }) => {
  return page.locator(selector).evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
    };
  });
};

// 入れ子のグループと色を持つグループを面で重ね、凡例を出さず、全てのノードに高さ 24px の種類の行を置く（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openMap({ id: "default" });
  // 検証
  const groups = await page
    .locator(".map-group")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-group")),
    );
  expect(groups.sort()).toEqual(["lib", "place", "read", "store"]);
  const lib = await rectOf({ page, selector: '.map-group[data-group="lib"]' });
  for (const inner of ["read", "place"]) {
    const box = await rectOf({
      page,
      selector: `.map-group[data-group="${inner}"]`,
    });
    expect(box.left).toBeGreaterThan(lib.left);
    expect(box.top).toBeGreaterThan(lib.top);
    expect(box.right).toBeLessThan(lib.right);
    expect(box.bottom).toBeLessThan(lib.bottom);
  }
  const fills: unknown = await page
    .locator(".map-group")
    .evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => [
          element.getAttribute("data-group") ?? "",
          getComputedStyle(element).backgroundColor,
        ]),
      ),
    );
  expect(valueAt({ value: fills, path: ["read"] })).not.toBe(
    "rgba(0, 0, 0, 0)",
  );
  expect(valueAt({ value: fills, path: ["read"] })).not.toBe(
    valueAt({ value: fills, path: ["place"] }),
  );
  await expect(page.locator(".mdmark-diagram-legend li").count()).resolves.toBe(
    0,
  );
  const kindRows = await page
    .locator(".mdmark-diagram-node[data-node] .mdmark-diagram-node-kind")
    .evaluateAll((rows) =>
      rows.map((row) => Math.round(row.getBoundingClientRect().height)),
    );
  expect(kindRows).toHaveLength(10);
  expect(new Set(kindRows)).toEqual(new Set([24]));
  await expect(
    page.locator("path.mdmark-diagram-wire[stroke-dasharray]").count(),
  ).resolves.toBe(2);
  await expect(
    page
      .locator('path.mdmark-diagram-wire[data-wire="route->frame"]')
      .getAttribute("marker-start"),
  ).resolves.not.toBeNull();
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 中へ入ると外の要素を薄くし、入ったグループのタイトルをボタンでない文字にする（正常系（Entered））
test("test_entered", async () => {
  // 準備・実行
  const page = await openMap({ id: "entered" });
  // 検証
  const marks = await marksOf(page);
  const faded = marks.filter((mark) => mark.faded).map((mark) => mark.id);
  expect(faded.sort()).toEqual(["store", "user"]);
  for (const mark of marks.filter((item) => item.faded)) {
    expect(mark.opacity, mark.id).toBe(1);
  }
  for (const { id, ratio } of await textContrastsOf({
    page,
    selector:
      ".mdmark-diagram-stage :is(.map-faded, .mdmark-diagram-label.map-dim)",
  })) {
    expect(ratio, id).toBeGreaterThanOrEqual(4.5);
  }
  const lib = page.locator('.map-group[data-group="lib"]');
  await expect(lib.locator("button.map-group-title").count()).resolves.toBe(0);
  await expect(lib.locator(".map-group-title").innerText()).resolves.toBe(
    "mdmark",
  );
});

// グループを閉じると、開くボタンを持つ二重の枠線のノードにし、タイトルの行の下に数の行を重ねずに置き、そこへの線を 1 本にまとめて本数とラベルを出さない（正常系（Collapsed））
test("test_collapsed", async () => {
  // 準備・実行
  const page = await openMap({ id: "collapsed" });
  // 検証
  const closed = page.locator('.map-closed-group[data-group="read"]');
  await expect(closed.count()).resolves.toBe(1);
  await expect(
    closed.evaluate((element) => getComputedStyle(element).borderTopStyle),
  ).resolves.toBe("double");
  const toggle = closed.locator("button.map-disclosure");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe(
    "記法の読み取りを開く",
  );
  await expectCountBelowTitle({
    page,
    selector: '.map-closed-group[data-group="read"]',
    text: "ノード 3 件",
  });
  for (const id of ["marker", "mermaid", "data"]) {
    await expect(
      page.locator(`.mdmark-diagram-node[data-node="${id}"]`).count(),
    ).resolves.toBe(0);
  }
  const wires = await page
    .locator("path.mdmark-diagram-wire")
    .evaluateAll((paths) =>
      paths.map((path) => path.getAttribute("data-wire") ?? ""),
    );
  expect(wires.filter((id) => id === "mount->read")).toHaveLength(1);
  const labels = await page
    .locator(".mdmark-diagram-label")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-wire")),
    );
  expect(labels.filter((id) => (id ?? "").includes("read"))).toEqual([]);
});

// ノードを 1 つ選ぶと、そのノードとその線のほか（線の相手のノードを含む）を薄くし、その線にデータの印を流す（正常系（SelectedOne））
test("test_selected_one", async () => {
  // 準備・実行
  const page = await openMap({ id: "selected-one" });
  // 検証
  const marks = await marksOf(page);
  const mount = marks.find((mark) => mark.id === "mount");
  expect(mount).toMatchObject({ selected: true, dim: false });
  for (const mark of marks.filter((item) => item.id !== "mount")) {
    if (mark.id.includes("->")) {
      const touches = mark.id.split("->").includes("mount");
      expect(mark.dim, mark.id).toBe(!touches);
      if (mark.dim) expect(mark.opacity, mark.id).toBeCloseTo(0.25, 2);
    } else if (!["lib", "read", "place", "store"].includes(mark.id)) {
      expect(mark.dim, mark.id).toBe(true);
      expect(mark.opacity, mark.id).toBe(1);
    }
  }
  for (const { id, ratio } of await textContrastsOf({
    page,
    selector:
      ".mdmark-diagram-stage :is(.mdmark-diagram-node[data-node], .mdmark-diagram-label).map-dim",
  })) {
    expect(ratio, id).toBeGreaterThanOrEqual(4.5);
  }
  expect((await packetWires(page)).sort()).toEqual(
    ["mount->marker", "user->mount"].sort(),
  );
  await expect(
    page
      .locator(
        '.mdmark-diagram-node[data-node="mount"] > .mdmark-diagram-node-hit',
      )
      .getAttribute("aria-label"),
  ).resolves.toBe("mount（選択中）");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// ノードを 2 つ選ぶと、選んだノードどうしの線だけを残す（正常系（SelectedTwo））
test("test_selected_two", async () => {
  // 準備・実行
  const page = await openMap({ id: "selected-two" });
  // 検証
  const marks = await marksOf(page);
  const kept = marks
    .filter((mark) => !mark.dim && mark.id.includes("->"))
    .map((mark) => mark.id);
  expect(kept).toEqual(["mount->marker"]);
  const selected = marks.filter((mark) => mark.selected).map((mark) => mark.id);
  expect(selected.sort()).toEqual(["marker", "mount"]);
  expect(await packetWires(page)).toEqual(["mount->marker"]);
});

// 案内の手順で強調したノードどうしの線のほかを薄くし、その線にデータの印を流す（正常系（Focused））
test("test_focused", async () => {
  // 準備・実行
  const page = await openMap({ id: "focused" });
  // 検証
  const marks = await marksOf(page);
  const kept = marks
    .filter(
      (mark) =>
        !mark.dim && !["lib", "read", "place", "store"].includes(mark.id),
    )
    .map((mark) => mark.id);
  expect(kept.sort()).toEqual(["layout", "layout->route", "route"]);
  expect(await packetWires(page)).toEqual(["layout->route"]);
  const hidden = await page.locator(".map-packets").getAttribute("aria-hidden");
  expect(hidden).toBe("true");
});

// 線の真ん中の区間をノードの上へ動かすと、線と矢じりがノードの上の辺に付く（正常系（WireReattached））
test("test_wire_reattached", async () => {
  // 準備・実行
  const page = await openMap({ id: "wire-reattached" });
  // 検証
  const end = await page
    .locator('path.mdmark-diagram-wire[data-wire="mount->marker"]')
    .evaluate((path) => {
      const svg = (path as SVGPathElement).ownerSVGElement;
      const point = (path as SVGPathElement).getPointAtLength(
        (path as SVGPathElement).getTotalLength(),
      );
      const box = svg?.getBoundingClientRect();
      const scale = box && svg ? box.width / svg.width.baseVal.value : 1;
      return {
        x: (box?.left ?? 0) + point.x * scale,
        y: (box?.top ?? 0) + point.y * scale,
      };
    });
  const marker = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="marker"]',
  });
  expect(end.x).toBeGreaterThan(marker.left);
  expect(end.x).toBeLessThan(marker.right);
  expect(end.y).toBeLessThanOrEqual(marker.top + 1);
  expect(end.y).toBeGreaterThanOrEqual(marker.top - 12);
});

// map.node_fit が width のときは、名前の長いノードを幅 360px まで広げてから折り返す（正常系（NodeFitWidth））
test("test_node_fit_width", async () => {
  // 準備・実行
  const page = await openMap({ id: "node-fit-width" });
  // 検証
  const node = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="layout"]',
  });
  expect(node.right - node.left).toBeGreaterThan(220);
  expect(node.right - node.left).toBeLessThanOrEqual(360);
  const inside = await page
    .locator(
      '.mdmark-diagram-node[data-node="layout"] .mdmark-diagram-node-name',
    )
    .evaluate((name) => name.scrollWidth <= name.clientWidth);
  expect(inside).toBe(true);
});

// 幅 390px の置き場所では、倍率 1 のまま表示する枠の中で横にスクロールし、ページははみ出さない（正常系（Narrow））
test("test_narrow", async () => {
  // 準備・実行
  const page = await openMap({
    id: "narrow",
    viewport: { width: 390, height: 844 },
  });
  // 検証
  const viewport = await page
    .locator(".mdmark-diagram-viewport")
    .evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
  expect(viewport.scroll).toBeGreaterThan(viewport.client);
  const transform = await page
    .locator(".mdmark-diagram-stage")
    .evaluate((stage) => getComputedStyle(stage).transform);
  expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(transform);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// リンク先を持つノードは、名前を本文のリンクと同じ色と下線にし、ノードの全体をリンクにして、説明のマーカーをリンクの後ろに置く（正常系（LinkedNode））
test("test_linked_node", async () => {
  // 準備・実行
  const page = await openMap({ id: "linked-node" });
  // 検証
  const node = page.locator('[data-node="mount"]');
  await expect(node.getAttribute("class")).resolves.toContain("has-link");
  await expect(node.getAttribute("tabindex")).resolves.toBeNull();
  const link = node.locator("a.mdmark-diagram-node-link");
  await expect(link.getAttribute("href")).resolves.toBe(
    "https://example.com/spec",
  );
  const decoration = await node
    .locator(".mdmark-diagram-node-name")
    .evaluate((element) => getComputedStyle(element).textDecorationLine);
  expect(decoration).toContain("underline");
  await expect(
    page.locator("a.mdmark-diagram-node-link").count(),
  ).resolves.toBe(1);
  // フォーカスはリンクに 1 回だけ止まる
  await link.focus();
  await expect(
    page.evaluate(() => document.activeElement?.className),
  ).resolves.toBe("mdmark-diagram-node-link");
});

// 説明を持つグループは、タイトルの右にノードと同じマーカーを持ち、説明を持たないグループには無い（正常系（GroupNote））
test("test_group_note", async () => {
  // 準備・実行
  const page = await openMap({ id: "group-note" });
  // 検証
  const marker = page.locator(
    '.map-group[data-group="lib"] .map-group-head button.mdmark-diagram-group-info',
  );
  await expect(marker.count()).resolves.toBe(1);
  await expect(marker.getAttribute("aria-label")).resolves.toBe(
    "「mdmark」の説明",
  );
  await expect(
    page.locator("button.mdmark-diagram-group-info").count(),
  ).resolves.toBe(1);
  const title = await rectOf({
    page,
    selector: '.map-group[data-group="lib"] .map-group-title',
  });
  const mark = await rectOf({
    page,
    selector: '.map-group[data-group="lib"] button.mdmark-diagram-group-info',
  });
  expect(mark.left).toBeGreaterThanOrEqual(title.right - 1);
});

// ノードの右上とグループのタイトルの右の説明のマーカーは、押せる大きさ 24px 四方以上で描く（正常系（GroupNote））
test("test_group_note_info_marker_size", async () => {
  // 準備・実行
  const page = await openMap({ id: "group-note" });
  // 検証
  await expectTargetSize({
    page,
    selector: "button.mdmark-diagram-group-info",
  });
  await expectTargetSize({
    page,
    selector:
      ".mdmark-diagram-stage button.mdmark-diagram-info:not(.mdmark-diagram-group-info)",
  });
});

// 説明を持つノードの右上のマーカーは、ノードの種類の行の文字（アイコンと種類の名前）と名前の文字に重ならない（正常系（GroupNote））
test("test_group_note_info_marker_not_overlapping", async () => {
  // 準備・実行
  const page = await openMap({ id: "group-note" });
  // 検証
  const nodes = await page
    .locator(".mdmark-diagram-stage .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) => {
      const toBox = (rect: DOMRect) => ({
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      });
      // 要素の中身（文字とアイコン）の範囲。描かれない要素は null
      const contentOf = (element: Element | null) => {
        if (!element || getComputedStyle(element).display === "none") {
          return null;
        }
        const range = document.createRange();
        range.selectNodeContents(element);
        const rect = range.getBoundingClientRect();
        return rect.width > 0 ? toBox(rect) : null;
      };
      return elements.flatMap((node) => {
        const marker = node.querySelector("button.mdmark-diagram-info");
        if (!marker) {
          return [];
        }
        return [
          {
            id: node.getAttribute("data-node") ?? "",
            marker: toBox(marker.getBoundingClientRect()),
            kind: contentOf(node.querySelector(".mdmark-diagram-node-kind")),
            name: contentOf(node.querySelector(".mdmark-diagram-node-name")),
          },
        ];
      });
    });
  expect(nodes.length).toBeGreaterThan(0);
  for (const node of nodes) {
    expect(node.name, node.id).not.toBeNull();
    if (node.kind) {
      expect(
        overlaps({ a: node.marker, b: node.kind }),
        `${node.id} の種類の行`,
      ).toBe(false);
    }
    if (node.name) {
      expect(
        overlaps({ a: node.marker, b: node.name }),
        `${node.id} の名前`,
      ).toBe(false);
    }
  }
});

// hints が false なら、説明を持つノード・グループ・線にマーカーとツールチップが無く、線のラベル・ノードの名前・グループのタイトルは描く（正常系（HintsOff））
test("test_hints_off", async () => {
  // 準備・実行
  const page = await openMap({ id: "hints-off" });
  // 検証
  await expect(page.locator(".mdmark-diagram-info").count()).resolves.toBe(0);
  await expect(page.locator("[data-tip-owner]").count()).resolves.toBe(0);
  await expect(page.locator('[role="tooltip"]').count()).resolves.toBe(0);
  await expect(
    page.locator('.map-group[data-group="lib"] .map-group-title').textContent(),
  ).resolves.toBe("mdmark");
  await expect(
    page.locator('[data-node="mount"] .mdmark-diagram-node-name').textContent(),
  ).resolves.toBe("mount");
  await expect(
    page.locator('.mdmark-diagram-label[data-wire="user->mount"]').count(),
  ).resolves.toBe(1);
});

// 開閉・中へ入るボタン、ノード、線の押せる帯は、スクリーンリーダー向けの名前とキーを持ち、ノードの名前の文字だけを選べる（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openMap({ id: "default" });
  // 検証
  const read = page.locator('.map-group[data-group="read"]');
  await expect(
    read.locator("button.map-disclosure").getAttribute("aria-expanded"),
  ).resolves.toBe("true");
  await expect(
    read.locator("button.map-disclosure").getAttribute("aria-label"),
  ).resolves.toBe("記法の読み取りを閉じる");
  await expect(
    read.locator("button.map-group-title").getAttribute("aria-label"),
  ).resolves.toBe("記法の読み取りの中へ入る");
  const node = page.locator('.mdmark-diagram-node[data-node="mount"]');
  await expect(node.getAttribute("tabindex")).resolves.toBeNull();
  await expect(node.getAttribute("role")).resolves.toBeNull();
  const nodeHit = node.locator(":scope > .mdmark-diagram-node-hit");
  await expect(nodeHit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(nodeHit.getAttribute("role")).resolves.toBe("button");
  await expect(nodeHit.getAttribute("aria-roledescription")).resolves.toBe(
    "ノード",
  );
  await expect(nodeHit.getAttribute("aria-keyshortcuts")).resolves.toBe(
    "Enter Space Alt+ArrowLeft Alt+ArrowUp Alt+ArrowDown Alt+ArrowRight",
  );
  await expect(nodeHit.getAttribute("aria-pressed")).resolves.toBeNull();
  await expect(nodeHit.getAttribute("aria-label")).resolves.toBe("mount");
  // 押せる要素（role="button"）の中にフォーカスできる要素を入れ子にしない（説明を持つ data・layout のノードを含む）
  const nested = await page.evaluate(
    () =>
      [...document.querySelectorAll('[role="button"], button, a[href]')].filter(
        (element) =>
          element.querySelector(
            'button, a[href], [tabindex]:not([tabindex="-1"]), [role="button"]',
          ) !== null,
      ).length,
  );
  expect(nested).toBe(0);
  for (const id of ["data", "layout"]) {
    const described = page.locator(`.mdmark-diagram-node[data-node="${id}"]`);
    await expect(
      described.locator("button.mdmark-diagram-info").count(),
    ).resolves.toBe(1);
    await expect(
      described
        .locator(".mdmark-diagram-node-hit button.mdmark-diagram-info")
        .count(),
    ).resolves.toBe(0);
  }
  const styles = await node.evaluate((element) => ({
    node: getComputedStyle(element).cursor,
    name: getComputedStyle(
      element.querySelector(".mdmark-diagram-node-name") ?? element,
    ).cursor,
    nameSelect: getComputedStyle(
      element.querySelector(".mdmark-diagram-node-name") ?? element,
    ).userSelect,
    kindSelect: getComputedStyle(
      element.querySelector(".mdmark-diagram-node-kind") ?? element,
    ).userSelect,
  }));
  expect(styles).toEqual({
    node: "grab",
    name: "text",
    nameSelect: "text",
    kindSelect: "none",
  });
  // 線の押せる範囲は区間ごとの帯で、最も長い区間の帯だけがフォーカスと名前を持つ
  const hit = page.locator('.map-wire-hit[data-wire="user->mount"] [tabindex]');
  await expect(hit.count()).resolves.toBe(1);
  await expect(hit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(hit.getAttribute("aria-label")).resolves.toBe(
    "利用側のページからmountへの線「設定と Markdown」",
  );
  await expect(
    page
      .locator('.map-wire-hit[data-wire="mount->marker"] [aria-label]')
      .getAttribute("aria-label"),
  ).resolves.toBe("mountからmap のマーカーの読み取りへの線");
  // 最も長い区間の帯のほかは読み上げから除外し、ポインターの形状は区間の向きで決まる
  const bandStates = await page
    .locator('.map-wire-hit[data-wire="user->mount"] .map-wire-hit-segment')
    .evaluateAll((bands) =>
      bands.map((band) => ({
        focusable: band.getAttribute("tabindex") === "0",
        hidden: band.getAttribute("aria-hidden") === "true",
        axis: band.getAttribute("data-axis"),
        cursor: getComputedStyle(band).cursor,
      })),
    );
  for (const band of bandStates) {
    expect(band.focusable).toBe(!band.hidden);
    expect(band.cursor).toBe(band.axis === "y" ? "ew-resize" : "ns-resize");
  }
  // フォーカスした線は、全ての区間の帯に色が付く
  await hit.focus();
  const fills = await page
    .locator('.map-wire-hit[data-wire="user->mount"] .map-wire-hit-segment')
    .evaluateAll((bands) => bands.map((band) => getComputedStyle(band).fill));
  for (const fill of fills) expect(fill).not.toBe("rgba(0, 0, 0, 0)");
  // ノードの名前は 13px、種類の行と線のラベルは 11px で、どれも太さ 400
  const fontOf = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.fontSize} ${style.fontWeight}`;
      });
  await expect(fontOf(".mdmark-diagram-node-name")).resolves.toBe("13px 400");
  await expect(fontOf(".mdmark-diagram-node-kind")).resolves.toBe("11px 400");
  await expect(fontOf(".mdmark-diagram-label")).resolves.toBe("11px 400");
  const border = await page
    .locator('.map-group[data-group="lib"]')
    .evaluate((element) => getComputedStyle(element).borderTopColor);
  const background = await resolveColorIn({
    page,
    selector: "#storybook-root .mdmark",
    expression: "var(--mdmark-color-bg)",
  });
  expect(
    contrastRatio({ first: border, second: background }),
  ).toBeGreaterThanOrEqual(3);
});

// 同じ列の 3 つのノードから別のグループへ出る 3 本の線は、同じ向きの区間が同じ直線の上で重ならない（正常系（ParallelWires））
test("test_parallel_wires", async () => {
  // 準備・実行
  const page = await openMap({ id: "parallel-wires" });
  // 検証
  const wires = await page
    .locator(".map-wire-hits > .map-wire-hit[data-wire]")
    .evaluateAll((paths) =>
      paths.map((path) => path.getAttribute("data-wire") ?? ""),
    );
  expect(wires.sort()).toEqual(["a1->b3", "a2->b1", "a3->b2"]);
  await expect(mapWireOverlaps(page)).resolves.toEqual([]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 範囲の外の純粋な Mermaid の構成図は、種類を持たないノードの名前を上下の中央に描く（正常系（Plain））
test("test_plain", async () => {
  // 準備・実行
  const page = await openMap({ id: "plain" });
  // 検証
  const offsets = await page
    .locator(".mdmark-diagram-node[data-node]")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        const name = node
          .querySelector(".mdmark-diagram-node-name")
          ?.getBoundingClientRect();
        return name === undefined
          ? Number.POSITIVE_INFINITY
          : Math.abs(name.top + name.height / 2 - (box.top + box.height / 2));
      }),
    );
  expect(offsets.length).toBeGreaterThan(0);
  for (const offset of offsets) expect(offset).toBeLessThanOrEqual(2);
  await expect(page.locator(".mdmark-diagram-info").count()).resolves.toBe(0);
});

/** ノードの名前の行の数と、名前の最後の行の下端がノードの下の余白より上にあるか */
const nameFitOf = ({ page, node }: { page: Page; node: string }) => {
  return page
    .locator(`.mdmark-diagram-node[data-node="${node}"]`)
    .evaluate((element) => {
      const name = element.querySelector(".mdmark-diagram-node-name");
      const range = document.createRange();
      if (name) range.selectNodeContents(name);
      const rects = [...range.getClientRects()];
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const limit =
        box.bottom -
        Number.parseFloat(style.borderBottomWidth) -
        Number.parseFloat(style.paddingBottom);
      return {
        width: box.width,
        lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
        fits: Math.max(...rects.map((rect) => rect.bottom)) <= limit + 0.5,
        kind:
          element.querySelector(".mdmark-diagram-node-kind")?.textContent ?? "",
      };
    });
};

// 種類の行を持ち名前が折り返すノードは、名前の行が全て入り、最後の行が下の余白より上にある（正常系（WrappedName））
test("test_wrapped_name", async () => {
  // 準備・実行
  const page = await openMap({ id: "wrapped-name" });
  // 検証
  const first = await nameFitOf({ page, node: "total" });
  expect(first.kind).toContain("処理");
  expect(first.width).toBeLessThanOrEqual(220.5);
  expect(first.lines).toBeGreaterThanOrEqual(2);
  expect(first.fits).toBe(true);
  const second = await nameFitOf({ page, node: "save" });
  expect(second.kind).toContain("処理");
  expect(second.width).toBeLessThanOrEqual(220.5);
  expect(second.lines).toBe(1);
  expect(second.fits).toBe(true);
});

// 補足の changes を持つ構成図は、追加・変更・削除を色・破線・取り消し線・バッジで示す（正常系（PlannedChanges））
test("test_planned_changes", async () => {
  // 準備・実行
  const page = await openMap({ id: "planned-changes" });
  // 検証
  const added = await resolveColorIn({
    page,
    selector: ".mdmark-diagram",
    expression: "var(--mdmark-color-diff-add-sign)",
  });
  const removed = await resolveColorIn({
    page,
    selector: ".mdmark-diagram",
    expression: "var(--mdmark-color-diff-del-sign)",
  });
  const orange = await resolveColorIn({
    page,
    selector: ".mdmark-diagram",
    expression: "var(--mdmark-color-accent-orange-text)",
  });
  const green = await resolveColorIn({
    page,
    selector: ".mdmark-diagram",
    expression: "var(--mdmark-color-accent-green-text)",
  });
  const node = (id: string) =>
    page.locator(`.mdmark-diagram-node[data-node="${id}"]`);
  const style = (id: string) =>
    node(id).evaluate((element) => {
      const name = element.querySelector(".mdmark-diagram-node-name");
      const kind = element.querySelector(".mdmark-diagram-node-kind svg");
      const face = element.querySelector(".mdmark-node-outline-face");
      return {
        border: face
          ? getComputedStyle(face).stroke
          : getComputedStyle(element).borderTopColor,
        borderStyle: getComputedStyle(element).borderTopStyle,
        decoration: name ? getComputedStyle(name).textDecorationLine : "",
        kindColor: kind ? getComputedStyle(kind).color : "",
        badge:
          element.querySelector(":scope > .mdmark-map-change")?.textContent ??
          "",
      };
    });
  const user = await style("user");
  expect(user.border).toBe(added);
  expect(user.kindColor).toBe(green);
  expect(user.badge).toBe("追加");
  const mount = await style("mount");
  expect(mount.border).toBe(orange);
  expect(mount.badge).toBe("変更");
  const legacy = await style("legacy");
  expect(legacy.border).toBe(removed);
  expect(legacy.borderStyle).toBe("dashed");
  expect(legacy.decoration).toContain("line-through");
  expect(legacy.badge).toBe("削除");
  const wires = await page
    .locator(
      '.mdmark-diagram-wires path:is([data-wire="user->mount"], [data-wire="mount->legacy"])',
    )
    .evaluateAll((paths) =>
      paths.map((path) => ({
        id: path.getAttribute("data-wire"),
        stroke: getComputedStyle(path).stroke,
        dash: getComputedStyle(path).strokeDasharray,
      })),
    );
  expect(wires.length).toBeGreaterThan(1);
  for (const wire of wires) {
    expect(wire.stroke).toBe(wire.id === "user->mount" ? added : removed);
    if (wire.id === "mount->legacy") expect(wire.dash).not.toBe("none");
  }
});

// style・classDef・linkStyle の色を適用した。ノード A の面と枠線が指定の色、D・E の面が classDef の色で文字が黒、2 本目の線が赤。ほかは map の配色（正常系（Styled））
test("test_styled", async () => {
  // 準備・実行
  const page = await openMap({ id: "styled" });
  // 検証
  const nodes = await page
    .locator(".mdmark-diagram-stage .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => {
          const style = getComputedStyle(element);
          const name = element.querySelector(".mdmark-diagram-node-name");
          return [
            element.getAttribute("data-node") ?? "",
            {
              fill: style.backgroundColor,
              stroke: style.borderTopColor,
              text: name ? getComputedStyle(name).color : "",
            },
          ];
        }),
      ),
    );
  expect(nodes["A"]).toEqual({
    fill: "rgb(255, 153, 255)",
    stroke: "rgb(204, 51, 204)",
    text: "rgb(0, 0, 0)",
  });
  for (const id of ["D", "E"]) {
    expect(nodes[id]?.fill).toBe("rgb(255, 224, 138)");
    expect(nodes[id]?.stroke).toBe("rgb(184, 134, 11)");
    expect(nodes[id]?.text).toBe("rgb(0, 0, 0)");
  }
  for (const id of ["B", "C"]) {
    expect(nodes[id]?.fill).not.toBe("rgb(255, 153, 255)");
    expect(nodes[id]?.fill).not.toBe("rgb(255, 224, 138)");
  }
  const strokes = await page
    .locator(".mdmark-diagram-wires path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) =>
      Object.fromEntries(
        paths.map((path) => [
          path.getAttribute("data-wire") ?? "",
          getComputedStyle(path).stroke,
        ]),
      ),
    );
  expect(strokes["B->C"]).toBe("rgb(221, 51, 51)");
  expect(
    Object.entries(strokes).filter(
      ([, stroke]) => stroke === "rgb(221, 51, 51)",
    ),
  ).toHaveLength(1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 端に丸・×を付けた線・見えない線でつないだノード・長さを指定した線と、平行四辺形・台形・二重の円・文書の形状のノード（正常系（WireEndsAndShapes））
test("test_wire_ends_and_shapes", async () => {
  // 準備・実行
  const page = await openMap({ id: "wire-ends-and-shapes" });
  // 検証
  const ends = await page
    .locator(".mdmark-diagram-wires path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) =>
      Object.fromEntries(
        paths.map((path) => {
          const endOf = (name: string) => {
            const id = /url\(#([^)]+)\)/.exec(
              path.getAttribute(name) ?? "",
            )?.[1];
            return id === undefined
              ? undefined
              : (document.getElementById(id)?.getAttribute("data-end") ??
                  "head");
          };
          return [
            path.getAttribute("data-wire") ?? "",
            { start: endOf("marker-start"), end: endOf("marker-end") },
          ];
        }),
      ),
    );
  expect(ends["A->B"]?.end).toBe("circle");
  expect(ends["A->C"]?.end).toBe("cross");
  expect(ends["B->C"]).toBeUndefined();
  await expect(
    page.locator('.mdmark-diagram-stage [data-wire="B->C"]').count(),
  ).resolves.toBe(0);
  const shapes = await page
    .locator(".mdmark-diagram-stage .mdmark-diagram-node[data-node]")
    .evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          const name = element
            .querySelector(".mdmark-diagram-node-name")
            ?.getBoundingClientRect();
          return [
            element.getAttribute("data-node") ?? "",
            {
              shape: element.getAttribute("data-mermaid-shape"),
              inside: name
                ? name.left >= rect.left &&
                  name.right <= rect.right &&
                  name.top >= rect.top &&
                  name.bottom <= rect.bottom
                : false,
            },
          ];
        }),
      ),
    );
  expect(["L", "M", "N", "O", "P"].map((id) => shapes[id]?.shape)).toEqual([
    "lean-r",
    "lean-l",
    "trap-b",
    "dbl-circ",
    "doc",
  ]);
  for (const id of ["L", "M", "N", "O", "P"])
    expect(shapes[id]?.inside).toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 1 つのノードの下の辺から 4 本、上の辺に 2 本の線が出入りし、端は辺の中点に集まらず相手の並びの順に 16px 間隔で並ぶ（正常系（SharedSide））
test("test_shared_side", async () => {
  // 準備・実行
  const page = await openMap({ id: "shared-side" });
  // 検証
  const ends = await page
    .locator("path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) =>
      paths.map((path) => {
        const points = [
          ...(path.getAttribute("d") ?? "").matchAll(
            /[ML](-?[\d.]+)[ ,](-?[\d.]+)/g,
          ),
        ].map((match) => [Number(match[1]), Number(match[2])]);
        return {
          id: path.getAttribute("data-wire") ?? "",
          start: points[0] ?? [],
          end: points.at(-1) ?? [],
        };
      }),
    );
  // 同じノードの同じ辺の端（hub の同じ x か同じ y に並ぶ端）をまとめ、2 本以上の辺ごとに確かめる
  const hubEnds = ends
    .flatMap((wire) => [
      ...(wire.id.startsWith("hub->") ? [wire.start] : []),
      ...(wire.id.endsWith("->hub") ? [wire.end] : []),
    ])
    .map((point) => itemsOf({ list: point, count: 2 }));
  expect(hubEnds).toHaveLength(6);
  const sides = new Map<string, number[]>();
  for (const [x, y] of hubEnds) {
    sides.set(`y${String(y)}`, [...(sides.get(`y${String(y)}`) ?? []), x]);
    sides.set(`x${String(x)}`, [...(sides.get(`x${String(x)}`) ?? []), y]);
  }
  const shared = [...sides.values()].filter((along) => along.length >= 2);
  // 相手に向いた辺が同じ線（遠い相手は左右の辺へ出る）は、端が辺の中点 1 か所に集まらない
  expect(shared.length).toBeGreaterThan(0);
  for (const along of shared) {
    const sorted = [...along].sort((...[a, b]) => a - b);
    expect(new Set(sorted).size).toBe(sorted.length);
    for (const [index, value] of sorted.slice(1).entries())
      expect(
        value - (defined(sorted[index]) satisfies number),
      ).toBeGreaterThanOrEqual(15.5);
  }
  await expect(mapWireOverlaps(page)).resolves.toEqual([]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 同じ辺から出る線の押せる範囲は区間ごとの帯で、線から離れたノードを含まず、axe の target-size の違反が無い（正常系（SharedSide））
test("test_wire_hit_target_size", async () => {
  // 準備・実行
  const page = await openMap({ id: "shared-side" });
  // 検証
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

/** データの印の線ごとの形状・塗り方・色（縁の計算値）・1 周の時間・SVG の座標での幅と高さ */
const packetsOf = (page: Page) => {
  return page.locator(".map-packets .map-packet").evaluateAll((packets) =>
    packets.map((packet) => {
      const shape = packet.querySelector("circle, rect, polygon");
      const box = (packet as SVGGElement).getBBox();
      return {
        wire: packet.getAttribute("data-wire") ?? "",
        shape: packet.getAttribute("data-shape") ?? "",
        fill: packet.getAttribute("data-fill") ?? "",
        stroke: shape ? getComputedStyle(shape).stroke : "",
        // 塗りを持つ形状の要素の塗り（ring の外側の輪郭は塗らない）
        paint:
          [...packet.querySelectorAll("circle, rect, polygon")]
            .map((item) => getComputedStyle(item).fill)
            .find((fill) => fill !== "none") ?? "",
        dur: packet.querySelector("animateMotion")?.getAttribute("dur") ?? "",
        width: box.width,
        height: box.height,
      };
    }),
  );
};

/** 色の計算値のうち、描かれていない（黒・透明・無し）もの */
const UNPAINTED = ["", "none", "rgb(0, 0, 0)", "rgba(0, 0, 0, 0)"];

// 1 つのノードから出る同じ長さの 3 本の線の印が、形状・色・速さで分かれ、ノードの下を通る（正常系（PacketVariety））
test("test_packet_variety", async () => {
  // 準備・実行
  const page = await openMap({ id: "packet-variety" });
  // 検証
  const packets = await packetsOf(page);
  const first = (wire: string) =>
    packets.find((packet) => packet.wire === wire);
  const marks = ["hub->a", "hub->b", "hub->c"].map(first);
  expect(marks.map((mark) => mark?.shape)).toEqual([
    "circle",
    "square",
    "diamond",
  ]);
  for (const mark of marks) {
    expect(mark?.fill).toBe("tinted");
    expect(UNPAINTED).not.toContain(mark?.stroke);
  }
  expect(new Set(marks.map((mark) => mark?.stroke)).size).toBe(3);
  expect(new Set(marks.map((mark) => mark?.dur)).size).toBe(3);
  // 印の層は線の後、ノードの前（重なりはノードが上）
  const order = await page.evaluate(() => {
    const stage = document.querySelector(".mdmark-diagram-stage");
    const children = [...(stage?.children ?? [])];
    const at = (selector: string) =>
      children.findIndex((child) => child.matches(selector));
    return {
      wires: at("svg.mdmark-diagram-wires"),
      packets: at("svg.map-packets"),
      node: at(".mdmark-diagram-node"),
    };
  });
  expect(order.packets).toBeGreaterThan(order.wires);
  expect(order.node).toBeGreaterThan(order.packets);
});

// 塗り方ごとの印が、外側の縁・光を含めて形状の大きさに収まる（正常系（PacketFills））
test("test_packet_fills", async () => {
  // 準備・実行
  const page = await openMap({ id: "packet-fills" });
  // 検証
  const packets = await packetsOf(page);
  const fills = new Set(packets.map((packet) => packet.fill));
  for (const fill of ["solid", "ring", "tinted", "glow", "shine"]) {
    expect(fills).toContain(fill);
  }
  // 形状ごとの外側の大きさ（丸は直径、四角は 1 辺、ひし形は対角線、三角は高さと幅）
  const limit: Record<string, number> = {
    circle: 11.2,
    square: 9.6,
    diamond: 12.8,
    triangle: 11.2,
  };
  for (const packet of packets) {
    expect(UNPAINTED).not.toContain(packet.paint);
    expect(Math.max(packet.width, packet.height)).toBeLessThanOrEqual(
      (limit[packet.shape] ?? 0) + 0.01,
    );
  }
});

// 色合いごとに、印が背景と見分けられる 3 色で描かれる（正常系（PacketPalettes））
test("test_packet_palettes", async () => {
  // 準備・実行
  const page = await openMap({ id: "packet-palettes" });
  // 検証: 色合いごとの図の、3 本の線の縁の色
  const palettes = await page
    .locator("svg.map-packets[data-packet-palette]")
    .evaluateAll((layers) =>
      layers.map((layer) => ({
        palette: layer.getAttribute("data-packet-palette") ?? "",
        strokes: [...layer.querySelectorAll(".map-packet")].map((packet) => {
          const shape = packet.querySelector("circle, rect, polygon");
          return shape ? getComputedStyle(shape).stroke : "";
        }),
      })),
    );
  expect(palettes.map((item) => item.palette)).toEqual([
    "accent",
    "vivid",
    "pastel",
    "muted",
    "cool",
  ]);
  for (const { strokes } of palettes) {
    for (const stroke of strokes) expect(UNPAINTED).not.toContain(stroke);
    expect(new Set(strokes).size).toBe(3);
  }
  const background = await resolveColorIn({
    page,
    selector: ".mdmark",
    expression: "var(--mdmark-color-bg-opaque)",
  });
  for (const { strokes } of palettes) {
    for (const stroke of strokes) {
      expect(
        contrastRatio({ first: stroke, second: background }),
      ).toBeGreaterThanOrEqual(3);
    }
  }
});

// 色を指定したノードから出る線の印はノードの色で、印は線のラベルの下を通る（正常系（PacketSourceColor））
test("test_packet_source_color", async () => {
  // 準備・実行
  const page = await openMap({ id: "packet-source-color" });
  // 検証
  const packets = await packetsOf(page);
  const hubStroke = await page
    .locator('.mdmark-diagram-node[data-node="hub"]')
    .evaluate((node) => getComputedStyle(node).borderTopColor);
  const fromHub = packets.filter((packet) => packet.wire.startsWith("hub->"));
  expect(fromHub.length).toBeGreaterThan(0);
  for (const packet of fromHub) expect(packet.stroke).toBe(hubStroke);
  const shapes = new Set(fromHub.map((packet) => packet.shape));
  expect(shapes.size).toBe(new Set(fromHub.map((p) => p.wire)).size);
  const order = await page.evaluate(() => {
    const stage = document.querySelector(".mdmark-diagram-stage");
    const children = [...(stage?.children ?? [])];
    return {
      packets: children.findIndex((child) => child.matches("svg.map-packets")),
      label: children.findIndex((child) =>
        child.matches(".mdmark-diagram-label"),
      ),
    };
  });
  expect(order.label).toBeGreaterThan(order.packets);
});

// 線より長いラベルを線の横に置き、線と矢じりを隠さない（正常系（LongWireLabel））
test("test_long_wire_label", async () => {
  // 準備・実行
  const page = await openMap({ id: "long-wire-label" });
  // 検証
  const besides = await page
    .locator(".mdmark-diagram-label[data-beside]")
    .evaluateAll((labels) =>
      labels.map((label) => {
        const wire = label.getAttribute("data-wire") ?? "";
        const path = document.querySelector<SVGPathElement>(
          `path.mdmark-diagram-wire[data-wire="${CSS.escape(wire)}"]`,
        );
        const box = label.getBoundingClientRect();
        const line = path?.getBoundingClientRect();
        return {
          wire,
          box: { top: box.top, bottom: box.bottom, left: box.left },
          line: line
            ? { top: line.top, bottom: line.bottom, right: line.right }
            : undefined,
        };
      }),
    );
  expect(besides.map((item) => item.wire).sort()).toEqual(["a->b", "d->e"]);
  const across = besides.find((item) => item.wire === "a->b");
  // 横の線: ラベルの下端が線より上
  expect(across?.box.bottom).toBeLessThanOrEqual(across?.line?.top ?? 0);
  const down = besides.find((item) => item.wire === "d->e");
  // 縦の線: ラベルの左端が線より右
  expect(down?.box.left).toBeGreaterThanOrEqual(
    down?.line?.right ?? Number.POSITIVE_INFINITY,
  );
  const short = await page
    .locator('.mdmark-diagram-label[data-wire="a->c"]')
    .getAttribute("data-beside");
  expect(short).toBeNull();
  await expect(wireLabelOverlaps({ page })).resolves.toMatchObject({
    hits: [],
  });
});

// L 字の線の縦の区間を右上のノードの右端より右へ動かした線が、そのノードの右の辺へ回り込む（正常系（WireRouteAfterDrag））
test("test_wire_route_after_drag", async () => {
  // 準備・実行
  const page = await openMap({ id: "wire-route-after-drag" });
  // 検証
  const points = await page
    .locator('path.mdmark-diagram-wire[data-wire="a->c"]')
    .evaluate((path) => {
      const svg = (path as SVGPathElement).ownerSVGElement;
      const box = svg?.getBoundingClientRect();
      const scale = box && svg ? box.width / svg.width.baseVal.value : 1;
      const length = (path as SVGPathElement).getTotalLength();
      const at = (distance: number) => {
        const point = (path as SVGPathElement).getPointAtLength(distance);
        return {
          x: (box?.left ?? 0) + point.x * scale,
          y: (box?.top ?? 0) + point.y * scale,
        };
      };
      return { start: at(0), end: at(length) };
    });
  const target = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="c"]',
  });
  const source = await rectOf({
    page,
    selector: '.mdmark-diagram-node[data-node="a"]',
  });
  expect(Math.abs(points.end.x - target.right)).toBeLessThanOrEqual(12);
  expect(points.end.y).toBeGreaterThan(target.top);
  expect(points.end.y).toBeLessThan(target.bottom);
  expect(Math.abs(points.start.x - source.right)).toBeLessThanOrEqual(1);
});

/** ノードの形状・種類の行のアイコン・画像の有無とスクリーンリーダー向けの名前 */
const nodeFacts = (page: Page) => {
  return page
    .locator(".mdmark-diagram-stage .mdmark-diagram-node[data-node]")
    .evaluateAll((nodes) =>
      Object.fromEntries(
        nodes.map((node) => {
          const kind = node.querySelector(".mdmark-diagram-node-kind");
          const icon =
            kind
              ?.querySelector(".mdmark-map-icon")
              ?.getAttribute("data-icon") ?? null;
          const image = node.querySelector<HTMLImageElement>(
            "img.mdmark-diagram-node-img",
          );
          const name = node.querySelector(".mdmark-diagram-node-name");
          const box = node.getBoundingClientRect();
          return [
            node.getAttribute("data-node") ?? "",
            {
              shape: node.getAttribute("data-mermaid-shape"),
              icon,
              svg: kind?.querySelector("svg") !== null,
              image:
                image === null
                  ? null
                  : {
                      alt: image.getAttribute("alt"),
                      height: Math.round(image.getBoundingClientRect().height),
                      above:
                        name !== null &&
                        image.getBoundingClientRect().bottom <=
                          name.getBoundingClientRect().top + 1,
                    },
              label:
                node
                  .querySelector(".mdmark-diagram-node-hit")
                  ?.getAttribute("aria-label") ?? null,
              width: Math.round(box.width),
            },
          ];
        }),
      ),
    );
};

// アイコン・画像・円柱のノードと、対応の無いアイコンの名前のノード（正常系（IconsAndShapes））
test("test_icons_and_shapes", async () => {
  // 準備・実行
  const page = await openMap({ id: "icons-and-shapes" });
  // 検証
  const facts = await nodeFacts(page);
  // 記載したアイコンを種類の行に描く（`fa:database` は Lucide の database）
  expect(facts["A"]?.svg).toBe(true);
  // 画像は名前の上に 28px で描き、名前を読み上げの対象にする
  expect(facts["B"]?.image).toEqual({ alt: "", height: 28, above: true });
  expect(facts["B"]?.label).toBe("ロゴ");
  // 円柱の記法と `shape: cyl` は円柱で描く
  expect(facts["C"]?.shape).toBe("cyl");
  expect(facts["D"]?.shape).toBe("cyl");
  // 対応の無い名前は既定のアイコン（Lucide の box）で描き、図の前に記載の警告がある
  expect(facts["E"]?.icon).toBe("box");
  expect(facts["E"]?.svg).toBe(true);
  const warning = page.locator(".mdmark-syntax-warning");
  await expect(warning.textContent()).resolves.toContain("mdi:queue-unknown");
  // 読み込めない画像のノードは名前だけを描く
  expect(facts["F"]?.image).toBeNull();
  expect(facts["F"]?.label).toBe("読めない画像");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 構成図のノードの形状と文字の収まり、線の端と輪郭の距離（端は、輪郭の全体に枠線を持つ形状のみ） */
const outlineFacts = async (page: Page) => {
  const { nodes, ends } = await page
    .locator(".mdmark-diagram-stage")
    .evaluate(outlineFactsOf);
  return {
    nodes,
    ends: ends.filter(({ shape }) => !OPEN_SHAPES.has(shape)),
  };
};

/** 種類の行（あれば）と名前の文字を合わせた範囲の中心と、ノードの中心のずれ（px） */
const contentOffsetOf = ({ page, node }: { page: Page; node: string }) =>
  page
    .locator(`.mdmark-diagram-node[data-node="${node}"]`)
    .evaluate((element) => {
      const range = document.createRange();
      const name = element.querySelector(".mdmark-diagram-node-name");
      if (name) range.selectNodeContents(name);
      const kinds = [
        ...element.querySelectorAll(".mdmark-diagram-node-kind > *"),
      ].map((part) => part.getBoundingClientRect());
      const boxes = [...kinds, range.getBoundingClientRect()];
      const box = element.getBoundingClientRect();
      const middle = (values: number[]) =>
        (Math.min(...values) + Math.max(...values)) / 2;
      return {
        kinds: kinds.length,
        x:
          middle(boxes.flatMap(({ left, right }) => [left, right])) -
          (box.left + box.right) / 2,
        y:
          middle(boxes.flatMap(({ top, bottom }) => [top, bottom])) -
          (box.top + box.bottom) / 2,
      };
    });

// 分岐のノードを、名前が収まる大きさのひし形で描き、名前を中央に配置する。分岐のアイコンを付けない（正常系（DecisionNode））
test("test_decision_node", async () => {
  // 準備・実行
  const page = await openMap({ id: "decision-node" });
  // 検証
  const facts = await nodeFacts(page);
  for (const id of ["b", "d"]) {
    expect(facts[id]?.shape, id).toBe("diam");
    expect(facts[id]?.svg, id).toBe(false);
    const offset = await contentOffsetOf({ page, node: id });
    expect(Math.abs(offset.x), id).toBeLessThanOrEqual(1);
    expect(Math.abs(offset.y), id).toBeLessThanOrEqual(1);
  }
  expect(facts["b"]?.label).toBe("保存先を持つか、分岐");
  expect(facts["d"]?.label).toBe(
    "問い合わせの内容が既存の手順書と保存先のどちらにも当てはまらないか、分岐",
  );
  const { nodes, ends } = await outlineFacts(page);
  expect(nodes.filter(({ inside }) => !inside)).toEqual([]);
  expect(ends.filter(({ gap }) => gap > 1)).toEqual([]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** ノードの名前の、改行の文字で分けた部分ごとの、最初の文字の上端 */
const namePartTops = ({
  page,
  node,
}: {
  page: Page;
  node: string;
}): Promise<{ parts: string[]; tops: number[] }> =>
  page
    .locator(
      `.mdmark-diagram-node[data-node="${node}"] .mdmark-diagram-node-name`,
    )
    .evaluate((element) => {
      const text = element.firstChild;
      const parts = element.textContent.split("\n");
      let start = 0;
      const tops = parts.map((part) => {
        const range = document.createRange();
        if (text) {
          range.setStart(text, start);
          range.setEnd(text, start + 1);
        }
        start += part.length + 1;
        return range.getBoundingClientRect().top;
      });
      return { parts, tops };
    });

// ラベルの `<br>` の位置で名前を改行し、`<br>` を持たない名前は幅で折り返す（正常系（NameLineBreaks））
test("test_name_line_breaks", async () => {
  // 準備・実行
  const page = await openMap({ id: "name-line-breaks" });
  // 検証
  await expect(nameFitOf({ page, node: "short" })).resolves.toMatchObject({
    lines: 2,
    fits: true,
  });
  for (const [node, expected] of [
    ["short", ["短い", "名前"]],
    [
      "list",
      [
        "配信元の一覧",
        "再読み込みする(端末の設定) list",
        "行ごとに読み込む(端末の設定) None",
      ],
    ],
    [
      "words",
      [
        "設定",
        "loadSettingsValue readSettingsValue saveSettingsValue findSettingsValue copySettingsValue",
      ],
    ],
    ["total", ["注文の明細を月ごとに集計する"]],
  ] as const) {
    const { parts, tops } = await namePartTops({ page, node });
    expect(parts, node).toEqual(expected);
    tops.slice(1).forEach((...[top, index]) => {
      expect(top, node).toBeGreaterThan(defined(tops[index]) + 4);
    });
  }
  const total = await nameFitOf({ page, node: "total" });
  expect(total.lines).toBeGreaterThanOrEqual(2);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 線のラベルとグループのタイトルが 2 行になり、閉じたグループは空白にした 1 行で出し、改行を持たない長いタイトルはグループの幅で折り返す（正常系（LabelLineBreaks））
test("test_label_line_breaks", async () => {
  // 準備・実行
  const page = await openMap({ id: "label-line-breaks" });
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "flowchart", reader });
  await expectNoBreakTags({ label: "flowchart", reader });
  await expectFlowApart({ kind: "flowchart", reader });
  // 検証: ラベルの札の中央を線が通る
  const [label] = await reader.texts({
    selector: ".mdmark-diagram-label",
    holder: { closest: ".mdmark-diagram-label" },
  });
  const box = defined(label).holder;
  const center = {
    x: (box.left + box.right) / 2,
    y: (box.top + box.bottom) / 2,
  };
  const points = (await reader.points("path.mdmark-diagram-wire")).flat();
  expect(
    Math.min(
      ...points.map(({ x, y }) => Math.hypot(x - center.x, y - center.y)),
    ),
  ).toBeLessThan(4);
  // 検証: 閉じたグループのタイトル
  await expect(
    page.locator(".map-closed-group .map-group-title").allTextContents(),
  ).resolves.toEqual(["閉名の一 閉名の二"]);
  // 検証: 改行を持たない長いタイトルは、グループの中で折り返す
  const titles = await reader.texts({
    selector: ".map-group .map-group-title",
    holder: { closest: ".map-group" },
  });
  const long = defined(
    titles.find(
      ({ content }) => content === "改行を持たない長い名前のグループの見出し",
    ),
  );
  expect(long.lines.length).toBeGreaterThan(1);
  expect(long.text.right).toBeLessThanOrEqual(long.holder.right);
  expect(long.text.left).toBeGreaterThanOrEqual(long.holder.left);
});

// 矢じりの無い線は両端に矢じりを持たず、対になる矢印と同じ色・模様・太さで描く（正常系（HeadlessWires））
test("test_headless_wires", async () => {
  // 準備・実行
  const page = await openMap({ id: "headless-wires" });
  // 検証
  const wires = await page
    .locator("path.mdmark-diagram-wire[data-wire]")
    .evaluateAll((paths) =>
      Object.fromEntries(
        paths.map((path) => {
          const style = getComputedStyle(path);
          return [
            path.getAttribute("data-wire") ?? "",
            {
              start: path.hasAttribute("marker-start"),
              end: path.hasAttribute("marker-end"),
              color: style.stroke,
              dash: style.strokeDasharray,
              width: style.strokeWidth,
            },
          ];
        }),
      ),
    );
  const headless = ["A->B", "A->C", "A->D", "B->E", "B->F", "C->G", "D->H"];
  for (const id of headless)
    expect(wires[id], id).toMatchObject({ start: false, end: false });
  for (const id of ["E->I", "F->J", "G->K"])
    expect(wires[id], id).toMatchObject({ start: false, end: true });
  const pairs = [
    ["A->B", "E->I"],
    ["B->E", "E->I"],
    ["A->C", "F->J"],
    ["A->D", "G->K"],
  ] as const;
  for (const [plain, arrow] of pairs) {
    const { color, dash, width } = defined(wires[arrow]);
    expect(wires[plain], plain).toMatchObject({ color, dash, width });
  }
  // 検証: 設定した色・模様・太さが、指定の無い線と異なる
  expect(wires["A->B"]?.color).not.toBe(wires["A->D"]?.color);
  expect(wires["A->C"]?.dash).not.toBe("none");
  expect(wires["A->D"]?.width).not.toBe(wires["A->B"]?.width);
  const labels = await page
    .locator(".mdmark-diagram-label[data-wire]")
    .evaluateAll((elements) => elements.map((element) => element.textContent));
  expect(labels).toEqual(["線", "文", "点線", "太線"]);
});

// 長いタイトルをグループの幅で折り返して全文を描き、中のノードと線のラベルに重ならず、2 文字のタイトルは 1 行のまま（正常系（LongGroupTitle））
test("test_long_group_title", async () => {
  // 準備・実行
  const page = await openMap({ id: "long-group-title" });
  // 検証
  const parts = await page
    .locator(".mdmark-diagram-stage")
    .evaluate((stage) => {
      const boxOf = (element: Element | Range) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      const groups = [...stage.querySelectorAll(".map-group")].map((group) => {
        const title = group.querySelector(".map-group-title");
        const toggle = group.querySelector(".map-disclosure");
        const bar = group.querySelector(".map-group-bar");
        if (!title || !toggle || !bar) throw new Error("見出しが無い");
        const range = document.createRange();
        range.selectNodeContents(title);
        return {
          id: group.getAttribute("data-group"),
          content: title.textContent,
          tops: new Set([...range.getClientRects()].map((rect) => rect.top))
            .size,
          group: boxOf(group),
          text: boxOf(range),
          title: boxOf(title),
          toggle: boxOf(toggle),
          bar: boxOf(bar),
        };
      });
      return {
        groups,
        others: [
          ...stage.querySelectorAll(
            ".mdmark-diagram-node, .mdmark-diagram-label",
          ),
        ].map(boxOf),
      };
    });
  const long = defined(parts.groups.find((group) => group.id === "g1"));
  const short = defined(parts.groups.find((group) => group.id === "g2"));
  expect(long.content).toBe(LONG_NAME);
  expect(long.tops).toBeGreaterThanOrEqual(2);
  expect(short.tops).toBe(1);
  for (const { text, title, toggle, group } of [long, short]) {
    expect(text.left).toBeGreaterThanOrEqual(group.left);
    expect(text.right).toBeLessThanOrEqual(group.right);
    for (const other of [...parts.others, toggle])
      expect(overlaps({ a: title, b: other })).toBe(false);
    expect(toggle.right - toggle.left).toBe(24);
    expect(toggle.bottom - toggle.top).toBe(24);
  }
  expect(long.group.right - long.title.right).toBeGreaterThanOrEqual(24);
  expect(short.bar.bottom - short.bar.top).toBe(36);
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 中のグループを角で広げると、外のグループが中身に合わせて広がり、どちらの右下にも角のボタンがある（正常系（GroupResized））
test("test_group_resized", async () => {
  // 準備・実行
  const page = await openMap({ id: "group-resized" });
  // 検証
  const groups = await page.locator(".map-group").evaluateAll((elements) =>
    elements.map((element) => {
      const rectOf = (target: Element | null) => {
        const { left, top, right, bottom } =
          target?.getBoundingClientRect() ?? new DOMRect();
        return { left, top, right, bottom };
      };
      const button = element.querySelector(":scope > .map-group-resize");
      return {
        id: element.getAttribute("data-group"),
        rect: rectOf(element),
        button: rectOf(button),
        icons: button?.querySelectorAll("svg").length,
      };
    }),
  );
  const groupOf = (id: string) =>
    defined(groups.find((group) => group.id === id));
  const inner = groupOf("page");
  const outer = groupOf("app");
  expect(inner.rect.right - inner.rect.left).toBeCloseTo(336, 0);
  expect(inner.rect.bottom - inner.rect.top).toBeCloseTo(274, 0);
  expect(outer.rect.left).toBeLessThan(inner.rect.left);
  expect(outer.rect.right).toBeGreaterThan(inner.rect.right);
  expect(outer.rect.bottom).toBeGreaterThan(inner.rect.bottom);
  for (const { rect, button, icons } of [inner, outer]) {
    expect(icons).toBe(1);
    expect(rect.right - button.right).toBeLessThanOrEqual(2);
    expect(rect.bottom - button.bottom).toBeLessThanOrEqual(2);
    expect(button.right - button.left).toBeGreaterThanOrEqual(24);
  }
});

// 長いラベルを、ノードにもほかのラベルにも重ねずに描き、2 文字のラベルのみの段の間は広げない（正常系（WireLabelsClear））
test("test_wire_labels_clear", async () => {
  // 準備・実行
  const page = await openMap({ id: "wire-labels-clear" });
  // 検証
  await expect(wireLabelOverlaps({ page })).resolves.toEqual({
    count: 7,
    hits: [],
  });
  const gap = await page.evaluate(() => {
    const left = document
      .querySelector('.map-group[data-group="inner"]')
      ?.getBoundingClientRect().right;
    const right = document
      .querySelector('.mdmark-diagram-node[data-node="notice"]')
      ?.getBoundingClientRect().left;
    const stage = document.querySelector<HTMLElement>(".mdmark-diagram-stage");
    if (left === undefined || right === undefined || !stage)
      throw new Error("グループかノードが無い");
    return (
      ((right - left) * stage.offsetWidth) / stage.getBoundingClientRect().width
    );
  });
  expect(gap).toBeCloseTo(64, 0);
});

// 置き場所が無いラベルを描かず、線の押せる帯のツールチップに、ラベルと補足の説明を出す（正常系（WireLabelInTooltip））
test("test_wire_label_in_tooltip", async () => {
  // 準備・実行
  const page = await openMap({ id: "wire-label-in-tooltip" });
  // 検証
  await expectLabelInTooltip({
    page,
    label: "読み取った記法の結果を配置の計算へ渡す処理",
  });
});

/** 開いたグループの、タイトルの行の中の要素のうち、内側の点でポインターを受けない要素と、タイトルの大きさと右に残る幅 */
const titleRowsOf = (page: Page) =>
  page.locator(".map-group:not(.map-closed-group)").evaluateAll((groups) =>
    groups.map((group) => {
      const head = group.querySelector(".map-group-head");
      const title = group.querySelector(".map-group-title");
      if (!head || !title) {
        throw new Error("タイトルの行が無い");
      }
      const covered = [...head.children].filter((element) => {
        const box = element.getBoundingClientRect();
        // 丸い角の外側を除く
        const xs = [box.left + 4, box.left + box.width / 2, box.right - 4];
        const ys = [box.top + 4, box.top + box.height / 2, box.bottom - 4];
        return xs.some((x) =>
          ys.some((y) => !element.contains(document.elementFromPoint(x, y))),
        );
      });
      const box = title.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(title);
      return {
        covered: covered.map((element) => element.className),
        width: box.width,
        height: box.height,
        rest: group.getBoundingClientRect().right - box.right,
        lines: new Set([...range.getClientRects()].map(({ top }) => top)).size,
      };
    }),
  );

// 線が 1 行のタイトルの行を通っても、開閉のボタン・タイトル・説明のマーカーの全体が前面にある（正常系（WireCrossesTitle））
test("test_wire_crosses_title", async () => {
  // 準備・実行
  const page = await openMap({ id: "wire-crosses-title" });
  // 検証
  await expect(
    page.locator(".map-group-head .mdmark-diagram-info").count(),
  ).resolves.toBe(1);
  const [inner] = itemsOf({ list: await titleRowsOf(page), count: 1 });
  expect(inner.covered).toEqual([]);
  expect(inner.lines).toBe(1);
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 1 文字のタイトルを 24px 四方以上にし、動かす範囲が残らない長さのタイトルを 2 行に折り返す（正常系（GroupTitleWidths））
test("test_group_title_widths", async () => {
  // 準備・実行
  const page = await openMap({ id: "group-title-widths" });
  // 検証
  const rows = itemsOf({ list: await titleRowsOf(page), count: 2 });
  for (const row of rows) {
    expect(row.covered).toEqual([]);
    expect(row.width).toBeGreaterThanOrEqual(24);
    expect(row.height).toBeGreaterThanOrEqual(24);
    expect(row.rest).toBeGreaterThanOrEqual(24);
  }
  expect(rows.map(({ lines }) => lines)).toEqual([1, 2]);
});

/** 名前を図に描かない形状 */
const UNNAMED_SHAPES = MERMAID_SHAPES.filter(isUnnamedShape);

// Mermaid の形状 53 種類を描き、線の端が輪郭に接し、名前を描く形状の文字が輪郭の内側にある。2 行以上になる名前でも収まる（正常系（NodeShapes・NodeShapesLongName））
test.each([
  { id: "node-shapes", shapes: MERMAID_SHAPES },
  {
    id: "node-shapes-long-name",
    shapes: MERMAID_SHAPES.filter((shape) => !isUnnamedShape(shape)),
  },
])("test_node_shapes ($id)", async ({ id, shapes }) => {
  // 準備・実行
  const page = await openMap({ id });
  // 検証
  const { nodes, ends } = await outlineFacts(page);
  expect(nodes.map(({ shape }) => shape).sort()).toEqual([...shapes].sort());
  const named = nodes.filter(
    ({ shape }) =>
      shape !== "person" && !UNNAMED_SHAPES.some((name) => name === shape),
  );
  expect(named.filter(({ inside }) => !inside)).toEqual([]);
  expect(ends.length).toBeGreaterThan(0);
  expect(ends.filter(({ gap }) => gap > 1)).toEqual([]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 種類を持つ分岐は、種類の行と名前を合わせてひし形の中央に配置する（正常系（DecisionWithKind））
test("test_decision_with_kind", async () => {
  // 準備・実行
  const page = await openMap({ id: "decision-with-kind" });
  // 検証
  for (const node of ["stock", "member"]) {
    const { kinds, x, y } = await contentOffsetOf({ page, node });
    expect(kinds, node).toBeGreaterThan(0);
    expect(Math.abs(x), node).toBeLessThanOrEqual(1);
    expect(Math.abs(y), node).toBeLessThanOrEqual(1);
  }
  const { nodes } = await outlineFacts(page);
  expect(nodes.filter(({ inside }) => !inside)).toEqual([]);
});

// 短い名前と長い名前の人は、頭と肩の大きさが同じで、その下に種類の行と名前がある（正常系（PersonNode））
test("test_person_node", async () => {
  // 準備・実行
  const page = await openMap({ id: "person-node" });
  // 検証
  const [buyer, staff] = itemsOf({
    list: await page
      .locator('.mdmark-diagram-node[data-mermaid-shape="person"]')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const body = element
            .querySelector(".mdmark-node-outline-face")
            ?.getBoundingClientRect();
          const name = element
            .querySelector(".mdmark-diagram-node-name")
            ?.getBoundingClientRect();
          const kind = element
            .querySelector(".mdmark-diagram-node-kind")
            ?.getBoundingClientRect();
          if (!body || !name || !kind) throw new Error("人の要素が無い");
          return {
            size: [Math.round(body.width), Math.round(body.height)],
            below:
              name.top >= body.bottom - 1 &&
              (kind.height === 0 ||
                (kind.top >= body.bottom - 1 && kind.bottom <= name.top + 1)),
            nameHeight: name.height,
          };
        }),
      ),
    count: 2,
  });
  expect(buyer.size).toEqual(staff.size);
  expect([buyer.below, staff.below]).toEqual([true, true]);
  expect(staff.nameHeight).toBeGreaterThan(buyer.nameHeight);
});

// 名前を描かない 7 種類の形状は、名前もマーカーも図に描かず、押せる範囲を 24px 四方以上にする（正常系（UnnamedShapes））
test("test_unnamed_shapes", async () => {
  // 準備・実行
  const page = await openMap({ id: "unnamed-shapes" });
  // 検証
  const { nodes } = await outlineFacts(page);
  expect(nodes.map(({ shape }) => shape).sort()).toEqual(
    [...UNNAMED_SHAPES].sort(),
  );
  await expect(
    page.locator(".mdmark-diagram-node-name").filter({ visible: true }).count(),
  ).resolves.toBe(0);
  await expect(page.locator(".mdmark-diagram-info").count()).resolves.toBe(0);
  await expectTargetSize({ page, selector: ".mdmark-diagram-node-hit" });
  await expect(targetSizeViolations(page)).resolves.toEqual([]);
});

// 選んだ形状は、輪郭に沿った強調の線を持ち、形状が変わらない（正常系（ShapeSelected））
test("test_shape_selected", async () => {
  // 準備・実行
  const page = await openMap({ id: "shape-selected" });
  // 検証
  const marks = await page
    .locator(".mdmark-diagram-node.has-outline")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const ring = element.querySelector(".mdmark-node-outline-ring");
        const style = ring ? getComputedStyle(ring) : undefined;
        return {
          shape: element.getAttribute("data-mermaid-shape"),
          selected: element.classList.contains("is-selected"),
          ring: style?.visibility === "visible" && style.stroke !== "none",
          outline: getComputedStyle(element).outlineStyle,
        };
      }),
    );
  expect(marks.map(({ shape }) => shape).sort()).toEqual([
    "circle",
    "diam",
    "person",
    "sm-circ",
  ]);
  for (const mark of marks)
    expect(mark, mark.shape ?? "").toMatchObject({
      selected: true,
      ring: true,
      outline: "none",
    });
});

// 計画した変更のバッジと説明のマーカーを、輪郭の右上の外側に重ならずに並べる（正常系（ShapeChangesAndNotes））
test("test_shape_changes_and_notes", async () => {
  // 準備・実行
  const page = await openMap({ id: "shape-changes-and-notes" });
  // 検証
  const marks = await page
    .locator(".mdmark-diagram-node.has-outline:has(> .mdmark-diagram-info)")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const boxOf = (selector: string) => {
          const box = element.querySelector(selector)?.getBoundingClientRect();
          if (!box) throw new Error(`見つからない: ${selector}`);
          const { left, top, right, bottom } = box;
          return { left, top, right, bottom };
        };
        const box = element.getBoundingClientRect();
        return {
          id: element.getAttribute("data-node") ?? "",
          badge: boxOf(":scope > .mdmark-map-change"),
          info: boxOf(":scope > .mdmark-diagram-info > svg"),
          center: {
            x: box.left + box.width / 2,
            y: box.top + box.height / 2,
          },
        };
      }),
    );
  expect(marks.map(({ id }) => id).sort()).toEqual(["buyer", "check", "done"]);
  for (const { id, badge, info, center } of marks) {
    expect(badge.left, id).toBeGreaterThan(center.x);
    expect(badge.bottom, id).toBeLessThan(center.y);
    expect(info.left, id).toBeGreaterThanOrEqual(badge.right);
    expect(overlaps({ a: badge, b: info }), id).toBe(false);
  }
});

/** ノードの左端 */
const leftOf = async ({ page, node }: { page: Page; node: string }) =>
  (
    await rectOf({
      page,
      selector: `.mdmark-diagram-node[data-node="${node}"]`,
    })
  ).left;

// 線が循環する図は、最初に記載した始点を先頭に配置する（正常系（CyclicLayout））
test("test_cyclic_layout", async () => {
  // 準備・実行
  const page = await openMap({ id: "cyclic-layout" });
  // 検証
  const lefts = await Promise.all(
    ["s", "a", "b", "c", "e"].map((node) => leftOf({ page, node })),
  );
  expect(lefts).toEqual([...lefts].sort((...[a, b]) => a - b));
  expect(new Set(lefts).size).toBe(lefts.length);
});

/** 図の線の ID と、始めと終わりの端の記号の有無・破線か */
const wiresOf = (page: Page) =>
  page.locator("path.mdmark-diagram-wire[data-wire]").evaluateAll((paths) =>
    paths.map((path) => ({
      id: path.getAttribute("data-wire") ?? "",
      heads: [
        path.hasAttribute("marker-start"),
        path.hasAttribute("marker-end"),
      ],
      dashed: path.hasAttribute("stroke-dasharray"),
    })),
  );

/** 往復の線のラベルの行ごとの、アイコンの形状と文字（ラベルごと） */
const labelRowsOf = (page: Page) =>
  page.locator(".mdmark-wire-label").evaluateAll((labels) =>
    labels.map((label) =>
      [...label.querySelectorAll(".mdmark-wire-label-row")].map((row) => ({
        icon: row.querySelector("svg")?.innerHTML,
        text: row.textContent,
      })),
    ),
  );

/** アイコンの形状（`svg` 要素の中身） */
const iconShape = (name: Parameters<typeof iconSvg>[0]): string =>
  iconSvg(name).replace(/^<svg[^>]*>|<\/svg>$/g, "");

// 往復の線は、両端に矢じりを持つ 1 本の線で、ラベルの行頭に線の向きのアイコンを持つ（正常系（RoundTripWires・RoundTripVertical））
test.each([
  {
    id: "round-trip-wires",
    wires: ["app->api", "api->db"],
    icons: [iconShape("arrow-right"), iconShape("arrow-left")],
  },
  {
    id: "round-trip-vertical",
    wires: ["app->api"],
    icons: [iconShape("arrow-down"), iconShape("arrow-up")],
  },
])("test_round_trip_wires ($id)", async ({ id, wires, icons }) => {
  // 準備・実行
  const page = await openMap({ id });
  // 検証
  await expect(wiresOf(page)).resolves.toEqual(
    wires.map((wire) => ({ id: wire, heads: [true, true], dashed: false })),
  );
  const labels = await labelRowsOf(page);
  expect(labels[0]?.map(({ text }) => text)).toEqual([
    "注文を送信する",
    "受付番号を返却する",
  ]);
  expect(labels).toHaveLength(wires.length);
  for (const rows of labels)
    expect(rows.map(({ icon }) => icon)).toEqual(icons);
  await expect(wireLabelOverlaps({ page })).resolves.toEqual({
    count: wires.length,
    hits: [],
  });
});

// 長いラベルを行ごとに省略し、6 本の往復は 3 行と残りの件数にまとめる（正常系（RoundTripLabels））
test("test_round_trip_labels", async () => {
  // 準備・実行
  const page = await openMap({ id: "round-trip-labels" });
  // 検証
  const [rows] = itemsOf({ list: await labelRowsOf(page), count: 1 });
  expect(rows.map(({ text }) => text)).toEqual([
    expect.stringMatching(/^注文の内容.*…$/),
    "受付番号を返却する",
    "取り消しを依頼する",
    "ほか 3 件",
  ]);
  expect(rows.at(-1)?.icon).toBeUndefined();
  await expect(wireLabelOverlaps({ page })).resolves.toEqual({
    count: 1,
    hits: [],
  });
});

// 外観が異なる往復の線と、辺を指定した線は、まとめずに 2 本で描く（正常系（RoundTripSeparate））
test("test_round_trip_separate", async () => {
  // 準備・実行
  const page = await openMap({ id: "round-trip-separate" });
  // 検証
  await expect(wiresOf(page)).resolves.toEqual(
    ["a->b", "b->a", "c->d", "d->c"].map((id) => ({
      id,
      heads: [false, true],
      dashed: id === "b->a",
    })),
  );
  await expect(page.locator(".mdmark-wire-label").count()).resolves.toBe(0);
});

// 指した往復の線に、データの印を両方の向きに流す（正常系（RoundTripFocused））
test("test_round_trip_focused", async () => {
  // 準備・実行
  const page = await openMap({ id: "round-trip-focused" });
  // 検証
  const packets = await page.locator(".map-packet").evaluateAll((elements) =>
    elements.map((element) => ({
      wire: element.getAttribute("data-wire"),
      reversed:
        element.querySelector("animateMotion")?.getAttribute("keyPoints") ===
        "1;0",
    })),
  );
  expect(packets).toEqual([
    { wire: "app->api", reversed: false },
    { wire: "app->api", reversed: true },
  ]);
});

// グループを閉じて往復になった線は、両端に矢じりを持つ 1 本で、ラベルを出さない（正常系（RoundTripCollapsed））
test("test_round_trip_collapsed", async () => {
  // 準備・実行
  const page = await openMap({ id: "round-trip-collapsed" });
  // 検証
  await expect(wiresOf(page)).resolves.toEqual([
    { id: "app->back", heads: [true, true], dashed: false },
  ]);
  await expect(page.locator(".mdmark-diagram-label").count()).resolves.toBe(0);
});

// ラベルの置き場所が無い往復の線は、ラベルを描かず、ツールチップに全ての行を出す（正常系（RoundTripLabelInTooltip））
test("test_round_trip_label_in_tooltip", async () => {
  // 準備・実行
  const page = await openMap({ id: "round-trip-label-in-tooltip" });
  // 検証
  await expect(page.locator(".mdmark-diagram-label").count()).resolves.toBe(0);
  // ストーリーは操作を付けない HTML のため、閉じたツールチップの中身で確認する
  await expect(
    page.locator(".map-wire-hit [data-tip-owner]").count(),
  ).resolves.toBe(1);
  const rows = await page
    .locator('[role="tooltip"] .mdmark-wire-tip-row')
    .allTextContents();
  expect(rows).toEqual([
    "読み取る部分から配置する部分へ読み取った記法の結果を渡す処理",
    "配置する部分から読み取る部分へ配置した座標を戻す処理座標は図の左上から数える",
  ]);
});
