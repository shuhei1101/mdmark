import { DIAGRAM_MARGIN } from "../diagram/geometry.ts";
import {
  type AxisGrid,
  type AxisGridItem,
  type AxisGridLink,
  type AxisGridSection,
  type AxisGridSelection,
  type AxisGridShape,
  dateText,
  gitBranchCommits,
  gitCaptionOf,
  isWeekend,
} from "./axis-grid.ts";
import {
  BLOCK_LABEL,
  type BlockCellPlace,
  type BlockColumnSizes,
  type BlockDrawnWire,
  type BlockGridShape,
  type BlockGridTracks,
  type BlockLabelWire,
  type BlockTrack,
  blockColumnSizes,
  labelRect,
  placeBlockLabels,
  placeInnerLabels,
} from "./block-labels.ts";
import {
  estimateTextWidth,
  LABEL_METRICS,
  type MeasureText,
  type Rect,
  wrappedLineCount,
} from "./layout.ts";
import { MINDMAP_BRANCH_COLORS } from "./mindmap-layout.ts";

/** 軸と格子の配置の寸法（px）。タスク名の列の幅・記載順の軸の 1 歩・1 日の幅・行の高さ・格子のセルの幅・行の間・外周の余白・項目の間・ボタンの下に配置する見出しの 1 行の高さ（CSS の `.map-axis-frame-head.is-below` の `line-height`） */
export const AXIS_GRID_LAYOUT = {
  nameColumn: 200,
  step: 104,
  day: 28,
  row: 32,
  cellWidth: 156,
  rowGap: 36,
  margin: DIAGRAM_MARGIN,
  gap: 16,
  titleLine: 18,
} as const;

/** 項目 1 つの位置と描き方 */
export type AxisGridPlacement = {
  /** 項目の `stateKey`（閉じた section は section の `stateKey`） */
  stateKey: string;
  shape: AxisGridShape | "collapsed";
  x: number;
  y: number;
  width: number;
  height: number;
  /** section・ブランチの色の名前 */
  color: string | undefined;
  /** 閉じた section・入れ子のブロックの中の項目の数 */
  count: number | undefined;
  /** 項目の文字の、配置に使用した行の数（1 以上。commit は下の文字、ジャーニーのタスクはタスク名） */
  lines: number;
};

/** 軸の目盛り 1 つ（ガントチャートの日付・ジャーニーの点数） */
export type AxisGridTick = {
  /** ガントチャートは `YYYY-MM-DD`、ジャーニーは点数 */
  value: string;
  x: number;
  y: number;
  /** ガントチャートで土日を数えないときの土日 */
  weekend: boolean;
};

/** section の見出しの行・枠と入れ子のブロックの枠 */
export type AxisGridFrame = {
  /** section の `stateKey` */
  key: string;
  label: string;
  /** ガントチャートの行・タイムラインの枠・ジャーニーの帯・ブロック図の入れ子 */
  kind: "row" | "box" | "band" | "block";
  x: number;
  y: number;
  width: number;
  height: number;
  color: string | undefined;
  collapsed: boolean;
  /** ボタンの下に配置する見出しの行の数（0 はボタンの右に 1 行で配置する） */
  titleLines: 0 | 1 | 2;
};

/** Git グラフのブランチの線と、ジャーニーの人のタスクをつなぐ線 */
export type AxisGridLane = {
  kind: "branch" | "actor";
  /** ブランチ名か人の名前 */
  key: string;
  /** ブランチの線の y 座標（人の線は 0） */
  y: number;
  d: string;
  color: string | undefined;
  /** 線の上の項目の `stateKey` */
  members: string[];
};

/** つながりの線 */
export type AxisGridWire = {
  from: string;
  to: string;
  /** つながりの種類。期間から出来事への線は `stem`、ジャーニーの隣のタスクの線は `step` */
  kind: AxisGridLink["kind"] | "stem" | "step";
  d: string;
  color: string | undefined;
  /** ブロック図の線のラベル。文字は `<br>` と折り返した位置に改行を持ち、座標は描く位置の中心 */
  label: { text: string; x: number; y: number } | undefined;
  /** 終点に矢じりを描くか */
  head: boolean;
};

/** `layoutAxisGrid` の戻り値 */
export type AxisGridLayout = {
  items: AxisGridPlacement[];
  ticks: AxisGridTick[];
  frames: AxisGridFrame[];
  lanes: AxisGridLane[];
  links: AxisGridWire[];
  /** ガントチャートの今日の線の x 座標 */
  today: number | undefined;
  /** ガントチャートのタスク名の列・ジャーニーのタスク名の行の上端 */
  baseline: number;
  width: number;
  height: number;
};

/** `layoutAxisGrid` の引数 */
type LayoutOptions = {
  grid: AxisGrid;
  entered: string | undefined;
  collapsed: ReadonlySet<string>;
  today: string;
  selected: AxisGridSelection | undefined;
  /** 描いて測った、ボタンの下に配置する見出しの、section の `stateKey` ごとの行の数 */
  titleLines?: Readonly<Record<string, 1 | 2>> | undefined;
  /** 描いて測った、項目の `stateKey` ごとの文字の行の数（無い項目は見積もる） */
  itemLines?: Readonly<Record<string, number>> | undefined;
  /** ブロック図の線のラベルの、左右の余白を除いた 1 行の幅を測る関数（省くと、文字の幅の見積もりで決める） */
  measureLabel?: MeasureText | undefined;
  /** 描いて測った、中へ入った図の上端のパンくずの右端と下端（px。パンくずが無い図は `undefined`） */
  trail?: { right: number; bottom: number } | undefined;
  /** Git グラフのブランチ名ごとの、補足の `layout` の `color` の色の名前（無いブランチは順で割り当てる） */
  branchColors?: Readonly<Record<string, string>> | undefined;
};

const {
  nameColumn,
  step,
  day,
  row,
  cellWidth,
  rowGap,
  margin,
  gap,
  titleLine,
} = AXIS_GRID_LAYOUT;

/** 1 日のミリ秒 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Git グラフの commit の丸の大きさ */
const DOT = (row * 3) / 4;

/** 項目の名前の 1 行の高さと、期間・ブロックと出来事の、行の外の上下の余白と枠線の和 */
const NAME_LINE = 17;
const NAME_PAD = 8;
const EVENT_PAD = 14;

/** 項目の幅のうち、名前の文字の外の幅（左右の余白 8px と枠線 3px） */
const NAME_INSET = 11;

/** commit の下の文字の、幅・文字の大きさ・1 行の高さ（CSS の `.map-axis-caption`） */
const CAPTION = { width: 88, size: 11, line: 15 } as const;

/** ジャーニーのタスク名の、幅・文字の大きさ・1 行の高さ（CSS の `.map-axis-task`） */
const TASK = { width: step, size: 12, line: 16 } as const;

/** 文字の行の数（`size` は文字の大きさ、`drawn` は描いて測った行の数） */
const lineCount = ({
  text,
  width,
  size = LABEL_METRICS.nameSize,
  drawn,
}: {
  text: string;
  width: number;
  size?: number;
  drawn: number | undefined;
}): number =>
  wrappedLineCount({
    text,
    width,
    drawn,
    measure: (line) =>
      (estimateTextWidth(line) * size) / LABEL_METRICS.nameSize,
  });

/** 項目の枠の中の名前の行の数 */
const nameLineCount = ({
  item,
  width,
  itemLines,
}: {
  item: AxisGridItem;
  /** 項目の枠の幅 */
  width: number;
  itemLines: LayoutOptions["itemLines"];
}): number =>
  lineCount({
    text: item.label,
    width: width - NAME_INSET,
    drawn: itemLines?.[item.stateKey],
  });

/** 名前の行が全て入る高さ */
const nameHeight = ({ lines, pad }: { lines: number; pad: number }): number =>
  NAME_LINE * lines + pad;

/** 空の配置 */
const emptyLayout = (): AxisGridLayout => ({
  items: [],
  ticks: [],
  frames: [],
  lanes: [],
  links: [],
  today: undefined,
  baseline: margin,
  width: margin * 2,
  height: margin * 2,
});

/** section の記載順の色の名前 */
const sectionColor = (section: AxisGridSection | undefined): string =>
  section === undefined
    ? "gray"
    : (MINDMAP_BRANCH_COLORS[
        (section.order - 1) % MINDMAP_BRANCH_COLORS.length
      ] ?? "blue");

/** ボタンの下に配置する見出しの行の数（無ければ 0） */
const titleLinesOf = ({
  options,
  section,
}: {
  options: LayoutOptions;
  section: AxisGridSection;
}): 0 | 1 | 2 => options.titleLines?.[section.stateKey] ?? 0;

/** 同じ高さに並ぶ見出しのうち、最も行の多い見出しの、ボタンの下の高さ */
const titleGrowth = ({
  options,
  sections,
}: {
  options: LayoutOptions;
  sections: ReadonlyArray<AxisGridSection | undefined>;
}): number =>
  Math.max(
    0,
    ...sections.map((section) =>
      section === undefined ? 0 : titleLinesOf({ options, section }),
    ),
  ) * titleLine;

/** 項目を記載順に、属する section ごとのまとまりに分ける（section を持たない項目は 1 つずつのまとまり） */
const groupsOf = ({
  grid,
  items,
}: {
  grid: AxisGrid;
  items: AxisGridItem[];
}): Array<{ section: AxisGridSection | undefined; items: AxisGridItem[] }> => {
  const groups: Array<{
    section: AxisGridSection | undefined;
    items: AxisGridItem[];
  }> = [];
  for (const item of items) {
    const section = grid.sections.find(
      (entry) => entry.stateKey === item.section,
    );
    const last = groups.at(-1);
    if (section !== undefined && last?.section === section)
      last.items.push(item);
    else groups.push({ section, items: [item] });
  }
  return groups;
};

/** 中へ入ったときはその section の項目だけ、ほかは全ての項目 */
const visibleItems = ({ entered, grid }: LayoutOptions): AxisGridItem[] =>
  entered === undefined
    ? grid.items
    : grid.items.filter((item) => item.section === entered);

/** 閉じた section として描くなら、その section（中へ入った section は閉じない） */
const closedSection = ({
  options,
  section,
}: {
  options: LayoutOptions;
  section: AxisGridSection | undefined;
}): AxisGridSection | undefined =>
  section !== undefined &&
  section.stateKey !== options.entered &&
  options.collapsed.has(section.stateKey)
    ? section
    : undefined;

/** 閉じた section・入れ子のブロックの項目 */
const collapsedItem = ({
  section,
  box,
  color,
}: {
  section: AxisGridSection;
  box: { x: number; y: number; width: number; height: number };
  color: string | undefined;
}): AxisGridPlacement => ({
  stateKey: section.stateKey,
  shape: "collapsed",
  ...box,
  color,
  count: section.members.length,
  lines: 1,
});

/* ---------- ガントチャート ---------- */

/** タスクの開始日と終了日（終了日は含まない） */
const spanOf = (item: AxisGridItem): { start: Date; end: Date } => {
  const detail =
    item.detail.kind === "gantt"
      ? item.detail
      : { start: "1970-01-01", end: "1970-01-01" };
  return {
    start: new Date(`${detail.start}T00:00:00Z`),
    end: new Date(`${detail.end}T00:00:00Z`),
  };
};

/** ガントチャートの日付の軸 */
type GanttAxis = { from: Date; days: number; xOf: (date: Date) => number };

/** 対象のタスクの最初の開始日から最後の終了日の前日までの日付の軸 */
const ganttAxis = (items: AxisGridItem[]): GanttAxis => {
  const spans = items.map(spanOf);
  const from = new Date(Math.min(...spans.map((span) => span.start.getTime())));
  const last = Math.max(
    from.getTime(),
    Math.max(...spans.map((span) => span.end.getTime())) - DAY_MS,
  );
  const days =
    items.length === 0 ? 0 : Math.round((last - from.getTime()) / DAY_MS) + 1;
  return {
    from,
    days,
    xOf: (date) =>
      margin +
      nameColumn +
      Math.round((date.getTime() - from.getTime()) / DAY_MS) * day,
  };
};

/** タスク 1 つの棒（`milestone` はひし形） */
const ganttBar = ({
  axis,
  item,
  place,
}: {
  axis: GanttAxis;
  item: AxisGridItem;
  place: { top: number; color: string };
}): AxisGridPlacement => {
  const span = spanOf(item);
  const x = axis.xOf(span.start);
  const milestone = item.shape === "milestone";
  const height = milestone ? row / 2 : (row * 5) / 8;
  return {
    stateKey: item.stateKey,
    shape: item.shape,
    x: milestone ? x - row / 4 : x,
    y: place.top + (row - height) / 2,
    width: milestone ? row / 2 : Math.max(axis.xOf(span.end) - x, 2),
    height,
    color: place.color,
    count: undefined,
    lines: 1,
  };
};

/** ガントチャートのまとまり 1 つ（section は見出しの行と枠）を配置し、次の行の上端を返却する */
const placeGanttGroup = ({
  context,
  group,
  top,
}: {
  context: { options: LayoutOptions; layout: AxisGridLayout; axis: GanttAxis };
  group: { section: AxisGridSection | undefined; items: AxisGridItem[] };
  top: number;
}): number => {
  const { options, layout, axis } = context;
  const color = sectionColor(group.section);
  let y = group.section === undefined ? top : top + row;
  const closed = closedSection({ options, section: group.section });
  if (closed) {
    const spans = group.items.map(spanOf);
    const start = axis.xOf(
      new Date(Math.min(...spans.map((s) => s.start.getTime()))),
    );
    const end = axis.xOf(
      new Date(Math.max(...spans.map((s) => s.end.getTime()))),
    );
    layout.items.push(
      collapsedItem({
        section: closed,
        box: {
          x: start,
          y: top + row / 8,
          width: Math.max(end - start, 2),
          height: (row * 3) / 4,
        },
        color,
      }),
    );
    y = top + row;
  } else {
    for (const item of group.items) {
      layout.items.push(ganttBar({ axis, item, place: { top: y, color } }));
      y += row;
    }
  }
  if (group.section)
    layout.frames.push({
      key: group.section.stateKey,
      label: group.section.label,
      kind: "row",
      x: margin,
      y: top,
      width: nameColumn + axis.days * day,
      height: y - top,
      color,
      collapsed: closed !== undefined,
      titleLines: 0,
    });
  return y;
};

/** 選んだタスクと `after` でつながる前と後ろのタスクへの矢じりの線 */
const ganttAfterWires = ({
  options,
  layout,
}: {
  options: LayoutOptions;
  layout: AxisGridLayout;
}): AxisGridWire[] => {
  const selected = options.selected;
  if (selected?.kind !== "item") return [];
  const placed = (key: string) =>
    layout.items.find(
      (item) => item.stateKey === key && item.shape !== "collapsed",
    );
  return options.grid.links.flatMap((link) => {
    if (
      link.kind !== "after" ||
      (link.from !== selected.key && link.to !== selected.key)
    )
      return [];
    const a = placed(link.from);
    const b = placed(link.to);
    if (!a || !b) return [];
    const x1 = a.x + a.width;
    const y1 = a.y + a.height / 2;
    const y2 = b.y + b.height / 2;
    return [
      {
        from: link.from,
        to: link.to,
        kind: "after",
        d: `M${String(x1)} ${String(y1)} H${String(x1 + 8)} V${String(y2)} H${String(b.x - 2)}`,
        color: undefined,
        label: undefined,
        head: link.head,
      },
    ];
  });
};

/** ガントチャート: 上に日付の軸、左にタスク名の列を置き、タスクを記載順に 1 行ずつ開始日から終了日までの棒にする */
const layoutGantt = ({
  grid,
  today: todayOption,
  entered,
  collapsed,
  selected,
}: LayoutOptions): AxisGridLayout => {
  const layout = emptyLayout();
  const items = visibleItems({
    grid,
    today: todayOption,
    entered,
    collapsed,
    selected,
  });
  const axis = ganttAxis(items);
  for (let index = 0; index < axis.days; index += 1) {
    const date = new Date(axis.from.getTime() + index * DAY_MS);
    layout.ticks.push({
      value: dateText(date),
      x: axis.xOf(date) + day / 2,
      y: margin + row / 2,
      weekend: grid.options.excludesWeekends && isWeekend(date),
    });
  }
  let y = margin + row;
  layout.baseline = y;
  for (const group of groupsOf({ grid, items }))
    y = placeGanttGroup({
      context: {
        options: { grid, today: todayOption, entered, collapsed, selected },
        layout,
        axis,
      },
      group,
      top: y,
    });
  const today = layout.ticks.find((tick) => tick.value === todayOption);
  layout.today = grid.options.todayMarker ? today?.x : undefined;
  layout.links = ganttAfterWires({
    options: { grid, today: todayOption, entered, collapsed, selected },
    layout,
  });
  layout.width = margin * 2 + nameColumn + axis.days * day;
  layout.height = y + margin + row / 2;
  return layout;
};

/* ---------- タイムライン ---------- */

/** タイムラインの期間 1 つと、その下の出来事を配置し、出来事の下端を返却する */
const placePeriod = ({
  context,
  period,
  place,
}: {
  context: {
    grid: AxisGrid;
    layout: AxisGridLayout;
    itemLines: LayoutOptions["itemLines"];
  };
  period: AxisGridItem;
  place: { x: number; top: number; color: string; height: number };
}): number => {
  const { grid, layout, itemLines } = context;
  const { top } = place;
  const width = step - gap;
  layout.items.push({
    stateKey: period.stateKey,
    shape: "period",
    x: place.x,
    y: top,
    width,
    height: place.height,
    color: place.color,
    count: undefined,
    lines: nameLineCount({ item: period, width, itemLines }),
  });
  let y = top + place.height + gap;
  for (const event of grid.items.filter(
    (item) => item.parent === period.order,
  )) {
    const lines = nameLineCount({ item: event, width, itemLines });
    const height = Math.max(row * 1.5, nameHeight({ lines, pad: EVENT_PAD }));
    layout.items.push({
      stateKey: event.stateKey,
      shape: "event",
      x: place.x,
      y,
      width,
      height,
      color: place.color,
      count: undefined,
      lines,
    });
    const cx = place.x + width / 2;
    layout.links.push({
      from: period.stateKey,
      to: event.stateKey,
      kind: "stem",
      d: `M${String(cx)} ${String(top + place.height)} V${String(y)}`,
      color: place.color,
      label: undefined,
      head: false,
    });
    y += height + gap / 2;
  }
  return y;
};

/** タイムライン: 期間を記載順に `step` ごとに右へ並べ、出来事を期間の下に縦に並べる */
const layoutTimeline = ({
  grid,
  entered,
  collapsed,
  today,
  selected,
  titleLines,
  itemLines,
}: LayoutOptions): AxisGridLayout => {
  const layout = emptyLayout();
  const options = {
    grid,
    entered,
    collapsed,
    today,
    selected,
    titleLines,
    itemLines,
  };
  const periods = visibleItems(options).filter(
    (item) => item.shape === "period",
  );
  const groups = groupsOf({ grid, items: periods });
  const top =
    margin +
    row +
    titleGrowth({ options, sections: groups.map(({ section }) => section) });
  // 期間の行の高さは、最も行の多い期間に合わせる
  const height = Math.max(
    row,
    ...periods.map((period) =>
      nameHeight({
        lines: nameLineCount({ item: period, width: step - gap, itemLines }),
        pad: NAME_PAD,
      }),
    ),
  );
  let x = margin;
  let bottom = top + height;
  for (const group of groups) {
    const left = x;
    const color = sectionColor(group.section);
    const closed = closedSection({ options, section: group.section });
    if (closed) {
      layout.items.push(
        collapsedItem({
          section: closed,
          box: { x, y: top, width: step - gap, height: row * 1.5 },
          color,
        }),
      );
      x += step;
    } else {
      for (const period of group.items) {
        bottom = Math.max(
          bottom,
          placePeriod({
            context: { grid, layout, itemLines },
            period,
            place: { x, top, color, height },
          }),
        );
        x += step;
      }
    }
    if (group.section)
      layout.frames.push({
        key: group.section.stateKey,
        label: group.section.label,
        kind: "box",
        x: left - gap / 4,
        y: margin,
        width: x - left - gap / 2,
        height: 0,
        color,
        collapsed: closed !== undefined,
        titleLines: titleLinesOf({ options, section: group.section }),
      });
  }
  for (const frame of layout.frames) frame.height = bottom - margin;
  layout.baseline = top + row / 2;
  layout.width = x - gap + margin;
  layout.height = bottom + margin;
  return layout;
};

/* ---------- Git グラフ ---------- */

/** Git グラフの commit のブランチ名 */
const branchOf = (item: AxisGridItem): string =>
  item.detail.kind === "gitGraph" ? item.detail.branch : "main";

/** Git グラフと、描いて測った commit の下の文字の行の数 */
type GitContext = { grid: AxisGrid; itemLines: LayoutOptions["itemLines"] };

/** commit の下の文字の行の数 */
const captionLines = ({
  item,
  itemLines,
}: {
  item: AxisGridItem;
  itemLines: LayoutOptions["itemLines"];
}): number =>
  lineCount({
    text: gitCaptionOf(item),
    ...CAPTION,
    drawn: itemLines?.[item.stateKey],
  });

/** ブランチの commit の下の文字の、2 行目からの高さ（最も行の多い commit に合わせる） */
const captionGrowth = ({
  git,
  branch,
}: {
  git: GitContext;
  branch: string;
}): number => {
  const lines = git.grid.items
    .filter((item) => branchOf(item) === branch)
    .map((item) => captionLines({ item, itemLines: git.itemLines }));
  return (Math.max(1, ...lines) - 1) * CAPTION.line;
};

/** ブランチの線の y 座標（上のブランチの commit の下の文字の分だけ下げる） */
const laneY = ({ git, branch }: { git: GitContext; branch: string }): number =>
  git.grid.branches
    .slice(0, Math.max(git.grid.branches.indexOf(branch), 0))
    .reduce(
      (...[y, above]) => y + row * 2 + captionGrowth({ git, branch: above }),
      margin + row,
    );

/** commit の中心の x 座標 */
const commitX = (item: AxisGridItem): number =>
  margin + step + (item.order - 1) * step + step / 2;

/** ブランチの線（分かれる線は元の commit の右から出し、次の commit との中間で曲げる） */
const branchLane = ({
  git,
  branch,
  color,
}: {
  git: GitContext;
  branch: string;
  color: string | undefined;
}): AxisGridLane | undefined => {
  const { grid } = git;
  const commits = gitBranchCommits({ grid, branch });
  const first = commits[0];
  const last = commits.at(-1);
  if (!first || !last) return undefined;
  const y = laneY({ git, branch });
  const fork = grid.links.find(
    (link) => link.kind === "parent" && link.to === first.stateKey,
  );
  const parent = grid.items.find(
    (item) => item.stateKey === fork?.from && branchOf(item) !== branch,
  );
  let d = `M${String(commitX(first))} ${String(y)} H${String(commitX(last))}`;
  if (parent) {
    const px = commitX(parent);
    const py = laneY({ git, branch: branchOf(parent) });
    const mid = px + step / 2;
    const bend = Math.sign(y - py) * (row / 2);
    d = `M${String(px + DOT / 2)} ${String(py)} H${String(mid - row / 2)} Q${String(mid)} ${String(py)} ${String(mid)} ${String(py + bend)} V${String(y - bend)} Q${String(mid)} ${String(y)} ${String(mid + row / 2)} ${String(y)} H${String(commitX(last))}`;
  }
  return {
    kind: "branch",
    key: branch,
    y,
    d,
    color,
    members: commits.map((item) => item.stateKey),
  };
};

/** merge と cherry-pick の、取り込む commit からの曲線 */
const gitWires = ({
  git,
  colors,
}: {
  git: GitContext;
  colors: Map<string, string | undefined>;
}): AxisGridWire[] =>
  git.grid.links.flatMap((link) => {
    const { grid } = git;
    if (link.kind !== "merge" && link.kind !== "cherryPick") return [];
    const from = grid.items.find((item) => item.stateKey === link.from);
    const to = grid.items.find((item) => item.stateKey === link.to);
    if (!from || !to) return [];
    const x1 = commitX(from);
    const y1 = laneY({ git, branch: branchOf(from) });
    const x2 = commitX(to);
    const y2 = laneY({ git, branch: branchOf(to) });
    return [
      {
        from: link.from,
        to: link.to,
        kind: link.kind,
        d: `M${String(x1)} ${String(y1)} C${String(x2 - step / 2)} ${String(y1)} ${String(x2)} ${String(y2)} ${String(x2)} ${String(y2)}`,
        color: colors.get(branchOf(from)),
        label: undefined,
        head: link.head,
      },
    ];
  });

/** Git グラフ: ブランチを作った順に上から並べ、commit を記載順に `step` ごとに右へ並べる */
const layoutGitGraph = ({
  grid,
  branchColors,
  itemLines,
}: LayoutOptions): AxisGridLayout => {
  const layout = emptyLayout();
  const git = { grid, itemLines };
  grid.branches.forEach((...[branch, index]) => {
    const lane = branchLane({
      git,
      branch,
      color:
        branchColors?.[branch] ??
        MINDMAP_BRANCH_COLORS[index % MINDMAP_BRANCH_COLORS.length],
    });
    if (lane) layout.lanes.push(lane);
  });
  const colors = new Map(layout.lanes.map((lane) => [lane.key, lane.color]));
  for (const item of grid.items) {
    const y = laneY({ git, branch: branchOf(item) });
    layout.items.push({
      stateKey: item.stateKey,
      shape: item.shape,
      x: commitX(item) - DOT / 2,
      y: y - DOT / 2,
      width: DOT,
      height: DOT,
      color: colors.get(branchOf(item)),
      count: undefined,
      lines: captionLines({ item, itemLines }),
    });
  }
  layout.links = gitWires({ git, colors });
  layout.baseline = margin + row;
  layout.width = margin * 2 + step + grid.items.length * step;
  const last = grid.branches.at(-1) ?? "main";
  layout.height =
    laneY({ git, branch: last }) +
    captionGrowth({ git, branch: last }) +
    row * 1.5 +
    margin;
  return layout;
};

/* ---------- ジャーニー ---------- */

/** ジャーニーの点数の目盛りの列の幅 */
const SCALE_COLUMN = row * 1.5;

/** 点数の中心の y 座標（点数が高いほど上）。`top` は見出しの帯の下端 */
const scoreY = ({ score, top }: { score: number; top: number }): number =>
  top + row / 2 + (5 - score) * row;

/** ジャーニーのタスクの点数と人 */
const journeyOf = (item: AxisGridItem): { score: number; actors: string[] } =>
  item.detail.kind === "journey" ? item.detail : { score: 3, actors: [] };

/** 人の線（その人を持つタスクの印を記載順につなぐ） */
const actorLane = ({
  layout,
  lane,
}: {
  layout: AxisGridLayout;
  lane: { items: AxisGridItem[]; actor: string; color: string | undefined };
}): AxisGridLane => {
  const { items, actor, color } = lane;
  const members = items
    .filter((item) => journeyOf(item).actors.includes(actor))
    .map((item) => item.stateKey);
  const points = members.flatMap((key) => {
    const placed = layout.items.find((item) => item.stateKey === key);
    return placed
      ? [
          `${String(placed.x + placed.width / 2)} ${String(placed.y + placed.height / 2)}`,
        ]
      : [];
  });
  return {
    kind: "actor",
    key: actor,
    y: 0,
    d: points.length === 0 ? "" : `M${points.join(" L")}`,
    color,
    members,
  };
};

/** ジャーニーの人の記載順の色の名前 */
export const JOURNEY_ACTOR_COLORS = ["blue", "orange", "green"] as const;

/** ジャーニー: タスクを記載順に `step` ごとに右へ、点数 1〜5 の高さに置き、隣のタスクを線でつなぐ */
const layoutJourney = ({
  grid,
  selected: selectedOption,
  entered,
  collapsed,
  today,
  titleLines,
  itemLines,
}: LayoutOptions): AxisGridLayout => {
  const layout = emptyLayout();
  const options = {
    grid,
    selected: selectedOption,
    entered,
    collapsed,
    today,
    titleLines,
    itemLines,
  };
  const taskLines = (item: AxisGridItem): number =>
    lineCount({
      text: item.label,
      ...TASK,
      drawn: itemLines?.[item.stateKey],
    });
  const items = visibleItems(options);
  const groups = groupsOf({ grid, items });
  const band =
    row +
    titleGrowth({ options, sections: groups.map(({ section }) => section) });
  const top = margin + band;
  let x = margin + SCALE_COLUMN;
  for (const group of groups) {
    const left = x;
    const color = sectionColor(group.section);
    const closed = closedSection({ options, section: group.section });
    const tasks = closed
      ? [{ section: closed, items: group.items }]
      : group.items.map((item) => ({ section: undefined, items: [item] }));
    for (const task of tasks) {
      const score =
        task.items.reduce((...[sum, item]) => sum + journeyOf(item).score, 0) /
        task.items.length;
      const box = {
        x: x + (step - row) / 2,
        y: scoreY({ score, top }) - row / 2,
        width: row,
        height: row,
      };
      const only = task.items[0];
      if (task.section !== undefined)
        layout.items.push(collapsedItem({ section: task.section, box, color }));
      else if (only)
        layout.items.push({
          stateKey: only.stateKey,
          shape: "face",
          ...box,
          color,
          count: undefined,
          lines: taskLines(only),
        });
      x += step;
    }
    if (group.section)
      layout.frames.push({
        key: group.section.stateKey,
        label: group.section.label,
        kind: "band",
        x: left,
        y: margin,
        width: x - left,
        height: band,
        color,
        collapsed: closed !== undefined,
        titleLines: titleLinesOf({ options, section: group.section }),
      });
  }
  for (let score = 1; score <= 5; score += 1)
    layout.ticks.push({
      value: String(score),
      x: margin,
      y: scoreY({ score, top }),
      weekend: false,
    });
  layout.items.slice(1).forEach((...[item, index]) => {
    const before = layout.items[index];
    if (!before) return;
    layout.links.push({
      from: before.stateKey,
      to: item.stateKey,
      kind: "step",
      d: `M${String(before.x + row / 2)} ${String(before.y + row / 2)} L${String(item.x + row / 2)} ${String(item.y + row / 2)}`,
      color: undefined,
      label: undefined,
      head: false,
    });
  });
  const selected = selectedOption;
  if (selected?.kind === "actor") {
    const index = grid.actors.indexOf(selected.key);
    layout.lanes.push(
      actorLane({
        layout,
        lane: {
          items,
          actor: selected.key,
          color: JOURNEY_ACTOR_COLORS[index % JOURNEY_ACTOR_COLORS.length],
        },
      }),
    );
  }
  layout.baseline = scoreY({ score: 1, top }) + row / 2 + gap;
  layout.width = x + margin;
  layout.height =
    layout.baseline +
    row * 2.5 +
    (Math.max(1, ...items.map(taskLines)) - 1) * TASK.line +
    margin;
  return layout;
};

/* ---------- ブロック図 ---------- */

/** 格子に並べるもの（項目か入れ子のブロック） */
type BlockChild =
  | { kind: "item"; item: AxisGridItem; width: number }
  | { kind: "section"; section: AxisGridSection; width: number };

/** 入れ子の中（`container` が無ければ最上位）に並べるものを記載順に返却する */
const blockChildren = ({
  grid,
  container,
}: {
  grid: AxisGrid;
  container: string | undefined;
}): BlockChild[] => {
  const children: Array<BlockChild & { at: number }> = [
    ...grid.items
      .filter((item) => item.section === container)
      .map((item) => ({
        kind: "item" as const,
        item,
        width: item.detail.kind === "block" ? item.detail.width : 1,
        at: item.order,
      })),
    ...grid.sections
      .filter((section) => section.parent === container)
      .map((section) => ({
        kind: "section" as const,
        section,
        width: section.width,
        at: section.after + 0.5,
      })),
  ];
  return children.sort((...[a, b]) => a.at - b.at);
};

/** ブロック図の格子を配置するときの値 */
type BlockContext = {
  options: LayoutOptions;
  layout: AxisGridLayout;
  /** 描いた項目と入れ子の `stateKey` から箱 */
  boxes: Map<string, { x: number; y: number; width: number; height: number }>;
  /** 格子ごとの、列の幅と列の間 */
  sizes: BlockColumnSizes;
  /** 格子ごとの、ラベルのために行の前に加える高さ */
  growth: ReadonlyMap<string | undefined, readonly number[]>;
  /** 描いた格子ごとの、ブロックの場所と、列と行の端 */
  tracks: Map<string | undefined, BlockGridTracks>;
};

/** 入れ子の見出しの高さと内側の余白 */
const BLOCK_HEAD = row;
const BLOCK_PAD = gap / 2;

/** 格子に並べるもの 1 つを配置し、その高さを返却する */
const placeBlockChild = ({
  context,
  child,
  box,
}: {
  context: BlockContext;
  child: BlockChild;
  /** `growth` は、格子の同じ行の入れ子の見出しのうち最も高いものの、ボタンの下の高さ */
  box: { x: number; y: number; width: number; growth: number };
}): number => {
  const { options, layout, boxes } = context;
  const { growth, ...area } = box;
  if (child.kind === "item") {
    if (child.item.shape === "space") return 0;
    const lines = nameLineCount({
      item: child.item,
      width: area.width,
      itemLines: options.itemLines,
    });
    const height = Math.max(row, nameHeight({ lines, pad: NAME_PAD }));
    const placed = { ...area, height };
    layout.items.push({
      stateKey: child.item.stateKey,
      shape: child.item.shape,
      ...placed,
      color: undefined,
      count: undefined,
      lines,
    });
    boxes.set(child.item.stateKey, placed);
    return height;
  }
  const section = child.section;
  if (closedSection({ options, section })) {
    const placed = { ...area, height: row };
    layout.items.push({
      ...collapsedItem({ section, box: placed, color: undefined }),
      count: section.members.filter(
        (order) => options.grid.items[order - 1]?.shape !== "space",
      ).length,
    });
    boxes.set(section.stateKey, placed);
    return row;
  }
  const inner = placeBlockGrid({
    context,
    area: {
      container: section,
      left: area.x + BLOCK_PAD,
      top: area.y + BLOCK_HEAD + growth,
      width: area.width - BLOCK_PAD * 2,
    },
  });
  const height = BLOCK_HEAD + growth + inner + BLOCK_PAD;
  layout.frames.push({
    key: section.stateKey,
    label: section.label,
    kind: "block",
    ...area,
    height,
    color: undefined,
    collapsed: false,
    titleLines: titleLinesOf({ options, section }),
  });
  boxes.set(section.stateKey, { ...area, height });
  return height;
};

/** 同じ行のブロックの高さを、最も高いブロックにそろえる（入れ子は含めない） */
const alignBlockRow = ({
  context,
  keys,
}: {
  context: BlockContext;
  keys: readonly string[];
}): void => {
  const { layout, boxes } = context;
  const items = layout.items.filter((item) => keys.includes(item.stateKey));
  const height = Math.max(0, ...items.map((item) => item.height));
  for (const item of items) {
    item.height = height;
    const { x, y, width } = item;
    boxes.set(item.stateKey, { x, y, width, height });
  }
};

/** 格子に並べるもの 1 つの、列の位置と幅（列の数） */
type BlockCell = { child: BlockChild; column: number; span: number };

/** 並べるものを、`columns` の列の数を超えるところで行に分ける */
const blockRows = ({
  children,
  columns,
}: {
  children: BlockChild[];
  columns: number;
}): BlockCell[][] => {
  const rows: BlockCell[][] = [[]];
  let column = 0;
  for (const child of children) {
    const span = Math.min(Math.max(child.width, 1), columns);
    if (column + span > columns) {
      rows.push([]);
      column = 0;
    }
    rows.at(-1)?.push({ child, column, span });
    column += span;
  }
  return rows;
};

/** 格子の 1 行の、開いた入れ子の見出しのうち最も高いものの、ボタンの下の高さ */
const blockRowGrowth = ({
  options,
  cells,
}: {
  options: LayoutOptions;
  cells: BlockCell[];
}): number =>
  titleGrowth({
    options,
    sections: cells.map(({ child }) =>
      child.kind === "section" &&
      closedSection({ options, section: child.section }) === undefined
        ? child.section
        : undefined,
    ),
  });

/** 格子の列の数 */
const blockColumnCount = ({
  grid,
  container,
}: {
  grid: AxisGrid;
  container: AxisGridSection | undefined;
}): number => Math.max(container?.columns ?? grid.options.columns ?? 1, 1);

/** 格子の列ごとの左右の端。ラベルに合わせて決めた幅が `width` より狭ければ、列の幅を均等に広げる */
const blockColumnTracks = ({
  sizes: { widths, gaps },
  left,
  width,
}: {
  sizes: { widths: readonly number[]; gaps: readonly number[] };
  left: number;
  width: number | undefined;
}): BlockTrack[] => {
  const total = [...widths, ...gaps].reduce((...[sum, value]) => sum + value);
  const rest = ((width ?? total) - total) / widths.length;
  let start = left;
  return widths.map((...[column, index]) => {
    const track = { start, end: start + column + rest };
    start = track.end + (gaps[index] ?? 0);
    return track;
  });
};

/** 番号の列の端 */
const columnAt = ({
  columns,
  index,
}: {
  columns: BlockTrack[];
  index: number;
}): BlockTrack => {
  const track = columns[index];
  if (track === undefined)
    throw new Error(`格子の範囲の外の列です: ${String(index)}`);
  return track;
};

/** 格子に並べたもののうち、描くブロックの場所（`space` は含まない） */
const blockCellPlaces = (rows: BlockCell[][]): BlockCellPlace[] =>
  rows.flatMap((...[cells, row]) =>
    cells
      .filter(
        ({ child }) => child.kind === "section" || child.item.shape !== "space",
      )
      .map(({ column, span }) => ({ row, column, span })),
  );

/** 入れ子の中を `columns` の格子に並べ、占めた高さを返却する */
const placeBlockGrid = ({
  context,
  area,
}: {
  context: BlockContext;
  area: {
    container: AxisGridSection | undefined;
    left: number;
    top: number;
    width: number | undefined;
  };
}): number => {
  const { grid } = context.options;
  const key = area.container?.stateKey;
  // 行の間は、線のラベルの 2 行目からの高さを加える
  const labelLines = grid.links.map(
    (link) => (link.label ?? "").split("\n").length,
  );
  const gapY = rowGap + (Math.max(1, ...labelLines) - 1) * BLOCK_LABEL.line;
  const sizes = context.sizes.get(key);
  if (sizes === undefined)
    throw new Error(`格子の列の幅がありません: ${key ?? "最上位"}`);
  const columns = blockColumnTracks({
    sizes,
    left: area.left,
    width: area.width,
  });
  const rows = blockRows({
    children: blockChildren({ grid, container: key }),
    columns: columns.length,
  });
  const rowTracks: BlockTrack[] = [];
  let y = area.top;
  for (const [index, cells] of rows.entries()) {
    y += context.growth.get(key)?.[index] ?? 0;
    const growth = blockRowGrowth({ options: context.options, cells });
    const heights = cells.map(({ child, column, span }) => {
      const x = columnAt({ columns, index: column }).start;
      const { end } = columnAt({ columns, index: column + span - 1 });
      return placeBlockChild({
        context,
        child,
        box: { x, y, width: end - x, growth },
      });
    });
    alignBlockRow({
      context,
      keys: cells.flatMap(({ child }) =>
        child.kind === "item" ? [child.item.stateKey] : [],
      ),
    });
    const end = y + Math.max(0, ...heights);
    rowTracks.push({ start: y, end });
    y = end + gapY;
  }
  context.tracks.set(key, {
    cells: blockCellPlaces(rows),
    columns,
    rows: rowTracks,
  });
  return y - gapY - area.top;
};

/** 描いた箱（閉じた入れ子の中の項目は入れ子の箱） */
const visibleBox = ({
  context,
  key,
}: {
  context: BlockContext;
  key: string;
}) => {
  const { grid, collapsed } = context.options;
  let section =
    grid.items.find((item) => item.stateKey === key)?.section ??
    grid.sections.find((entry) => entry.stateKey === key)?.parent;
  let target = key;
  while (section !== undefined) {
    if (collapsed.has(section)) target = section;
    section = grid.sections.find((entry) => entry.stateKey === section)?.parent;
  }
  const box = context.boxes.get(target);
  return box === undefined ? undefined : { key: target, box };
};

/** 箱の位置と大きさ */
type Box = { x: number; y: number; width: number; height: number };

/** 線の折れる点の座標 */
type LinePoint = [number, number];

/** 横に離れた 2 つの箱の左右の辺をつなぐ、縦に折れる線 */
const sideToSide = ({ a, b }: { a: Box; b: Box }): LinePoint[] => {
  const ay = a.y + a.height / 2;
  const by = b.y + b.height / 2;
  const right = a.x < b.x;
  const x1 = right ? a.x + a.width : a.x;
  const x2 = right ? b.x : b.x + b.width;
  const bend = (x1 + x2) / 2;
  return [
    [x1, ay],
    [bend, ay],
    [bend, by],
    [x2, by],
  ];
};

/** 縦に並んだ 2 つの箱の上下の辺をつなぐ、横に折れる線 */
const topToBottom = ({ a, b }: { a: Box; b: Box }): LinePoint[] => {
  const ax = a.x + a.width / 2;
  const bx = b.x + b.width / 2;
  const down = a.y < b.y;
  const y1 = down ? a.y + a.height : a.y;
  const y2 = down ? b.y : b.y + b.height;
  const bend = (y1 + y2) / 2;
  return [
    [ax, y1],
    [ax, bend],
    [bx, bend],
    [bx, y2],
  ];
};

/** 縦と横に交互に折れる線の `d`（`first` は最初の区間の向き） */
const pathOf = ({
  points,
  first,
}: {
  points: LinePoint[];
  first: "H" | "V";
}): string =>
  points
    .map((...[[x, y], index]) => {
      if (index === 0) return `M${String(x)} ${String(y)}`;
      return (index % 2 === 1) === (first === "H")
        ? `H${String(x)}`
        : `V${String(y)}`;
    })
    .join(" ");

/** 描く範囲の外側から順の、項目か入れ子のブロックを含む入れ子のブロックと、それ自身の `stateKey` */
const blockChain = ({
  options: { grid, entered },
  key,
}: {
  options: LayoutOptions;
  key: string;
}): string[] => {
  const chain = [key];
  let section =
    grid.items.find((item) => item.stateKey === key)?.section ??
    grid.sections.find((entry) => entry.stateKey === key)?.parent;
  while (section !== undefined && section !== entered) {
    chain.unshift(section);
    section = grid.sections.find((entry) => entry.stateKey === section)?.parent;
  }
  return chain;
};

/** 両端を含む最も内側の格子と、その格子に並ぶ両端の `stateKey`（片方がもう片方を含む線は undefined） */
const blockWireEnds = ({
  options,
  from,
  to,
}: {
  options: LayoutOptions;
  from: string;
  to: string;
}): { grid: string | undefined; from: string; to: string } | undefined => {
  const [a, b] = [from, to].map((key) => blockChain({ options, key }));
  const depth = a?.findIndex((...[key, index]) => key !== b?.[index]) ?? -1;
  const [outerFrom, outerTo] = [a?.[depth], b?.[depth]];
  if (outerFrom === undefined || outerTo === undefined) return undefined;
  return {
    grid: depth === 0 ? options.entered : a?.[depth - 1],
    from: outerFrom,
    to: outerTo,
  };
};

/** 描く範囲の全ての格子の形と、並ぶものの `stateKey` ごとの場所 */
const blockShapes = (
  options: LayoutOptions,
): { shapes: BlockGridShape[]; places: Map<string, BlockCellPlace> } => {
  const { grid, entered } = options;
  const shapes: BlockGridShape[] = [];
  const places = new Map<string, BlockCellPlace>();
  const add = ({
    container,
    parent,
    width,
  }: {
    container: AxisGridSection | undefined;
    parent: BlockGridShape["parent"];
    width: number | undefined;
  }): void => {
    const columns = blockColumnCount({ grid, container });
    const columnWidth =
      width === undefined ? cellWidth : (width - (columns - 1) * gap) / columns;
    const key = container?.stateKey;
    const rows = blockRows({
      children: blockChildren({ grid, container: key }),
      columns,
    });
    const cells = blockCellPlaces(rows);
    shapes.push({ key, parent, columns, columnWidth, cells });
    for (const [row, line] of rows.entries())
      for (const { child, column, span } of line) {
        const cell = { row, column, span };
        if (child.kind === "item") {
          places.set(child.item.stateKey, cell);
          continue;
        }
        places.set(child.section.stateKey, cell);
        add({
          container: child.section,
          parent: { key, cell },
          width: span * columnWidth + (span - 1) * gap - BLOCK_PAD * 2,
        });
      }
  };
  add({
    container: grid.sections.find((section) => section.stateKey === entered),
    parent: undefined,
    width: undefined,
  });
  return { shapes, places };
};

/** ブロック図の線 1 本と、ラベルを配置する格子の中の場所と折れる点（片方がもう片方を含む線は `drawn` が undefined） */
type BlockWire = { wire: AxisGridWire; drawn: BlockDrawnWire | undefined };

/** 折れる点の x 座標を、両端を含む格子の左端からの距離にする */
const relativeToGrid = ({
  wire,
  tracks,
}: {
  wire: BlockDrawnWire;
  tracks: BlockContext["tracks"];
}): BlockDrawnWire => {
  const left = tracks.get(wire.grid)?.columns[0]?.start ?? 0;
  return {
    ...wire,
    points: wire.points.map(([x, y]) => [x - left, y]),
  };
};

/** ブロックと線の配置 */
type PlacedBlocks = {
  context: BlockContext;
  height: number;
  wires: BlockWire[];
};

/** 2 つの箱の中央の間の、ちょうど真ん中 */
const middleOf = ({ a, b }: { a: Box; b: Box }): { x: number; y: number } => ({
  x: (a.x + a.width / 2 + b.x + b.width / 2) / 2,
  y: (a.y + a.height / 2 + b.y + b.height / 2) / 2,
});

/** 線の両端の、ラベルを配置する格子の中の場所（片方がもう片方を含む線は undefined） */
const blockLabelWire = ({
  options,
  places,
  wire,
}: {
  options: LayoutOptions;
  places: ReadonlyMap<string, BlockCellPlace>;
  wire: { from: string; to: string; label: string | undefined };
}): BlockLabelWire | undefined => {
  const ends = blockWireEnds({ options, from: wire.from, to: wire.to });
  if (ends === undefined) return undefined;
  const [from, to] = [places.get(ends.from), places.get(ends.to)];
  return from && to
    ? { grid: ends.grid, from, to, label: wire.label }
    : undefined;
};

/** ブロック図の線（両端の箱の辺から辺へ、横か縦に折れる線） */
const blockWire = ({
  context,
  places,
  link,
}: {
  context: BlockContext;
  places: ReadonlyMap<string, BlockCellPlace>;
  link: AxisGridLink;
}): BlockWire[] => {
  const from = visibleBox({ context, key: link.from });
  const to = visibleBox({ context, key: link.to });
  if (!from || !to || from.key === to.key) return [];
  const [a, b] = [from.box, to.box];
  const beside = b.x >= a.x + a.width || a.x >= b.x + b.width;
  const points = beside ? sideToSide({ a, b }) : topToBottom({ a, b });
  const { label: text } = link;
  const place = blockLabelWire({
    options: context.options,
    places,
    wire: { from: from.key, to: to.key, label: text },
  });
  return [
    {
      wire: {
        from: from.key,
        to: to.key,
        kind: "arrow",
        d: pathOf({ points, first: beside ? "H" : "V" }),
        color: undefined,
        label: text === undefined ? undefined : { text, ...middleOf({ a, b }) },
        head: link.head,
      },
      drawn: place && { ...place, points },
    },
  ];
};

/** 閉じた入れ子のブロックの、項目の上のボタンの大きさと、項目の上端からの離れ（CSS の `.map-axis-grip` と `src/map/map.part.ts` の位置） */
const BLOCK_GRIP = { width: 60, height: 28, above: 30 } as const;

/** 線のラベルを重ねない矩形（ブロック・入れ子の見出しと枠線・閉じた入れ子のボタン・パンくず） */
const blockAvoids = ({ layout, options }: BlockContext): Rect[] => [
  ...layout.items.map(({ x, y, width, height }) => ({
    x,
    y,
    w: width,
    h: height,
  })),
  ...layout.items
    .filter(({ shape }) => shape === "collapsed")
    .map(({ x, y }) => ({
      x,
      y: y - BLOCK_GRIP.above,
      w: BLOCK_GRIP.width,
      h: BLOCK_GRIP.height,
    })),
  ...layout.frames.flatMap(({ x, y, width, height, titleLines }) => [
    { x, y, w: width, h: BLOCK_HEAD + titleLines * titleLine },
    { x, y, w: 1, h: height },
    { x: x + width - 1, y, w: 1, h: height },
    { x, y: y + height - 1, w: width, h: 1 },
  ]),
  ...(options.trail === undefined
    ? []
    : [
        {
          x: 0,
          y: 0,
          w: options.trail.right + BLOCK_LABEL.clear,
          h: options.trail.bottom,
        },
      ]),
];

/** ラベルのために行の間を広げ直す回数の上限（折れる線の位置は広げた高さの半分だけ動くため、不足は 1 回ごとに半分以下になる） */
const GROWTH_LIMIT = 32;

/** 行の前に加える高さの合計 */
const addGrowth = ({
  growth,
  added,
}: {
  growth: BlockContext["growth"];
  added: BlockContext["growth"];
}): BlockContext["growth"] =>
  new Map(
    [...added].map(([key, rows]) => [
      key,
      rows.map((...[value, row]) => value + (growth.get(key)?.[row] ?? 0)),
    ]),
  );

/** ブロック図: `columns` の列の数の格子に記載順に左から右へ並べ、入れ子は中の `columns` で格子を作り直す。線のラベルが重なる場合は、列と行の間を広げる */
const layoutBlock = (options: LayoutOptions): AxisGridLayout => {
  const { grid } = options;
  const measure: MeasureText =
    options.measureLabel ??
    ((text) =>
      (estimateTextWidth(text) * BLOCK_LABEL.size) / LABEL_METRICS.nameSize);
  const { shapes, places } = blockShapes(options);
  const container = grid.sections.find(
    (section) => section.stateKey === options.entered,
  );
  /** ブロックと線を配置する */
  const place = (
    given: Pick<BlockContext, "options" | "sizes" | "growth">,
  ): PlacedBlocks => {
    const context: BlockContext = {
      ...given,
      layout: emptyLayout(),
      boxes: new Map(),
      tracks: new Map(),
    };
    const height = placeBlockGrid({
      context,
      area: { container, left: margin, top: margin, width: undefined },
    });
    const wires = grid.links.flatMap((link) =>
      blockWire({ context, places, link }),
    );
    return { context, height, wires };
  };
  const base = {
    grids: shapes,
    gap,
    framePad: BLOCK_PAD,
    measure,
  };
  // 列の間は、開閉によらず、全ての入れ子を開いた配置のラベルから決める
  const open = place({
    options: { ...options, collapsed: new Set(), trail: undefined },
    sizes: blockColumnSizes({ ...base, wires: [] }),
    growth: new Map(),
  });
  const sizes = blockColumnSizes({
    ...base,
    wires: open.wires.flatMap(({ drawn }) =>
      drawn === undefined
        ? []
        : [relativeToGrid({ wire: drawn, tracks: open.context.tracks })],
    ),
  });
  /** 行の前に高さを加えて、ブロックと線とラベルを配置する */
  const placeLabeled = (growth: BlockContext["growth"]) => {
    const placed = place({ options, sizes, growth });
    const { context, wires } = placed;
    const labeled = wires.flatMap(({ wire, drawn }) =>
      drawn === undefined ? [] : [{ wire, drawn }],
    );
    const avoid = blockAvoids(context);
    const { labels, rowGrowth } = placeBlockLabels({
      wires: labeled.map(({ drawn }) => drawn),
      grids: context.tracks,
      avoid,
      measure,
    });
    for (const [index, { wire }] of labeled.entries())
      wire.label = labels[index];
    const inner = wires.flatMap(({ wire, drawn }) =>
      drawn === undefined && wire.label !== undefined
        ? [{ wire, label: wire.label }]
        : [],
    );
    const innerPlaces = placeInnerLabels({
      labels: inner.map(({ label }) => label),
      avoid: [
        ...avoid,
        ...labels.flatMap((label) =>
          label === undefined ? [] : [labelRect({ label, measure })],
        ),
      ],
      measure,
    });
    for (const [index, { wire }] of inner.entries())
      wire.label = innerPlaces[index];
    context.layout.links = wires.map(({ wire }) => wire);
    return { ...placed, rowGrowth };
  };
  let growth: BlockContext["growth"] = new Map();
  let placed = placeLabeled(growth);
  for (let count = 0; count < GROWTH_LIMIT; count += 1) {
    if ([...placed.rowGrowth.values()].flat().every((value) => value === 0))
      break;
    growth = addGrowth({ growth, added: placed.rowGrowth });
    placed = placeLabeled(growth);
  }
  const { layout, boxes } = placed.context;
  const right = Math.max(
    margin,
    ...[...boxes.values()].map((box) => box.x + box.width),
  );
  layout.baseline = margin;
  layout.width = right + margin;
  layout.height = margin * 2 + placed.height;
  return layout;
};

/** 種類ごとに、日付の軸・記載順の軸・`columns` の格子に項目を配置する */
export const layoutAxisGrid = ({
  grid,
  entered,
  collapsed,
  today,
  selected,
  titleLines,
  itemLines,
  branchColors,
  measureLabel,
  trail,
}: LayoutOptions): AxisGridLayout => {
  const options = {
    grid,
    entered,
    collapsed,
    today,
    selected,
    titleLines,
    itemLines,
    branchColors,
    measureLabel,
    trail,
  };
  switch (grid.kind) {
    case "gantt":
      return layoutGantt(options);
    case "timeline":
      return layoutTimeline(options);
    case "gitGraph":
      return layoutGitGraph(options);
    case "journey":
      return layoutJourney(options);
    case "block":
      return layoutBlock(options);
    default:
      return emptyLayout();
  }
};
