// #928 の 2 つの文を比べる部品のモック: [data-compare] の場所に、見本の 2 つの文を見せ方ごとに描き、切り替えのボタンで再描画する

const SIGN = { del: "−", add: "+" };
const KIND_NAME = { del: "削除:", add: "追加:" };
const MODES = [
  { value: "tabs", label: "タブ" },
  { value: "side-by-side", label: "横並び" },
  { value: "unified", label: "インライン" },
];

/** 差分のブロックの色と記号を付けた HTML（配布物の CSS の .mdmark-diff-block） */
function block(kind, html) {
  return `<div class="mdmark-diff-block" data-kind="${kind}"><span class="mdmark-visually-hidden">${KIND_NAME[kind]}</span><span class="mdmark-diff-block-sign" aria-hidden="true">${SIGN[kind]}</span>${html}</div>`;
}

/** 行を単位に色分けしたコードブロック。gaps が真なら、side が before のとき追加の行を、after のとき削除の行を空きにし、偽なら除く */
function codeLines(lines, side, gaps) {
  const body = lines
    .filter((line) => gaps || line.kind !== (side === "before" ? "add" : "del"))
    .map((line) => {
      if (side === "before" && line.kind === "add") return '<span data-gap aria-hidden="true"> </span>';
      if (side === "after" && line.kind === "del") return '<span data-gap aria-hidden="true"> </span>';
      if (line.kind === "same") return `<span>${line.text}</span>`;
      return `<span data-kind="${line.kind}"><span class="mdmark-visually-hidden">${KIND_NAME[line.kind]}</span>${line.text}</span>`;
    })
    .join("");
  return `<pre class="compare-code" tabindex="0"><code>${body}</code></pre>`;
}

/** コードブロックの片方の文だけを、色を付けずに描く */
function codePlain(lines, side) {
  const skip = side === "before" ? "add" : "del";
  const body = lines.filter((line) => line.kind !== skip).map((line) => `<span>${line.text}</span>`).join("");
  return `<pre class="compare-code" tabindex="0"><code>${body}</code></pre>`;
}

/** 表を行の単位で描く。side が before / after なら片方の行だけ、unified なら両方の行を色つきで並べる */
function tableRows(table, side, colored) {
  const rows = table.rows
    .filter((row) => side === "unified" || row.kind === "same" || row.kind === (side === "before" ? "del" : "add"))
    .map((row) => {
      const kind = colored && row.kind !== "same" ? ` data-kind="${row.kind}"` : "";
      return `<tr${kind}>${row.cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
    })
    .join("");
  return `<table tabindex="0"><thead><tr>${table.head.map((cell) => `<th>${cell}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** 1 つの行（向かい合うブロックの組）の、片方の文の中身。colored が偽なら色を付けない */
function cellOf(row, side, unit, colored, gaps = true) {
  if (row.type === "code") {
    if (!colored) return codePlain(row.lines, side);
    if (unit === "line") return codeLines(row.lines, side, gaps);
    const changed = row.lines.some((line) => line.kind !== "same");
    const plain = codePlain(row.lines, side);
    return changed ? block(side === "before" ? "del" : "add", plain) : plain;
  }
  if (row.type === "table") {
    return tableRows(row.table, side, colored);
  }
  const html = side === "before" ? row.before : row.after;
  if (html === undefined) return "";
  if (!colored || row.kind === "same") return html;
  return block(side === "before" ? "del" : "add", html);
}

/** 片方の文の全体（タブの見せ方・印刷の見出しつきの並び） */
function wholeText(sample, side) {
  return sample.rows.map((row) => cellOf(row, side, "block", false)).join("");
}

/** 横並びの見せ方: 2 列で向かい合わせ、狭い幅では 1 列に並べる（配布物の CSS の .mdmark-diff-pair） */
function renderSideBySide(sample, id, unit) {
  const rows = sample.rows;
  const column = (side, name) =>
    `<div class="mdmark-diff-pair-col" role="group" aria-labelledby="${id}-${side}" style="--mdmark-diff-pair-rows: ${rows.length + 1}"><div class="mdmark-diff-pair-head" id="${id}-${side}">${name}</div>${rows
      .map((row) => {
        const missing = (side === "before" && row.kind === "add") || (side === "after" && row.kind === "del");
        const inner = missing ? '<div class="mdmark-diff-pair-gap" aria-hidden="true"></div>' : cellOf(row, side, unit, !sample.same);
        return `<div class="mdmark-diff-pair-cell">${inner}</div>`;
      })
      .join("")}</div>`;
  const label = (name) => `<p class="mdmark-diff-pair-label">${name}</p>`;
  const stacked = rows
    .map((row) => {
      if (row.kind === "same" && row.type !== "code" && row.type !== "table") return row.after;
      if (row.type === "code" || row.type === "table") {
        if (sample.same) return cellOf(row, "after", unit, false);
        return label(sample.names[0]) + cellOf(row, "before", unit, true, false) + label(sample.names[1]) + cellOf(row, "after", unit, true, false);
      }
      const parts = [];
      if (row.kind !== "add") parts.push(label(sample.names[0]), cellOf(row, "before", unit, true));
      if (row.kind !== "del") parts.push(label(sample.names[1]), cellOf(row, "after", unit, true));
      return parts.join("");
    })
    .join("");
  return `<div class="mdmark-diff-pair">${column("before", sample.names[0])}${column("after", sample.names[1])}</div><div class="mdmark-diff-pair-stacked">${stacked}</div>`;
}

/** インラインの見せ方: 1 つの並びにまとめ、削除を赤、追加を緑で出す */
function renderUnified(sample, unit) {
  return sample.rows
    .map((row) => {
      if (sample.same) return cellOf(row, "after", unit, false);
      if (row.type === "code") {
        if (unit === "line") {
          const body = row.lines
            .map((line) => (line.kind === "same" ? `<span>${line.text}</span>` : `<span data-kind="${line.kind}"><span class="mdmark-visually-hidden">${KIND_NAME[line.kind]}</span>${line.text}</span>`))
            .join("");
          return `<pre class="compare-code" tabindex="0"><code>${body}</code></pre>`;
        }
        return cellOf(row, "before", unit, true) + cellOf(row, "after", unit, true);
      }
      if (row.type === "table") return tableRows(row.table, "unified", true);
      if (row.kind === "same") return row.after;
      return (row.before !== undefined ? block("del", row.before) : "") + (row.after !== undefined ? block("add", row.after) : "");
    })
    .join("");
}

/** タブの見せ方: 今のタブ（配布物の CSS の .mdmark-tabs）と同じ並びで、2 つの文を切り替える */
function renderTabsList(sample, id, selected) {
  return `<div class="mdmark-tablist" role="tablist">${sample.names
    .map((name, index) => `<button class="mdmark-tab" type="button" role="tab" id="${id}-tab-${index}" aria-controls="${id}-panel-${index}" aria-selected="${index === selected}" tabindex="${index === selected ? 0 : -1}">${name}</button>`)
    .join("")}</div>`;
}
function renderTabsPanels(sample, id, selected) {
  return ["before", "after"]
    .map((side, index) => `<div class="mdmark-tab-panel" role="tabpanel" id="${id}-panel-${index}" aria-labelledby="${id}-tab-${index}"${index === selected ? "" : " hidden"}>${wholeText(sample, side)}</div>`)
    .join("");
}

/** 描く先が 48rem 未満か（狭い幅では横並びを出さず、横並びを選んでいてもインラインで描く） */
function isNarrow(host) {
  return host.getBoundingClientRect().width < 48 * parseFloat(getComputedStyle(document.documentElement).fontSize);
}

/** 部品を描く */
function render(host) {
  const sample = window.compareSamples[host.dataset.compare];
  const narrow = isNarrow(host);
  host.dataset.narrow = String(narrow);
  const chosen = host.dataset.mode ?? "tabs";
  const mode = narrow && chosen === "side-by-side" ? "unified" : chosen;
  const unit = host.dataset.unit ?? "line";
  const selected = Number(host.dataset.selected ?? 0);
  const id = host.id;
  const modes = host.hasAttribute("data-print")
    ? ""
    : `<div class="mdmark-compare-modes" role="group" aria-label="見せ方">${MODES.filter((item) => !(narrow && item.value === "side-by-side")).map(
        (item) => `<button type="button" data-mode="${item.value}" aria-pressed="${item.value === mode}">${item.label}</button>`,
      ).join("")}</div>`;
  const same = sample.same && mode !== "tabs" ? '<p class="mdmark-compare-same">差分なし</p>' : "";
  let bar = "";
  let body = "";
  if (mode === "tabs" && host.hasAttribute("data-print")) {
    body = ["before", "after"].map((side, index) => `<p class="mdmark-compare-print-name">${sample.names[index]}</p>${wholeText(sample, side)}`).join("");
  } else if (mode === "tabs") {
    bar = renderTabsList(sample, id, selected);
    body = renderTabsPanels(sample, id, selected);
  } else if (mode === "side-by-side") {
    body = renderSideBySide(sample, id, unit);
  } else {
    bar = `<div class="mdmark-compare-legend"><span data-kind="del"><span class="mdmark-diff-block-sign" aria-hidden="true">−</span>${sample.names[0]}</span><span data-kind="add"><span class="mdmark-diff-block-sign" aria-hidden="true">+</span>${sample.names[1]}</span></div>`;
    body = renderUnified(sample, unit);
  }
  host.innerHTML = `<div class="mdmark-compare-bar">${bar}${modes}</div><div class="mdmark-compare-body">${same}${body}</div>`;
}

/** 見せ方のボタンとタブの操作 */
document.addEventListener("click", (event) => {
  const modeButton = event.target.closest(".mdmark-compare-modes > button");
  if (modeButton) {
    const host = modeButton.closest("[data-compare]");
    host.dataset.mode = modeButton.dataset.mode;
    render(host);
    host.querySelector(`.mdmark-compare-modes > button[data-mode="${modeButton.dataset.mode}"]`).focus();
    return;
  }
  const tab = event.target.closest("[data-compare] .mdmark-tab");
  if (tab) {
    const host = tab.closest("[data-compare]");
    host.dataset.selected = String([...tab.parentElement.children].indexOf(tab));
    render(host);
    host.querySelectorAll(".mdmark-tab")[Number(host.dataset.selected)].focus();
  }
});

/** タブの ← → と、見せ方のボタンの ← → */
document.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const item = event.target.closest(".mdmark-compare-modes > button, [data-compare] .mdmark-tab");
  if (!item) return;
  const items = [...item.parentElement.children];
  const step = event.key === "ArrowRight" ? 1 : -1;
  items[(items.indexOf(item) + step + items.length) % items.length].focus();
  event.preventDefault();
});

/** 配色の切り替え（モック専用の操作列） */
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-scheme]");
  if (!button) return;
  document.body.classList.toggle("mdmark-theme-dark", button.dataset.scheme === "dark");
  document.body.classList.toggle("mdmark-theme-light", button.dataset.scheme !== "dark");
  for (const other of document.querySelectorAll("[data-scheme]")) other.setAttribute("aria-pressed", String(other === button));
});

/** 描く先の幅が 48rem をまたいだら描き直す */
const resizeObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const host = entry.target;
    if (host.dataset.narrow !== String(isNarrow(host))) render(host);
  }
});
for (const host of document.querySelectorAll("[data-compare]")) {
  render(host);
  resizeObserver.observe(host);
}
