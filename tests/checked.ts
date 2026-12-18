import type { AddressInfo } from "node:net";
import {
  isNumber,
  isRecord,
  objectOf,
  oneOf,
} from "../src/shared/narrow.logic.ts";

/** `catch` で受けた値が `Error` ならその値。`Error` でなければ例外を投げる */
export const errorOf = (value: unknown): Error => {
  if (!(value instanceof Error)) {
    throw new TypeError(`Error ではない: ${String(value)}`);
  }
  return value;
};

/** 待ち受けているサーバーのポート。TCP のポートで待ち受けていなければ例外を投げる */
export const portOf = (server: {
  address: () => AddressInfo | string | null;
}): number => {
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new TypeError("TCP のポートで待ち受けていない");
  }
  return address.port;
};

/** 要素が `N` 個の並びの型 */
type Tuple<T, N extends number, R extends T[] = []> = R["length"] extends N
  ? R
  : Tuple<T, N, [...R, T]>;

/** 並びの要素が `count` 個かを確認する判定の関数を作る */
const countGuard =
  <N extends number>(count: N) =>
  <T>(items: T[]): items is T[] & Tuple<T, N> =>
    items.length === count;

/** 並びの要素が `count` 個なら、要素の数が決まった並びとして返却する。数が違えば例外を投げる */
export const itemsOf = <T, N extends number>({
  list,
  count,
}: {
  list: Iterable<T> | ArrayLike<T>;
  count: N;
}): T[] & Tuple<T, N> => {
  const items = Array.from(list);
  if (!countGuard(count)(items)) {
    throw new TypeError(
      `要素の数が ${String(count)} 個ではない: ${String(items.length)} 個`,
    );
  }
  return items;
};

/** 読み込んだ値が判定の関数 `is` を満たせばその値。満たさなければ例外を投げる */
export const checked = <T>({
  value,
  is,
}: {
  value: unknown;
  is: (value: unknown) => value is T;
}): T => {
  if (!is(value)) {
    throw new TypeError(`読み込んだ値が型に合わない: ${JSON.stringify(value)}`);
  }
  return value;
};

/** 出力の値（文字か Buffer）を文字にする。どちらでもなければ空の文字 */
const outputText = (value: unknown): string => {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof Uint8Array ? Buffer.from(value).toString() : "";
};

/** 子プロセスの失敗（`execFile` が投げる値）の終了コードと出力。終了コードが無ければ -1、出力が無ければ空の文字 */
export const failureOf = (
  error: unknown,
): { code: number; stdout: string; stderr: string } => {
  const failed = isRecord(error) ? error : {};
  const code = failed["code"];
  return {
    code: typeof code === "number" ? code : -1,
    stdout: outputText(failed["stdout"]),
    stderr: outputText(failed["stderr"]),
  };
};

/** `scrollTo` に指定したスクロール先（`ScrollToOptions`）か */
export const isScrollToOptions = objectOf({
  required: {},
  optional: {
    top: isNumber,
    left: isNumber,
    behavior: oneOf(["auto", "instant", "smooth"] as const),
  },
});

/** 値が `type` の要素ならその要素。違えば例外を投げる */
export const elementOf = <T extends Element>({
  value,
  type,
}: {
  value: unknown;
  type: abstract new () => T;
}): T => {
  if (!(value instanceof type)) {
    throw new TypeError(`${type.name} ではない`);
  }
  return value;
};
