import { checkRange, send } from "./plan.js";
import { COMPARE_CASES, createRedrawSteps, createState, FEELS, load, needsRedraw, REDRAW_CONDITIONS, save } from "./second-plan.js";

// 文書を開いてから回答できるまでの時間（書き込みによる作り直しを 10 回以上発生させる）
const DWELL_MS = 60_000;
const APP = location.hostname.endsWith(".shuhdev.com") ? "https://mdmark-1085-2.shuhdev.com" : new URLSearchParams(location.search).get("app");
const main = document.getElementById("main");
const NOTES = "<ul><li>画面を消灯せず、ほかのアプリに切り替えないでください。</li><li>低電力モードの設定を途中で変更しないでください。</li><li>途中で止まった場合は、同じ URL を開くと続きから再開できます。</li></ul>";
const post = (path, body) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const setWriting = (run) => post("writer", { run }).then((response) => response.json());

const showStart = async () => {
  if (!(await checkRange())) {
    main.innerHTML = "<h1>計測を開始できません</h1><p>この URL では動画を分割して取得できませんでした。この画面が表示されたことを PR に返信してください。</p>";
    return;
  }
  main.innerHTML = `<h1>2 回目の計測</h1><p>MindStella の画面で 4 つの文書を順に開き、操作の重さを比べます（約 6 分）。結果によって、続けて自動の計測（約 18 分）を案内します。</p><ul><li>開始の前に、iPad の「設定」→「画面表示と明るさ」→「自動ロック」を「なし」か最も長い時間にしてください。</li><li>開く文書は計測用のコピーです。元の話し合いは変わりません。</li></ul>${NOTES}<button class="primary" type="button">計測を開始</button>`;
  main.querySelector("button").addEventListener("click", () => { save(createState()); render(); });
};

const showCompare = (state, item) => {
  const { doc, writing } = COMPARE_CASES[item.key];
  const url = `${APP}/w/mindstella-mdmark-1085-copy/?tab=decisions&id=${doc}`;
  const baseline = item.label === "基準";
  const order = state.compare.indexOf(item) + 1;
  main.innerHTML = `<h1>文書 ${item.label}（${order} / 4）</h1><ol><li>前に開いた文書のタブがあれば、閉じる</li><li>「文書を開く」を押し、別のタブで開いた文書の本文を 1 分ほど操作する。上下にスクロールし、「ビート」のタブを切り替える</li><li>このタブに戻り、${baseline ? "「次へ」を押す" : "「基準」の文書と比べた重さを選択する"}</li></ol><p><a class="open" href="${url}" target="_blank" rel="noopener">文書を開く</a></p><form><fieldset disabled><legend>${baseline ? "基準の操作" : "基準と比べた重さ"}</legend>${baseline ? "<p>ほかの文書は、この重さと比べます。</p>" : FEELS.map((text) => `<label><input type="radio" name="feel" value="${text}" required> ${text}</label>`).join("")}<button class="primary">次へ</button></fieldset><p class="muted" role="status"></p></form>`;
  const form = main.querySelector("form");
  const fieldset = form.querySelector("fieldset");
  const status = form.querySelector("[role=status]");
  main.querySelector("a.open").addEventListener("click", () => {
    item.openedAt ??= Date.now();
    save(state);
    void setWriting(writing);
  });
  const timer = setInterval(() => {
    const rest = item.openedAt === null ? null : Math.ceil((item.openedAt + DWELL_MS - Date.now()) / 1000);
    fieldset.disabled = rest === null || rest > 0;
    status.textContent = rest === null ? "文書を開くと、1 分後に回答できます。" : rest > 0 ? `あと ${rest} 秒操作してください。` : "";
  }, 500);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearInterval(timer);
    item.feel = baseline ? FEELS[0] : new FormData(form).get("feel");
    const written = await setWriting(false).then(({ count }) => count).catch(() => null);
    const record = { run: state.id, mode: "compare", case: item.key, label: item.label, feel: item.feel, written, openedAt: item.openedAt, at: new Date().toISOString() };
    record.sent = await send(record);
    state.results.push(record);
    if (state.compare.every(({ feel }) => feel !== null)) state.redraw = needsRedraw(state) ? createRedrawSteps() : [];
    save(state);
    render();
  });
};

const showRedraw = (state) => {
  main.innerHTML = `<h1>自動の計測</h1><p>本文の作り直しを繰り返して計測します。${state.redraw.length} 回のうち ${state.next} 回が完了しています（1 回は約 1 分）。</p><p>前に開いた MindStella のタブを閉じてから開始し、終わるまで画面に触れずにお待ちください。</p>${NOTES}<button class="primary" type="button">自動の計測を${state.next === 0 ? "開始" : "再開"}</button>`;
  main.querySelector("button").addEventListener("click", () => location.assign("redraw.html"));
};

const showDone = async (state) => {
  for (const result of state.results.filter(({ sent }) => !sent)) result.sent = await send({ ...result, sent: true });
  save(state);
  const failed = state.results.filter(({ sent }) => !sent).length;
  const ms = (value) => (typeof value === "number" ? String(Math.round(value)) : "—");
  const rows = state.results.map((r) => r.mode === "compare" ? `<tr><td>文書 ${r.label}</td><td>${r.feel}</td><td>—</td><td>—</td><td>—</td></tr>` : `<tr><td>${r.condition}. ${REDRAW_CONDITIONS[r.condition].name}</td><td>${r.error ?? `${r.set + 1} 組目`}</td><td>${ms(r.during?.max)}</td><td>${ms(r.after?.max)}</td><td>${ms(r.tabMax)}</td></tr>`).join("");
  main.innerHTML = `<h1>計測が完了しました</h1><p>${failed === 0 ? "結果は送信済みです。PR に「完了」と返信してください。" : `${failed} 件の結果を送信できませんでした。通信を確認し、この画面を再読み込みしてください。`}</p><h2>結果（単位はミリ秒）</h2><div class="scroll" tabindex="0" role="region" aria-label="計測の結果"><table class="result"><thead><tr><th>対象</th><th>結果</th><th>作り直しの間の最長</th><th>その後の最長</th><th>タブの最長</th></tr></thead><tbody>${rows}</tbody></table></div>`;
};

const render = () => {
  const state = load();
  if (state === null) return showStart();
  const item = state.compare.find(({ feel }) => feel === null);
  if (item !== undefined) return showCompare(state, item);
  return state.next < state.redraw.length ? showRedraw(state) : showDone(state);
};
void render();
