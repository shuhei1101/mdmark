import { spawn } from "node:child_process";
import {
  type TimeoutLimit,
  timeoutMessage,
} from "../src/shared/timeout.logic.ts";

/** ビルド・検査・公開のスクリプトが実行するコマンド 1 つの完了を待つ上限。長い処理の下限値で、ハングの検知のみに使用する */
export const SCRIPT_COMMAND_LIMIT: TimeoutLimit = {
  sec: 600,
  key: "scripts/spawn.ts の SCRIPT_COMMAND_LIMIT",
};

/** 入出力を引き継いで子プロセスを起動し、終了コードを返却する。上限を超えたら強制終了し、時間切れの文を標準エラーに出して 1 を返却する */
export const runInherited = ({
  command,
  args,
  cwd = process.cwd(),
  limit = SCRIPT_COMMAND_LIMIT,
}: {
  command: string;
  args: string[];
  cwd?: string;
  limit?: TimeoutLimit;
}): Promise<number> =>
  new Promise((...[resolve, reject]) => {
    const child = spawn(command, args, { cwd, stdio: "inherit" });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, limit.sec * 1000);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        console.error(
          `${command}: ${timeoutMessage({ limit, event: "終わりません" })}`,
        );
        resolve(1);
        return;
      }
      resolve(code ?? 1);
    });
  });
