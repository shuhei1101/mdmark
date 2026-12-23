// #1016 の文書の場面: 配布物の mount で表の多い文書を描き、配布物の印刷の規則を画面に適用して、印刷したときの表を見せる。
// 紙の幅は URL の ?paper=（a4・narrow）、データの量は ?data=（long・many・over・empty）、今の表示は ?plan=current で選ぶ

import { mount } from "../../../../../dist/index.js";

const params = new URLSearchParams(location.search);
const data = params.get("data") ?? "normal";
const paper = params.get("paper") ?? "a4";
const plan = params.get("plan") ?? "proposal";
document.body.dataset.plan = plan === "current" ? "current" : document.body.dataset.proposal;
document.body.style.setProperty("--paper-width", paper === "a4" ? "718px" : "600px");

// 操作列のリンク: 今の値を保って、選んだ値だけを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  const next = new URLSearchParams(params);
  next.set(key, value);
  link.href = `?${next}`;
  if ({ data, paper, plan }[key] === value) link.setAttribute("aria-current", "page");
}
// 案のリンク: 紙の幅とデータの量を保って移る
for (const link of document.querySelectorAll("[data-plan-link]")) link.search = params;

/** 印刷の媒体の規則を画面に適用する（40rem 以下の紙の規則は、狭い紙のときだけ適用する） */
const applyPrintRules = (rules) => {
  for (const rule of rules) {
    if (rule instanceof CSSMediaRule) {
      const text = rule.media.mediaText;
      if (text === "print") rule.media.mediaText = "all";
      else if (text === "not print") rule.media.mediaText = "not all";
      else if (/^print and/.test(text)) rule.media.mediaText = paper === "narrow" ? "all" : "not all";
    }
    if (rule.cssRules) applyPrintRules(rule.cssRules);
  }
};

const serial = (count, make) => Array.from({ length: count }, (_, index) => make(index + 1));
const tableOf = (heads, rows, marker = '{"kind": "data"}') =>
  [`<!-- table: ${marker} -->`, "", `| ${heads.join(" | ")} |`, `|${" --- |".repeat(heads.length)}`, ...rows.map((row) => `| ${row.join(" | ")} |`), "", "<!-- /table -->"].join("\n");

const TEXT = "受付で本人の確認を済ませた後に、申し込みの内容と受け取りの方法を順に確かめ、変更があるときは窓口の担当へ伝えて控えを受け取り、翌日までに届く連絡の内容と照らし合わせてから、受け取りの日時と場所を決めて、当日に必要な書類と控えをそろえて持参する。";
const WORD = "example_identifier_".repeat(9).slice(0, 160);
const long = data === "long";
const rowsOf = (count, make) => (data === "empty" ? [] : serial(count, make));
const text = long ? TEXT.repeat(3) : TEXT;
const long6 = (row) => [String(row), "受付", "2026-10-01", "確認中", "窓口", text];
const HEADS6 = ["番号", "工程", "更新日", "状態", "担当", "説明"];

/** 月ごとの件数の表: 先頭の列が拠点の名前、続く列が月ごとの件数 */
const monthly = (columns, rows = 3, marker) => {
  const heads = ["拠点", ...serial(columns - 1, (n) => `${2025 + Math.floor((n - 1) / 12)}年${((n - 1) % 12) + 1}月`)];
  const names = ["東京", "大阪", "福岡"];
  return tableOf(heads, rowsOf(rows, (row) => [
    long ? `${names[(row - 1) % 3]}の駅前の受け取り窓口と配送の拠点` : names[(row - 1) % 3],
    ...serial(columns - 1, (n) => (long ? "-1,234,567,890.12" : String(100 + ((row * 37 + n * 53) % 899)))),
  ]), marker);
};

/** 短い日本語の値を持つ表 */
const statuses = (columns) => tableOf(serial(columns, () => "確認状況"), rowsOf(3, () => serial(columns, () => "確認中")));

/** 短い値の列に、長い文の列と長い半角の単語の列が混ざる 24 列の表 */
const mixed = () => tableOf(
  serial(24, (n) => ({ 3: "説明", 9: "識別子" })[n] ?? `項目${n}`),
  rowsOf(2, (row) => serial(24, (n) => ({ 3: text, 9: WORD })[n] ?? (long ? "-1,234,567,890.12" : `値${row}-${n}`))),
);

const markdown = `# 印刷する表

## 紙の幅に収まらない ${data === "over" ? 60 : 24} 列の表

${monthly(data === "over" ? 60 : 24, data === "many" ? 500 : 3)}

## 集計の行を持つ 24 列の表

${monthly(24, 3, '{"kind": "data", "columns": {"2025年1月": {"total": [{"calc": "sum"}, {"calc": "avg"}]}, "2025年6月": {"total": [{"calc": "sum"}]}}}')}

## 長い文と長い半角の単語の列を持つ 24 列の表

${mixed()}

## 短い日本語の値を持つ 20 列の表

${statuses(20)}

## 短い日本語の値を持つ 8 列の表

${statuses(8)}

## 12 列の表

${tableOf(serial(12, (n) => `列${n}`), rowsOf(3, () => serial(12, (n) => `v${n}`)))}

## 文字数の多い列を持つ表

${tableOf(HEADS6, rowsOf(2, long6))}

## 折り返さない列を持つ表

${tableOf(HEADS6, rowsOf(2, long6), '{"kind": "data", "columns": {"説明": {"width": {"mode": "nowrap"}}}}')}

## 長い半角の単語と行内のコードを持つ表

${tableOf(["名前", "識別子", "コード"], rowsOf(2, () => ["概要", WORD, `\`${WORD}\``]))}

## 収まる表

${tableOf(["名前", "数量", "説明"], rowsOf(2, (row) => [["受付", "確認"][row - 1], String(row * 4), "担当が内容を確認する"]))}
`;

const el = document.querySelector("#doc");
mount({ el, markdown, config: { colorScheme: "light", features: { "side-toc": false, "back-to-top": false } } });
await document.fonts.ready;
await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
for (const sheet of document.styleSheets) applyPrintRules(sheet.cssRules);

if (document.body.dataset.plan !== "current") {
  const width = el.clientWidth;
  // 長文の列: 描く処理が囲みの data-long に付けた列の位置で見分ける（画面の列の幅の決め方と同じ）
  for (const wrapper of el.querySelectorAll(".mdmark-table[data-long]")) {
    for (const column of wrapper.dataset.long.split(/[\s,]+/)) {
      for (const cell of wrapper.querySelectorAll(`:is(th, td)[data-col="${column}"]`)) cell.classList.add("mock-long-column");
    }
  }
  // 1 セルの半角の単語が 32 文字より長いセル: 任意の位置で折り返す
  for (const cell of el.querySelectorAll("tbody td")) {
    if (/[!-~]{33,}/.test(cell.textContent)) cell.classList.add("mock-long-word");
  }
  // 収まらない表: 折り返しても紙の幅を超える表だけを、案の並びに替える（狭い紙では全ての表が配布物の並びになる）
  for (const table of el.querySelectorAll(".mdmark-table-scroll > table")) {
    if (paper === "narrow" || table.offsetWidth <= width) continue;
    table.classList.add("mock-unfit", `is-${document.body.dataset.plan}`);
    table.classList.toggle("is-empty", !table.querySelector("tbody tr:not([hidden]) td[data-label]"));
    if (document.body.dataset.plan === "shrink") {
      for (let size = 100; size > 10 && table.offsetWidth > width; size -= 1) table.style.fontSize = `${size}%`;
    }
  }
}
// 撮影で表ごとに指せるよう、並び順の番号を付ける
for (const [index, table] of [...el.querySelectorAll(".mdmark-table-scroll > table")].entries()) table.dataset.sample = String(index + 1);
document.body.dataset.ready = "";
