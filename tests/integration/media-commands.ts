import type {} from "@vitest/browser-playwright";
import type { BrowserCommand } from "vitest/node";

/** 表示の媒体（`null` は、ブラウザの既定に戻す） */
type PageMedia = "print" | null;

/** ページの媒体を切り替える */
const emulateMedia: BrowserCommand<[media: PageMedia]> = async (
  ...[{ page }, media]
) => {
  await page.emulateMedia({ media });
};

/** テストの画面から呼ぶ、媒体の切り替え（CDP の無い WebKit でも切り替える） */
export const mediaCommands = { emulateMedia };

declare module "vitest/browser" {
  interface BrowserCommands {
    emulateMedia: (media: PageMedia) => Promise<void>;
  }
}
