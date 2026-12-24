// 1 つのページの中で本文の作り直しを繰り返し、その間と後の操作の重さを計測する
import { draw, frame, mediaState, scrollRound, summarize, twoFrames, wait } from "./document.js";
import { send } from "./plan.js";
import { load, REDRAW, REDRAW_CONDITIONS, save } from "./second-plan.js";

const MAX_ATTEMPTS = 3;
const holder = document.getElementById("doc");
const bar = document.getElementById("bar");
const state = load();
const index = state?.next ?? 0;
const step = state?.redraw?.[index];
// 事前の確認では、回数と間隔を短くする
const count = state?.count ?? REDRAW.count;
const interval = state?.intervalMs ?? REDRAW.intervalMs;
navigator.wakeLock?.request("screen").catch(() => undefined);

/** 新規の要素へ描き、前の要素を取り除く（MindStella の作り直しと同じ順） */
const redraw = async ({ previous, condition }) => {
  const el = document.createElement("div");
  holder.append(el);
  const pending = draw({ el, condition: REDRAW_CONDITIONS[condition].document, token: step.token });
  if (previous !== null) {
    if (REDRAW_CONDITIONS[condition].release) {
      const players = [...previous.el.querySelectorAll("video, audio")];
      previous.mounted.destroy();
      for (const player of players) {
        player.removeAttribute("src");
        player.load();
      }
    }
    previous.el.remove();
  }
  const { mounted, mountTime, drawn } = await pending;
  return { el, mounted, mountTime, drawn };
};

const measure = async () => {
  bar.innerHTML = `<p>自動で計測中（${index + 1} / ${state.redraw.length}）。画面に触れずにお待ちください。</p>`;
  let current = await redraw({ previous: null, condition: step.condition });
  await wait(2500);
  // 作り直しの間、上下のスクロールを続ける
  const during = [];
  let running = true;
  const scrolling = (async () => {
    let last = await frame();
    let direction = 1;
    while (running) {
      const now = await frame();
      during.push(now - last);
      last = now;
      const bottom = document.documentElement.scrollHeight - innerHeight;
      scrollBy(0, direction * 40);
      if (scrollY >= bottom - 1) direction = -1;
      else if (scrollY <= 0) direction = 1;
    }
  })();
  const mounts = [];
  const draws = [];
  for (let i = 0; i < count; i++) {
    const began = performance.now();
    current = await redraw({ previous: current, condition: step.condition });
    mounts.push(Math.round(current.mountTime));
    draws.push(Math.round(current.drawn));
    await wait(Math.max(0, interval - (performance.now() - began)));
  }
  running = false;
  await scrolling;
  const after = [];
  await scrollRound(after);
  const buttons = [...current.el.querySelectorAll('[role="tab"]')];
  const tabs = [];
  buttons[0]?.scrollIntoView({ block: "start" });
  await twoFrames();
  for (const button of [...buttons.slice(1), buttons[0]]) {
    const pressed = performance.now();
    button.click();
    await twoFrames();
    tabs.push(performance.now() - pressed);
    await wait(250);
  }
  return { count, during: summarize(during), after: summarize(after), tabMax: Math.max(...tabs), mounts, draws, end: mediaState(current.el) };
};

const finish = async (result) => {
  const record = { run: state.id, mode: "redraw", index, ...step, attempts: state.attempts[index], hidden: state.hidden[index] ?? 0, ...result, at: new Date().toISOString(), view: `${innerWidth}x${innerHeight}` };
  record.sent = await send(record);
  state.results.push(record);
  state.next = index + 1;
  save(state);
  location.replace(state.next < state.redraw.length ? "redraw.html" : "second.html");
};

if (step === undefined) {
  location.replace("second.html");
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
      const result = await measure();
      if (!hidden) await finish({ reloads, ...result });
    } catch (error) {
      if (!hidden) await finish({ reloads, error: String(error) });
    }
  }
}
