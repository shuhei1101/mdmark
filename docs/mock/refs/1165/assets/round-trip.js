// #1165 のモック: 配布物の mount で map の図を描き、往復の線の示し方を案ごとに見せる
import { mount } from "../../../../../dist/index.js";
import { bodySource, closedSource, dataNote, dataSource, layoutOf, loopSource } from "./samples.js";
import { addSection, mapOf, sceneOf } from "./scene.js";

const scene = sceneOf({
  plan: ["a", "b", "now"],
  same: ["merge", "split"],
  data: ["normal", "long", "many", "over", "empty"],
  scheme: ["light", "dark"],
});
const catalog = document.getElementById("catalog");
const merge = scene.plan === "a";
const same = scene.same;
const now = scene.plan === "now";
const position = now ? {} : layoutOf("closed");
const closed = { ...position, lib: { ...position.lib, collapsed: true } };

const show = ({ title, source, data, width }) => {
  const host = addSection({ catalog, title, width });
  mount({
    el: host,
    markdown: mapOf({ title, source, data }),
    config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } },
  });
};

if (scene.data === "normal") {
  for (const [d, title] of [["LR", "左から右の図"], ["TD", "上から下の図"]]) {
    // 案 A の図は、配布物の計算でも修正後と同じ並びになる
    const layout = scene.plan === "b" ? { layout: layoutOf(d) } : undefined;
    show({ title, source: bodySource({ d, merge, same }), data: layout });
  }
  show({ title: "3 つのノードを循環する図", source: loopSource({ d: "LR", merge, same }), data: now ? undefined : { layout: layoutOf(merge ? "loopA" : "loopB") } });
  show({ title: "グループを閉じた図", source: closedSource({ merge }), data: { layout: closed } });
}
if (scene.data !== "normal" || merge) {
  const text = scene.data === "normal" ? "→ 依頼の内容を JSON で送信する\n\n← 処理の結果を JSON で返却する" : dataNote(scene.data);
  const data = merge && scene.data !== "empty" ? { notes: { "a->b": { text } } } : undefined;
  show({ title: "左から右の往復の線", source: dataSource({ d: "LR", data: scene.data, merge, same }), data });
  if (scene.data !== "normal") show({ title: "上から下の往復の線", source: dataSource({ d: "TD", data: scene.data, merge, same }), data });
}
