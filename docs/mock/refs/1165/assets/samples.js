// #1165 のモック: 往復の線を持つ構成図の見本。plan の `now`・`b` は線を記載のとおり 1 本ずつ、`a` は往復を 1 本にまとめて描く

const HEAD = (d) => `flowchart ${d}
  user([利用者])
  dev([サーバーの提供者])
  subgraph pc[利用者の PC]
    app[Claude Code]
    server["MCP サーバー（開始時に起動）"]
    target[手元のファイル・アプリ]
  end
  subgraph ai[Anthropic のサーバー]
    model[Claude のモデル]
  end`;

/** [元, 先, ラベル] の並び（起点 Issue #1163 の図） */
const WIRES = [
  ["user", "app", "① 依頼する"],
  ["app", "model", "② 依頼を送信する"],
  ["model", "app", "③ ツールを選ぶ"],
  ["app", "server", "④ ツールを呼び出す"],
  ["server", "target", "⑤ 操作する"],
  ["server", "app", "⑥ 結果を返却する"],
  ["app", "model", "⑦ 結果を送信する"],
  ["app", "user", "⑧ 回答を表示する"],
];

/** 1 本にまとめた線のラベルの行数の上限。超えた分は件数にまとめ、全てをツールチップに出す */
const LABEL_LINES = 4;

/** 1 行の幅の上限（px）。左から右の図で線の上に配置できるラベルの最大の幅（配布物の `wireLabelMax` の 260px）から、余白と枠線の 14px を引いた値 */
const LINE_MAX = 246;
/** 1 文字の幅（px）。全角を 12px、半角を 0.6 倍とみなす（配布物の見積もりと同じ） */
const charWidth = (char) => (/[\x20-\x7e]/.test(char) ? 7.2 : 12);
/** 幅の上限を超える行の末尾を `…` に省略する */
const clip = (line) => {
  const chars = Array.from(line);
  if (chars.reduce((sum, char) => sum + charWidth(char), 0) <= LINE_MAX) return line;
  let width = charWidth("…");
  const end = chars.findIndex((char) => (width += charWidth(char)) > LINE_MAX);
  return `${chars.slice(0, end).join("")}…`;
};

const quote = (text) => (text === "" ? "" : `|"${text}"|`);

/** 線の並びの Mermaid。`merge` なら、往復する 2 つのノードの線を両端に矢じりを持つ 1 本にまとめ、ラベルの前に向きの矢印を付ける。
 * `same` が `split` なら、同じ向きの 2 本目からはまとめず、別の線にする。
 * `kinds` が `keep` なら、描いた外観が同じ線のみをまとめる。`symbol` なら、Mermaid の記号が同じ線のみをまとめる。
 * `merge` なら、種類が異なる線も、始めに記載した線の種類で 1 本にまとめる。`styled` は、設定の `map.lines` に記号ごとの外観があるか */
export const wiresOf = ({ wires, d, merge, same, kinds = "keep", styled = true }) => {
  const linkOf = (at) => wires[at][3] ?? "-->";
  const isDirected = (at) => linkOf(at).endsWith(">");
  const isAlike = (one, other) => kinds === "merge" || linkOf(one) === linkOf(other) || (kinds === "keep" && !styled && isDirected(one) === isDirected(other));
  const [go, back] = d === "LR" ? ["→", "←"] : ["↓", "↑"];
  const lines = [];
  const used = new Set();
  wires.forEach(([from, to, label], index) => {
    if (used.has(index)) return;
    const pair = wires.flatMap(([a, b], at) =>
      !used.has(at) && ((a === from && b === to) || (a === to && b === from)) && isAlike(at, index) ? [at] : [],
    );
    if (!merge || !pair.some((at) => wires[at][0] === to)) {
      lines.push(`  ${from} ${linkOf(index)}${quote(label)} ${to}`);
      return;
    }
    const seen = new Set();
    const kept = pair.filter((at) => {
      if (same === "merge") return true;
      const first = !seen.has(wires[at][0]);
      seen.add(wires[at][0]);
      return first;
    });
    for (const at of kept) used.add(at);
    const texts = kept.filter((at) => wires[at][2] !== "").map((at) => clip(`${isDirected(at) ? `${wires[at][0] === from ? go : back} ` : ""}${wires[at][2]}`));
    const text = (texts.length > LABEL_LINES ? [...texts.slice(0, LABEL_LINES - 1), `ほか ${texts.length - LABEL_LINES + 1} 件`] : texts).join("<br>");
    const [toHead, fromHead] = [from, to].map((start) => kept.some((at) => isDirected(at) && wires[at][0] === start));
    const [body, end] = linkOf(index).startsWith("-.") ? ["-.-", "-.-"] : ["--", "---"];
    if (toHead && fromHead) lines.push(`  ${from} <${body}>${quote(text)} ${to}`);
    else if (fromHead) lines.push(`  ${to} ${body}>${quote(text)} ${from}`);
    else lines.push(`  ${from} ${toHead ? `${body}>` : end}${quote(text)} ${to}`);
  });
  return lines.join("\n");
};

/** 修正後の計算（計画書の「最小再現コードの要点」）を Chromium で実行して得た、ノードとグループの位置。配布物に無い修正後の並びを、補足の座標の指定で再現する */
const POS = {
  LR: { user: [0, 103], pc: [262, 52], ai: [1256, 0], dev: [1279, 206] },
  TD: { user: [132, 0], pc: [58, 126], ai: [0, 606], dev: [239, 654] },
  loopA: { s: [0, 42], a: [184, 42], g: [446, 0], e: [884, 42] },
  loopB: { s: [0, 42], a: [184, 42], g: [426, 0], e: [864, 42] },
  // 行数の多いラベルが図の上端で切れないように、ラベルの高さの分だけ下げた位置
  tall: { a: [0, 60], b: [330, 60], c: [640, 60] },
  closed: { user: [0, 0], lib: [220, 0] },
  kindLR: { a: [0, 40], b: [360, 40] },
  kindTD: { a: [60, 0], b: [60, 200] },
};

/** 起点 Issue の図 */
export const bodySource = ({ d, merge, same }) =>
  `${HEAD(d)}\n${wiresOf({ wires: WIRES, d, merge, same })}\n  server ---|パッケージを配布する| dev`;
export const layoutOf = (name) =>
  Object.fromEntries(Object.entries(POS[name]).map(([id, [x, y]]) => [id, { pos: { x, y } }]));

/** 3 つのノードを循環する図 */
export const loopSource = ({ d, merge, same }) => `flowchart ${d}
  s[開始] --> a[受付]
  subgraph g[処理]
    b[確認]
    c[修正]
  end
${wiresOf({ wires: [["a", "b", "確認を依頼する"], ["b", "a", "不足を知らせる"], ["b", "c", "差し戻す"]], d, merge, same })}
  c -->|再び提出する| a
  b --> e[完了]`;

/** 閉じたグループの中と外を往復する図 */
export const closedSource = ({ merge }) => `flowchart LR
  user([利用側のページ])
  subgraph lib[mdmark]
    mount[文書を描く]
    frame[図の枠]
  end
  mount --> frame
${merge ? '  user <-->|"→ 設定と Markdown<br>← HTML"| mount' : "  user -->|設定と Markdown| mount\n  frame -->|HTML| user"}`;

/** データの量の場面: 2 つのノードの間の線のラベルの長さと本数 */
const LONG = "利用者が入力した内容と、直前までのやり取りの記録をまとめて送信する";
/** 行数の多いラベルの隣に配置する、ほかの線とラベル */
const NEIGHBOR = "\n  c[記録]\n  b -->|結果を保存する| c\n  a -->|履歴を参照する| c";
export const DATA = {
  normal: [["a", "b", "依頼する"], ["b", "a", "結果を返却する"]],
  long: [["a", "b", LONG], ["b", "a", "customer_onboarding_and_billing_confirmation_v1"]],
  mixed: [["a", "b", LONG], ["b", "a", "返却する"]],
  many: Array.from({ length: LABEL_LINES }, (_, i) => (i % 2 ? ["b", "a", `応答 ${i + 1}`] : ["a", "b", `要求 ${i + 1}`])),
  over: Array.from({ length: 12 }, (_, i) => (i % 2 ? ["b", "a", `${i + 1} 回目の応答を返却する`] : ["a", "b", `${i + 1} 回目の要求を送信する`])),
  empty: [["a", "b", ""], ["b", "a", ""]],
};
export const dataSource = ({ d, data, merge, same }) =>
  `flowchart ${d}\n  a[送り手]\n  b[受け手]\n${wiresOf({ wires: DATA[data], d, merge, same })}${["many", "over"].includes(data) ? NEIGHBOR : ""}`;

/** まとめた線のツールチップに出す、向きごとの全てのラベル */
export const dataNote = ({ data, d }) => {
  const [go, back] = d === "LR" ? ["→", "←"] : ["↓", "↑"];
  return DATA[data].map(([from, , label]) => `${from === "a" ? go : back} ${label}`).join("\n");
};

/** 種類が異なる線を持つ往復の図 */
export const KIND_SCENES = [
  { title: "依頼は実線、応答は破線の図", nodes: ["注文の画面", "注文のサーバー"], wires: [["a", "b", "注文を送信する"], ["b", "a", "受付の結果を返却する", "-.->"]] },
  { title: "実線の往復に、破線が加わる図", nodes: ["注文の画面", "注文のサーバー"], wires: [["a", "b", "注文を送信する"], ["b", "a", "受付の結果を返却する"], ["b", "a", "発送を後から通知する", "-.->"]] },
  { title: "破線の外観を設定していない図", nodes: ["注文の画面", "注文のサーバー"], styled: false, wires: [["a", "b", "注文を送信する"], ["b", "a", "受付の結果を返却する", "-.->"]] },
  { title: "矢じりの無い線と、矢じりを持つ線の図", nodes: ["サーバー", "提供者"], wires: [["a", "b", "契約する", "---"], ["b", "a", "パッケージを配布する"]] },
];
export const kindSource = ({ d, scene, merge, same, kinds }) =>
  `flowchart ${d}\n${scene.nodes.map((name, i) => `  ${"ab"[i]}[${name}]`).join("\n")}\n${wiresOf({ wires: scene.wires, d, merge, same, kinds, styled: scene.styled })}`;
