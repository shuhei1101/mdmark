import { mount } from "./dist/index.js";
import { load, save, send } from "./plan.js";

// MindStella のプレビューと同じ機能の設定（body-links.ts の MDMARK_FEATURES）
const FEATURES = {
  glossary: false, backlinks: false, comments: false, print: true, anchors: false, sections: false, table: false, toc: false,
  views: false, mermaid: false, "side-toc": false, "back-to-top": false, "diagram-resize": false, lightbox: false,
};
const TABS = 15;
const NEAR = "100%";
const MAX_ATTEMPTS = 3;
// 触れない間に画面が消灯しないようにする（対応していない端末では、自動ロックの設定で防ぐ）
navigator.wakeLock?.request("screen").catch(() => undefined);
const doc = document.getElementById("doc");
const bar = document.getElementById("bar");
const state = load();
const index = state?.next ?? 0;
const step = state?.steps[index];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const twoFrames = async () => { await frame(); return frame(); };

// ─── 文書 ───

const LOREM = "荷物の中身を確認し、同じ商品が以前にも届いていたことを思い出す。部屋の奥には日用品の箱が積まれていて、置く場所はもう残っていない。";
const table = (rows) => ["| 項目 | 値 |", "| --- | --- |", ...Array.from({ length: rows }, (_, i) => `| 項目 ${i + 1} | ${LOREM.repeat(1 + (i % 3))} |`)].join("\n");

const buildMarkdown = ({ condition, token }) => {
  const size = condition === 7 ? "small" : "full";
  const count = condition === 1 ? 0 : condition === 4 ? 8 : TABS + 1;
  const media = (i) => {
    if (i >= count) return "";
    const name = String(i).padStart(2, "0");
    const video = condition === 6 ? "" : `![動画 ${i}](media/${token}/${size}/v${name}.mp4)\n\n`;
    const audio = condition === 5 ? "" : `![音声 ${i}](media/${token}/${size}/a${name}.mp3)\n\n`;
    return video + audio;
  };
  const tabs = Array.from({ length: TABS }, (_, i) => `### ${i + 1}. 場面\n\n${media(i + 1)}${table(6)}\n\n${LOREM.repeat(4)}\n`);
  return `# 計測用の文書\n\n## 記録\n\n${table(60)}\n\n## 動画\n\n${media(0)}${table(6)}\n\n## 場面\n\n<!-- tabs -->\n\n${tabs.join("\n")}\n<!-- /tabs -->\n\n## メモ\n\n${table(30)}\n`;
};

/** 画面に近づいた・離れた要素を通知する */
const watchNear = (onChange) =>
  new IntersectionObserver((entries) => entries.forEach((entry) => onChange(entry.target, entry.isIntersecting)), { rootMargin: `${NEAR} 0px` });

/** 案 B の試作: 近づくまで枠を表示し、近づいたらプレーヤーを作り、離れて再生していなければ枠に戻す */
const attachPlaceholders = (players) => {
  const toFrame = (player) => {
    const kind = player.tagName.toLowerCase();
    const holder = document.createElement("div");
    holder.className = "placeholder";
    holder.dataset.kind = kind;
    holder.textContent = player.getAttribute("aria-label");
    const height = player.getBoundingClientRect().height;
    if (kind === "video" && player.videoWidth > 0 && height > 0) {
      holder.style.height = `${height}px`;
      holder.style.aspectRatio = "auto";
    }
    const template = player.cloneNode(false);
    template.dataset.src = player.dataset.src ?? player.getAttribute("src");
    template.removeAttribute("src");
    holder.template = template;
    player.replaceWith(holder);
    player.removeAttribute("src");
    player.load();
    observer.unobserve(player);
    observer.observe(holder);
  };
  const observer = watchNear((element, near) => {
    if (near && element.template && element.isConnected) {
      const player = element.template;
      player.src = player.dataset.src;
      element.replaceWith(player);
      observer.unobserve(element);
      observer.observe(player);
    } else if (!near && !element.template && element.isConnected && element.paused) {
      toFrame(element);
    }
  });
  players.forEach(toFrame);
};

/** 文書を描く。MindStella と同じく、mount の直後に src を取り除き、HEAD で ETag を確認してから ?v= を付ける */
const draw = async ({ condition, token }) => {
  const startedAt = performance.now();
  mount({ el: doc, markdown: buildMarkdown({ condition, token }), config: { features: FEATURES }, documentKey: `poc-${token}` });
  const players = [...doc.querySelectorAll("video, audio")];
  const paths = players.map((player) => player.getAttribute("src"));
  for (const player of players) {
    player.removeAttribute("src");
    if ([3, 8].includes(condition)) player.preload = "none";
  }
  const drawn = (await twoFrames()) - startedAt;
  const versions = await Promise.all(paths.map((path) => fetch(path, { method: "HEAD", cache: "no-store" }).then((response) => response.headers.get("ETag"))));
  players.forEach((player, i) => {
    const url = `${paths[i]}?v=${encodeURIComponent(versions[i])}`;
    if (condition === 9) player.dataset.src = url;
    else player.src = url;
  });
  if (condition === 8) {
    const observer = watchNear((player, near) => {
      if (!near) return;
      player.preload = "metadata";
      observer.unobserve(player);
    });
    players.forEach((player) => observer.observe(player));
  }
  if (condition === 9) attachPlaceholders(players);
  return { drawn, expected: players.length };
};

// ─── 計測 ───

const percentile = (values, ratio) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? null : sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)];
};
const summarize = (intervals) => ({ frames: intervals.length, median: percentile(intervals, 0.5), p95: percentile(intervals, 0.95), max: percentile(intervals, 1) });

const scrollOnce = async ({ from, to, duration, intervals }) => {
  const began = await frame();
  let last = began;
  for (;;) {
    const now = await frame();
    intervals.push(now - last);
    last = now;
    const progress = Math.min(1, (now - began) / duration);
    scrollTo(0, from + (to - from) * progress);
    if (progress === 1) return;
  }
};
const scrollRound = async (intervals) => {
  const bottom = document.documentElement.scrollHeight - innerHeight;
  await scrollOnce({ from: 0, to: bottom, duration: 2000, intervals });
  await scrollOnce({ from: document.documentElement.scrollHeight - innerHeight, to: 0, duration: 2000, intervals });
};
const mediaState = () => {
  const players = [...doc.querySelectorAll("video, audio")];
  const entries = performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/media/"));
  return {
    players: players.length,
    loaded: players.filter((player) => player.readyState >= 1).length,
    failed: players.filter((player) => player.error !== null).length,
    bytes: entries.reduce((sum, entry) => sum + entry.transferSize, 0),
  };
};

const measureAuto = async () => {
  bar.innerHTML = `<p>自動で計測中（${index + 1} / ${state.steps.length}）。画面に触れずにお待ちください。</p>`;
  const { drawn, expected } = await draw(step);
  await wait(2500);
  const before = mediaState();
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
  return { drawn, expected, before, end: mediaState(), scroll: summarize([...intervals, ...after]), scrollBefore: summarize(intervals), scrollAfter: summarize(after), tabMax: Math.max(...tabs), tabMedian: percentile(tabs, 0.5), tabCount: tabs.length };
};

const choices = (name) => ["基準と同じ", "少し重い", "重い"].map((text) => `<label><input type="radio" name="${name}" value="${text}" required> ${text}</label>`).join("");

const measureHand = async () => {
  bar.innerHTML = `<p><strong>文書 ${step.label}</strong>: 指で上下に何度かスクロールし、下のほうにあるタブを 5 つ以上押してください。</p><button class="primary" type="button">操作を完了</button>`;
  const { drawn, expected } = await draw(step);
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
  const measured = { drawn, expected, end: mediaState(), scroll: summarize(intervals), tabMax: tabs.length === 0 ? null : Math.max(...tabs), tabCount: tabs.length };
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
