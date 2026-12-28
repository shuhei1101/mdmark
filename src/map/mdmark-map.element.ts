import { resolveConfig } from "../config.ts";
import { attachMermaid } from "../mermaid.ts";
import { pageModuleLimit } from "../module-limit.ts";
import { loadPartModule, reportPartFailureOnce } from "../part-modules.ts";
import { collectWarnings, render } from "../render/index.ts";
import { isFocusLost } from "../shared/focus-target.interact.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import { renderNotice } from "../shared/notice.part.ts";
import { keepReadingPosition } from "../shared/reading-position.interact.ts";
import type { LocateMapItem } from "./flow-view.ts";
import type { MapHooks } from "./index.ts";
import {
  captureMapFocus,
  type MapFocusRecord,
  restoreMapFocus,
} from "./mdmark-map-focus.interact.ts";
import type { MapState } from "./state.ts";
import { mapKindOf } from "./structure.ts";

/** ノードの押下のイベントの値 */
export type MdmarkNodeClickDetail = {
  /** 押したノードの Mermaid の ID */
  id: string;
};

/** map の設定 */
export type MdmarkMapOptions = {
  /** 図のタイトル */
  title?: string;
  /** 描いた直後に強調するノード */
  focus?: string;
  /** 変更前の Mermaid。差分を計画した変更として描く */
  before?: string;
  /** 図の右上のパネルに Raw の切り替えのボタンを出すか */
  raw?: boolean;
  /** 図の上のホイールで拡大・縮小するか */
  wheelZoom?: boolean;
  /** 図の枠を要素の高さいっぱいに広げるか */
  fill?: boolean;
  /** map が描かない種類の図の表示（`notice` は描ける図の種類の通知、`mermaid` は mermaid のコードブロックと同じ図） */
  unsupported?: "notice" | "mermaid";
};

/** カスタム要素の名前 */
export const MAP_ELEMENT_NAME = "mdmark-map";

/** 代入を受け取るプロパティ */
const PROPERTIES = ["source", "data", "options"] as const;

/** `options` が受け付けるキー */
const OPTION_KEYS: readonly string[] = [
  "title",
  "focus",
  "before",
  "raw",
  "wheelZoom",
  "fill",
  "unsupported",
];

/** mermaid の図の `render` の id を重ならせないための通し番号 */
let mermaidCounter = 0;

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

/** 指定の誤り */
type MapIssue = { name: string; reason: string };

/** HTML コメントの中に埋める JSON。`-->` で閉じないよう、`--` の 2 つ目の `-` を JSON の Unicode エスケープにする（`--` は文字列の中にだけ現れ、数値の符号は変えない） */
const commentJson = (value: unknown): string => {
  // `undefined`・関数は JSON にならず `undefined` を返却する
  const json: unknown = JSON.stringify(value);
  return (typeof json === "string" ? json : "").replaceAll("--", "-\\u002d");
};

/** `source` を、中の最も長い ``` の連続より 1 つ長いフェンスのコードブロックにする */
const fencedMermaid = (source: string): string => {
  const longest = Math.max(
    0,
    ...[...source.matchAll(/`+/g)].map((match) => match[0].length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}mermaid\n${source}${source.endsWith("\n") ? "" : "\n"}${fence}`;
};

/** map の範囲の Markdown を組み立てる */
const mapMarkdown = ({
  source,
  data,
  settings,
}: {
  source: string;
  data: unknown;
  settings: MdmarkMapOptions | undefined;
}): string => {
  const markerArgs =
    settings === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(settings).filter(
            ([key]) => key === "title" || key === "focus",
          ),
        );
  const open =
    markerArgs === undefined || Object.keys(markerArgs).length === 0
      ? "<!-- map -->"
      : `<!-- map: ${commentJson(markerArgs)} -->`;
  const supplement =
    data === undefined ? "" : `\n<!-- map-data: ${commentJson(data)} -->\n`;
  return `${open}\n\n${fencedMermaid(source)}\n${supplement}\n<!-- /map -->\n`;
};

/** `source`・`options` を確かめ、誤りがあれば最初の 1 つを返却する */
const checkSpec = ({
  source,
  options,
}: {
  source: unknown;
  options: unknown;
}): MapIssue | undefined => {
  if (typeof source !== "string") {
    return {
      name: "source",
      reason: "は Mermaid の文字列で指定してください。",
    };
  }
  if (options === undefined) {
    return undefined;
  }
  if (!isRecord(options)) {
    return {
      name: "options",
      reason: "は title・focus を持つオブジェクトで指定してください。",
    };
  }
  const unknownKey = Object.keys(options).find(
    (key) => !OPTION_KEYS.includes(key),
  );
  if (unknownKey !== undefined) {
    return {
      name: `options.${unknownKey}`,
      reason: `は指定できません。${OPTION_KEYS.join("・")} だけを指定してください。`,
    };
  }
  return optionValueIssue(options);
};

/** `options` の値の型の誤り */
const optionValueIssue = (
  options: Record<string, unknown>,
): MapIssue | undefined => {
  if (
    options["before"] !== undefined &&
    typeof options["before"] !== "string"
  ) {
    return {
      name: "options.before",
      reason: "は変更前の Mermaid の文字列で指定してください。",
    };
  }
  const flag = (["raw", "wheelZoom", "fill"] as const).find(
    (key) => options[key] !== undefined && typeof options[key] !== "boolean",
  );
  if (flag) {
    return { name: `options.${flag}`, reason: "は真偽値で指定してください。" };
  }
  if (
    options["unsupported"] !== undefined &&
    options["unsupported"] !== "notice" &&
    options["unsupported"] !== "mermaid"
  ) {
    return {
      name: "options.unsupported",
      reason: "は notice・mermaid のどちらかで指定してください。",
    };
  }
  return undefined;
};

/** Mermaid と補足を代入すると、次のマイクロタスクで map の範囲と同じ図か通知ブロックを描き、ノードの押下を `mdmark-node-click` で送信するカスタム要素 */
export class MdmarkMapElement extends BaseElement {
  #source: string | undefined;
  #data: object | undefined;
  #options: MdmarkMapOptions | undefined;
  #pending = false;
  #detach: (() => void) | undefined;
  /** 描画の番号。部品のモジュールを待つ間に次の描画が始まったら、前の描画をやめる */
  #renders = 0;
  /** mermaid の図を描き終えるのを待つ間に保つ、フォーカスの記録 */
  #focusRecord: MapFocusRecord | undefined;
  /** 図の状態の記録。代入と、要素を取り除いて戻した後も保つ */
  #states = new Map<string, Partial<MapState>>();
  /** 最後に描いた map の図の種類。通知ブロックと mermaid の図では変えない */
  #drawnKind: ReturnType<typeof mapKindOf>;

  /** Mermaid */
  get source(): string | undefined {
    return this.#source;
  }

  set source(value: string | undefined) {
    this.#source = value;
    this.scheduleRender();
  }

  /** 補足 */
  get data(): object | undefined {
    return this.#data;
  }

  set data(value: object | undefined) {
    this.#data = value;
    this.scheduleRender();
  }

  /** map の設定 */
  get options(): MdmarkMapOptions | undefined {
    return this.#options;
  }

  set options(value: MdmarkMapOptions | undefined) {
    this.#options = value;
    this.scheduleRender();
  }

  /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、描画を予約する */
  connectedCallback(): void {
    for (const name of PROPERTIES) {
      if (Object.hasOwn(this, name)) {
        const value: unknown = Reflect.get(this, name);
        Reflect.deleteProperty(this, name);
        Reflect.set(this, name, value);
      }
    }
    this.scheduleRender();
  }

  /** `document` の受け取りを解除する（プロパティは残し、ページへ戻すと描き直す） */
  disconnectedCallback(): void {
    this.#renders += 1;
    this.#detach?.();
    this.#detach = undefined;
    this.#focusRecord = undefined;
  }

  /** 描画を次のマイクロタスクに 1 回だけ予約する */
  scheduleRender(): void {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    queueMicrotask(() => {
      void this.renderNow();
    });
  }

  /** `renderId` の描画が最新で、要素がまだ文書にあるか（`await` の後に確かめる） */
  #isCurrentRender(renderId: number): boolean {
    return renderId === this.#renders && this.isConnected;
  }

  /** 指定を確認し、map の範囲の Markdown を `render` して `attachMap` で図にする */
  async renderNow(): Promise<void> {
    this.#pending = false;
    if (!this.isConnected || this.#source === undefined) {
      return;
    }
    this.#renders += 1;
    const renderId = this.#renders;
    this.#markFill(this.#source);
    if (this.#drawsMermaid(this.#source)) {
      this.#drawMermaid({ source: this.#source, renderId });
      return;
    }
    const markdown = this.#markdownOrNotice(this.#source);
    if (markdown === undefined) {
      return;
    }
    const module = await this.#loadMapModule();
    if (!module || !this.#isCurrentRender(renderId)) {
      return;
    }
    const kind = mapKindOf(this.#source);
    if (kind !== this.#drawnKind) {
      this.#states = new Map();
      this.#drawnKind = kind;
    }
    this.#replace(() => {
      this.#captureFocus();
      this.#detach?.();
      const root = this.#container(render({ markdown }));
      this.replaceChildren(root);
      let locate: LocateMapItem | undefined;
      this.#detach = module.attachMap({
        root,
        // 中へ入ったグループを URL から読まず、書き込みもしない
        config: resolveConfig({ config: { map: { url_state: false } } }),
        hooks: this.#mapHooks((locateItem) => {
          locate = locateItem;
        }),
      });
      this.#restoreFocus(locate);
    });
  }

  /** 要素の中身を、読んでいる箇所の表示位置を保って置き換える */
  #replace(redraw: () => void): void {
    keepReadingPosition({ element: this, timing: "sync", redraw });
  }

  /** 描き直す直前のフォーカスの場所を記録する。前の描画を終える前で、どの要素もフォーカスを持たなければ、前の記録を保つ */
  #captureFocus(): void {
    const record = captureMapFocus(this);
    if (record || !isFocusLost()) {
      this.#focusRecord = record;
    }
  }

  /** 待つ間に別の要素へ移っていなければ、記録に対応する要素へフォーカスを戻し、記録を消す */
  #restoreFocus(locate?: LocateMapItem): void {
    const record = this.#focusRecord;
    this.#focusRecord = undefined;
    if (record && isFocusLost()) {
      restoreMapFocus({ root: this, record, locate });
    }
  }

  /** 高さいっぱいの図は attachDiagrams が一番近い mdmark-map の要素の `data-fill` で決める（通知ブロックにするときは付けない） */
  #markFill(source: string): void {
    this.toggleAttribute(
      "data-fill",
      this.#options?.fill === true &&
        checkSpec({ source, options: this.#options }) === undefined,
    );
  }

  /** `unsupported: "mermaid"` で、指定に誤りが無く map が描かない種類の `source` か */
  #drawsMermaid(source: string): boolean {
    return (
      this.#options?.unsupported === "mermaid" &&
      checkSpec({ source, options: this.#options }) === undefined &&
      mapKindOf(source) === undefined
    );
  }

  /** map の部品のモジュールを読み込む。読み込めなければ通知ブロックを描いて `undefined` を返却する */
  async #loadMapModule(): Promise<
    Awaited<ReturnType<typeof loadPartModule<"map">>>["module"] | undefined
  > {
    try {
      const { module } = await loadPartModule({
        name: "map",
        limit: pageModuleLimit(),
      });
      return module;
    } catch (error) {
      reportPartFailureOnce({ name: "map", error });
      this.#drawNotice(renderNotice({ name: "map", source: "part" }));
      return undefined;
    }
  }

  /** `attachMap` に指定する変更前・Raw・ホイールの指定と、ノードの押下の送信と、ノードの場所を返却する関数の受け取り */
  #mapHooks(onLocate: MapHooks["onLocate"]): MapHooks {
    return {
      onLocate,
      moduleLimit: pageModuleLimit(),
      states: this.#states,
      before: this.#options?.before,
      raw: this.#options?.raw,
      wheelZoom: this.#options?.wheelZoom,
      onNodeClick: (id) => {
        this.dispatchEvent(
          new CustomEvent<MdmarkNodeClickDetail>("mdmark-node-click", {
            detail: { id },
            bubbles: true,
            composed: true,
          }),
        );
      },
    };
  }

  /** map が描かない種類の `source` を、mermaid のコードブロックを描くときと同じ部品と図の枠で描く（ノードの押下は送信しない） */
  #drawMermaid({
    source,
    renderId,
  }: {
    source: string;
    renderId: number;
  }): void {
    const config = resolveConfig({});
    const root = this.#container(render({ markdown: fencedMermaid(source) }));
    mermaidCounter += 1;
    const mountId = mermaidCounter;
    this.#replace(() => {
      this.#captureFocus();
      this.#detach?.();
      this.replaceChildren(root);
      const attached = attachMermaid({
        root,
        scope: this,
        config,
        mountId,
        isCurrent: () => this.#isCurrentRender(renderId),
        modules: new Map(),
        placement: config.tooltips.diagramPlacement,
        limit: pageModuleLimit(),
      });
      this.#detach = attached.detach;
      void attached.ready.finally(() => {
        if (this.#isCurrentRender(renderId)) {
          this.#restoreFocus();
        }
      });
    });
  }

  /** 指定を確認して map の範囲の Markdown を返却する。誤りがあれば通知ブロックにして `undefined` を返却する */
  #markdownOrNotice(source: string): string | undefined {
    const issue = checkSpec({ source, options: this.#options });
    if (issue) {
      this.#showNotice(issue);
      return undefined;
    }
    const markdown = mapMarkdown({
      source,
      data: this.#data,
      settings: this.#options,
    });
    const warning = collectWarnings({ markdown })[0];
    if (warning) {
      this.#showNotice({
        name: /補足/.test(warning.message) ? "data" : "source",
        reason: `を読み込めません。${warning.message}`,
      });
      return undefined;
    }
    return markdown;
  }

  /** 要素の中を、指定の誤りの通知ブロックにする */
  #showNotice(issue: MapIssue): void {
    this.#drawNotice(
      renderNotice({
        name: issue.name,
        source: "data",
        reason: issue.reason,
      }),
    );
  }

  /** 要素の中を通知ブロックの HTML にし、フォーカスの記録を消す */
  #drawNotice(html: string): void {
    this.#replace(() => {
      this.#detach?.();
      this.#detach = undefined;
      this.#focusRecord = undefined;
      this.replaceChildren(this.#container(html));
    });
  }

  /** class `mdmark` の要素に HTML を入れて返却する */
  #container(html: string): HTMLElement {
    const root = document.createElement("div");
    root.className = "mdmark";
    root.innerHTML = html;
    return root;
  }
}

/** 登録先に `mdmark-map` が登録されていなければ `MdmarkMapElement` を登録する */
export const defineMapElement = (registry: CustomElementRegistry): void => {
  if (registry.get(MAP_ELEMENT_NAME) === undefined) {
    registry.define(MAP_ELEMENT_NAME, MdmarkMapElement);
  }
};
