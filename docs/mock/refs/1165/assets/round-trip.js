// #1165 のモック: 配布物の mount で map の図を描き、往復の線の示し方を案ごとに見せる
import { mount } from "../../../../../dist/index.js";
import { bodySource, KIND_SCENES, closedSource, dataNote, dataSource, kindSource, layoutOf, loopSource } from "./samples.js";
import { addSection, drawArrows, mapOf, sceneOf } from "./scene.js";

const scene = sceneOf({
  plan: ["a", "b", "now"],
  same: ["merge", "split"],
  kinds: ["keep", "symbol", "merge"],
  data: ["normal", "long", "mixed", "many", "over", "empty", "kinds"],
  scheme: ["light", "dark"],
});
const catalog = document.getElementById("catalog");
const merge = scene.plan === "a";
const same = scene.same;
const now = scene.plan === "now";
const position = now ? {} : layoutOf("closed");
const closed = { ...position, lib: { ...position.lib, collapsed: true } };

const show = ({ title, source, data, width, styled = true }) => {
  const host = addSection({ catalog, title, width });
  drawArrows(host);
  if (!["normal", "kinds"].includes(scene.data)) host.classList.add("mock-full-tip");
  mount({
    el: host,
    markdown: mapOf({ title, source, data }),
    config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false }, ...(styled ? { map: { lines: { "-.->": { dash: "dashed" } } } } : {}) },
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
if (scene.data === "kinds") {
  for (const kindScene of KIND_SCENES)
    for (const d of ["LR", "TD"])
      show({
        title: `${kindScene.title}（${d === "LR" ? "左から右" : "上から下"}）`,
        source: kindSource({ d, scene: kindScene, merge, same, kinds: scene.kinds }),
        data: { layout: layoutOf(`kind${d}`) },
        styled: kindScene.styled,
      });
} else if (scene.data !== "normal" || merge) {
  // 行数の多いラベルは、左から右の図でノードの位置を指定する
  const tall = merge && ["many", "over"].includes(scene.data);
  const dataOf = (d) => {
    if (!merge || scene.data === "empty") return undefined;
    const text = scene.data === "normal" ? "→ 依頼の内容を JSON で送信する\n\n← 処理の結果を JSON で返却する" : dataNote({ data: scene.data, d });
    return { notes: { "a->b": { text } }, ...(tall && d === "LR" ? { layout: layoutOf("tall") } : {}) };
  };
  for (const [d, title] of [["LR", "左から右の往復の線"], ["TD", "上から下の往復の線"]])
    if (d === "LR" || scene.data !== "normal") show({ title, source: dataSource({ d, data: scene.data, merge, same }), data: dataOf(d) });
}
