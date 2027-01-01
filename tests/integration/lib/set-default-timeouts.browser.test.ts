import { afterEach, expect, inject, test, vi } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import type { MdmarkComment, MountHandle } from "../../../src/index.ts";
import { unchecked } from "../../unchecked.ts";

type Built = typeof IndexModule;

/** 部品の名前 */
type PartName = "view" | "comments" | "map";

const elements: HTMLElement[] = [];
const handles: MountHandle[] = [];

afterEach(() => {
  for (const handle of handles.splice(0)) {
    handle.destroy();
  }
  for (const element of elements.splice(0)) {
    element.remove();
  }
  vi.restoreAllMocks();
});

/** ビルドした配布物のファイルを、部品のモジュールのみ 3 秒遅れて応答する URL にする。`name` ごとに別のモジュールになり、読み込み済みの部品と上限の既定を共有しない */
const slowDistPath = ({ name, file }: { name: string; file: string }): string =>
  `/fixtures/dist/slow-parts-${name}${inject("builtRoot")}/dist/${file}`;

/** 名前ごとに別のモジュールの配布物を読み込む（ページを再読み込みした状態に該当する） */
const loadSlow = (name: string): Promise<Built> =>
  unchecked(
    import(/* @vite-ignore */ slowDistPath({ name, file: "index.js" })),
  ) satisfies Promise<Built>;

/** 要素をページに配置する */
const place = <T extends HTMLElement>(element: T): T => {
  document.body.append(element);
  elements.push(element);
  return element;
};

/** ビューの列の定義と項目 */
const COLUMNS = ["タイトル", "状態"];
const ITEM = { タイトル: "配色", 状態: "未着手" };

/** 本文に付いたコメント */
const COMMENT: MdmarkComment = {
  id: "c1",
  quote: "本文",
  prefix: "",
  suffix: "",
  body: "付いたコメント",
};

/** コメントを 1 件返却し、保存しない保存先 */
const STORE = {
  load: () => Promise.resolve([COMMENT]),
  save: () => Promise.reject(new Error("保存しない")),
};

/** 応答を待たせた部品のモジュールが届き、描く場合は描き終える時間が過ぎるまで待つ */
const waitForDelivered = async ({
  name,
  part,
}: {
  name: string;
  part: PartName;
}): Promise<void> => {
  await import(
    /* @vite-ignore */ new URL(
      slowDistPath({ name, file: `${part}.js` }),
      location.href,
    ).href
  );
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 200));
};

/** `console.error` に、部品の名前と、上限の 1 秒と、変更に使用する関数の名前が出たか */
const expectReported = ({
  calls,
  part,
}: {
  calls: unknown[][];
  part: PartName;
}): void => {
  const reported = calls.find((args) => args.includes(part));
  expect(reported, part).toBeDefined();
  const text = (reported ?? []).map(String).join(" ");
  expect(text, part).toContain("1 秒");
  expect(text, part).toContain("setDefaultTimeouts");
};

/** 部品のカスタム要素を、データを代入して作る */
const createPart = (part: PartName): HTMLElement => {
  const element = document.createElement(`mdmark-${part}`);
  const data = {
    view: { columns: COLUMNS, items: [{ key: "a", values: ITEM }] },
    comments: { comments: [COMMENT] },
    map: { source: "flowchart LR\n  a[入力] --> b[出力]\n" },
  }[part];
  if (part === "comments") {
    element.innerHTML = "<p>本文</p>";
  }
  return Object.assign(element, data);
};

/** 部品が描かれたときに持つ要素のセレクタ */
const DRAWN: Record<PartName, string> = {
  view: ".mdmark-view-board",
  comments: "mark",
  map: ".mdmark-diagram-node",
};

// カスタム要素は、ページで最初に読み込んだ配布物のものが登録されるため、このテストを最初に配置する
// 指定した上限で部品のモジュールの読み込みを時間切れにし、遅れて届いたモジュールを使用しない（正常系）
test("test_normal", async () => {
  // 準備
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const forElements = await loadSlow("elements");
  forElements.setDefaultTimeouts({ moduleSec: 1 });
  // 実行・検証: カスタム要素は通知ブロックを描く
  for (const part of ["view", "comments", "map"] as const) {
    errorSpy.mockClear();
    const element = place(createPart(part));
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice"), part).not.toBeNull();
    });
    expectReported({ calls: errorSpy.mock.calls, part });
    await waitForDelivered({ name: "elements", part });
    expect(element.querySelector(".mdmark-notice"), part).not.toBeNull();
    expect(element.querySelector(DRAWN[part]), part).toBeNull();
  }
  // 実行・検証: `mountView` は拒否し、通知ブロックを描く
  errorSpy.mockClear();
  const forView = await loadSlow("mount-view");
  forView.setDefaultTimeouts({ moduleSec: 1 });
  const viewEl = place(document.createElement("div"));
  await expect(
    forView.mountView({ el: viewEl, columns: COLUMNS, items: [ITEM] }),
  ).rejects.toThrow("1 秒");
  expect(viewEl.querySelector(".mdmark-notice")).not.toBeNull();
  expectReported({ calls: errorSpy.mock.calls, part: "view" });
  await waitForDelivered({ name: "mount-view", part: "view" });
  expect(viewEl.querySelector(DRAWN.view)).toBeNull();
  // 実行・検証: `mountComments` は拒否し、要素の中身を変えない
  errorSpy.mockClear();
  const forComments = await loadSlow("mount-comments");
  forComments.setDefaultTimeouts({ moduleSec: 1 });
  const commentsEl = place(document.createElement("div"));
  commentsEl.innerHTML = "<p>本文</p>";
  await expect(
    forComments.mountComments({ el: commentsEl, store: STORE, docId: "a" }),
  ).rejects.toThrow("1 秒");
  expectReported({ calls: errorSpy.mock.calls, part: "comments" });
  await waitForDelivered({ name: "mount-comments", part: "comments" });
  expect(commentsEl.innerHTML).toBe("<p>本文</p>");
});

// `config.timeouts.moduleSec` がある `mount` は、ページ全体の既定を使用しない（正常系（mount の設定を優先する））
test("test_normal_when_mount_config_given", async () => {
  // 準備
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { mount, setDefaultTimeouts } = await loadSlow("mount-config");
  setDefaultTimeouts({ moduleSec: 1 });
  const markdown = '<!-- test-lib: {"items": ["a", "b"]} -->\n';
  const configured = place(document.createElement("div"));
  const defaulted = place(document.createElement("div"));
  // 実行
  handles.push(
    mount({
      el: configured,
      markdown,
      config: {
        libraries: { "test-lib": "/fixtures/slow-lib/3000/configured.js" },
        timeouts: { moduleSec: 10 },
      },
    }),
    mount({
      el: defaulted,
      markdown,
      config: {
        libraries: { "test-lib": "/fixtures/slow-lib/3000/defaulted.js" },
      },
    }),
  );
  // 検証
  await vi.waitFor(() => {
    expect(defaulted.querySelector(".mdmark-notice")).not.toBeNull();
  });
  await vi.waitFor(() => {
    expect(configured.querySelector("[data-mdmark-slot]")?.textContent).toBe(
      "drawn:a,b",
    );
  });
  expect(configured.querySelector(".mdmark-notice")).toBeNull();
  expect(defaulted.querySelector(".mdmark-notice")).not.toBeNull();
});

// 範囲外の値は `TypeError` を投げ、前の値を保持する（異常系（引数の誤り・TypeError））
test("test_error_when_timeout_out_of_range", async () => {
  // 準備
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { mountView, setDefaultTimeouts } = await loadSlow("out-of-range");
  setDefaultTimeouts({ moduleSec: 1 });
  // 実行・検証
  for (const moduleSec of [0, 3601, 1.5, "1"]) {
    const call = () => {
      setDefaultTimeouts({ moduleSec: unchecked<number>(moduleSec) });
    };
    expect(call, String(moduleSec)).toThrow(TypeError);
    expect(call, String(moduleSec)).toThrow("moduleSec");
  }
  await expect(
    mountView({
      el: place(document.createElement("div")),
      columns: COLUMNS,
      items: [ITEM],
    }),
  ).rejects.toThrow("1 秒");
});
