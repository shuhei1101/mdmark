import { type ChildProcess, spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";
import type { TestProject } from "vitest/node";
import { WAIT_TIMEOUT_MS } from "../timeouts.ts";

declare module "vitest" {
  interface ProvidedContext {
    /** 部品のストーリーを配る Storybook の開発サーバーの URL */
    storybookUrl: string;
    /** 各ファイルが接続する、プロジェクトで 1 つ起動した Chromium の WebSocket の URL */
    browserWsEndpoint: string;
  }
}

// リポジトリの直下
const REPO_ROOT = resolve(import.meta.dirname, "../..");
// 待受の host
const HOST = "127.0.0.1";
// Storybook が応答するまで待つ上限（ミリ秒）と、確認する間隔
const READY_TIMEOUT_MS = 180_000;
const POLL_INTERVAL_MS = 1_000;
// 起動する試行の上限
const START_ATTEMPTS = 3;
/** 共有の Chromium への接続を待つ上限（ミリ秒。ハングの検知だけが役目のため、外側の beforeAll の上限 120 秒の内側に収め、残りを余裕にする） */
export const CONNECT_TIMEOUT_MS = 30_000;
/** Chromium の起動を待つ上限（ミリ秒。ハングの検知だけが役目のため、接続と同じ値にする） */
export const LAUNCH_TIMEOUT_MS = 30_000;
/** 全てのストーリーの温めの合計の上限（ミリ秒）。起動の直後の読み込みの実測 56 秒の 10 倍（560 秒）を、起動と接続を含めて 10 分に収めた値。ページを開く待ちと描画の待ちは、それぞれ残り時間を上限にする */
export const WARM_UP_TIMEOUT_MS = 480_000;
/** 温めに開くストーリー（React の部品と、部品の HTML の描画のインターフェースの両方を経由する） */
export const WARM_UP_STORIES = [
  "vscode-previewstatus--offline",
  "parts-notice--block",
];
/** browser-server.ts が温めを終えて標準出力へ出す、接続先の行の先頭 */
export const BROWSER_READY_PREFIX = "browser-ws-endpoint:";
// browser-server.ts が接続先を出すまで待つ上限（ミリ秒）。起動・接続・温めの上限の合計 540 秒に、60 秒の余裕を加えた値
const BROWSER_READY_TIMEOUT_MS = 600_000;

/** 空いているポートを、互いに違うものとして count 個返す */
const findFreePorts = async (count: number): Promise<number[]> => {
  const servers = Array.from({ length: count }, () => createServer());
  // 全て待ち受けてから閉じ、同じポートを返却しない
  await Promise.all(
    servers.map(
      (server) => new Promise<void>((done) => server.listen(0, HOST, done)),
    ),
  );
  const ports = servers.map((server) => {
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("空いているポートを取れなかった");
    }
    return address.port;
  });
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((done) =>
          server.close(() => {
            done();
          }),
        ),
    ),
  );
  return ports;
};

/** 子プロセスを自分のプロセスグループで発生させ、出力を集める */
const start = ({
  command,
  args,
  env,
}: {
  command: string;
  args: string[];
  env: Record<string, string>;
}): { child: ChildProcess; output: () => string } => {
  const chunks: string[] = [];
  const child = spawn(command, args, {
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (data) => chunks.push(String(data)));
  child.stderr.on("data", (data) => chunks.push(String(data)));
  return { child, output: () => chunks.join("") };
};

/** 子プロセスをプロセスグループごと止める */
const stop = (child: ChildProcess): void => {
  if (child.pid !== undefined && child.exitCode === null) {
    process.kill(-child.pid);
  }
};

/** Storybook の索引が 200 を返却するまで待つ。子プロセスが先に終わったら出力を添えて失敗する */
const waitUntilReady = async ({
  url,
  storybook,
}: {
  url: string;
  storybook: { child: ChildProcess; output: () => string };
}): Promise<void> => {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (storybook.child.exitCode !== null) {
      throw new Error(`Storybook が終了した:\n${storybook.output()}`);
    }
    // 照会 1 回は、残り時間を超えない
    const ready = await fetch(`${url}/index.json`, {
      signal: AbortSignal.timeout(
        Math.max(1, Math.min(WAIT_TIMEOUT_MS, deadline - Date.now())),
      ),
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) {
      return;
    }
    await new Promise((done) => setTimeout(done, POLL_INTERVAL_MS));
  }
  throw new Error(
    `Storybook が ${String(READY_TIMEOUT_MS / 1000)} 秒以内に起動しない（tests/integration/storybook-setup.ts の READY_TIMEOUT_MS）:\n${storybook.output()}`,
  );
};

/** 部品の描画のインターフェースと Storybook を空きポートで起動し、立った Storybook の URL と止める関数を返却する */
const startOnce = async (): Promise<{ url: string; stopAll: () => void }> => {
  const [renderPort, storybookPort] = await findFreePorts(2);
  const url = `http://${HOST}:${String(storybookPort)}`;
  const render = start({
    command: process.execPath,
    args: ["scripts/storybook-render.ts"],
    env: {
      RENDER_PORT: String(renderPort),
    },
  });
  const storybook = start({
    command: "npx",
    args: [
      "storybook",
      "dev",
      "--ci",
      "--no-open",
      "--host",
      HOST,
      "--exact-port",
      "-p",
      String(storybookPort),
    ],
    env: { RENDER_ORIGIN: `http://${HOST}:${String(renderPort)}` },
  });
  const stopAll = () => {
    stop(storybook.child);
    stop(render.child);
  };
  try {
    await waitUntilReady({ url, storybook });
  } catch (error) {
    stopAll();
    throw error;
  }
  return { url, stopAll };
};

/** 部品の描画のインターフェースと Storybook の開発サーバーを起動し、閲覧 URL と止める関数を返却する */
const startStorybook = async (): Promise<{
  url: string;
  stopAll: () => void;
}> => {
  // 起動に時間がかかる間に他のプロセスがポートを取ることがあるため、立たなければポートをもう一度選ぶ
  for (let attempt = 1; ; attempt++) {
    try {
      return await startOnce();
    } catch (error) {
      if (attempt >= START_ATTEMPTS) {
        throw error;
      }
    }
  }
};

/** Chromium を 1 つ起動して温める子プロセスを起動し、接続先と止める関数を返却する。子プロセスが先に終わったら出力を添えて失敗する */
const startBrowserServer = async (
  storybookUrl: string,
): Promise<{ wsEndpoint: string; stop: () => void }> => {
  // Vitest が読み込んだ globalSetup の中で Playwright を呼ぶと、Playwright が取るスタックトレースを vite の module runner が読めずに失敗するため、別のプロセスで起動する
  const server = start({
    command: process.execPath,
    args: ["tests/integration/browser-server.ts", storybookUrl],
    env: {},
  });
  const deadline = Date.now() + BROWSER_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const line = server
      .output()
      .split("\n")
      .find((text) => text.startsWith(BROWSER_READY_PREFIX));
    if (line !== undefined) {
      return {
        wsEndpoint: line.slice(BROWSER_READY_PREFIX.length),
        stop: () => {
          stop(server.child);
        },
      };
    }
    if (server.child.exitCode !== null) {
      throw new Error(`Chromium の起動が終了した:\n${server.output()}`);
    }
    await new Promise((done) => setTimeout(done, POLL_INTERVAL_MS));
  }
  stop(server.child);
  throw new Error(
    `Chromium の準備が ${String(BROWSER_READY_TIMEOUT_MS / 1000)} 秒以内に終わらない（tests/integration/storybook-setup.ts の BROWSER_READY_TIMEOUT_MS）:\n${server.output()}`,
  );
};

/** Storybook と、各ファイルが接続する Chromium を 1 つ起動して温め、閲覧 URL と接続先をテストへ指定する */
export const setup = async (project: TestProject) => {
  const { url, stopAll } = await startStorybook();
  const browser = await startBrowserServer(url).catch((error: unknown) => {
    stopAll();
    throw error;
  });
  project.provide("storybookUrl", url);
  project.provide("browserWsEndpoint", browser.wsEndpoint);
  return () => {
    browser.stop();
    stopAll();
  };
};
