import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { RunCommand } from "../../../scripts/npm-package.ts";

/** 公開の準備のスクリプトを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPackage = () => import("../../../scripts/npm-package.ts");

// テストが作った一時フォルダ（終わったら削除する）
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

/** 一時フォルダを作る */
const makeTempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "mdmark-npm-package-"));
  tempDirs.push(dir);
  return dir;
};

/** フォルダの下の全てのファイルを、フォルダからの相対パスで並べる */
const listFiles = async (root: string): Promise<string[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .sort();
};

// CSS の先頭の宣言を参照する（正常系）
test("test_read_dist_version", async () => {
  // 準備
  const { readDistVersion } = await loadPackage();
  const distDir = await makeTempDir();
  await writeFile(
    join(distDir, "index.css"),
    ':root{--mdmark-version:"v0.0.2"}\n.mdmark{color:red}\n',
  );
  // 実行
  const version = readDistVersion(distDir);
  // 検証
  expect(version).toBe("v0.0.2");
});

// 宣言が無ければ投げる（異常系）
test("test_read_dist_version_when_missing", async () => {
  // 準備
  const { readDistVersion } = await loadPackage();
  const distDir = await makeTempDir();
  await writeFile(join(distDir, "index.css"), ".mdmark{color:red}\n");
  // 実行・検証
  expect(() => readDistVersion(distDir)).toThrow();
});

// 本物の npm へのバージョンのタグと、テスト用の registry へのテスト用のタグを合格にする（正常系）
test("test_check_publish_target", async () => {
  // 準備
  const { checkPublishTarget } = await loadPackage();
  // 実行
  const results = [
    checkPublishTarget({
      testRegistry: "none",
      tag: "v0.15.0",
      version: "0.15.0",
    }),
    checkPublishTarget({
      testRegistry: "accept",
      tag: "e2e-npm-1",
      version: "0.0.2",
    }),
  ];
  // 検証
  expect(results).toEqual([{ ok: true }, { ok: true }]);
});

// テスト用のタグを本物の npm へ向けると止める（異常系）
test("test_check_publish_target_when_test_tag_to_npm", async () => {
  // 準備
  const { checkPublishTarget } = await loadPackage();
  const cases = [
    { testRegistry: "none", tag: "e2e-npm-1", version: "0.0.2" },
    { testRegistry: "none", tag: "v0.15.0", version: "0.14.0" },
  ] as const;
  // 実行
  const results = cases.map((options) => checkPublishTarget(options));
  // 検証
  results.forEach((...[result, index]) => {
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain(cases[index]?.tag);
    }
  });
});

// バージョンが `{X.Y.Z}` でなければ止める（異常系）
test("test_check_publish_target_when_invalid_version", async () => {
  // 準備
  const { checkPublishTarget } = await loadPackage();
  // 実行
  const results = [
    checkPublishTarget({
      testRegistry: "accept",
      tag: "e2e-npm-1",
      version: "0.0.2-rc.1",
    }),
    checkPublishTarget({
      testRegistry: "accept",
      tag: "e2e-npm-1",
      version: "",
    }),
  ];
  // 検証
  expect(results.map((result) => result.ok)).toEqual([false, false]);
});

// 応答の `versions` のキーを返却する（正常系）
test("test_fetch_published_versions", async () => {
  // 準備
  const { fetchPublishedVersions } = await loadPackage();
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const fetchJson = (request: {
    url: string;
    headers: Record<string, string>;
  }) => {
    requests.push(request);
    return Promise.resolve({
      status: 200,
      body: { versions: { "0.0.1": {}, "0.0.2": {} } },
    });
  };
  // 実行
  const versions = await fetchPublishedVersions({
    registry: "http://127.0.0.1:1/",
    fetchJson,
  });
  // 検証
  expect(versions).toEqual(["0.0.1", "0.0.2"]);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.url).toBe("http://127.0.0.1:1/@shuhei_nishikawa/mdmark");
  expect(requests[0]?.headers["Accept"]).toBe(
    "application/vnd.npm.install-v1+json",
  );
});

// パッケージが無ければ空にする（正常系）
test("test_fetch_published_versions_when_not_found", async () => {
  // 準備
  const { fetchPublishedVersions } = await loadPackage();
  const fetchJson = () =>
    Promise.resolve({ status: 404, body: { error: "Not found" } });
  // 実行
  const versions = await fetchPublishedVersions({
    registry: "http://127.0.0.1:1/",
    fetchJson,
  });
  // 検証
  expect(versions).toEqual([]);
});

// そのほかの応答は投げる（異常系）
test("test_fetch_published_versions_when_error", async () => {
  // 準備
  const { fetchPublishedVersions } = await loadPackage();
  const fetchJson = () => Promise.resolve({ status: 500, body: {} });
  // 実行・検証
  await expect(
    fetchPublishedVersions({ registry: "http://127.0.0.1:1/", fetchJson }),
  ).rejects.toThrow("500");
});

// 最大より大きいか公開済みが無い場合は latest（正常系）
test("test_pick_release_dist_tag", async () => {
  // 準備
  const { pickReleaseDistTag } = await loadPackage();
  // 実行
  const tags = [
    pickReleaseDistTag({ version: "0.0.2", publishedVersions: [] }),
    pickReleaseDistTag({
      version: "0.10.0",
      publishedVersions: ["0.9.0", "0.16.0-develop.gabc1234"],
    }),
  ];
  // 検証
  expect(tags).toEqual(["latest", "latest"]);
});

// 最大より小さい場合は previous（正常系）
test("test_pick_release_dist_tag_when_smaller", async () => {
  // 準備
  const { pickReleaseDistTag } = await loadPackage();
  // 実行
  const tag = pickReleaseDistTag({
    version: "0.0.2",
    publishedVersions: ["0.0.1", "0.0.3"],
  });
  // 検証
  expect(tag).toBe("previous");
});

/** 配布物・`LICENSE`・CLI が読み込むファイルと依存の宣言を持つフォルダと、空の書き出し先を作る */
const createPackageSource = async () => {
  const root = await makeTempDir();
  const sourceDir = join(root, "source");
  const files = {
    "dist/index.js": "export {};\n",
    "dist/index.css": ':root{--mdmark-version:"v0.0.2"}\n',
    "dist/map/part.js": "export {};\n",
    LICENSE: "MIT License\n",
    "templates/config.yaml": "version: v0.0.2\n",
    "content/prompts/mcp/check.yaml": "name: check\n",
    "docs/guide/変更履歴.mark.md": "# 変更履歴\n",
    "docs/guide/API.mark.md": "# API\n",
    "migrations/v0.0.2/steps.yaml": "steps: []\n",
    "package.json": JSON.stringify({
      dependencies: { yaml: "2.9.0", esbuild: "0.28.0", lucide: "1.0.0" },
      scripts: { build: "x" },
    }),
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(sourceDir, path)), { recursive: true });
    await writeFile(join(sourceDir, path), content);
  }
  const outDir = join(root, "out");
  await mkdir(outDir);
  return {
    sourceDir,
    outDir,
    options: {
      distDir: join(sourceDir, "dist"),
      sourceDir,
      licensePath: join(sourceDir, "LICENSE"),
      version: "0.0.2",
      outDir,
    },
  };
};

/** 書き出した `package.json` を読み込む */
const readManifest = async (outDir: string): Promise<unknown> =>
  JSON.parse(await readFile(join(outDir, "package.json"), "utf8"));

// dist と CLI が読み込むファイルと LICENSE を配置し、CLI を起動できる package.json を書き出す（正常系）
test("test_write_publish_package", async () => {
  // 準備
  const { writePublishPackage } = await loadPackage();
  const { outDir, options } = await createPackageSource();
  // 実行
  const result = writePublishPackage(options);
  // 検証
  expect(result).toEqual({ cli: true, missing: [] });
  expect(await listFiles(outDir)).toEqual(
    [
      "LICENSE",
      "content/prompts/mcp/check.yaml",
      "dist/index.css",
      "dist/index.js",
      "dist/map/part.js",
      "docs/guide/変更履歴.mark.md",
      "migrations/v0.0.2/steps.yaml",
      "package.json",
      "templates/config.yaml",
    ].sort(),
  );
  const manifest = await readManifest(outDir);
  expect(manifest).toMatchObject({
    name: "@shuhei_nishikawa/mdmark",
    publishConfig: { access: "public" },
    version: "0.0.2",
    license: "MIT",
    type: "module",
    bin: { mdmark: "dist/cli.js" },
    files: [
      "dist",
      "LICENSE",
      "templates",
      "content/prompts",
      "docs/guide/変更履歴.mark.md",
      "migrations",
    ],
  });
  expect(manifest).toHaveProperty("repository");
  expect(manifest).toHaveProperty("dependencies", {
    yaml: "2.9.0",
    esbuild: "0.28.0",
  });
  expect(manifest).not.toHaveProperty("scripts");
});

// CLI の起動に要るものが無い場合は、dist と LICENSE のみのパッケージにする（正常系）
test("test_write_publish_package_when_runtime_missing", async () => {
  // 準備
  const { writePublishPackage } = await loadPackage();
  const cases: Array<{
    remove: (sourceDir: string) => Promise<void>;
    missing: string[];
  }> = [
    {
      remove: (dir) => rm(join(dir, "content"), { recursive: true }),
      missing: ["content/prompts"],
    },
    {
      remove: (dir) =>
        writeFile(
          join(dir, "package.json"),
          JSON.stringify({ dependencies: { esbuild: "0.28.0" } }),
        ),
      missing: ["dependencies.yaml"],
    },
    {
      remove: (dir) => rm(join(dir, "package.json")),
      missing: ["dependencies.yaml", "dependencies.esbuild"],
    },
  ];
  for (const { remove, missing } of cases) {
    const { sourceDir, outDir, options } = await createPackageSource();
    await remove(sourceDir);
    // 実行
    const result = writePublishPackage(options);
    // 検証
    expect(result).toEqual({ cli: false, missing });
    expect(await listFiles(outDir)).toEqual([
      "LICENSE",
      "dist/index.css",
      "dist/index.js",
      "dist/map/part.js",
      "package.json",
    ]);
    const manifest = await readManifest(outDir);
    expect(manifest).toHaveProperty("files", ["dist", "LICENSE"]);
    for (const key of ["type", "bin", "dependencies"]) {
      expect(manifest).not.toHaveProperty(key);
    }
  }
});

/** `npm publish` の結果を返却するコマンドの代役を作る */
const createRunCommand = (result: { exitCode: number; output: string }) =>
  vi.fn<RunCommand>(() => Promise.resolve(result));

// 成功した公開は published（正常系）
test("test_publish_package", async () => {
  // 準備
  const { publishPackage } = await loadPackage();
  const runCommand = createRunCommand({
    exitCode: 0,
    output: "+ @shuhei_nishikawa/mdmark@0.0.2\n",
  });
  // 実行
  const result = await publishPackage({
    dir: "/tmp/npm-package",
    distTag: "latest",
    registry: "http://127.0.0.1:1/",
    runCommand,
  });
  // 検証
  expect(result).toBe("published");
  expect(runCommand).toHaveBeenCalledTimes(1);
  expect(runCommand.mock.calls[0]?.[0]).toEqual({
    command: "npm",
    args: [
      "publish",
      "/tmp/npm-package",
      "--tag",
      "latest",
      "--registry",
      "http://127.0.0.1:1/",
    ],
  });
});

// 同じバージョンの拒否は公開済みとする（正常系）
test("test_publish_package_when_already_published", async () => {
  // 準備
  const { publishPackage } = await loadPackage();
  const runCommand = createRunCommand({
    exitCode: 1,
    output:
      "npm error code E403\nnpm error 403 403 Forbidden - PUT https://registry.npmjs.org/@shuhei_nishikawa%2fmdmark - You cannot publish over the previously published versions: 0.0.2.\n",
  });
  // 実行
  const result = await publishPackage({
    dir: "/tmp/npm-package",
    distTag: "latest",
    registry: "http://127.0.0.1:1/",
    runCommand,
  });
  // 検証
  expect(result).toBe("already_published");
});

// そのほかの失敗は投げる（異常系）
test("test_publish_package_when_failed", async () => {
  // 準備
  const { publishPackage } = await loadPackage();
  const output =
    "npm error code E403\nnpm error 403 403 Forbidden - PUT https://registry.npmjs.org/@shuhei_nishikawa%2fmdmark - Two-factor authentication or granular access token with bypass 2fa enabled is required to publish packages.\n";
  const runCommand = createRunCommand({ exitCode: 1, output });
  // 実行・検証
  await expect(
    publishPackage({
      dir: "/tmp/npm-package",
      distTag: "latest",
      registry: "http://127.0.0.1:1/",
      runCommand,
    }),
  ).rejects.toThrow("Two-factor authentication");
});

/** 呼ばれるたびに `step` ミリ秒進む時計の代役を作る */
const createClock = (step: number) => {
  let current = 0;
  return () => {
    const value = current;
    current += step;
    return value;
  };
};

// 現れるまで間隔を空けて照会する（正常系）
test("test_wait_for_published_version", async () => {
  // 準備
  const { waitForPublishedVersion } = await loadPackage();
  const responses = [
    { status: 404, body: { error: "Not found" } },
    { status: 200, body: { versions: { "0.0.2": {} } } },
  ];
  const fetchJson = vi.fn(() =>
    Promise.resolve(responses.shift() ?? { status: 500, body: {} }),
  );
  const sleep = vi.fn(() => Promise.resolve());
  // 実行
  const visible = await waitForPublishedVersion({
    registry: "http://127.0.0.1:1/",
    version: "0.0.2",
    fetchJson,
    intervalMs: 30000,
    timeoutMs: 480000,
    sleep,
    now: createClock(0),
  });
  // 検証
  expect(visible).toBe(true);
  expect(sleep).toHaveBeenCalledTimes(1);
  expect(sleep).toHaveBeenCalledWith(30000);
});

// 上限を超えたら待たない（正常系）
test("test_wait_for_published_version_when_timeout", async () => {
  // 準備
  const { waitForPublishedVersion } = await loadPackage();
  const fetchJson = vi.fn(() =>
    Promise.resolve({ status: 404, body: { error: "Not found" } }),
  );
  const intervalMs = 30000;
  const timeoutMs = 480000;
  // 実行
  const visible = await waitForPublishedVersion({
    registry: "http://127.0.0.1:1/",
    version: "0.0.2",
    fetchJson,
    intervalMs,
    timeoutMs,
    sleep: () => Promise.resolve(),
    now: createClock(intervalMs),
  });
  // 検証
  expect(visible).toBe(false);
  expect(fetchJson.mock.calls.length).toBeLessThanOrEqual(
    timeoutMs / intervalMs + 1,
  );
});

// 照会の失敗は投げる（異常系）
test("test_wait_for_published_version_when_error", async () => {
  // 準備
  const { waitForPublishedVersion } = await loadPackage();
  const fetchJson = () => Promise.resolve({ status: 500, body: {} });
  // 実行・検証
  await expect(
    waitForPublishedVersion({
      registry: "http://127.0.0.1:1/",
      version: "0.0.2",
      fetchJson,
      intervalMs: 30000,
      timeoutMs: 480000,
      sleep: () => Promise.resolve(),
      now: createClock(0),
    }),
  ).rejects.toThrow("500");
});

/** 照会が受けた上限を記録し、1 回目は時間切れになり、2 回目は公開済みのバージョンを返却する registry と時計の代役を作る */
const createStalledRegistry = async () => {
  const { TimeoutError } = await import("../../../src/shared/timeout.logic.ts");
  let clock = 0;
  const timeouts: Array<number | undefined> = [];
  return {
    timeouts,
    options: {
      registry: "http://127.0.0.1:1/",
      version: "0.0.2",
      intervalMs: 30000,
      fetchJson: ({ timeoutMs }: { timeoutMs?: number }) => {
        timeouts.push(timeoutMs);
        if (timeouts.length === 1) {
          clock += timeoutMs ?? 0;
          return Promise.reject(
            new TimeoutError({ limit: { sec: 60, key: "FETCH_TIMEOUT_MS" } }),
          );
        }
        return Promise.resolve({
          status: 200,
          body: { versions: { "0.0.2": {} } },
        });
      },
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
    },
  };
};

// 照会 1 回の上限が外側の残り時間を超えず、時間切れの照会の後も上限まで続ける（異常系）
test("test_wait_for_published_version_when_stalled", async () => {
  // 準備
  const { waitForPublishedVersion } = await loadPackage();
  const { options, timeouts } = await createStalledRegistry();
  // 実行
  const visible = await waitForPublishedVersion({
    ...options,
    timeoutMs: 120000,
  });
  // 検証
  expect(visible).toBe(true);
  expect(timeouts).toEqual([60000, 30000]);
});

// 残り時間が無い場合は照会しない（異常系）
test("test_wait_for_published_version_when_no_time_left", async () => {
  // 準備
  const { waitForPublishedVersion } = await loadPackage();
  const { options, timeouts } = await createStalledRegistry();
  // 実行
  const visible = await waitForPublishedVersion({
    ...options,
    timeoutMs: 90000,
  });
  // 検証
  expect(visible).toBe(false);
  expect(timeouts).toHaveLength(1);
});

/** サイトの設定の見本（コメントと他のキーを持つ） */
const SITE_CONFIG = `# GitHub Pages 用 Jekyll 設定
title: mdmark

# 配布物のバージョン
mdmark:
  version: "0.15.0-develop.gaaaaaaa"

markdown: kramdown
`;

// 既存の値のみを書き換える（正常系）
test("test_write_site_version", async () => {
  // 準備
  const { writeSiteVersion } = await loadPackage();
  const dir = await makeTempDir();
  const configPath = join(dir, "_config.yml");
  await writeFile(configPath, SITE_CONFIG);
  // 実行
  const changed = writeSiteVersion({
    configPath,
    version: "0.16.0-develop.gbbbbbbb",
  });
  // 検証
  expect(changed).toBe(true);
  const written = await readFile(configPath, "utf8");
  expect(written).toBe(
    SITE_CONFIG.replace(
      '  version: "0.15.0-develop.gaaaaaaa"',
      '  version: "0.16.0-develop.gbbbbbbb"',
    ),
  );
});

// キーが無ければ追加する（正常系）
test("test_write_site_version_when_missing", async () => {
  // 準備
  const { writeSiteVersion } = await loadPackage();
  const dir = await makeTempDir();
  const configPath = join(dir, "_config.yml");
  const original = "title: mdmark\nmarkdown: kramdown\n";
  await writeFile(configPath, original);
  // 実行
  const changed = writeSiteVersion({ configPath, version: "0.16.0" });
  // 検証
  expect(changed).toBe(true);
  const written = await readFile(configPath, "utf8");
  expect(written.startsWith(original)).toBe(true);
  expect(written.endsWith('mdmark:\n  version: "0.16.0"\n')).toBe(true);
  const { parse } = await import("yaml");
  expect(parse(written)).toMatchObject({ mdmark: { version: "0.16.0" } });
});

// 同じ値なら書き込まない（正常系）
test("test_write_site_version_when_unchanged", async () => {
  // 準備
  const { writeSiteVersion } = await loadPackage();
  const { stat } = await import("node:fs/promises");
  const dir = await makeTempDir();
  const configPath = join(dir, "_config.yml");
  await writeFile(configPath, SITE_CONFIG);
  const before = await stat(configPath);
  // 実行
  const changed = writeSiteVersion({
    configPath,
    version: "0.15.0-develop.gaaaaaaa",
  });
  // 検証
  expect(changed).toBe(false);
  const after = await stat(configPath);
  expect(after.mtimeMs).toBe(before.mtimeMs);
});

// semver でない値は投げる（異常系）
test("test_write_site_version_when_invalid", async () => {
  // 準備
  const { writeSiteVersion } = await loadPackage();
  const dir = await makeTempDir();
  const configPath = join(dir, "_config.yml");
  await writeFile(configPath, SITE_CONFIG);
  // 実行・検証
  for (const version of ["develop", "../x"]) {
    expect(() => writeSiteVersion({ configPath, version })).toThrow(version);
  }
  expect(await readFile(configPath, "utf8")).toBe(SITE_CONFIG);
});
