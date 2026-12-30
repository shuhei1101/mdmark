// 使用方法: node poc/1165/measure.mts {修正前の checkout の直下} {修正版の checkout の直下}
const [BASE, NEXT] = process.argv.slice(2).map((d) => d.replace(/\/?$/, "/"));
const R = NEXT!; const M = R + "src/map/";
const Lb = await import(BASE + "src/map/layout.ts"); const Ln = await import(M + "layout.ts"); const F = await import(M + "flowchart.ts");
const S = await import(M+"state-diagram.ts"), C = await import(M+"class-diagram.ts"), E = await import(M+"er.ts"), A = await import(M+"architecture.ts"), C4 = await import(M+"c4.ts");
const H = await import(R+"tests/unit/helpers/map.ts"), W = await import(R+"tests/unit/helpers/map-wire-labels.ts");
const body = (d: string) => `flowchart ${d}
  user([利用者])
  dev([サーバーの提供者])
  subgraph pc[利用者の PC]
    app[Claude Code]
    server["MCP サーバー（開始時に起動）"]
    target[手元のファイル・アプリ]
  end
  subgraph ai[Anthropic のサーバー]
    model[Claude のモデル]
  end
  user -->|① 依頼する| app
  app -->|② 依頼を送信する| model
  model -->|③ ツールを選ぶ| app
  app -->|④ ツールを呼び出す| server
  server -->|⑤ 操作する| target
  server -->|⑥ 結果を返却する| app
  app -->|⑦ 結果を送信する| model
  app -->|⑧ 回答を表示する| user
  server ---|パッケージを配布する| dev
`;
const loop = (d: string) => `flowchart ${d}
  s[開始] --> a[受付]
  subgraph g[処理]
    b[確認]
    c[修正]
  end
  a --> b
  b --> c
  c --> a
  b --> e[完了]
`;
const flow = (s: string) => { const p = F.parseFlowchart(s); return p.chart ?? p; };
const er = (s: string) => ({ chart: E.erToFlowchart({ er: E.parseErDiagram(s), groups: {} }) });
const st = (s: string) => S.stateToFlowchart(S.parseStateDiagram(s));
const c4 = (s: string) => C4.c4ToFlowchart(C4.parseC4(s));
const T: [string, () => any][] = [
 ["本文 LR",()=>flow(body("LR"))],["本文 TD",()=>flow(body("TD"))],["循環 LR",()=>flow(loop("LR"))],["循環 TD",()=>flow(loop("TD"))],
 ["FLOW",()=>flow(H.FLOW)],["HEADLESS_FLOW",()=>flow(H.HEADLESS_FLOW)],["labeledFlow LR",()=>flow(W.labeledFlow("LR"))],["labeledFlow TB",()=>flow(W.labeledFlow("TB"))],
 ["STATE",()=>st(H.STATE)],["LABELED_STATE",()=>st(W.LABELED_STATE)],
 ["CLASS",()=>C.classToFlowchart(C.parseClassDiagram(H.CLASS))],["LONG_CLASS",()=>C.classToFlowchart(C.parseClassDiagram(H.LONG_CLASS))],
 ["ER",()=>er(H.ER)],["ER_SUBGRAPH",()=>er(H.ER_SUBGRAPH)],["LABELED_ER",()=>er(W.LABELED_ER)],
 ["ARCH",()=>A.architectureToFlowchart(A.parseArchitecture(H.ARCH))],
 ["C4",()=>c4(H.C4)],["C4_CONTAINER",()=>c4(H.C4_CONTAINER)],["C4_COMPONENT",()=>c4(H.C4_COMPONENT)],["C4_DYNAMIC",()=>c4(H.C4_DYNAMIC)],["C4_DEPLOYMENT",()=>c4(H.C4_DEPLOYMENT)],["LABELED_C4",()=>c4(W.LABELED_C4)],
];
/** 箱ごとに直下の子へ持ち上げた線が閉路を持つか */
const cyclic = (c: any, ov: any) => {
  const par = new Map<string, any>([...c.groups, ...c.nodes].map((x: any) => [x.id, x.parent]));
  const chain = (id: string) => { const o = [id]; while (par.get(o.at(-1)!) !== undefined) o.push(par.get(o.at(-1)!)); return [...o, "#root"]; };
  const adj = new Map<string, Set<string>>();
  for (const e of c.edges) { if (ov[e.id]?.rankless) continue; const f = chain(e.from), t = chain(e.to);
    const lca = f.find((x) => t.includes(x))!; const a = f[f.indexOf(lca)-1], b = t[t.indexOf(lca)-1];
    if (a === undefined || b === undefined || a === b) continue;
    if (!adj.has(a)) adj.set(a, new Set()); adj.get(a)!.add(b); }
  const st = new Map<string, number>(); let found = false;
  const v = (x: string) => { st.set(x,1); for (const y of adj.get(x) ?? []) { if (st.get(y)===1) found = true; else if (!st.has(y)) v(y);} st.set(x,2); };
  for (const x of adj.keys()) if (!st.has(x)) v(x);
  return found;
};
const stat = (wires: any[]) => {
  const segs = wires.flatMap((w, i) => w.points.slice(1).map((q: any, k: number) => ({ i, a: w.points[k], b: q })));
  let len = 0, x = 0; for (const s of segs) len += Math.abs(s.a[0]-s.b[0]) + Math.abs(s.a[1]-s.b[1]);
  for (const h of segs) for (const v of segs) if (h.i !== v.i && h.a[1]===h.b[1] && v.a[0]===v.b[0]) { const X=v.a[0],Y=h.a[1];
    if (X>Math.min(h.a[0],h.b[0]) && X<Math.max(h.a[0],h.b[0]) && Y>Math.min(v.a[1],v.b[1]) && Y<Math.max(v.a[1],v.b[1])) x++; }
  return [x, Math.round(len)];
};
const run = (L: any, chart: any, overrides: any, view: any = { collapsed: [] }) => {
  const once = (spread: number) => { const p = L.layoutMap({ chart, view, options: { overrides, nodeFit: "height", spread, measureText: L.estimateTextWidth } });
    const q = { ...p, wires: L.spreadWireEnds(p) }; const s = L.separateWires(q); return { p, w: s.wires, crowded: s.crowded }; };
  const f = once(0); const g = f.crowded > 0 ? once(f.crowded) : f;
  return { raw: f.p, last: { ...g.p, wires: g.w } };
};
const same = (a: any, b: any) => JSON.stringify([a.nodes, a.groups, a.wires]) === JSON.stringify([b.nodes, b.groups, b.wires]);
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
