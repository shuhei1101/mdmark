import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { extname, join, normalize } from "node:path";
import {
  arrayOf,
  isString,
  objectOf,
  oneOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked } from "../checked.ts";

/** 配布物の拡張子ごとの `Content-Type` */
const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

/** テストが `PUT /mode` で切り替える代役の振る舞い */
type Mode = {
  /** タグ一覧: 通常・応答しない・403 */
  tags: "ok" | "hang" | "forbidden";
  /** 配布物: 通常・接続を切る（オフライン）・`SLOW_DIST_MS` 遅らせて返却する */
  dist: "ok" | "drop" | "slow";
};

/** タグ一覧の要求 1 つを受けた時刻と、拡張機能に接続を閉じられた時刻（ミリ秒） */
export type TagRequestTiming = {
  receivedAt: number;
  /** まだ閉じられていなければ `null` */
  closedAt: number | null;
  /** 受けてから閉じられるまでを `performance.now` の差で測った時間。時計の補正で `Date.now` が戻っても短くならない。まだ閉じられていなければ `null` */
  openMs: number | null;
};

/** 代役の配信が受けた要求と、テストが切り替える状態 */
type Stub = {
  /** タグ一覧 */
  tags: string[];
  /** 振る舞い */
  mode: Mode;
  /** 受けた要求の経路（`/tags` と `/mdmark@{バージョン}/dist/{ファイル}`） */
  requests: string[];
  /** `/tags` の要求ごとの時刻（`requests` と一緒に空にする） */
  tagRequests: TagRequestTiming[];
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

/** 配布物が無いバージョン: `@v9.9.9` の配布物には 404 を返却する */
const MISSING_VERSION = "v9.9.9";

/** 差分の色分けに対応しない配布物を返却するバージョン: `@v0.8.0` の `index.js` は `diffModes` を持たず `mount` だけを持つ */
const NO_DIFF_VERSION = "v0.8.0";
const NO_DIFF_DIST_JS =
  "export function mount() { return { update() {}, destroy() {} }; }\n";

/** 配布物の経路 `/mdmark@{バージョン}/dist/{ファイル}` を、どのバージョンと `develop` でも `distDir` のファイルに参照する。`MISSING_VERSION` だけ 404 を返却し、`NO_DIFF_VERSION` の `index.js` は差分に対応しない配布物を返却する */
const serveDist = async ({
  path,
  distDir,
  response,
}: {
  path: string;
  distDir: string;
  response: ServerResponse;
}): Promise<void> => {
  const match = /^\/mdmark@(v[^/]+|develop)\/dist\/([^/]+)$/.exec(path);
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

/** タグ一覧の要求を記録し、代役の振る舞いに合わせて応答する（応答しない・403・タグの一覧） */
const serveTags = ({
  stub,
  exchange: { request, response },
}: {
  stub: Stub;
  exchange: { request: IncomingMessage; response: ServerResponse };
}): void => {
  stub.requests.push("/tags");
  const received = performance.now();
  const timing: TagRequestTiming = {
    receivedAt: Date.now(),
    closedAt: null,
    openMs: null,
  };
  stub.tagRequests.push(timing);
  request.on("close", () => {
    timing.closedAt = Date.now();
    timing.openMs = performance.now() - received;
  });
  if (stub.mode.tags === "hang") {
    return;
  }
  if (stub.mode.tags === "forbidden") {
    response.writeHead(403);
    response.end();
    return;
  }
  sendJson({ response, body: stub.tags.map((name) => ({ name })) });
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

/** 待ち受けを始めていない代役の配信のサーバーを作る。配布物とタグ一覧に加えて、テストが状態を切り替える `PUT /tags`・`PUT /mode` と、受けた要求を読み込む `GET /requests`・`DELETE /requests`・`GET /tag-requests` を持つ */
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
          stub.tagRequests.length = 0;
        }
        sendJson({ response, body: stub.requests });
        return;
      }
      if (path === "/tag-requests") {
        sendJson({ response, body: stub.tagRequests });
        return;
      }
      if (path === "/mode" && request.method === "PUT") {
        stub.mode = checked({
          value: await readJson(request),
          is: objectOf({
            required: {
              tags: oneOf(["ok", "hang", "forbidden"] as const),
              dist: oneOf(["ok", "drop", "slow"] as const),
            },
          }),
        });
        sendJson({ response, body: stub.mode });
        return;
      }
      if (path === "/tags" && request.method === "PUT") {
        stub.tags = checked({
          value: await readJson(request),
          is: arrayOf(isString),
        });
        sendJson({ response, body: stub.tags });
        return;
      }
      if (path === "/tags") {
        serveTags({ stub, exchange: { request, response } });
        return;
      }
      await serveDistRequest({
        stub,
        exchange: { request, response, path, distDir },
      });
    })();
  });
};
