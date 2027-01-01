import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { LONG_NAME } from "../../unit/helpers/map.ts";
import { LONG_ID, LONG_NOTES } from "../../unit/helpers/map-long-labels.ts";
import { recordAt } from "../../value-at.ts";
import {
  boxesIn,
  expectTextsClear,
  expectWrappedTexts,
} from "../long-labels.ts";
import {
  expectLineTexts,
  expectNoBreakTags,
  expectSequenceApart,
  figureReaderOf,
} from "../map-lines.ts";
import {
  contrastRatio,
  createBrowserHolder,
  expectTargetSize,
  MIN_TARGET_SIZE,
  overlaps,
  pageOverflows,
  resolveColorIn,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// シーケンス図を開く画面の大きさ（図の全体を表示する）
const WIDE = { width: 1280, height: 1200 };

/** map のシーケンス図のストーリーを開く */
const openSequence = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-mapsequence--${id}`, viewport: WIDE });
};

/** 参加者の ID を左から並べる */
const participantOrder = (page: Page) => {
  return page.locator(".map-participant").evaluateAll((boxes) =>
    boxes
      .map((box) => ({
        id: box.getAttribute("data-participant") ?? "",
        left: box.getBoundingClientRect().left,
      }))
      .sort((...[a, b]) => a.left - b.left)
      .map((box) => box.id),
  );
};

/** メッセージの線の番号ごとの、薄くしたか */
const messageDims = (page: Page) => {
  return page
    .locator("path.mdmark-diagram-wire[data-message]")
    .evaluateAll((paths) =>
      Object.fromEntries(
        paths.map((path) => [
          path.getAttribute("data-message") ?? "",
          path.classList.contains("map-dim"),
        ]),
      ),
    );
};

/** データの印を流しているメッセージの番号 */
const packetMessages = (page: Page) => {
  return page
    .locator(".map-packets .map-packet")
    .evaluateAll((packets) => [
      ...new Set(packets.map((packet) => packet.getAttribute("data-message"))),
    ]);
};

/** ブロックのタブの、種類と、開閉のボタン・名前のボタンの有無 */
const fragmentTabs = (page: Page) => {
  return page.locator(".map-seq-fragment-tab").evaluateAll((tabs) =>
    tabs.map((tab) => ({
      kind: tab.getAttribute("data-kind"),
      toggle: tab.querySelector("button.map-disclosure") !== null,
      enter: tab.querySelector("button.map-seq-fragment-title") !== null,
      text: tab.textContent,
    })),
  );
};

// 名前を持つ rect・loop の中の alt / else・注記・活性化・点線・× の矢じりを描く（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await openSequence("default");
  // 検証
  const tabs = await fragmentTabs(page);
  expect(tabs.map((tab) => tab.kind)).toEqual(["rect", "loop", "alt"]);
  expect(tabs[0]?.text).toContain("描く前の準備");
  await expect(
    page.locator(".map-seq-section-label").innerText(),
  ).resolves.toBe("[ブロックが無い]");
  await expect(page.locator(".map-seq-note").innerText()).resolves.toBe(
    "全ての範囲を描き終えてから返す",
  );
  await expect(page.locator(".map-seq-activation").count()).resolves.toBe(1);
  await expect(
    page.locator("path.mdmark-diagram-wire[stroke-dasharray]").count(),
  ).resolves.toBe(3);
  await expect(
    page
      .locator('path.mdmark-diagram-wire[data-message="5"]')
      .getAttribute("marker-end"),
  ).resolves.toContain("head-cross");
  const labels = await page
    .locator(".mdmark-diagram-label[data-message]")
    .allInnerTexts();
  expect(labels[0]).toBe("1 設定と Markdown");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 参加者ごとに、ライフラインと同じ位置にポインターを合わせられる幅の判定の線を描く（正常系（Default））
test("test_lifeline_hits", async () => {
  // 準備・実行
  const page = await openSequence("default");
  // 検証
  const hits = await page
    .locator("line.map-lifeline-hit")
    .evaluateAll((lines) =>
      lines.map((line) => {
        const style = getComputedStyle(line);
        const lifeline = line
          .closest("svg")
          ?.querySelector(
            `.mdmark-diagram-lifeline[data-lifeline="${String(line.getAttribute("data-lifeline"))}"]`,
          );
        return {
          id: line.getAttribute("data-lifeline"),
          width: style.strokeWidth,
          events: style.pointerEvents,
          stroke: style.stroke,
          x: line.getAttribute("x1"),
          lifelineX: lifeline?.getAttribute("x1"),
        };
      }),
    );
  expect(hits.map((hit) => hit.id).sort()).toEqual(
    (await participantOrder(page)).sort(),
  );
  for (const hit of hits) {
    expect(hit.width).toBe("14px");
    expect(hit.events).toBe("stroke");
    expect(hit.stroke).toBe("rgba(0, 0, 0, 0)");
    expect(hit.x).toBe(hit.lifelineX);
  }
});

// 全ての矢印の種類を、点線・塗った矢じり・× ・非同期の開いた矢じり・両向きの矢じりで描き、ラベルの頭に番号を付ける（正常系（Arrows））
test("test_arrows", async () => {
  // 準備・実行
  const page = await openSequence("arrows");
  // 検証
  const wires = await page
    .locator("path.mdmark-diagram-wire[data-message]")
    .evaluateAll((paths) =>
      paths.map((path) => ({
        dashed: path.hasAttribute("stroke-dasharray"),
        end: (path.getAttribute("marker-end") ?? "").replace(/.*head-|\)/g, ""),
        start: (path.getAttribute("marker-start") ?? "").replace(
          /.*head-|\)/g,
          "",
        ),
      })),
    );
  expect(wires.map((wire) => wire.dashed)).toEqual([
    false,
    true,
    false,
    true,
    false,
    true,
    false,
    true,
    false,
    true,
  ]);
  expect(wires.map((wire) => wire.end)).toEqual([
    "",
    "",
    "filled",
    "filled",
    "cross",
    "cross",
    "async",
    "async",
    "filled",
    "filled",
  ]);
  expect(wires.slice(8).map((wire) => wire.start)).toEqual([
    "filled",
    "filled",
  ]);
  const labels = await page
    .locator(".mdmark-diagram-label[data-message]")
    .allInnerTexts();
  expect(labels.map((label) => label.split(" ")[0])).toEqual(
    Array.from({ length: 10 }, (...[, index]) => String(index + 1)),
  );
});

// 名前が 2 行の参加者は箱を高くし、最初のメッセージを一番高い箱の下から描く（正常系（TallParticipants））
test("test_tall_participants", async () => {
  // 準備・実行
  const page = await openSequence("tall-participants");
  // 検証
  const boxes = await page.locator(".map-participant").evaluateAll((heads) =>
    heads.map((head) => {
      const name = head.querySelector(".mdmark-diagram-node-name");
      const box = head.getBoundingClientRect();
      const text = name?.getBoundingClientRect();
      return {
        id: head.getAttribute("data-participant"),
        height: box.height,
        bottom: box.bottom,
        lines: name
          ? Math.round(
              (text?.height ?? 0) /
                Number.parseFloat(getComputedStyle(name).lineHeight),
            )
          : 0,
        inside: (text?.bottom ?? 0) <= box.bottom + 1,
      };
    }),
  );
  expect(boxes.map((box) => [box.id, box.lines, box.inside])).toEqual([
    ["A", 2, true],
    ["B", 1, true],
  ]);
  expect(boxes[0]?.height ?? 0).toBeGreaterThanOrEqual(boxes[1]?.height ?? 0);
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  const first = await page
    .locator('.mdmark-diagram-label[data-message="0"]')
    .boundingBox();
  expect(first?.y ?? 0).toBeGreaterThan(bottom);
});

// alt を閉じると「alt と名前・メッセージ 4 件」の 1 行にし、中の活性化の帯をその行から描く（正常系（BlockCollapsed））
test("test_block_collapsed", async () => {
  // 準備・実行
  const page = await openSequence("block-collapsed");
  // 検証
  const alt = page.locator('.map-seq-fragment-tab[data-kind="alt"]');
  await expect(alt.innerText()).resolves.toMatch(
    /alt\s*mermaid のブロックがある\s*メッセージ 4 件/,
  );
  const toggle = alt.locator("button.map-disclosure");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe(
    "alt「mermaid のブロックがある」を開く",
  );
  const labels = await page
    .locator(".mdmark-diagram-label[data-message]")
    .allInnerTexts();
  expect(labels).toEqual(["1 設定と Markdown", "2 map の範囲", "7 描いた文書"]);
  const activation = await page.locator(".map-seq-activation").boundingBox();
  const row = await alt.boundingBox();
  if (!activation || !row) throw new Error("活性化の帯か alt の行が無い");
  expect(activation.y).toBeLessThanOrEqual(row.y);
  expect(activation.y + activation.height).toBeGreaterThan(row.y);
});

// ブロックのタブの開閉のボタンは押せる大きさ 24px 四方以上で、名前のボタンは高さ 24px 以上で重ならずに並ぶ（正常系（Default・BlockCollapsed））
test.each(["default", "block-collapsed"])(
  "test_block_tab_target_size_%s",
  async (id) => {
    // 準備・実行
    const page = await openSequence(id);
    // 検証
    await expectTargetSize({
      page,
      selector: ".map-seq-fragment-tab button.map-disclosure",
    });
    const tabs = await page
      .locator(".map-seq-fragment-tab")
      .evaluateAll((elements) =>
        elements.map((tab) => {
          const box = (selector: string) => {
            const rect = tab.querySelector(selector)?.getBoundingClientRect();
            return rect
              ? {
                  left: rect.left,
                  top: rect.top,
                  right: rect.right,
                  bottom: rect.bottom,
                }
              : null;
          };
          return {
            kind: tab.getAttribute("data-kind"),
            toggle: box("button.map-disclosure"),
            enter: box("button.map-seq-fragment-title"),
          };
        }),
      );
    expect(tabs.length).toBeGreaterThan(0);
    for (const tab of tabs) {
      if (!tab.toggle || !tab.enter)
        throw new Error(`${String(tab.kind)} のタブに開閉か名前のボタンが無い`);
      expect(
        tab.enter.bottom - tab.enter.top,
        tab.kind ?? "",
      ).toBeGreaterThanOrEqual(MIN_TARGET_SIZE);
      expect(overlaps({ a: tab.toggle, b: tab.enter }), tab.kind ?? "").toBe(
        false,
      );
    }
  },
);

// loop の中だけを描くと、loop の枠とタブを残し、タブの名前を押せず山形も無く、関わる参加者だけを並べる（正常系（BlockEntered））
test("test_block_entered", async () => {
  // 準備・実行
  const page = await openSequence("block-entered");
  // 検証
  const tabs = await fragmentTabs(page);
  expect(tabs[0]).toMatchObject({ kind: "loop", toggle: false, enter: false });
  expect(tabs.map((tab) => tab.kind)).toEqual(["loop", "alt"]);
  expect(await participantOrder(page)).toEqual([
    "mount",
    "marker",
    "mermaid",
    "layout",
  ]);
  const labels = await page
    .locator(".mdmark-diagram-label[data-message]")
    .allInnerTexts();
  expect(labels).toHaveLength(5);
});

// 参加者を 1 人選ぶと、その参加者のメッセージとライフラインのほかを薄くし、その線にデータの印を流す（正常系（ParticipantSelected））
test("test_participant_selected", async () => {
  // 準備・実行
  const page = await openSequence("participant-selected");
  // 検証
  const mount = page.locator('.map-participant[data-participant="mount"]');
  await expect(mount.getAttribute("data-selected")).resolves.not.toBeNull();
  const mountHit = mount.locator(":scope > .mdmark-diagram-node-hit");
  await expect(mountHit.getAttribute("aria-label")).resolves.toBe(
    "mount（選択中）",
  );
  await expect(mountHit.getAttribute("aria-pressed")).resolves.toBeNull();
  expect(await messageDims(page)).toEqual({
    0: false,
    1: false,
    2: true,
    3: true,
    4: false,
    5: false,
    6: false,
  });
  const lifelines = await page
    .locator(".mdmark-diagram-lifeline")
    .evaluateAll((lines) =>
      lines
        .filter((line) => !line.classList.contains("map-dim"))
        .map((line) => line.getAttribute("data-lifeline")),
    );
  expect(lifelines).toEqual(["mount"]);
  expect((await packetMessages(page)).sort()).toEqual([
    "0",
    "1",
    "4",
    "5",
    "6",
  ]);
});

// 再生の 3 つ目のメッセージは、送り手と受け手とその線のほかを薄くし、その線にデータの印を流す（正常系（Playing））
test("test_playing", async () => {
  // 準備・実行
  const page = await openSequence("playing");
  // 検証
  const dims: unknown = await messageDims(page);
  expect(
    Object.entries(recordAt({ value: dims, path: [] }))
      .filter(([, dim]) => !dim)
      .map(([message]) => message),
  ).toEqual(["2"]);
  const heads = await page
    .locator(".map-participant")
    .evaluateAll((boxes) =>
      boxes
        .filter((box) => !box.classList.contains("map-dim"))
        .map((box) => box.getAttribute("data-participant")),
    );
  expect(heads).toEqual(["marker", "mermaid"]);
  expect(await packetMessages(page)).toEqual(["2"]);
});

// 並び順を渡すと、参加者をその順に並べる（正常系（Reordering））
test("test_reordering", async () => {
  // 準備・実行
  const page = await openSequence("reordering");
  // 検証
  expect(await participantOrder(page)).toEqual([
    "user",
    "layout",
    "mount",
    "marker",
    "mermaid",
  ]);
});

// 自分へのメッセージのラベルの札は、折り返しの線と重ならず、折り返しの上の辺から 6px 上に描く（正常系（SelfMessage））
test("test_self_message", async () => {
  // 準備・実行
  const page = await openSequence("self-message");
  // 検証
  /** セレクタの要素のページの矩形 */
  const boxOf = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      };
    });
  const label = await boxOf('.mdmark-diagram-label[data-message="2"]');
  const wire = await boxOf('path.mdmark-diagram-wire[data-message="2"]');
  expect(overlaps({ a: label, b: wire })).toBe(false);
  expect(wire.top - label.bottom).toBeCloseTo(6, 0);
  expect((label.left + label.right) / 2).toBeCloseTo(
    (wire.left + wire.right) / 2,
    0,
  );
  // ほかの参加者へのメッセージの札は、従来どおり札の中心を線の 14px 上に置く
  const otherLabel = await boxOf('.mdmark-diagram-label[data-message="3"]');
  const otherWire = await boxOf('path.mdmark-diagram-wire[data-message="3"]');
  expect((otherLabel.top + otherLabel.bottom) / 2).toBeCloseTo(
    (otherWire.top + otherWire.bottom) / 2 - 14,
    0,
  );
  // 自分へのメッセージの押せる範囲は折り返しの区間ごとの 3 つの帯で、どれもフォーカスと名前を持たない
  const bands = page.locator(
    '.map-wire-hit[data-message="2"] .map-wire-hit-segment',
  );
  await expect(bands.count()).resolves.toBe(3);
  await expect(
    page
      .locator(
        '.map-wire-hit[data-message="2"] :is([tabindex], [role], [aria-label])',
      )
      .count(),
  ).resolves.toBe(0);
  // 説明を持つ自分へのメッセージの線の押せる帯は、ツールチップの持ち主になる
  await expect(
    page
      .locator('.map-wire-hit[data-message="2"] [data-tip-owner]')
      .getAttribute("data-tip-owner"),
  ).resolves.toBe("message:2");
});

// hints が false なら、説明を持つメッセージの線の押せる帯がツールチップを持たず、メッセージのラベルは描く（正常系（HintsOff））
test("test_hints_off", async () => {
  // 準備・実行
  const page = await openSequence("hints-off");
  // 検証
  const hit = page.locator('.map-wire-hit[data-message="0"]');
  await expect(hit.locator("[data-tip-owner]").count()).resolves.toBe(0);
  await expect(hit.locator("[aria-describedby]").count()).resolves.toBe(0);
  await expect(page.locator('[role="tooltip"]').count()).resolves.toBe(0);
  await expect(
    page.locator('.mdmark-diagram-label[data-message="0"]').count(),
  ).resolves.toBe(1);
});

// ブロックのボタン・参加者の箱は名前とキーを持ち、ブロックの枠線とライフラインは 1px で背景とのコントラスト比 3:1 以上（正常系（Default））
test("test_accessibility", async () => {
  // 準備・実行
  const page = await openSequence("default");
  // 検証
  const loop = page.locator('.map-seq-fragment-tab[data-kind="loop"]');
  await expect(
    loop.locator("button.map-disclosure").getAttribute("aria-label"),
  ).resolves.toBe("loop「map の範囲ごと」を閉じる");
  await expect(
    loop.locator("button.map-seq-fragment-title").getAttribute("aria-label"),
  ).resolves.toBe("loop「map の範囲ごと」の中だけを見る");
  const box = page.locator('.map-participant[data-participant="user"]');
  await expect(box.getAttribute("tabindex")).resolves.toBeNull();
  await expect(box.getAttribute("role")).resolves.toBeNull();
  const hit = box.locator(":scope > .mdmark-diagram-node-hit");
  await expect(hit.getAttribute("role")).resolves.toBe("button");
  await expect(hit.getAttribute("tabindex")).resolves.toBe("0");
  await expect(hit.getAttribute("aria-keyshortcuts")).resolves.toBe(
    "Enter Space Alt+ArrowLeft Alt+ArrowRight",
  );
  await expect(hit.getAttribute("aria-label")).resolves.toBe("利用側のページ");
  const styles = await box.evaluate((element) => ({
    box: getComputedStyle(element).cursor,
    name: getComputedStyle(
      element.querySelector(".mdmark-diagram-node-name") ?? element,
    ).userSelect,
  }));
  expect(styles).toEqual({ box: "grab", name: "text" });
  const background = await resolveColorIn({
    page,
    selector: "#storybook-root .mdmark",
    expression: "var(--mdmark-color-bg)",
  });
  for (const selector of [
    "rect.map-seq-fragment:not(.is-rect)",
    "line.mdmark-diagram-lifeline",
  ]) {
    const stroke = await page
      .locator(selector)
      .first()
      .evaluate((element) => ({
        color: getComputedStyle(element).stroke,
        width: getComputedStyle(element).strokeWidth,
      }));
    expect(stroke.width, selector).toBe("1px");
    expect(
      contrastRatio({ first: stroke.color, second: background }),
      selector,
    ).toBeGreaterThanOrEqual(3);
  }
});

// 参加者の名前の用語は押せる要素の外にあり、押せる要素と別々にフォーカスを受け、意味のツールチップを指す（正常系（ParticipantTerms））
test("test_participant_terms", async () => {
  // 準備
  const page = await openSequence("participant-terms");
  const box = page.locator('.map-participant[data-participant="mount"]');
  const hit = box.locator(":scope > .mdmark-diagram-node-hit");
  const term = box.locator(".mdmark-diagram-node-name .mdmark-term");
  // 検証: 押せる要素（role="button"）の中にフォーカスできる要素を入れ子にしない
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
  await expect(term.count()).resolves.toBe(1);
  await expect(hit.locator(".mdmark-term").count()).resolves.toBe(0);
  await expect(hit.getAttribute("aria-label")).resolves.toBe("mount");
  // 実行・検証: Tab の順は押せる要素、名前の中の用語
  await hit.focus();
  await page.keyboard.press("Tab");
  await expect(
    page.evaluate(() => document.activeElement?.className),
  ).resolves.toBe("mdmark-term");
  // 検証: 用語は持ち主（data-tip-owner）として意味のツールチップを指す
  await expect(term.getAttribute("data-tip-owner")).resolves.toBe("term:mount");
  const tipId = await term.getAttribute("aria-describedby");
  const tip = page.locator(`[id="${String(tipId)}"]`);
  await expect(tip.getAttribute("role")).resolves.toBe("tooltip");
  await expect(tip.getAttribute("data-tip-for")).resolves.toBe("term:mount");
  await expect(tip.textContent()).resolves.toContain(
    "文書を要素の中に描く関数",
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// actor の参加者は、設定に map.kinds.actor が無くても人のアイコンを描く（正常系（ActorIcon））
test("test_actor_icon", async () => {
  // 準備・実行
  const page = await openSequence("actor-icon");
  // 検証
  await expect(
    page
      .locator('[data-participant="U"] .mdmark-diagram-node-kind svg')
      .count(),
  ).resolves.toBe(1);
  await expect(
    page
      .locator('[data-participant="P"] .mdmark-diagram-node-kind svg')
      .count(),
  ).resolves.toBe(0);
});

// 範囲の外の純粋な Mermaid のシーケンス図は、補足の説明のツールチップを持たず、タイトルが図の種類の名前（正常系（Plain））
test("test_plain", async () => {
  // 準備・実行
  const page = await openSequence("plain");
  // 検証
  await expect(page.locator("figcaption").innerText()).resolves.toBe(
    "シーケンス図",
  );
  await expect(page.locator("[aria-describedby]").count()).resolves.toBe(0);
});

// 参加者の名前・メッセージ・ノート・ブロックのタイトル・else のラベルが 2 行になり、行の間隔が行数の分だけ広がる（正常系（LineBreaks））
test("test_line_breaks", async () => {
  // 準備・実行
  const page = await openSequence("line-breaks");
  const reader = figureReaderOf(page);
  // 検証
  await expectLineTexts({ kind: "sequence", reader });
  await expectNoBreakTags({ label: "sequence", reader });
  await expectSequenceApart(reader);
  // 検証: メッセージの札は線の上にあり、改行を持たないメッセージまでの間隔は 1 行の図と同じ
  const lineTops = async (target: Page) =>
    (await figureReaderOf(target).points("path[data-message]")).map(
      (points) => defined(points[0]).y,
    );
  const tops = await lineTops(page);
  const labels = await reader.texts({
    selector: ".mdmark-diagram-label",
    holder: { closest: ".mdmark-diagram-label" },
  });
  expect(labels[1]?.holder.bottom).toBeLessThanOrEqual(defined(tops[1]));
  const plainTops = await lineTops(await openSequence("default"));
  const plainGap = Math.min(
    ...plainTops.slice(1).map((...[top, at]) => top - defined(plainTops[at])),
  );
  expect(defined(tops[2]) - defined(tops[1])).toBeCloseTo(plainGap, 0);
  expect(defined(tops[1]) - defined(tops[0])).toBeGreaterThan(plainGap + 10);
});

// 拡大した図の表示する枠の中を縦に動かしても、参加者の行が表示する枠の上端に留まり、枠線とツールの行を隠さない（正常系（HeadsStuck））
test("test_heads_stuck", async () => {
  // 準備
  const page = await openSequence("heads-stuck");
  await page.waitForFunction(() =>
    (
      document.querySelector<HTMLElement>(".mdmark-diagram-stage")?.style
        .transform ?? ""
    ).startsWith("scale("),
  );
  const viewport = page.locator(".mdmark-diagram-viewport");
  // 実行
  await viewport.focus();
  await page.keyboard.press("+");
  await page.keyboard.press("+");
  // 拡大した時点で参加者の行は留まっているため、スクロールした後の位置へ描き直されるまで 2 回の描画を待つ
  await viewport.evaluate(async (element) => {
    element.scrollTop = 300;
    for (let frame = 0; frame < 2; frame += 1)
      await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  // 検証
  const layout = await viewport.evaluate((element) => {
    const heads = element.querySelector(".mdmark-diagram-seq-heads");
    const box = element.closest(".mdmark-diagram-box");
    const tool = box?.querySelector<HTMLElement>('[data-tool="fit"]');
    const toolRect = tool?.getBoundingClientRect();
    return {
      scrolled: element.scrollTop,
      stuck: heads?.classList.contains("is-stuck"),
      viewport: element.getBoundingClientRect().top,
      heads: heads?.getBoundingClientRect().top ?? Number.NaN,
      line: box ? getComputedStyle(box, "::after").boxShadow : "",
      // ツールの行の中央に見えている要素が、参加者の行ではなくツールのボタンである
      toolOnTop:
        toolRect !== undefined &&
        tool?.contains(
          document.elementFromPoint(
            toolRect.left + toolRect.width / 2,
            toolRect.top + toolRect.height / 2,
          ),
        ),
    };
  });
  expect(layout.scrolled).toBe(300);
  expect(layout.stuck).toBe(true);
  expect(Math.abs(layout.heads - layout.viewport)).toBeLessThanOrEqual(1);
  expect(layout.line).toContain("0px 0px 0px 1px inset");
  expect(layout.toolOnTop).toBe(true);
});

// 長いノートを箱の幅で折り返して全文を描き、直後のメッセージに重ねず、2 文字のノートの後の間隔以上を空ける（正常系（LongNotes））
test("test_long_notes", async () => {
  // 準備・実行
  const page = await openSequence("long-notes");
  // 検証
  const reader = figureReaderOf(page);
  const notes = await expectWrappedTexts({
    label: "ノート",
    reader,
    selector: ".map-seq-note",
    holder: ".map-seq-note",
    contents: [...LONG_NOTES, "終了"],
  });
  const labels = await boxesIn({
    reader,
    selector: ".mdmark-diagram-label[data-message]",
  });
  // 見本は、どのノートも前後にメッセージを持つ
  const gaps = notes.map(
    (...[note, index]) => defined(labels[index + 1]).top - note.holder.bottom,
  );
  expect(gaps).toHaveLength(5);
  const shortGap = defined(gaps.at(-1));
  expect(shortGap).toBeGreaterThan(0);
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(shortGap - 0.5);
  await expectTextsClear({
    label: "ノート",
    reader,
    texts: notes,
    others: ".mdmark-diagram-label[data-message]",
  });
});

// 参加者の長い名前を箱の幅で折り返して全文を描き、最も高い箱の下から最初の行を始める（正常系（LongParticipants））
test("test_long_participants", async () => {
  // 準備・実行
  const page = await openSequence("long-participants");
  // 検証
  const reader = figureReaderOf(page);
  await expectWrappedTexts({
    label: "参加者",
    reader,
    selector: ".map-participant .mdmark-diagram-node-name",
    holder: ".map-participant",
    contents: [LONG_NAME, LONG_ID, "画面"],
  });
  const heads = await boxesIn({ reader, selector: ".map-participant" });
  const labels = await boxesIn({
    reader,
    selector: ".mdmark-diagram-label[data-message]",
  });
  expect(Math.max(...heads.map((head) => head.bottom))).toBeLessThan(
    Math.min(...labels.map((label) => label.top)),
  );
});

// 図の左へはみ出すラベルの全体を図の中に入れ、縦に動かすと、留まる参加者の行の背景がラベルの左右の端まで覆う（正常系（LabelOverflow））
test("test_label_overflow", async () => {
  // 準備・実行
  const page = await openSequence("label-overflow");
  const read = () =>
    page.locator(".mdmark-diagram-viewport").evaluate((viewport) => {
      const sizer = viewport.querySelector(".mdmark-diagram-sizer");
      const stage = viewport.querySelector(".mdmark-diagram-stage");
      const heads = viewport.querySelector(".mdmark-diagram-seq-heads");
      const label = viewport.querySelector(".mdmark-diagram-label");
      if (!sizer || !stage || !heads || !label)
        throw new Error("図の要素が無い");
      const edgesOf = (element: Element) => {
        const { left, right } = element.getBoundingClientRect();
        return { left, right };
      };
      const row = edgesOf(heads);
      const background = getComputedStyle(heads, "::before");
      return {
        sizer: edgesOf(sizer),
        stage: edgesOf(stage),
        label: edgesOf(label),
        background: {
          left: row.left + Number.parseFloat(background.left),
          right: row.right - Number.parseFloat(background.right),
        },
      };
    });
  // 検証
  await expect(page.locator(".mdmark-diagram-label").count()).resolves.toBe(1);
  const opened = await read();
  expect(opened.label.left).toBeLessThan(opened.stage.left);
  expect(opened.label.left).toBeGreaterThan(opened.sizer.left);
  expect(opened.label.right).toBeLessThan(opened.sizer.right);
  // 実行: 表示する枠の中を縦に動かす
  await page.locator(".mdmark-diagram-viewport").evaluate((viewport) => {
    (viewport as HTMLElement).style.height = "120px";
    viewport.scrollTop = 60;
  });
  await page.waitForFunction(() =>
    document
      .querySelector(".mdmark-diagram-seq-heads")
      ?.classList.contains("is-stuck"),
  );
  // 検証
  const { background, label } = await read();
  expect(background.left).toBeLessThan(label.left);
  expect(background.right).toBeGreaterThan(label.right);
});
