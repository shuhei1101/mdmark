import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import configSchema from "../../../schemas/mdmark.config.schema.json" with {
  type: "json",
};
import settingsSchema from "../../../schemas/mdmark.settings.schema.json" with {
  type: "json",
};
import { CliError } from "../../cli/errors.ts";
import { localVersionOf } from "../../cli/versions.ts";
import { type JsonSchema, listConfigKeys } from "./keys.ts";
import {
  DEFAULT_SERVE_TIMEOUTS,
  readServeTimeouts,
  readYamlFile,
  resolveSetupPaths,
  SetupError,
} from "./paths.ts";
import { type RunCommand, startServer } from "./server.ts";
import { readTerminalStatus } from "./status.ts";
import { writeConfig, writeSettings } from "./write.ts";

/** ビルドが埋める mdmark のバージョン */
declare const __MDMARK_VERSION__: string;

/** setup.js の終了コード */
export const SETUP_EXIT = {
  ok: 0,
  failed: 1,
  launcherMissing: 2,
  timedOut: 3,
} as const;

/** 知らないサブコマンドのときの使用方法 */
const USAGE =
  "使用方法: setup.js status | keys --target settings|config [--dir {文書のフォルダ}] | write-settings [--set {キー}={値}]... | start-server [--launcher systemd|tmux] | write-config --dir {文書のフォルダ} [--set {キー}={値}]...";

/** `$ref` のファイル名から、まとめた Schema を返却する */
const SCHEMAS: Record<string, JsonSchema> = {
  "mdmark.config.schema.json": configSchema satisfies JsonSchema,
  "mdmark.settings.schema.json": settingsSchema satisfies JsonSchema,
};

/** `$ref` をまとめた Schema に解決する */
const resolveRef = (ref: string): JsonSchema => {
  const schema = SCHEMAS[ref];
  if (schema === undefined) {
    throw new SetupError({ message: `Schema ${ref} を読み込めません。` });
  }
  return schema;
};

/** `keys` のサブコマンド: 端末の設定か文書のフォルダの設定のキーの一覧を返却する */
const listKeys = async ({
  env,
  target,
  dir,
}: {
  env: NodeJS.ProcessEnv;
  target: string | undefined;
  dir: string | undefined;
}): Promise<{ keys: ReturnType<typeof listConfigKeys> }> => {
  const read = (path: string) =>
    readYamlFile({ path, readFile: (file) => readFile(file, "utf8") });
  const settings = (await read(resolveSetupPaths(env).settingsPath))?.raw ?? {};
  if (target === "settings") {
    return {
      keys: listConfigKeys({
        target: "settings",
        schema: resolveRef("mdmark.settings.schema.json"),
        resolveRef,
        current: settings,
      }),
    };
  }
  if (target === "config" && dir) {
    const current = (await read(join(dir, "mdmark.config.yaml")))?.raw ?? {};
    return {
      keys: listConfigKeys({
        target: "config",
        schema: resolveRef("mdmark.config.schema.json"),
        resolveRef,
        current,
        inherited: settings,
      }),
    };
  }
  throw new SetupError({
    message:
      "keys は --target settings か、--target config と --dir {文書のフォルダ} で呼んでください。",
  });
};

/** `start-server` の `--launcher` が `systemd`・`tmux`・省略のどれかかを確認する */
const checkLauncher = (
  launcher: string | undefined,
): "systemd" | "tmux" | undefined => {
  if (launcher === undefined || launcher === "systemd" || launcher === "tmux") {
    return launcher;
  }
  throw new SetupError({
    message: `start-server の --launcher には systemd か tmux を指定してください（${launcher}）。${USAGE}`,
  });
};

/** サブコマンドを実行し、結果の値を返却する */
const runCommand = async ({
  argv,
  env,
  pluginRoot,
  version,
  run,
}: {
  argv: string[];
  env: NodeJS.ProcessEnv;
  pluginRoot: string;
  version: string;
  run: RunCommand;
}): Promise<unknown> => {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      target: { type: "string" },
      dir: { type: "string" },
      set: { type: "string", multiple: true },
      launcher: { type: "string" },
    },
    allowPositionals: true,
  });
  const base = {
    env,
    pluginRoot,
    version,
  };
  const sets = values.set ?? [];
  switch (positionals[0]) {
    case "status":
      return await readTerminalStatus({ ...base, run });
    case "keys":
      return await listKeys({
        env,
        target: values.target,
        dir: values.dir,
      });
    case "write-settings":
      return await writeSettings({ ...base, sets });
    case "start-server":
      return await startServer({
        ...base,
        launcher: checkLauncher(values.launcher),
        run,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        writeFile: ({ path, data }) => writeFile(path, data, "utf8"),
      });
    case "write-config":
      if (!values.dir) {
        throw new SetupError({
          message:
            "write-config は --dir {文書のフォルダ} を付けて呼んでください。",
        });
      }
      return await writeConfig({ ...base, dir: values.dir, sets });
    case undefined:
      throw new SetupError({ message: USAGE });
    default:
      throw new SetupError({ message: USAGE });
  }
};

/** サブコマンドを振り分け、結果の JSON を標準出力に 1 行書き、終了コードを返却する */
export const runSetup = async ({
  stdout,
  stderr,
  argv,
  env,
  pluginRoot,
  version,
  run,
}: {
  argv: string[];
  env: NodeJS.ProcessEnv;
  pluginRoot: string;
  version: string;
  run: RunCommand;
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}): Promise<0 | 1 | 2 | 3> => {
  try {
    stdout(
      JSON.stringify(await runCommand({ argv, env, pluginRoot, version, run })),
    );
    return SETUP_EXIT.ok;
  } catch (error) {
    if (error instanceof SetupError) {
      stderr(error.message);
      return error.exitCode;
    }
    if (error instanceof CliError) {
      stderr(error.message);
      return SETUP_EXIT.failed;
    }
    throw error;
  }
};

/** 外部のコマンドを実行し、終了コードと標準出力を返却する関数を作る。`commandSec` と、呼ぶ側が指定した `timeoutMs` の短い方を超えたコマンドは強制終了する。見つからないコマンドと強制終了したコマンドは 127 */
export const createRunExternal =
  ({ commandSec }: { commandSec: number }): RunCommand =>
  ({ command, args, timeoutMs }) =>
    new Promise((resolve) => {
      const timeout = Math.max(
        1,
        Math.min(commandSec * 1000, timeoutMs ?? Number.POSITIVE_INFINITY),
      );
      execFile(
        command,
        args,
        // SIGTERM を受け止めて終わらないコマンドも終了させる
        { timeout, killSignal: "SIGKILL" },
        (...[error, stdout]) => {
          if (error === null) {
            resolve({ code: 0, stdout });
            return;
          }
          resolve({
            code: typeof error.code === "number" ? error.code : 127,
            stdout,
          });
        },
      );
    });

/** 外部のコマンドの実行 1 回の上限の秒数を、端末の設定から読み込む。端末の設定を読み込めない場合は既定を返却する（読み込めない理由はサブコマンドが出す） */
const readCommandSec = async (env: NodeJS.ProcessEnv): Promise<number> => {
  try {
    const settings = await readYamlFile({
      path: resolveSetupPaths(env).settingsPath,
      readFile: (path) => readFile(path, "utf8"),
    });
    return readServeTimeouts(settings?.raw).commandSec;
  } catch {
    return DEFAULT_SERVE_TIMEOUTS.commandSec;
  }
};

// まとめた `plugin/bin/setup.js` を入口として実行されたときだけ実行する
if (import.meta.main) {
  process.exitCode = await runSetup({
    argv: process.argv.slice(2),
    env: process.env,
    pluginRoot: join(import.meta.dirname, ".."),
    version: localVersionOf(__MDMARK_VERSION__),
    run: createRunExternal({ commandSec: await readCommandSec(process.env) }),
    stdout: (line) => {
      console.log(line);
    },
    stderr: (line) => {
      console.error(line);
    },
  });
}
