import { expect, test } from "vitest";
import {
  AXIS_GRID_LINE_BREAKS,
  BLOCK,
  GANTT,
  GANTT_UNREADABLE,
  GIT_GRAPH,
  JOURNEY,
  TIMELINE,
} from "../../helpers/map.ts";

/** 軸と格子の配置の図の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadAxisGrid = () => import("../../../../src/map/axis-grid.ts");

// ガントチャート（正常系）
test("test_parse_axis_grid_when_gantt", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({ kind: "gantt", source: GANTT });
  // 検証
  expect(grid.items).toHaveLength(8);
  expect(grid.sections).toHaveLength(4);
  const byLabel = (label: string) =>
    grid.items.find((item) => item.label === label);
  const req = byLabel("要件を決める");
  const des = byLabel("設計する");
  const imp = byLabel("実装する");
  expect(req?.detail).toMatchObject({
    kind: "gantt",
    start: "2026-11-02",
    end: "2026-11-05",
  });
  expect(des?.detail).toMatchObject({ start: "2026-11-05" });
  expect(imp?.detail).toMatchObject({ start: "2026-11-11", end: "2026-11-18" });
  expect(grid.links.filter((link) => link.kind === "after")).toHaveLength(5);
  expect([...grid.ambiguous]).toEqual(["準備"]);
  const prepare = grid.sections.filter((section) => section.label === "準備");
  expect(prepare.map((section) => section.stateKey)).toEqual(["s1", "s3"]);
  expect(byLabel("手順書を書く")?.key).toBe("手順書を書く");
  expect(grid.title).toBe("リリースの計画");
  expect(grid.problems).toEqual([]);
});

// タイムライン（正常系）
test("test_parse_axis_grid_when_timeline", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({ kind: "timeline", source: TIMELINE });
  // 検証
  const periods = grid.items.filter((item) => item.shape === "period");
  const events = grid.items.filter((item) => item.shape === "event");
  expect(periods).toHaveLength(6);
  expect(events).toHaveLength(9);
  expect(grid.sections).toHaveLength(2);
  const first = periods.find((item) => item.label === "2026-04");
  expect(first?.section).toBeUndefined();
  const may = periods.find((item) => item.label === "2026-05");
  const notice = events.find((item) => item.label === "注意書き");
  expect(notice?.parent).toBe(may?.order);
  expect(grid.title).toBe("mdmark の歩み");
  expect(grid.problems).toEqual([]);
});

// Git グラフ（正常系）
test("test_parse_axis_grid_when_git_graph", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({ kind: "gitGraph", source: GIT_GRAPH });
  // 検証
  expect(grid.branches).toEqual(["main", "develop", "feat"]);
  expect(grid.items).toHaveLength(10);
  const sixth = grid.items.find((item) => item.order === 6);
  expect(sixth).toMatchObject({ label: "", key: "c6" });
  expect(grid.items.find((item) => item.id === "axis")?.shape).toBe(
    "highlight",
  );
  const pick = grid.items.find((item) => item.shape === "cherryPick");
  expect(pick?.detail).toMatchObject({ kind: "gitGraph", source: "map" });
  expect(grid.items.filter((item) => item.shape === "merge")).toHaveLength(2);
  expect(grid.links.filter((link) => link.kind === "merge")).toHaveLength(2);
  expect(JSON.stringify(grid.items)).not.toMatch(/[0-9a-f]{7}-/);
  expect(grid.problems).toEqual([]);
});

// ジャーニー（正常系）
test("test_parse_axis_grid_when_journey", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({ kind: "journey", source: JOURNEY });
  // 検証
  expect(grid.items).toHaveLength(7);
  expect(grid.sections).toHaveLength(3);
  expect(grid.actors).toEqual(["作成者", "AI", "読者"]);
  const trace = grid.items.find((item) => item.label === "図を辿る");
  expect(trace?.detail).toMatchObject({
    kind: "journey",
    score: 4,
    actors: ["読者", "作成者", "AI"],
  });
  expect(grid.problems).toEqual([]);
});

// ブロック図（正常系）
test("test_parse_axis_grid_when_block", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({ kind: "block", source: BLOCK });
  // 検証
  expect(grid.options.columns).toBe(3);
  const page = grid.items.find((item) => item.id === "page");
  expect(page?.detail).toMatchObject({ kind: "block", width: 2 });
  expect(grid.items.filter((item) => item.shape === "space")).toHaveLength(1);
  expect(grid.sections).toHaveLength(1);
  expect(grid.sections[0]).toMatchObject({ label: "core", columns: 2 });
  expect(grid.sections[0]?.members).toHaveLength(2);
  expect(grid.links).toHaveLength(3);
  expect(grid.links.some((link) => link.label === "描く")).toBe(true);
  expect(grid.problems).toEqual([]);
});

// 1 行目の単語（正常系）
test("test_parse_axis_grid_when_first_word", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const block = parseAxisGrid({ kind: "block", source: BLOCK });
  const git = parseAxisGrid({ kind: "gitGraph", source: GIT_GRAPH });
  // 検証
  expect(block).toMatchObject({ kind: "block", firstWord: "block-beta" });
  expect(git).toMatchObject({ kind: "gitGraph", firstWord: "gitGraph" });
});

// 読めない行（異常系）
test("test_parse_axis_grid_when_unreadable", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({ kind: "gantt", source: GANTT_UNREADABLE });
  // 検証
  expect(grid.problems).toHaveLength(1);
  expect(grid.problems[0]).toMatchObject({ kind: "map_invalid" });
  expect(grid.problems[0]?.message).toContain("四日");
  expect(grid.problems[0]?.line).toBe(4);
  expect(grid.items.map((item) => item.label)).toEqual(["要件を決める"]);
});

// 各種のキー（正常系）
test("test_axis_grid_item_of", async () => {
  // 準備
  const { parseAxisGrid, axisGridItemOf } = await loadAxisGrid();
  const gantt = parseAxisGrid({ kind: "gantt", source: GANTT });
  const git = parseAxisGrid({ kind: "gitGraph", source: GIT_GRAPH });
  // 実行
  const kindOf = ({ grid, key }: { grid: typeof gantt; key: string }) =>
    axisGridItemOf({ grid, key }).kind;
  // 検証
  expect(kindOf({ grid: gantt, key: "imp" })).toBe("item");
  expect(kindOf({ grid: gantt, key: "手順書を書く" })).toBe("item");
  expect(kindOf({ grid: gantt, key: "公開" })).toBe("section");
  expect(kindOf({ grid: gantt, key: "準備" })).toBe("ambiguous");
  expect(kindOf({ grid: gantt, key: "幽霊" })).toBe("missing");
  expect(kindOf({ grid: git, key: "c6" })).toBe("item");
  expect(kindOf({ grid: git, key: "README を書く" })).toBe("item");
  expect(kindOf({ grid: git, key: "feat" })).toBe("branch");
});

// mermaid の公式の記法の例のガントチャートのタスクを読み取る（正常系）
test("test_parse_axis_grid_when_mermaid_gantt", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  const dates = [
    "gantt",
    "  dateFormat YYYY-MM-DD",
    "  section A",
    "  a1 task :a1, 2014-01-01, 30d",
    "  another task :24d",
    "  Completed task :crit, done, 2014-01-06,24h",
    "  Future task :crit, 5d",
    "  b task :b, 2014-02-01, 2d",
    "  cherry :active, c, after b a1, 1d",
    "  apple :ap, 2017-07-20, 1w",
    "  Add to mermaid :until ap",
  ].join("\n");
  const times = [
    "gantt",
    "  dateFormat HH:mm",
    "  Initial milestone : milestone, m1, 17:49, 2m",
    "  Task A : 10m",
  ].join("\n");
  const numbers = [
    "gantt",
    "  dateFormat X",
    "  section S",
    "  71 : 0, 71",
  ].join("\n");
  // 実行
  const grid = parseAxisGrid({ kind: "gantt", source: dates });
  const timeGrid = parseAxisGrid({ kind: "gantt", source: times });
  const numberGrid = parseAxisGrid({ kind: "gantt", source: numbers });
  const item = (label: string) =>
    grid.items.find((one) => one.label === label)?.detail;
  // 検証
  expect(grid.problems).toEqual([]);
  expect(timeGrid.problems).toEqual([]);
  expect(numberGrid.problems).toEqual([]);
  expect(item("another task")).toMatchObject({ start: "2014-01-31" });
  expect(item("Completed task")).toMatchObject({ tags: ["crit", "done"] });
  expect(item("cherry")).toMatchObject({ start: "2014-02-03" });
  expect(item("apple")).toMatchObject({
    start: "2017-07-20",
    end: "2017-07-27",
  });
  expect(timeGrid.items.find((one) => one.id === "m1")?.shape).toBe(
    "milestone",
  );
  expect(numberGrid.items).toHaveLength(1);
});

// 最初のブランチの名前と block の形状・ブロックの矢印を読み取る（正常系）
test("test_parse_axis_grid_when_mermaid_git_and_block", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  const git = [
    "gitGraph",
    "  commit",
    "  branch MetroLine2",
    "  commit",
    "  checkout MetroLine1",
    "  merge MetroLine2",
  ].join("\n");
  const block = [
    "block",
    "  columns 3",
    '  id1(["text"])',
    '  blockArrowId<["Label"]>(right)',
    "  space:2",
    "  A B C",
    "  classDef blue fill:#6e6ce6",
    "  class A blue",
  ].join("\n");
  // 実行
  const gitGrid = parseAxisGrid({
    kind: "gitGraph",
    source: git,
    mainBranchName: "MetroLine1",
  });
  const blockGrid = parseAxisGrid({ kind: "block", source: block });
  // 検証
  expect(gitGrid.problems).toEqual([]);
  expect(gitGrid.branches).toEqual(["MetroLine1", "MetroLine2"]);
  expect(gitGrid.links.filter((link) => link.kind === "merge")).toHaveLength(1);
  expect(blockGrid.problems).toEqual([]);
  expect(blockGrid.items.find((one) => one.id === "id1")?.shape).toBe(
    "stadium",
  );
  expect(blockGrid.items.find((one) => one.id === "blockArrowId")?.shape).toBe(
    "arrow-right",
  );
  expect(blockGrid.styles.nodes["A"]?.fill).toBe("#6e6ce6");
});

// 範囲の中の Git グラフも %%{init} の mainBranchName を読み取る（正常系）
test("test_parse_axis_grid_when_main_branch_in_range", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  const source = [
    '%%{init: {"gitGraph": {"mainBranchName": "MetroLine1"}}}%%',
    "gitGraph",
    "  commit",
    "  branch MetroLine2",
    "  commit",
    "  checkout MetroLine1",
    "  merge MetroLine2",
  ].join("\n");
  // 実行
  const grid = parseAxisGrid({ kind: "gitGraph", source });
  // 検証
  expect(grid.problems).toEqual([]);
  expect(grid.branches).toEqual(["MetroLine1", "MetroLine2"]);
});

// 5 種類の改行と空白の分け方（正常系）
test("test_parse_axis_grid_when_line_breaks", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  const parse = (kind: keyof typeof AXIS_GRID_LINE_BREAKS) =>
    parseAxisGrid({ kind, source: AXIS_GRID_LINE_BREAKS[kind] });
  // 実行
  const gantt = parse("gantt");
  const timeline = parse("timeline");
  const git = parse("gitGraph");
  const journey = parse("journey");
  const block = parse("block");
  // 検証: 改行にする文字
  expect(timeline.items.map((item) => item.label)).toEqual([
    "期間の一\n期間の二",
    "出来事の一\n出来事の二",
  ]);
  expect(journey.items[0]?.label).toBe("仕事の一\n仕事の二");
  expect(git.items[1]?.label).toBe("文の一\n文の二");
  expect(block.items[0]?.label).toBe("箱の一\n箱の二");
  expect(block.links[0]?.label).toBe("線の一\n線の二");
  // 検証: 空白にする文字
  for (const grid of [gantt, timeline, journey]) {
    expect(grid.title).toBe("図の一 図の二");
    expect(grid.sections[0]).toMatchObject({
      label: "節の一 節の二",
      key: "節の一<br>節の二",
      stateKey: "節の一<br>節の二",
    });
    expect(grid.items[0]?.section).toBe("節の一<br>節の二");
  }
  expect(gantt.items[0]?.label).toBe("作業の一 作業の二");
  expect(git.items[0]?.detail).toMatchObject({ tag: "札の一 札の二" });
  // 検証: 記載した文字のまま残す値
  expect([gantt, timeline, journey].map((grid) => grid.items[0]?.key)).toEqual([
    "作業の一<br>作業の二",
    "期間の一<br>期間の二",
    "仕事の一<br>仕事の二",
  ]);
  expect(git.items.map((item) => [item.key, item.stateKey])).toEqual([
    ["印の一<br>印の二", "印の一<br>印の二"],
    ["文の一<br>文の二", "文の一<br>文の二"],
  ]);
  expect(git.branches).toEqual(["main", "枝の一<br>枝の二"]);
  expect(journey.actors).toEqual(["人の一<br>人の二"]);
  for (const grid of [gantt, timeline, git, journey, block])
    expect(grid.problems).toEqual([]);
});

// 改行を含むキー（正常系）
test("test_axis_grid_item_of_when_line_breaks", async () => {
  // 準備
  const { parseAxisGrid, axisGridItemOf } = await loadAxisGrid();
  const grid = parseAxisGrid({
    kind: "timeline",
    source: AXIS_GRID_LINE_BREAKS.timeline,
  });
  // 実行
  const item = axisGridItemOf({ grid, key: "期間の一<br>期間の二" });
  const section = axisGridItemOf({ grid, key: "節の一<br>節の二" });
  // 検証
  expect(item).toEqual({ kind: "item", item: grid.items[0] });
  expect(section).toEqual({ kind: "section", section: grid.sections[0] });
});

// ID・メッセージ・cherry-pick・無し（正常系）
test("test_git_caption_of", async () => {
  // 準備
  const { parseAxisGrid, gitCaptionOf } = await loadAxisGrid();
  const grid = parseAxisGrid({
    kind: "gitGraph",
    source: [
      "gitGraph",
      "  commit",
      '  commit msg: "説明"',
      "  branch dev",
      '  commit id: "印の一<br>印の二"',
      "  checkout main",
      '  cherry-pick id: "印の一<br>印の二"',
    ].join("\n"),
  });
  // 実行
  const captions = grid.items.map(gitCaptionOf);
  // 検証
  expect(captions).toEqual(["", "説明", "印の一\n印の二", "← 印の一\n印の二"]);
});

// 引用符で囲んだブランチ名と属性（正常系）
test("test_parse_axis_grid_when_quoted_branch", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  const source = [
    "gitGraph",
    "  commit id: 'c 1' tag: 'v 1'",
    '  branch "機能 A" order: 2',
    "  commit",
    "  checkout main",
    "  checkout '機能 A'",
    '  commit msg: "it\'s"',
    "  checkout main",
    "  merge \"機能 A\" tag: 'v2'",
    '  branch "dev"',
    "  checkout dev",
  ].join("\n");
  // 実行
  const grid = parseAxisGrid({ kind: "gitGraph", source });
  // 検証
  expect(grid.problems).toEqual([]);
  expect(grid.branches).toEqual(["main", "機能 A", "dev"]);
  const [first, , quoted, merged] = grid.items;
  expect(first?.id).toBe("c 1");
  expect(first?.detail).toMatchObject({ tag: "v 1" });
  expect(quoted?.label).toBe("it's");
  expect(quoted?.detail).toMatchObject({ branch: "機能 A" });
  expect(merged?.detail).toMatchObject({ branch: "main", tag: "v2" });
  expect(grid.links.find((link) => link.kind === "merge")).toMatchObject({
    from: quoted?.stateKey,
    to: merged?.stateKey,
  });
});

// 閉じる引用符の無い行（異常系）
test("test_parse_axis_grid_when_unclosed_quote", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({
    kind: "gitGraph",
    source: "gitGraph\n  commit\n  branch \"機能 A\n  commit tag: 'v1\n",
  });
  // 検証
  expect(grid.problems.map(({ kind }) => kind)).toEqual([
    "map_invalid",
    "map_invalid",
  ]);
  expect(grid.branches).toEqual(["main"]);
  expect(grid.items).toHaveLength(1);
});

// ブロック図の矢じりの無い線（正常系）
test("test_parse_axis_grid_when_headless_block_link", async () => {
  // 準備
  const { parseAxisGrid } = await loadAxisGrid();
  // 実行
  const grid = parseAxisGrid({
    kind: "block",
    source:
      'block-beta\n  columns 4\n  a b c d\n  a --- b\n  b --> c\n  c -- "線" --> d\n  d -- "文" --- a\n',
  });
  // 検証
  expect(grid.problems).toEqual([]);
  expect(grid.links.map(({ head, label }) => ({ head, label }))).toEqual([
    { head: false, label: undefined },
    { head: true, label: undefined },
    { head: true, label: "線" },
    { head: false, label: "文" },
  ]);
});

// ブランチの commit と、commit の無いブランチ（正常系）
test("test_git_branch_commits", async () => {
  // 準備
  const { gitBranchCommits, parseAxisGrid } = await loadAxisGrid();
  const grid = parseAxisGrid({
    kind: "gitGraph",
    source: [
      "gitGraph",
      '  commit id: "a"',
      "  branch feat",
      '  commit id: "b"',
      "  checkout main",
      '  commit id: "c"',
      "  branch empty",
    ].join("\n"),
  });
  // 実行
  const commits = (branch: string) =>
    gitBranchCommits({ grid, branch }).map((item) => item.id);
  // 検証
  expect(commits("main")).toEqual(["a", "c"]);
  expect(commits("feat")).toEqual(["b"]);
  expect(grid.branches).toContain("empty");
  expect(commits("empty")).toEqual([]);
});
