import { afterEach, expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as OverscrollModule from "../../../../src/shared/overscroll.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { nextFrames } from "../../helpers/long-table.ts";

/** 端に達した後のスクロールの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadOverscroll = () =>
  loadSource(
    import.meta.glob<typeof OverscrollModule>(
      "../../../../src/shared/overscroll.interact.ts",
    ),
  );

const releases: Array<() => void> = [];

afterEach(() => {
  for (const release of releases.splice(0)) {
    release();
  }
  removeRoots();
});

/** `name` の、縦にスクロールする高さ `height` の要素の HTML */
const scrollerHtml = ({
  name,
  height,
  content,
}: {
  name: string;
  height: number;
  content: string;
}): string =>
  `<div data-name="${name}" style="height: ${String(height)}px; overflow-y: auto">${content}</div>`;

/** 高さ `height` の中身の HTML */
const contentHtml = (height: number): string =>
  `<div class="content" style="height: ${String(height)}px"></div>`;

/** HTML を配置して `data-name` の全ての要素に付け、最初の判定を待つ */
const attach = async (html: string) => {
  const { attachOverscrollContain } = await loadOverscroll();
  const root = createRootFromHtml(html);
  const release = attachOverscrollContain([
    ...root.querySelectorAll<HTMLElement>("[data-name]"),
  ]);
  releases.push(release);
  await nextFrames();
  const find = (selector: string): HTMLElement =>
    defined(root.querySelector<HTMLElement>(selector));
  /** 属性を持つ要素の名前 */
  const contained = () =>
    [
      ...root.querySelectorAll<HTMLElement>(
        '[data-mdmark-overscroll="contain"]',
      ),
    ].map((element) => element.dataset["name"]);
  return { release, find, contained };
};

// 縦にはみ出す最も外側の要素にのみ属性を付ける（正常系）
test("test_attach_overscroll_contain", async () => {
  const cases = [
    { inner: 300, rest: 0, expected: ["inner"] },
    { inner: 300, rest: 300, expected: ["outer"] },
    { inner: 50, rest: 300, expected: ["outer"] },
    { inner: 50, rest: 0, expected: [] },
  ];
  for (const { inner, rest, expected } of cases) {
    // 実行
    const { contained } = await attach(
      scrollerHtml({
        name: "outer",
        height: 200,
        content:
          scrollerHtml({
            name: "inner",
            height: 100,
            content: contentHtml(inner),
          }) + contentHtml(rest),
      }),
    );
    // 検証
    expect([inner, rest, contained()]).toEqual([inner, rest, expected]);
  }
});

// 並んだ要素は、それぞれのはみ出しで判定する（正常系）
test("test_attach_overscroll_contain_when_siblings", async () => {
  // 準備
  const { find, contained } = await attach(
    scrollerHtml({ name: "first", height: 100, content: contentHtml(300) }) +
      scrollerHtml({ name: "second", height: 100, content: contentHtml(50) }),
  );
  const before = contained();
  // 実行
  find('[data-name="second"]').style.display = "none";
  await nextFrames();
  // 検証
  expect(before).toEqual(["first"]);
  expect(contained()).toEqual(["first"]);
});

// 中身か要素の大きさが変わると再判定する（正常系）
test("test_attach_overscroll_contain_when_resized", async () => {
  // 準備
  const { find, contained } = await attach(
    scrollerHtml({ name: "area", height: 100, content: contentHtml(50) }),
  );
  const records = [contained()];
  // 実行
  find(".content").style.height = "300px";
  await nextFrames();
  records.push(contained());
  find('[data-name="area"]').style.height = "400px";
  await nextFrames();
  records.push(contained());
  // 検証
  expect(records).toEqual([[], ["area"], []]);
});

// 解除すると属性を取り除き、再判定しない（正常系）
test("test_attach_overscroll_contain_when_detached", async () => {
  // 準備
  const { release, find, contained } = await attach(
    scrollerHtml({ name: "area", height: 100, content: contentHtml(300) }),
  );
  const records = [contained()];
  // 実行
  release();
  records.push(contained());
  find(".content").style.height = "500px";
  await nextFrames();
  records.push(contained());
  // 検証
  expect(records).toEqual([["area"], [], []]);
});
