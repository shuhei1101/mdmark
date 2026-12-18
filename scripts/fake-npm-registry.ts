import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { NPM_PACKAGE_NAME } from "../src/cli/versions.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";

/** registry が返却するパッケージの本文 */
type PackageDocument = {
  name: string;
  "dist-tags": Record<string, string>;
  versions: Record<string, unknown>;
};

/** バージョンごとの tarball のファイルの一覧 */
type FileLists = Record<string, string[]>;

/** 公開を受け付けるか（`lagging` は受け付けるが、公開したバージョンを照会に出さない） */
type Mode = "accept" | "reject" | "lagging";

/** tar の 1 ブロックの大きさ */
const TAR_BLOCK = 512;

/** tarball の中のパッケージのフォルダ */
const PACKAGE_PREFIX = "package/";

/** 状態のファイルのパス */
const statePaths = (stateDir: string) => ({
  registry: join(stateDir, "registry.json"),
  files: join(stateDir, "files.json"),
});

/** JSON のファイルを返却する（無ければ `undefined`） */
const readJsonFile = (path: string): unknown => {
  if (!existsSync(path)) {
    return undefined;
  }
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  return value;
};

/** 文字列の値のみを持つ表にする */
const toStringRecord = (value: unknown): Record<string, string> => {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
};

/** 状態のファイルの値をパッケージの本文にする（構造が違えば `undefined`） */
const toDocument = (value: unknown): PackageDocument | undefined => {
  if (
    !isRecord(value) ||
    typeof value["name"] !== "string" ||
    !isRecord(value["versions"])
  ) {
    return undefined;
  }
  return {
    name: value["name"],
    "dist-tags": toStringRecord(value["dist-tags"]),
    versions: value["versions"],
  };
};

/** 状態のファイルの値をファイルの一覧にする */
const toFileLists = (value: unknown): FileLists => {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).map((entry) => [
      entry[0],
      Array.isArray(entry[1])
        ? entry[1].filter((item) => typeof item === "string")
        : [],
    ]),
  );
};

/** 状態をフォルダへ書き出す */
const writeState = ({
  stateDir,
  document,
  files,
}: {
  stateDir: string;
  document: PackageDocument | undefined;
  files: FileLists;
}): void => {
  mkdirSync(stateDir, { recursive: true });
  const paths = statePaths(stateDir);
  if (document !== undefined) {
    writeFileSync(paths.registry, `${JSON.stringify(document, null, 2)}\n`);
  }
  writeFileSync(paths.files, `${JSON.stringify(files, null, 2)}\n`);
};

/** tar のヘッダーの欄を文字列で返却する */
const headerField = ({
  header,
  start,
  length,
}: {
  header: Buffer;
  start: number;
  length: number;
}): string => {
  return header
    .subarray(start, start + length)
    .toString("utf8")
    .replace(/\0.*$/s, "");
};

/** gzip の tarball の中のファイルのパスを、`package/` を除いて並べる */
const listTarballFiles = (tarball: Buffer): string[] => {
  const tar = gunzipSync(tarball);
  const names: string[] = [];
  let offset = 0;
  while (offset + TAR_BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + TAR_BLOCK);
    if (header.every((byte) => byte === 0)) {
      break;
    }
    const name = headerField({ header, start: 0, length: 100 });
    const prefix = headerField({ header, start: 345, length: 155 });
    const size = Number.parseInt(
      headerField({ header, start: 124, length: 12 }).trim() || "0",
      8,
    );
    const type = headerField({ header, start: 156, length: 1 });
    const path = prefix === "" ? name : `${prefix}/${name}`;
    if (type === "0" || type === "") {
      names.push(
        path.startsWith(PACKAGE_PREFIX)
          ? path.slice(PACKAGE_PREFIX.length)
          : path,
      );
    }
    offset += TAR_BLOCK + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  return names.sort();
};

/** JSON で応答する */
const respond = ({
  response,
  status,
  body,
}: {
  response: ServerResponse;
  status: number;
  body: unknown;
}): void => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

/** `npm publish` の本文から、公開するバージョン・dist-tag・tarball を取り出す */
const parsePublishBody = (
  body: unknown,
): {
  versions: Record<string, unknown>;
  distTags: Record<string, string>;
  tarball: Buffer | undefined;
} => {
  const record = isRecord(body) ? body : {};
  const versions = isRecord(record["versions"]) ? record["versions"] : {};
  const attachments = isRecord(record["_attachments"])
    ? record["_attachments"]
    : {};
  const attachment = Object.values(attachments).find(isRecord);
  const data = attachment?.["data"];
  return {
    versions,
    distTags: toStringRecord(record["dist-tags"]),
    tarball: typeof data === "string" ? Buffer.from(data, "base64") : undefined,
  };
};

/** テスト用の registry を作る */
export const createFakeRegistry = ({
  mode,
  stateDir,
}: {
  mode: Mode;
  stateDir: string;
}): Server => {
  const paths = statePaths(stateDir);
  let document = toDocument(readJsonFile(paths.registry));
  // lagging の照会が返却する、起動した時点（公開を受ける前）の本文
  const startDocument = document;
  let files = toFileLists(readJsonFile(paths.files));

  /** 公開を受け付け、受け付けたかと理由を返却する */
  const publish = ({
    name,
    body,
  }: {
    name: string;
    body: unknown;
  }): { status: number; body: unknown } => {
    if (mode === "reject") {
      return {
        status: 403,
        body: { error: "テスト用の registry が公開を拒否しました" },
      };
    }
    const { versions, distTags, tarball } = parsePublishBody(body);
    const published = Object.keys(versions).filter(
      (version) => document?.versions[version] !== undefined,
    );
    if (published.length > 0) {
      return {
        status: 403,
        body: {
          error: `You cannot publish over the previously published versions: ${published.join(", ")}.`,
        },
      };
    }
    const listed = tarball === undefined ? [] : listTarballFiles(tarball);
    files = {
      ...files,
      ...Object.fromEntries(
        Object.keys(versions).map((version) => [version, listed]),
      ),
    };
    document = {
      name,
      "dist-tags": { ...document?.["dist-tags"], ...distTags },
      versions: { ...document?.versions, ...versions },
    };
    writeState({ stateDir, document, files });
    return { status: 200, body: { ok: true } };
  };

  return createServer((...[request, response]) => {
    const name = decodeURIComponent(
      (request.url ?? "/").split("?")[0]?.slice(1) ?? "",
    );
    if (request.method === "PUT") {
      text(request)
        .then((raw) => {
          const body: unknown = JSON.parse(raw);
          respond({ response, ...publish({ name, body }) });
        })
        .catch((error: unknown) => {
          respond({ response, status: 500, body: { error: String(error) } });
        });
      return;
    }
    if (request.method !== "GET") {
      respond({ response, status: 405, body: { error: "Method not allowed" } });
      return;
    }
    if (name === "") {
      respond({ response, status: 200, body: {} });
      return;
    }
    const visible = mode === "lagging" ? startDocument : document;
    if (visible?.name !== name) {
      respond({ response, status: 404, body: { error: "Not found" } });
      return;
    }
    respond({ response, status: 200, body: visible });
  });
};

/** テスト用の registry に中身を持たないバージョンを配置し、最後のバージョンを `latest` にする */
export const seedVersions = ({
  stateDir,
  versions,
}: {
  stateDir: string;
  versions: readonly string[];
}): void => {
  const paths = statePaths(stateDir);
  const files = toFileLists(readJsonFile(paths.files));
  const document: PackageDocument = toDocument(
    readJsonFile(paths.registry),
  ) ?? {
    name: NPM_PACKAGE_NAME,
    "dist-tags": {},
    versions: {},
  };
  for (const version of versions) {
    document.versions[version] = { name: document.name, version };
    files[version] = [];
  }
  const latest = versions.at(-1);
  if (latest !== undefined) {
    document["dist-tags"]["latest"] = latest;
  }
  writeState({ stateDir, document, files });
};

/** 引数のとおりにテスト用の registry を起動する */
const main = (argv: readonly string[]): void => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      mode: { type: "string" },
      port: { type: "string" },
      "state-dir": { type: "string" },
      seed: { type: "string" },
    },
  });
  const mode = values.mode;
  if (mode !== "accept" && mode !== "reject" && mode !== "lagging") {
    throw new Error(
      `--mode は accept・reject・lagging のどれかです: ${String(mode)}`,
    );
  }
  const stateDir = values["state-dir"];
  if (stateDir === undefined || stateDir === "") {
    throw new Error("--state-dir を指定してください");
  }
  const seeds = (values.seed ?? "")
    .split(",")
    .filter((version) => version !== "");
  if (seeds.length > 0) {
    seedVersions({ stateDir, versions: seeds });
  } else {
    writeState({ stateDir, document: undefined, files: {} });
  }
  createFakeRegistry({ mode, stateDir }).listen(
    Number(values.port),
    "127.0.0.1",
  );
};

// `node scripts/fake-npm-registry.ts` で起点として実行された場合のみ実行する
if (import.meta.main) {
  main(process.argv.slice(2));
}
