import { spawn } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  compareVersions,
  isDevelopBuild,
  NPM_PACKAGE_NAME,
  parseVersion,
  toNpmVersion,
  VERSION_PATTERN,
} from "../src/cli/versions.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";
import {
  TimeoutError,
  timeoutMessage,
  withAbort,
} from "../src/shared/timeout.logic.ts";
import { CLI_EXTERNALS } from "./bundle.ts";
import { SCRIPT_COMMAND_LIMIT } from "./spawn.ts";

/** 使用する dist-tag */
export const DIST_TAGS = {
  latest: "latest",
  previous: "previous",
  develop: "develop",
} as const;

/** `dist/cli.js` がパッケージの直下を基準に読み込むフォルダとファイル。公開用のパッケージに同じ相対パスで配置する */
export const CLI_RUNTIME_PATHS = [
  "templates",
  "content/prompts",
  "docs/guide/変更履歴.mark.md",
  "migrations",
];

/** 公開用の `package.json` の `repository` */
const REPOSITORY = {
  type: "git",
  url: "git+https://github.com/shuhei1101/mdmark.git",
} as const;

/** registry の短いメタデータを求める `Accept` */
const ABBREVIATED_METADATA = "application/vnd.npm.install-v1+json";

/** `{X.Y.Z}` の構造（プレリリースを持たない） */
const PLAIN_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** `--mdmark-version` の宣言 */
const CSS_VERSION_PATTERN = /--mdmark-version:"([^"]+)"/;

/** registry が公開済みのバージョンの `PUT` を 403 で拒否した際に `npm publish` が出す文言 */
export const ALREADY_PUBLISHED_PATTERN =
  /You cannot publish over the previously published versions/;

/** 公開したバージョンが `GET /{package}` に現れるかを照会する間隔（ミリ秒） */
export const VISIBLE_POLL_INTERVAL_MS = 30_000;

/** 公開したバージョンが `GET /{package}` に現れるまで待つ上限（ミリ秒。実測の最大 454 秒に余裕 50% を加えた約 11.4 分を切り上げた 15 分） */
export const VISIBLE_TIMEOUT_MS = 900_000;

/** registry への照会 1 回の、本文を読み終えるまでの上限（ミリ秒。外部の応答の下限値） */
export const FETCH_TIMEOUT_MS = 60_000;

/** npm のバージョン（semver。プレリリースを含む） */
const NPM_VERSION_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** サイトの設定の最上位の `mdmark:` の行 */
const SITE_MDMARK_KEY_PATTERN = /^mdmark:[ \t]*(#.*)?$/;

/** `mdmark:` の下の `version:` の行 */
const SITE_VERSION_LINE_PATTERN = /^([ \t]+)version:.*$/;

/** コマンドを子プロセスで実行し、終了コードと、標準出力と標準エラーをまとめた出力を返却する関数 */
export type RunCommand = (command: {
  command: string;
  args: readonly string[];
}) => Promise<{ exitCode: number; output: string }>;

/** registry から JSON を取得する関数 */
export type FetchJson = (request: {
  url: string;
  headers: Record<string, string>;
  /** 上限のミリ秒。省くと `FETCH_TIMEOUT_MS` */
  timeoutMs?: number;
}) => Promise<{ status: number; body: unknown }>;

/** 公開先の種類 */
type TestRegistry = "none" | "accept" | "reject" | "lagging";

/** 配布物の `index.css` から `--mdmark-version` の値を返却する */
export const readDistVersion = (distDir: string): string => {
  const css = readFileSync(join(distDir, "index.css"), "utf8");
  const version = CSS_VERSION_PATTERN.exec(css)?.[1];
  if (version === undefined) {
    throw new Error(
      `${join(distDir, "index.css")} に --mdmark-version がありません`,
    );
  }
  return version;
};

/** 公開先とタグの組み合わせを検証する */
export const checkPublishTarget = ({
  testRegistry,
  tag,
  version,
}: {
  testRegistry: TestRegistry;
  tag: string;
  version: string;
}): { ok: true } | { ok: false; message: string } => {
  if (!PLAIN_VERSION_PATTERN.test(version)) {
    return {
      ok: false,
      message: `公開するバージョンが {X.Y.Z} ではありません（タグ ${tag}・バージョン ${version}）`,
    };
  }
  if (
    testRegistry === "none" &&
    (!VERSION_PATTERN.test(tag) || tag !== `v${version}`)
  ) {
    return {
      ok: false,
      message: `本物の npm へは v{X.Y.Z} のタグのみ、そのバージョンで公開します（タグ ${tag}・バージョン ${version}）`,
    };
  }
  return { ok: true };
};

/** 公開先の registry に公開済みのバージョンを返却する（パッケージが無ければ空） */
export const fetchPublishedVersions = async ({
  registry,
  fetchJson,
  timeoutMs = FETCH_TIMEOUT_MS,
}: {
  registry: string;
  fetchJson: FetchJson;
  /** 照会 1 回の上限のミリ秒 */
  timeoutMs?: number;
}): Promise<string[]> => {
  const url = `${registry.replace(/\/+$/, "")}/${NPM_PACKAGE_NAME}`;
  const { status, body } = await fetchJson({
    url,
    headers: { Accept: ABBREVIATED_METADATA },
    timeoutMs,
  });
  if (status === 404) {
    return [];
  }
  if (status !== 200) {
    throw new Error(`${url} が ${String(status)} を返却しました`);
  }
  const versions = isRecord(body) ? body["versions"] : undefined;
  if (!isRecord(versions)) {
    throw new Error(`${url} の応答に versions がありません`);
  }
  return Object.keys(versions);
};

/** タグの公開に付ける dist-tag を決める */
export const pickReleaseDistTag = ({
  version,
  publishedVersions,
}: {
  version: string;
  publishedVersions: readonly string[];
}): "latest" | "previous" => {
  const releases = publishedVersions
    .map((published) => `v${published}`)
    .filter((published) => parseVersion(published) !== undefined);
  const isLargest = releases.every(
    (published) => compareVersions({ a: `v${version}`, b: published }) === 1,
  );
  return isLargest ? DIST_TAGS.latest : DIST_TAGS.previous;
};

/** `sourceDir` の `package.json` から、CLI がまとめずに読み込む依存のバージョンを返却する（無い依存は含めない） */
const readCliDependencies = (sourceDir: string): Record<string, string> => {
  const path = join(sourceDir, "package.json");
  if (!existsSync(path)) {
    return {};
  }
  const manifest: unknown = JSON.parse(readFileSync(path, "utf8"));
  const dependencies = isRecord(manifest)
    ? manifest["dependencies"]
    : undefined;
  return Object.fromEntries(
    CLI_EXTERNALS.flatMap((name): Array<[string, string]> => {
      const version = isRecord(dependencies) ? dependencies[name] : undefined;
      return typeof version === "string" ? [[name, version]] : [];
    }),
  );
};

/** 公開用のパッケージを `outDir` に作り、CLI を起動できるパッケージにしたかと、無いものの名前を返却する。CLI の起動に要るものがそろわない場合は、`dist/` と `LICENSE` のみにする */
export const writePublishPackage = ({
  distDir,
  sourceDir,
  licensePath,
  version,
  outDir,
}: {
  distDir: string;
  /** `CLI_RUNTIME_PATHS` と `package.json` を持つフォルダ */
  sourceDir: string;
  licensePath: string;
  version: string;
  outDir: string;
}): { cli: boolean; missing: string[] } => {
  const dependencies = readCliDependencies(sourceDir);
  const missing = [
    ...CLI_RUNTIME_PATHS.filter((path) => !existsSync(join(sourceDir, path))),
    ...CLI_EXTERNALS.filter((name) => dependencies[name] === undefined).map(
      (name) => `dependencies.${name}`,
    ),
  ];
  const cli = missing.length === 0;
  const runtimePaths = cli ? CLI_RUNTIME_PATHS : [];
  cpSync(distDir, join(outDir, "dist"), { recursive: true });
  copyFileSync(licensePath, join(outDir, "LICENSE"));
  for (const path of runtimePaths) {
    cpSync(join(sourceDir, path), join(outDir, path), { recursive: true });
  }
  const manifest = {
    name: NPM_PACKAGE_NAME,
    version,
    license: "MIT",
    repository: REPOSITORY,
    files: ["dist", "LICENSE", ...runtimePaths],
    // scoped のパッケージは既定で非公開の扱いのため、`npm publish` の引数に依らず公開にする
    publishConfig: { access: "public" },
    ...(cli
      ? { type: "module", bin: { mdmark: "dist/cli.js" }, dependencies }
      : {}),
  };
  writeFileSync(
    join(outDir, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return { cli, missing };
};

/** 公開用のパッケージを公開し、公開したか公開済みだったかを返却する。そのほかの失敗は出力を含む `Error` を投げる */
export const publishPackage = async ({
  dir,
  distTag,
  registry,
  runCommand,
}: {
  dir: string;
  distTag: string;
  registry: string;
  runCommand: RunCommand;
}): Promise<"published" | "already_published"> => {
  const { exitCode, output } = await runCommand({
    command: "npm",
    args: ["publish", dir, "--tag", distTag, "--registry", registry],
  });
  if (exitCode === 0) {
    return "published";
  }
  if (ALREADY_PUBLISHED_PATTERN.test(output)) {
    return "already_published";
  }
  throw new Error(`npm publish が失敗しました:\n${output}`);
};

/** 公開したバージョンが照会に現れるまで間隔を空けて照会し、上限までに現れたかを返却する。照会の時間切れは、現れていない場合と同じ扱いにする */
export const waitForPublishedVersion = async ({
  registry,
  version,
  fetchJson,
  intervalMs,
  timeoutMs,
  sleep,
  now,
}: {
  registry: string;
  version: string;
  fetchJson: FetchJson;
  intervalMs: number;
  timeoutMs: number;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}): Promise<boolean> => {
  const startedAt = now();
  /** 1 回照会する。時間切れは空にする */
  const listVersions = async (remainingMs: number): Promise<string[]> => {
    try {
      return await fetchPublishedVersions({
        registry,
        fetchJson,
        timeoutMs: Math.min(FETCH_TIMEOUT_MS, remainingMs),
      });
    } catch (error) {
      if (error instanceof TimeoutError) {
        return [];
      }
      throw error;
    }
  };
  for (;;) {
    const remainingMs = startedAt + timeoutMs - now();
    if (remainingMs <= 0) {
      return false;
    }
    if ((await listVersions(remainingMs)).includes(version)) {
      return true;
    }
    await sleep(intervalMs);
  }
};

/** `mdmark:` の行の下の字下げした範囲から `version:` の行の位置を返却する。無ければ `-1` */
const findSiteVersionLine = ({
  lines,
  keyIndex,
}: {
  lines: readonly string[];
  keyIndex: number;
}): number => {
  for (let index = keyIndex + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line !== "" && !/^[ \t]/.test(line)) {
      return -1;
    }
    if (SITE_VERSION_LINE_PATTERN.test(line)) {
      return index;
    }
  }
  return -1;
};

/** サイトの設定の本文の `mdmark.version` を `version` にした本文を返却する（キーが無ければ追加し、他の行は変えない） */
const replaceSiteVersion = ({
  original,
  version,
}: {
  original: string;
  version: string;
}): string => {
  const valueLine = `version: "${version}"`;
  const lines = original.split("\n");
  const keyIndex = lines.findIndex((line) =>
    SITE_MDMARK_KEY_PATTERN.test(line),
  );
  if (keyIndex === -1) {
    const base =
      original.endsWith("\n") || original === "" ? original : `${original}\n`;
    return `${base}mdmark:\n  ${valueLine}\n`;
  }
  const versionIndex = findSiteVersionLine({ lines, keyIndex });
  if (versionIndex === -1) {
    lines.splice(keyIndex + 1, 0, `  ${valueLine}`);
  } else {
    const indent =
      SITE_VERSION_LINE_PATTERN.exec(lines[versionIndex] ?? "")?.[1] ?? "  ";
    lines[versionIndex] = `${indent}${valueLine}`;
  }
  return lines.join("\n");
};

/** サイトの設定の `mdmark.version` を書き換え、書き換えたかを返却する（他の行は書き換えない） */
export const writeSiteVersion = ({
  configPath,
  version,
}: {
  configPath: string;
  version: string;
}): boolean => {
  if (!NPM_VERSION_PATTERN.test(version)) {
    throw new Error(`npm のバージョンではありません: ${version}`);
  }
  const original = readFileSync(configPath, "utf8");
  const updated = replaceSiteVersion({ original, version });
  if (updated === original) {
    return false;
  }
  writeFileSync(configPath, updated);
  return true;
};

/** `node:child_process` の `spawn` でコマンドを実行する。`SCRIPT_COMMAND_LIMIT` を超えたら強制終了し、時間切れの文を出力に追加した終了コード 1 を返却する */
const runCommandBySpawn: RunCommand = ({ command, args }) =>
  new Promise((...[resolve, reject]) => {
    const child = spawn(command, [...args], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const append = (chunk: Buffer) => {
      const text = chunk.toString();
      output += text;
      process.stderr.write(text);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, SCRIPT_COMMAND_LIMIT.sec * 1000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", () => {
      clearTimeout(timer);
      if (timedOut) {
        // 孫プロセスが出力を保持していると `close` が届かないため、受け取りを閉じる
        child.stdout.destroy();
        child.stderr.destroy();
        const message = timeoutMessage({
          limit: SCRIPT_COMMAND_LIMIT,
          event: "終わりません",
        });
        resolve({
          exitCode: 1,
          output: `${output}\n${command}: ${message}\n`,
        });
      }
    });
    child.on("close", (code) => {
      resolve({ exitCode: code ?? 1, output });
    });
  });

/** `fetch` で registry の JSON を取得する */
const fetchJsonByFetch: FetchJson = ({
  url,
  headers,
  timeoutMs = FETCH_TIMEOUT_MS,
}) =>
  withAbort({
    limit: {
      sec: timeoutMs / 1000,
      key: "scripts/npm-package.ts の FETCH_TIMEOUT_MS",
    },
    run: async (signal) => {
      const response = await fetch(url, { headers, signal });
      const text = await response.text();
      const body: unknown = text === "" ? undefined : JSON.parse(text);
      return { status: response.status, body };
    },
  });

/** 公開先の種類を引数から決める */
const toTestRegistry = (value: string | undefined): TestRegistry => {
  if (
    value === "none" ||
    value === "accept" ||
    value === "reject" ||
    value === "lagging"
  ) {
    return value;
  }
  throw new Error(
    `--test-registry は none・accept・reject・lagging のどれかです: ${String(value)}`,
  );
};

/** 必須の引数を返却する */
const required = ({
  values,
  name,
}: {
  values: Record<string, unknown>;
  name: string;
}): string => {
  const value = values[name];
  if (typeof value !== "string" || value === "") {
    throw new Error(`--${name} を指定してください`);
  }
  return value;
};

/** `check-target` を実行する */
const runCheckTarget = (argv: readonly string[]): number => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      "test-registry": { type: "string" },
      tag: { type: "string" },
      version: { type: "string" },
    },
  });
  const result = checkPublishTarget({
    testRegistry: toTestRegistry(values["test-registry"]),
    tag: values.tag ?? "",
    version: values.version ?? "",
  });
  if (!result.ok) {
    console.error(result.message);
    return 1;
  }
  return 0;
};

/** `runtime-paths` を実行する */
const runRuntimePaths = (): number => {
  for (const path of [...CLI_RUNTIME_PATHS, "package.json"]) {
    console.log(path);
  }
  return 0;
};

/** 公開用のパッケージに CLI を含めたかを出力し、続けてよいかを返却する。develop は、CLI の起動に要るものが無ければ失敗にする */
const reportCli = ({
  channel,
  cli,
  missing,
}: {
  channel: "release" | "develop";
  cli: boolean;
  missing: readonly string[];
}): boolean => {
  console.log(`cli=${String(cli)}`);
  for (const name of missing) {
    console.log(`missing=${name}`);
  }
  if (cli || channel === "release") {
    return true;
  }
  console.error(`CLI の起動に要るものがありません: ${missing.join("・")}`);
  return false;
};

/** 配布物のバージョンを公開できない理由。公開できる場合は `undefined` */
const findVersionProblem = ({
  channel,
  cssVersion,
  values,
}: {
  channel: "release" | "develop";
  cssVersion: string;
  values: Record<string, unknown>;
}): string | undefined => {
  if (channel === "develop") {
    return isDevelopBuild(cssVersion)
      ? undefined
      : `配布物のバージョン ${cssVersion} は develop のビルドではありません`;
  }
  const expected = required({ values, name: "version" });
  return toNpmVersion(cssVersion) === expected
    ? undefined
    : `配布物のバージョン ${cssVersion} が v${expected} と合いません`;
};

/** `prepare` を実行する */
const runPrepare = async (argv: readonly string[]): Promise<number> => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      channel: { type: "string" },
      dist: { type: "string" },
      source: { type: "string" },
      license: { type: "string" },
      out: { type: "string" },
      registry: { type: "string" },
      version: { type: "string" },
      "check-only": { type: "boolean" },
    },
  });
  const channel = required({ values, name: "channel" });
  if (channel !== "release" && channel !== "develop") {
    throw new Error(`--channel は release か develop です: ${channel}`);
  }
  const distDir = required({ values, name: "dist" });
  const cssVersion = readDistVersion(distDir);
  const version = toNpmVersion(cssVersion);
  const versionProblem = findVersionProblem({ channel, cssVersion, values });
  if (versionProblem !== undefined) {
    console.error(versionProblem);
    return 1;
  }
  console.log(`version=${version}`);
  if (values["check-only"] === true) {
    return 0;
  }
  const publishedVersions = await fetchPublishedVersions({
    registry: required({ values, name: "registry" }),
    fetchJson: fetchJsonByFetch,
  });
  if (publishedVersions.includes(version)) {
    console.log("published=true");
    return 0;
  }
  const distTag =
    channel === "develop"
      ? DIST_TAGS.develop
      : pickReleaseDistTag({ version, publishedVersions });
  const { cli, missing } = writePublishPackage({
    distDir,
    sourceDir: required({ values, name: "source" }),
    licensePath: required({ values, name: "license" }),
    version,
    outDir: required({ values, name: "out" }),
  });
  if (!reportCli({ channel, cli, missing })) {
    return 1;
  }
  console.log(`dist_tag=${distTag}`);
  console.log("published=false");
  return 0;
};

/** `publish` を実行する */
const runPublish = async (argv: readonly string[]): Promise<number> => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      dir: { type: "string" },
      tag: { type: "string" },
      registry: { type: "string" },
    },
  });
  try {
    const result = await publishPackage({
      dir: required({ values, name: "dir" }),
      distTag: required({ values, name: "tag" }),
      registry: required({ values, name: "registry" }),
      runCommand: runCommandBySpawn,
    });
    console.log(`result=${result}`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
};

/** `wait-visible` を実行する */
const runWaitVisible = async (argv: readonly string[]): Promise<number> => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      registry: { type: "string" },
      version: { type: "string" },
    },
  });
  const version = required({ values, name: "version" });
  const visible = await waitForPublishedVersion({
    registry: required({ values, name: "registry" }),
    version,
    fetchJson: fetchJsonByFetch,
    intervalMs: VISIBLE_POLL_INTERVAL_MS,
    timeoutMs: VISIBLE_TIMEOUT_MS,
    sleep: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
    now: () => Date.now(),
  });
  if (!visible) {
    console.error(
      `${version} が ${String(VISIBLE_TIMEOUT_MS / 60_000)} 分の間に registry の照会に現れませんでした`,
    );
    return 1;
  }
  return 0;
};

/** `site-version` を実行する */
const runSiteVersion = (argv: readonly string[]): number => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      config: { type: "string" },
      version: { type: "string" },
    },
  });
  const changed = writeSiteVersion({
    configPath: required({ values, name: "config" }),
    version: required({ values, name: "version" }),
  });
  console.log(`changed=${String(changed)}`);
  return 0;
};

/** サブコマンドを実行し、終了コードを返却する */
const main = async (argv: readonly string[]): Promise<number> => {
  const [command, ...rest] = argv;
  if (command === "check-target") {
    return runCheckTarget(rest);
  }
  if (command === "runtime-paths") {
    return runRuntimePaths();
  }
  if (command === "prepare") {
    return runPrepare(rest);
  }
  if (command === "publish") {
    return runPublish(rest);
  }
  if (command === "wait-visible") {
    return runWaitVisible(rest);
  }
  if (command === "site-version") {
    return runSiteVersion(rest);
  }
  console.error(
    `サブコマンドは check-target・runtime-paths・prepare・publish・wait-visible・site-version のどれかです: ${String(command)}`,
  );
  return 1;
};

// `node scripts/npm-package.ts` で入口として実行されたときだけ実行する
if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
