import { ownsElement } from "../shared/own-scope.interact.ts";
import { renderChart } from "./chart.part.ts";
import type { MdmarkParamDefinition } from "./definition.ts";
import { DIAGRAM_REDRAW_EVENT, renumberIds } from "./diagram.interact.ts";
import { legendFor, renderLegendItems } from "./diagram.part.ts";
import { paramChart, paramJson, renderCopyStatus } from "./param.part.ts";

// 操作を付けた回数の通し番号。`id` を重ならせないために使用する
let attachCounter = 0;

/** 操作できる部品の操作を付けるときの指定 */
export type ParamOptions = {
  /** 操作できる部品のカスタム要素だけが指定する。スライダーの `input` ごとに、グラフを描き直した後で `knob.key` と今の値で呼ぶ */
  onChange?: ((args: { key: string; value: number }) => void) | undefined;
};

/** 操作できる部品 1 つに、スライダーの値でグラフを再描画する操作と、今の値を写す操作を付け、削除する関数を返却する */
const attachParam = ({
  root,
  definition,
  options,
}: {
  root: HTMLElement;
  definition: MdmarkParamDefinition;
  options: ParamOptions;
}): (() => void) => {
  const input = root.querySelector<HTMLInputElement>('input[type="range"]');
  const output = root.querySelector<HTMLOutputElement>(
    ".mdmark-param-knob output",
  );
  const copyButton =
    root.querySelector<HTMLButtonElement>(".mdmark-param-copy");
  const status = root.querySelector<HTMLElement>(".mdmark-param-status");
  const fallback = root.querySelector<HTMLElement>(".mdmark-param-fallback");
  const code = fallback?.querySelector("code");
  const stage = root.querySelector<HTMLElement>(".mdmark-diagram-stage");
  const legend = root.querySelector<HTMLElement>(".mdmark-diagram-legend");
  if (!input || !output || !copyButton || !status || !fallback || !code) {
    return () => {};
  }
  const controller = new AbortController();
  const { signal } = controller;
  let value = Number(input.value);

  /** 前の通知と選んで写す JSON を削除する */
  const clearStatus = (): void => {
    status.textContent = "";
    delete status.dataset["state"];
    fallback.hidden = true;
  };

  // 再描画するたびの通し番号。項目のツールチップの `id` を重ならせないために使用する
  let redraws = 0;
  const figure = root.querySelector<HTMLElement>("figure.mdmark-diagram");

  /** グラフを今の値の系列で再描画する。タイトルと倍率は保ち、項目のツールチップを入れ替える */
  const redraw = (): void => {
    const chart = paramChart({ definition, value });
    redraws += 1;
    const prefix =
      root.querySelector(".mdmark-param-title")?.id.replace(/-title$/, "") ??
      "mdmark-param";
    const part = renderChart({
      definition: chart,
      id: `${prefix}-redraw-${String(redraws)}`,
    });
    if (stage) {
      stage.innerHTML = part.html;
    }
    const viewport = figure?.querySelector<HTMLElement>(
      ".mdmark-diagram-viewport",
    );
    if (figure && viewport) {
      for (const tip of figure.querySelectorAll(".mdmark-diagram-tip")) {
        tip.remove();
      }
      viewport.insertAdjacentHTML("afterend", part.tips);
      figure.dispatchEvent(new Event(DIAGRAM_REDRAW_EVENT));
    }
    if (legend) {
      legend.innerHTML = renderLegendItems({ id: "", items: legendFor(chart) });
    }
  };

  input.addEventListener(
    "input",
    () => {
      value = Number(input.value);
      output.textContent = String(value);
      // 値を変えたら前の通知は古くなる
      clearStatus();
      redraw();
      options.onChange?.({ key: definition.knob.key, value });
    },
    { signal },
  );

  /** コピーしたか・写せなかったかを通知する。写せなかったときは、選んで写せる JSON を出す */
  const notify = ({
    state,
    json,
  }: {
    state: "copied" | "failed";
    json: string;
  }): void => {
    status.dataset["state"] = state;
    status.innerHTML = renderCopyStatus(state);
    fallback.hidden = state === "copied";
    code.textContent = json;
  };

  /** 今の値をクリップボードへ写し、写せたかを知らせる */
  const copyValue = async (): Promise<void> => {
    const json = paramJson({ knob: definition.knob, value });
    try {
      await navigator.clipboard.writeText(json);
      notify({ state: "copied", json });
    } catch {
      notify({ state: "failed", json });
    }
  };
  copyButton.addEventListener(
    "click",
    () => {
      void copyValue();
    },
    { signal },
  );

  return () => {
    controller.abort();
  };
};

/** `element` の中の操作できる部品に、`root` の中の順に `offset` を加算した番号を `data-param-index` で付ける。部品を並べ替える・複製する・別の文書に差し込む前に呼び、`attachParams` が部品ごとに自分の定義を参照できるようにする。付いている番号は変えない */
export const tagParams = ({
  root,
  element = root,
  offset = 0,
}: {
  root: ParentNode;
  element?: ParentNode;
  offset?: number;
}): void => {
  const params = [...root.querySelectorAll<HTMLElement>(".mdmark-param")];
  for (const param of element.querySelectorAll<HTMLElement>(".mdmark-param")) {
    param.dataset["paramIndex"] ??= String(params.indexOf(param) + offset);
  }
};

/** `root` の中の操作できる部品ごとに、スライダーの値でグラフを再描画する操作と、今の値を写す操作を付ける。`data-param-index` を持つ部品はその番号の、持たない部品は `div.mdmark-param` の並びの順の `definitions` を参照する。付けた操作を削除する関数を返却する */
export const attachParams = ({
  root,
  definitions,
  options = {},
}: {
  root: HTMLElement;
  definitions: MdmarkParamDefinition[];
  options?: ParamOptions;
}): (() => void) => {
  attachCounter += 1;
  const detachers: Array<() => void> = [];
  root
    .querySelectorAll<HTMLElement>(".mdmark-param")
    .forEach((...[param, index]) => {
      const definition =
        definitions[Number(param.dataset["paramIndex"] ?? index)];
      if (!definition || !ownsElement({ root, element: param })) {
        return;
      }
      const title = param.getAttribute("aria-labelledby") ?? "";
      // 同じページに文書を 2 つ以上描いても `id` が重ならないようもう一度振る
      renumberIds({
        scope: param,
        from: title.replace(/-title$/, ""),
        to: `mdmark-param-${String(attachCounter)}-${String(index)}`,
      });
      detachers.push(attachParam({ root: param, definition, options }));
    });
  return () => {
    for (const detach of detachers.reverse()) {
      detach();
    }
  };
};
