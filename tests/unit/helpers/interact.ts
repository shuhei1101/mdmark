import { resolveConfig } from "../../../src/config.ts";

/** 設定を省いたときの、`attachInteractions` に指定する既定を適用した設定 */
const config = resolveConfig({});

/** `attachInteractions` の必須の設定（図のツールチップを出す場所・表のピン止め・コードブロックの折り返し）の既定 */
export const INTERACTION_SETTINGS = {
  diagramPlacement: config.tooltips.diagramPlacement,
  pinMode: config.table.pin,
  pinDefault: config.table.pinDefault,
  codeWrap: config.code.wrap,
};
