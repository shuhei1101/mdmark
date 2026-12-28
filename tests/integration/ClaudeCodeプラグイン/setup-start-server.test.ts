import { execFile, execFileSync } from "node:child_process";
import { mkdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { valueAt } from "../../value-at.ts";
import { writeFiles } from "../cli.ts";
import { findFreePort, runSetupScript } from "../plugin.ts";
import {
  HAS_SYSTEMD,
  HAS_TMUX,
  systemctl,
  type Terminal,
  USER_CONFIG_HOME,
  useTerminals,
  useTestUnits,
} from "../terminal.ts";

const { createTerminal, tmux } = useTerminals();
const { createUnitName, unitPath } = useTestUnits();

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) =>
          server.close(() => {
            resolve();
          }),
        ),
    ),
  );
});

/** 端末の設定を書き込む */
const writeSettings = async ({
  terminal,
  yaml,
}: {
  terminal: Terminal;
  yaml: string;
}) => {
  await writeFiles({
    root: dirname(terminal.settingsPath),
    files: { "settings.yaml": yaml },
  });
};

/** systemd --user で起動する端末。unit の名前はテスト専用にし、unit のファイルは user のマネージャーが読む場所に作らせる */
const createSystemdTerminal = async ({
  extra = {},
  timeouts = "",
}: {
  /** 追加する環境変数 */
  extra?: Record<string, string>;
  /** 端末の設定の `serve` に追加する行 */
  timeouts?: string;
} = {}) => {
  const unit = createUnitName();
  const terminal = await createTerminal({
    XDG_CONFIG_HOME: USER_CONFIG_HOME,
    ...extra,
  });
  await writeSettings({
    terminal,
    yaml: `serve:\n  systemdUnit: ${unit}\n${timeouts}`,
  });
  return { terminal, unit };
};

/** systemd --user が使えない端末で使用するコマンド。`systemctl` は含めない */
const COMMANDS_WITHOUT_SYSTEMD = ["node", "npx", "tmux", "sh", "tee", "sleep"];

/** systemd --user が使えない端末。`systemctl` を含まない `PATH` にし、端末の設定は書かない（`auto`） */
const createTerminalWithoutSystemd = async () => {
  const terminal = await createTerminal();
  const bin = join(terminal.home, "bin-without-systemctl");
  await mkdir(bin);
  for (const name of COMMANDS_WITHOUT_SYSTEMD) {
    const target = execFileSync("sh", ["-c", `command -v ${name}`], {
      encoding: "utf8",
    }).trim();
    await symlink(target, join(bin, name));
  }
  terminal.env["PATH"] = bin;
  return terminal;
};

/** unit の値を 1 つ取る */
const showValue = async ({
  unit,
  property,
}: {
  unit: string;
  property: string;
}) =>
  (await systemctl(["show", "-p", property, "--value", unit])).stdout.trim();

/** unit の journal の本文 */
const journal = (unit: string) =>
  new Promise<string>((resolve) => {
    execFile(
      "journalctl",
      ["--user", "-u", unit, "--no-pager", "-o", "cat"],
      (...[, stdout]) => {
        resolve(stdout);
      },
    );
  });

/** tmux サーバーを別のセッションで先に起動しておく */
const startOtherSession = async (terminal: Terminal) => {
  expect(
    (
      await tmux({
        terminal,
        args: ["new-session", "-d", "-s", "other", "sleep 600"],
      })
    ).code,
  ).toBe(0);
};

/** ファイルがあるか */
const exists = async (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

// systemd --user が使える端末で、unit を記載して enable して起動し、待ち受けを待って tools/list を確認する（正常系）
test.skipIf(!HAS_SYSTEMD)("test_normal", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal();
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(0);
  const output: unknown = JSON.parse(result.stdout);
  expect(valueAt({ value: output, path: ["result"] })).toBe("started");
  expect(valueAt({ value: output, path: ["launcher"] })).toBe("systemd");
  expect(valueAt({ value: output, path: ["changes"] })).toEqual([
    "unit_written",
  ]);
  const file = await readFile(unitPath(unit), "utf8");
  expect(file).toContain(`Environment="MDMARK_PORT=${String(terminal.port)}"`);
  expect(file).toContain(
    `Environment="MDMARK_CONFIG=${terminal.settingsPath}"`,
  );
  expect(file).toContain(`Environment="MDMARK_STATE_DIR=${terminal.stateDir}"`);
  expect(file).toContain('Environment="MDMARK_LAUNCHER=systemd"');
  expect(file).toMatch(/^Environment="PATH=/m);
  expect(file).toContain(
    `ExecStart=/bin/sh -c '${defined(terminal.env["MDMARK_SERVE_COMMAND"]).replaceAll("'", "'\\''")}'`,
  );
  expect((await systemctl(["is-enabled", unit])).stdout.trim()).toBe("enabled");
  expect((await systemctl(["is-active", unit])).stdout.trim()).toBe("active");
  await expect
    .poll(() => journal(unit))
    .toContain(`http://127.0.0.1:${String(terminal.port)}/mcp`);
  expect(valueAt({ value: output, path: ["tools"] })).toEqual(
    expect.arrayContaining(["export_html", "build_site", "check"]),
  );
  expect(valueAt({ value: output, path: ["log"] })).toBe(
    `journalctl --user -u ${unit}`,
  );
  expect(valueAt({ value: output, path: ["stop"] })).toBe(
    `systemctl --user disable --now ${unit}`,
  );
});

// unit が今の内容で active で待ち受けていれば、もう一度起動しない（正常系（既に起動している））
test.skipIf(!HAS_SYSTEMD)("test_normal_when_already_running", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal();
  expect(
    (await runSetupScript({ args: ["start-server"], env: terminal.env })).code,
  ).toBe(0);
  const pid = await showValue({ unit, property: "MainPID" });
  const file = await readFile(unitPath(unit), "utf8");
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(0);
  const output: unknown = JSON.parse(result.stdout);
  expect(valueAt({ value: output, path: ["result"] })).toBe("already_running");
  expect(valueAt({ value: output, path: ["changes"] })).toEqual([]);
  expect(await showValue({ unit, property: "MainPID" })).toBe(pid);
  expect(await readFile(unitPath(unit), "utf8")).toBe(file);
});

// unit が active で待ち受けていなければ、unit を起動し直す（正常系（unit が待ち受けていない））
test.skipIf(!HAS_SYSTEMD)("test_normal_when_unit_not_listening", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal();
  await mkdir(dirname(unitPath(unit)), { recursive: true });
  await writeFile(
    unitPath(unit),
    "[Service]\nExecStart=/bin/sh -c 'sleep 600'\n\n[Install]\nWantedBy=default.target\n",
  );
  await systemctl(["daemon-reload"]);
  await systemctl(["enable", "--now", unit]);
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(0);
  expect(valueAt({ value: JSON.parse(result.stdout), path: ["result"] })).toBe(
    "restarted",
  );
  expect((await systemctl(["is-active", unit])).stdout.trim()).toBe("active");
});

// unit のファイルが今の内容と違えば、記載し直して起動し直す（正常系（unit の内容が古い））
test.skipIf(!HAS_SYSTEMD)("test_normal_when_unit_outdated", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal();
  expect(
    (await runSetupScript({ args: ["start-server"], env: terminal.env })).code,
  ).toBe(0);
  const pid = await showValue({ unit, property: "MainPID" });
  const command = `exec ${String(terminal.env["MDMARK_SERVE_COMMAND"])}`;
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: { ...terminal.env, MDMARK_SERVE_COMMAND: command },
  });
  // 検証
  expect(result.code).toBe(0);
  const output: unknown = JSON.parse(result.stdout);
  expect(valueAt({ value: output, path: ["result"] })).toBe("restarted");
  expect(valueAt({ value: output, path: ["changes"] })).toEqual([
    "unit_written",
  ]);
  expect(await readFile(unitPath(unit), "utf8")).toContain(
    `ExecStart=/bin/sh -c '${command.replaceAll("'", "'\\''")}'`,
  );
  expect(await showValue({ unit, property: "MainPID" })).not.toBe(pid);
});

// tmux のセッションで動いている常駐サーバーを閉じてから unit を起動する（正常系（tmux のセッションから移す））
test.skipIf(!HAS_SYSTEMD || !HAS_TMUX)(
  "test_normal_when_moved_from_tmux",
  async () => {
    // 準備
    const { terminal, unit } = await createSystemdTerminal();
    expect(
      (
        await tmux({
          terminal,
          args: [
            "new-session",
            "-d",
            "-s",
            "mdmark-mcp",
            "-e",
            `MDMARK_PORT=${String(terminal.port)}`,
            defined(terminal.env["MDMARK_SERVE_COMMAND"]),
          ],
        })
      ).code,
    ).toBe(0);
    // 実行
    const result = await runSetupScript({
      args: ["start-server"],
      env: terminal.env,
    });
    // 検証
    expect(result.code).toBe(0);
    const output: unknown = JSON.parse(result.stdout);
    expect(valueAt({ value: output, path: ["result"] })).toBe("started");
    expect(valueAt({ value: output, path: ["changes"] })).toEqual([
      "tmux_session_closed",
      "unit_written",
    ]);
    expect(
      (await tmux({ terminal, args: ["has-session", "-t", "=mdmark-mcp"] }))
        .code,
    ).not.toBe(0);
    expect((await systemctl(["is-active", unit])).stdout.trim()).toBe("active");
  },
);

// systemd --user が使えない端末で、tmux のセッションで mdmark serve を起動する（正常系（tmux））
test.skipIf(!HAS_TMUX)("test_normal_when_tmux", async () => {
  // 準備
  const terminal = await createTerminalWithoutSystemd();
  await startOtherSession(terminal);
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(0);
  const output: unknown = JSON.parse(result.stdout);
  expect(valueAt({ value: output, path: ["result"] })).toBe("started");
  expect(valueAt({ value: output, path: ["launcher"] })).toBe("tmux");
  expect(valueAt({ value: output, path: ["url"] })).toBe(
    `http://127.0.0.1:${String(terminal.port)}/mcp`,
  );
  expect(valueAt({ value: output, path: ["stop"] })).toBe(
    "tmux kill-session -t =mdmark-mcp",
  );
  expect(valueAt({ value: output, path: ["log"] })).toBe(terminal.logPath);
  expect(
    (await tmux({ terminal, args: ["has-session", "-t", "=mdmark-mcp"] })).code,
  ).toBe(0);
  expect(await readFile(terminal.logPath, "utf8")).toContain(
    `http://127.0.0.1:${String(terminal.port)}/mcp`,
  );
});

// セッションがあり待ち受けていれば、もう一度起動しない（正常系（tmux で既に起動している））
test.skipIf(!HAS_TMUX)("test_normal_when_tmux_already_running", async () => {
  // 準備
  const terminal = await createTerminalWithoutSystemd();
  expect(
    (await runSetupScript({ args: ["start-server"], env: terminal.env })).code,
  ).toBe(0);
  const panes = ["list-panes", "-t", "=mdmark-mcp", "-F", "#{pane_pid}"];
  const before = (await tmux({ terminal, args: panes })).stdout;
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(0);
  expect(valueAt({ value: JSON.parse(result.stdout), path: ["result"] })).toBe(
    "already_running",
  );
  expect((await tmux({ terminal, args: panes })).stdout).toBe(before);
});

// 応答しないセッションを閉じてからもう一度起動する（正常系（tmux のセッションはあるが待ち受けていない））
test.skipIf(!HAS_TMUX)("test_normal_when_session_stale", async () => {
  // 準備
  const terminal = await createTerminalWithoutSystemd();
  expect(
    (
      await tmux({
        terminal,
        args: ["new-session", "-d", "-s", "mdmark-mcp", "sleep 600"],
      })
    ).code,
  ).toBe(0);
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(0);
  expect(valueAt({ value: JSON.parse(result.stdout), path: ["result"] })).toBe(
    "restarted",
  );
  expect(await readFile(terminal.logPath, "utf8")).toContain(
    `http://127.0.0.1:${String(terminal.port)}/mcp`,
  );
});

// serve.launcher が tmux なら、active な unit を disable --now してから tmux で起動する（正常系（tmux に固定する））
test.skipIf(!HAS_SYSTEMD || !HAS_TMUX)(
  "test_normal_when_fixed_to_tmux",
  async () => {
    // 準備
    const { terminal, unit } = await createSystemdTerminal();
    expect(
      (await runSetupScript({ args: ["start-server"], env: terminal.env }))
        .code,
    ).toBe(0);
    await startOtherSession(terminal);
    await writeSettings({
      terminal,
      yaml: `serve:\n  launcher: tmux\n  systemdUnit: ${unit}\n`,
    });
    // 実行
    const result = await runSetupScript({
      args: ["start-server"],
      env: terminal.env,
    });
    // 検証
    expect(result.code).toBe(0);
    const output: unknown = JSON.parse(result.stdout);
    expect(valueAt({ value: output, path: ["result"] })).toBe("started");
    expect(valueAt({ value: output, path: ["launcher"] })).toBe("tmux");
    expect(valueAt({ value: output, path: ["changes"] })).toEqual([
      "unit_disabled",
    ]);
    expect((await systemctl(["is-enabled", unit])).stdout.trim()).not.toBe(
      "enabled",
    );
    expect((await systemctl(["is-active", unit])).stdout.trim()).not.toBe(
      "active",
    );
    expect(
      (await tmux({ terminal, args: ["has-session", "-t", "=mdmark-mcp"] }))
        .code,
    ).toBe(0);
  },
);

// --launcher tmux で呼ぶと、unit に触れずに tmux で起動する（正常系（引数で tmux を指定する））
test.skipIf(!HAS_SYSTEMD || !HAS_TMUX)(
  "test_normal_when_launcher_argument_is_tmux",
  async () => {
    // 準備
    const { terminal, unit } = await createSystemdTerminal();
    expect(
      (await runSetupScript({ args: ["start-server"], env: terminal.env }))
        .code,
    ).toBe(0);
    const pid = await showValue({ unit, property: "MainPID" });
    const file = await readFile(unitPath(unit), "utf8");
    await startOtherSession(terminal);
    const port = await findFreePort();
    // 実行
    const result = await runSetupScript({
      args: ["start-server", "--launcher", "tmux"],
      env: { ...terminal.env, MDMARK_PORT: String(port) },
    });
    // 検証
    expect(result.code).toBe(0);
    const output: unknown = JSON.parse(result.stdout);
    expect(valueAt({ value: output, path: ["result"] })).toBe("started");
    expect(valueAt({ value: output, path: ["launcher"] })).toBe("tmux");
    expect(valueAt({ value: output, path: ["changes"] })).toEqual([]);
    expect((await systemctl(["is-enabled", unit])).stdout.trim()).toBe(
      "enabled",
    );
    expect((await systemctl(["is-active", unit])).stdout.trim()).toBe("active");
    expect(await showValue({ unit, property: "MainPID" })).toBe(pid);
    expect(await readFile(unitPath(unit), "utf8")).toBe(file);
    expect(
      (await tmux({ terminal, args: ["has-session", "-t", "=mdmark-mcp"] }))
        .code,
    ).toBe(0);
  },
);

// systemd --user も tmux も使えなければ起動せず、端末で動かすコマンドを返却する（異常系（起動の方法が無い・終了コード 2））
test("test_error_when_launcher_missing", async () => {
  // 準備
  const terminal = await createTerminal({ MDMARK_SERVE_COMMAND: "" });
  const emptyPath = join(terminal.home, "empty-path");
  await mkdir(emptyPath);
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: { ...terminal.env, PATH: emptyPath },
  });
  // 検証
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("systemd --user も tmux も");
  expect(result.stderr).toContain(`MDMARK_PORT=${String(terminal.port)}`);
  expect(result.stderr).toContain(
    "npx -y github:shuhei1101/mdmark#v0.0.1 serve",
  );
});

// unit もセッションも動いていないのにポートが待ち受けていれば、unit を記載せずに修正方法を返却する（異常系（ポートが使用されている・終了コード 1））
test.skipIf(!HAS_SYSTEMD)("test_error_when_port_in_use", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal();
  const other = createServer();
  servers.push(other);
  await new Promise<void>((resolve) =>
    other.listen(terminal.port, "127.0.0.1", resolve),
  );
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(1);
  expect(await exists(unitPath(unit))).toBe(false);
  expect((await systemctl(["is-enabled", unit])).stdout.trim()).not.toBe(
    "enabled",
  );
  expect(result.stderr).toContain("MDMARK_PORT");
  expect(result.stderr).toContain("/mdmark:global-setup");
  expect(other.listening).toBe(true);
});

// unit で起動した mdmark serve が終わると、起動し直しを待たずに unit を disable --now して journal の末尾を返却する（異常系（mdmark serve が終わった・終了コード 1））
test.skipIf(!HAS_SYSTEMD)("test_error_when_server_exited", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal({
    extra: {
      MDMARK_SERVE_COMMAND: "echo failed; exit 1",
    },
  });
  const started = Date.now();
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(1);
  expect(Date.now() - started).toBeLessThan(120_000);
  expect((await systemctl(["is-enabled", unit])).stdout.trim()).not.toBe(
    "enabled",
  );
  expect((await systemctl(["is-active", unit])).stdout.trim()).not.toBe(
    "active",
  );
  expect(result.stderr).toContain("mdmark serve が終わった");
  expect(result.stderr).toContain(`journalctl --user -u ${unit}`);
});

// 上限の間に待ち受けなければ、unit を disable --now してログの末尾ともう一度呼ぶことを返却する（異常系（待ちを超えた・終了コード 3））
test.skipIf(!HAS_SYSTEMD)("test_error_when_start_timed_out", async () => {
  // 準備
  const { terminal, unit } = await createSystemdTerminal({
    extra: {
      MDMARK_SERVE_COMMAND: "sleep 600",
      MDMARK_START_TIMEOUT_SEC: "2",
    },
  });
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(3);
  expect((await systemctl(["is-enabled", unit])).stdout.trim()).not.toBe(
    "enabled",
  );
  expect((await systemctl(["is-active", unit])).stdout.trim()).not.toBe(
    "active",
  );
  expect(result.stderr).toContain(`journalctl --user -u ${unit}`);
  expect(result.stderr).toContain("2 秒");
  expect(result.stderr).toContain("MDMARK_START_TIMEOUT_SEC");
  expect(result.stderr).toContain("/mdmark:global-setup");
});

// 環境変数が無ければ、端末の設定の上限で打ち切り、設定のキーを返却する（異常系（端末の設定の上限を超えた・終了コード 3））
test.skipIf(!HAS_SYSTEMD)(
  "test_error_when_start_timed_out_by_settings",
  async () => {
    // 準備
    const { terminal, unit } = await createSystemdTerminal({
      extra: { MDMARK_SERVE_COMMAND: "sleep 600" },
      timeouts: "  timeouts:\n    startSec: 2\n",
    });
    // 実行
    const result = await runSetupScript({
      args: ["start-server"],
      env: terminal.env,
    });
    // 検証
    expect(result.code).toBe(3);
    expect(result.stderr).toContain("2 秒");
    expect(result.stderr).toContain("serve.timeouts.startSec");
    expect((await systemctl(["is-enabled", unit])).stdout.trim()).not.toBe(
      "enabled",
    );
    expect((await systemctl(["is-active", unit])).stdout.trim()).not.toBe(
      "active",
    );
  },
);

/** `MDMARK_PORT` で接続を受け付け、応答を返却しないサーバーのスクリプト */
const SILENT_SERVER_SOURCE = `import { createServer } from "node:net";
createServer((socket) => {
  socket.on("error", () => undefined);
  socket.resume();
}).listen(Number(process.env.MDMARK_PORT), "127.0.0.1");
`;

// 待ち受けているプロセスが tools/list に応答しなければ、上限で打ち切る（異常系（tools/list の応答が無い・終了コード 1））
test.skipIf(!HAS_SYSTEMD)("test_error_when_tools_list_stalled", async () => {
  // 準備
  const { terminal } = await createSystemdTerminal({
    timeouts: "  timeouts:\n    responseSec: 1\n",
  });
  const script = join(terminal.home, "silent-server.mjs");
  await writeFile(script, SILENT_SERVER_SOURCE);
  terminal.env["MDMARK_SERVE_COMMAND"] = `${process.execPath} ${script}`;
  // 実行
  const result = await runSetupScript({
    args: ["start-server"],
    env: terminal.env,
  });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("1 秒");
  expect(result.stderr).toContain("serve.timeouts.responseSec");
});
