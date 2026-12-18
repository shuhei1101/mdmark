declare const __MDMARK_VERSION__: string;

/** 手元のバージョン・パッケージのバージョン・移行の手順のフォルダ名が合うべき書式 */
export const VERSION_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;

/** `v{MAJOR}.{MINOR}.{PATCH}` を 3 つの数にする。書式が違えば `undefined` */
export const parseVersion = (
  text: string,
): [number, number, number] | undefined => {
  const match = VERSION_PATTERN.exec(text);
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

/** 2 つのバージョンを MAJOR・MINOR・PATCH の順に数として比べ、`a` が古ければ -1、同じなら 0、新しければ 1 を返却する */
export const compareVersions = ({
  a,
  b,
}: {
  a: string;
  b: string;
}): -1 | 0 | 1 => {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) {
    throw new Error(`バージョンの書式が違います: ${left ? b : a}`);
  }
  for (const [index, value] of left.entries()) {
    const other = right[index] ?? 0;
    if (value !== other) {
      return value < other ? -1 : 1;
    }
  }
  return 0;
};

/** ビルドが `dist/cli.js` に埋めた、呼んだ CLI のバージョンを返却する */
export const cliVersion = (): string => {
  return __MDMARK_VERSION__;
};

/** develop の最新を表す手元のバージョン */
export const DEVELOP_VERSION = "develop";

/** ビルドが `--develop` で埋めたバージョン（ビルドメタデータ付き）の書式 */
export const DEVELOP_BUILD_PATTERN =
  /^(v\d+\.\d+\.\d+)\+develop\.[0-9a-f]{7,}$/;

/** 埋めたバージョンが develop のビルドか */
export const isDevelopBuild = (version: string): boolean => {
  return DEVELOP_BUILD_PATTERN.test(version);
};

/** develop のビルドは `+` より前を、それ以外はそのまま返却する */
export const releaseVersionOf = (version: string): string => {
  return DEVELOP_BUILD_PATTERN.exec(version)?.[1] ?? version;
};

/** 設定に記載する手元のバージョン（develop のビルドは `develop`） */
export const localVersionOf = (version: string): string => {
  return isDevelopBuild(version) ? DEVELOP_VERSION : version;
};

/** 手元のバージョンとして受け付けるか（`VERSION_PATTERN` か `develop`） */
export const isLocalVersion = (value: unknown): boolean => {
  return (
    typeof value === "string" &&
    (value === DEVELOP_VERSION || VERSION_PATTERN.test(value))
  );
};

/** 配布物を公開する npm のパッケージ名（公開のスクリプトと VS Code 拡張機能の registry の取得先が使用する） */
export const NPM_PACKAGE_NAME = "@shuhei_nishikawa/mdmark";

/** semver のプレリリースを持つバージョン（各識別子は英数字と `-`、数のみの識別子は先頭が 0 でない） */
const PRERELEASE_VERSION_PATTERN =
  /^\d+\.\d+\.\d+-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*$/;

/** develop のビルドの `+develop.` の後ろの短縮 SHA を取り出す */
const DEVELOP_SHA_PATTERN = /\+develop\.([0-9a-f]+)$/;

/** 配布物の `--mdmark-version` の値か設定の `v{X.Y.Z}` を npm のバージョンにする */
export const toNpmVersion = (cssVersion: string): string => {
  if (VERSION_PATTERN.test(cssVersion)) {
    return cssVersion.slice(1);
  }
  if (isDevelopBuild(cssVersion)) {
    const sha = DEVELOP_SHA_PATTERN.exec(cssVersion)?.[1];
    const npmVersion = `${releaseVersionOf(cssVersion).slice(1)}-develop.g${sha ?? ""}`;
    if (!sha || !PRERELEASE_VERSION_PATTERN.test(npmVersion)) {
      throw new Error(`npm のバージョンにできません: ${cssVersion}`);
    }
    return npmVersion;
  }
  throw new Error(`配布物のバージョンの書式が違います: ${cssVersion}`);
};
