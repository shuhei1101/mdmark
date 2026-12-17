import { expect } from "vitest";

// vitest の非対称の照合（expect.stringMatching など）は any を返却するため、期待値のオブジェクト・配列に置くときは unknown で受ける

/** `expect.stringMatching` */
export const textMatching = (pattern: string | RegExp): unknown =>
  expect.stringMatching(pattern);

/** `expect.stringContaining` */
export const textContaining = (text: string): unknown =>
  expect.stringContaining(text);

/** `expect.objectContaining` */
export const objectContaining = (object: Record<string, unknown>): unknown =>
  expect.objectContaining(object);

/** `expect.arrayContaining` */
export const arrayContaining = (items: unknown[]): unknown =>
  expect.arrayContaining(items);

/** `expect.any(Number)` */
export const anyNumber = (): unknown => expect.any(Number);
