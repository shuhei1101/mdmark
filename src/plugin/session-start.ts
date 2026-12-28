import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CliError } from "../cli/errors.ts";
import { isPortListening, readPort } from "./port.ts";
import { loadPrompt, PromptError, renderPrompt } from "./prompt.ts";
import {
  DEFAULT_SERVE_TIMEOUTS,
  readServeTimeouts,
  readYamlFile,
  resolveSetupPaths,
} from "./setup/paths.ts";

/** 常駐サーバーが待ち受けていないときの文のプロンプト（変数 `port`） */
export const PROMPT_NOT_LISTENING = "hooks/session-start-not-listening";

/** `MDMARK_PORT` が使用できない値のときの文のプロンプト（変数 `value`） */
export const PROMPT_PORT_INVALID = "hooks/session-start-port-invalid";

/** `additionalContext` を JSON の 1 行で標準出力に書き込む */
const writeContext = ({
  stdout,
  context,
}: {
  stdout: (line: string) => void;
  context: string;
}): void => {
  stdout(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: context,
      },
    }),
  );
};

/** プロンプトを描いた文を `additionalContext` に書き込む。プロンプトファイルを読み込めない・描けないときは何も書き込まない */
const writePrompt = async ({
  root,
  id,
  vars,
  stdout,
}: {
  root: string;
  id: string;
  vars: Record<string, unknown>;
  stdout: (line: string) => void;
}): Promise<void> => {
  let context: string;
  try {
    const prompt = await loadPrompt({ root, id });
    context = renderPrompt({ prompt, vars });
  } catch (error) {
    if (error instanceof PromptError) return;
    throw error;
  }
  writeContext({ stdout, context });
};

/** ポートへの接続 1 回の上限の秒数を、端末の設定から読み込む。端末の設定を読み込めない場合は既定を返却する（誤りは `/mdmark:global-setup` が通知する） */
const readConnectSec = async (env: NodeJS.ProcessEnv): Promise<number> => {
  try {
    const settings = await readYamlFile({
      path: resolveSetupPaths(env).settingsPath,
      readFile: (path) => readFile(path, "utf8"),
    });
    return readServeTimeouts(settings?.raw).connectSec;
  } catch {
    return DEFAULT_SERVE_TIMEOUTS.connectSec;
  }
};

/** ポートが待ち受けていなければ、そのことと `/mdmark:global-setup` で起動できることを 1 行で標準出力に書き込む。どの場合も 0 を返却する */
export const runSessionStart = async ({
  root,
  stdout,
  env,
}: {
  env: NodeJS.ProcessEnv;
  stdout: (line: string) => void;
  /** プラグインのルート */
  root: string;
}): Promise<0> => {
  let port: number;
  try {
    port = readPort({ env });
  } catch (error) {
    if (error instanceof CliError) {
      await writePrompt({
        root,
        id: PROMPT_PORT_INVALID,
        vars: { value: env["MDMARK_PORT"] ?? "" },
        stdout,
      });
      return 0;
    }
    throw error;
  }
  const connectSec = await readConnectSec(env);
  if (await isPortListening({ port, timeoutMs: connectSec * 1000 })) {
    return 0;
  }
  await writePrompt({ root, id: PROMPT_NOT_LISTENING, vars: { port }, stdout });
  return 0;
};

// まとめた `plugin/scripts/session-start.js` を入口として実行されたときだけ実行する
if (import.meta.main) {
  process.exitCode = await runSessionStart({
    env: process.env,
    stdout: (line) => {
      console.log(line);
    },
    root: dirname(dirname(fileURLToPath(import.meta.url))),
  });
}
