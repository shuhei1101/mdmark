import { isRecord } from "../../src/shared/narrow.logic.ts";

/** テストで読み込んだ値（`JSON.parse`・YAML の `parse` が返却する値）の、キーと位置の並び `path` の先の値。途中が無いか、オブジェクト・配列でなければ `undefined` */
export const valueAt = ({
  value,
  path,
}: {
  value: unknown;
  path: readonly (string | number)[];
}): unknown =>
  path.reduce<unknown>((...[current, key]: [unknown, string | number]) => {
    if (typeof key === "number") {
      return Array.isArray(current) ? current.at(key) : undefined;
    }
    return isRecord(current) ? current[key] : undefined;
  }, value);

/** `valueAt` の値が文字ならその文字。文字でなければ例外を投げる */
export const textAt = (params: {
  value: unknown;
  path: readonly (string | number)[];
}): string => {
  const found = valueAt(params);
  if (typeof found !== "string") {
    throw new TypeError(`文字ではない: ${params.path.join(".")}`);
  }
  return found;
};

/** `valueAt` の値が配列ならその配列。配列でなければ例外を投げる */
export const listAt = (params: {
  value: unknown;
  path: readonly (string | number)[];
}): unknown[] => {
  const found = valueAt(params);
  if (!Array.isArray(found)) {
    throw new TypeError(`配列ではない: ${params.path.join(".")}`);
  }
  return found;
};

/** `valueAt` の値がオブジェクトならそのオブジェクト。オブジェクトでなければ例外を投げる */
export const recordAt = (params: {
  value: unknown;
  path: readonly (string | number)[];
}): Record<string, unknown> => {
  const found = valueAt(params);
  if (!isRecord(found)) {
    throw new TypeError(`オブジェクトではない: ${params.path.join(".")}`);
  }
  return found;
};
