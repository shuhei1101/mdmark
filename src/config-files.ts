import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse, YAMLParseError } from "yaml";
import { validateAliasRows } from "./cli/alias-schema.ts";
import type { CheckIssue } from "./cli/check.ts";
import { isLocalVersion } from "./cli/versions.ts";
import {
  MARK_NAME_PATTERN,
  type MdmarkConfig,
  MEDIA_PERCENT_PATTERN,
} from "./config.ts";
import type { ServeTimeouts } from "./plugin/setup/paths.ts";
import { errorCodeOf, isRecord } from "./shared/narrow.logic.ts";
import {
  DEFAULT_TIMEOUTS_SEC,
  isTimeoutSec,
  TIMEOUT_RANGE_SEC,
} from "./shared/timeout.logic.ts";

/** `mdmark build` が読み込む設定の `build` */
export type BuildConfig = {
  /** まとめる Markdown の glob */
  include: string[];
  /** `include` に該当した文書から除外する glob */
  exclude?: string[];
  /** 用語集の表を持つ文書のパス */
  glossary?: string[];
  /** 最初に開く文書のパス */
  entry?: string;
  /** 書き出す HTML のパス */
  out: string;
};

/** `MdmarkConfig` に CLI だけが読み込むキーを追加した設定 */
export type CliConfig = MdmarkConfig & {
  /** この設定・索引・文書が合わせてある mdmark のバージョン */
  version?: string;
  /** 索引の YAML のパス */
  index?: string;
  /** 書き出しに埋める利用側の CSS のパス */
  theme?: string;
  /** 書き出しに埋める拡張のモジュールのパス */
  extensions?: string[];
  /** まとめる設定 */
  build?: BuildConfig;
  /** `mdmark check` の設定 */
  check?: CheckConfig;
  /** エイリアスの元の行の並び。Schema に合わない行は `null` */
  aliases?: unknown[];
};

/** `mdmark check` が読み込む設定の `check` */
export type CheckConfig = {
  /** 知らないマーカーとして通知しないマーカーの名前の並び */
  ignore?: string[];
  /** 記法を含む純粋な `.md` に、拡張子を `.mark.md` に変えるよう提案するか（省略時は提案する） */
  suggestMarkExtension?: boolean;
  /** map の範囲の点検 */
  map?: {
    /** `id:` で始まるノードのリンク先（`skip` は点検せず、`warn` は利用側の関数を指定せずに描いた場合と同じ警告を出す。省略時は `skip`） */
    idLinks?: { mode?: "skip" | "warn" };
  };
};

/** 値が文字列だけの並びか */
const isStringArray = (value: unknown): value is string[] => {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
};

/** 設定のずれ 1 件を作る */
const schemaIssue = ({
  file,
  where,
  message,
}: {
  file: string;
  where: string;
  message: string;
}): CheckIssue => {
  return { file, where, kind: "schema", message };
};

/** `build` のキー 1 つを検め、合わなければ通知する場所と文言を返却する */
type BuildRule = (
  value: Record<string, unknown>,
) => { where: string; message: string } | undefined;

/** `build` のキーの検め方を、検める順に並べた表 */
const BUILD_RULES: BuildRule[] = [
  ({ include }) => {
    if (include === undefined) {
      return {
        where: "build",
        message:
          "`build.include` がありません。まとめる Markdown の glob を記載してください。",
      };
    }
    return isStringArray(include) && include.length > 0
      ? undefined
      : {
          where: "build.include",
          message:
            "`build.include` は 1 つ以上の glob の並びで記載してください。",
        };
  },
  ({ out }) => {
    if (out === undefined) {
      return {
        where: "build",
        message:
          "`build.out` がありません。書き出す HTML のパスを記載してください。",
      };
    }
    return typeof out === "string" && out.endsWith(".html")
      ? undefined
      : {
          where: "build.out",
          message: "`build.out` は拡張子 `.html` のパスで記載してください。",
        };
  },
  ...(["exclude", "glossary"] as const).map(
    (key): BuildRule =>
      (value) =>
        value[key] === undefined || isStringArray(value[key])
          ? undefined
          : {
              where: `build.${key}`,
              message: `\`build.${key}\` は文字列の並びで記載してください。`,
            },
  ),
  ({ entry }) =>
    entry === undefined || typeof entry === "string"
      ? undefined
      : {
          where: "build.entry",
          message: "`build.entry` は文書のパスの文字列で記載してください。",
        },
];

/** `build` の構造を検め、合うときだけ `build` を返却する。合わないところは `issues` に追加する */
const validateBuild = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): BuildConfig | undefined => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "build",
        message: "`build` はキーと値で記載してください。",
      }),
    );
    return undefined;
  }
  const before = issues.length;
  for (const rule of BUILD_RULES) {
    const found = rule(value);
    if (found) {
      issues.push(
        schemaIssue({ file, where: found.where, message: found.message }),
      );
    }
  }
  return issues.length === before && isBuildConfig(value) ? value : undefined;
};

/** `build` の値が、`BUILD_RULES` の全ての決まりに合うか */
const isBuildConfig = (value: Record<string, unknown>): value is BuildConfig =>
  BUILD_RULES.every((rule) => rule(value) === undefined);

/** 設定のキーの値を検めた結果。`value` があればその値で残し、`undefined` なら設定から取り除く */
type KeyChecked = { value: unknown } | undefined;

/** 設定のキー 1 つの値を検める。合わないところは `at.issues` に追加する */
type KeyValidator = (args: {
  value: unknown;
  at: { key: string; file: string; issues: CheckIssue[] };
}) => KeyChecked;

/** 値が型に合えば残し、合わなければ `message` を通知して取り除く検め方 */
const typed = ({
  test,
  message,
}: {
  test: (value: unknown) => boolean;
  message: string;
}): KeyValidator => {
  return ({ value, at: { key, file, issues } }) => {
    if (test(value)) {
      return { value };
    }
    issues.push(schemaIssue({ file, where: key, message }));
    return undefined;
  };
};

/** 真偽を返却する検め方から、合えば値をそのまま残す検め方を作る */
const kept = (
  valid: (args: {
    value: unknown;
    file: string;
    issues: CheckIssue[];
  }) => boolean,
): KeyValidator => {
  return ({ value, at: { file, issues } }) =>
    valid({ value, file, issues }) ? { value } : undefined;
};

/** 合うときだけ検めた値を返却する検め方から、検めた値に置き換える検め方を作る */
const replaced = (
  validate: (args: {
    value: unknown;
    file: string;
    issues: CheckIssue[];
  }) => unknown,
): KeyValidator => {
  return ({ value, at: { file, issues } }) => {
    const checked = validate({ value, file, issues });
    return checked === undefined ? undefined : { value: checked };
  };
};

/** `features` を検め、真偽の機能だけを残す */
const validateFeatures: KeyValidator = ({ value, at: { file, issues } }) => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "features",
        message: "`features` は機能名と true / false で記載してください。",
      }),
    );
    return undefined;
  }
  const features: Record<string, boolean> = {};
  for (const [name, enabled] of Object.entries(value)) {
    if (typeof enabled === "boolean") {
      features[name] = enabled;
    } else {
      issues.push(
        schemaIssue({
          file,
          where: `features.${name}`,
          message: `\`features.${name}\` は true か false で記載してください。`,
        }),
      );
    }
  }
  return { value: features };
};

/** `libraries` を検め、マーカーの名前と URL の行だけを残す */
const validateLibraries: KeyValidator = ({ value, at: { file, issues } }) => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "libraries",
        message: "`libraries` はマーカーの名前と URL で記載してください。",
      }),
    );
    return undefined;
  }
  const libraries: Record<string, string> = {};
  for (const [name, url] of Object.entries(value)) {
    if (!MARK_NAME_PATTERN.test(name) || typeof url !== "string") {
      issues.push(
        schemaIssue({
          file,
          where: `libraries.${name}`,
          message: `\`libraries.${name}\` は、英小文字で始まるマーカーの名前と URL の文字列で記載してください。`,
        }),
      );
    } else {
      libraries[name] = url;
    }
  }
  return { value: libraries };
};

/** `aliases` を検め、Schema に合わない行を `null` にした並びにする */
const validateAliases: KeyValidator = ({ value, at: { file, issues } }) => {
  if (!Array.isArray(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "aliases",
        message: "`aliases` はエイリアスの元の行の並びで記載してください。",
      }),
    );
    return undefined;
  }
  const checked = validateAliasRows({ rows: value, file });
  issues.push(...checked.issues);
  return { value: checked.rows };
};

/** 文字列か */
const isString = (value: unknown): boolean => typeof value === "string";

/** 読み込んだ値を `schemas/mdmark.config.schema.json` と同じ構造で検め、合うところだけを残した設定と、合わないところごとの `schema` のずれを返却する */
export const validateConfig = ({
  raw,
  file,
}: {
  raw: unknown;
  file: string;
}): {
  config: CliConfig;
  issues: CheckIssue[];
} => {
  const issues: CheckIssue[] = [];
  if (!isRecord(raw)) {
    issues.push(
      schemaIssue({
        file,
        where: "",
        message: `${file} が空か、キーと値の構造ではありません。設定のキーを記載してください。`,
      }),
    );
    return { config: {}, issues };
  }
  // 知らないキーは拒まず、そのまま残す
  const config: Record<string, unknown> = { ...raw };
  for (const [key, validate] of CONFIG_KEY_VALIDATORS) {
    if (raw[key] === undefined) {
      continue;
    }
    const checked = validate({ value: raw[key], at: { key, file, issues } });
    if (checked) {
      config[key] = checked.value;
    } else {
      Reflect.deleteProperty(config, key);
    }
  }
  return { config: config satisfies CliConfig, issues };
};

/** 設定の `map` を検める。オブジェクトでなければ `schema` のずれを追加して `false` を返却する（値はここでは拒まず設定に残し、`mdmark check` が点検する） */
const isValidMap = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (isRecord(value)) return true;
  issues.push(
    schemaIssue({
      file,
      where: "map",
      message:
        "`map` は `node_fit`・`url_state`・`kinds`・`lines` を持つキーと値で記載してください。",
    }),
  );
  return false;
};

/** 設定の `tooltips` を検める。キーと値の構造でなければ、`placement`・`diagramPlacement` が `top` と `bottom` のどちらでもなければ、`schema` のずれを追加して `false` を返却する */
const isValidTooltips = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "tooltips",
        message:
          "`tooltips` は `placement`・`diagramPlacement` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  let valid = true;
  for (const key of ["placement", "diagramPlacement"] as const) {
    const placement = value[key];
    if (
      placement !== undefined &&
      placement !== "top" &&
      placement !== "bottom"
    ) {
      issues.push(
        schemaIssue({
          file,
          where: `tooltips.${key}`,
          message: `\`tooltips.${key}\` は \`top\` か \`bottom\` で記載してください。`,
        }),
      );
      valid = false;
    }
  }
  return valid;
};

/** 設定の `labels` を検める。キーと値の構造でなければ、`paramCopy` が空でない文字列でなければ、`schema` のずれを追加して `false` を返却する（知らないキーは拒まない） */
const isValidLabels = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "labels",
        message: "`labels` は部品の文言のキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (
    value["paramCopy"] !== undefined &&
    (typeof value["paramCopy"] !== "string" || value["paramCopy"] === "")
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "labels.paramCopy",
        message: "`labels.paramCopy` は空でない文字列で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `side-toc` を検める。キーと値の構造でなければ、`mode` が `hover` と `fixed` のどちらでもなければ、`schema` のずれを追加して `false` を返却する */
const isValidSideToc = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "side-toc",
        message: "`side-toc` は `mode` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (
    value["mode"] !== undefined &&
    value["mode"] !== "hover" &&
    value["mode"] !== "fixed"
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "side-toc.mode",
        message: "`side-toc.mode` は `hover` か `fixed` で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `media` を検める。キーと値の構造でなければ、`width`・`max-height` が `MEDIA_PERCENT_PATTERN` に合う文字列でなければ、`schema` のずれを追加して `false` を返却する */
const isValidMedia = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "media",
        message: "`media` は `width` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  for (const [key, example] of [
    ["width", "50%"],
    ["max-height", "60%"],
  ] as const) {
    const given = value[key];
    if (
      given !== undefined &&
      !(typeof given === "string" && MEDIA_PERCENT_PATTERN.test(given))
    ) {
      issues.push(
        schemaIssue({
          file,
          where: `media.${key}`,
          message: `\`media.${key}\` は \`1%\`〜\`100%\` の整数の %（例 \`${example}\`）で記載してください。`,
        }),
      );
      return false;
    }
  }
  return true;
};

/** 設定の `code` を検める。キーと値の構造でなければ、`wrap` が真偽値でなければ、`schema` のずれを追加して `false` を返却する */
const isValidCode = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "code",
        message: "`code` は `wrap` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (value["wrap"] !== undefined && typeof value["wrap"] !== "boolean") {
    issues.push(
      schemaIssue({
        file,
        where: "code.wrap",
        message: "`code.wrap` は `true` か `false` で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `table` を検める。キーと値の構造でなければ、`pin` が `each` と `through` のどちらでもなければ、`pin_default` が真偽値でなければ、`long_column_min` が 0 より大きい有限の数でなければ、`column_max_ratio` が 0 より大きく 1 以下の数でなければ、`schema` のずれを追加して `false` を返却する */
const isValidTable = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "table",
        message: "`table` は `pin` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (
    value["pin"] !== undefined &&
    value["pin"] !== "each" &&
    value["pin"] !== "through"
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "table.pin",
        message: "`table.pin` は `each` か `through` で記載してください。",
      }),
    );
    return false;
  }
  if (!isValidPinDefault({ value: value["pin_default"], file, issues })) {
    return false;
  }
  const min = value["long_column_min"];
  if (
    min !== undefined &&
    (typeof min !== "number" || !Number.isFinite(min) || min <= 0)
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "table.long_column_min",
        message:
          "`table.long_column_min` は 0 より大きい数で記載してください。",
      }),
    );
    return false;
  }
  return isValidColumnMaxRatio({
    value: value["column_max_ratio"],
    file,
    issues,
  });
};

/** 設定の `table.column_max_ratio` を検める。あって 0 より大きく 1 以下の数でなければ、`schema` のずれを追加して `false` を返却する */
const isValidColumnMaxRatio = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (
    value !== undefined &&
    (typeof value !== "number" || !(value > 0 && value <= 1))
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "table.column_max_ratio",
        message:
          "`table.column_max_ratio` は 0 より大きく 1 以下の数で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `table.pin_default` を検める。あって真偽値でなければ、`schema` のずれを追加して `false` を返却する */
const isValidPinDefault = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (value === undefined || typeof value === "boolean") {
    return true;
  }
  issues.push(
    schemaIssue({
      file,
      where: "table.pin_default",
      message: "`table.pin_default` は `true` か `false` で記載してください。",
    }),
  );
  return false;
};

/** 設定の `assets` を検める。キーと値の構造でなければ、`root` が文字列でなければ、`schema` のずれを追加して `false` を返却する */
const isValidAssets = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "assets",
        message: "`assets` は `root` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (value["root"] !== undefined && typeof value["root"] !== "string") {
    issues.push(
      schemaIssue({
        file,
        where: "assets.root",
        message:
          "`assets.root` は設定ファイルのフォルダからのフォルダのパスの文字列で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `syntax` を検める。キーと値の構造でなければ、`url` が文字列でなければ、`schema` のずれを追加して `false` を返却する */
const isValidSyntax = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "syntax",
        message: "`syntax` は `url` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (value["url"] !== undefined && typeof value["url"] !== "string") {
    issues.push(
      schemaIssue({
        file,
        where: "syntax.url",
        message:
          "`syntax.url` は色分けのライブラリの `es/` フォルダの URL かパスの文字列で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `html-scripts` を検める。キーと値の構造でなければ、`url` が文字列でなければ、`schema` のずれを追加して `false` を返却する */
const isValidHtmlScripts = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "html-scripts",
        message: "`html-scripts` は `url` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (value["url"] !== undefined && typeof value["url"] !== "string") {
    issues.push(
      schemaIssue({
        file,
        where: "html-scripts.url",
        message:
          "`html-scripts.url` は変換のライブラリの ES モジュールの URL かパスの文字列で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `mermaid` を検める。キーと値の構造でなければ、`url`・`theme` が文字列でなければ、`themeVariables` がキーと値の構造でなければ、`schema` のずれを追加して `false` を返却する。`theme` の知らない名前は拒まない */
const isValidMermaid = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): boolean => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "mermaid",
        message:
          "`mermaid` は `url`・`theme`・`themeVariables` を持つキーと値で記載してください。",
      }),
    );
    return false;
  }
  if (value["url"] !== undefined && typeof value["url"] !== "string") {
    issues.push(
      schemaIssue({
        file,
        where: "mermaid.url",
        message:
          "`mermaid.url` は mermaid の ES モジュールの URL かパスの文字列で記載してください。",
      }),
    );
    return false;
  }
  if (value["theme"] !== undefined && typeof value["theme"] !== "string") {
    issues.push(
      schemaIssue({
        file,
        where: "mermaid.theme",
        message:
          "`mermaid.theme` は `mdmark` か mermaid のテーマの名前の文字列で記載してください。",
      }),
    );
    return false;
  }
  if (
    value["themeVariables"] !== undefined &&
    !isRecord(value["themeVariables"])
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "mermaid.themeVariables",
        message:
          "`mermaid.themeVariables` は、mermaid のテーマの変数の名前と値のキーと値で記載してください。",
      }),
    );
    return false;
  }
  return true;
};

/** 設定の `check.map` の、読み込めない値の場所と修正方法。読み込める場合は `undefined` */
const findCheckMapProblem = (
  map: unknown,
): { where: string; message: string } | undefined => {
  const usage = "`idLinks.mode` に `skip` か `warn` を指定してください。";
  if (map === undefined) {
    return undefined;
  }
  if (!isRecord(map)) {
    return {
      where: "check.map",
      message: `\`check.map\` はキーと値で記載し、${usage}`,
    };
  }
  const idLinks = map["idLinks"];
  if (idLinks === undefined) {
    return undefined;
  }
  if (!isRecord(idLinks)) {
    return {
      where: "check.map.idLinks",
      message:
        "`check.map.idLinks` はキーと値で記載し、`mode` に `skip` か `warn` を指定してください。",
    };
  }
  const mode = idLinks["mode"];
  return mode === undefined || mode === "skip" || mode === "warn"
    ? undefined
    : {
        where: "check.map.idLinks.mode",
        message:
          "`check.map.idLinks.mode` は `skip` か `warn` で記載してください。",
      };
};

/** 設定の `check` を検める。オブジェクトでなければ `schema` のずれにして `undefined` を返却し、`ignore` はマーカーの名前の書式に合う値だけを残し、真偽値でない `suggestMarkExtension` と、読み込めない `map` を落とす */
const validateCheck = ({
  value,
  file,
  issues,
}: {
  value: unknown;
  file: string;
  issues: CheckIssue[];
}): CheckConfig | undefined => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where: "check",
        message: "`check` は `ignore` を持つキーと値で記載してください。",
      }),
    );
    return undefined;
  }
  if (
    value["suggestMarkExtension"] !== undefined &&
    typeof value["suggestMarkExtension"] !== "boolean"
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "check.suggestMarkExtension",
        message:
          "`check.suggestMarkExtension` は `true` か `false` で記載してください。",
      }),
    );
    const rest = { ...value };
    delete rest["suggestMarkExtension"];
    return validateCheck({ value: rest, file, issues });
  }
  const mapProblem = findCheckMapProblem(value["map"]);
  if (mapProblem) {
    issues.push(schemaIssue({ file, ...mapProblem }));
    const rest = { ...value };
    delete rest["map"];
    return validateCheck({ value: rest, file, issues });
  }
  if (value["ignore"] === undefined) {
    return value satisfies CheckConfig;
  }
  if (!Array.isArray(value["ignore"])) {
    issues.push(
      schemaIssue({
        file,
        where: "check.ignore",
        message: "`check.ignore` はマーカーの名前の並びで記載してください。",
      }),
    );
    const rest = { ...value };
    delete rest["ignore"];
    return rest satisfies CheckConfig;
  }
  const ignore: string[] = [];
  for (const [position, name] of value["ignore"].entries()) {
    if (typeof name === "string" && MARK_NAME_PATTERN.test(name)) {
      ignore.push(name);
    } else {
      issues.push(
        schemaIssue({
          file,
          where: `check.ignore[${String(position)}]`,
          message: `\`check.ignore[${String(position)}]\` は、英小文字で始まり、英小文字・数字・\`-\` が続くマーカーの名前で記載してください。`,
        }),
      );
    }
  }
  return { ...value, ignore };
};

/** 待ちの上限の秒数に記載できる範囲 */
const TIMEOUT_RANGE_TEXT = `${String(TIMEOUT_RANGE_SEC.min)}〜${String(TIMEOUT_RANGE_SEC.max)}`;

/** 待ちの上限の並び `where` を検め、使用できる秒数のキーと、知らないキーを返却する。キーと値の構造でなければ `undefined` を返却する。合わない値はキーごとに 1 件の `schema` のずれを追加する */
const validateTimeoutValues = ({
  value,
  where,
  keys,
  file,
  issues,
}: {
  value: unknown;
  where: string;
  keys: readonly string[];
  file: string;
  issues: CheckIssue[];
}): Record<string, unknown> | undefined => {
  if (!isRecord(value)) {
    issues.push(
      schemaIssue({
        file,
        where,
        message: `\`${where}\` は待ちの上限のキーと秒数で記載してください。`,
      }),
    );
    return undefined;
  }
  const valid = { ...value };
  for (const key of keys) {
    if (value[key] !== undefined && !isTimeoutSec(value[key])) {
      issues.push(
        schemaIssue({
          file,
          where: `${where}.${key}`,
          message: `\`${where}.${key}\` は ${TIMEOUT_RANGE_TEXT} の整数の秒数で記載してください。`,
        }),
      );
      Reflect.deleteProperty(valid, key);
    }
  }
  return valid;
};

/** 設定のキーと検め方を、検める順に並べた表 */
const CONFIG_KEY_VALIDATORS: Array<[string, KeyValidator]> = [
  ["features", validateFeatures],
  ["libraries", validateLibraries],
  [
    "version",
    typed({
      test: isLocalVersion,
      message:
        "`version` は v{MAJOR}.{MINOR}.{PATCH} の構造か develop で記載してください。",
    }),
  ],
  [
    "index",
    typed({
      test: isString,
      message: "`index` はファイルのパスの文字列で記載してください。",
    }),
  ],
  [
    "theme",
    typed({
      test: isString,
      message: "`theme` はファイルのパスの文字列で記載してください。",
    }),
  ],
  // 知らない名前はここでは拒まず、設定に残す（`mdmark check` と書き出しの警告が通知する）
  [
    "colorTheme",
    typed({
      test: isString,
      message: "`colorTheme` はテーマの名前の文字列で記載してください。",
    }),
  ],
  // 知らない値はここでは拒まず、設定に残す（`mdmark check` が通知する）
  [
    "colorScheme",
    typed({
      test: isString,
      message:
        "`colorScheme` は `light`・`dark`・`auto` のどれかの文字列で記載してください。",
    }),
  ],
  [
    "extensions",
    typed({
      test: isStringArray,
      message:
        "`extensions` は拡張のモジュールのパスの並びで記載してください。",
    }),
  ],
  ["build", replaced(validateBuild)],
  ["tooltips", kept(isValidTooltips)],
  ["labels", kept(isValidLabels)],
  ["syntax", kept(isValidSyntax)],
  ["html-scripts", kept(isValidHtmlScripts)],
  ["mermaid", kept(isValidMermaid)],
  ["assets", kept(isValidAssets)],
  ["side-toc", kept(isValidSideToc)],
  ["media", kept(isValidMedia)],
  ["code", kept(isValidCode)],
  ["table", kept(isValidTable)],
  ["map", kept(isValidMap)],
  [
    "timeouts",
    replaced((args) =>
      validateTimeoutValues({
        ...args,
        where: "timeouts",
        keys: Object.keys(DEFAULT_TIMEOUTS_SEC),
      }),
    ),
  ],
  ["aliases", validateAliases],
  ["check", replaced(validateCheck)],
];

/** 設定ファイルの名前 */
export const CONFIG_FILE = "mdmark.config.yaml";

/** `${XDG_CONFIG_HOME:-~/.config}/mdmark/` の下の端末の設定のファイル名 */
export const SETTINGS_FILE = "settings.yaml";

/** `http:`・`https:` の URL か */
const HTTP_PATTERN = /^https?:/i;

/** 重ねた設定ファイル 1 つの場所と層 */
export type ConfigFile = {
  /** 絶対パス */
  path: string;
  /** 端末の設定か、フォルダの `mdmark.config.yaml` か */
  layer: "settings" | "folder";
};

/** `loadLayeredConfig` の戻り値 */
export type LayeredConfig = {
  /** 重ねた設定。相対パスの値はその値を記載した設定ファイルのフォルダから解決した絶対パス */
  config: CliConfig;
  /** 重ねた設定ファイルを重ねた順（端末の設定 → 上 → 近い）に並べたもの */
  files: ConfigFile[];
  /** 最も近い `mdmark.config.yaml` の絶対パス（`explicit` のときはそのパス） */
  nearest: string | undefined;
  /** YAML として読み込めなかった最初の設定ファイル */
  unreadable: { path: string; line: number; message: string } | undefined;
  /** 重ねた設定ファイルごとの `schema` のずれ（`file` は絶対パス） */
  issues: CheckIssue[];
};

/** `explicit` のファイルが無い */
export class ConfigNotFoundError extends Error {
  override name = "ConfigNotFoundError";
}

/** `MDMARK_CONFIG`、無ければ `${XDG_CONFIG_HOME:-{home}/.config}/mdmark/settings.yaml` を返却する */
export const resolveSettingsPath = ({
  env,
  home,
}: {
  env: Record<string, string | undefined>;
  home: string;
}): string => {
  if (env["MDMARK_CONFIG"]) {
    return env["MDMARK_CONFIG"];
  }
  const base = env["XDG_CONFIG_HOME"] || join(home, ".config");
  return join(base, "mdmark", SETTINGS_FILE);
};

/** `cwd` から上へ `mdmark.config.yaml` を探し、上 → 近いの順に返却する */
export const findConfigChain = async ({
  cwd,
  isFile,
  cascade,
}: {
  cwd: string;
  cascade: boolean;
  isFile: (path: string) => Promise<boolean>;
}): Promise<string[]> => {
  const found: string[] = [];
  let dir = cwd;
  for (;;) {
    const path = join(dir, CONFIG_FILE);
    if (await isFile(path)) {
      found.push(path);
      if (!cascade) {
        break;
      }
    }
    const parent = dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return found.reverse();
};

/** パスの値を `dir` から絶対パスにする。URL は替えない */
const absolutize = ({ value, dir }: { value: string; dir: string }): string =>
  HTTP_PATTERN.test(value) || isAbsolute(value) ? value : resolve(dir, value);

/** `dir` の下の絶対パスを `dir` からの相対パス（区切りは `/`）にする。URL と外のパスは替えない */
const relativize = ({ value, dir }: { value: string; dir: string }): string =>
  isAbsolute(value) && isInside({ path: value, dir })
    ? relative(dir, value).split(sep).join("/")
    : value;

/** 設定の値が `url`（`root`）の文字列を持つときだけ、そのパスを `map` で写す */
const mapNestedPath = <T>({
  value,
  key,
  map,
}: {
  value: T;
  key: "url" | "root";
  map: (value: string) => string;
}): T | undefined => {
  if (!isRecord(value) || typeof value[key] !== "string") {
    return undefined;
  }
  return { ...value, [key]: map(value[key]) } satisfies T;
};

/** `build` のパスを `map` で写す */
const mapBuildPaths = ({
  config,
  map,
}: {
  config: BuildConfig;
  map: (value: string) => string;
}): BuildConfig => {
  const build = { ...config };
  build.include = build.include.map(map);
  build.out = map(build.out);
  if (build.exclude) {
    build.exclude = build.exclude.map(map);
  }
  if (build.glossary) {
    build.glossary = build.glossary.map(map);
  }
  if (build.entry !== undefined) {
    build.entry = map(build.entry);
  }
  return build;
};

/** エイリアスの元の行の `paths` を `map` で写す */
const mapAliasPaths = ({
  rows,
  map,
}: {
  rows: unknown[];
  map: (value: string) => string;
}): unknown[] => {
  return rows.map((row) =>
    isRecord(row) && Array.isArray(row["paths"])
      ? {
          ...row,
          paths: row["paths"].map((path: unknown) =>
            typeof path === "string" ? map(path) : path,
          ),
        }
      : row,
  );
};

/** `url`・`root` の文字列を持つ設定のキーと、そのパスのキー */
const NESTED_PATH_KEYS = [
  ["html-scripts", "url"],
  ["mermaid", "url"],
  ["syntax", "url"],
  ["assets", "root"],
] as const;

/** 設定のパスの値（`theme`・`index`・`assets.root`・`build`・`extensions`・`libraries`・`html-scripts.url`・`mermaid.url`・`syntax.url`・`aliases` の `paths`）を `map` で替えた設定を返却する（指定した設定は書き換えない） */
const mapConfigPaths = ({
  config,
  map,
}: {
  config: CliConfig;
  map: (value: string) => string;
}): CliConfig => {
  const result: CliConfig = { ...config };
  if (typeof config.theme === "string") {
    result.theme = map(config.theme);
  }
  if (typeof config.index === "string") {
    result.index = map(config.index);
  }
  if (config.extensions) {
    result.extensions = config.extensions.map(map);
  }
  if (isRecord(config.libraries)) {
    result.libraries = Object.fromEntries(
      Object.entries(config.libraries).map(([name, url]) => [
        name,
        typeof url === "string" ? map(url) : url,
      ]),
    ) satisfies CliConfig["libraries"];
  }
  const nested: Record<string, unknown> = result;
  for (const [key, pathKey] of NESTED_PATH_KEYS) {
    const mapped = mapNestedPath({ value: config[key], key: pathKey, map });
    if (mapped !== undefined) {
      nested[key] = mapped;
    }
  }
  if (config.build) {
    result.build = mapBuildPaths({ config: config.build, map });
  }
  if (config.aliases) {
    result.aliases = mapAliasPaths({ rows: config.aliases, map });
  }
  return result;
};

/** 1 つの層の設定の相対パスの値を、その層のファイルのフォルダから絶対パスにする（指定した設定は書き換えない） */
export const absolutizeConfigPaths = ({
  config,
  dir,
}: {
  config: CliConfig;
  dir: string;
}): CliConfig =>
  mapConfigPaths({
    config,
    map: (value) => absolutize({ value, dir }),
  });

/** 重ねた設定のパスの値のうち `dir` の下のものを `dir` からの相対パスに戻す（CLI が最も近い設定ファイルのフォルダを基準に読み込むため） */
export const relativizeConfigPaths = ({
  config,
  dir,
}: {
  config: CliConfig;
  dir: string;
}): CliConfig =>
  mapConfigPaths({
    config,
    map: (value) => relativize({ value, dir }),
  });

/** 前の値と後の値を重ねる。どちらもマップならキーごとに、それ以外は後の値 */
const mergeValue = ({
  before,
  after,
}: {
  before: unknown;
  after: unknown;
}): unknown => {
  if (!isRecord(before) || !isRecord(after)) {
    return after;
  }
  const merged: Record<string, unknown> = { ...before };
  for (const [key, value] of Object.entries(after)) {
    merged[key] =
      key in merged ? mergeValue({ before: merged[key], after: value }) : value;
  }
  return merged;
};

/** 層を前から順に重ね、マップはキーごとに、それ以外は後の値で置き換える */
export const mergeConfigs = (layers: CliConfig[]): CliConfig =>
  layers.reduce<CliConfig>((...[before, after]) => {
    const merged: CliConfig = { ...before, ...after };
    for (const key of Object.keys(after)) {
      if (key in before) {
        Reflect.set(
          merged,
          key,
          mergeValue({
            before: Reflect.get(before, key),
            after: Reflect.get(after, key),
          }),
        );
      }
    }
    return merged;
  }, {});

/** `path` が `dir` の下にあるか */
const isInside = ({ path, dir }: { path: string; dir: string }): boolean => {
  const rel = relative(dir, path);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

/** 基準のフォルダの中なら相対パス、外ならホームを `~` にしたパスを返却する（区切りは `/`） */
export const displayConfigPath = ({
  path,
  base,
  home,
}: {
  path: string;
  base: string;
  home: string;
}): string => {
  if (isInside({ path, dir: base })) {
    return relative(base, path).split(sep).join("/");
  }
  if (isInside({ path, dir: home })) {
    return `~/${relative(home, path).split(sep).join("/")}`;
  }
  return path.split(sep).join("/");
};

/** 端末の設定の `serve.tmuxSession` に使用できる文字 */
const TMUX_SESSION_PATTERN = /^[A-Za-z0-9_-]+$/;

/** 端末の設定の `serve.timeouts` のキー。過不足は `satisfies` の型の検査で止める */
const SERVE_TIMEOUT_KEYS = {
  startSec: true,
  portReleaseSec: true,
  connectSec: true,
  commandSec: true,
  responseSec: true,
} as const satisfies Record<keyof ServeTimeouts, true>;

/** 端末の設定の `serve` がマップで、`serve.tmuxSession` が英数字・`_`・`-` の文字列か、`serve.timeouts` が待ちの上限のキーと使用できる秒数かを検める */
const validateServeKeys = ({
  raw,
  file,
}: {
  raw: Record<string, unknown>;
  file: string;
}): CheckIssue[] => {
  if (raw["serve"] === undefined) {
    return [];
  }
  if (!isRecord(raw["serve"])) {
    return [
      schemaIssue({
        file,
        where: "serve",
        message: "`serve` は `tmuxSession` を持つキーと値で記載してください。",
      }),
    ];
  }
  const issues: CheckIssue[] = [];
  const session = raw["serve"]["tmuxSession"];
  if (
    session !== undefined &&
    (typeof session !== "string" || !TMUX_SESSION_PATTERN.test(session))
  ) {
    issues.push(
      schemaIssue({
        file,
        where: "serve.tmuxSession",
        message:
          "`serve.tmuxSession` は英数字・`_`・`-` の文字列で記載してください。",
      }),
    );
  }
  if (raw["serve"]["timeouts"] !== undefined) {
    validateTimeoutValues({
      value: raw["serve"]["timeouts"],
      where: "serve.timeouts",
      keys: Object.keys(SERVE_TIMEOUT_KEYS),
      file,
      issues,
    });
  }
  return issues;
};

/** 端末の設定の `config` がマップで、`config.cascade`・`config.applyToExport` が真偽値か、`serve.tmuxSession` が使用できる名前か、`serve.timeouts` が使用できる秒数かを検める */
export const validateSettingsKeys = ({
  raw,
  file,
}: {
  raw: unknown;
  file: string;
}): CheckIssue[] => {
  if (!isRecord(raw)) {
    return [];
  }
  const serveIssues = validateServeKeys({ raw, file });
  if (raw["config"] === undefined) {
    return serveIssues;
  }
  if (!isRecord(raw["config"])) {
    return [
      schemaIssue({
        file,
        where: "config",
        message:
          "`config` は `cascade`・`applyToExport` を持つキーと値で記載してください。",
      }),
      ...serveIssues,
    ];
  }
  const issues: CheckIssue[] = [];
  for (const key of ["cascade", "applyToExport"] as const) {
    const value = raw["config"][key];
    if (value !== undefined && typeof value !== "boolean") {
      issues.push(
        schemaIssue({
          file,
          where: `config.${key}`,
          message: `\`config.${key}\` は true か false で記載してください。`,
        }),
      );
    }
  }
  return [...issues, ...serveIssues];
};

/** 読み込んだ 1 つの層 */
type ReadLayer =
  | { kind: "missing" }
  | { kind: "unreadable"; line: number; message: string }
  | { kind: "read"; raw: unknown };

/** 設定ファイルを読み込み、YAML として読み込む。`ENOENT` は `missing` */
const readLayer = async ({
  path,
  readFile,
}: {
  path: string;
  readFile: (path: string) => Promise<string>;
}): Promise<ReadLayer> => {
  let text: string;
  try {
    text = await readFile(path);
  } catch (error) {
    if (errorCodeOf(error) === "ENOENT") {
      return { kind: "missing" };
    }
    throw error;
  }
  try {
    return { kind: "read", raw: parse(text) };
  } catch (error) {
    if (error instanceof YAMLParseError) {
      return {
        kind: "unreadable",
        line: error.linePos?.[0].line ?? 1,
        message: error.message.split("\n")[0] ?? "",
      };
    }
    throw error;
  }
};

/** 端末の設定と上のフォルダの設定ファイルを読み込み、構造を検めて、相対パスを絶対パスにしてから重ねる */
/** 重ねる文書のフォルダの設定ファイルのパス（上のフォルダから順）。指定したファイルがあればそれだけ、無ければ見つからないエラーを投げる */
const folderConfigPaths = async ({
  explicit,
  cwd,
  cascade,
  isFile,
  explicitName,
}: {
  cwd: string;
  explicit?: string | undefined;
  explicitName: string;
  cascade: boolean;
  isFile: (path: string) => Promise<boolean>;
}): Promise<string[]> => {
  if (explicit === undefined) {
    return findConfigChain({
      cwd,
      cascade,
      isFile,
    });
  }
  const path = resolve(cwd, explicit);
  if (!(await isFile(path))) {
    throw new ConfigNotFoundError(
      `${explicit} が見つかりません（${explicitName}）。パスを修正するか、mdmark init で配置してください。`,
    );
  }
  return [path];
};

// CLI・MCP サーバー・VS Code 拡張機能が呼ぶため、`CliError` など CLI のみの型に依存せず、ファイルの読み取りと有無の確認は引数で受ける。ブラウザの配布物からは import しない
export const loadLayeredConfig = async ({
  readFile,
  keepInvalid,
  purpose,
  cwd,
  explicit,
  env,
  home,
  isFile,
  explicitName,
}: {
  cwd: string;
  explicit?: string | undefined;
  purpose: "preview" | "export";
  env: Record<string, string | undefined>;
  home: string;
  readFile: (path: string) => Promise<string>;
  isFile: (path: string) => Promise<boolean>;
  explicitName: string;
  /** 構造の合わない設定ファイルも、合うところだけを重ねるか（`mdmark check` が残りを点検するため） */
  keepInvalid?: boolean;
}): Promise<LayeredConfig> => {
  const issues: CheckIssue[] = [];
  let unreadable: LayeredConfig["unreadable"];
  const layers: Array<{ file: ConfigFile; config: CliConfig }> = [];

  // 1 つの層を読み込んで検める。読み込めて構造が合えば検めた設定を返却する
  const take = async ({
    path,
    layer,
  }: {
    path: string;
    layer: ConfigFile["layer"];
  }): Promise<{ raw: unknown; config: CliConfig } | undefined> => {
    const read = await readLayer({ path, readFile });
    if (read.kind === "missing") {
      return undefined;
    }
    if (read.kind === "unreadable") {
      unreadable ??= { path, line: read.line, message: read.message };
      return undefined;
    }
    const raw =
      layer === "folder" && isRecord(read.raw) && "config" in read.raw
        ? Object.fromEntries(
            Object.entries(read.raw).filter(([key]) => key !== "config"),
          )
        : read.raw;
    const shape = validateConfig({ raw, file: path });
    const own =
      layer === "settings"
        ? validateSettingsKeys({ raw: read.raw, file: path })
        : [];
    const found = [...shape.issues, ...own];
    issues.push(...found);
    if (found.length > 0 && !keepInvalid) {
      return undefined;
    }
    return { raw: read.raw, config: shape.config };
  };

  const settingsPath = resolveSettingsPath({ env, home });
  const settings = await take({ path: settingsPath, layer: "settings" });
  const settingsRaw = settings && isRecord(settings.raw) ? settings.raw : {};
  const switches = isRecord(settingsRaw["config"]) ? settingsRaw["config"] : {};
  const cascade = switches["cascade"] === true;
  const applyToExport = switches["applyToExport"] !== false;
  if (settings) {
    const config: CliConfig = { ...settings.config };
    Reflect.deleteProperty(config, "config");
    layers.push({
      file: { path: settingsPath, layer: "settings" },
      config: absolutizeConfigPaths({ config, dir: dirname(settingsPath) }),
    });
  }

  const paths = await folderConfigPaths({
    cwd,
    explicit,
    isFile,
    explicitName,
    cascade,
  });
  for (const path of paths) {
    const taken = await take({ path, layer: "folder" });
    if (taken) {
      layers.push({
        file: { path, layer: "folder" },
        config: absolutizeConfigPaths({
          config: taken.config,
          dir: dirname(path),
        }),
      });
    }
  }

  const used =
    purpose === "export" && !applyToExport
      ? layers.filter((layer) => layer.file.layer !== "settings")
      : layers;
  return {
    config: mergeConfigs(used.map((layer) => layer.config)),
    files: used.map((layer) => layer.file),
    nearest: paths.at(-1),
    unreadable,
    issues,
  };
};
