import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach } from "vitest";
import type { ExportPayload } from "../../../src/cli/html.ts";
import type { Prompter } from "../../../src/cli/prompt.ts";
import { isRecord } from "../../../src/shared/narrow.logic.ts";
import { checked } from "../../checked.ts";

/** テストが指定する CLI の入出力 */
export type TestIo = {
  cwd: string;
  stdout: (line: string) => void;
  stderr: (line: string) => void;
};

/** 書き出した HTML に埋まる中身 */
export type PayloadView = ExportPayload;

/** テストごとに作った一時フォルダを削除する。一時フォルダを作る関数を返却する */
export const useTempDirs = (): (() => Promise<string>) => {
  const created: string[] = [];
  afterEach(async () => {
    await Promise.all(
      created.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });
  return async () => {
    const dir = await mkdtemp(join(tmpdir(), "mdmark-cli-"));
    created.push(dir);
    return dir;
  };
};

/** フォルダの下にファイルを書き込む（親のフォルダは作る） */
export const writeFiles = async ({
  root,
  files,
}: {
  root: string;
  files: Record<string, string | Uint8Array>;
}): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
};

/** 出力を配列に貯める入出力を作る */
export const createIo = (
  cwd: string,
): {
  io: TestIo;
  stdout: string[];
  stderr: string[];
} => {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      cwd,
      stdout: (line) => stdout.push(line),
      stderr: (line) => stderr.push(line),
    },
    stdout,
    stderr,
  };
};

/** 呼ばれたら失敗にする質問（質問が出ないはずの場面で指定する） */
export const failingAsk: Prompter = (question) => {
  return Promise.reject(
    new Error(`質問が出ないはずの場面で問われました: ${question}`),
  );
};

/** 決めた回答を問われた順に返却する質問と、問われた文を貯める配列を作る */
export const createAnswers = (
  answers: Array<string | undefined>,
): {
  ask: Prompter;
  asked: string[];
} => {
  const queue = [...answers];
  const asked: string[] = [];
  return {
    ask: (question) => {
      asked.push(question);
      return Promise.resolve(queue.shift());
    },
    asked,
  };
};

/** 埋めた値が書き出しの中身の構造か（種類・設定・文書の並びを持つか。`src/viewer/index.ts` の起動と同じ確認） */
const isPayloadView = (value: unknown): value is PayloadView =>
  isRecord(value) &&
  (value["kind"] === "document" || value["kind"] === "bundle") &&
  isRecord(value["config"]) &&
  Array.isArray(value["docs"]);

/** 書き出した HTML から、埋めた中身（`#mdmark-payload` か、隠した書き出しの `#zq-payload` の JSON）を読み込む */
export const readPayload = (html: string): PayloadView => {
  const match =
    /<script[^>]*id="(?:mdmark|zq)-payload"[^>]*>([\s\S]*?)<\/script>/.exec(
      html,
    );
  if (!match?.[1]) {
    throw new Error("#mdmark-payload（隠した書き出しは #zq-payload）が無い");
  }
  return checked({ value: JSON.parse(match[1]), is: isPayloadView });
};

/** 中身を短くした dist/ を配置し、そのフォルダの絶対パスを返却する */
export const writeDist = async (root: string): Promise<string> => {
  await writeFiles({
    root,
    files: {
      "dist/index.css": "/* dist css */",
      "dist/viewer.js": "export async function startViewer() {}",
      "dist/view.js": "export const drawView = () => () => {};",
    },
  });
  return join(root, "dist");
};

/** ずれの無い索引（文書 a・b を記載する） */
export const CLEAN_INDEX = [
  "schema: 2",
  "docs:",
  "  - id: a",
  "    path: a.md",
  "    title: A",
  "  - id: b",
  "    path: b.md",
  "    title: B",
  "",
].join("\n");
