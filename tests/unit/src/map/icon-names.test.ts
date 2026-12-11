import { expect, test } from "vitest";

/** アイコンの名前の対応表を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadIconNames = () => import("../../../../src/map/icon-names.ts");

// 対応表と頭の別名で引く（正常系）
test("test_lucide_icon_of", async () => {
  // 準備
  const { lucideIconOf } = await loadIconNames();
  // 実行
  const results = [
    "disk",
    "fa:database",
    "fas:user",
    " FA6-SOLID:Server ",
    "logos:aws-lambda",
    "anchor",
  ].map((name) => lucideIconOf({ name }));
  // 検証
  expect(results).toEqual([
    { icon: "hard-drive", known: true },
    { icon: "database", known: true },
    { icon: "user", known: true },
    { icon: "server", known: true },
    { icon: "zap", known: true },
    { icon: "anchor", known: true },
  ]);
});

// 対応表に無い外部のアイコン集の名前は既定のアイコンにする（異常系）
test("test_lucide_icon_of_when_unknown", async () => {
  // 準備
  const { lucideIconOf } = await loadIconNames();
  const lucideNames = new Set(["anchor"]);
  // 実行
  const external = [
    "fa:no-such-icon",
    "logos:no-such-icon",
    "mdi:queue-unknown",
  ].map((name) => lucideIconOf({ name }));
  const listed = lucideIconOf({ name: "no-such-icon", lucideNames });
  const unlisted = lucideIconOf({ name: "no-such-icon" });
  // 検証
  for (const result of [...external, listed]) {
    expect(result).toEqual({ icon: "box", known: false });
  }
  expect(unlisted).toEqual({ icon: "no-such-icon", known: true });
});
