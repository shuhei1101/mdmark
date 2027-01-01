// #1165 のモック: Mermaid の形状ごとの輪郭と大きさ。w・h はノードの大きさ、tw・th は名前とアイコンの行の大きさ（px）

const box = (r) => (w, h) =>
  `M${r},0 L${w - r},0 A${r},${r} 0 0 1 ${w},${r} L${w},${h - r} A${r},${r} 0 0 1 ${w - r},${h} L${r},${h} A${r},${r} 0 0 1 0,${h - r} L0,${r} A${r},${r} 0 0 1 ${r},0 Z`;
const poly = (points) => `M${points.map((point) => point.join(",")).join(" L")} Z`;
const line = (...points) => `M${points.map((point) => point.join(",")).join(" L")}`;
const oval = ({ cx, cy, rx, ry = rx }) => `M${cx - rx},${cy} A${rx},${ry} 0 0 1 ${cx + rx},${cy} A${rx},${ry} 0 0 1 ${cx - rx},${cy} Z`;
/** 四角の範囲。枠線の無い辺につなぐ線の端も、この辺に合わせる */
const plain = (w, h, x = 0, y = 0) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
/** 下の辺を波打たせた四角 */
const wave = (w, h, x = 0, y = 0) =>
  `M${x},${y} L${x + w},${y} L${x + w},${y + h - 7} C${x + w * 0.7},${y + h - 17} ${x + w * 0.35},${y + h + 11} ${x},${y + h - 4} Z`;
const drum = (w, h) => `M0,10 A${w / 2},10 0 0 1 ${w},10 L${w},${h - 10} A${w / 2},10 0 0 1 0,${h - 10} Z`;
const arc = (w, y, ry = 10) => `M0,${y} A${w / 2},${ry} 0 0 0 ${w},${y}`;
const braceLeft = (h) => `M9,0 Q4,0 4,6 L4,${h / 2 - 5} Q4,${h / 2} 0,${h / 2} Q4,${h / 2} 4,${h / 2 + 5} L4,${h - 6} Q4,${h} 9,${h}`;
const braceRight = (w, h) =>
  `M${w - 9},0 Q${w - 4},0 ${w - 4},6 L${w - 4},${h / 2 - 5} Q${w - 4},${h / 2} ${w},${h / 2} Q${w - 4},${h / 2} ${w - 4},${h / 2 + 5} L${w - 4},${h - 6} Q${w - 4},${h} ${w - 9},${h}`;
/** 楕円に沿って並ぶ点を、外（sweep 1）か内（sweep 0）へ膨らむ弧でつなぐ */
const scallop = ({ w, h, count, sweep, inset }) => {
  const at = Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2 - Math.PI / count;
    return [w / 2 + (w / 2 - inset) * Math.cos(angle), h / 2 + (h / 2 - inset) * Math.sin(angle)].map((value) => Math.round(value * 10) / 10);
  });
  return `M${at[0].join(",")} ${[...at.slice(1), at[0]]
    .map((point, i) => {
      const r = Math.hypot(point[0] - at[i][0], point[1] - at[i][1]) * 0.58;
      return `A${r},${r} 0 0 ${sweep} ${point.join(",")}`;
    })
    .join(" ")} Z`;
};
const round = ({ tw, th }) => Math.max(62, Math.ceil(Math.hypot(tw, th)) + 14);

/**
 * 形状ごとの描き方。
 * `label` は見本の名前、`text` は括弧の記号の記載、`outline` は面と枠線、`back` は後ろに重ねる面、`lines` は中の線、
 * `bare` は枠線の無い形状、`size` は名前が収まる大きさ、`pad` は名前の余白（上・右・下・左）、`center` は名前の中央寄せ、`common` は枠線の濃さを案で変える形状、`silent` は名前を表示しない形状
 */
export const SHAPES = {
  rect: { label: "四角", text: ["[", "]"], common: true },
  rounded: { label: "角の丸い四角", text: ["(", ")"] },
  stadium: { label: "丸い端", text: ["([", "])"], outline: (w, h) => box(Math.min(w, h) / 2)(w, h), pad: [6, 16, 6, 16] },
  circle: { label: "丸", text: ["((", "))"], outline: (w) => oval({ cx: w / 2, cy: w / 2, rx: w / 2 }), size: (at) => [round(at), round(at)], center: true },
  "fr-rect": { label: "サブルーチン", text: ["[[", "]]"], outline: plain, lines: (w, h) => [line([8, 0], [8, h]), line([w - 8, 0], [w - 8, h])], pad: [6, 16, 6, 16] },
  cyl: { label: "円柱", text: ["[(", ")]"], outline: drum, lines: (w) => [arc(w, 10)], pad: [22, 10, 8, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 32)] },
  hex: { label: "六角形", text: ["{{", "}}"], outline: (w, h) => poly([[16, 0], [w - 16, 0], [w, h / 2], [w - 16, h], [16, h], [0, h / 2]]), pad: [6, 20, 6, 20], size: ({ w, h, tw }) => [Math.max(w, tw + 42), h], center: true },
  odd: { label: "旗", text: [">", "]"], outline: (w, h) => poly([[0, 0], [w, 0], [w, h], [0, h], [14, h / 2]]), pad: [6, 10, 6, 24], size: ({ w, h, tw }) => [Math.max(w, tw + 36), h] },
  diam: { label: "分岐", text: ["{", "}"], common: true, outline: box(8) },
  "lean-r": { label: "平行四辺形", text: ["[/", "/]"], outline: (w, h) => poly([[14, 0], [w, 0], [w - 14, h], [0, h]]), pad: [6, 20, 6, 20] },
  "lean-l": { label: "逆の平行四辺形", text: ["[\\", "\\]"], outline: (w, h) => poly([[0, 0], [w - 14, 0], [w, h], [14, h]]), pad: [6, 20, 6, 20] },
  "trap-b": { label: "台形", text: ["[/", "\\]"], outline: (w, h) => poly([[14, 0], [w - 14, 0], [w, h], [0, h]]), pad: [6, 20, 6, 20] },
  "trap-t": { label: "逆の台形", text: ["[\\", "/]"], outline: (w, h) => poly([[0, 0], [w, 0], [w - 14, h], [14, h]]), pad: [6, 20, 6, 20] },
  "dbl-circ": { label: "二重の円", text: ["(((", ")))"], outline: (w) => oval({ cx: w / 2, cy: w / 2, rx: w / 2 }), lines: (w) => [oval({ cx: w / 2, cy: w / 2, rx: w / 2 - 5 })], size: (at) => [round(at) + 10, round(at) + 10], center: true },
  "notch-rect": { label: "カード", outline: (w, h) => poly([[12, 0], [w, 0], [w, h], [0, h], [0, 12]]), pad: [6, 10, 6, 14] },
  "lin-rect": { label: "線つきの処理", outline: plain, lines: (w, h) => [line([8, 0], [8, h])], pad: [6, 10, 6, 18] },
  "div-rect": { label: "区切った処理", outline: plain, lines: (w) => [line([0, 11], [w, 11])], pad: [16, 10, 6, 10] },
  "win-pane": { label: "内部の記憶", outline: plain, lines: (w, h) => [line([9, 0], [9, h]), line([0, 11], [w, 11])], pad: [16, 10, 6, 18] },
  "tag-rect": { label: "タグつきの処理", outline: plain, lines: (w, h) => [line([w - 14, h], [w, h - 14])], pad: [6, 14, 6, 10] },
  "st-rect": { label: "複数の処理", outline: (w, h) => plain(w - 10, h - 10, 0, 10), back: (w, h) => [plain(w - 10, h - 10, 10, 0), plain(w - 10, h - 10, 5, 5)], pad: [15, 18, 5, 10], size: ({ w, h }) => [w + 10, h + 10] },
  "bow-rect": { label: "保存データ", outline: (w, h) => `M9,0 L${w},0 Q${w - 14},${h / 2} ${w},${h} L9,${h} Q-6,${h / 2} 9,0 Z`, pad: [6, 18, 6, 14] },
  "sl-rect": { label: "手入力", outline: (w, h) => poly([[0, 16], [w, 0], [w, h], [0, h]]), pad: [16, 10, 6, 10] },
  "curv-trap": { label: "表示", outline: (w, h) => `M14,0 L${w - 18},0 A18,${h / 2} 0 0 1 ${w - 18},${h} L14,${h} L0,${h / 2} Z`, pad: [6, 18, 6, 20], size: ({ w, h, tw }) => [Math.max(w, tw + 40), h] },
  "notch-pent": { label: "ループの端", outline: (w, h) => poly([[14, 0], [w - 14, 0], [w, 12], [w, h], [0, h], [0, 12]]), pad: [10, 10, 6, 10] },
  delay: { label: "遅延", outline: (w, h) => `M0,0 L${w - h / 2},0 A${h / 2},${h / 2} 0 0 1 ${w - h / 2},${h} L0,${h} Z`, pad: [6, 20, 6, 10], size: ({ w, h, tw }) => [Math.max(w, tw + 32), h] },
  tri: { label: "抽出", outline: (w, h) => poly([[w / 2, 0], [w, h], [0, h]]), size: ({ tw, th }) => [Math.ceil(tw * 1.6 + 56), Math.ceil((th + 12) / (1 - (tw + 14) / (tw * 1.6 + 56)))], pad: [0, 0, 7, 0], center: "bottom" },
  "flip-tri": { label: "手動のファイル", outline: (w, h) => poly([[0, 0], [w, 0], [w / 2, h]]), size: ({ tw, th }) => [Math.ceil(tw * 1.6 + 56), Math.ceil((th + 12) / (1 - (tw + 14) / (tw * 1.6 + 56)))], pad: [7, 0, 0, 0], center: "top" },
  doc: { label: "文書", outline: wave, pad: [6, 10, 14, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 28)] },
  docs: { label: "複数の文書", outline: (w, h) => wave(w - 10, h - 10, 0, 10), back: (w, h) => [wave(w - 10, h - 10, 10, 0), wave(w - 10, h - 10, 5, 5)], pad: [15, 18, 13, 10], size: ({ w, h, th }) => [w + 10, Math.max(h + 10, th + 36)] },
  "lin-doc": { label: "線つきの文書", outline: wave, lines: (w, h) => [line([8, 0], [8, h - 2.5])], pad: [6, 10, 14, 18], size: ({ w, h, th }) => [w, Math.max(h, th + 28)] },
  "tag-doc": { label: "タグつきの文書", outline: wave, lines: (w, h) => [line([w - 17, h - 10], [w, h - 21])], pad: [6, 12, 16, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 30)] },
  flag: { label: "紙テープ", outline: (w, h) => `M0,5 C${w * 0.3},19 ${w * 0.65},-9 ${w},7 L${w},${h - 5} C${w * 0.7},${h - 19} ${w * 0.35},${h + 9} 0,${h - 7} Z`, pad: [12, 10, 12, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 32)] },
  "h-cyl": { label: "直接アクセス", outline: (w, h) => `M9,0 L${w - 9},0 A9,${h / 2} 0 0 1 ${w - 9},${h} L9,${h} A9,${h / 2} 0 0 1 9,0 Z`, lines: (w, h) => [`M${w - 9},0 A9,${h / 2} 0 0 0 ${w - 9},${h}`], pad: [6, 24, 6, 14], size: ({ w, h, tw }) => [Math.max(w, tw + 40), h] },
  "lin-cyl": { label: "ディスク", outline: drum, lines: (w) => [arc(w, 10), arc(w, 17)], pad: [29, 10, 8, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 40)] },
  datastore: { label: "データストア", outline: plain, bare: true, lines: (w, h) => [line([0, 0], [w, 0]), line([0, h], [w, h])] },
  folder: { label: "フォルダ", outline: (w, h) => poly([[0, 0], [w * 0.38, 0], [w * 0.38 + 8, 9], [w, 9], [w, h], [0, h]]), pad: [13, 10, 5, 10] },
  bucket: { label: "バケット", outline: (w, h) => `M0,9 A${w / 2},9 0 0 1 ${w},9 L${w - 14},${h - 7} A${w / 2 - 14},7 0 0 1 14,${h - 7} Z`, lines: (w) => [arc(w, 9, 9)], pad: [20, 20, 8, 20], size: ({ w, h, tw, th }) => [Math.max(w, tw + 44), Math.max(h, th + 34)], center: true },
  console: { label: "コンソール", outline: box(8), lines: () => [line([9, 8], [14, 12], [9, 16]), line([17, 17], [24, 17])], pad: [20, 10, 6, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 28)] },
  browser: { label: "ブラウザ", outline: box(8), lines: (w) => [line([0, 15], [w, 15]), ...[10, 17, 24].map((cx) => oval({ cx, cy: 7.5, rx: 1.5 })), box(3)(w - 42, 7).replace(/([MLA ])(-?[\d.]+),(-?[\d.]+)(?= L| A| Z|$)/g, (all, head, x, y) => `${head}${Number(x) + 32},${Number(y) + 4}`)], pad: [19, 10, 5, 10], size: ({ w, h, th }) => [w, Math.max(h, th + 28)] },
  person: { label: "人" },
  cloud: { label: "クラウド", outline: (w, h) => scallop({ w, h, count: 9, sweep: 1, inset: 6 }), pad: [6, 16, 6, 16], size: ({ tw, th }) => [Math.max(136, Math.ceil(tw * 1.25) + 48), Math.max(80, Math.ceil(th * 1.3) + 48)], center: true },
  bang: { label: "爆発", outline: (w, h) => scallop({ w, h, count: 14, sweep: 0, inset: 0 }), pad: [6, 22, 6, 22], size: ({ tw, th }) => [Math.max(150, Math.ceil(tw * 1.35) + 56), Math.max(86, Math.ceil(th * 1.4) + 56)], center: true },
  text: { label: "文字のみ", outline: plain, bare: true, clear: true },
  brace: { label: "左の括弧", outline: plain, bare: true, clear: true, lines: (w, h) => [braceLeft(h)], pad: [6, 10, 6, 16] },
  "brace-r": { label: "右の括弧", outline: plain, bare: true, clear: true, lines: (w, h) => [braceRight(w, h)], pad: [6, 16, 6, 10] },
  braces: { label: "両側の括弧", outline: plain, bare: true, clear: true, lines: (w, h) => [braceLeft(h), braceRight(w, h)], pad: [6, 16, 6, 16] },
  "sm-circ": { label: "開始の点", silent: true, size: () => [18, 18], outline: (w) => oval({ cx: w / 2, cy: w / 2, rx: w / 2 }) },
  "fr-circ": { label: "終了の点", silent: true, size: () => [20, 20], outline: (w) => oval({ cx: w / 2, cy: w / 2, rx: w / 2 }), solid: (w) => [oval({ cx: w / 2, cy: w / 2, rx: w / 2 - 5 })] },
  "f-circ": { label: "合流の点", silent: true, size: () => [14, 14], outline: (w) => oval({ cx: w / 2, cy: w / 2, rx: w / 2 }), solid: (w) => [oval({ cx: w / 2, cy: w / 2, rx: w / 2 })] },
  "cross-circ": { label: "集計", silent: true, size: () => [36, 36], outline: (w) => oval({ cx: w / 2, cy: w / 2, rx: w / 2 }), lines: (w) => [line([w * 0.146, w * 0.146], [w * 0.854, w * 0.854]), line([w * 0.854, w * 0.146], [w * 0.146, w * 0.854])] },
  fork: { label: "分岐と合流", silent: true, size: ({ down }) => (down ? [70, 8] : [8, 62]), outline: plain, solid: (w, h) => [plain(w, h)] },
  hourglass: { label: "照合", silent: true, size: () => [32, 36], outline: (w, h) => poly([[0, 0], [w, 0], [0, h], [w, h]]) },
  bolt: { label: "通信", silent: true, size: () => [30, 52], outline: (w, h) => poly([[w, 0], [0, h * 0.55], [w * 0.55, h * 0.55], [0, h], [w, h * 0.42], [w * 0.45, h * 0.42]]) },
};

/** 人の案。figure は頭と肩を固定の大きさで描いて名前を下に配置し、box は四角に人のアイコンを付ける */
const PERSONS = {
  figure: {
    outline: (w) => `${oval({ cx: w / 2, cy: 11, rx: 11 })} M${w / 2 - 22},46 L${w / 2 - 22},42 A16,16 0 0 1 ${w / 2 - 6},26 L${w / 2 + 6},26 A16,16 0 0 1 ${w / 2 + 22},42 L${w / 2 + 22},46 Z`,
    // 線の端と選択の線は、名前の範囲も含めて合わせる
    area: (w, h) => `${plain(44, 47, w / 2 - 22, 0)} ${plain(w, h - 46, 0, 46)}`,
    pad: [50, 4, 2, 4],
    // 線は、名前の行数によらず肩の高さにつなぐ
    mid: 35,
    // 説明のマーカーと変更のバッジを、頭の右に配置する位置
    beside: (w) => [w / 2 + 11, 20],
    size: ({ tw, th }) => [Math.max(52, tw + 12), th + 56],
    center: true,
  },
  box: {
    common: true,
    outline: box(8),
    lines: () => [oval({ cx: 16, cy: 11, rx: 2.4 }), "M20,19 v-1 a2.3,2.3 0 0 0 -2.3,-2.3 h-3.4 a2.3,2.3 0 0 0 -2.3,2.3 v1"],
    pad: [22, 10, 6, 10],
    size: ({ w, h, th }) => [w, Math.max(h, th + 32)],
  },
};
/** 分岐のひし形。名前の四隅が斜めの辺の内側に収まる大きさにする */
const DIAMOND = {
  common: true,
  outline: (w, h) => poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]),
  pad: [0, 0, 0, 0],
  size: ({ tw, th }) => {
    const h = Math.max(72, th * 2 + 28);
    // 短い名前でも縦長にしない（下限は、今のノードの幅の下限と同じ）
    return [Math.max(120, Math.ceil((tw + 12) / (1 - (th + 6) / h))), h];
  },
  center: true,
};

/** 案ごとに輪郭が変わる形状を含む、形状の輪郭 */
export const shapeOf = ({ name, corner, person, decision }) => {
  if (name === "person") return { ...SHAPES.person, ...PERSONS[person] };
  if (name === "diam" && decision === "diamond") return { ...SHAPES.diam, ...DIAMOND };
  if (name === "rect") return { ...SHAPES.rect, outline: box(corner === "sharp" ? 1 : 8) };
  if (name === "rounded") return { ...SHAPES.rounded, outline: box(corner === "sharp" ? 8 : 18), pad: [6, 14, 6, 14] };
  return SHAPES[name];
};
