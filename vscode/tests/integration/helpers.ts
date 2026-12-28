import * as assert from "node:assert";
import { execFile } from "node:child_process";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import type * as NetModule from "node:net";
import { dirname, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import * as vscode from "vscode";
import {
  arrayOf,
  isNumber,
  isRecord,
  isString,
  objectOf,
  oneOf,
} from "../../../src/shared/narrow.logic.ts";
import { WAIT_TIMEOUT_MS } from "../../../tests/timeouts.ts";
import type {
  AxeViolation,
  HostMessage,
  InspectedElement,
  WebviewMessage,
} from "../../src/messages.ts";
import { checked, portOf } from "../checked.ts";
import { unchecked } from "../unchecked.ts";
import {
  DEFAULT_DIST_TAGS,
  type RegistryRequestTiming,
} from "./stub-server.ts";

/** 拡張機能の ID */
export const EXTENSION_ID = "ShuheiNishikawa.mdmark-vscode";

/** リポジトリの直下（`vscode/out/test/` の 3 つ上） */
export const REPO_ROOT = resolve(import.meta.dirname, "..", "..", "..");

/** 代役の配信の origin（配布物の配信元と同じ） */
export const STUB_ORIGIN = new URL(
  process.env["MDMARK_VSCODE_DIST_BASE"] ?? "http://127.0.0.1:0",
).origin;

/** 代役の配信が配布物を返却する経路 `/mdmark@{バージョン}/dist/{ファイル}` */
export const distPath = ({
  version,
  file,
}: {
  version: string;
  file: "index.js" | "index.css" | "map.js";
}): string => {
  return `/mdmark@${version}/dist/${file}`;
};

/** 拡張機能が `activate` で返却する、テストのときだけのインターフェース */
type TestApi = {
  inspectPreview: (args: {
    selector: string;
    play?: boolean;
  }) => Promise<InspectedElement[]>;
  auditPreview: () => Promise<AxeViolation[]>;
  readPreviewZoom: () => unknown;
  writePreviewZoom: (value: unknown) => Promise<void>;
  isPreviewOpen: () => boolean;
};

/** 開いたパネルと、拡張機能と Webview の間で行き来したメッセージ */
export type RecordedPanel = {
  panel: vscode.WebviewPanel;
  /** 拡張機能 → Webview */
  sent: HostMessage[];
  /** `sent` の各メッセージを送信した時刻（ミリ秒） */
  sentAt: number[];
  /** Webview → 拡張機能 */
  received: WebviewMessage[];
  /** 拡張機能が `onDidReceiveMessage` に登録した関数（Webview から届いたことにして呼ぶ） */
  listeners: Array<(message: unknown) => void>;
  /** 記録せずに Webview へ送信する */
  postRaw: (message: unknown) => Thenable<boolean>;
  /** 作ったときの列とタイトル */
  options: { title: string; showOptions: unknown };
};

const recorded: RecordedPanel[] = [];
let recorderInstalled = false;

/** 拡張機能が送信したメッセージか（種類が `HostMessage` のどれかか） */
const isHostMessage = (value: unknown): value is HostMessage =>
  isRecord(value) &&
  oneOf([
    "assetsResolved",
    "axe",
    "configError",
    "configOk",
    "inspect",
    "render",
    "scrollToLine",
    "theme",
    "zoom",
  ] as const)(value["type"]);

/** `window.createWebviewPanel` を包み、開いたパネルのメッセージを記録する（1 度だけ） */
export const installRecorder = (): void => {
  if (recorderInstalled) {
    return;
  }
  recorderInstalled = true;
  const original = vscode.window.createWebviewPanel.bind(vscode.window);
  Reflect.set(
    vscode.window,
    "createWebviewPanel",
    (...args: Parameters<typeof vscode.window.createWebviewPanel>) => {
      const panel = original(...args);
      const post = panel.webview.postMessage.bind(panel.webview);
      const record: RecordedPanel = {
        panel,
        sent: [],
        sentAt: [],
        received: [],
        listeners: [],
        postRaw: post,
        options: { title: args[1], showOptions: args[2] },
      };
      injectClickRelay(panel.webview);
      // テストのファイルごとに包むため、ほかのファイルの `postRaw` が送信するテストの操作のメッセージもここを通る。記録するのは拡張機能のメッセージだけにする
      panel.webview.postMessage = (message: unknown) => {
        if (isHostMessage(message)) {
          record.sent.push(message);
          record.sentAt.push(Date.now());
        }
        return post(message);
      };
      const register = panel.webview.onDidReceiveMessage.bind(panel.webview);
      register((message: WebviewMessage) => {
        record.received.push(message);
      });
      // 拡張機能が登録する関数を記録し、テストが Webview から届いたことにして呼べるようにする
      Reflect.set(
        panel.webview,
        "onDidReceiveMessage",
        (
          ...[listener, thisArgs, disposables]: [
            listener: (message: unknown) => void,
            thisArgs?: unknown,
            disposables?: vscode.Disposable[],
          ]
        ) => {
          record.listeners.push(listener.bind(thisArgs));
          return register(listener, thisArgs, disposables);
        },
      );
      recorded.push(record);
      return panel;
    },
  );
};

/** Webview の `html` への代入で `message` の例外を投げるようにし、元に戻す関数を返却する */
export const failHtmlAssignment = ({
  record,
  message,
}: {
  record: RecordedPanel;
  message: string;
}): (() => void) => {
  const { webview } = record.panel;
  const descriptor = Object.getOwnPropertyDescriptor(webview, "html");
  assert.ok(descriptor, "記録した Webview の html が無い");
  Object.defineProperty(webview, "html", {
    ...descriptor,
    set: () => {
      throw new Error(message);
    },
  });
  return () => {
    Object.defineProperty(webview, "html", descriptor);
  };
};

/** 拡張機能が次に送信する `render` を 1 回だけ `message` の例外で失敗させる（失敗した `render` は `sent` に記録しない） */
export const failNextRender = ({
  record,
  message,
}: {
  record: RecordedPanel;
  message: string;
}): void => {
  const { webview } = record.panel;
  const original = webview.postMessage.bind(webview);
  webview.postMessage = (sent: unknown) => {
    if (isHostMessage(sent) && sent.type === "render") {
      webview.postMessage = original;
      return Promise.reject(new Error(message));
    }
    return original(sent);
  };
};

/** Webview に追加する、テストの操作の中継のスクリプト。`testClick` はセレクタに該当する最初の要素を押し、`testFocus` はその要素にフォーカスを移し、`testScrollIntoView` はその要素の上端を見えている範囲の先頭までスクロールし、`testDrag` はその要素の中央で押して横に `dx` 動かして離す（動かす・離すは `window` へ送信し、`click` は送信しない）（合成のポインターは捕捉できないため、`setPointerCapture` を何もしない関数にする） */
const RELAY_SCRIPT = [
  'window.addEventListener("message", (event) => {',
  "  const data = event.data;",
  '  if (data?.type === "testClick") { document.querySelector(data.selector)?.click(); }',
  '  if (data?.type === "testFocus") { document.querySelector(data.selector)?.focus(); }',
  '  if (data?.type === "testScrollIntoView") { document.querySelector(data.selector)?.scrollIntoView({ block: "start" }); }',
  '  if (data?.type === "testDrag") {',
  "    const element = document.querySelector(data.selector);",
  "    if (!element) { return; }",
  "    Element.prototype.setPointerCapture = () => {};",
  "    const rect = element.getBoundingClientRect();",
  "    const x = rect.left + rect.width / 2;",
  "    const y = rect.top + rect.height / 2;",
  "    const point = { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientY: y };",
  '    element.dispatchEvent(new PointerEvent("pointerdown", { ...point, clientX: x }));',
  '    window.dispatchEvent(new PointerEvent("pointermove", { ...point, clientX: x + data.dx }));',
  '    window.dispatchEvent(new PointerEvent("pointerup", { ...point, clientX: x + data.dx }));',
  "  }",
  "});",
].join("");

/** Webview の `name` の getter・setter。`from` とそのプロトタイプから探す */
const accessorOf = ({
  webview,
  name,
  from,
}: {
  webview: vscode.Webview;
  name: "html" | "options";
  from: unknown;
}): {
  get: () => unknown;
  set: (value: unknown) => void;
} => {
  let descriptor: PropertyDescriptor | undefined;
  let target = from;
  while (typeof target === "object" && target !== null && !descriptor) {
    descriptor = Object.getOwnPropertyDescriptor(target, name);
    target = Object.getPrototypeOf(target);
  }
  // PropertyDescriptor の get・set はメソッドの型のため、値として取り出す
  const get: unknown = descriptor && Reflect.get(descriptor, "get");
  const set: unknown = descriptor && Reflect.get(descriptor, "set");
  assert.ok(
    typeof get === "function" && typeof set === "function",
    `Webview の ${name} を差し替えられない`,
  );
  return {
    get: () => {
      const value: unknown = Reflect.apply(get, webview, []);
      return value;
    },
    set: (value) => {
      Reflect.apply(set, webview, [value]);
    },
  };
};

/** Webview の `options` と `html` への代入を起きた順に記録する配列を返却する。`options` の代入の後に処理が待ちに入ると `wait` を記録する */
export const recordHtmlUpdates = (
  record: RecordedPanel,
): Array<"options" | "html" | "wait"> => {
  const { webview } = record.panel;
  const updates: Array<"options" | "html" | "wait"> = [];
  const options = accessorOf({ webview, name: "options", from: webview });
  const html = accessorOf({ webview, name: "html", from: webview });
  Object.defineProperty(webview, "options", {
    configurable: true,
    get: () => options.get(),
    set: (value: unknown) => {
      updates.push("options");
      queueMicrotask(() => {
        updates.push("wait");
      });
      options.set(value);
    },
  });
  Object.defineProperty(webview, "html", {
    configurable: true,
    get: () => html.get(),
    set: (value: unknown) => {
      updates.push("html");
      html.set(value);
    },
  });
  return updates;
};

/** `testClick` のメッセージを受けたら、セレクタに該当する最初の要素を押す（クリックの代わり）スクリプトを、Webview の HTML に追加する。HTML を入れるたびに、その HTML の nonce を付けて追加する */
const injectClickRelay = (webview: vscode.Webview): void => {
  // ほかのファイルの差し替えに重ねるとスクリプトが 2 つ以上入るため、差し替える前の getter・setter を使う
  const { get, set } = accessorOf({
    webview,
    name: "html",
    from: Object.getPrototypeOf(webview),
  });
  Object.defineProperty(webview, "html", {
    configurable: true,
    get: () => {
      const html = get();
      return typeof html === "string" ? html : "";
    },
    set: (value: string) => {
      const nonce = /<script[^>]*nonce="([^"]*)"/.exec(value)?.[1];
      const relay = nonce
        ? `<script nonce="${nonce}">${RELAY_SCRIPT}</script>`
        : "";
      set(
        value.includes("</body>")
          ? value.replace("</body>", `${relay}</body>`)
          : `${value}${relay}`,
      );
    },
  });
};

/** Webview の要素を押す（`injectClickRelay` が追加したスクリプトが受ける） */
export const clickInPreview = ({
  record,
  selector,
}: {
  record: RecordedPanel;
  selector: string;
}): void => {
  void record.postRaw({ type: "testClick", selector });
};

/** Webview の要素にフォーカスを移す（`injectClickRelay` が追加したスクリプトが受ける） */
export const focusInPreview = ({
  record,
  selector,
}: {
  record: RecordedPanel;
  selector: string;
}): void => {
  void record.postRaw({ type: "testFocus", selector });
};

/** Webview の要素の上端を見えている範囲の先頭までスクロールする（利用者のスクロールと同じく `scroll` が発生する。`injectClickRelay` が追加したスクリプトが受ける） */
export const scrollIntoViewInPreview = ({
  record,
  selector,
}: {
  record: RecordedPanel;
  selector: string;
}): void => {
  void record.postRaw({ type: "testScrollIntoView", selector });
};

/** 描く先を包む要素の CSS の `zoom` の値（指定が無ければ `undefined`） */
export const previewZoomStyle = async (): Promise<string | undefined> => {
  const [root] = await inspect({ selector: "#mdmark-preview" });
  return /zoom:\s*([\d.]+)/.exec(root?.attributes["style"] ?? "")?.[1];
};

/** Webview の要素の中央で押したまま横に `dx` 動かして離す（`injectClickRelay` が追加したスクリプトが受ける） */
export const dragInPreview = ({
  record,
  selector,
  dx,
}: {
  record: RecordedPanel;
  selector: string;
  dx: number;
}): void => {
  void record.postRaw({ type: "testDrag", selector, dx });
};

/** Webview から `message` が届いたことにして、拡張機能の受け取りを呼ぶ */
export const deliver = ({
  record,
  message,
}: {
  record: RecordedPanel;
  message: WebviewMessage;
}): void => {
  record.received.push(message);
  for (const listener of record.listeners) {
    listener(message);
  }
};

/** 記録したパネル（開いた順） */
export const recordedPanels = (): RecordedPanel[] => {
  return recorded;
};

/** 最後に開いたパネル */
export const lastPanel = (): RecordedPanel => {
  const record = recorded.at(-1);
  assert.ok(record, "パネルが開いていない");
  return record;
};

/** Markdown の文書の 1 行目を書き換える（保存はしない） */
export const replaceFirstLine = async ({
  editor,
  text,
}: {
  editor: vscode.TextEditor;
  text: string;
}): Promise<void> => {
  const line = editor.document.lineAt(0);
  await editor.edit((builder) => {
    builder.replace(line.range, text);
  });
};

/** エディタの先頭の行が動き終わるまで待ち、その行を返却する（スクロールは少しずつ動く） */
export const settledStart = async (
  editor: vscode.TextEditor,
): Promise<number> => {
  let last = -1;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const current = editor.visibleRanges[0]?.start.line ?? 0;
    if (current === last) {
      return current;
    }
    last = current;
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error("エディタのスクロールが止まらない");
};

/** 条件が成り立つまで待つ。成り立たなければ例外を投げる */
export const waitFor = async ({
  condition,
  options = {},
}: {
  condition: () => boolean | Promise<boolean>;
  options?: {
    timeout?: number;
    message?: string | (() => string | Promise<string>);
  };
}): Promise<void> => {
  const timeout = options.timeout ?? WAIT_TIMEOUT_MS;
  const start = Date.now();
  while (!(await condition())) {
    if (Date.now() - start > timeout) {
      const { message } = options;
      throw new Error(
        typeof message === "function"
          ? await message()
          : (message ?? "条件が成り立たなかった"),
      );
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
  }
};

/** 通知が止まったとみなす、通知の増えない時間（ミリ秒） */
const QUIET_NOTICE_MS = 500;

/** パネルとの送受信が止まるまで待つ（開いた直後の位置合わせと、スクロールの通知の保存が終わったことの確認） */
export const waitForQuiet = async (record: RecordedPanel): Promise<void> => {
  let last = -1;
  let since = Date.now();
  await waitFor({
    condition: () => {
      const count = record.sent.length + record.received.length;
      if (count !== last) {
        last = count;
        since = Date.now();
      }
      return Date.now() - since >= QUIET_NOTICE_MS;
    },
    options: { message: "パネルとの送受信が止まらない" },
  });
};

/** 指定した時間待つ */
export const sleep = (ms: number): Promise<void> => {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
};

/** 拡張機能を動かして、テストのときだけのインターフェースを返却する */
export const api = async (): Promise<TestApi> => {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, "拡張機能が見つからない");
  return unchecked<TestApi>(await extension.activate());
};

/** Webview の要素を調べる。`play` のときは、該当した動画・音声を再生してから調べる */
export const inspect = async ({
  selector,
  play = false,
}: {
  selector: string;
  play?: boolean;
}): Promise<InspectedElement[]> => {
  return (await api()).inspectPreview({ selector, play });
};

/** パネルの部品（状態の表示・帯）を axe で検査し、違反を返却する（描いた文書は検査しない） */
export const audit = async (): Promise<AxeViolation[]> => {
  return (await api()).auditPreview();
};

/** 狭い幅の帯とみなす右側の目次の高さの上限（px）。広い幅の右の列は画面の高さいっぱいの縦長 */
const BAND_MAX_HEIGHT = 120;

/** `line` 以前で最も後ろから始まるブロックの位置と、見えている先頭（狭い幅の右側の目次の帯があればその下端） */
const topBlock = async (
  line: number,
): Promise<{
  block: { source: number; top: number; height: number } | undefined;
  inset: number;
}> => {
  const [aside] = await inspect({ selector: ".mdmark-side-toc" });
  const inset =
    aside !== undefined && aside.height < BAND_MAX_HEIGHT
      ? aside.top + aside.height
      : 0;
  const block = (await inspect({ selector: "[data-source-line]" }))
    .map((item) => ({
      source: Number(item.attributes["data-source-line"]),
      top: item.top,
      height: item.height,
    }))
    .filter((item) => item.source <= line)
    .sort((...[x, y]) => y.source - x.source)[0];
  return { block, inset };
};

/** `line` の行を含むブロックが、プレビューの見えている先頭にあるか */
export const blockAtTop = async (line: number): Promise<boolean> => {
  const { block, inset } = await topBlock(line);
  return (
    block !== undefined &&
    block.top - inset <= 5 &&
    block.top + block.height > inset
  );
};

/** `blockAtTop` が成り立たなかったときのメッセージ。`label` の後ろにブロックと見えている先頭の位置を添える */
export const blockAtTopMessage = ({
  label,
  line,
}: {
  label: string;
  line: number;
}): (() => Promise<string>) => {
  return async () => {
    const { block, inset } = await topBlock(line);
    const aside = (await inspect({ selector: ".mdmark-side-toc" })).map(
      ({ top, height }) => ({
        top,
        height,
      }),
    );
    return `${label}（行 ${String(line)}・ブロック ${JSON.stringify(block)}・見えている先頭 ${String(inset)}・右側の目次 ${JSON.stringify(aside)}）`;
  };
};

/** `globalState` の `mdmark.previewZoom` に記載した値 */
export const readZoom = async (): Promise<unknown> => {
  return (await api()).readPreviewZoom();
};

/** `globalState` の `mdmark.previewZoom` に値を記載する（`undefined` で削除する） */
export const writeZoom = async (value: unknown): Promise<void> => {
  await (await api()).writePreviewZoom(value);
};

/** コンテキストキー `mdmark.previewOpen` に最後に入れた値 */
export const previewOpen = async (): Promise<boolean> => {
  return (await api()).isPreviewOpen();
};

/** `rendered` を `count` 回受けるまで待つ */
export const waitForRendered = async ({
  record,
  count = 1,
}: {
  record: RecordedPanel;
  count?: number;
}): Promise<void> => {
  await waitFor({
    condition: () =>
      record.received.filter((message) => message.type === "rendered").length >=
      count,
    options: { message: `rendered を ${String(count)} 回受けていない` },
  });
};

/** 記録した `render` を送信したメッセージ */
export const renders = (record: RecordedPanel) => {
  return record.sent.filter(
    (message): message is Extract<HostMessage, { type: "render" }> =>
      message.type === "render",
  );
};

/** ワークスペースのフォルダ */
export const workspaceDir = (): string => {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, "ワークスペースが開いていない");
  return folder.uri.fsPath;
};

/** テストが作ったファイル（後始末で削除する） */
const createdFiles = new Set<string>();

/** ワークスペースの下にファイルを書き込む（フォルダが無ければ作る） */
export const writeFixture = async ({
  relative,
  content,
}: {
  relative: string;
  content: string | Buffer;
}): Promise<string> => {
  const path = join(workspaceDir(), relative);
  await mkdir(dirname(path), { recursive: true });
  // 書き込みかけを見張りに読み込ませないよう、別の名前に記載してから置き換える
  const temporary = `${path}.tmp-${String(process.pid)}`;
  await writeFile(temporary, content);
  await rename(temporary, path);
  createdFiles.add(path);
  return path;
};

/** 拡張機能が作るファイルを、後始末で削除するものに加える */
export const trackFile = (relative: string): void => {
  createdFiles.add(join(workspaceDir(), relative));
};

/** ワークスペースの下のファイルを読み込む */
export const readFixture = (relative: string): Promise<string> => {
  return readFile(join(workspaceDir(), relative), "utf8");
};

/** Markdown をエディタで開く */
export const openMarkdown = async (
  relative: string,
): Promise<vscode.TextEditor> => {
  const uri = vscode.Uri.file(join(workspaceDir(), relative));
  const document = await vscode.workspace.openTextDocument(uri);
  // 同じファイルを前のテストで開いたままだと、ディスクの内容へ追いつくまで古い全文を返却する
  const onDisk = await readFile(uri.fsPath, "utf8");
  await waitFor({
    condition: () => document.getText() === onDisk,
    options: {
      message: "文書がディスクの内容に追いつかない",
    },
  });
  return vscode.window.showTextDocument(document, vscode.ViewColumn.One);
};

/** `mdmark.*` の設定をワークスペースの設定に記載する（`undefined` で削除する） */
export const setSetting = async ({
  key,
  value,
}: {
  key: string;
  value: unknown;
}): Promise<void> => {
  await vscode.workspace
    .getConfiguration("mdmark")
    .update(key, value, vscode.ConfigurationTarget.Workspace);
};

/** 代役の配信の状態 */
export const stub = {
  /** registry が返却する dist-tags を決める */
  async setDistTags(distTags: Record<string, string>): Promise<void> {
    await fetch(`${STUB_ORIGIN}/registry`, {
      method: "PUT",
      body: JSON.stringify(distTags),
    });
  },
  /** 振る舞いを決める */
  async setMode(mode: {
    registry: "ok" | "hang" | "forbidden" | "slow";
    dist: "ok" | "drop" | "slow" | "hang";
  }): Promise<void> {
    await fetch(`${STUB_ORIGIN}/mode`, {
      method: "PUT",
      body: JSON.stringify(mode),
    });
  },
  /** 受けた要求の経路 */
  async requests(): Promise<string[]> {
    return checked({
      value: await (await fetch(`${STUB_ORIGIN}/requests`)).json(),
      is: arrayOf(isString),
    });
  },
  /** 受けた要求のうち、メソッドが `HEAD` のものの経路 */
  async headRequests(): Promise<string[]> {
    return checked({
      value: await (await fetch(`${STUB_ORIGIN}/head-requests`)).json(),
      is: arrayOf(isString),
    });
  },
  /** 受けた要求を空にする */
  async clear(): Promise<void> {
    await fetch(`${STUB_ORIGIN}/requests`, { method: "DELETE" });
  },
  /** `/registry` の要求ごとの、`Accept` と受けた時刻と接続を閉じられた時刻 */
  async registryRequests(): Promise<RegistryRequestTiming[]> {
    const isNumberOrNull = (value: unknown): value is number | null =>
      value === null || isNumber(value);
    return checked({
      value: await (await fetch(`${STUB_ORIGIN}/registry-requests`)).json(),
      is: arrayOf(
        objectOf({
          required: {
            accept: (value: unknown): value is string | null =>
              value === null || isString(value),
            receivedAt: isNumber,
            closedAt: isNumberOrNull,
            openMs: isNumberOrNull,
          },
        }),
      ),
    });
  },
};

/** 拡張機能の出力チャネル `mdmark` を VS Code が記載するログファイル（`{ユーザーデータ}/logs/{起動}/window*\/exthost/{拡張機能の ID}/mdmark.log`）のうち、最後に記載されたもの。見つからなければ `undefined` */
const extensionLogPath = async (): Promise<string | undefined> => {
  const userDataDir = process.env["MDMARK_TEST_USER_DATA_DIR"];
  if (userDataDir === undefined) {
    return undefined;
  }
  const logsDir = join(userDataDir, "logs");
  const entries = await readdir(logsDir, { recursive: true }).catch(
    (): string[] => [],
  );
  let latest: { path: string; mtime: number } | undefined;
  for (const entry of entries) {
    if (!entry.endsWith(join("exthost", EXTENSION_ID, "mdmark.log"))) {
      continue;
    }
    const path = join(logsDir, entry);
    const { mtimeMs } = await stat(path);
    if (latest === undefined || mtimeMs > latest.mtime) {
      latest = { path, mtime: mtimeMs };
    }
  }
  return latest?.path;
};

/** 拡張機能のログの今の長さ（バイト）。`extensionLogSince` に指定して、これより後に記載された分を読み込む */
export const extensionLogSize = async (): Promise<number> => {
  const path = await extensionLogPath();
  return path === undefined ? 0 : (await stat(path)).size;
};

/** 拡張機能のログのうち、`offset` バイトより後に記載された行。ログファイルが無ければその旨を返却する */
export const extensionLogSince = async (offset: number): Promise<string[]> => {
  const path = await extensionLogPath();
  if (path === undefined) {
    return ["（拡張機能のログファイルが見つからない）"];
  }
  return (await readFile(path))
    .subarray(offset)
    .toString("utf8")
    .split("\n")
    .filter((line) => line !== "");
};

/** 拡張機能の保存先（`ExtensionContext.globalStorageUri`）の下の場所 */
const globalStoragePath = (name: string): string => {
  const userDataDir = process.env["MDMARK_TEST_USER_DATA_DIR"];
  assert.ok(userDataDir, "ユーザーデータの場所が無い");
  return join(
    userDataDir,
    "User",
    "globalStorage",
    EXTENSION_ID.toLowerCase(),
    name,
  );
};

/** 拡張機能が書き出しの配布物を保存するフォルダ */
const savedDistDir = (): string => globalStoragePath("dist");

/** まとめた拡張の保存先のフォルダの代わりに、同じ名前のファイルを配置し、書き込めなくする */
export const blockExtensionStorage = async (): Promise<void> => {
  const path = globalStoragePath("extensions");
  await rm(path, { recursive: true, force: true });
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "");
};

/** 保存した配布物を、`versions` のフォルダのみがある状態にする */
export const resetSavedDist = async (versions: string[]): Promise<void> => {
  await rm(savedDistDir(), { recursive: true, force: true });
  for (const version of versions) {
    await mkdir(join(savedDistDir(), version), { recursive: true });
    await writeFile(join(savedDistDir(), version, "index.js"), "export {};\n");
  }
};

/** 保存した配布物のファイルの、`dist/` からの相対パス */
export const savedDistFiles = async (): Promise<string[]> => {
  // 1 つも保存していなければ、フォルダが無い
  await mkdir(savedDistDir(), { recursive: true });
  const entries = await readdir(savedDistDir(), {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(savedDistDir(), join(entry.parentPath, entry.name)),
    )
    .sort();
};

/** 保存した配布物のバージョンのフォルダの名前 */
export const savedDistVersions = async (): Promise<string[]> =>
  (await readdir(savedDistDir())).sort();

/** 配布物の要求だけ（registry を除く） */
export const distRequests = async (): Promise<string[]> => {
  return (await stub.requests()).filter((path) => path !== "/registry");
};

/** registry の要求の数 */
export const registryRequestCount = async (): Promise<number> => {
  return (await stub.requests()).filter((path) => path === "/registry").length;
};

/** 見本の map の構成図の範囲（`docs/guide/図を描く/見本.mark.md` の最初の `<!-- map -->` から `<!-- /map -->` まで） */
export const sampleMapRange = async (): Promise<string> => {
  const sample = await readFile(
    join(REPO_ROOT, "docs", "guide", "図を描く", "見本.mark.md"),
    "utf8",
  );
  const range = /<!-- map: [\s\S]*?<!-- \/map -->/.exec(sample)?.[0];
  assert.ok(range, "見本に map の構成図の範囲が無い");
  return range;
};

/** 見本の操作できる部品の範囲（`docs/guide/図を描く/見本.mark.md` の `<!-- param -->` から `<!-- /param -->` まで）を持つ Markdown */
export const paramMarkdown = async (): Promise<string> => {
  const sample = await readFile(
    join(REPO_ROOT, "docs", "guide", "図を描く", "見本.mark.md"),
    "utf8",
  );
  const range = /<!-- param -->[\s\S]*?<!-- \/param -->/.exec(sample)?.[0];
  assert.ok(range, "見本に操作できる部品の範囲が無い");
  return ["# 部品", "", range, ""].join("\n");
};

/** 見出し・表・注意書き・map の構成図を持つ Markdown */
export const guideMarkdown = async (): Promise<string> => {
  return [
    "# 見出し",
    "",
    "| a | b |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "> [!NOTE]",
    "> 注意書き",
    "",
    await sampleMapRange(),
    "",
  ].join("\n");
};

/** 全てのパネルとエディタを閉じ、テストが作ったファイルと記載した設定を戻し、保存した配布物を削除し、代役の配信を元の状態に戻す */
export const resetEnvironment = async (): Promise<void> => {
  for (const record of recorded.splice(0)) {
    record.panel.dispose();
  }
  // 保存していない書き換えを残すと、同じ名前のファイルを次のテストが記載しても古い内容のまま開く
  for (const document of vscode.workspace.textDocuments) {
    if (document.isDirty) {
      await vscode.window.showTextDocument(document);
      await vscode.commands.executeCommand("workbench.action.files.revert");
    }
  }
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  for (const key of [
    "version",
    "configPath",
    "preview.liveUpdate",
    "preview.updateDelayMs",
    "preview.scrollPreviewWithEditor",
    "preview.scrollEditorWithPreview",
    "preview.theme",
    "colorTheme",
    "export.outputDir",
    "timeouts.responseSec",
    "timeouts.printSec",
  ]) {
    await setSetting({ key, value: undefined });
  }
  for (const path of createdFiles) {
    await rm(path, { recursive: true, force: true });
  }
  createdFiles.clear();
  await resetSavedDist([]);
  await rm(globalStoragePath("extensions"), { recursive: true, force: true });
  await writeZoom(undefined);
  await stub.setDistTags({ ...DEFAULT_DIST_TAGS });
  await stub.setMode({ registry: "ok", dist: "ok" });
  await stub.clear();
  clearMessages();
  opened.length = 0;
};

/** 通知（`showInformationMessage`・`showErrorMessage`）に出た文と、ボタンの回答 */
export const messages: {
  /** 情報の通知に出た文 */
  info: string[];
  /** 誤りの通知に出た文 */
  error: string[];
  /** 情報の通知に出たボタン */
  infoItems: string[][];
  /** 情報の通知やダイアログへ返却するボタン（`undefined` は閉じた） */
  answer: string | undefined;
  /** 情報の通知のオプション（ダイアログの `modal`・`detail`） */
  infoOptions: unknown[];
} = { info: [], error: [], infoItems: [], answer: undefined, infoOptions: [] };

let messagesInstalled = false;

/** 通知を出さずに記録する関数に替える（1 度だけ） */
export const installMessages = (): void => {
  if (messagesInstalled) {
    return;
  }
  messagesInstalled = true;
  Reflect.set(vscode.window, "showInformationMessage", (...args: unknown[]) => {
    const [message, ...rest] = args;
    if (typeof message !== "string") {
      throw new TypeError("通知の文が文字ではない");
    }
    messages.info.push(message);
    const options = rest.find((item) => typeof item === "object");
    messages.infoOptions.push(options);
    messages.infoItems.push(rest.filter((item) => typeof item === "string"));
    return Promise.resolve(messages.answer);
  });
  Reflect.set(vscode.window, "showErrorMessage", (message: string) => {
    messages.error.push(message);
    return Promise.resolve(undefined);
  });
};

/** 進捗の通知（`window.withProgress`）1 つの記録 */
type ProgressRecord = {
  title: string | undefined;
  /** 通知を閉じた時点で出ていた誤りの通知の数。まだ閉じていなければ `undefined` */
  errorsAtClose: number | undefined;
};

/** 進捗の通知の記録 */
export const progresses: ProgressRecord[] = [];

let progressInstalled = false;

/** `window.withProgress` を、通知を出さずに処理を実行して記録する関数に替える（1 度だけ） */
export const installProgress = (): void => {
  if (progressInstalled) {
    return;
  }
  progressInstalled = true;
  Reflect.set(
    vscode.window,
    "withProgress",
    async (
      ...[options, task]: [
        options: vscode.ProgressOptions,
        task: () => PromiseLike<unknown>,
      ]
    ) => {
      const record: ProgressRecord = {
        title: options.title,
        errorsAtClose: undefined,
      };
      progresses.push(record);
      const result = await task();
      record.errorsAtClose = messages.error.length;
      return result;
    },
  );
};

/** 通知の記録を空にする */
export const clearMessages = (): void => {
  progresses.length = 0;
  messages.info.length = 0;
  messages.error.length = 0;
  messages.infoItems.length = 0;
  messages.infoOptions.length = 0;
  messages.answer = undefined;
};

/** `env.openExternal` に指定された URL */
export const opened: string[] = [];

let openInstalled = false;

/** `env.openExternal` を、指定された URL を記録するだけの関数に替える（1 度だけ） */
export const installOpenExternal = (): void => {
  if (openInstalled) {
    return;
  }
  openInstalled = true;
  Reflect.set(vscode.env, "openExternal", (target: vscode.Uri) => {
    opened.push(target.toString());
    return Promise.resolve(true);
  });
};

/** 外部ライブラリの代役のモジュール: `draw({ slot })` で `slot` の文字を `drawn` にする */
const LIBRARY_MODULE =
  "export function draw({ slot }) { slot.textContent = 'drawn'; }\n";

/** 外部ライブラリの代役の配信 */
export type LibraryServer = {
  /** モジュールの URL */
  url: string;
  /** 受けた要求の数 */
  requests: () => number;
  close: () => Promise<void>;
};

/** `delayMs` 遅らせてモジュールを返却する代役の配信を起動する */
export const startLibraryServer = async ({
  delayMs,
}: {
  delayMs: number;
}): Promise<LibraryServer> => {
  let count = 0;
  const sockets = new Set<NetModule.Socket>();
  const server: Server = createServer((...[, response]) => {
    count += 1;
    setTimeout(() => {
      response.writeHead(200, {
        "Content-Type": "text/javascript; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      });
      response.end(LIBRARY_MODULE);
    }, delayMs);
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolveListen) => {
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const port = portOf(server);
  return {
    url: `http://127.0.0.1:${String(port)}/my-lib.js`,
    requests: () => count,
    close: () =>
      new Promise<void>((resolveClose) => {
        for (const socket of sockets) {
          socket.destroy();
        }
        server.close(() => {
          resolveClose();
        });
      }),
  };
};

/** Git のコマンドを `cwd` で実行し、標準出力の前後の空白を除いて返却する（コミットの作者と署名はテスト用に固定する） */
export const git = async ({
  cwd,
  args,
}: {
  cwd: string;
  args: string[];
}): Promise<string> => {
  const { stdout } = await promisify(execFile)(
    "git",
    [
      "-c",
      "user.name=mdmark-test",
      "-c",
      "user.email=mdmark-test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd },
  );
  return stdout.trim();
};

/** VS Code の Git 拡張の API のうち、テストが使用するもの */
type GitApi = {
  toGitUri: (...args: [uri: vscode.Uri, ref: string]) => vscode.Uri;
  openRepository: (root: vscode.Uri) => Promise<unknown>;
};

/** VS Code の Git 拡張を動かして、API を返却する */
export const gitApi = async (): Promise<GitApi> => {
  const extension = vscode.extensions.getExtension<{
    getAPI: (version: 1) => GitApi;
  }>("vscode.git");
  assert.ok(extension, "Git 拡張が見つからない");
  const exports = await extension.activate();
  return exports.getAPI(1);
};

/** `createRepo` が作り、VS Code に開かせたリポジトリのフォルダ */
const openedRepos: string[] = [];

/** `createRepo` が開かせたリポジトリを VS Code の Git 拡張に閉じさせる。フォルダを削除した後も Git 拡張が `git` を発生させ続けないよう、後始末でフォルダを削除する前に呼ぶ */
export const closeRepositories = async (): Promise<void> => {
  for (const dir of openedRepos.splice(0)) {
    await vscode.commands.executeCommand("git.close", vscode.Uri.file(dir));
  }
};

/** ワークスペースの下に Git のリポジトリを作り、`files` を最初のコミットにして VS Code に開かせる。リポジトリのフォルダの絶対パスを返却する（後始末で削除する） */
export const createRepo = async ({
  name,
  files,
}: {
  name: string;
  files: Record<string, string>;
}): Promise<string> => {
  for (const [file, content] of Object.entries(files)) {
    await writeFixture({ relative: join(name, file), content });
  }
  trackFile(name);
  const dir = join(workspaceDir(), name);
  await git({ cwd: dir, args: ["init", "-q", "-b", "main"] });
  await git({ cwd: dir, args: ["add", "-A"] });
  await git({ cwd: dir, args: ["commit", "-q", "-m", "最初のコミット"] });
  await (await gitApi()).openRepository(vscode.Uri.file(dir));
  openedRepos.push(dir);
  return dir;
};

/** リポジトリの変更を全てコミットし、コミットの ID を返却する */
export const commitAll = async ({
  dir,
  message,
}: {
  dir: string;
  message: string;
}): Promise<string> => {
  await git({ cwd: dir, args: ["add", "-A"] });
  await git({ cwd: dir, args: ["commit", "-q", "-m", message] });
  return git({ cwd: dir, args: ["rev-parse", "HEAD"] });
};

/** `file` の `ref` の内容を指す Git の URI（`HEAD` やコミットの ID） */
export const gitUri = async ({
  file,
  ref,
}: {
  file: vscode.Uri;
  ref: string;
}): Promise<vscode.Uri> => {
  return (await gitApi()).toGitUri(file, ref);
};

/** 2 つの URI の差分ビューを左の列に開き、左の列のアクティブなタブが差分ビューになるまで待つ */
export const openDiffView = async ({
  original,
  modified,
}: {
  original: vscode.Uri;
  modified: vscode.Uri;
}): Promise<void> => {
  await vscode.commands.executeCommand(
    "vscode.diff",
    original,
    modified,
    "差分",
    // プレビューの Webview が遅れてフォーカスを取り直すと、列を指定しない差分ビューはプレビューの列に開いてパネルを背面に回す
    { viewColumn: vscode.ViewColumn.One },
  );
  await waitFor({
    condition: () =>
      vscode.window.tabGroups.all.find(
        (group) => group.viewColumn === vscode.ViewColumn.One,
      )?.activeTab?.input instanceof vscode.TabInputTextDiff,
    options: { message: "差分ビューが開かない" },
  });
};

/** 変更後の側のエディタ */
export const modifiedEditor = (uri: vscode.Uri): vscode.TextEditor => {
  const editor = vscode.window.visibleTextEditors.find(
    (candidate) => candidate.document.uri.toString() === uri.toString(),
  );
  assert.ok(editor, "変更後の側のエディタが見えていない");
  return editor;
};

/** 拡張機能のまとめ先。子プロセスを発生させた呼び出しの出典を見分けるのに使用する */
const EXTENSION_BUNDLE = join(REPO_ROOT, "vscode", "dist", "extension.cjs");

/** `child_process` の起動の関数を包み、この拡張機能（mdmark）のまとめ先から呼ばれた回数を数える。止めると元に戻す */
export const watchChildProcesses = (): {
  fromExtension: () => number;
  stop: () => void;
} => {
  const childProcess: Record<string, (...args: unknown[]) => unknown> =
    unchecked(createRequire(import.meta.url)("node:child_process"));
  const names = [
    "spawn",
    "exec",
    "execFile",
    "fork",
    "spawnSync",
    "execSync",
    "execFileSync",
  ];
  const originals = new Map<string, (...args: unknown[]) => unknown>();
  let count = 0;
  for (const name of names) {
    const original = childProcess[name];
    if (original === undefined) {
      continue;
    }
    originals.set(name, original);
    childProcess[name] = function (...args: unknown[]) {
      if ((new Error().stack ?? "").includes(EXTENSION_BUNDLE)) {
        count += 1;
      }
      return original.apply(this, args);
    };
  }
  return {
    fromExtension: () => count,
    stop: () => {
      for (const [name, original] of originals) {
        childProcess[name] = original;
      }
    },
  };
};

/** `wrap` のマーカーの無い長い 1 行の `ts` のコードブロックと、大きさを記載しない動画を持つ Markdown */
export const CODE_WRAP_MEDIA_MARKDOWN = [
  "# 折り返しと動画",
  "",
  "```ts",
  `const message = "${"パネルの幅より長い行".repeat(40)}";`,
  "```",
  "",
  "![動画](clip.mp4)",
  "",
].join("\n");

/** 設定の `code` と `media` を記載した `mdmark.config.yaml` */
export const CODE_WRAP_MEDIA_CONFIG =
  'code:\n  wrap: true\nmedia:\n  width: "50%"\n  max-height: "40%"\n';
