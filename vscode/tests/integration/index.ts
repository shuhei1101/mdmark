import { readdir } from "node:fs/promises";
import { join } from "node:path";
import Mocha from "mocha";
import { TEST_TIMEOUT_MS } from "../../../tests/timeouts.ts";

/** 拡張機能ホストの中で `out/test/` の `*.test.mjs` を mocha で走らせ、落ちた数が 1 以上なら reject する */
export const run = async (): Promise<void> => {
  const mocha = new Mocha({ ui: "tdd", timeout: TEST_TIMEOUT_MS });
  const directory = import.meta.dirname;
  // 読み込む順を決める（`00-` で始まるファイルは、前回のバージョンが空の状態で実行する）
  for (const name of (await readdir(directory)).sort()) {
    if (name.endsWith(".test.mjs")) {
      mocha.addFile(join(directory, name));
    }
  }
  await mocha.loadFilesAsync();
  const failures = await new Promise<number>((resolve) => {
    mocha.run(resolve);
  });
  if (failures > 0) {
    throw new Error(`${String(failures)} tests failed`);
  }
};
