import { expect, test, vi } from "vitest";
import { unchecked } from "../../../unchecked.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../../helpers/limits.ts";

/** 読み込むバージョンの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadVersion = () => import("../../../../vscode/src/version.ts");

/** 呼ばれたものを記録するログの出力先の代役 */
const createLog = () => {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
};

/** registry の短いメタデータの応答を作る */
const registryResponse = ({
  distTags,
  status = 200,
}: {
  distTags: Record<string, string>;
  status?: number;
}): Response =>
  new Response(
    JSON.stringify({
      name: "@shuhei_nishikawa/mdmark",
      "dist-tags": distTags,
    }),
    { status },
  );

const REGISTRY = "https://registry.example.com/@shuhei_nishikawa/mdmark";

// 短いメタデータを求め、latest と develop を返却する（正常系）
test("test_fetch_dist_tags", async () => {
  // 準備
  const { fetchDistTags } = await loadVersion();
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      registryResponse({
        distTags: {
          latest: "0.10.0",
          develop: "0.11.0-develop.gabc1234",
          previous: "0.9.0",
        },
      }),
    ),
  );
  // 実行
  const distTags = await fetchDistTags({
    url: REGISTRY,
    limit: LONG_LIMIT,
    fetch: fetchMock,
    log: createLog(),
  });
  // 検証
  expect(distTags).toEqual({
    latest: "0.10.0",
    develop: "0.11.0-develop.gabc1234",
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
  expect(headers.get("Accept")).toBe("application/vnd.npm.install-v1+json");
});

// 200 以外は取れなかったものとして扱う（正常系）
test("test_fetch_dist_tags_when_not_ok", async () => {
  // 準備
  const { fetchDistTags } = await loadVersion();
  const log = createLog();
  const fetchMock = vi.fn(() =>
    Promise.resolve(registryResponse({ distTags: {}, status: 404 })),
  );
  // 実行
  const distTags = await fetchDistTags({
    url: REGISTRY,
    limit: LONG_LIMIT,
    fetch: unchecked<typeof fetch>(fetchMock),
    log,
  });
  // 検証
  expect(distTags).toBeUndefined();
  expect(log.warn).toHaveBeenCalledTimes(1);
  const logged = JSON.stringify(log.warn.mock.calls[0]);
  expect(logged).toContain(REGISTRY);
  expect(logged).toContain("404");
});

// 待ちが上限を超えたら打ち切る（正常系）
test("test_fetch_dist_tags_when_timeout", async () => {
  // 準備
  const { fetchDistTags } = await loadVersion();
  const log = createLog();
  // 中断の合図が来るまで応えず、合図が来たら reject する
  const fetchMock = vi.fn(
    (...[, init]: [_url: string | URL | Request, init?: RequestInit]) =>
      new Promise<Response>((...[, reject]) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason);
        });
      }),
  );
  // 実行
  const distTags = await fetchDistTags({
    url: REGISTRY,
    limit: SHORT_LIMIT,
    fetch: unchecked<typeof fetch>(fetchMock),
    log,
  });
  // 検証
  expect(distTags).toBeUndefined();
  expect(log.warn).toHaveBeenCalledTimes(1);
  const logged = log.warn.mock.calls.flat().join(" ");
  for (const expected of [REGISTRY, "1 秒", SHORT_LIMIT.key]) {
    expect(logged).toContain(expected);
  }
});

// URL に入れられない値は持たない（正常系）
test("test_fetch_dist_tags_when_invalid_value", async () => {
  // 準備
  const { fetchDistTags } = await loadVersion();
  const log = createLog();
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      registryResponse({ distTags: { latest: "0.10.0", develop: "../x" } }),
    ),
  );
  // 実行
  const distTags = await fetchDistTags({
    url: REGISTRY,
    limit: LONG_LIMIT,
    fetch: unchecked<typeof fetch>(fetchMock),
    log,
  });
  // 検証
  expect(distTags).toEqual({ latest: "0.10.0" });
  expect(JSON.stringify(log.warn.mock.calls)).toContain("develop");
});

// latest は dist-tags.latest を使用し、前回のバージョンに記載する値を返却する（正常系）
test("test_decide_version", async () => {
  // 準備
  const { decideVersion } = await loadVersion();
  const fetchDistTags = vi.fn(() => Promise.resolve({ latest: "0.10.0" }));
  // 実行
  const decision = await decideVersion({
    setting: "latest",
    lastVersion: undefined,
    fetchDistTags,
    log: createLog(),
  });
  // 検証
  expect(decision).toEqual({
    kind: "decided",
    version: "0.10.0",
    lastVersion: "v0.10.0",
  });
});

// 記載したバージョンは v を除いて使用し、registry を照会しない（正常系）
test("test_decide_version_when_pinned", async () => {
  // 準備
  const { decideVersion } = await loadVersion();
  const fetchDistTags = vi.fn(() => Promise.resolve({ latest: "0.10.0" }));
  // 実行
  const decision = await decideVersion({
    setting: "v0.6.0",
    lastVersion: "v0.7.0",
    fetchDistTags,
    log: createLog(),
  });
  // 検証
  expect(decision).toEqual({ kind: "decided", version: "0.6.0" });
  expect(fetchDistTags).not.toHaveBeenCalled();
});

// registry を取れなければ前回のバージョンを使用する（正常系）
test("test_decide_version_when_fetch_failed", async () => {
  // 準備
  const { decideVersion } = await loadVersion();
  const fetchDistTags = vi.fn(() => Promise.resolve(undefined));
  // 実行
  const decision = await decideVersion({
    setting: "latest",
    lastVersion: "v0.7.0",
    fetchDistTags,
    log: createLog(),
  });
  // 検証
  expect(decision).toEqual({ kind: "decided", version: "0.7.0" });
});

// registry も前回のバージョンも無ければ決められない（正常系）
test("test_decide_version_when_undecidable", async () => {
  // 準備
  const { decideVersion } = await loadVersion();
  const fetchDistTags = vi.fn(() => Promise.resolve(undefined));
  // 実行
  const decision = await decideVersion({
    setting: "latest",
    lastVersion: undefined,
    fetchDistTags,
    log: createLog(),
  });
  // 検証
  expect(decision).toEqual({ kind: "undecidable" });
});

// develop は dist-tags.develop を使用し、前回のバージョンを書き換えない（正常系）
test("test_decide_version_when_develop", async () => {
  // 準備
  const { decideVersion } = await loadVersion();
  const fetchDistTags = vi.fn(() =>
    Promise.resolve({ latest: "0.10.0", develop: "0.11.0-develop.gabc1234" }),
  );
  // 実行
  const decision = await decideVersion({
    setting: "develop",
    lastVersion: "v0.6.0",
    fetchDistTags,
    log: createLog(),
  });
  // 検証
  expect(decision).toEqual({
    kind: "decided",
    version: "0.11.0-develop.gabc1234",
  });
});

// develop を取れなければ前回のバージョンで代用しない（正常系）
test("test_decide_version_when_develop_undecidable", async () => {
  // 準備
  const { decideVersion } = await loadVersion();
  const fetchDistTags = vi.fn(() => Promise.resolve(undefined));
  // 実行
  const decision = await decideVersion({
    setting: "develop",
    lastVersion: "v0.6.0",
    fetchDistTags,
    log: createLog(),
  });
  // 検証
  expect(decision).toEqual({ kind: "undecidable" });
});

// 前回のバージョンで代用できる場合のみ短い上限にする（正常系）
test("test_registry_limit", async () => {
  // 準備
  const { registryLimit } = await loadVersion();
  const timeouts = { responseSec: 60, versionCheckSec: 3 };
  const cases = [
    { setting: "latest", lastVersion: "v0.10.0" },
    { setting: "latest", lastVersion: undefined },
    { setting: "develop", lastVersion: "v0.10.0" },
  ];
  // 実行
  const limits = cases.map((options) =>
    registryLimit({ ...options, timeouts }),
  );
  // 検証
  expect(limits).toEqual([
    { sec: 3, key: "設定 mdmark.timeouts.versionCheckSec" },
    { sec: 60, key: "設定 mdmark.timeouts.responseSec" },
    { sec: 60, key: "設定 mdmark.timeouts.responseSec" },
  ]);
});
