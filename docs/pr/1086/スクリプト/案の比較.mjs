// 本文の作り直しを 24 回繰り返し、取り除いた本文に残る読み込み済みのプレーヤーを、修正の案ごとに数える。使用方法: node 案の比較.mjs {計測の URL} {chromium|webkit} {playwright のパス} {案の名前。省くと全て}
const [, , base, name, modulePath, only] = process.argv;
const playwright = (await import(modulePath)).default;
const browser = await playwright[name].launch();
const CASES = { "今の出力": { document: 2 }, "解放する": { document: 2, release: true }, "案 A": { document: 8 }, "案 B": { document: 9 }, "案 B + 解放": { document: 9, release: true } };
const run = async ([label, { document: condition, release = false }]) => {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const progress = [];
  page.on("console", (message) => progress.push(message.text()));
  page.on("crash", () => console.log(name, label, "ページが停止した", progress.join(" / ")));
  let requests = 0;
  page.on("request", (request) => { if (request.method() === "GET" && /\/media\//.test(request.url())) requests++; });
  // run.html は進み具合が無いと移動するため、同じ配信の空のページで描く
  await page.goto(`${base}style.css`);
  await page.setContent('<link rel="stylesheet" href="/dist/index.css"><link rel="stylesheet" href="/style.css"><div id="doc"></div>');
  const limit = setTimeout(() => console.log(name, label, "45 秒で終わらない", progress.join(" / ")), 45000);
  const result = await page.evaluate(async ({ condition, release }) => {
    const { draw, wait } = await import("/document.js");
    const holder = document.getElementById("doc");
    const refs = [];
    // 要素を保持せずに、作られたプレーヤーを数える
    const seen = new WeakSet();
    const collect = (root) => root.querySelectorAll("video, audio").forEach((player) => { if (!seen.has(player)) { seen.add(player); refs.push(new WeakRef(player)); } });
    new MutationObserver(() => collect(holder)).observe(holder, { childList: true, subtree: true });
    let previous = null;
    for (let i = 0; i <= 24; i++) {
      const el = document.createElement("div");
      holder.append(el);
      const { mounted } = await draw({ el, condition, token: "compare" });
      if (previous !== null) {
        const players = [...previous.el.querySelectorAll("video, audio")];
        previous.el.remove();
        if (release) for (const player of players) { player.removeAttribute("src"); player.load(); }
      }
      previous = { el, mounted };
      if (i % 4 === 0) console.log(`${i} 回目 ${Math.round(performance.now())}ms`);
      await wait(700);
    }
    await wait(3000);
    const alive = refs.map((ref) => ref.deref()).filter((player) => player !== undefined);
    const left = alive.filter((player) => !player.isConnected);
    return { created: refs.length, inPage: holder.querySelectorAll("video, audio").length, left: left.length, leftLoaded: left.filter((player) => player.readyState >= 1).length };
  }, { condition, release });
  clearTimeout(limit);
  console.log(name, label, JSON.stringify({ ...result, requests }), progress.join(" / "));
  await page.close();
};
const queue = Object.entries(CASES).filter(([label]) => only === undefined || label === only);
await Promise.all([0, 1, 2].map(async () => { for (let item = queue.shift(); item; item = queue.shift()) await run(item).catch((error) => console.log(name, item[0], "失敗", String(error).slice(0, 200))); }));
await browser.close();
