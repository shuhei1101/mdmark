import { expect, test } from "vitest";
import { sameNotation, VALUE_STATES } from "../../helpers/markdown-values.ts";

/** 落とす処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSanitize = async () => {
  const { sanitize } = await import("../../../../src/render/sanitize.ts");
  return {
    /** この描画のマーカーの値を決めて落とす */
    sanitize: (html: string) => sanitize({ html, nonce: "test-nonce" }),
  };
};

// スクリプトと style を落とし、折り畳みを残す（正常系）
test("test_sanitize", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    "<script>alert(1)</script>",
    '<a onclick="x" href="javascript:x">l</a>',
    '<p style="position:fixed">p</p>',
    "<details><summary>s</summary>b</details>",
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).not.toContain("<script");
  expect(sanitized).not.toContain("onclick");
  expect(sanitized).not.toContain("javascript:");
  expect(sanitized).not.toContain("style");
  expect(sanitized).toContain("<details>");
  expect(sanitized).toContain("<summary>");
});

// 列の配置を class に移す（正常系）
test("test_sanitize_when_align", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html =
    '<td style="text-align:right">a</td><td style="text-align:justify;color:red">b</td>';
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toBe('<td class="mdmark-align-right">a</td><td>b</td>');
});

// 入力欄を無効のチェックボックスにもう一度付ける（正常系）
test("test_sanitize_when_input", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = '<input type="text" value="x"><input type="checkbox" checked>';
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toBe(
    '<input type="checkbox" disabled /><input type="checkbox" disabled checked />',
  );
});

// 許した要素の許した class だけを残し、role は status だけを残す（正常系）
test("test_sanitize_when_classes", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    '<code class="language-ts evil">c</code>',
    '<div class="mdmark-embed other" data-mdmark-slot="x" role="status">e</div>',
    '<p class="x">p</p>',
    '<div class="mdmark-embed" role="alert">f</div>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain('<code class="language-ts">');
  expect(sanitized).toContain('class="mdmark-embed"');
  expect(sanitized).toContain('data-mdmark-slot="x"');
  expect(sanitized).toContain('role="status"');
  expect(sanitized).toContain("<p>p</p>");
  expect(sanitized).not.toContain("evil");
  expect(sanitized).not.toContain("other");
  expect(sanitized).not.toContain('role="alert"');
});

// 文書に記載した tabindex を 0 にする（正常系）
test("test_sanitize_when_tabindex", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  // 実行
  const sanitized = sanitize('<table tabindex="5"></table>');
  // 検証
  expect(sanitized).toContain('<table tabindex="0">');
});

// 画像の種類と base64 の構造の data: URL だけを画像の src に残す（正常系）
test("test_sanitize_when_data_image", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    '<img src="data:image/png;base64,iVBORw0KGgo=">',
    '<img src="data:text/html;base64,PHNjcmlwdD4=">',
    '<img src="data:image/svg+xml,<svg/>">',
    '<a href="data:image/png;base64,iVBORw0KGgo=">l</a>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  const images = sanitized.match(/<img[^>]*>/g) ?? [];
  expect(images).toHaveLength(3);
  expect(images[0]).toContain('src="data:image/png;base64,iVBORw0KGgo="');
  expect(images[1]).not.toContain("src=");
  expect(images[2]).not.toContain("src=");
  expect(sanitized).not.toContain("href=");
});

// 図の部品の属性は、文書に記載した生の HTML から落とす（異常系）
test("test_sanitize_when_raw_html_has_diagram_attributes", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    '<p><img src="https://example.com/a.png" alt="a" width="9999" height="9999"></p>',
    '<div transform="x" fill="red" value="1" disabled for="a" min="0" x="1" d="M0" viewBox="0 0 1 1">raw</div>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain('src="https://example.com/a.png"');
  expect(sanitized).toContain('alt="a"');
  for (const name of [
    "width",
    "height",
    "transform",
    "fill",
    "value",
    "disabled",
    "for",
    "min",
    "x=",
    "d=",
    "viewbox",
  ]) {
    expect(sanitized, name).not.toContain(name);
  }
  expect(sanitized).toContain("raw");
});

// 図の部品の要素は、文書に記載したものを中身ごと落とす（異常系）
test("test_sanitize_when_raw_html_has_diagram_elements", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    "<p>前</p>",
    '<svg width="10"><text>svgの文字</text></svg>',
    "<button>押す</button>",
    "<output>出力</output>",
    "<label>ラベル</label>",
    "<p>後</p>",
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  for (const word of [
    "<svg",
    "<button",
    "<output",
    "<label",
    "svgの文字",
    "押す",
    "出力",
    "ラベル",
  ]) {
    expect(sanitized, word).not.toContain(word);
  }
  expect(sanitized).toContain("<p>前</p>");
  expect(sanitized).toContain("<p>後</p>");
});

// mdmark が出した要素の図の部品の属性は残す（正常系）
test("test_sanitize_when_own_diagram_attributes", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html =
    '<svg data-mdmark-own="test-nonce" viewBox="0 0 1 1" width="5"><path data-mdmark-own="test-nonce" d="M0,0"></path></svg>';
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain("<svg");
  expect(sanitized).toContain('viewbox="0 0 1 1"');
  expect(sanitized).toContain('width="5"');
  expect(sanitized).toContain('d="M0,0"');
});

// 自分が出した要素の style は図の部品と埋め込んだ HTML の許した宣言だけ残し、記載した要素の style は落とす（正常系）
test("test_sanitize_when_own_style", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const own = 'data-mdmark-own="test-nonce"';
  const html = [
    `<div class="mdmark-diagram-node" ${own} style="left:10px;top:20px">図のノード</div>`,
    `<div class="mdmark-html" ${own}><div ${own} style="display:flex;position:fixed">埋め込み</div></div>`,
    '<div style="display:flex">記載した要素</div>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain('style="left:10px;top:20px"');
  expect(sanitized).toContain('style="display:flex"');
  expect(sanitized).not.toContain("position");
  expect(sanitized.match(/style=/g) ?? []).toHaveLength(2);
  expect(sanitized).toContain("<div>記載した要素</div>");
});

// 自分が出した図のノードの余白の style を位置と大きさと一緒に残し、負の余白の style は図の部品の宣言として扱わない（正常系）
test("test_sanitize_when_diagram_node_padding", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const own = 'data-mdmark-own="test-nonce"';
  const question =
    "left:10px;top:20px;width:280px;height:136px;padding:34px 70px";
  const start = "left:0px;top:0px;width:56px;height:56px;padding:14.6px";
  const html = [
    `<div class="mdmark-diagram-node" ${own} style="${question}">質問</div>`,
    `<div class="mdmark-diagram-node" ${own} style="${start}">開始</div>`,
    `<div class="mdmark-diagram-node" ${own} style="left:10px;top:20px;padding:-4px">負の余白</div>`,
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain(`style="${question}"`);
  expect(sanitized).toContain(`style="${start}"`);
  const negative = sanitized.slice(sanitized.indexOf("開始</div>"));
  expect(negative).not.toContain("left:");
  expect(negative).not.toContain("top:");
});

// 自分が出したコードブロックの行番号の桁の数だけを残す（正常系）
test("test_sanitize_when_code_digits", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const own = 'data-mdmark-own="test-nonce"';
  const html = [
    `<code ${own} style="--mdmark-code-digits: 2">a</code>`,
    `<code ${own} style="--mdmark-code-digits: 2; color: red">b</code>`,
    '<code style="--mdmark-code-digits: 2">c</code>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain('style="--mdmark-code-digits:2"');
  expect(sanitized).not.toContain("color");
  expect(sanitized.match(/style=/g) ?? []).toHaveLength(1);
});

// 元の行番号は整数のときだけ残す（正常系）
test("test_sanitize_when_source_line", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    '<p data-source-line="3">a</p>',
    '<table><tbody><tr><td data-source-line="12">b</td></tr></tbody></table>',
    '<p data-source-line="x">c</p>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toContain('<p data-source-line="3">');
  expect(sanitized).toContain('<td data-source-line="12">');
  expect(sanitized).toContain("<p>c</p>");
  expect(sanitized.match(/data-source-line/g) ?? []).toHaveLength(2);
});

// 記法の動画を残し、文書に記載した動画を落とす（正常系）
test("test_sanitize_when_media", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const own = 'data-mdmark-own="test-nonce"';
  const html = [
    `<figure ${own}><video ${own} src="a.mp4" controls preload="metadata" playsinline aria-label="操作" poster="a.png"></video></figure>`,
    '<video src="b.mp4"><source src="b.webm"></video>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized.match(/<video\b/g) ?? []).toHaveLength(1);
  const video = /<video\b[^>]*>/.exec(sanitized)?.[0] ?? "";
  for (const attribute of [
    'src="a.mp4"',
    "controls",
    'preload="metadata"',
    "playsinline",
    'aria-label="操作"',
    'poster="a.png"',
  ]) {
    expect(video).toContain(attribute);
  }
  expect(sanitized).not.toContain("b.mp4");
  expect(sanitized).not.toContain("<source");
});

// 画像の幅・高さの上限とギャラリーの列の数の style だけを残す（正常系）
test("test_sanitize_when_image_style", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const own = 'data-mdmark-own="test-nonce"';
  const html = [
    `<figure ${own} style="--mdmark-image-width: 40%">a</figure>`,
    `<div ${own} style="--mdmark-gallery-cols: 3">b</div>`,
    `<figure ${own} style="--mdmark-image-width: calc(1px)">c</figure>`,
    `<figure ${own} style="--mdmark-media-max-height: 60dvh">e</figure>`,
    `<figure ${own} style="--mdmark-media-max-height: 101dvh">f</figure>`,
    '<p style="--mdmark-image-width: 10px">d</p>',
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  expect(sanitized).toMatch(/style="--mdmark-image-width:\s?40%"/);
  expect(sanitized).toMatch(/style="--mdmark-gallery-cols:\s?3"/);
  expect(sanitized).toMatch(/style="--mdmark-media-max-height:\s?60dvh"/);
  expect(sanitized).not.toContain("calc");
  expect(sanitized).not.toContain("101dvh");
  expect(sanitized.match(/style=/g) ?? []).toHaveLength(3);
  expect(sanitized).toContain("<p>d</p>");
});

/** 埋め込んだ HTML を落とす処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadEmbedded = async () => {
  const { sanitizeEmbedded, filterEmbeddedStyle } = await import(
    "../../../../src/render/sanitize.ts"
  );
  return {
    /** 文字をそのまま返却する `onText` で落とす */
    sanitizeEmbedded: (html: string) =>
      sanitizeEmbedded({ html, onText: (text: string) => text }),
    sanitizeEmbeddedWith: sanitizeEmbedded,
    filterEmbeddedStyle,
  };
};

// スクリプトを落とし、ボタンと data-hint を残す（正常系）
test("test_sanitize_embedded", async () => {
  // 準備
  const { sanitizeEmbedded } = await loadEmbedded();
  const html = [
    "<script>alert(1)</script>",
    '<button onclick="x" type="submit" formaction="/x">b</button>',
    '<div data-hint="説明" data-x="1" class="evil">d</div>',
  ].join("");
  // 実行
  const sanitized = sanitizeEmbedded(html);
  // 検証
  for (const word of ["<script", "onclick", "formaction", "data-x", "class"]) {
    expect(sanitized, word).not.toContain(word);
  }
  expect(sanitized).toContain('<button type="button">');
  expect(sanitized).toContain('data-hint="説明"');
});

// style を filterEmbeddedStyle で絞る（正常系）
test("test_sanitize_embedded_when_style", async () => {
  // 準備
  const { sanitizeEmbedded } = await loadEmbedded();
  const html = [
    '<div style="display: flex; position: fixed">a</div>',
    '<div style="position: fixed">b</div>',
  ].join("");
  // 実行
  const sanitized = sanitizeEmbedded(html);
  // 検証
  expect(sanitized).toBe('<div style="display:flex">a</div><div>b</div>');
});

// 本文の文字だけを onText に指定する（正常系）
test("test_sanitize_embedded_when_text", async () => {
  // 準備
  const { sanitizeEmbeddedWith } = await loadEmbedded();
  const html = '<p>索引</p><a href="#">索引</a><code>索引</code>';
  const onText = (text: string) =>
    text.replaceAll("索引", '<span class="t">索引</span>');
  // 実行
  const sanitized = sanitizeEmbeddedWith({ html, onText });
  // 検証
  expect(sanitized).toContain('<p><span class="t">索引</span></p>');
  expect(sanitized).toContain('<a href="#">索引</a>');
  expect(sanitized).toContain("<code>索引</code>");
});

// keepClasses が真なら、記法の class を除いて記載した人の class を残す（正常系）
test("test_sanitize_embedded_when_keep_classes", async () => {
  // 準備
  const { sanitizeEmbeddedWith } = await loadEmbedded();
  const html =
    '<div class="box mdmark-table has-tip" data-mdmark-keep-class="x">ノード</div>';
  const keepText = (text: string) => text;
  // 実行
  const kept = sanitizeEmbeddedWith({
    html,
    onText: keepText,
    keepClasses: true,
  });
  const dropped = sanitizeEmbeddedWith({ html, onText: keepText });
  // 検証
  expect(kept).toBe('<div class="box" data-mdmark-keep-class>ノード</div>');
  expect(dropped).toBe("<div>ノード</div>");
});

// 許した宣言だけを残す（正常系）
test("test_filter_embedded_style", async () => {
  // 準備
  const { filterEmbeddedStyle } = await loadEmbedded();
  const style = [
    "display: flex",
    "gap: 12px",
    "position: fixed",
    "background-image: url(https://example.com/a.png)",
    "width: 100vw",
    "color: var(--mdmark-color-accent)",
    "margin-top: -9999px",
    "padding: 4px",
  ].join("; ");
  // 実行
  const filtered = filterEmbeddedStyle(style);
  // 検証
  expect(filtered).toBe(
    "display:flex;gap:12px;color:var(--mdmark-color-accent);padding:4px",
  );
});

// コメントと引用符を含む宣言を落とす（異常系）
test("test_filter_embedded_style_when_tricky", async () => {
  // 準備
  const { filterEmbeddedStyle } = await loadEmbedded();
  const style = 'color: red /* x */; font-size: "12px"; padding: 4px';
  // 実行
  const filtered = filterEmbeddedStyle(style);
  // 検証
  expect(filtered).toBe("padding:4px");
});

// セルの結合と見出しの範囲は記法が出したセルにだけ残す（正常系）
test("test_sanitize_when_cell_span", async () => {
  // 準備
  const { sanitize } = await loadSanitize();
  const html = [
    "<table><thead><tr>",
    '<th data-mdmark-own="test-nonce" rowspan="2" colspan="2" scope="colgroup">見出し</th>',
    "</tr></thead><tbody><tr>",
    '<td rowspan="9" scope="row">本文</td>',
    "</tr></tbody></table>",
  ].join("");
  // 実行
  const sanitized = sanitize(html);
  // 検証
  const own = /<th\b[^>]*>/.exec(sanitized)?.[0] ?? "";
  expect(own).toContain('rowspan="2"');
  expect(own).toContain('colspan="2"');
  expect(own).toContain('scope="colgroup"');
  const written = /<td\b[^>]*>/.exec(sanitized)?.[0] ?? "";
  expect(written).not.toContain("rowspan");
  expect(written).not.toContain("scope");
});

// 本文のリンクと同じスキームを許す（正常系）
test("test_is_allowed_url", async () => {
  // 準備
  const { isAllowedUrl } = await import("../../../../src/render/sanitize.ts");
  const urls = [
    "https://example.com",
    "mailto:a@example.com",
    "./other.md",
    "#top",
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "id:spec#items",
  ];
  // 実行
  const results = urls.map((url) => isAllowedUrl(url));
  // 検証
  expect(results).toEqual([true, true, true, true, false, false, false]);
});

// 返却した URL を許可で確認する（正常系）
test("test_resolve_id_href", async () => {
  // 準備
  const { resolveIdHref } = await import("../../../../src/render/sanitize.ts");
  const resolveIdLink = (href: string) => {
    if (href === "id:boom") throw new Error("boom");
    if (href === "id:bad") return "javascript:alert(1)";
    return href.startsWith("id:SC-")
      ? `https://docs.example.com/${href.slice("id:".length)}`
      : undefined;
  };
  // 実行
  const results = [
    "id:SC-1#scenarios[正常シナリオ]",
    "id:bad",
    "id:boom",
    "id:unknown",
  ].map((href) => resolveIdHref({ href, resolveIdLink }));
  const withoutFunction = resolveIdHref({
    href: "id:SC-1",
    resolveIdLink: undefined,
  });
  // 検証
  expect(results).toEqual([
    "https://docs.example.com/SC-1#scenarios[正常シナリオ]",
    undefined,
    undefined,
    undefined,
  ]);
  expect(withoutFunction).toBeUndefined();
});

/** 値の検査と、Markdown の値の部品を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadValueHtml = async () => {
  const { sanitizeValueHtml } = await import(
    "../../../../src/render/sanitize.ts"
  );
  const { renderMarkdownValue } = await import(
    "../../../../src/markdown-value/markdown-value.part.ts"
  );
  return { sanitizeValueHtml, renderMarkdownValue };
};

// 部品の出力を変えない（正常系）
test("test_sanitize_value_html", async () => {
  // 準備
  const { sanitizeValueHtml, renderMarkdownValue } = await loadValueHtml();
  const quoted = {
    markdown: `"文字" と 'x' と [a](https://example.com '"t"')`,
  };
  // 実行・検証
  for (const props of [...Object.values(VALUE_STATES), quoted]) {
    const html = renderMarkdownValue(props);
    expect(sameNotation(sanitizeValueHtml(html))).toBe(sameNotation(html));
  }
});

// 部品が出力しない要素と属性を取り除く（正常系）
test("test_sanitize_value_html_when_unsafe", async () => {
  // 準備
  const { sanitizeValueHtml } = await loadValueHtml();
  // 実行
  const html = sanitizeValueHtml(
    [
      "<script>1</script><style>a{}</style><img src=x onerror=alert(1)><svg></svg>",
      '<span class="mdmark-map" id="x" onclick="x" style="color:red" role="dialog" tabindex="5">文字</span>',
      '<a href="javascript:x">リンク</a>',
    ].join(""),
  );
  // 検証
  expect(html).toBe("<span>文字</span><a>リンク</a>");
});
