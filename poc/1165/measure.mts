// 使用方法: CROSS={交差の重み} node poc/1165/measure.mts {修正前の checkout の直下} {修正版の checkout の直下}（絶対パス）
import { T, Lb, Ln, flow, body, loop, cyclic, stat, run, same } from "./samples.mts";
let fail = 0;
for (const [name, mk] of T) {
  const made = mk(); const chart = made.chart ?? made; const ov = made.overrides ?? {};
  const a = run(Lb, chart, ov), b = run(Ln, chart, ov); const cyc = cyclic(chart, ov);
  const [xa, la] = stat(a.last.wires), [xb, lb] = stat(b.last.wires);
  const ok = !cyc ? same(a.last, b.last) : name.startsWith("本文") ? xb < xa && lb < la : xb <= xa && lb <= la;
  if (!ok) fail++;
  console.log([ok ? "OK" : "NG", name, cyc ? "閉路あり" : "閉路なし", `交差 ${xa}→${xb}`, `長さ ${la}→${lb}`, same(a.last, b.last) ? "座標一致" : "座標変化", `(前処理 ${stat(a.raw.wires)}→${stat(b.raw.wires)})`].join(" | "));
}
const at = (r: any, id: string) => [...r.nodes, ...r.groups].find((n: any) => n.id === id);
for (const [d, k] of [["LR", "x"], ["TD", "y"]] as const) {
  const m = run(Ln, flow(body(d)), {}).last, c = run(Ln, flow(loop(d)), {}).last;
  const o1 = at(m, "user")[k] < at(m, "app")[k], o2 = at(c, "s")[k] < at(c, "a")[k] && at(c, "a")[k] < at(c, "g")[k];
  if (!o1 || !o2) fail++;
  console.log(o1 && o2 ? "OK" : "NG", "始点の並び", d, "user", at(m, "user")[k], "app", at(m, "app")[k], "| s", at(c, "s")[k], "a", at(c, "a")[k], "g", at(c, "g")[k]);
}
console.log("NG の件数", fail);
