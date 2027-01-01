import * as assert from "node:assert";
import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { LONG_TEST_TIMEOUT_MS } from "../../../tests/timeouts.ts";
import { failureOf } from "../checked.ts";
import { listAt, textAt, valueAt } from "../value-at.ts";
import { REPO_ROOT } from "./helpers.ts";

const execFileAsync = promisify(execFile);

/** 拡張機能の場所 */
const EXTENSION_DIR = join(REPO_ROOT, "vscode");
/** .vsix を作るのにかかる時間の上限（ミリ秒） */
const PACKAGE_TIMEOUT_MS = 180000;

/** `npm --prefix vscode run {script}` を実行し、終了コードと出力を返却する */
const runScript = async ({
  script,
  args = [],
}: {
  script: string;
  args?: string[];
}): Promise<{ code: number; stdout: string; stderr: string }> => {
  try {
    const { stdout, stderr } = await execFileAsync(
      "npm",
      [
        "--prefix",
        "vscode",
        "run",
        script,
        ...(args.length > 0 ? ["--", ...args] : []),
      ],
      {
        cwd: REPO_ROOT,
        timeout: PACKAGE_TIMEOUT_MS,
        // 拡張機能ホストの PATH の先頭は古い Node のことがあるため、テストの入口と同じ Node を先頭にする
        env: {
          ...process.env,
          PATH: `${String(process.env["MDMARK_TEST_NODE_DIR"])}${delimiter}${String(process.env["PATH"])}`,
        },
      },
    );
    return { code: 0, stdout, stderr };
  } catch (error) {
    return failureOf(error);
  }
};

/** .vsix の中のファイルの一覧 */
const listVsix = async (path: string): Promise<string[]> => {
  const { stdout } = await execFileAsync("unzip", ["-Z1", path]);
  return stdout.split("\n").filter((line) => line !== "");
};

/** .vsix の中のファイルを読み込む */
const readVsix = async ({
  path,
  name,
}: {
  path: string;
  name: string;
}): Promise<string> => {
  const { stdout } = await execFileAsync("unzip", ["-p", path, name]);
  return stdout;
};

suite("拡張機能の配布物を作る", () => {
  const vsix = join(EXTENSION_DIR, "mdmark-0.4.7.vsix");

  teardown(async () => {
    await rm(vsix, { force: true });
  });

  // バージョンが合うとき、.vsix を作り、ワークフローが Release に添えた後に Marketplace へ公開する構成になっている（正常系）
  test("test_normal", async function () {
    this.timeout(LONG_TEST_TIMEOUT_MS);
    // 準備
    const manifest: unknown = JSON.parse(
      await readFile(join(EXTENSION_DIR, "package.json"), "utf8"),
    );
    assert.strictEqual(textAt({ value: manifest, path: ["version"] }), "0.4.7");
    // 実行
    const check = await runScript({
      script: "release:check",
      args: ["vscode-v0.4.7"],
    });
    const packaged = await runScript({ script: "package" });
    // 検証
    assert.strictEqual(check.code, 0);
    assert.strictEqual(packaged.code, 0, packaged.stderr);
    const files = await listVsix(vsix);
    const packageJson: unknown = JSON.parse(
      await readVsix({ path: vsix, name: "extension/package.json" }),
    );
    const icon = textAt({ value: packageJson, path: ["icon"] });
    assert.strictEqual(
      textAt({ value: packageJson, path: ["version"] }),
      "0.4.7",
    );
    assert.ok(files.includes(`extension/${icon}`));
    assert.ok(!files.some((name) => name.endsWith(".svg")));
    const vsixManifest = await readVsix({
      path: vsix,
      name: "extension.vsixmanifest",
    });
    assert.ok(
      vsixManifest.includes(
        `Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/${icon}"`,
      ),
      vsixManifest,
    );
    assert.ok(files.some((name) => name.startsWith("extension/dist/")));
    assert.ok(!files.some((name) => name.includes("node_modules/")));
    const workflowText = await readFile(
      join(REPO_ROOT, ".github", "workflows", "vscode-release.yml"),
      "utf8",
    );
    const workflow: unknown = parse(workflowText);
    assert.deepStrictEqual(
      valueAt({ value: workflow, path: ["on", "push", "tags"] }),
      ["vscode-v*"],
    );
    assert.strictEqual(
      valueAt({ value: workflow, path: ["permissions", "contents"] }),
      "write",
    );
    assert.strictEqual(
      valueAt({ value: workflow, path: ["permissions", "id-token"] }),
      "write",
    );
    const runs = listAt({
      value: workflow,
      path: ["jobs", "release", "steps"],
    }).map((step) => {
      const run = valueAt({ value: step, path: ["run"] });
      return typeof run === "string" ? run : "";
    });
    const publish = defined(runs[runs.length - 1]);
    assert.ok(
      publish.startsWith(
        "npm --prefix vscode exec -- vsce publish --oidc --packagePath ",
      ),
      publish,
    );
    assert.ok(publish.includes("vscode/mdmark-"), publish);
    assert.ok(!publish.includes("--skip-duplicate"), publish);
    // 拡張機能のビルドはリポジトリの直下の src/ を読み込むため、.vsix を作る前に直下の依存を入れる
    const rootInstall = runs.findIndex((run) =>
      run.split("\n").some((line) => line.trim() === "npm ci"),
    );
    const packaging = runs.findIndex((run) =>
      run.includes("npm --prefix vscode run package"),
    );
    assert.ok(rootInstall !== -1 && rootInstall < packaging);
    const upload = runs.findIndex((run) => run.includes("gh release upload"));
    assert.ok(upload !== -1 && upload < runs.length - 1);
    assert.ok(!workflowText.includes("secrets."));
  });

  // タグと package.json のバージョンが違うとき、バージョンの比較で止める（異常系）
  test("test_error_when_version_mismatch", async () => {
    // 実行
    const mismatch = await runScript({
      script: "release:check",
      args: ["vscode-v0.5.0"],
    });
    const malformed = await runScript({
      script: "release:check",
      args: ["vscode-0.4.7"],
    });
    // 検証
    assert.strictEqual(mismatch.code, 1);
    assert.ok(mismatch.stderr.includes("0.5.0"));
    assert.ok(mismatch.stderr.includes("0.4.7"));
    assert.strictEqual(malformed.code, 1);
  });
});
