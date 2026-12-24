// 記録の書き込みごとに MindStella が本文を作り直すことと、プレーヤーの数を確認する。使用方法: node 作り直し確認.mjs {計測の URL} {MindStella の画面の URL} {playwright のパス}
const [, , base, app, modulePath] = process.argv;
const playwright = (await import(modulePath)).default;
const browser = await playwright.webkit.launch();
const run = async (id) => {
  const page = await browser.newPage({ viewport: { width: 1511, height: 878 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  let files = 0;
  page.on("request", (request) => { if (/\.(mp4|mp3)/.test(request.url()) && request.method() === "GET") files++; });
  await page.goto(`${app}?tab=decisions&id=${id}`);
  await page.locator("[data-body-view] .md [role=tab]").first().waitFor({ timeout: 30000 });
  await page.evaluate(() => {
    window.seen = [];
    let last = document.querySelector("[data-body-view] .md");
    window.players = new Set(last.querySelectorAll("video, audio"));
    new MutationObserver(() => {
      const now = document.querySelector("[data-body-view] .md");
      if (now && now !== last) { last = now; window.seen.push(performance.now()); }
      for (const player of now?.querySelectorAll("video, audio") ?? []) window.players.add(player);
    }).observe(document.body, { childList: true, subtree: true });
  });
  return async () => {
    const result = await page.evaluate(() => ({ rebuilt: window.seen.length, created: window.players.size, inPage: document.querySelectorAll("video, audio").length }));
    console.log(id, JSON.stringify(result), "動画・音声の要求", files, errors.slice(0, 2).join(" "));
  };
};
const reports = await Promise.all(["A-29", "A-9001"].map(run));
await new Promise((resolve) => setTimeout(resolve, 6000));
console.log("書き込みなし 6 秒"); for (const report of reports) await report();
await fetch(`${base}writer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run: true }) });
await new Promise((resolve) => setTimeout(resolve, 26500));
const stopped = await (await fetch(`${base}writer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run: false }) })).json();
await new Promise((resolve) => setTimeout(resolve, 2000));
console.log("書き込み", stopped.count, "回の後"); for (const report of reports) await report();
await browser.close();
