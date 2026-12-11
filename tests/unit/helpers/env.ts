import { DEFAULT_FEATURES } from "../../../src/config.ts";
import type { RenderEnv } from "../../../src/render/parser.ts";

/** 解析器に指定する env の mdmark が出した要素のマーカー */
const NONCE = "test-nonce";

/** 知っている機能を全てオフにした機能のオン・オフ */
export const featuresOff = (): Record<string, boolean> => {
  return Object.fromEntries(
    Object.keys(DEFAULT_FEATURES).map((k) => [k, false]),
  );
};

/** 解析器に指定する env を作る（機能は既定、`overrides` で上書きする） */
export const createEnv = (overrides: Partial<RenderEnv> = {}): RenderEnv => {
  return {
    libraries: {},
    defaults: { ...DEFAULT_FEATURES },
    featureOptions: [],
    markNotes: [],
    features: {},
    headings: [],
    nonce: NONCE,
    ownGlossary: [],
    ...overrides,
  };
};
