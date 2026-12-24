import { checkRange, CONDITIONS, createPlan, load, save, send, STORE } from "./plan.js";

const main = document.getElementById("main");
const params = new URLSearchParams(location.search);
const ms = (value) => (value === null || value === undefined ? "—" : String(Math.round(value)));

const resultTable = (results) => `<div class="scroll" tabindex="0" role="region" aria-label="計測の結果"><table class="result"><thead><tr><th>条件</th><th>回</th><th>間隔の中央値</th><th>95%</th><th>最長</th><th>タブの最長</th><th>描画</th><th>再読み込み</th><th>感じ方</th></tr></thead><tbody>${results
  .map((r) => `<tr><td>${r.condition}. ${CONDITIONS[r.condition]}</td><td>${r.mode === "hand" ? "指" : `${r.set + 1} 組目・${r.visit === "first" ? "初回" : "2 回目"}`}</td><td>${ms(r.scroll?.median)}</td><td>${ms(r.scroll?.p95)}</td><td>${ms(r.scroll?.max)}</td><td>${ms(r.tabMax)}</td><td>${ms(r.drawn)}</td><td>${r.reloads}</td><td>${r.error ?? (r.mode === "hand" ? `${r.feelScroll}・${r.feelTab}` : "—")}</td></tr>`)
  .join("")}</tbody></table></div>`;

const go = () => location.assign("run.html");
const show = (html, action) => {
  main.innerHTML = html;
  main.querySelector("button.primary")?.addEventListener("click", action);
};

const NOTES = "<ul><li>開始の前に、iPad の「設定」→「画面表示と明るさ」→「自動ロック」を「なし」か最も長い時間にしてください。</li><li>計測中は、ほかのアプリに切り替えないでください。</li><li>低電力モードの設定を途中で変更しないでください。</li><li>途中で止まった場合は、同じ URL を開くと続きから再開できます。</li></ul>";
const state = load();
const step = state?.steps[state.next];

if (state === null && !(await checkRange())) {
  show("<h1>計測を開始できません</h1><p>この URL では動画を分割して取得できませんでした。計測は行わず、この画面が表示されたことを PR に返信してください。</p>");
} else if (state === null) {
  show(`<h1>動画と音声の多い文書の計測</h1><p>最初に自動の計測、次に指での操作、最後に残りの自動の計測の順に進みます。結果は自動で送信されます。</p>${NOTES}<button class="primary" type="button">計測を開始</button>`, () => {
    const plan = createPlan();
    // 端末での事前の確認用: 計測の範囲を絞る
    if (params.has("only")) plan.steps = plan.steps.filter((item) => item.mode === params.get("only"));
    save(plan);
    go();
  });
} else if (step === undefined) {
  const unsent = state.results.filter((result) => !result.sent);
  for (const result of unsent) result.sent = await send({ ...result, sent: true });
  save(state);
  const failed = state.results.filter((result) => !result.sent).length;
  show(`<h1>計測が完了しました</h1><p>${failed === 0 ? "結果は送信済みです。この画面を閉じてください。" : `${failed} 件の結果を送信できませんでした。通信を確認し、この画面を再読み込みしてください。`}</p><h2>結果（単位はミリ秒）</h2>${resultTable(state.results)}`);
} else if (state.next === 0 || (step.mode === "auto" && step.group === "decision")) {
  show(`<h1>計測の続き</h1><p>${state.steps.length} 回のうち ${state.next} 回が完了しています。</p>${NOTES}<button class="primary" type="button">計測を再開</button>`, go);
} else if (step.mode === "hand") {
  show(`<h1>指での操作（文書 ${step.label} から）</h1><p>5 つの文書を順に開きます。それぞれ、指で上下に何度かスクロールし、下のほうにあるタブを 5 つ以上押してから「操作を完了」を押してください。</p><p>最初の「基準」と比べて、ほかの 4 つの重さを選択してください。</p>${NOTES}<button class="primary" type="button">指での操作を開始</button>`, go);
} else {
  show(`<h1>残りの自動の計測</h1><p>採用する修正を決めるための計測は完了しました。残りは原因を詳しく調べるための計測で、省略できます。</p>${NOTES}<button class="primary" type="button">残りの計測を開始</button>`, go);
}
window.resetMeasure = () => localStorage.removeItem(STORE);
