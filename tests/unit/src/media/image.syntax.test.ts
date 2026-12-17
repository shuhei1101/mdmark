import { expect, test } from "vitest";
import { resolveConfig } from "../../../../src/config.ts";
import type { ImageAttributes } from "../../../../src/media/image.syntax.ts";
import { renderDocument } from "../../../../src/render/index.ts";
import { unchecked } from "../../../unchecked.ts";
import { flattenTokens, parseWithRules } from "../../helpers/core-rules.ts";
import { findTag, findTags, innerHtml, plainText } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 画像の属性と図の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadImages = () => import("../../../../src/media/image.syntax.ts");

/** 画像の属性を読み込むコアルールだけを適用して、`image` のトークンを現れた順に返却する */
const imageTokens = async ({
  markdown,
  features = {},
}: {
  markdown: string;
  features?: Record<string, boolean>;
}) => {
  const { readImages } = await loadImages();
  return flattenTokens(
    parseWithRules({ markdown, rules: [readImages], features }),
  ).filter((token) => token.type === "image");
};

// 拡張子で種類を見分ける（正常系）
test("test_media_kind_of", async () => {
  // 準備
  const { mediaKindOf } = await loadImages();
  const sources = [
    "demo.MP4?v=2",
    "voice.m4a#t=3",
    "build.gif",
    "chart.png",
    "readme",
  ];
  // 実行
  const kinds = sources.map((src) => mediaKindOf(src));
  // 検証
  expect(kinds).toEqual(["video", "audio", "gif", "image", "image"]);
});

// 幅・配置・nolightbox を読み込む（正常系）
test("test_read_image_attributes", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  // 実行
  const first = readImageAttributes({
    text: "width=300 align=center nolightbox",
    kind: "image",
    position: { inline: false },
  });
  const second = readImageAttributes({
    text: "width=40%",
    kind: "image",
    position: { inline: false },
  });
  // 検証
  expect(first).toMatchObject({
    width: "300px",
    align: "center",
    lightbox: false,
    items: [],
  });
  expect(second).toMatchObject({ width: "40%", items: [] });
});

// 動画の属性を読み込み、autoplay に muted を追加する（正常系）
test("test_read_image_attributes_when_media", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  // 実行
  const attributes = readImageAttributes({
    text: "autoplay loop poster=demo.png width=480",
    kind: "video",
    position: { inline: false },
  });
  // 検証
  expect(attributes).toMatchObject({
    autoplay: true,
    muted: true,
    loop: true,
    poster: "demo.png",
    width: "480px",
  });
});

// 読み込めない属性を項目にする（異常系）
test("test_read_image_attributes_when_unreadable", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  // 実行
  const block = readImageAttributes({
    text: "width=big width=0% width=101% foo autoplay",
    kind: "image",
    position: { inline: false },
  });
  const inline = readImageAttributes({
    text: "align=left",
    kind: "image",
    position: { inline: true },
  });
  // 検証
  expect(block.width).toBeUndefined();
  const labels = block.items.map((item) => item.label);
  expect(labels).toHaveLength(5);
  expect(labels).toEqual(
    expect.arrayContaining([
      "width=big",
      "width=0%",
      "width=101%",
      "foo",
      "autoplay",
    ]),
  );
  expect(inline.align).toBeUndefined();
  expect(inline.items.map((item) => item.label)).toEqual(["align"]);
});

// 属性を読み込んで削除し、種類を配置する（正常系）
test("test_read_images", async () => {
  // 準備
  const markdown = [
    "![グラフ](chart.png){width=300 align=center}",
    "",
    "押す前に ![アイコン](icon.png){width=16} を確認する。",
    "",
  ].join("\n");
  // 実行
  const tokens = await imageTokens({ markdown });
  const { html } = renderDoc({ markdown });
  // 検証
  expect(tokens[0]?.meta?.["mdmarkImage"]).toMatchObject({
    width: "300px",
    align: "center",
  });
  expect(findTag({ html, needle: 'src="icon.png"' })).toContain(
    'style="--mdmark-image-width: 16px"',
  );
  expect(html).not.toContain("{width=");
});

// GIF に data-gif を付ける（正常系）
test("test_read_images_when_gif", () => {
  // 準備
  const markdown = "![ビルド](build.gif)\n";
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(findTag({ html, needle: "<img" })).toContain("data-gif");
});

// 読み込めない属性を警告にする（異常系）
test("test_read_images_when_unreadable", async () => {
  // 準備
  const { IMAGE_ATTRIBUTE_NAMES } = await loadImages();
  const markdown = "![グラフ](chart.png){width=big align=center foo}\n";
  // 実行
  const { html } = renderDoc({ markdown });
  const tokens = await imageTokens({ markdown });
  // 検証
  const warnings = findTags({ html, needle: 'class="mdmark-syntax-warning"' });
  expect(warnings).toHaveLength(1);
  expect(html.indexOf('class="mdmark-syntax-warning"')).toBeLessThan(
    html.indexOf('src="chart.png"'),
  );
  const warning = plainText(
    innerHtml({ html, needle: 'class="mdmark-syntax-warning"' }),
  );
  for (const text of ["width=big", "foo", ...IMAGE_ATTRIBUTE_NAMES]) {
    expect(warning).toContain(text);
  }
  expect(
    unchecked<ImageAttributes | undefined>(tokens[0]?.meta?.["mdmarkImage"])
      ?.align,
  ).toBe("center");
});

// images がオフなら属性を読み込まない（正常系）
test("test_read_images_when_feature_off", () => {
  // 準備
  const markdown = "![グラフ](chart.png){width=300}\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { images: false } });
  // 検証
  expect(html).toContain("{width=300}");
});

// 画像だけの段落を図にし、title をキャプションにする（正常系）
test("test_build_image_figures", () => {
  // 準備
  const markdown = [
    '![グラフ](chart.png "売上の推移"){width=300 align=center}',
    "",
    "![構成](arch-dark.png#only-dark)",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain(
    '<figure class="mdmark-figure mdmark-image" data-align="center" data-fixed-width style="--mdmark-image-width: 300px">',
  );
  expect(html).toContain(
    '<figcaption class="mdmark-figure-caption">売上の推移</figcaption>',
  );
  const figures = findTags({ html, needle: "<figure" });
  expect(figures).toHaveLength(2);
  expect(figures[1]).toMatch(/class="[^"]*\bmdmark-only-dark\b/);
  expect(findTag({ html, needle: "arch-dark.png" })).toContain(
    'src="arch-dark.png#only-dark"',
  );
  expect(findTags({ html, needle: "<button" })).toHaveLength(0);
});

// 動画と音声を再生バー付きの図にする（正常系）
test("test_build_image_figures_when_media", () => {
  // 準備
  const markdown = [
    '![操作の様子](demo.mp4 "保存までの操作"){autoplay poster=demo.png}',
    "",
    "読み上げは ![読み上げ](voice.mp3) で聞く。",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 動画
  const video = findTag({ html, needle: "<video" });
  for (const attribute of [
    "controls",
    "autoplay",
    "muted",
    "playsinline",
    'preload="metadata"',
    'poster="demo.png"',
  ]) {
    expect(video).toContain(attribute);
  }
  const media = findTags({ html, needle: "mdmark-media" });
  expect(media.filter((tag) => tag.startsWith("<figure"))).toHaveLength(2);
  expect(findTags({ html, needle: 'class="mdmark-media-print"' })).toHaveLength(
    1,
  );
  // 検証: 文の中の音声は段落の後ろに配置する
  const paragraph = /<p>読み上げは[\s\S]*?<\/p>/.exec(html)?.[0] ?? "";
  expect(paragraph).not.toContain("<img");
  expect(html.indexOf("<audio")).toBeGreaterThan(html.indexOf(paragraph));
});

// リンクの中の画像と、文の中の画像は図にしない（正常系）
test("test_build_image_figures_when_link", () => {
  // 準備
  const markdown = [
    "[![ロゴ](logo.png)](https://example.com)",
    "",
    "押す前に ![アイコン](icon.png) を確認する。",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(findTags({ html, needle: "<figure" })).toHaveLength(0);
});

// media がオフなら動画を画像として描く（正常系）
test("test_build_image_figures_when_media_off", () => {
  // 準備
  const markdown = "![操作](demo.mp4)\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { media: false } });
  // 検証
  expect(html).not.toContain("<video");
  expect(innerHtml({ html, needle: "mdmark-image" })).toContain(
    'src="demo.mp4"',
  );
});

// modal と thumbnail を読み込む（正常系）
test("test_read_image_attributes_when_modal", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  // 実行
  const audio = readImageAttributes({
    text: "modal",
    kind: "audio",
    position: { inline: false },
  });
  const video = readImageAttributes({
    text: "thumbnail poster=p.png",
    kind: "video",
    position: {
      inline: false,
    },
  });
  // 検証
  expect(audio).toMatchObject({ modal: true, opener: true, items: [] });
  expect(video).toMatchObject({ thumbnail: true, opener: true, items: [] });
});

// 読み込めない modal・thumbnail・width・align を項目にする（異常系）
test("test_read_image_attributes_when_modal_unreadable", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  // 実行
  const image = readImageAttributes({
    text: "modal",
    kind: "image",
    position: { inline: false },
  });
  const audio = readImageAttributes({
    text: "thumbnail",
    kind: "audio",
    position: { inline: false },
  });
  const video = readImageAttributes({
    text: "thumbnail",
    kind: "video",
    position: { inline: false },
  });
  const sized = readImageAttributes({
    text: "modal width=320 align=center",
    kind: "video",
    position: {
      inline: false,
    },
  });
  const cell = readImageAttributes({
    text: "align=right",
    kind: "video",
    position: {
      inline: false,
      opener: true,
    },
  });
  // 検証
  const labels = (attributes: ImageAttributes) =>
    attributes.items.map((item) => item.label);
  expect(labels(image)).toEqual(["modal"]);
  expect(image.modal).toBe(false);
  expect(labels(audio)).toEqual(["thumbnail"]);
  expect(audio.thumbnail).toBe(false);
  expect(labels(video)).toEqual(["thumbnail"]);
  expect(video.thumbnail).toBe(false);
  expect(labels(sized)).toEqual(["width=320", "align=center"]);
  expect(sized.width).toBeUndefined();
  expect(sized.align).toBeUndefined();
  expect(labels(cell)).toEqual(["align=right"]);
  expect(cell.align).toBeUndefined();
});

// 表のセルの中の動画に opener を配置する（正常系）
test("test_read_images_when_table_cell", async () => {
  // 準備
  const markdown = [
    "| 素材 | 図 |",
    "| --- | --- |",
    "| ![素材 1](m1.mp4) | ![グラフ](chart.png) |",
    "",
  ].join("\n");
  // 実行
  const tokens = await imageTokens({ markdown });
  // 検証
  const meta = (src: string) =>
    unchecked<ImageAttributes | undefined>(
      tokens.find((token) => token.attrGet("src") === src)?.meta?.[
        "mdmarkImage"
      ],
    );
  expect(meta("m1.mp4")?.opener).toBe(true);
  expect(meta("chart.png")?.opener).toBe(false);
});

// 読み込めない thumbnail の動画・音声に opener を配置しない（異常系）
test("test_read_images_when_opener_unreadable", async () => {
  // 準備
  const markdown = [
    "![読み上げ](voice.mp3){thumbnail}",
    "",
    "![操作](demo.mp4){thumbnail}",
    "",
  ].join("\n");
  // 実行
  const tokens = await imageTokens({ markdown });
  const { html } = renderDoc({ markdown });
  // 検証
  for (const token of tokens) {
    expect(
      unchecked<ImageAttributes | undefined>(token.meta?.["mdmarkImage"])
        ?.opener,
    ).toBe(false);
  }
  const warnings = findTags({ html, needle: 'class="mdmark-syntax-warning"' });
  expect(warnings).toHaveLength(2);
  expect(html.indexOf('class="mdmark-syntax-warning"')).toBeLessThan(
    html.indexOf("voice.mp3"),
  );
  expect(
    plainText(innerHtml({ html, needle: 'class="mdmark-syntax-warning"' })),
  ).toContain("thumbnail");
});

// 表のセル・段落・文の途中の動画を再生のボタンにする（正常系）
test("test_build_image_figures_when_opener", () => {
  // 準備
  const markdown = [
    "| 手順 | 素材 |",
    "| --- | --- |",
    '| 保存 | ![素材 1](m1.mp4 "手順 1") |',
    "",
    "![操作](demo.mp4){modal}",
    "",
    "手順は ![手順](steps.mp4){modal} で確認する。",
    "",
    "![素材 2](m2.mp4){thumbnail poster=m2.png}",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).not.toMatch(/<video\b/);
  const cell = /<td[^>]*>[\s\S]*?m1\.mp4[\s\S]*?<\/td>/.exec(html)?.[0] ?? "";
  expect(cell).toContain('class="mdmark-media-open"');
  expect(
    plainText(innerHtml({ html: cell, needle: "mdmark-media-open-caption" })),
  ).toBe("手順 1");
  const figure = innerHtml({
    html,
    needle: 'class="mdmark-media-inline-figure"',
  });
  expect(figure).toContain('data-media-src="demo.mp4"');
  const sentence = /<p>手順は [\s\S]*?<\/p>/.exec(html)?.[0] ?? "";
  expect(sentence).toContain('data-media-src="steps.mp4"');
  expect(sentence.indexOf("mdmark-media-open")).toBeLessThan(
    sentence.indexOf("で確認する"),
  );
  expect(findTag({ html, needle: 'data-media-src="m2.mp4"' })).toContain(
    "mdmark-media-thumb",
  );
});

// media がオフなら表のセルの動画を画像のままにする（正常系）
test("test_build_image_figures_when_opener_media_off", () => {
  // 準備
  const markdown = ["| 素材 |", "| --- |", "| ![素材 1](m1.mp4) |", ""].join(
    "\n",
  );
  // 実行
  const { html } = renderDoc({ markdown, features: { media: false } });
  // 検証
  expect(html).not.toContain("mdmark-media-open");
  expect(findTag({ html, needle: "<img" })).toContain('src="m1.mp4"');
});

// 属性の無い動画を既定の幅で描き、属性とページの設定を優先する（正常系）
test("test_build_image_figures_when_default_video_width", () => {
  // 準備
  const body = [
    "![a](clip.mp4)",
    "",
    "![b](clip.mp4){width=320}",
    "",
    "![c](voice.mp3)",
    "",
  ].join("\n");
  const config = resolveConfig({ config: { media: { width: "50%" } } });
  // 実行
  const byConfig = renderDocument({ markdown: body, config }).html;
  const byPage = renderDocument({
    markdown: `<!-- page: {"media": {"width": "80%"}} -->\n\n${body}`,
    config,
  }).html;
  // 検証: 設定の既定の幅
  const figures = findTags({ html: byConfig, needle: "<figure" });
  expect(figures[0]).toContain("--mdmark-image-width: 50%");
  expect(figures[1]).toContain("--mdmark-image-width: 320px");
  expect(figures[2]).not.toContain("--mdmark-image-width");
  // 検証: ページの設定を優先する
  const pageFigures = findTags({ html: byPage, needle: "<figure" });
  expect(pageFigures[0]).toContain("--mdmark-image-width: 80%");
  expect(pageFigures[1]).toContain("--mdmark-image-width: 320px");
  expect(pageFigures[2]).not.toContain("--mdmark-image-width");
});

// 高さの上限を読み込む（正常系）
test("test_read_image_attributes_when_max_height", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  // 実行
  const image = readImageAttributes({
    text: "max-height=40%",
    kind: "image",
    position: {
      inline: false,
    },
  });
  const video = readImageAttributes({
    text: "max-height=40% width=320",
    kind: "video",
    position: {
      inline: false,
    },
  });
  // 検証
  expect(image.maxHeight).toBe("40%");
  expect(image.items).toEqual([]);
  expect(video.maxHeight).toBe("40%");
  expect(video.width).toBe("320px");
  expect(video.items).toEqual([]);
});

// 読み込めない値と、音声・表のセル・再生のボタンの max-height を項目にする（異常系）
test("test_read_image_attributes_when_max_height_unreadable", async () => {
  // 準備
  const { readImageAttributes } = await loadImages();
  const labels = (attributes: ImageAttributes) =>
    attributes.items.map((item) => item.label);
  // 実行
  const cases = [
    readImageAttributes({
      text: "max-height=0%",
      kind: "image",
      position: { inline: false },
    }),
    readImageAttributes({
      text: "max-height=101%",
      kind: "image",
      position: { inline: false },
    }),
    readImageAttributes({
      text: "max-height=40dvh",
      kind: "image",
      position: { inline: false },
    }),
    readImageAttributes({
      text: "max-height=40%",
      kind: "audio",
      position: { inline: false },
    }),
    readImageAttributes({
      text: "max-height=40%",
      kind: "image",
      position: {
        inline: false,
        cell: true,
      },
    }),
    readImageAttributes({
      text: "modal max-height=40%",
      kind: "video",
      position: { inline: false },
    }),
  ];
  // 検証
  expect(cases.map((attributes) => attributes.maxHeight)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(cases.map(labels)).toEqual([
    ["max-height=0%"],
    ["max-height=101%"],
    ["max-height=40dvh"],
    ["max-height=40%"],
    ["max-height=40%"],
    ["max-height=40%"],
  ]);
});

// 高さの上限を属性・ページの設定・設定の順に指定し、幅を記載した図に data-fixed-width を付ける（正常系）
test("test_build_image_figures_when_media_max_height", () => {
  // 準備
  const body = [
    "![a](clip.mp4)",
    "",
    "![b](clip.mp4){max-height=40%}",
    "",
    "![c](photo.png)",
    "",
    "![d](photo.png){width=400}",
    "",
    "![e](voice.mp3)",
    "",
  ].join("\n");
  const config = resolveConfig({ config: { media: { "max-height": "60%" } } });
  // 実行
  const byConfig = renderDocument({ markdown: body, config }).html;
  const byPage = renderDocument({
    markdown: `<!-- page: {"media": {"max-height": "100%"}} -->\n\n${body}`,
    config,
  }).html;
  const byDefault = renderDocument({
    markdown: body,
    config: resolveConfig({}),
  }).html;
  // 検証: 設定の高さの上限と属性
  const figures = findTags({ html: byConfig, needle: "<figure" });
  expect(figures[0]).toContain("--mdmark-media-max-height: 60dvh");
  expect(figures[1]).toContain("--mdmark-media-max-height: 40dvh");
  expect(figures[2]).toContain("--mdmark-media-max-height: 60dvh");
  expect(figures[3]).toContain("data-fixed-width");
  expect(figures[3]).toContain("--mdmark-image-width: 400px");
  expect(figures[0]).not.toContain("data-fixed-width");
  expect(figures[4]).not.toContain("--mdmark-media-max-height");
  // 検証: ページの設定を優先する
  const pageFigures = findTags({ html: byPage, needle: "<figure" });
  expect(pageFigures[0]).toContain("--mdmark-media-max-height: 100dvh");
  expect(pageFigures[2]).toContain("--mdmark-media-max-height: 100dvh");
  // 検証: 既定の 80% は配置しない
  const defaultFigures = findTags({ html: byDefault, needle: "<figure" });
  expect(defaultFigures[0]).not.toContain("--mdmark-media-max-height");
  expect(defaultFigures[2]).not.toContain("--mdmark-media-max-height");
});
