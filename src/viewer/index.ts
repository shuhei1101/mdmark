import type { ExportPayload } from "../cli/html.ts";
import { mount } from "../mount.ts";
import { isRecord } from "../shared/narrow.logic.ts";
import { startBundle } from "./bundle.ts";
import { type EmbeddedModules, prepareModules } from "./modules.ts";
import { knowledgeOptions, renderedOptions } from "./options.ts";

/** 書き出しの中身を埋めた `script` 要素の `id` */
const PAYLOAD_ID = "mdmark-payload";

/** 埋めた値が書き出しの中身の構造か（種類・設定・文書の並びを持つか） */
const isExportPayload = (value: unknown): value is ExportPayload =>
  isRecord(value) &&
  (value["kind"] === "document" || value["kind"] === "bundle") &&
  isRecord(value["config"]) &&
  Array.isArray(value["docs"]);

/** 埋めた中身を読み込む。無ければ例外を投げる */
const readPayload = (doc: Document): ExportPayload => {
  const element = doc.getElementById(PAYLOAD_ID);
  if (!element?.textContent) {
    throw new Error(`#${PAYLOAD_ID} がありません`);
  }
  const payload: unknown = JSON.parse(element.textContent);
  if (!isExportPayload(payload)) {
    throw new Error(`#${PAYLOAD_ID} が書き出しの中身の構造ではありません`);
  }
  return payload;
};

/** 書き出した HTML を起動する: 埋めた中身を読み込み、まとめたモジュールと拡張を用意してから、1 文書は描く先の要素に描き、まとめた HTML は画面を起動する。CLI がまとめる入口のモジュールが呼ぶ */
export const startViewer = async ({
  doc,
  embedded,
}: {
  doc: Document;
  embedded: EmbeddedModules;
}): Promise<void> => {
  const payload = readPayload(doc);
  await prepareModules({ embedded });
  const config = payload.config;
  if (payload.kind === "bundle") {
    startBundle({ doc, payload, config });
    return;
  }
  const target = doc.querySelector<HTMLElement>("article.mdmark");
  const entry = payload.docs.find((item) => item.path === payload.entry);
  if (!target || !entry) {
    throw new Error("描く先の要素か文書がありません");
  }
  mount({
    el: target,
    ...renderedOptions({ payload, doc: entry }),
    config,
    ...knowledgeOptions({ payload, docId: entry.docId }),
    ...(payload.icons ? { icons: payload.icons } : {}),
    documentKey: entry.path,
  });
};
