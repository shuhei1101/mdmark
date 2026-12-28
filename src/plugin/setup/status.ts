import { readFile } from "node:fs/promises";
import { isPortListening } from "../port.ts";
import {
  type Launcher,
  type LauncherSetting,
  type ReadYaml,
  readLauncherSetting,
  readServeTimeouts,
  readSessionName,
  readUnitName,
  readYamlFile,
  resolveSetupPaths,
  resolveUnitPath,
} from "./paths.ts";
import type { RunCommand } from "./server.ts";
import { hasSystemd, readUnitState } from "./systemd.ts";

/** `status` の結果 */
export type TerminalStatus = {
  settings: {
    path: string;
    default_path: boolean;
    exists: boolean;
    version: string | null;
    target_version: string;
  };
  server: {
    port: number;
    session: string;
    session_exists: boolean;
    unit: string;
    unit_path: string;
    unit_active: boolean;
    unit_enabled: boolean;
    listening: boolean;
  };
  tmux: { available: boolean };
  systemd: { available: boolean };
  launcher: { setting: LauncherSetting; resolved: Launcher };
  state: { dir: string; log: string };
};

/** tmux があるか（`tmux -V` が成功するか） */
export const hasTmux = async (run: RunCommand): Promise<boolean> =>
  (await run({ command: "tmux", args: ["-V"] })).code === 0;

/** そのセッション名の tmux のセッションがあるか */
export const hasSession = async ({
  run,
  session,
  timeoutMs,
}: {
  run: RunCommand;
  session: string;
  /** 外側の待ちの残り時間。省くと `run` の上限のみ */
  timeoutMs?: number;
}): Promise<boolean> =>
  (
    await run({
      command: "tmux",
      args: ["has-session", "-t", `=${session}`],
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    })
  ).code === 0;

/** 端末の設定のパス・既定のパス・あるか・バージョン・入れる版 */
const settingsStatus = ({
  paths,
  settings,
  targetVersion,
}: {
  paths: ReturnType<typeof resolveSetupPaths>;
  settings: ReadYaml;
  targetVersion: string;
}): TerminalStatus["settings"] => {
  const version = settings?.raw["version"];
  return {
    path: paths.settingsPath,
    default_path: paths.defaultPath,
    exists: settings !== undefined,
    version: typeof version === "string" ? version : null,
    target_version: targetVersion,
  };
};

/** 起動の方法の設定から、使う方法を決める（`auto` は systemd が使えれば systemd、無ければ tmux） */
const resolveLauncher = ({
  setting,
  systemdAvailable,
}: {
  setting: TerminalStatus["launcher"]["setting"];
  systemdAvailable: boolean;
}): TerminalStatus["launcher"]["resolved"] => {
  if (setting !== "auto") {
    return setting;
  }
  return systemdAvailable ? "systemd" : "tmux";
};

/** 端末の設定のパスとバージョン・起動の方法・unit の名前と tmux のセッション名・待ち受けているか・ログの場所を返却する。何も書き換えない */
export const readTerminalStatus = async ({
  env,
  run,
  version,
}: {
  env: NodeJS.ProcessEnv;
  pluginRoot: string;
  version: string;
  run: RunCommand;
}): Promise<TerminalStatus> => {
  const paths = resolveSetupPaths(env);
  const settings = await readYamlFile({
    path: paths.settingsPath,
    readFile: (path) => readFile(path, "utf8"),
  });
  const session = readSessionName(settings?.raw);
  const unit = readUnitName(settings?.raw);
  const setting = readLauncherSetting(settings?.raw);
  const available = await hasTmux(run);
  const systemdAvailable = await hasSystemd(run);
  const unitState = systemdAvailable
    ? await readUnitState({ run, unit })
    : undefined;
  return {
    settings: settingsStatus({
      paths,
      settings,
      targetVersion: version,
    }),
    server: {
      port: paths.port,
      session,
      session_exists: available && (await hasSession({ run, session })),
      unit,
      unit_path: resolveUnitPath({ env, unit }),
      unit_active: unitState?.activeState === "active",
      unit_enabled: unitState?.enabled === true,
      listening: await isPortListening({
        port: paths.port,
        timeoutMs: readServeTimeouts(settings?.raw).connectSec * 1000,
      }),
    },
    tmux: { available },
    systemd: { available: systemdAvailable },
    launcher: {
      setting,
      resolved: resolveLauncher({ setting, systemdAvailable }),
    },
    state: { dir: paths.stateDir, log: paths.logPath },
  };
};
