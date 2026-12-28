import { realpath } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { errorCodeOf, isRecord } from "../shared/narrow.logic.ts";
import { TimeoutError, type TimeoutLimit } from "../shared/timeout.logic.ts";
import { CliError } from "./errors.ts";
import { execFileWithin } from "./exec-file.ts";

/** 比べる基準を参照できないときの文。ref を修正するか、履歴を取得する修正方法を添える */
const unresolvableBase = ({
  base,
  reason,
}: {
  base: string;
  reason: string;
}): CliError => {
  return new CliError(
    `比べる基準 ${base} を参照できません（${reason}）。ref を修正するか、履歴を取得してください（CI の checkout は fetch-depth: 0）。`,
  );
};

/** フォルダで git を 1 回呼び、標準出力を返却する。引数は配列で指定し、シェルを経由しない。`limit` までに終わらなければ強制終了した誤り、それ以外の失敗は `base` を参照できない誤りにする */
const runGit = async ({
  cwd,
  base,
  limit,
  args,
}: {
  cwd: string;
  base: string;
  limit: TimeoutLimit;
  args: string[];
}): Promise<string> => {
  try {
    const { stdout } = await execFileWithin({ file: "git", args, cwd, limit });
    return stdout;
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw new CliError(
        `比べる基準 ${base} から変わったファイルを取得できません。${error.message}。`,
      );
    }
    if (errorCodeOf(error) === "ENOENT") {
      throw unresolvableBase({ base, reason: "git が見つかりません" });
    }
    const stderr = isRecord(error) ? error["stderr"] : undefined;
    const message = error instanceof Error ? error.message : String(error);
    const reason = (typeof stderr === "string" ? stderr : message)
      .trim()
      .split("\n")[0];
    throw unresolvableBase({ base, reason: reason || "git が失敗しました" });
  }
};

/** NUL 区切りの出力を、空の要素を除いたパスの並びにする */
const splitPaths = (output: string): string[] => {
  return output.split("\0").filter((path) => path !== "");
};

/** git の ref と HEAD の merge-base から作業ツリーまでに変わったファイルと、git が管理していない新しいファイルを、索引のフォルダからの相対パス（区切りは `/`）で返却する */
export const changedPathsSince = async ({
  cwd,
  base,
  indexDir,
  limit,
}: {
  /** git を呼ぶフォルダ（設定ファイルのフォルダ） */
  cwd: string;
  /** 比べる基準の ref */
  base: string;
  /** 索引のファイルのフォルダの絶対パス */
  indexDir: string;
  /** git の実行 1 回の上限 */
  limit: TimeoutLimit;
}): Promise<string[]> => {
  // `-` で始まる ref は git のオプションと読み込まれるため、参照できないものとして扱う
  if (base.startsWith("-")) {
    throw unresolvableBase({ base, reason: "ref が - で始まっています" });
  }
  const top = (
    await runGit({ cwd, base, limit, args: ["rev-parse", "--show-toplevel"] })
  ).trim();
  const mergeBase = (
    await runGit({ cwd: top, base, limit, args: ["merge-base", base, "HEAD"] })
  ).trim();
  const changed = splitPaths(
    await runGit({
      cwd: top,
      base,
      limit,
      args: ["diff", "--name-only", "-z", mergeBase, "--"],
    }),
  );
  const added = splitPaths(
    await runGit({
      cwd: top,
      base,
      limit,
      args: ["ls-files", "--others", "--exclude-standard", "-z"],
    }),
  );
  // パスの解き方が環境で揺れないよう、リポジトリの直下と索引のフォルダを実体のパスにそろえる
  const realTop = await realpath(top);
  const realIndexDir = await realpath(indexDir);
  const paths = new Set(
    [...changed, ...added].map((path) =>
      relative(realIndexDir, resolve(realTop, path)).split(sep).join("/"),
    ),
  );
  return [...paths];
};
