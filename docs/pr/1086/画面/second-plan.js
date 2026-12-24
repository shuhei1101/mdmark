// 2 回目の計測の順番と、端末に保存する進み具合
const STORE = "mdmark-poc-1086-2";
export const FEELS = ["基準と同じ", "少し重い", "重い"];
export const REDRAW = { count: 24, intervalMs: 2000 };

// 作り直しの条件（document は document.js の条件の番号）
export const REDRAW_CONDITIONS = {
  10: { name: "プレーヤーなし", document: 1, release: false },
  11: { name: "動画 16・音声 16（今の出力）", document: 2, release: false },
  12: { name: "前の要素を解放する", document: 2, release: true },
  13: { name: "案 A の試作", document: 8, release: false },
  14: { name: "案 B の試作", document: 9, release: false },
};

const PLAIN = "A-9001";
const MEDIA = "A-29";
export const COMPARE_CASES = {
  a: { doc: PLAIN, writing: false },
  b: { doc: PLAIN, writing: true },
  c: { doc: MEDIA, writing: false },
  d: { doc: MEDIA, writing: true },
};

export const token = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, "0")).join("");
const shuffle = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export const createState = () => ({
  id: token(),
  compare: ["a", ...shuffle(["b", "c", "d"])].map((key, index) => ({ key, label: ["基準", "A", "B", "C"][index], openedAt: null, feel: null })),
  redraw: null,
  next: 0,
  attempts: {},
  hidden: {},
  results: [],
});

/** 作り直しの自動計測の順番（5 条件を、始まりを変えて 3 組） */
export const createRedrawSteps = () => [0, 2, 4].flatMap((by, set) => {
  const list = [10, 11, 12, 13, 14];
  return [...list.slice(by), ...list.slice(0, by)].map((condition) => ({ condition, set, token: token() }));
});

/** 動画ありの書き込み中（d）が、動画なしの書き込み中（b）より重いか */
export const needsRedraw = (state) => {
  const level = (key) => FEELS.indexOf(state.compare.find((item) => item.key === key).feel);
  return level("d") > level("b");
};

export const load = () => JSON.parse(localStorage.getItem(STORE) ?? "null");
export const save = (state) => localStorage.setItem(STORE, JSON.stringify(state));
