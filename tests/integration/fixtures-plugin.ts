import { readFile } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin, ViteDevServer } from "vite";

// 外部ライブラリの代役のモジュール: `draw({ slot, options })` で `slot` の文字を `drawn:` と `options.items` を `,` で結んだものにする
const TEST_LIB_SOURCE = `export function draw({ slot, options }) {
  slot.textContent = "drawn:" + options.items.join(",");
}
`;

// 拡張のモジュールの代役: `draw({ slot, value })` で `slot` の文字を `value` の JSON にする
const GREET_SOURCE = `export function draw({ slot, value }) {
  slot.textContent = JSON.stringify(value);
}
`;

// 部品の定義を受ける拡張のモジュールの代役: `draw({ slot, value })` で `slot` の文字を `value.definition.title` と `value.definition.items` の数にする
const DEFINITION_SOURCE = `export function draw({ slot, value }) {
  slot.textContent = value.definition.title + " " + value.definition.items.length;
}
`;

// 色分けのライブラリ（`@highlightjs/cdn-assets@11.12.0` の `es/`）を配る経路の頭。`/fixtures/highlightjs/{名前}/es/{ファイル}` で参照する。名前ごとに別の URL にして、ページの中のモジュールの読み込み済みを分ける
const HIGHLIGHT_PREFIX = "/fixtures/highlightjs/";
// 色分けのライブラリの応答を、`/fixtures/highlight-send/{名前}` を受けるまで待たせる名前の頭
const HELD_HIGHLIGHT_HEAD = "held-";
// 待たせている色分けのライブラリの応答を返す経路の頭
const HIGHLIGHT_SEND_PREFIX = "/fixtures/highlight-send/";
// 色分けのライブラリを配るとき、言語のモジュール `yaml.min.js` だけを 404 にする名前
const NO_YAML_NAME = "no-yaml";
// 色分けのライブラリの `es/` のある場所
const HIGHLIGHT_ES_ROOT = fileURLToPath(
  new URL("../../node_modules/@highlightjs/cdn-assets/es/", import.meta.url),
);

// mermaid（`mermaid@12.3.0` の `dist/`）を配る経路の頭。`/fixtures/mermaid/{名前}/{ファイル}` で参照する。名前ごとに別の URL にして、ページの中のモジュールの読み込み済みを分ける
const MERMAID_PREFIX = "/fixtures/mermaid/";
// mermaid の `dist/` のある場所
const MERMAID_DIST_ROOT = fileURLToPath(
  new URL("../../node_modules/mermaid/dist/", import.meta.url),
);

// 範囲の `ts`・`js` の変換のライブラリ（`@babel/standalone` の UMD）のある場所。`/fixtures/babel.mjs` で、既定のエクスポートを持つ ES モジュールに包んで配る
const BABEL_UMD_PATH = fileURLToPath(
  new URL("../../node_modules/@babel/standalone/babel.min.js", import.meta.url),
);

// ビルドした配布物をコピーして配る経路の頭。`/fixtures/dist/{名前}{配布物のファイルの絶対パス}` で参照する
const DIST_COPY_PREFIX = "/fixtures/dist/";
// 配布物をコピーして配るときに、404 を返却する部品のモジュール（名前が `blocked` のとき）
const BLOCKED_NAME = "blocked";
const BLOCKED_FILES = ["view.js", "comments.js"];
// 配布物をコピーして配るときに、全ての部品のモジュールを 404 にする名前
const BLOCKED_PARTS_NAME = "blocked-parts";
// 配布物をコピーして配るときに、部品のモジュールの応答を遅らせる名前の頭と、対象のファイル
const SLOW_PARTS_HEAD = "slow-parts-";
const SLOW_PART_FILES = ["view.js", "comments.js", "map.js"];
// 部品のモジュールの応答を遅らせる時間（ミリ秒）
const SLOW_PART_MS = 3000;
// 名前が `gated-` で始まるモジュールとフォントの応答を、`/fixtures/gate-open/{名前}` を受けるまで止める。配布物のコピーは、部品のモジュールのみを `{名前}-view`・`{名前}-comments`・`{名前}-map` の名前で止める
const GATED_NAME = /[/?](gated-[\w-]+)/;
// 止めている応答を返す経路の頭
const GATE_OPEN_PREFIX = "/fixtures/gate-open/";
// 代替のフォントと文字の幅が異なるフォント（等幅の英字）を配る経路の頭。`/fixtures/font/{名前}/late.woff2` で参照する
const FONT_PREFIX = "/fixtures/font/";
const FONT_PATH = fileURLToPath(
  new URL(
    "../../node_modules/katex/dist/fonts/KaTeX_Typewriter-Regular.woff2",
    import.meta.url,
  ),
);
// 外部ライブラリの代役を遅らせて配る経路の頭。`/fixtures/slow-lib/{遅らせるミリ秒}/{名前}.js` で参照する。名前ごとに別の URL にして、ページの中のモジュールの読み込み済みを分ける
const SLOW_LIB_PREFIX = "/fixtures/slow-lib/";
// 配布物を配置する一時フォルダの頭（`global-setup.ts` が作る）
const BUILT_ROOT_PREFIX = "mdmark-integration-dist-";
// ファイルの拡張子から Content-Type を参照する表
const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

// 動画と音声の見本を配る経路の頭。`/fixtures/media/{名前}/{ファイル}` で参照し、名前ごとに応答した URL を記録する
const MEDIA_PREFIX = "/fixtures/media/";
// 名前ごとの記録を JSON で返却する経路の頭。`/fixtures/media-log/{名前}` で参照する
const MEDIA_LOG_PREFIX = "/fixtures/media-log/";
// 待たせている応答を返す経路の頭。`/fixtures/media-send/{名前}` で参照する
const MEDIA_SEND_PREFIX = "/fixtures/media-send/";
// 見本のある場所
const MEDIA_ROOT = fileURLToPath(
  new URL("../unit/helpers/media/", import.meta.url),
);
// 30 秒の見本を配るファイル名の頭（ほかの名前と音声は 1 秒の見本）
const LONG_MEDIA_HEAD = "long-";
// `/fixtures/media-send/{名前}` を受けるまで応答を待たせるファイル名の頭
const HELD_MEDIA_HEAD = "held-";
// 拡張子から、配る見本と Content-Type を参照する表（動画は 320×180）
const MEDIA_SAMPLES: Record<
  string,
  { type: string; short: string; long: string }
> = {
  ".webm": {
    type: "video/webm",
    short: "wide-short.webm",
    long: "wide-long.webm",
  },
  ".mp3": { type: "audio/mpeg", short: "short.mp3", long: "short.mp3" },
};

/** 動画と音声の、名前ごとの記録 */
type MediaLog = {
  /** 応答したファイル（クエリを含む。応答した順で、重なりを除く） */
  responded: Set<string>;
  /** 待たせている応答を返す処理 */
  held: Array<() => void>;
};

/** `Range` の要求が指す範囲（始めと終わりのバイト）。`Range` が無ければ `undefined` */
const rangeOf = ({
  header,
  size,
}: {
  header: string | undefined;
  size: number;
}): { start: number; end: number } | undefined => {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header ?? "");
  if (match === null) {
    return undefined;
  }
  const end = match[2] ? Number(match[2]) : size - 1;
  return { start: Number(match[1]), end: Math.min(end, size - 1) };
};

/** 見本を返却する。`Range` の要求には `206` で範囲のみを返却する */
const sendMedia = ({
  response,
  body,
  type,
  range,
}: {
  response: ServerResponse;
  body: Buffer;
  type: string;
  range: string | undefined;
}): void => {
  response.setHeader("Content-Type", type);
  response.setHeader("Accept-Ranges", "bytes");
  response.setHeader("Cache-Control", "no-store");
  const part = rangeOf({ header: range, size: body.length });
  if (part === undefined) {
    response.end(body);
    return;
  }
  response.statusCode = 206;
  response.setHeader(
    "Content-Range",
    `bytes ${String(part.start)}-${String(part.end)}/${String(body.length)}`,
  );
  response.end(body.subarray(part.start, part.end + 1));
};

/** 開発サーバーに、動画と音声の見本を配って応答した URL を記録する経路を追加する */
const serveMedia = (server: ViteDevServer): void => {
  const logs = new Map<string, MediaLog>();
  /** 名前の記録（無ければ作る） */
  const logOf = (name: string): MediaLog => {
    const log = logs.get(name) ?? { responded: new Set(), held: [] };
    logs.set(name, log);
    return log;
  };
  server.middlewares.use(MEDIA_PREFIX, (...[request, response]) => {
    const [, name = "", file = ""] = pathSegmentsOf(request.url);
    const sample = MEDIA_SAMPLES[extname(file)];
    if (sample === undefined) {
      response.statusCode = 404;
      response.end();
      return;
    }
    const log = logOf(name);
    const query = request.url?.split("?")[1];
    const length = file.startsWith(LONG_MEDIA_HEAD) ? "long" : "short";
    readFile(join(MEDIA_ROOT, sample[length])).then(
      (body) => {
        const send = (): void => {
          log.responded.add(query === undefined ? file : `${file}?${query}`);
          sendMedia({
            response,
            body,
            type: sample.type,
            range: request.headers.range,
          });
        };
        if (file.startsWith(HELD_MEDIA_HEAD)) {
          log.held.push(send);
        } else {
          send();
        }
      },
      () => {
        response.statusCode = 404;
        response.end();
      },
    );
  });
  server.middlewares.use(MEDIA_LOG_PREFIX, (...[request, response]) => {
    const [, name = ""] = pathSegmentsOf(request.url);
    const log = logOf(name);
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(
      JSON.stringify({ responded: [...log.responded], held: log.held.length }),
    );
  });
  server.middlewares.use(MEDIA_SEND_PREFIX, (...[request, response]) => {
    const [, name = ""] = pathSegmentsOf(request.url);
    for (const send of logOf(name).held.splice(0)) {
      send();
    }
    response.end();
  });
};

/** 開発サーバーに、名前が `held-` で始まる色分けのライブラリの応答を、`/fixtures/highlight-send/{名前}` を受けるまで待たせる処理を追加する（受けた後の要求は待たせない） */
const holdHighlight = (server: ViteDevServer): void => {
  const held = new Map<string, Array<() => void>>();
  const sent = new Set<string>();
  server.middlewares.use(HIGHLIGHT_SEND_PREFIX, (...[request, response]) => {
    const [, name = ""] = pathSegmentsOf(request.url);
    sent.add(name);
    for (const send of held.get(name)?.splice(0) ?? []) {
      send();
    }
    response.end();
  });
  server.middlewares.use(HIGHLIGHT_PREFIX, (...[request, , next]) => {
    const [, name = ""] = pathSegmentsOf(request.url);
    if (!name.startsWith(HELD_HIGHLIGHT_HEAD) || sent.has(name)) {
      next();
      return;
    }
    held.set(name, [
      ...(held.get(name) ?? []),
      () => {
        next();
      },
    ]);
  });
};

/** 応答を止める要求の名前。止めない要求は `undefined` */
const gateNameOf = (url: string | undefined): string | undefined => {
  if (url === undefined || !url.startsWith("/fixtures/")) {
    return undefined;
  }
  const name = GATED_NAME.exec(url)?.[1];
  if (name === undefined || !url.startsWith(DIST_COPY_PREFIX)) {
    return name;
  }
  const file = pathSegmentsOf(url).at(-1) ?? "";
  return SLOW_PART_FILES.includes(file)
    ? `${name}-${basename(file, ".js")}`
    : undefined;
};

/** 開発サーバーに、`gateNameOf` の名前を持つ要求の応答を、`/fixtures/gate-open/{名前}` を受けるまで止める処理を追加する（受けた後の要求は止めない） */
const gateModules = (server: ViteDevServer): void => {
  const held = new Map<string, Array<() => void>>();
  const opened = new Set<string>();
  server.middlewares.use(GATE_OPEN_PREFIX, (...[request, response]) => {
    const [, name = ""] = pathSegmentsOf(request.url);
    opened.add(name);
    for (const send of held.get(name)?.splice(0) ?? []) {
      send();
    }
    response.end();
  });
  server.middlewares.use((...[request, , next]) => {
    const name = gateNameOf(request.url);
    if (name === undefined || opened.has(name)) {
      next();
      return;
    }
    held.set(name, [
      ...(held.get(name) ?? []),
      () => {
        next();
      },
    ]);
  });
};

/** 要求の URL のパスを `/` で分けた並び（クエリを除く） */
const pathSegmentsOf = (url: string | undefined): string[] =>
  (url ?? "").split("?")[0]?.split("/") ?? [];

/** 結合テストの開発サーバーに、色分けのライブラリを `/fixtures/highlightjs/{名前}/es/` で配る経路（名前が `no-yaml` のときは `languages/yaml.min.js` を 404 にし、`held-` で始まるときは `/fixtures/highlight-send/{名前}` を受けるまで応答を待たせる）と、404 を返却する `/fixtures/missing/` を追加する。ほかに、外部ライブラリの代役 `/fixtures/test-lib.js`・拡張の代役 `/fixtures/greet.js`・部品の定義を受ける拡張の代役 `/fixtures/definition.js` と、404 を返却する `/fixtures/missing.js` を追加する。mermaid の `dist/` は `/fixtures/mermaid/{名前}/` で配る。範囲の `ts`・`js` の変換のライブラリは `/fixtures/babel.mjs` で配る（クエリが違えば別のモジュールとして読み込ませられる）。ビルドした配布物は `/fixtures/dist/{名前}{絶対パス}` でも配り、名前ごとに別の URL にして、ページの中のモジュールの読み込み済みを分ける（名前が `blocked` のときは部品のモジュール `view.js`・`comments.js` を、`blocked-parts` のときは `map.js` も 404 にし、`slow-parts-` で始まるときは部品のモジュールの応答を 3 秒遅らせる）。外部ライブラリの代役は `/fixtures/slow-lib/{ミリ秒}/{名前}.js` で遅らせて配る。フォントは `/fixtures/font/{名前}/late.woff2` で配る。名前が `gated-` で始まるモジュールとフォントは、`/fixtures/gate-open/{名前}` を受けるまで応答を止める。動画と音声の見本は `/fixtures/media/{名前}/` で配り、応答した URL を `/fixtures/media-log/{名前}` で返却する */
export const fixturesPlugin = (): Plugin => {
  return {
    name: "mdmark-fixtures",
    configureServer(server) {
      gateModules(server);
      serveMedia(server);
      holdHighlight(server);
      server.middlewares.use("/fixtures/test-lib.js", (...[, response]) => {
        response.setHeader("Content-Type", "text/javascript; charset=utf-8");
        response.end(TEST_LIB_SOURCE);
      });
      server.middlewares.use(SLOW_LIB_PREFIX, (...[request, response]) => {
        const [, delayMs = ""] = pathSegmentsOf(request.url);
        setTimeout(() => {
          response.setHeader("Content-Type", "text/javascript; charset=utf-8");
          response.end(TEST_LIB_SOURCE);
        }, Number(delayMs));
      });
      server.middlewares.use(FONT_PREFIX, (...[, response]) => {
        readFile(FONT_PATH).then(
          (body) => {
            response.setHeader("Content-Type", "font/woff2");
            response.end(body);
          },
          () => {
            response.statusCode = 404;
            response.end();
          },
        );
      });
      server.middlewares.use("/fixtures/greet.js", (...[, response]) => {
        response.setHeader("Content-Type", "text/javascript; charset=utf-8");
        response.end(GREET_SOURCE);
      });
      server.middlewares.use("/fixtures/definition.js", (...[, response]) => {
        response.setHeader("Content-Type", "text/javascript; charset=utf-8");
        response.end(DEFINITION_SOURCE);
      });
      server.middlewares.use(HIGHLIGHT_PREFIX, (...[request, response]) => {
        const [, name = "", folder = "", ...rest] = pathSegmentsOf(request.url);
        const file = resolve(HIGHLIGHT_ES_ROOT, ...rest);
        const blocked =
          name === NO_YAML_NAME && rest.join("/") === "languages/yaml.min.js";
        if (
          folder !== "es" ||
          blocked ||
          !file.startsWith(HIGHLIGHT_ES_ROOT) ||
          extname(file) !== ".js"
        ) {
          response.statusCode = 404;
          response.end();
          return;
        }
        readFile(file).then(
          (body) => {
            response.setHeader(
              "Content-Type",
              "text/javascript; charset=utf-8",
            );
            response.end(body);
          },
          () => {
            response.statusCode = 404;
            response.end();
          },
        );
      });
      server.middlewares.use(MERMAID_PREFIX, (...[request, response]) => {
        const [, , ...rest] = pathSegmentsOf(request.url);
        const file = resolve(MERMAID_DIST_ROOT, ...rest);
        if (!file.startsWith(MERMAID_DIST_ROOT) || extname(file) !== ".mjs") {
          response.statusCode = 404;
          response.end();
          return;
        }
        readFile(file).then(
          (body) => {
            response.setHeader(
              "Content-Type",
              "text/javascript; charset=utf-8",
            );
            response.end(body);
          },
          () => {
            response.statusCode = 404;
            response.end();
          },
        );
      });
      server.middlewares.use("/fixtures/babel.mjs", (...[, response]) => {
        readFile(BABEL_UMD_PATH, "utf8").then(
          (body) => {
            response.setHeader(
              "Content-Type",
              "text/javascript; charset=utf-8",
            );
            // UMD が `module.exports` に配置するように `module` と `exports` を用意し、既定のエクスポートにする
            response.end(
              `const module = { exports: {} };\nconst exports = module.exports;\n${body}\nexport default module.exports;\n`,
            );
          },
          () => {
            response.statusCode = 404;
            response.end();
          },
        );
      });
      server.middlewares.use("/fixtures/missing/", (...[, response]) => {
        response.statusCode = 404;
        response.end();
      });
      server.middlewares.use("/fixtures/missing.js", (...[, response]) => {
        response.statusCode = 404;
        response.end();
      });
      server.middlewares.use(DIST_COPY_PREFIX, (...[request, response]) => {
        const [, name = "", ...rest] = pathSegmentsOf(request.url);
        const file = resolve(`/${rest.join("/")}`);
        const allowed = file.startsWith(join(tmpdir(), BUILT_ROOT_PREFIX));
        const blocked =
          (name === BLOCKED_NAME && BLOCKED_FILES.includes(basename(file))) ||
          (name === BLOCKED_PARTS_NAME &&
            SLOW_PART_FILES.includes(basename(file)));
        if (!allowed || blocked || file.split(sep).includes("..")) {
          response.statusCode = 404;
          response.end();
          return;
        }
        const slow =
          name.startsWith(SLOW_PARTS_HEAD) &&
          SLOW_PART_FILES.includes(basename(file));
        readFile(file).then(
          (body) => {
            setTimeout(
              () => {
                response.setHeader(
                  "Content-Type",
                  CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
                );
                response.end(body);
              },
              slow ? SLOW_PART_MS : 0,
            );
          },
          () => {
            response.statusCode = 404;
            response.end();
          },
        );
      });
    },
  };
};
