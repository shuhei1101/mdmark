// 2 回目の計測の、文書の比較・分岐・作り直しの計測が最後まで進むことを確認する。使用方法: node 二回目確認.mjs {計測の URL} {MindStella の URL} {playwright のパス}
const [, , base, app, modulePath] = process.argv;
const playwright = (await import(modulePath)).default;
const browser = await playwright.webkit.launch();
const KEY = "mdmark-poc-1086-2";
const compare = async (feels, name) => {
  const context = await browser.newContext({ viewport: { width: 1511, height: 878 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log(name, "ERR", String(error)));
  await page.goto(`${base}second.html?app=${app}`);
  await page.getByRole("button", { name: "計測を開始" }).click();
  const keys = [];
  for (let i = 0; i < 4; i++) {
    const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: "文書を開く" }).click()]);
    await tab.locator("[data-body-view] .md [role=tab]").first().waitFor({ timeout: 20000 });
    await tab.close();
    // 1 分の待ちを過ぎた状態にする
    const key = await page.evaluate((store) => { const s = JSON.parse(localStorage.getItem(store)); const item = s.compare.find((x) => x.feel === null); item.openedAt -= 60000; localStorage.setItem(store, JSON.stringify(s)); return item.key; }, KEY);
    keys.push(key);
    await page.reload();
    if (i > 0) await page.getByRole("radio", { name: feels[key], exact: true }).check();
    if (i === 1) await page.screenshot({ path: `tmp/second-${name}.png` });
    await page.getByRole("button", { name: "次へ" }).click();
    await page.waitForFunction(([store, n]) => JSON.parse(localStorage.getItem(store)).results.length === n, [KEY, i + 1]);
  }
  await page.waitForTimeout(500);
  console.log(name, keys.join(""), "→", await page.locator("h1").textContent(), JSON.stringify(await page.evaluate((store) => JSON.parse(localStorage.getItem(store)).results.map((r) => [r.case, r.feel, r.written, r.sent]), KEY)));
  await context.close();
};
const redraw = async (condition) => {
  const context = await browser.newContext({ viewport: { width: 1511, height: 878 } });
  const page = await context.newPage();
  await page.goto(`${base}second.html`);
  await page.evaluate(([store, c]) => localStorage.setItem(store, JSON.stringify({ id: "check", compare: [{ key: "a", feel: "基準と同じ" }], redraw: [{ condition: c, set: 0, token: `check${c}` }], next: 0, attempts: {}, hidden: {}, results: [], count: 5, intervalMs: 1000 })), [KEY, condition]);
  await page.goto(`${base}redraw.html`);
  await page.getByRole("heading", { name: "計測が完了しました" }).waitFor({ timeout: 45000 });
  const [r] = await page.evaluate((store) => JSON.parse(localStorage.getItem(store)).results, KEY);
  console.log("作り直し", condition, JSON.stringify({ during: r.during, after: r.after, tab: Math.round(r.tabMax), mounts: r.mounts, draws: r.draws, end: r.end, error: r.error, sent: r.sent }));
  await context.close();
};
await compare({ b: "少し重い", c: "基準と同じ", d: "重い" }, "必要");
await compare({ b: "重い", c: "基準と同じ", d: "重い" }, "不要");
await Promise.all([10, 11, 12].map(redraw));
await Promise.all([13, 14].map(redraw));
await browser.close();
