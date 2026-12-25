import { paramDefinitionOf } from "../../definitions.ts";
import { STRENGTH_TEXT, wrapDirective } from "./diagrams.ts";

/** グラフの今の値の系列（`今の値（7）: 17・17・…`） */
const CURRENT_SERIES = /今の値（([^）]+)）: ([^、。 ]+)/;

/** 見本の操作できる部品のタイトルを `title` にし、値ごとの点を全て `base + 値` にした定義の JSON を作る */
export const paramText = ({
  title,
  base,
}: {
  title: string;
  base: number;
}): string => {
  const definition = paramDefinitionOf(STRENGTH_TEXT);
  return JSON.stringify({
    ...definition,
    title,
    table: Object.fromEntries(
      Object.entries(definition.table).map(([value, points]) => [
        value,
        points.map(() => base + Number(value)),
      ]),
    ),
  });
};

/** `paramText` の部品を `param` の範囲に記載した文書を作る */
export const paramMarkdown = (target: {
  title: string;
  base: number;
}): string => wrapDirective({ directive: "param", json: paramText(target) });

/** 要素の中の操作できる部品を、文書の順に返却する（2 つの文を比べる範囲が隠して持つ、描く前の文の中の部品は除く） */
export const paramsOf = (root: ParentNode): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(".mdmark-param")].filter(
    (param) => param.closest(".mdmark-compare-text[hidden]") === null,
  );

/** 操作できる部品のタイトル */
export const paramTitle = (param: HTMLElement): string =>
  param.querySelector(".mdmark-param-title")?.textContent ?? "";

/** 操作できる部品の、画面に出している今の値 */
export const paramOutput = (param: HTMLElement): string =>
  param.querySelector("output")?.textContent ?? "";

/** 操作できる部品のスライダーを値にして `input` を送信する */
export const setParam = ({
  param,
  value,
}: {
  param: HTMLElement;
  value: number;
}): void => {
  const slider = param.querySelector<HTMLInputElement>('input[type="range"]');
  if (slider === null) {
    throw new Error("スライダーが無い");
  }
  slider.value = String(value);
  slider.dispatchEvent(new Event("input", { bubbles: true }));
};

/** グラフが描いている今の値の系列の、値と `paramText` の `base`（全ての点が同じ値でなければ例外を投げる） */
export const drawnParam = (
  param: HTMLElement,
): { value: number; base: number } => {
  const label =
    param.querySelector('svg[role="img"]')?.getAttribute("aria-label") ?? "";
  const [, value = "", points = ""] = CURRENT_SERIES.exec(label) ?? [];
  const [point, ...others] = [...new Set(points.split("・"))];
  if (value === "" || point === undefined || others.length > 0) {
    throw new Error(`今の値の系列を読み取れない: ${label}`);
  }
  return { value: Number(value), base: Number(point) - Number(value) };
};
