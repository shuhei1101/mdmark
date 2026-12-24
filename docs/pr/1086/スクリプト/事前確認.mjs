// 端末のブラウザで、全ての条件と指での操作の画面が最後まで進むことを確認する。使用方法: node 事前確認.mjs {URL} {chromium|webkit} {playwright のパス}
const [, , base, name, modulePath] = process.argv;
const playwright = (await import(modulePath)).default;
const browser = await playwright[name].launch();
const id = () => `check${Math.random().toString(16).slice(2, 10)}`;
const steps = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((condition) => ({ mode: "auto", group: "decision", condition, set: 0, visit: "first", token: id() })),
  ...[2, 9].map((condition) => ({ mode: "hand", condition, label: "A", token: id() })),
];
const run = async (step) => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${base}index.html`);
  await page.evaluate((only) => localStorage.setItem("mdmark-poc-1086", JSON.stringify({ id: "check", steps: [only], next: 0, results: [], attempts: {}, hidden: {} })), step);
  const began = Date.now();
  await page.goto(`${base}run.html`);
  if (step.mode === "hand") {
    await page.waitForSelector('[role="tab"]');
    await page.mouse.move(500, 300);
    for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(100); }
    for (const at of [3, 4, 5]) await page.locator('[role="tab"]').nth(at).click();
    await page.getByRole("button", { name: "操作を完了" }).click();
    await page.locator('input[name="scroll"]').first().check();
    await page.locator('input[name="tab"]').nth(1).check();
    await page.getByRole("button", { name: "次へ" }).click();
  }
  await page.getByRole("heading", { name: "計測が完了しました" }).waitFor({ timeout: 60000 });
  const [r] = await page.evaluate(() => JSON.parse(localStorage.getItem("mdmark-poc-1086")).results);
  await context.close();
  return `${name} 条件${step.condition} ${step.mode} ${((Date.now() - began) / 1000).toFixed(1)}s 描画=${r.drawn?.toFixed(0)} 前=${JSON.stringify(r.before)} 後=${JSON.stringify(r.end)} 間隔=${JSON.stringify(r.scroll)} タブ最長=${r.tabMax?.toFixed(0)}(${r.tabCount}) 感=${r.feelScroll ?? ""}/${r.feelTab ?? ""} 再=${r.reloads} 送信=${r.sent} ${r.error ?? ""} ${errors.join(" ")}`;
};
const queue = [...steps];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let step = queue.shift(); step; step = queue.shift()) {
    console.log(await run(step).catch((error) => `${name} 条件${step.condition} ${step.mode} 失敗 ${error}`));
  }
}));
await browser.close();
