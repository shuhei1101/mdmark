import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isRecord } from "../shared/narrow.logic.ts";
import { TimeoutError, type TimeoutLimit } from "../shared/timeout.logic.ts";

const execFileAsync = promisify(execFile);

/** シェルを経由せずにコマンドを実行し、標準出力を返却する。上限を超えたら強制終了して `TimeoutError`、それ以外の失敗は `execFile` の誤り（`code`・`stderr` を持つ）で reject する */
export const execFileWithin = async ({
  file,
  args,
  cwd,
  limit,
}: {
  file: string;
  args: string[];
  cwd: string;
  limit: TimeoutLimit;
}): Promise<{ stdout: string }> => {
  try {
    const { stdout } = await execFileAsync(file, args, {
      cwd,
      timeout: limit.sec * 1000,
      // SIGTERM を受け止めて終わらないコマンドも終了させる
      killSignal: "SIGKILL",
      maxBuffer: Number.POSITIVE_INFINITY,
    });
    return { stdout };
  } catch (error) {
    throw isRecord(error) && error["killed"] === true
      ? new TimeoutError({ limit, event: "終わりません" })
      : error;
  }
};
