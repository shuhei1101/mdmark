// 案 C の試作: 取り除かれたプレーヤーを MutationObserver で検出して解放し、入れ直すと再生位置を戻す。3 つの状態からの除去・移動・入れ直しと、解放の時間を確認する。使用方法: node 解放の確認.mjs {計測の URL} {ブラウザ} {playwright のパス}
const [, , base, name, modulePath] = process.argv;
const playwright = (await import(modulePath)).default;
const browser = await playwright[name].launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
page.setDefaultTimeout(40000);
await page.goto(`${base}style.css`);
await page.setContent('<link rel="stylesheet" href="/dist/index.css"><div id="doc"></div>');
const result = await page.evaluate(async () => {
  const { draw, wait } = await import("/document.js");
  const holder = document.getElementById("doc");
  const loaded = (list) => list.filter((player) => player.readyState >= 1).length;
  // ─── 案 C の試作 ───
  const tracked = new Set();
  const released = new Map();
  const times = [];
  const release = (player) => {
    released.set(player, { src: player.getAttribute("src"), time: player.currentTime });
    player.removeAttribute("src");
    player.load();
  };
  const restore = (player) => {
    const { src, time } = released.get(player);
    released.delete(player);
    player.addEventListener("loadedmetadata", () => { player.currentTime = time; }, { once: true });
    player.preload = "metadata";
    player.src = src;
  };
  // 1 フレームに 1 個ずつ解放し、その間に入れ直されたものは解放しない
  const releaseEach = async (gone) => {
    const each = [];
    for (const player of gone) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (player.isConnected || released.has(player)) continue;
      const began = performance.now();
      release(player);
      each.push(performance.now() - began);
    }
    each.sort((a, b) => a - b);
    times.push({ count: each.length, median: Math.round(each[Math.floor(each.length / 2)] ?? 0), max: Math.round(each.at(-1) ?? 0), total: Math.round(each.reduce((sum, ms) => sum + ms, 0)) });
  };
  new MutationObserver(() => {
    const gone = [...tracked].filter((player) => !player.isConnected && !released.has(player));
    if (gone.length > 0) void releaseEach(gone);
    [...released.keys()].filter((player) => player.isConnected).forEach(restore);
  }).observe(document, { childList: true, subtree: true });
  // ─── 全てのタブを開き、末尾まで表示して読み込む ───
  const show = async () => {
    const el = document.createElement("div");
    holder.append(el);
    // 条件 8（案 A の試作）と同じ描き方で、小さいファイルを使用する
    await draw({ el, condition: 8, token: `release${Math.random().toString(16).slice(2, 8)}`, size: "small" });
    const players = [...el.querySelectorAll("video, audio")];
    players.forEach((player) => tracked.add(player));
    const before = loaded(players);
    for (const tab of el.querySelectorAll('[role="tab"]')) {
      tab.click();
      tab.scrollIntoView();
      await wait(120);
    }
    players[0].scrollIntoView();
    await wait(800);
    scrollTo(0, document.documentElement.scrollHeight);
    await wait(400);
    // 除去の時点で、画面内・スクロールで離れたもの・閉じたタブの中の全てを含める
    players.at(-1).scrollIntoView({ block: "center" });
    await wait(400);
    return { el, players, before };
  };
  const first = await show();
  const inView = first.players.filter((player) => { const box = player.getBoundingClientRect(); return box.height > 0 && box.bottom > 0 && box.top < innerHeight; }).length;
  const closed = first.players.filter((player) => player.getBoundingClientRect().height === 0).length;
  const states = { before: first.before, all: loaded(first.players), inView, closedTab: closed, scrolledAway: first.players.length - inView - closed };
  first.el.remove();
  await wait(1500);
  const removed = loaded(first.players);
  // ─── 移動と入れ直し ───
  const second = await show();
  const video = second.players[0];
  video.currentTime = 0.5;
  await wait(300);
  const box = document.createElement("div");
  video.before(box);
  box.append(video);
  await wait(300);
  const moved = { releasedByMove: released.has(video), time: video.currentTime };
  second.el.remove();
  await wait(1500);
  const afterRemove = { released: released.has(video), loaded: loaded(second.players) };
  holder.append(second.el);
  const began = performance.now();
  while (video.readyState < 1 && performance.now() - began < 10000) await wait(100);
  const resumed = Math.round(performance.now() - began);
  await wait(300);
  const again = { loaded: video.readyState >= 1, time: video.currentTime, ms: resumed, error: video.error?.message ?? null };
  return { states, removed, times, moved, afterRemove, again };
});
console.log(name, JSON.stringify(result));
await browser.close();
