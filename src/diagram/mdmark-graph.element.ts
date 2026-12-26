import { resolveConfig } from "../config.ts";
import { render } from "../render/index.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { keepReadingPosition } from "../shared/reading-position.interact.ts";
import { zoomControlOf } from "../shared/zoom.interact.ts";
import {
  type DiagramDirective,
  isParamDefinition,
  type MdmarkChartDefinition,
  type MdmarkDefinition,
  type MdmarkParamDefinition,
  readDefinition,
} from "./definition.ts";
import { attachDiagrams } from "./diagram.interact.ts";
import {
  captureDiagramFocus,
  restoreDiagramFocus,
} from "./diagram-focus.interact.ts";
import { attachParams } from "./param.interact.ts";

/** 値の変更のイベントの値 */
export type MdmarkParamChangeDetail = {
  /** 動かしたスライダーの `knob.key` */
  key: string;
  /** スライダーの今の値 */
  value: number;
};

/** グラフのカスタム要素の名前 */
export const GRAPH_ELEMENT_NAME = "mdmark-graph";

/** 操作できる部品のカスタム要素の名前 */
export const PARAM_GRAPH_ELEMENT_NAME = "mdmark-param-graph";

/** `extends` に渡せる関数かを確認する。HTMLElement の無い環境（Node）の基底に使用する */
const isElementClass = (value: unknown): value is typeof HTMLElement =>
  typeof value === "function";

/** HTMLElement の無い環境（Node）で `extends` に渡す空の関数 */
const emptyBase: unknown = function emptyBase() {};

/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement === "undefined" && isElementClass(emptyBase)
    ? emptyBase
    : HTMLElement;

/** 部品の定義を `directive` のマーカーの範囲の Markdown にする */
const directiveMarkdown = ({
  directive,
  json,
}: {
  directive: DiagramDirective;
  json: string;
}): string =>
  [
    `<!-- ${directive} -->`,
    "",
    "```json",
    json,
    "```",
    "",
    `<!-- /${directive} -->`,
    "",
  ].join("\n");

/** 部品の定義を代入すると、次のマイクロタスクで図の部品か通知ブロックを描くカスタム要素の共通の処理 */
abstract class DiagramElement<Definition> extends BaseElement {
  #definition: Definition | undefined;
  #pending = false;
  #detach: (() => void) | undefined;

  /** 描く図の部品のマーカーの名前 */
  protected abstract readonly directive: DiagramDirective;
  /** 読み込めた定義がこの要素の種類の定義か */
  protected abstract isOwnDefinition(
    definition: MdmarkDefinition,
  ): definition is MdmarkDefinition & Definition;

  /** 部品の定義 */
  get definition(): Definition | undefined {
    return this.#definition;
  }

  set definition(value: Definition | undefined) {
    this.#definition = value;
    this.scheduleRender();
  }

  /** 登録する前に代入されていた定義を取り出してアクセサーへ設定し、描画を予約する */
  connectedCallback(): void {
    if (Object.hasOwn(this, "definition")) {
      const value: unknown = Reflect.get(this, "definition");
      Reflect.deleteProperty(this, "definition");
      Reflect.set(this, "definition", value);
    }
    this.scheduleRender();
  }

  /** 図の枠の操作を解除する（中身とプロパティは残す） */
  disconnectedCallback(): void {
    this.#detach?.();
    this.#detach = undefined;
  }

  /** 描画を次のマイクロタスクに 1 回だけ予約する */
  scheduleRender(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    queueMicrotask(() => {
      this.renderNow();
    });
  }

  /** 定義を確認し、誤りがあれば通知ブロックを、無ければ図の枠と図の部品を描いてフォーカスを戻す */
  renderNow(): void {
    this.#pending = false;
    if (!this.isConnected || this.#definition === undefined) {
      return;
    }
    const json = JSON.stringify(this.#definition);
    const result = readDefinition({
      directive: this.directive,
      blocks: [json],
    });
    if (!result.ok) {
      const notice = renderNotice({
        name: "definition",
        source: "data",
        reason: `を読み込めません。${result.problems[0] ?? ""}`,
      });
      this.#replace(() => {
        this.#detach?.();
        this.#detach = undefined;
        this.replaceChildren(this.#container(notice));
      });
      return;
    }
    const { definition } = result;
    if (definition !== undefined && this.isOwnDefinition(definition)) {
      this.#replace(() => {
        const focusRecord = captureDiagramFocus(this);
        this.#draw({ json, definition });
        if (focusRecord) {
          restoreDiagramFocus({ root: this, record: focusRecord });
        }
      });
    }
  }

  /** 要素の中身を、読んでいる箇所の表示位置を保って置き換える */
  #replace(redraw: () => void): void {
    keepReadingPosition({ element: this, timing: "sync", redraw });
  }

  /** 図の枠と図の部品を描いて操作を付け、前の図の枠の高さと拡大の倍率を戻す */
  #draw({ json, definition }: { json: string; definition: Definition }): void {
    const previous = this.querySelector<HTMLElement>(
      ".mdmark-diagram-viewport",
    );
    const height = previous?.style.height;
    const ratio = previous ? zoomControlOf(previous)?.ratio() : undefined;
    this.#detach?.();
    const root = this.#container(
      render({
        markdown: directiveMarkdown({ directive: this.directive, json }),
      }),
    );
    this.replaceChildren(root);
    const detachers = [
      attachDiagrams({
        root,
        placement: resolveConfig({}).tooltips.diagramPlacement,
      }),
      this.attachPart({ root, definition }),
    ];
    const viewport = root.querySelector<HTMLElement>(
      ".mdmark-diagram-viewport",
    );
    if (viewport && height) {
      viewport.style.height = height;
    }
    if (viewport && ratio !== undefined) {
      zoomControlOf(viewport)?.setRatio(ratio);
    }
    this.#detach = () => {
      for (const detach of detachers.reverse()) {
        detach();
      }
    };
  }

  /** 図の部品に固有の操作を付け、解除する関数を返却する */
  protected abstract attachPart(args: {
    root: HTMLElement;
    definition: Definition;
  }): () => void;

  /** class `mdmark` の要素に HTML を入れて返却する */
  #container(html: string): HTMLElement {
    const root = document.createElement("div");
    root.className = "mdmark";
    root.innerHTML = html;
    return root;
  }
}

/** グラフの定義を代入すると、`chart` のマーカーの範囲と同じ図の枠とグラフか通知ブロックを描くカスタム要素 */
export class MdmarkGraphElement extends DiagramElement<MdmarkChartDefinition> {
  protected readonly directive = "chart";
  protected isOwnDefinition(
    definition: MdmarkDefinition,
  ): definition is MdmarkChartDefinition {
    return !isParamDefinition(definition);
  }

  /** グラフは固有の操作を持たない */
  protected attachPart(): () => void {
    return () => {};
  }
}

/** 操作できる部品の定義を代入すると、`param` のマーカーの範囲と同じスライダーとグラフを描き、値の変更を `mdmark-param-change` で送信するカスタム要素 */
export class MdmarkParamGraphElement extends DiagramElement<MdmarkParamDefinition> {
  protected readonly directive = "param";
  protected isOwnDefinition(
    definition: MdmarkDefinition,
  ): definition is MdmarkParamDefinition {
    return isParamDefinition(definition);
  }

  protected override attachPart({
    root,
    definition,
  }: {
    root: HTMLElement;
    definition: MdmarkParamDefinition;
  }): () => void {
    return attachParams({
      root,
      definitions: [definition],
      options: {
        onChange: ({ key, value }) => {
          this.dispatchEvent(
            new CustomEvent<MdmarkParamChangeDetail>("mdmark-param-change", {
              detail: { key, value },
              bubbles: true,
              composed: true,
            }),
          );
        },
      },
    });
  }
}

/** 登録先に `mdmark-graph`・`mdmark-param-graph` が登録されていなければ、それぞれ登録する */
export const defineGraphElements = (registry: CustomElementRegistry): void => {
  if (registry.get(GRAPH_ELEMENT_NAME) === undefined) {
    registry.define(GRAPH_ELEMENT_NAME, MdmarkGraphElement);
  }
  if (registry.get(PARAM_GRAPH_ELEMENT_NAME) === undefined) {
    registry.define(PARAM_GRAPH_ELEMENT_NAME, MdmarkParamGraphElement);
  }
};
