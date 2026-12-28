import { vi } from "vitest";
import { WAIT_TIMEOUT_MS } from "./timeouts.ts";

/** 条件の成立を待つ関数の 2 つ目の引数 */
type WaitOptions = number | { timeout?: number; interval?: number };

/** `timeout` が無い場合のみ `WAIT_TIMEOUT_MS` を補う。数か `timeout` を記載した場合は、その値を優先する */
const withWaitDefault = (options?: WaitOptions): WaitOptions =>
  typeof options === "number"
    ? options
    : { timeout: WAIT_TIMEOUT_MS, ...options };

const { waitFor, waitUntil } = vi;

// Vitest は `vi.waitFor` の既定（1 秒）を変える設定を持たないため、既定を補う関数に置き換える
vi.waitFor = (...[callback, options]) =>
  waitFor(callback, withWaitDefault(options));
vi.waitUntil = (...[callback, options]) =>
  waitUntil(callback, withWaitDefault(options));
