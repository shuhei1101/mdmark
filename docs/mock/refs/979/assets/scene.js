// #979 の文書の場面: 配布物の mount で、画面の幅を超える列を持つ表と持たない表の文書を描き、列の幅に上限を付ける。
// 列の幅の上限の割合は URL の ?ratio=（0.6・0.7・0.8・0.9・1・off）、明暗は ?scheme=（light・dark）、データの量は ?data=（long・many・over・empty）で選ぶ

import { mount } from "../../../../../dist/index.js";
import { attachColumnCap } from "./cap-column-width.js";

const params = new URLSearchParams(location.search);
const scheme = params.get("scheme") ?? "light";
const data = params.get("data") ?? "normal";
// 表の見える幅に掛ける割合（設定 table.column_max_ratio の見本）。off は今の表示
const ratio = params.get("ratio") ?? "0.8";

// 操作列のリンク: 今の値を保って、選んだ値だけを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  const next = new URLSearchParams(params);
  next.set(key, value);
  link.href = `?${next}`;
  if ({ scheme, data, ratio }[key] === value) link.setAttribute("aria-current", "page");
}

/** 表の Markdown を作る */
const tableOf = (heads, rows, marker = '{"kind": "data"}') =>
  [
    `<!-- table: ${marker} -->`,
    "",
    `| ${heads.join(" | ")} |`,
    `|${" --- |".repeat(heads.length)}`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
    "",
    "<!-- /table -->",
  ].join("\n");

/** 9 列の表の行（章・節・番号・節の概要・図の名前・種類・図の概要・変更点・出典） */
const ROWS = [
  ["はじめに", "1. 目的", "1-1", "この手引きが扱う範囲と、読み終えたときにできるようになることを、最初の 1 段落で示す。続けて、前提になる知識と用意するものを並べる。", "全体の流れ", "図", "申し込みから受け取りまでの 5 つの段階を左から右へ並べ、担当ごとに色を分けて、どこで待ち時間が生まれるかを示す。", "段階の名前を利用者の言葉へ替え、待ち時間の目安を追加した。", "自作"],
  ["はじめに", "2. 用語", "2-1", "本文で繰り返し使う用語を 6 つに絞り、日常の言葉との違いが分かる例を 1 つずつ添える。", "用語の対応", "表", "用語・意味・例の 3 列で並べ、似た用語は隣どうしに置いて違いを比べられるようにする。", "例を実際の画面の文言にそろえた。", "自作"],
  ["申し込み", "3. 入力", "3-1", "入力欄を上から順に説明し、迷いやすい欄には記入例を付ける。誤りがあるときの表示と、直し方も同じ段落の中で説明する。", "入力画面", "画像", "入力欄に番号を振り、本文の説明と対応させる。必須の欄は印だけでなく文字でも示す。", "必須の欄の示し方を、色だけの表示から文字を添えた表示へ変えた。", "画面の写し"],
  ["申し込み", "4. 確認", "4-1", "送信の前に確認する項目を、間違いの多い順に並べる。確認を終えたら、送信のボタンを押すところまでを続けて説明する。", "確認の一覧", "一覧", "確認する項目ごとに、見る場所と正しい状態を対にして並べ、終わった項目に印を付けられるようにする。", "項目を 9 つから 5 つへ減らし、残りは付録へ移した。", "自作"],
  ["受け取り", "5. 連絡", "5-1", "受け取りの準備ができたときに届く連絡の内容と、届かないときに確かめることを説明する。", "連絡の例", "原文", "届く連絡の文面をそのまま載せ、確かめる箇所に下線を引く。", "差出人の名前を新しい表記へ替えた。", "窓口の資料"],
];
const HEADS = ["章", "節", "番号", "節の概要", "図の名前", "種類", "図の概要", "変更点", "出典"];

/** 切れ目の無い長い値（長いデータの場面で、文の列と短い値の列に入れる） */
const LONG_URL = "https://example.com/guide/section-overview?section=introduction&revision=20261222";
const LONG_NUMBER = "-1,234,567,890.12";

/** データの量ごとの 9 列の表の行 */
const wideRows = {
  normal: () => ROWS,
  long: () =>
    ROWS.map((row, index) =>
      row.map((value, column) => {
        if (column === 3 || column === 6 || column === 7) return `${value.repeat(3)}${index === 0 ? ` ${LONG_URL}` : ""}`;
        return column === 2 && index === 0 ? LONG_NUMBER : value.length < 12 ? value.repeat(2) : value;
      }),
    ),
  many: () => Array.from({ length: 500 }, (_, index) => ROWS[index % ROWS.length].map((value, column) => (column === 2 ? String(index + 1) : value))),
  over: () => ROWS.map((row) => [...row, ...row, "追加"]),
  empty: () => [],
}[data]();
const wideHeads = data === "over" ? [...HEADS, ...HEADS.map((head) => `${head} 2`), "備考"] : HEADS;

const text = ROWS[0][3] + ROWS[2][3];
const short = ["受付の窓口で本人が受け取る方法です", "指定した住所へ翌日までに届ける方法", "駅の受け取り場所で夜に受け取る方法", "代わりの人が書類を示して受け取る", "平日の昼に勤め先で受け取れる方法"];

const markdown = `# 画面の幅を超える列

## 9 列の表

${tableOf(wideHeads, wideRows)}

## 短い値の列が多い表

${tableOf(["説明", "窓口", "配送", "駅", "代理", "勤め先"], data === "empty" ? [] : [0, 1, 2].map(() => [text, ...short]))}

## 列の幅を指定した表

「説明」に \`width.min\` の 25、「手順の名前」に \`nowrap\` を指定する。

${tableOf(["手順の名前", "説明", "備考"], data === "empty" ? [] : [["申し込みの内容を確認する", text, text]], '{"kind": "data", "columns": {"説明": {"width": {"min": 25}}, "手順の名前": {"width": {"mode": "nowrap"}}}}')}

## 12 列の表

${tableOf(Array.from({ length: 12 }, (_, index) => `${index + 1} 月の件数`), data === "empty" ? [] : [1, 2, 3].map((row) => Array.from({ length: 12 }, (_, index) => String((index + 3) * row * 1207))))}

## 長い英数字の値を持つ表

${tableOf(["名前", "参照先"], data === "empty" ? [] : [["概要", `${LONG_URL.slice(8)}`], ["手順", "example_identifier_with_forty_characters"]])}

## 収まる表

${tableOf(["名前", "数量", "説明"], data === "empty" ? [] : [["受付", "12", "窓口と電話の両方で受け付ける"], ["確認", "8", "担当が内容を確かめる"]])}
`;

const el = document.querySelector("#doc");
mount({ el, markdown, config: { colorScheme: scheme, features: { "side-toc": false } } });
await document.fonts.ready;
// 配布物が列の幅を決めた後に当てる
requestAnimationFrame(() => {
  if (ratio !== "off") attachColumnCap({ root: el, ratio: Number(ratio) });
  document.body.dataset.ready = "";
});
