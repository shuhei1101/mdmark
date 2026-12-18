import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { isRecord } from "../src/shared/narrow.logic.ts";

/** registry が返却するパッケージの本文 */
type PackageDocument = {
  name: string;
  "dist-tags": Record<string, string>;
  versions: Record<string, unknown>;
};

/** バージョンごとの tarball のファイルの一覧 */
type FileLists = Record<string, string[]>;

/** 公開を受け付けるか */
type Mode = "accept" | "reject";

/** tar の 1 ブロックの大きさ */
const TAR_BLOCK = 512;

/** tarball の中のパッケージのフォルダ */
const PACKAGE_PREFIX = "package/";

/** 状態のファイルのパス */
const statePaths = (stateDir: string) => ({
  registry: join(stateDir, "registry.json"),
  files: join(stateDir, "files.json"),
});

/** 状態のフォルダから JSON を返却する（無ければ `fallback`） */
const readJson = <T>(path: string, fallback: T): T => {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback;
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
    const field = (start: number, length: number) =>
      header.subarray(start, start + length).toString("utf8").replace(/\0.*$/s, "");
    const name = field(0, 100);
    const prefix = field(345, 155);
    const size = Number.parseInt(field(124, 12).trim() || "0", 8);
    const type = field(156, 1);
    const path = prefix === "" ? name : `${prefix}/${name}`;
    if (type === "0" || type === "") {
      names.push(path.startsWith(PACKAGE_PREFIX) ? path.slice(PACKAGE_PREFIX.length) : path);
    }
    offset += TAR_BLOCK + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  return names.sort();
};

/** 要求の本文を文字列で返却する */
const readBody = async (request: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks).toString("utf8");
};

/** JSON で応答する */
const respond = (response: ServerResponse, status: number, body: unknown): void => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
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
  let document = readJson<PackageDocument | undefined>(paths.registry, undefined);
  let files = readJson<FileLists>(paths.files, {});

  const handlePut = async (
    request: IncomingMessage,
    response: ServerResponse,
    name: string,
  ): Promise<void> => {
    const body: unknown = JSON.parse(await readBody(request));
    if (mode === "reject") {
      respond(response, 403, { error: "テスト用の registry が公開を拒否しました" });
      return;
    }
    const versions = isRecord(body) && isRecord(body["versions"]) ? body["versions"] : {};
    const distTags = isRecord(body) && isRecord(body["dist-tags"]) ? body["dist-tags"] : {};
    const attachments =
      isRecord(body) && isRecord(body["_attachments"]) ? body["_attachments"] : {};
    const published = Object.keys(versions).filter(
      (version) => document?.versions[version] !== undefined,
    );
    if (published.length > 0) {
      respond(response, 403, { error: `公開済みのバージョンです: ${published.join(", ")}` });
      return;
    }
    const nextFiles: FileLists = { ...files };
    for (const version of Object.keys(versions)) {
      const attachment = Object.values(attachments).find(isRecord);
      const data = attachment?.["data"];
      nextFiles[version] =
        typeof data === "string" ? listTarballFiles(Buffer.from(data, "base64")) : [];
    }
    const nextTags: Record<string, string> = { ...document?.["dist-tags"] };
    for (const [tag, version] of Object.entries(distTags)) {
      if (typeof version === "string") {
        nextTags[tag] = version;
      }
    }
    document = {
      name,
      "dist-tags": nextTags,
      versions: { ...document?.versions, ...versions },
    };
    files = nextFiles;
    writeState({ stateDir, document, files });
    respond(response, 200, { ok: true });
  };

  return createServer((...[request, response]) => {
    const name = decodeURIComponent((request.url ?? "/").split("?")[0]?.slice(1) ?? "");
    if (request.method === "GET" && name === "") {
      respond(response, 200, {});
      return;
    }
    if (request.method === "GET") {
      if (document === undefined || document.name !== name) {
        respond(response, 404, { error: "Not found" });
        return;
      }
      respond(response, 200, document);
      return;
    }
    if (request.method === "PUT") {
      handlePut(request, response, name).catch((error: unknown) => {
        respond(response, 500, { error: String(error) });
      });
      return;
    }
    respond(response, 405, { error: "Method not allowed" });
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
  const files = readJson<FileLists>(paths.files, {});
  const document: PackageDocument = readJson<PackageDocument>(paths.registry, {
    name: "mdmark",
    "dist-tags": {},
    versions: {},
  });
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
const main = async (argv: readonly string[]): Promise<void> => {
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
  if (mode !== "accept" && mode !== "reject") {
    throw new Error(`--mode は accept か reject です: ${String(mode)}`);
  }
  const stateDir = values["state-dir"];
  if (stateDir === undefined || stateDir === "") {
    throw new Error("--state-dir を指定してください");
  }
  const seeds = (values.seed ?? "").split(",").filter((version) => version !== "");
  if (seeds.length > 0) {
    seedVersions({ stateDir, versions: seeds });
  } else {
    writeState({ stateDir, document: undefined, files: {} });
  }
  const server = createFakeRegistry({ mode, stateDir });
  server.listen(Number(values.port), "127.0.0.1");
};

// `node scripts/fake-npm-registry.ts` で起点として実行された場合のみ実行する
if (import.meta.main) {
  await main(process.argv.slice(2));
}
