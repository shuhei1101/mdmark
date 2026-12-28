import type { PartName } from "../../../src/part-modules.ts";
import { LONG_LIMIT } from "./limits.ts";

/**
 * 部品のモジュールの読み込みと、続く描画が終わるまで待つ。
 * 描く側と同じ読み込みの Promise を待ち、続きのマイクロタスクが全て終わる次のタスクで解決する（読み込みに失敗した場合も、失敗時の処理が終わってから解決する）
 */
export const settlePart = async (name: PartName): Promise<void> => {
  const { loadPartModule } = await import("../../../src/part-modules.ts");
  await loadPartModule({ name, limit: LONG_LIMIT }).catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
};
