import { codeWrapParts } from "./table-code-wrap.logic.ts";

/** CSS 変数 `--mdmark-table-code-wrap-max`・`--mdmark-table-code-wrap-start` を整数として取得できないときに使用する値 */
export const CODE_WRAP_DEFAULTS = { max: 32, start: 16 } as const;

/** CSS 変数の計算値を整数として返却する（整数でなければ `undefined`） */
const integerOf = ({
  style,
  name,
}: {
  style: CSSStyleDeclaration;
  name: string;
}) => {
  const text = style.getPropertyValue(name).trim();
  const value = Number(text);
  return text !== "" && Number.isInteger(value) ? value : undefined;
};

/** 折り返す文字数。どちらかが整数でないか、開始が 1 未満か、最大が開始未満なら既定の値 */
const wrapLengthsOf = (root: HTMLElement): { max: number; start: number } => {
  const style = getComputedStyle(root);
  const max = integerOf({ style, name: "--mdmark-table-code-wrap-max" });
  const start = integerOf({ style, name: "--mdmark-table-code-wrap-start" });
  return max === undefined || start === undefined || start < 1 || max < start
    ? CODE_WRAP_DEFAULTS
    : { max, start };
};

/** 描いた表のセルの中の、最大の文字数より長い行内のコードを、区切った部分の `span` と `wbr` に差し替える */
export const wrapTableCodes = (root: HTMLElement): void => {
  const { max, start } = wrapLengthsOf(root);
  for (const code of root.querySelectorAll<HTMLElement>(
    ":is(th, td) code:not(.mdmark-code-wrap)",
  )) {
    const onlyText = [...code.childNodes].every(
      (node) => node.nodeType === Node.TEXT_NODE,
    );
    const text = code.textContent ?? "";
    if (!onlyText || Array.from(text).length <= max) {
      continue;
    }
    const nodes = codeWrapParts({ text, start, max }).flatMap(
      (...[part, i]) => {
        const span = document.createElement("span");
        span.className = "mdmark-code-wrap-part";
        span.textContent = part;
        return i === 0 ? [span] : [document.createElement("wbr"), span];
      },
    );
    code.classList.add("mdmark-code-wrap");
    code.replaceChildren(...nodes);
  }
};
