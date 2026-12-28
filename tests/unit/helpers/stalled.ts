import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { onTestFinished, vi } from "vitest";
import { errorCodeOf } from "../../../src/shared/narrow.logic.ts";
import { portOf } from "../../checked.ts";

/** `SIGTERM` を無視して動き続ける処理（Node のスクリプトの本文） */
export const STUBBORN_CODE =
  'process.on("SIGTERM", () => {});\nsetInterval(() => {}, 1000);\n';

/** テストの終わりに削除する一時フォルダを作る */
const createDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "mdmark-stalled-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

/** 接続を受け付けて応答を終えないサーバーを起動し、URL と、受けた接続が全て閉じるのを待つ関数を返却する。`partial` を指定すると、ヘッダーと本文の先頭のみを返却する */
export const startStalledServer = async ({
  partial,
}: {
  partial?: string;
} = {}): Promise<{ url: string; waitClosed: () => Promise<void> }> => {
  let opened = 0;
  let closed = 0;
  const server = createServer((...[, response]) => {
    if (partial !== undefined) {
      response.writeHead(200, { "Access-Control-Allow-Origin": "*" });
      response.write(partial);
    }
  });
  server.on("connection", (socket) => {
    opened += 1;
    socket.once("close", () => {
      closed += 1;
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });
  return {
    url: `http://127.0.0.1:${String(portOf(server))}/`,
    waitClosed: () =>
      vi.waitFor(() => {
        if (opened === 0 || closed < opened) {
          throw new Error(
            `接続が閉じていない: ${String(closed)} / ${String(opened)}`,
          );
        }
      }),
  };
};

/** プロセスが残っているか */
const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (errorCodeOf(error) === "ESRCH") {
      return false;
    }
    throw error;
  }
};

/** 動き続けるコマンドの代役。自分のプロセスの ID をファイルに記載する */
export type StubbornCommand = {
  /** 実行できるファイル */
  file: string;
  /** 起動したことと、起動した全てのプロセスが残っていないことを確認する */
  waitGone: () => Promise<void>;
};

/** `SIGTERM` を無視して動き続けるコマンドの代役を配置する。`path` を省くと一時フォルダに配置する */
export const placeStubbornCommand = async ({
  path,
}: {
  path?: string;
} = {}): Promise<StubbornCommand> => {
  const dir = await createDir();
  const file = path ?? join(dir, "stubborn.mjs");
  const pidFile = join(dir, "pids");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(
    file,
    `#!${process.execPath}\nprocess.getBuiltinModule("node:fs").appendFileSync(${JSON.stringify(pidFile)}, process.pid + "\\n");\n${STUBBORN_CODE}`,
  );
  await chmod(file, 0o755);
  const readPids = async (): Promise<number[]> =>
    (await readFile(pidFile, "utf8")).trim().split("\n").map(Number);
  onTestFinished(async () => {
    // 強制終了されなかったプロセスを残さない
    for (const pid of await readPids().catch(() => [])) {
      if (isAlive(pid)) {
        process.kill(pid, "SIGKILL");
      }
    }
  });
  return {
    file,
    waitGone: () =>
      vi.waitFor(async () => {
        const alive = (await readPids()).filter(isAlive);
        if (alive.length > 0) {
          throw new Error(`プロセスが残っている: ${alive.join(", ")}`);
        }
      }),
  };
};

/** `PATH` の先頭に、動き続ける `git` の代役を配置する。テストの終わりに元の `PATH` へ戻す */
export const useStubbornGit = async (): Promise<StubbornCommand> => {
  const dir = await createDir();
  const command = await placeStubbornCommand({ path: join(dir, "git") });
  vi.stubEnv("PATH", `${dir}${delimiter}${process.env["PATH"] ?? ""}`);
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  return command;
};
