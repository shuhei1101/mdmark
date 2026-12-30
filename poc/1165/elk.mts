// 案 B: 同じ見本を ELK の layered で配置し、同じ計り方で計測する。閉路の処理の既定は Mermaid 12.3.0 の既定のプリセットと同じ DEPTH_FIRST（環境変数 CYCLE で変更する）
import { createRequire } from "node:module";
import { T, Ln, stat, run } from "./samples.mts";
const ELK = createRequire(import.meta.url)("elkjs/lib/elk.bundled.js");
const elk = new ELK();
for (const [name, mk] of T) {
  const made = mk(); const chart = made.chart ?? made;
  const size = new Map(run(Ln, chart, made.overrides ?? {}).raw.nodes.map((n: any) => [n.id, n]));
  const dir = chart.direction === "TB" ? "DOWN" : "RIGHT";
  const kids = (p: any): any[] => [
    ...chart.nodes.filter((n: any) => n.parent === p).map((n: any) => ({ id: n.id, width: (size.get(n.id) as any).w, height: (size.get(n.id) as any).h })),
    ...chart.groups.filter((g: any) => g.parent === p).map((g: any) => ({ id: g.id, children: kids(g.id), layoutOptions: { "elk.padding": "[top=60,left=24,bottom=24,right=24]" } })).filter((g: any) => g.children.length > 0),
  ];
  try {
    const out = await elk.layout({ id: "#root", layoutOptions: { "elk.algorithm": "layered", "elk.direction": dir, "elk.hierarchyHandling": "INCLUDE_CHILDREN", "elk.edgeRouting": "ORTHOGONAL", "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES", "elk.layered.cycleBreaking.strategy": process.env["CYCLE"] ?? "DEPTH_FIRST", "elk.layered.spacing.nodeNodeBetweenLayers": "64", "elk.spacing.nodeNode": "48", "elk.json.edgeCoords": "ROOT", "elk.json.shapeCoords": "ROOT" },
      children: kids(undefined),
      edges: chart.edges.map((e: any) => ({ id: e.id, sources: [e.from], targets: [e.to], labels: e.label ? [{ text: e.label, width: Ln.wireLabelWidth(e.label), height: Ln.wireLabelHeight(e.label) }] : [] })) });
    const wires: any[] = []; const at = new Map<string, any>();
    const walk = (n: any) => { at.set(n.id, n); for (const e of n.edges ?? []) for (const s of e.sections ?? []) wires.push({ points: [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map((p: any) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]) }); (n.children ?? []).forEach(walk); };
    walk(out);
    const k = dir === "DOWN" ? "y" : "x"; const pos = ["user", "app", "s", "a", "g"].filter((i) => at.has(i)).map((i) => `${i}=${Math.round(at.get(i)[k])}`);
    console.log(name, "| 交差 長さ", stat(wires).join(" "), `| ${wires.length}/${chart.edges.length} 本 | ${Math.round(out.width)}x${Math.round(out.height)}`, pos.join(" "));
  } catch (e) { console.log(name, "ERR", String(e).slice(0, 150)); }
}
