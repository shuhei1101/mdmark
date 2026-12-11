import { oneOf } from "../../../src/shared/narrow.logic.ts";
/** プレビューの倍率の操作 */
export type ZoomAction = "in" | "out" | "reset";

/** 拡大・縮小で移す倍率の段階（小さい順） */
export const ZOOM_LEVELS = [
  0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3,
] as const;

/** 倍率を戻すで移す倍率と、保持した倍率が段階に無いときに使用する倍率 */
export const DEFAULT_ZOOM = 1;

/** 今の倍率と操作から移す先の倍率を返却する。移す段階が無いときは `undefined` */
export const nextZoom = (options: {
  level: number;
  action: ZoomAction;
}): number | undefined => {
  const { level, action } = options;
  switch (action) {
    case "in":
      return ZOOM_LEVELS.find((step) => step > level);
    case "out":
      return [...ZOOM_LEVELS].reverse().find((step) => step < level);
    case "reset":
      return DEFAULT_ZOOM;
    default: {
      const unknownAction: never = action;
      throw new Error(`知らない倍率の操作: ${String(unknownAction)}`);
    }
  }
};

/** 保持した値が倍率の段階のどれかならその値を、それ以外は既定の倍率を返却する */
export const normalizeZoom = (value: unknown): number =>
  typeof value === "number" && oneOf(ZOOM_LEVELS)(value) ? value : DEFAULT_ZOOM;
