// 計測の順番と、端末に保存する進み具合
export const STORE = "mdmark-poc-1086";

export const CONDITIONS = {
  1: "プレーヤーなし",
  2: "動画 16・音声 16（今の出力）",
  3: "全て preload=none",
  4: "動画 8・音声 8",
  5: "動画 16 のみ",
  6: "音声 16 のみ",
  7: "小さいファイル",
  8: "案 A の試作",
  9: "案 B の試作",
};

const token = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, "0")).join("");
const rotate = (list, by) => [...list.slice(by % list.length), ...list.slice(0, by % list.length)];
const shuffle = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** 採否の自動計測（初回と 2 回目を 1 組にして 3 組）→ 指での操作 → 説明の自動計測（初回のみ 3 回）の順に並べる */
export const createPlan = () => {
  const steps = [];
  for (let set = 0; set < 3; set++) {
    for (const condition of rotate([1, 2, 3, 8, 9], set * 2)) {
      const shared = token();
      steps.push({ mode: "auto", group: "decision", condition, set, visit: "first", token: shared });
      steps.push({ mode: "auto", group: "decision", condition, set, visit: "second", token: shared });
    }
  }
  steps.push({ mode: "hand", condition: 1, label: "基準", token: token() });
  shuffle([2, 3, 8, 9]).forEach((condition, index) => {
    steps.push({ mode: "hand", condition, label: "ABCD"[index], token: token() });
  });
  for (let set = 0; set < 3; set++) {
    for (const condition of rotate([4, 5, 6, 7], set)) {
      steps.push({ mode: "auto", group: "explain", condition, set, visit: "first", token: token() });
    }
  }
  return { id: token(), startedAt: new Date().toISOString(), steps, next: 0, results: [], attempts: {}, hidden: {} };
};

/** 開いている URL の配信が、Safari の再生に必要な Range 要求へ 206 を返却するかを確認する */
export const checkRange = () =>
  fetch(`media/${token()}/full/v01.mp4`, { headers: { Range: "bytes=0-99" }, cache: "no-store" })
    .then((response) => response.status === 206 && response.headers.get("Content-Length") === "100")
    .catch(() => false);

export const load = () => JSON.parse(localStorage.getItem(STORE) ?? "null");
export const save = (state) => localStorage.setItem(STORE, JSON.stringify(state));
export const send = (record) =>
  fetch("results", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(record) })
    .then((response) => response.ok)
    .catch(() => false);
