import { accessSync, constants } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { errorCodeOf } from "../../shared/narrow.logic.ts";
import {
  type TimeoutLimit,
  timeoutMessage,
  withTimeout,
} from "../../shared/timeout.logic.ts";
import { isPortListening, probePort } from "../port.ts";
import {
  type Launcher,
  type LauncherSetting,
  readLauncherSetting,
  readServeTimeouts,
  readSessionName,
  readUnitName,
  readYamlFile,
  resolveSetupPaths,
  resolveUnitPath,
  type ServeTimeouts,
  SetupError,
  type SetupPaths,
} from "./paths.ts";
import { hasSession, hasTmux } from "./status.ts";
import {
  buildUnitFile,
  buildUnitPathEnv,
  hasSystemd,
  hasUnitExited,
  readUnitState,
} from "./systemd.ts";

/** コマンドと引数を受け、終了コードと標準出力を返却する */
export type RunCommand = (args: {
  command: string;
  args: string[];
  /** この実行の上限のミリ秒（外側の待ちの残り時間）。省くと、関数を作る際に指定した上限のみを使用する */
  timeoutMs?: number;
}) => Promise<{ code: number; stdout: string }>;

/** ファイルを書き込む */
export type WriteTextFile = (args: {
  path: string;
  data: string;
}) => Promise<void>;

/** 待つ */
export type Sleep = (ms: number) => Promise<void>;

/** 待ち受けを確認する間隔（ミリ秒） */
export const POLL_INTERVAL_MS = 1000;

/** 失敗したときに添えるログの末尾の行数 */
const LOG_TAIL_LINES = 20;

/** `start-server` で行った変更 */
export type StartChange =
  | "unit_written"
  | "unit_disabled"
  | "tmux_session_closed";

/** `start-server` の結果 */
export type StartResult = {
  result: "started" | "already_running" | "restarted";
  launcher: Launcher;
  changes: StartChange[];
  unit: string | null;
  session: string | null;
  url: string;
  tools: string[];
  log: string;
  stop: string;
};

/** 使用する起動の方法と、起動しないほうの方法で動いている常駐サーバーを止めるか */
export type LauncherChoice = { launcher: Launcher; migrate: boolean };

/** 起動の結果のうち、起動の方法ごとの処理が決める部分 */
type LaunchOutcome = {
  result: StartResult["result"];
  changes: StartChange[];
  launcher: Launcher;
};

/** 一重引用符で囲み、中の一重引用符を `'\''` にする */
const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

/** `tmux new-session` の引数を作る。環境変数は `-e` で指定し、コマンドは `sh -c` の引数にする */
export const buildTmuxArgs = ({
  session,
  port,
  settingsPath,
  stateDir,
  command,
  logPath,
}: {
  session: string;
  port: number;
  settingsPath: string;
  stateDir: string;
  logPath: string;
  command: string;
}): string[] => [
  "new-session",
  "-d",
  "-s",
  session,
  "-e",
  `MDMARK_PORT=${String(port)}`,
  "-e",
  `MDMARK_CONFIG=${settingsPath}`,
  "-e",
  `MDMARK_STATE_DIR=${stateDir}`,
  "-e",
  "MDMARK_LAUNCHER=tmux",
  "sh",
  "-c",
  `${command} 2>&1 | tee -a ${quote(logPath)}`,
];

/** 常駐サーバーへ `initialize` と `tools/list` を送信し、ツールの名前を返却する。接続から応答までが `limit` を超えたら `TimeoutError` で打ち切る */
export const listToolNames = async ({
  port,
  limit,
}: {
  port: number;
  limit: TimeoutLimit;
}): Promise<string[]> => {
  const client = new Client({ name: "mdmark-setup", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://127.0.0.1:${String(port)}/mcp`),
  );
  try {
    return await withTimeout({
      run: async () => {
        await client.connect(transport);
        const { tools } = await client.listTools();
        return tools.map((tool) => tool.name);
      },
      limit,
    });
  } finally {
    await client.close();
  }
};

/** ログの末尾を読み込む。無ければ空 */
const readLogTail = async (path: string): Promise<string> => {
  try {
    return (await readFile(path, "utf8"))
      .trimEnd()
      .split("\n")
      .slice(-LOG_TAIL_LINES)
      .join("\n");
  } catch (error) {
    if (errorCodeOf(error) === "ENOENT") {
      return "";
    }
    throw error;
  }
};

/** unit の journal の末尾を読み込む */
const readJournalTail = async ({
  run,
  unit,
}: {
  run: RunCommand;
  unit: string;
}): Promise<string> =>
  (
    await run({
      command: "journalctl",
      args: [
        "--user",
        "-u",
        unit,
        "-n",
        String(LOG_TAIL_LINES),
        "--no-pager",
        "-o",
        "cat",
      ],
    })
  ).stdout.trimEnd();

/** 今の unit のファイルを読み込む。無ければ `undefined` */
const readUnitFile = async (path: string): Promise<string | undefined> => {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (errorCodeOf(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
};

/** ファイルが実行できるか */
const isExecutable = (file: string): boolean => {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

/** 待ち受けを待つ上限を決める。`MDMARK_START_TIMEOUT_SEC` を端末の設定より優先する */
export const resolveStartLimit = ({
  env,
  timeouts,
}: {
  env: NodeJS.ProcessEnv;
  timeouts: ServeTimeouts;
}): TimeoutLimit => {
  const value = env["MDMARK_START_TIMEOUT_SEC"];
  if (value === undefined || value === "") {
    return {
      sec: timeouts.startSec,
      key: "端末の設定 serve.timeouts.startSec",
    };
  }
  if (!/^\d+$/.test(value)) {
    throw new SetupError({
      message: `MDMARK_START_TIMEOUT_SEC の値 ${value} は 0 以上の整数で記載してください。`,
    });
  }
  return { sec: Number(value), key: "環境変数 MDMARK_START_TIMEOUT_SEC" };
};

/** ポートが使用されているときの誤り */
const portInUse = ({
  port,
  detail,
}: {
  port: number;
  detail: string;
}): SetupError =>
  new SetupError({
    message: `ポート ${String(port)} で ${detail}。ほかのプロセスが使用しているときは、~/.claude/settings.json の env の MDMARK_PORT を空いたポートに変え、セッションをもう一度開いて /mdmark:global-setup をもう一度呼んでください。`,
  });

/** 引数・端末の設定・使用できる方法から、使用する起動の方法と移し替えをするかを決める */
export const resolveLauncher = ({
  setting,
  systemdAvailable,
  argument,
  tmuxAvailable,
  port,
  command,
}: {
  argument: Launcher | undefined;
  setting: LauncherSetting;
  systemdAvailable: boolean;
  tmuxAvailable: boolean;
  command: string;
  port: number;
}): LauncherChoice => {
  const fromSetting =
    setting === "auto" ? (systemdAvailable ? "systemd" : "tmux") : setting;
  const launcher = argument ?? fromSetting;
  const usable = launcher === "systemd" ? systemdAvailable : tmuxAvailable;
  if (!usable) {
    const missing =
      argument === undefined && setting === "auto"
        ? "systemd --user も tmux も使えません"
        : launcher === "systemd"
          ? "systemd --user が使えません"
          : "tmux が見つかりません";
    throw new SetupError({
      message: `${missing}。端末を開いたまま次のコマンドで常駐サーバーを動かしてください: MDMARK_PORT=${String(port)} ${command}`,
      exitCode: 2,
    });
  }
  return { launcher, migrate: argument === undefined };
};

/** `POLL_INTERVAL_MS` ごとに、終わったか・待ち受けたか・上限を超えたかを確認する。内側の確認の上限は、残り時間を超えない */
export const waitForListening = async ({
  timeoutSec,
  connectSec,
  hasExited,
  port,
  sleep,
}: {
  port: number;
  timeoutSec: number;
  /** 接続 1 回の上限の秒数 */
  connectSec: number;
  /** 残り時間（ミリ秒）を受けて、終わったかを返却する */
  hasExited: (timeoutMs: number) => Promise<boolean>;
  sleep: Sleep;
}): Promise<"listening" | "exited" | "timed_out"> => {
  const deadline = Date.now() + timeoutSec * 1000;
  const remaining = () => deadline - Date.now();
  while (remaining() > 0) {
    if (await hasExited(Math.max(1, remaining()))) {
      // 残り時間で強制終了した確認の結果は、終了とみなさない
      return remaining() > 0 ? "exited" : "timed_out";
    }
    if (
      await isPortListening({
        port,
        timeoutMs: Math.min(connectSec * 1000, remaining()),
      })
    ) {
      return "listening";
    }
    await sleep(Math.max(0, Math.min(POLL_INTERVAL_MS, remaining())));
  }
  return "timed_out";
};

/** 止めた常駐サーバーのポートが解放されるまで待つ。上限を超えたら `SetupError`（1） */
export const waitForPortReleased = async ({
  port,
  timeouts,
  sleep,
}: {
  port: number;
  timeouts: ServeTimeouts;
  sleep: Sleep;
}): Promise<void> => {
  const limit: TimeoutLimit = {
    sec: timeouts.portReleaseSec,
    key: "端末の設定 serve.timeouts.portReleaseSec",
  };
  const deadline = Date.now() + limit.sec * 1000;
  // 接続の確認が上限を超えた場合は、解放されたかを判別できないため、解放されていないものとして扱う
  while (
    (await probePort({
      port,
      timeoutMs: Math.min(timeouts.connectSec * 1000, deadline - Date.now()),
    })) !== "refused"
  ) {
    if (Date.now() >= deadline) {
      throw portInUse({
        port,
        detail: timeoutMessage({
          limit,
          event: "停止した常駐サーバーの待ち受けが解放されません",
        }),
      });
    }
    await sleep(Math.max(0, Math.min(POLL_INTERVAL_MS, deadline - Date.now())));
  }
};

/** 起動の方法ごとの処理が受け取る値 */
type LaunchOptions = {
  env: NodeJS.ProcessEnv;
  paths: SetupPaths;
  unit: string;
  session: string;
  command: string;
  migrate: boolean;
  /** 待ちの上限 */
  timeouts: ServeTimeouts;
  run: RunCommand;
  sleep: Sleep;
};

/** unit のファイルを記載し、`daemon-reload`・`enable --now` か `restart` で起動して待ち受けを待つ */
const startWithSystemd = async ({
  paths,
  unit,
  run,
  sleep,
  env,
  command,
  session,
  migrate,
  timeouts,
  writeFile,
}: LaunchOptions & { writeFile: WriteTextFile }): Promise<LaunchOutcome> => {
  const changes: StartChange[] = [];
  const limit = resolveStartLimit({ env, timeouts });
  if (
    await closeTmuxSession({
      paths,
      unit,
      run,
      sleep,
      env,
      command,
      session,
      migrate,
      timeouts,
    })
  ) {
    changes.push("tmux_session_closed");
  }
  const unitPath = resolveUnitPath({ env, unit });
  const content = buildUnitFile({
    port: paths.port,
    settingsPath: paths.settingsPath,
    stateDir: paths.stateDir,
    path: buildUnitPathEnv({ path: env["PATH"], isExecutable }),
    command,
  });
  const same = (await readUnitFile(unitPath)) === content;
  const state = await readUnitState({ run, unit });
  const active = state.activeState === "active";
  const listening = await isPortListening({
    port: paths.port,
    timeoutMs: timeouts.connectSec * 1000,
  });
  if (
    await isUnitRunning({
      state,
      same,
      listening,
      run,
      unit,
      port: paths.port,
    })
  ) {
    return { result: "already_running", changes, launcher: "systemd" };
  }
  if (!same) {
    await writeUnitFile({ run, writeFile, unitPath, content });
    changes.push("unit_written");
  }
  await run({
    command: "systemctl",
    args: active
      ? ["--user", "restart", unit]
      : ["--user", "enable", "--now", unit],
  });
  const waited = await waitForListening({
    port: paths.port,
    timeoutSec: limit.sec,
    connectSec: timeouts.connectSec,
    hasExited: async (timeoutMs) =>
      hasUnitExited(await readUnitState({ run, unit, timeoutMs })),
    sleep,
  });
  if (waited === "listening") {
    return {
      result: active ? "restarted" : "started",
      changes,
      launcher: "systemd",
    };
  }
  return await failSystemdStart({ waited, run, unit, limit });
};

/** 同じ unit が待ち受けていれば（自動で起動しなければ自動で起動にして）`true` を返却する。unit の外のプロセスが待ち受けていればポートが使用されている `SetupError` を投げる */
const isUnitRunning = async ({
  state,
  same,
  listening,
  run,
  unit,
  port,
}: {
  state: Awaited<ReturnType<typeof readUnitState>>;
  same: boolean;
  listening: boolean;
  run: RunCommand;
  unit: string;
  port: number;
}): Promise<boolean> => {
  const active = state.activeState === "active";
  if (active && same && listening) {
    if (!state.enabled) {
      await run({ command: "systemctl", args: ["--user", "enable", unit] });
    }
    return true;
  }
  if (!active && listening) {
    throw portInUse({
      port,
      detail: `unit ${unit} の外のプロセスが待ち受けているため、起動していません`,
    });
  }
  return false;
};

/** unit のファイルを書き、systemd に読み込み直させる */
const writeUnitFile = async ({
  unitPath,
  writeFile,
  content,
  run,
}: {
  unitPath: string;
  content: string;
  writeFile: WriteTextFile;
  run: RunCommand;
}): Promise<void> => {
  await mkdir(dirname(unitPath), { recursive: true });
  await writeFile({ path: unitPath, data: content });
  await run({
    command: "systemctl",
    args: ["--user", "daemon-reload"],
  });
};

/** systemd へ移すときに、tmux のセッションで動いていれば閉じてポートが空くのを待つ。閉じたかを返却する */
const closeTmuxSession = async ({
  paths,
  session,
  run,
  sleep,
  migrate,
  timeouts,
}: LaunchOptions): Promise<boolean> => {
  if (!migrate || !(await hasSession({ run, session }))) {
    return false;
  }
  await run({ command: "tmux", args: ["kill-session", "-t", `=${session}`] });
  await waitForPortReleased({ port: paths.port, timeouts, sleep });
  return true;
};

/** 待ち受けの時間切れの文 */
const startTimeoutText = (limit: TimeoutLimit): string =>
  timeoutMessage({ limit, event: "常駐サーバーが待ち受けを始めません" });

/** 待ち受けなかった unit を止め、journal の末尾を添えた `SetupError` を投げる */
const failSystemdStart = async ({
  waited,
  run,
  unit,
  limit,
}: {
  waited: "exited" | "timed_out";
  run: RunCommand;
  unit: string;
  limit: TimeoutLimit;
}): Promise<never> => {
  await run({
    command: "systemctl",
    args: ["--user", "disable", "--now", unit],
  });
  const journal = await readJournalTail({ run, unit });
  if (waited === "exited") {
    throw new SetupError({
      message: `mdmark serve が終わったため、unit ${unit} を止めました。journalctl --user -u ${unit} の末尾:\n${journal}\nポートが使用されているときは、~/.claude/settings.json の env の MDMARK_PORT を空いたポートに変え、セッションをもう一度開いて /mdmark:global-setup をもう一度呼んでください。`,
    });
  }
  throw new SetupError({
    message: `${startTimeoutText(limit)}。unit ${unit} を止めました。journalctl --user -u ${unit} の末尾:\n${journal}\n取得に時間がかかっているので、もう一度 /mdmark:global-setup を呼んでください。`,
    exitCode: 3,
  });
};

/** tmux のセッションで `mdmark serve` を起動して待ち受けを待つ */
const startWithTmux = async ({
  paths,
  session,
  run,
  sleep,
  systemdAvailable,
  command,
  env,
  unit,
  migrate,
  timeouts,
}: LaunchOptions & { systemdAvailable: boolean }): Promise<LaunchOutcome> => {
  const changes: StartChange[] = [];
  const limit = resolveStartLimit({ env, timeouts });
  const listening = () =>
    isPortListening({
      port: paths.port,
      timeoutMs: timeouts.connectSec * 1000,
    });
  if (systemdAvailable) {
    const unitStep = await settleUnit({
      paths,
      session,
      run,
      sleep,
      command,
      env,
      unit,
      migrate,
      timeouts,
      listening,
    });
    if (unitStep === "running") {
      return { result: "already_running", changes, launcher: "systemd" };
    }
    if (unitStep === "disabled") {
      changes.push("unit_disabled");
    }
  }
  let result: StartResult["result"] = "started";
  if (await hasSession({ run, session })) {
    if (await listening()) {
      return { result: "already_running", changes, launcher: "tmux" };
    }
    await run({ command: "tmux", args: ["kill-session", "-t", `=${session}`] });
    result = "restarted";
  }
  if (await listening()) {
    throw portInUse({
      port: paths.port,
      detail: `セッション ${session} の外のプロセスが待ち受けているため、起動していません`,
    });
  }
  await mkdir(paths.stateDir, { recursive: true });
  await run({
    command: "tmux",
    args: buildTmuxArgs({
      session,
      port: paths.port,
      settingsPath: paths.settingsPath,
      stateDir: paths.stateDir,
      logPath: paths.logPath,
      command,
    }),
  });
  const waited = await waitForListening({
    port: paths.port,
    timeoutSec: limit.sec,
    connectSec: timeouts.connectSec,
    hasExited: async (timeoutMs) =>
      !(await hasSession({ run, session, timeoutMs })),
    sleep,
  });
  if (waited === "listening") {
    return { result, changes, launcher: "tmux" };
  }
  return await failTmuxStart({
    waited,
    run,
    session,
    logPath: paths.logPath,
    limit,
  });
};

/** tmux で起動する前の unit の扱い: 移すときは動いている unit を止め（`disabled`）、移さないときに unit が待ち受けていれば `running`、どちらでもなければ `none` */
const settleUnit = async ({
  paths,
  unit,
  run,
  sleep,
  migrate,
  timeouts,
  listening,
}: LaunchOptions & { listening: () => Promise<boolean> }): Promise<
  "disabled" | "running" | "none"
> => {
  const state = await readUnitState({ run, unit });
  const active = state.activeState === "active";
  if (migrate && (active || state.enabled)) {
    await run({
      command: "systemctl",
      args: ["--user", "disable", "--now", unit],
    });
    await waitForPortReleased({ port: paths.port, timeouts, sleep });
    return "disabled";
  }
  if (!migrate && active && (await listening())) {
    return "running";
  }
  return "none";
};

/** 待ち受けなかった tmux のセッションの、ログの末尾を添えた `SetupError` を投げる（上限を超えたときはセッションを閉じる） */
const failTmuxStart = async ({
  waited,
  run,
  session,
  logPath,
  limit,
}: {
  waited: "exited" | "timed_out";
  run: RunCommand;
  session: string;
  logPath: string;
  limit: TimeoutLimit;
}): Promise<never> => {
  if (waited === "exited") {
    throw new SetupError({
      message: `mdmark serve が終わりました。${logPath} の末尾:\n${await readLogTail(logPath)}\nポートが使用されているときは、~/.claude/settings.json の env の MDMARK_PORT を空いたポートに変え、セッションをもう一度開いて /mdmark:global-setup をもう一度呼んでください。`,
    });
  }
  await run({ command: "tmux", args: ["kill-session", "-t", `=${session}`] });
  throw new SetupError({
    message: `${startTimeoutText(limit)}。セッション ${session} を閉じました。${logPath} の末尾:\n${await readLogTail(logPath)}\n取得に時間がかかっているので、もう一度 /mdmark:global-setup を呼んでください。`,
    exitCode: 3,
  });
};

/** 待ち受けているプロセスから MCP のツールの名前を受け取る。受け取れなければポートが使用されている `SetupError` を投げる */
const listServerTools = async ({
  port,
  timeouts,
}: {
  port: number;
  timeouts: ServeTimeouts;
}): Promise<string[]> => {
  try {
    return await listToolNames({
      port,
      limit: {
        sec: timeouts.responseSec,
        key: "端末の設定 serve.timeouts.responseSec",
      },
    });
  } catch (error) {
    throw portInUse({
      port,
      detail: `待ち受けているプロセスから MCP のツールの一覧を受け取れません（${error instanceof Error ? error.message : String(error)}）`,
    });
  }
};

/** `start-server`: 起動の方法を決め、systemd --user の unit か tmux のセッションで `mdmark serve` を起動し、待ち受けと `tools/list` を確認する */
export const startServer = async ({
  env,
  run,
  sleep,
  version,
  launcher,
  writeFile,
}: {
  env: NodeJS.ProcessEnv;
  pluginRoot: string;
  version: string;
  launcher: Launcher | undefined;
  run: RunCommand;
  sleep: Sleep;
  writeFile: WriteTextFile;
}): Promise<StartResult> => {
  const paths = resolveSetupPaths(env);
  const command =
    env["MDMARK_SERVE_COMMAND"] ||
    `npx -y github:shuhei1101/mdmark#${version} serve`;
  const settings = await readYamlFile({
    path: paths.settingsPath,
    readFile: (path) => readFile(path, "utf8"),
  });
  const unit = readUnitName(settings?.raw);
  const session = readSessionName(settings?.raw);
  const timeouts = readServeTimeouts(settings?.raw);
  const systemdAvailable = await hasSystemd(run);
  const choice = resolveLauncher({
    argument: launcher,
    setting: readLauncherSetting(settings?.raw),
    systemdAvailable,
    tmuxAvailable: await hasTmux(run),
    command,
    port: paths.port,
  });
  const launch: LaunchOptions = {
    env,
    paths,
    unit,
    session,
    command,
    migrate: choice.migrate,
    timeouts,
    run,
    sleep,
  };
  const outcome =
    choice.launcher === "systemd"
      ? await startWithSystemd({ ...launch, writeFile })
      : await startWithTmux({ ...launch, systemdAvailable });
  const tools = await listServerTools({ port: paths.port, timeouts });
  return {
    result: outcome.result,
    launcher: outcome.launcher,
    changes: outcome.changes,
    url: `http://127.0.0.1:${String(paths.port)}/mcp`,
    tools,
    ...(outcome.launcher === "systemd"
      ? {
          unit,
          session: null,
          log: `journalctl --user -u ${unit}`,
          stop: `systemctl --user disable --now ${unit}`,
        }
      : {
          unit: null,
          session,
          log: paths.logPath,
          stop: `tmux kill-session -t =${session}`,
        }),
  };
};
