import { cp, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

// リポジトリの直下
const REPO_ROOT = resolve(import.meta.dirname, "../..");

// `plugin/` の中の、ビルドが記載する生成物（写さない）
const PLUGIN_GENERATED = [
  "scripts",
  "bin",
  "templates",
  "guide",
  "THIRD_PARTY_LICENSES.txt",
];

/** 一時の作業ツリーの `package.json` を書き込む。CLI がパッケージの直下を見つける目印になる */
export const writeRootPackageJson = async (root: string): Promise<void> => {
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ type: "module" })}\n`,
  );
};

/** プラグインのビルドが読み込む入力（ガイドの索引を含む `plugin/` の定義・索引が指す `docs/guide/` のページ・取り込まれたパッケージのライセンスの本文）を、一時の作業ツリーへ写す */
export const copyPluginInputs = async (root: string): Promise<void> => {
  await cp(join(REPO_ROOT, "docs", "guide"), join(root, "docs", "guide"), {
    recursive: true,
  });
  await cp(
    join(REPO_ROOT, "scripts", "licenses"),
    join(root, "scripts", "licenses"),
    { recursive: true },
  );
  const source = join(REPO_ROOT, "plugin");
  await cp(source, join(root, "plugin"), {
    recursive: true,
    filter: (path) => {
      const first = relative(source, path).split(sep)[0] ?? "";
      return !PLUGIN_GENERATED.includes(first);
    },
  });
};
