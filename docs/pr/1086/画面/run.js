import { draw, mediaState, percentile, scrollRound, summarize, twoFrames, wait } from "./document.js";
import { load, save, send } from "./plan.js";

const MAX_ATTEMPTS = 3;
// 触れない間に画面が消灯しないようにする（対応していない端末では、自動ロックの設定で防ぐ）
navigator.wakeLock?.request("screen").catch(() => undefined);
const doc = document.getElementById("doc");
const bar = document.getElementById("bar");
const state = load();
const index = state?.next ?? 0;
const step = state?.steps[index];

// ─── 計測 ───

const measureAuto = async () => {
  bar.innerHTML = `<p>自動で計測中（${index + 1} / ${state.steps.length}）。画面に触れずにお待ちください。</p>`;
  const { drawn, expected } = await draw({ el: doc, ...step });
  await wait(2500);
  const before = mediaState(doc);
  const intervals = [];
  await scrollRound(intervals);
  const tabs = [];
  const buttons = [...doc.querySelectorAll('[role="tab"]')];
  buttons[0]?.scrollIntoView({ block: "start" });
  await twoFrames();
  for (const button of [...buttons.slice(1), buttons[0]]) {
    const pressed = performance.now();
    button.click();
    await twoFrames();
    tabs.push(performance.now() - pressed);
    await wait(250);
  }
  // 全てのタブを開いた後の状態でも、スクロールを計測する
  const after = [];
  await scrollRound(after);
  return { drawn, expected, before, end: mediaState(doc), scroll: summarize([...intervals, ...after]), scrollBefore: summarize(intervals), scrollAfter: summarize(after), tabMax: Math.max(...tabs), tabMedian: percentile(tabs, 0.5), tabCount: tabs.length };
};

const choices = (name) => ["基準と同じ", "少し重い", "重い"].map((text) => `<label><input type="radio" name="${name}" value="${text}" required> ${text}</label>`).join("");

const measureHand = async () => {
  bar.innerHTML = `<p><strong>文書 ${step.label}</strong>: 指で上下に何度かスクロールし、下のほうにあるタブを 5 つ以上押してください。</p><button class="primary" type="button">操作を完了</button>`;
  const { drawn, expected } = await draw({ el: doc, ...step });
  const intervals = [];
  const tabs = [];
  let activeUntil = 0;
  let last = 0;
  let running = true;
  const activate = () => { activeUntil = performance.now() + 300; };
  for (const type of ["touchmove", "scroll", "wheel"]) addEventListener(type, activate, { passive: true });
  doc.addEventListener("click", async (event) => {
    if (!event.target.closest('[role="tab"]')) return;
    const pressed = performance.now();
    await twoFrames();
    tabs.push(performance.now() - pressed);
  }, { capture: true });
  const loop = (now) => {
    if (last > 0 && last < activeUntil) intervals.push(now - last);
    last = now;
    if (running) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  await new Promise((resolve) => bar.querySelector("button").addEventListener("click", resolve, { once: true }));
  running = false;
  const measured = { drawn, expected, end: mediaState(doc), scroll: summarize(intervals), tabMax: tabs.length === 0 ? null : Math.max(...tabs), tabCount: tabs.length };
  if (step.label === "基準") return { ...measured, feelScroll: "基準", feelTab: "基準" };
  scrollTo(0, 0);
  bar.replaceChildren();
  bar.hidden = true;
  doc.innerHTML = `<h1>文書 ${step.label} の操作の感じ方</h1><form><fieldset><legend>スクロール</legend>${choices("scroll")}</fieldset><fieldset><legend>タブの切り替え</legend>${choices("tab")}</fieldset><button class="primary">次へ</button></form>`;
  const form = doc.querySelector("form");
  await new Promise((resolve) => form.addEventListener("submit", (event) => { event.preventDefault(); resolve(); }, { once: true }));
  const answers = new FormData(form);
  return { ...measured, feelScroll: answers.get("scroll"), feelTab: answers.get("tab") };
};

// ─── 進行 ───

const finish = async (result) => {
  const record = { run: state.id, index, ...step, attempts: state.attempts[index], hidden: state.hidden[index] ?? 0, ...result, at: new Date().toISOString(), agent: navigator.userAgent, view: `${innerWidth}x${innerHeight}`, touch: navigator.maxTouchPoints };
  record.sent = await send(record);
  state.results.push(record);
  state.next = index + 1;
  save(state);
  const following = state.steps[state.next];
  location.replace(following === undefined || following.mode !== step.mode || following.group !== step.group ? "index.html" : "run.html");
};

if (step === undefined) {
  location.replace("index.html");
} else {
  // 完了せずに同じ回をもう一度開いた数が、ページが再読み込みされた数になる（非表示による再実行は除く）
  state.attempts[index] = (state.attempts[index] ?? 0) + 1;
  save(state);
  const reloads = state.attempts[index] - 1 - (state.hidden[index] ?? 0);
  if (reloads >= MAX_ATTEMPTS) {
    await finish({ reloads, aborted: true });
  } else {
    let hidden = false;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && !hidden) {
        hidden = true;
        state.hidden[index] = (state.hidden[index] ?? 0) + 1;
        save(state);
      } else if (document.visibilityState === "visible" && hidden) {
        location.reload();
      }
    });
    try {
      const result = await (step.mode === "auto" ? measureAuto() : measureHand());
      if (!hidden) await finish({ reloads, ...result });
    } catch (error) {
      if (!hidden) await finish({ reloads, error: String(error) });
    }
  }
}
