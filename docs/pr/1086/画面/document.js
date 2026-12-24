// 計測用の文書の描画と、更新の間隔の計測
import { mount } from "./dist/index.js";

// MindStella のプレビューと同じ機能の設定（body-links.ts の MDMARK_FEATURES）
const FEATURES = {
  glossary: false, backlinks: false, comments: false, print: true, anchors: false, sections: false, table: false, toc: false,
  views: false, mermaid: false, "side-toc": false, "back-to-top": false, "diagram-resize": false, lightbox: false,
};
const TABS = 15;
const NEAR = "100%";

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
export const twoFrames = async () => { await frame(); return frame(); };

// ─── 文書 ───

const LOREM = "荷物の中身を確認し、同じ商品が以前にも届いていたことを思い出す。部屋の奥には日用品の箱が積まれていて、置く場所はもう残っていない。";
const table = (rows) => ["| 項目 | 値 |", "| --- | --- |", ...Array.from({ length: rows }, (_, i) => `| 項目 ${i + 1} | ${LOREM.repeat(1 + (i % 3))} |`)].join("\n");

const buildMarkdown = ({ condition, token, size = condition === 7 ? "small" : "full" }) => {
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
export const draw = async ({ el, condition, token, size }) => {
  const startedAt = performance.now();
  const mounted = mount({ el, markdown: buildMarkdown({ condition, token, ...(size === undefined ? {} : { size }) }), config: { features: FEATURES }, documentKey: `poc-${token}` });
  const players = [...el.querySelectorAll("video, audio")];
  const paths = players.map((player) => player.getAttribute("src"));
  for (const player of players) {
    player.removeAttribute("src");
    if ([3, 8].includes(condition)) player.preload = "none";
  }
  const mountTime = performance.now() - startedAt;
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
  return { drawn, expected: players.length, mountTime, mounted };
};

// ─── 計測 ───

export const percentile = (values, ratio) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? null : sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)];
};
export const summarize = (intervals) => ({ frames: intervals.length, median: percentile(intervals, 0.5), p95: percentile(intervals, 0.95), max: percentile(intervals, 1) });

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
export const scrollRound = async (intervals) => {
  const bottom = document.documentElement.scrollHeight - innerHeight;
  await scrollOnce({ from: 0, to: bottom, duration: 2000, intervals });
  await scrollOnce({ from: document.documentElement.scrollHeight - innerHeight, to: 0, duration: 2000, intervals });
};
export const mediaState = (doc) => {
  const players = [...doc.querySelectorAll("video, audio")];
  const entries = performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/media/"));
  return {
    players: players.length,
    loaded: players.filter((player) => player.readyState >= 1).length,
    failed: players.filter((player) => player.error !== null).length,
    bytes: entries.reduce((sum, entry) => sum + entry.transferSize, 0),
  };
};
