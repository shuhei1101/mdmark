import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { extname, join, normalize } from "node:path";
import { NPM_PACKAGE_NAME } from "../../../src/cli/versions.ts";
import {
  isString,
  objectOf,
  oneOf,
  recordOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked } from "../checked.ts";

/** 配布物の拡張子ごとの `Content-Type` */
const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

/** 代役の registry が既定で返却する dist-tags（各テストの後に戻す） */
export const DEFAULT_DIST_TAGS = {
  latest: "0.10.0",
  develop: "0.11.0-develop.gabc1234",
} as const;

/** テストが `PUT /mode` で切り替える代役の振る舞い */
type Mode = {
  /** registry: 通常・応答しない・403・`SLOW_REGISTRY_MS` 遅らせて返却する */
  registry: "ok" | "hang" | "forbidden" | "slow";
  /** 配布物: 通常・接続を切る（オフライン）・`SLOW_DIST_MS` 遅らせて返却する・応答しない */
  dist: "ok" | "drop" | "slow" | "hang";
};

/** registry の要求 1 つの `Accept` と、受けた時刻と、拡張機能に接続を閉じられた時刻（ミリ秒） */
export type RegistryRequestTiming = {
  /** 要求の header `Accept`。無ければ `null` */
  accept: string | null;
  receivedAt: number;
  /** まだ閉じられていなければ `null` */
  closedAt: number | null;
  /** 受けてから閉じられるまでを `performance.now` の差で測った時間。時計の補正で `Date.now` が戻っても短くならない。まだ閉じられていなければ `null` */
  openMs: number | null;
};

/** 代役の配信が受けた要求と、テストが切り替える状態 */
type Stub = {
  /** registry が返却する dist-tags */
  distTags: Record<string, string>;
  /** 振る舞い */
  mode: Mode;
  /** 受けた要求の経路（`/registry` と `/mdmark@{バージョン}/dist/{ファイル}`） */
  requests: string[];
  /** 受けた要求のうち、メソッドが `HEAD` のものの経路（`requests` と一緒に空にする） */
  headRequests: string[];
  /** `/registry` の要求ごとの `Accept` と時刻（`requests` と一緒に空にする） */
  registryRequests: RegistryRequestTiming[];
};

/** 要求の本文を JSON として読み込む */
const readJson = async (request: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    if (!(chunk instanceof Buffer)) {
      throw new TypeError("要求の本文が Buffer ではない");
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

/** 応答を JSON で返却する */
const sendJson = ({
  response,
  body,
}: {
  response: ServerResponse;
  body: unknown;
}): void => {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
};

/** 配布物を遅らせて返却するときの遅れ（ミリ秒）。読み込み中の表示を出す 1 秒より長くする */
const SLOW_DIST_MS = 6000;

/** registry の応答を遅らせるときの遅れ（ミリ秒）。前回のバージョンがある場合の上限 3 秒より長くする */
const SLOW_REGISTRY_MS = 4000;

/** 配布物が無いバージョン: `@9.9.9` の配布物には 404 を返却する */
const MISSING_VERSION = "9.9.9";

/** 差分の色分けに対応しない配布物を返却するバージョン: `@0.8.0` の `index.js` は `diffModes` を持たず `mount` だけを持つ */
const NO_DIFF_VERSION = "0.8.0";
const NO_DIFF_DIST_JS =
  "export function mount() { return { update() {}, destroy() {} }; }\n";

/** 配布物の経路 `/mdmark@{バージョン}/dist/{ファイル}` を、どのバージョンでも `distDir` のファイルに参照する。`MISSING_VERSION` だけ 404 を返却し、`NO_DIFF_VERSION` の `index.js` は差分に対応しない配布物を返却する */
const serveDist = async ({
  path,
  distDir,
  response,
}: {
  path: string;
  distDir: string;
  response: ServerResponse;
}): Promise<void> => {
  const match = /^\/mdmark@([^/]+)\/dist\/([^/]+)$/.exec(path);
  const file = match?.[2];
  if (match === null || file === undefined || match[1] === MISSING_VERSION) {
    response.writeHead(404);
    response.end();
    return;
  }
  const target = normalize(join(distDir, file));
  if (!target.startsWith(distDir)) {
    response.writeHead(404);
    response.end();
    return;
  }
  try {
    const body =
      match[1] === NO_DIFF_VERSION && file === "index.js"
        ? Buffer.from(NO_DIFF_DIST_JS)
        : await readFile(target);
    // Webview が前のテストで読み込んだ配布物を使い回さないよう、キャッシュさせない
    response.writeHead(200, {
      "Content-Type":
        CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
};

/** registry の要求を記録し、代役の振る舞いに合わせて応答する（応答しない・403・dist-tags を持つ短いメタデータ） */
const serveRegistry = ({
  stub,
  exchange: { request, response },
}: {
  stub: Stub;
  exchange: { request: IncomingMessage; response: ServerResponse };
}): void => {
  stub.requests.push("/registry");
  const received = performance.now();
  const timing: RegistryRequestTiming = {
    accept: request.headers.accept ?? null,
    receivedAt: Date.now(),
    closedAt: null,
    openMs: null,
  };
  stub.registryRequests.push(timing);
  request.on("close", () => {
    timing.closedAt = Date.now();
    timing.openMs = performance.now() - received;
  });
  if (stub.mode.registry === "hang") {
    return;
  }
  if (stub.mode.registry === "forbidden") {
    response.writeHead(403);
    response.end();
    return;
  }
  setTimeout(
    () => {
      sendJson({
        response,
        body: { name: NPM_PACKAGE_NAME, "dist-tags": stub.distTags },
      });
    },
    stub.mode.registry === "slow" ? SLOW_REGISTRY_MS : 0,
  );
};

/** 応答しない配布物の要求の接続。振る舞いを変えた時点で切り、後のテストの接続の数を減らさない */
const heldSockets = new Set<IncomingMessage["socket"]>();

/** 応答しないままの接続を全て切る */
const releaseHeldSockets = (): void => {
  for (const socket of heldSockets) {
    socket.destroy();
  }
  heldSockets.clear();
};

/** 配布物の要求を記録し、代役の振る舞いに合わせて接続を切る・遅らせてから配布物を返却する */
const serveDistRequest = async ({
  stub,
  exchange: { request, response, path, distDir },
}: {
  stub: Stub;
  exchange: {
    request: IncomingMessage;
    response: ServerResponse;
    path: string;
    distDir: string;
  };
}): Promise<void> => {
  stub.requests.push(path);
  if (request.method === "HEAD") {
    stub.headRequests.push(path);
  }
  if (stub.mode.dist === "hang") {
    heldSockets.add(request.socket);
    return;
  }
  if (stub.mode.dist === "drop") {
    request.socket.destroy();
    return;
  }
  if (stub.mode.dist === "slow") {
    await new Promise((resolveWait) => setTimeout(resolveWait, SLOW_DIST_MS));
  }
  // ブラウザの配布物の読み込みは別のオリジンのため、CORS を許す
  response.setHeader("Access-Control-Allow-Origin", "*");
  await serveDist({ path, distDir, response });
};

/** テストが読み込む記録のうち、`requests` 以外のもの。該当する経路でなければ `undefined` */
const recordOfPath = ({
  stub,
  path,
}: {
  stub: Stub;
  path: string;
}): unknown[] | undefined => {
  if (path === "/head-requests") {
    return stub.headRequests;
  }
  return path === "/registry-requests" ? stub.registryRequests : undefined;
};

/** 待ち受けを始めていない代役の配信のサーバーを作る。配布物と registry に加えて、テストが状態を切り替える `PUT /registry`・`PUT /mode` と、受けた要求を読み込む `GET /requests`・`DELETE /requests`・`GET /head-requests`・`GET /registry-requests` を持つ */
export const createStubServer = ({
  stub,
  distDir,
}: {
  stub: Stub;
  distDir: string;
}): Server => {
  return createServer((...[request, response]) => {
    // 応答の作成の失敗は、要求を受けた側では受けない（テストの確認で分かる）
    void (async () => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const path = url.pathname;
      if (path === "/requests") {
        if (request.method === "DELETE") {
          stub.requests.length = 0;
          stub.headRequests.length = 0;
          stub.registryRequests.length = 0;
        }
        sendJson({ response, body: stub.requests });
        return;
      }
      const record = recordOfPath({ stub, path });
      if (record !== undefined) {
        sendJson({ response, body: record });
        return;
      }
      if (path === "/mode" && request.method === "PUT") {
        releaseHeldSockets();
        stub.mode = checked({
          value: await readJson(request),
          is: objectOf({
            required: {
              registry: oneOf(["ok", "hang", "forbidden", "slow"] as const),
              dist: oneOf(["ok", "drop", "slow", "hang"] as const),
            },
          }),
        });
        sendJson({ response, body: stub.mode });
        return;
      }
      if (path === "/registry" && request.method === "PUT") {
        stub.distTags = checked({
          value: await readJson(request),
          is: recordOf(isString),
        });
        sendJson({ response, body: stub.distTags });
        return;
      }
      if (path === "/registry") {
        serveRegistry({ stub, exchange: { request, response } });
        return;
      }
      await serveDistRequest({
        stub,
        exchange: { request, response, path, distDir },
      });
    })();
  });
};
