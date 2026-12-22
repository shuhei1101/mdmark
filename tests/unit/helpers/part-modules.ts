import type { PartName } from "../../../src/part-modules.ts";

/**
 * 部品のモジュールを読み込んで描くカスタム要素が、予約した描画を終えるまで待つ。
 * 要素と同じ読み込みの Promise を待ち、続きのマイクロタスクが全て終わる次のタスクで解決する（読み込みに失敗したときも、通知ブロックを描き終えてから解決する）
 */
export const settlePart = async (name: PartName): Promise<void> => {
  const { loadPartModule } = await import("../../../src/part-modules.ts");
  await loadPartModule({ name }).catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
};
