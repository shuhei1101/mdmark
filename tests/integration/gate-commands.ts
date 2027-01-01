import type {} from "@vitest/browser-playwright";
import type { BrowserCommand } from "vitest/node";

/** 開発サーバーが止めている応答を返す。止めた応答がページの同時接続を使い切っても送信できるよう、要求を Node.js から送信する */
const openGate: BrowserCommand<[name: string]> = async (
  ...[{ page }, name]
) => {
  const response = await fetch(
    new URL(`/fixtures/gate-open/${name}`, page.url()),
  );
  if (!response.ok) {
    throw new Error(`応答の停止を解除できない: ${name}`);
  }
};

/** テストの画面から呼ぶ、`fixtures-plugin.ts` が止めた応答の解除 */
export const gateCommands = { openGate };

declare module "vitest/browser" {
  interface BrowserCommands {
    openGate: (name: string) => Promise<void>;
  }
}
