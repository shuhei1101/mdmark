import { stat } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { loadAliases } from "../../src/cli/aliases.ts";
import type { CheckIssue } from "../../src/cli/check.ts";
import { MDMARK_CONFIG_KEYS, type MdmarkConfig } from "../../src/config.ts";
import {
  loadLayeredConfig,
  relativizeConfigPaths,
  resolveSettingsPath,
} from "../../src/config-files.ts";
import type { MdmarkAlias } from "../../src/knowledge/aliases.ts";
import { oneOf } from "../../src/shared/narrow.logic.ts";
import type { PreviewSettings } from "./settings.ts";

/** `mount` に指定しないキー（`assets` は拡張機能が `ConfigLoad.assetsRoot` にして動画・音声のパスを解決するのに使用し、`mount` は読み込まない） */
export const PREVIEW_EXCLUDED_KEYS = [
  "assets",
] as const satisfies ReadonlyArray<keyof MdmarkConfig>;

/** `render` の `config` と書き出す HTML の `config`。値は設定ファイルに記載したままで、中の知らない名前と型の違う値は mdmark が無視する。`libraries`・`html-scripts.url`・`mermaid.url`・`syntax.url` は呼ぶ側が修正し、`colorTheme` は `applyColorTheme`、`colorScheme` は `applyPreviewTheme` が置き換える */
export type PreviewConfig = Omit<
  MdmarkConfig,
  (typeof PREVIEW_EXCLUDED_KEYS)[number]
>;

/** 帯に出す、読み込めない・構造の合わない設定ファイル 1 つ */
export type ConfigProblem = {
  /** 設定ファイルの絶対パス */
  path: string;
  /** YAML として読み込めない行（1 始まり）。構造に合わないときは無い */
  line?: number | undefined;
  /** 設定の構造に合わない最初のキー。YAML として読み込めないときは無い */
  settingKey?: string | undefined;
  /** 誤りの文（ログに出す） */
  message: string;
};

/** `loadConfig` の戻り値 */
export type ConfigLoad = {
  /** 重ねた設定のうち `mount` に指定するキー */
  config: PreviewConfig;
  /** 重ねた設定の `theme` の絶対パス */
  theme?: string | undefined;
  /** 重ねた設定の `extensions` の絶対パス */
  extensions: string[];
  /** 重ねた設定ファイルの絶対パス（端末の設定 → 上 → 近い） */
  files: string[];
  /** 最も近い `mdmark.config.yaml`（`mdmark.configPath` を記載したときはそのファイル）の絶対パス */
  nearest?: string | undefined;
  /** 重ねた設定の `assets.root` の絶対パス。`mount` には指定しない */
  assetsRoot?: string | undefined;
  /** 読み込めない・構造の合わない最初の設定ファイル */
  problem?: ConfigProblem | undefined;
  /** 重ねた設定の `aliases` から作ったエイリアス。`aliases` が無いときは持たない */
  aliases?: MdmarkAlias[] | undefined;
  /** エイリアスを作ったときのずれ */
  aliasIssues: CheckIssue[];
  /** `aliases` の行の `paths` に該当した YAML の絶対パス */
  aliasFiles: string[];
};

/** ファイルがあるか */
export const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

/** テキストのファイルを読み込む関数。ファイルが無ければ `code` が `ENOENT` の例外を投げる */
export type ReadTextFile = (path: string) => Promise<string>;

/** `mdmark.openConfig` が「作成」で記載する YAML。キーを記載せず、記載方法をコメントで示す */
export const CONFIG_TEMPLATE = `# mdmark の設定。端末の設定（~/.config/mdmark/settings.yaml）に重ねて読み込みます。端末の設定の config.cascade を true にすると、上のフォルダの mdmark.config.yaml も重ねます

# 機能のオン・オフ（使用するときは次の 2 行の # を削除する）
# features:
#   callout: false

# 外部ライブラリのモジュール。相対パスはこのファイルのあるフォルダから（使用するときは次の 2 行の # を削除する）
# libraries:
#   my-chart: ./libs/my-chart.js

# 右側の目次の出し方。hover か fixed（使用するときは次の 2 行の # を削除する）
# side-toc:
#   mode: fixed

# 配色のテーマ。dev-swiss・theme-paper・theme-slate・theme-contrast のどれか。VS Code の設定 mdmark.colorTheme が空でないときはそちらが優先（使用するときは次の 1 行の # を削除する）
# colorTheme: theme-paper

# 利用側の CSS。相対パスはこのファイルのあるフォルダから（使用するときは次の 1 行の # を削除する）
# theme: ./theme.css

# 拡張のモジュール。相対パスはこのファイルのあるフォルダから（使用するときは次の 2 行の # を削除する）
# extensions:
#   - ./extensions/example.js
`;

/** ライブラリ本体が `html-scripts.url`・`mermaid.url`・`syntax.url` を省いたときに読み込む URL の origin */
const DEFAULT_HTML_SCRIPTS_ORIGIN = "https://cdn.jsdelivr.net";

/** `http:`・`https:` の URL か */
const HTTP_URL_PATTERN = /^https?:/i;

/** 値がマップ（配列でも `null` でもないオブジェクト）か */
const isMap = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null && !Array.isArray(value);
};

/** `mdmark.configPath` が相対パスなら基準のフォルダから解決し、絶対パスならそのまま返却する */
export const resolveConfigPath = (options: {
  /** `mdmark.configPath` */
  configPath: string;
  /** Markdown を含むワークスペースのフォルダ（ワークスペースの外の Markdown は Markdown のフォルダ）の絶対パス */
  baseDir: string;
}): string => {
  const { configPath, baseDir } = options;
  return isAbsolute(configPath) ? configPath : resolve(baseDir, configPath);
};

/** `mount` に指定するキー */
export const PREVIEW_KEYS: ReadonlyArray<keyof PreviewConfig> =
  MDMARK_CONFIG_KEYS.filter(
    (key): key is keyof PreviewConfig => !oneOf(PREVIEW_EXCLUDED_KEYS)(key),
  );

/** `PreviewConfig` のキーのうち、値の型が文字列のキー */
type PreviewStringKey = {
  [K in keyof PreviewConfig]-?: NonNullable<PreviewConfig[K]> extends string
    ? K
    : never;
}[keyof PreviewConfig];

/** 値が文字列のキー。キーの過不足は `satisfies` の型の検査で止める */
const PREVIEW_STRING_KEY_SET = {
  colorTheme: true,
  colorScheme: true,
} as const satisfies Record<PreviewStringKey, true>;

/** 値が文字列のときだけ取り出すキー。ほかのキーは値がマップのときだけ取り出す */
const PREVIEW_STRING_KEYS: ReadonlyArray<string> = Object.keys(
  PREVIEW_STRING_KEY_SET,
);

/** 重ねた設定から `PREVIEW_KEYS` のキーを、`PREVIEW_STRING_KEYS` は値が文字列のときだけ、ほかは値がマップのときだけ取り出す */
const pickPreviewConfig = (config: Record<string, unknown>): PreviewConfig => {
  const picked: Record<string, unknown> = {};
  for (const key of PREVIEW_KEYS) {
    const value = config[key];
    const keep = PREVIEW_STRING_KEYS.includes(key)
      ? typeof value === "string"
      : isMap(value);
    if (keep) {
      picked[key] = value;
    }
  }
  return picked satisfies PreviewConfig;
};

/** ライブラリ本体の `loadLayeredConfig` で設定を重ねて読み込み、`ConfigLoad` にする。設定ファイルが 1 つも無ければ端末の設定だけで返却する */
export const loadConfig = async (options: {
  /** Markdown のフォルダ */
  cwd: string;
  /** `mdmark.configPath` */
  configPath: string;
  /** 設定ファイルの場所を決める基準のフォルダ */
  baseDir: string;
  /** プレビューか書き出しか */
  purpose: "preview" | "export";
  /** 環境変数 */
  env: Record<string, string | undefined>;
  /** ホームのフォルダ */
  home: string;
  /** 読み込む関数 */
  readFile: ReadTextFile;
  /** ファイルがあるかを確認する関数 */
  isFile: (path: string) => Promise<boolean>;
}): Promise<ConfigLoad> => {
  let explicit: string | undefined;
  let isFile = options.isFile;
  if (options.configPath !== "") {
    const path = resolveConfigPath(options);
    if (await options.isFile(path)) {
      explicit = path;
    } else {
      // 記載したファイルが無いときは上へ探さず、端末の設定だけを重ねる
      isFile = async () => false;
    }
  }
  const layered = await loadLayeredConfig({
    cwd: options.cwd,
    explicit,
    purpose: options.purpose,
    env: options.env,
    home: options.home,
    readFile: options.readFile,
    isFile,
    explicitName: "mdmark.configPath",
  });
  const config: Record<string, unknown> = layered.config;
  const first = layered.issues[0];
  const problem: ConfigProblem | undefined = layered.unreadable
    ? { ...layered.unreadable }
    : first
      ? { path: first.file, settingKey: first.where, message: first.message }
      : undefined;
  const assets = config.assets;
  const aliasResult =
    config.aliases !== undefined
      ? await loadConfigAliases({
          layered,
          settingsPath: resolveSettingsPath(options),
        })
      : { aliases: undefined, issues: [], files: [] };
  return {
    config: pickPreviewConfig(config),
    theme: typeof config.theme === "string" ? config.theme : undefined,
    extensions: Array.isArray(config.extensions)
      ? config.extensions.filter(
          (path): path is string => typeof path === "string",
        )
      : [],
    files: layered.files.map((file) => file.path),
    nearest: layered.nearest,
    assetsRoot:
      isMap(assets) && typeof assets.root === "string"
        ? assets.root
        : undefined,
    problem,
    aliases: aliasResult.aliases,
    aliasIssues: aliasResult.issues,
    aliasFiles: aliasResult.files,
  };
};

/** 重ねた設定の `aliases` からエイリアスを作る。基準の設定ファイルは最も近い `mdmark.config.yaml`、無ければ端末の設定ファイル */
const loadConfigAliases = async (options: {
  layered: Awaited<ReturnType<typeof loadLayeredConfig>>;
  settingsPath: string;
}): ReturnType<typeof loadAliases> => {
  const { layered, settingsPath } = options;
  const path = layered.nearest ?? settingsPath;
  const dir = dirname(path);
  return loadAliases({
    path,
    dir,
    config: relativizeConfigPaths({ config: layered.config, dir }),
  });
};

/** `http:`・`https:` の URL はそのまま、それ以外の文字列は設定ファイルのフォルダから解決した絶対パスを `toUrl` で URL にして返却する。文字列でない値はそのまま指定する */
export const resolveLibraries = (options: {
  /** 取り出した `libraries` */
  libraries: NonNullable<MdmarkConfig["libraries"]>;
  /** 設定ファイルのあるフォルダ */
  configDir: string;
  /** 絶対パスを読み込める URL にする関数 */
  toUrl: (path: string) => string;
}): NonNullable<MdmarkConfig["libraries"]> => {
  const { libraries, configDir, toUrl } = options;
  return Object.fromEntries(
    Object.entries(libraries).map(([name, value]) => {
      if (HTTP_URL_PATTERN.test(value)) {
        return [name, value];
      }
      return [name, toUrl(resolve(configDir, value))];
    }),
  );
};

/** `html-scripts.url` が `http:`・`https:` でない文字列なら、設定ファイルのフォルダから解決した絶対パスを `toUrl` で URL にして返却する */
export const resolveHtmlScripts = (options: {
  /** 取り出した `html-scripts` */
  htmlScripts: NonNullable<MdmarkConfig["html-scripts"]>;
  /** 設定ファイルのあるフォルダ */
  configDir: string;
  /** 絶対パスを読み込める URL にする関数 */
  toUrl: (path: string) => string;
}): NonNullable<MdmarkConfig["html-scripts"]> => {
  const { htmlScripts, configDir, toUrl } = options;
  const { url } = htmlScripts;
  if (typeof url !== "string" || HTTP_URL_PATTERN.test(url)) {
    return htmlScripts;
  }
  return { ...htmlScripts, url: toUrl(resolve(configDir, url)) };
};

/** `mermaid.url` が `http:`・`https:` でない文字列なら、設定ファイルのフォルダから解決した絶対パスを `toUrl` で URL にして返却する（`resolveHtmlScripts` と同じ修正方法） */
export const resolveMermaid = (options: {
  /** 取り出した `mermaid` */
  mermaid: NonNullable<MdmarkConfig["mermaid"]>;
  /** 設定ファイルのあるフォルダ */
  configDir: string;
  /** 絶対パスを読み込める URL にする関数 */
  toUrl: (path: string) => string;
}): NonNullable<MdmarkConfig["mermaid"]> => {
  const { mermaid, configDir, toUrl } = options;
  const { url } = mermaid;
  if (typeof url !== "string" || HTTP_URL_PATTERN.test(url)) {
    return mermaid;
  }
  return { ...mermaid, url: toUrl(resolve(configDir, url)) };
};

/** `syntax.url` が `http:`・`https:` でない文字列なら、設定ファイルのフォルダから解決した絶対パスを `toUrl` で URL にし、末尾に `/` を付けて返却する（`resolve` と `asWebviewUri` が末尾の `/` を削除するため） */
export const resolveSyntax = (options: {
  /** 取り出した `syntax` */
  syntax: NonNullable<MdmarkConfig["syntax"]>;
  /** 設定ファイルのあるフォルダ */
  configDir: string;
  /** 絶対パスを読み込める URL にする関数 */
  toUrl: (path: string) => string;
}): NonNullable<MdmarkConfig["syntax"]> => {
  const { syntax, configDir, toUrl } = options;
  const { url } = syntax;
  if (typeof url !== "string" || HTTP_URL_PATTERN.test(url)) {
    return syntax;
  }
  const resolved = toUrl(resolve(configDir, url));
  return { ...syntax, url: resolved.endsWith("/") ? resolved : `${resolved}/` };
};

/** `libraries` の値と `html-scripts.url`・`mermaid.url`・`syntax.url`（文字列でなければライブラリ本体の既定の URL）のうち `http:`・`https:` の URL の origin を、重なりを除いて返却する */
export const libraryOrigins = (settings: {
  libraries: MdmarkConfig["libraries"];
  htmlScripts?: MdmarkConfig["html-scripts"];
  mermaid?: MdmarkConfig["mermaid"];
  syntax?: MdmarkConfig["syntax"];
}): string[] => {
  const { libraries, htmlScripts, mermaid, syntax } = settings;
  const origins = new Set<string>();
  const urlOrDefault = (setting?: { url?: unknown }): string =>
    typeof setting?.url === "string"
      ? setting.url
      : DEFAULT_HTML_SCRIPTS_ORIGIN;
  for (const value of [
    ...Object.values(libraries ?? {}),
    urlOrDefault(htmlScripts),
    urlOrDefault(mermaid),
    urlOrDefault(syntax),
  ]) {
    if (typeof value === "string" && HTTP_URL_PATTERN.test(value)) {
      // 読み込めない URL は CSP に追加しない（読み込みは mdmark が通知ブロックにする）
      const origin = URL.canParse(value) ? new URL(value).origin : undefined;
      if (origin !== undefined && origin !== "null") {
        origins.add(origin);
      }
    }
  }
  return [...origins];
};

/** `mdmark.colorTheme` が空でなければ、設定ファイルから取り出した設定の `colorTheme` をその値に置き換えた設定を返却する。空のときは `config` をそのまま返却し、指定された `config` は書き換えない */
export const applyColorTheme = (options: {
  /** 設定ファイルから取り出した設定 */
  config: PreviewConfig;
  /** `readSettings` の `colorTheme` */
  colorTheme: PreviewSettings["colorTheme"];
}): PreviewConfig => {
  const { config, colorTheme } = options;
  return colorTheme === "" ? config : { ...config, colorTheme };
};

/** `mdmark.preview.theme` が `light`・`dark` なら、設定から `colorScheme` を除いた設定を返却する。`auto` のときは `config` をそのまま返却し、指定された `config` は書き換えない（プレビューだけが経由し、書き出しは経由しない） */
export const applyPreviewTheme = (options: {
  /** `applyColorTheme` の後の設定 */
  config: PreviewConfig;
  /** `readSettings` の `theme` */
  theme: PreviewSettings["theme"];
}): PreviewConfig => {
  const { config, theme } = options;
  if (theme === "auto") {
    return config;
  }
  const { colorScheme: _colorScheme, ...rest } = config;
  return rest;
};
