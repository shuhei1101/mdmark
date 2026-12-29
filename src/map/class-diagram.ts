import {
  toMultilineLabel,
  toSingleLineLabel,
  toWireLabel,
} from "../shared/label-lines.logic.ts";
import { defined } from "../shared/narrow.logic.ts";
import type { Flowchart, FlowEdge, FlowGroup, FlowNode } from "./flowchart.ts";
import {
  LABEL_METRICS,
  leafHeight,
  MAP_LAYOUT,
  type MapOverride,
  type MeasureText,
  splitLines,
  textWidth,
  wrappedLineCount,
} from "./layout.ts";
import {
  MAP_CLASS,
  MAP_ER,
  type MapClassEnd,
  type MapClassNode,
  mapClassMemberLines,
  mapClassNodeSize,
  mapClassTextWidth,
  mapClosedGroupSize,
  mapNameRowHeight,
} from "./map.part.ts";
import { type MermaidStyles, readMermaidStyles } from "./mermaid-style.ts";
import type { MapKind, MapProblem } from "./spec.ts";

/** クラスのメンバー */
export type ClassMember = Omit<MapClassNode["members"][number], "lines">;

/** クラス（`generic` は `~T~` の中身。`id` に含めない） */
export type ClassItem = {
  id: string;
  /** `class {ID}["{名前}"]` の名前（無ければ ID を名前にする） */
  label?: string;
  /** ロリポップ（`()--`・`--()`）の円で描くインターフェース */
  interface?: boolean;
  generic: string | undefined;
  annotation: string | undefined;
  namespace: string | undefined;
  members: ClassMember[];
};

/** 関係の端の形 */
export type ClassEndShape = NonNullable<MapClassEnd["shape"]>;

/** 関係（`id` は記載順の `r{番号}`） */
export type ClassRelation = {
  id: string;
  from: string;
  to: string;
  fromCardinality: string | undefined;
  toCardinality: string | undefined;
  fromEnd: ClassEndShape | undefined;
  toEnd: ClassEndShape | undefined;
  dashed: boolean;
  label: string | undefined;
};

/** ノート（`id` は記載順の `note_{番号}`。`of` を持たないノートは図のノート） */
export type ClassNote = { id: string; of: string | undefined; text: string };

/** parseClassDiagram の戻り値 */
export type ClassDiagram = {
  classes: ClassItem[];
  namespaces: string[];
  /** `namespace` の ID から、外の `namespace` の ID と名前 */
  namespaceInfo?: Record<string, { parent: string | undefined; title: string }>;
  relations: ClassRelation[];
  notes: ClassNote[];
  /** `click`・`link` の行のクラスの ID からリンク先 */
  links: Record<string, string>;
  /** `click`・`link` の行のクラスの ID から、ソースの行（0 から） */
  linkLines: Record<string, number>;
  /** `readMermaidStyles` が読み取ったクラスの色 */
  styles: MermaidStyles;
  problems: MapProblem[];
};

/** クラス図のノードの種類（設定の map.kinds に重ねる。キーは設定と重ならない名前） */
export const MAP_CLASS_KINDS = {
  "mdmark-class": { label: "クラス", shape: "rect" },
  "mdmark-class-annotated": { shape: "rect" },
  "mdmark-memo": { label: "ノート", shape: "rect" },
  "mdmark-class-interface": { label: "インターフェース", shape: "pill" },
} satisfies Record<string, MapKind>;

/** 関係の左の端の記号の形（`()` はロリポップのインターフェース） */
const LEFT_ENDS: Record<string, ClassEndShape | "lollipop"> = {
  "<|": "triangle",
  "*": "diamond-filled",
  o: "diamond-open",
  "<": "arrow",
  "()": "lollipop",
};

/** 関係の右の端の記号の形 */
const RIGHT_ENDS: Record<string, ClassEndShape | "lollipop"> = {
  "|>": "triangle",
  "*": "diamond-filled",
  o: "diamond-open",
  ">": "arrow",
  "()": "lollipop",
};

/** 正規表現の文字を逃がす */
const escapeRe = (text: string): string => text.replace(/[|*.()<>]/g, "\\$&");

/** 関係の記号（左の端・線・右の端） */
const SYMBOL = `(${Object.keys(LEFT_ENDS).map(escapeRe).join("|")})?(--|\\.\\.)(${Object.keys(RIGHT_ENDS).map(escapeRe).join("|")})?`;

/** クラスの ID（バッククォートで囲んだ名前は、読む前に私用の文字の印へ置き換える） */
const ID = "[A-Za-z0-9_\\u0080-\\uffff]+";
const NAME = `(${ID})(?:~([^~]+)~)?`;
const RELATION_RE = new RegExp(
  `^${NAME}\\s+(?:"([^"]*)"\\s+)?${SYMBOL}\\s+(?:"([^"]*)"\\s+)?${NAME}(?:\\s*:\\s*(.+))?$`,
);
const NAMESPACE_RE = /^namespace\s+([\w.\u0080-￿]+)(?:\["([^"]*)"\])?\s*\{$/;
/** `class {ID}~{型}~["{名前}"]:::{クラス} <<{注釈}>>` の後ろの部分 */
const CLASS_TAIL = `(?:\\["([^"]*)"\\])?(?::::[\\w-]+)?(?:\\s*<<(.+)>>)?`;
const CLASS_OPEN_RE = new RegExp(`^class\\s+${NAME}${CLASS_TAIL}\\s*\\{$`);
const CLASS_RE = new RegExp(`^class\\s+${NAME}${CLASS_TAIL}$`);
const ANNOTATION_RE = new RegExp(`^<<(.+)>>\\s+(${ID})$`);
const MEMBER_RE = new RegExp(`^(${ID})\\s*:\\s*(.+)$`);
const NOTE_RE = new RegExp(`^note\\s+(?:for\\s+(${ID})\\s+)?"([^"]*)"$`);
/** バッククォートで囲んだクラス名の印 */
const QUOTED_NAME_RE = /`([^`]+)`/g;
const MARK_RE = /(\d+)/g;
/** 読んで捨てる行 */
/** `click {クラス} href "{URL}"`（`href` は省ける）と `link {クラス} "{URL}"` の行（後ろのツールチップと `_blank` などは読まない） */
const LINK_RE = /^(click|link)\s+([^\s]+)\s+(?:href\s+)?"([^"]*)"/;

const IGNORED_RE =
  /^(direction|classDef|cssClass|style|click|callback|link|accTitle|accDescr|title)\b/;

/** 読めない行の項目 */
const unreadable = ({
  line,
  raw,
}: {
  line: number;
  raw: string;
}): MapProblem => ({
  kind: "map_invalid",
  line,
  message: `${String(line + 1)} 行目 \`${raw.trim()}\` を読めません。Mermaid の classDiagram の記法（\`{クラス} <|-- {クラス}\` など）で記載してください。`,
});

/** 静的の `$` と抽象の `*` を外す。行の末尾か、名前（メソッドは `)`）の直後に付く */
const splitSign = (
  text: string,
): { body: string; sign: string | undefined } => {
  const marker = /([$*])$|^([^\s(]+|[^)]*\))([$*])(?=\s|$)/.exec(text);
  if (!marker) return { body: text, sign: undefined };
  if (marker[1]) return { body: text.slice(0, -1).trimEnd(), sign: marker[1] };
  return {
    body: `${marker[2] ?? ""}${text.slice(marker[0].length)}`,
    sign: marker[3],
  };
};

/**
 * 型の `~` を左から順に組にする。直後が `~`・`,`・空白・`)`・文字列の終わりで閉じを待つ開きがある `~` を `>`、
 * それ以外を開きにし、組になった開きを `<` にする（組にならない開きは `~` のまま）
 */
const genericText = (text: string): string => {
  const chars = Array.from(text);
  const open: number[] = [];
  for (const [at, char] of chars.entries()) {
    if (char !== "~") continue;
    const next = chars[at + 1];
    const closes =
      open.length > 0 &&
      (next === undefined ||
        next === "~" ||
        next === "," ||
        next === ")" ||
        /\s/.test(next));
    if (closes) {
      chars[defined(open.pop())] = "<";
      chars[at] = ">";
    } else open.push(at);
  }
  return chars.join("");
};

/** 属性の名前（最初の空白か `:` の前まで。改行のタグの中の空白では区切らない） */
const attributeNameOf = (body: string): string =>
  /^(?:<br\s*\/?>|[^\s:])*/i.exec(body)?.[0] ?? body;

/** メンバーの 1 行を、可視性・名前・型・静的・抽象・メソッドに読む */
const parseMember = (text: string): ClassMember => {
  const trimmed = text.trim();
  const visibility = /^[+\-#~]/.test(trimmed) ? trimmed.slice(0, 1) : "";
  const { body, sign } = splitSign(trimmed.slice(visibility.length));
  const isStatic = sign === "$";
  const isAbstract = sign === "*";
  const method = /^([^(]+)\(([^)]*)\)\s*(.*)$/.exec(body);
  if (method) {
    const name = (method[1] ?? "").trim();
    const type = method[3] ?? "";
    return {
      visibility,
      name,
      text: toMultilineLabel(
        genericText(
          `${name}(${method[2] ?? ""})${type === "" ? "" : ` ${type}`}`,
        ),
      ),
      method: true,
      isStatic,
      isAbstract,
    };
  }
  return {
    visibility,
    name: attributeNameOf(body),
    text: toMultilineLabel(genericText(body)),
    method: false,
    isStatic,
    isAbstract,
  };
};

/** 読み取りの途中の状態 */
type ClassReading = {
  classes: Map<string, ClassItem>;
  namespaces: string[];
  namespaceInfo: Record<string, { parent: string | undefined; title: string }>;
  relations: ClassRelation[];
  notes: ClassNote[];
  /** 開いている `namespace` の並び（外から） */
  spaces: Array<{ id: string; line: number }>;
  open: { item: ClassItem; line: number } | undefined;
  /** バッククォートで囲んだクラス名（印の番号から名前） */
  quoted: string[];
};

/** 印をバッククォートで囲んだ元の名前に戻す */
const restore = ({
  reading,
  text,
}: {
  reading: ClassReading;
  text: string;
}): string =>
  text.replace(
    MARK_RE,
    (...[, at]: [_whole: string, at: string]) =>
      reading.quoted[Number(at)] ?? "",
  );

/** クラスを返却する（無ければ今の `namespace` の中に作る） */
const ensureClass = ({
  reading,
  raw,
  generic,
}: {
  reading: ClassReading;
  raw: string;
  generic?: string | undefined;
}): ClassItem => {
  const id = restore({ reading, text: raw });
  const found = reading.classes.get(id);
  const item = found ?? {
    id,
    generic: undefined,
    annotation: undefined,
    namespace: reading.spaces.at(-1)?.id,
    members: [],
  };
  if (!found) reading.classes.set(id, item);
  if (generic !== undefined) item.generic = generic;
  return item;
};

/** クラスの区間の中の行（`}`・注釈・メンバー） */
const readInside = ({
  reading,
  text,
}: {
  reading: ClassReading;
  text: string;
}): void => {
  const current = reading.open?.item;
  if (!current) return;
  if (text === "}") {
    reading.open = undefined;
    return;
  }
  const annotation = /^<<(.+)>>$/.exec(text);
  if (annotation?.[1]) current.annotation = annotation[1];
  else current.members.push(parseMember(text));
};

/** 多重度の文字（改行のタグは空白にする） */
const cardinalityLabel = (text: string | undefined): string | undefined =>
  text === undefined ? undefined : toSingleLineLabel(text);

/** `class` の行のクラスを返却する。`namespace` の中の行なら、先に出たクラスもその `namespace` の中へ移す */
const declareClass = (args: {
  reading: ClassReading;
  raw: string;
  generic: string | undefined;
}): ClassItem => {
  const item = ensureClass(args);
  const space = args.reading.spaces.at(-1);
  if (space) item.namespace = space.id;
  return item;
};

/** 関係の行なら、関係を足す */
const readRelation = ({
  reading,
  text,
}: {
  reading: ClassReading;
  text: string;
}): boolean => {
  const match = RELATION_RE.exec(text);
  if (!match?.[1] || !match[5] || !match[8]) return false;
  const left = LEFT_ENDS[match[4] ?? ""];
  const right = RIGHT_ENDS[match[6] ?? ""];
  const from = relationEnd({
    reading,
    side: {
      name: match[1],
      generic: match[2],
      end: left,
    },
  });
  const to = relationEnd({
    reading,
    side: {
      name: match[8],
      generic: match[9],
      end: right,
    },
  });
  const label = match[10]?.trim() ?? "";
  reading.relations.push({
    id: `r${String(reading.relations.length + 1)}`,
    from: from.id,
    to: to.id,
    fromCardinality: cardinalityLabel(match[3]),
    toCardinality: cardinalityLabel(match[7]),
    fromEnd: endShape(left),
    toEnd: endShape(right),
    dashed: match[5] === "..",
    label:
      label === "" ? undefined : toWireLabel(restore({ reading, text: label })),
  });
  return true;
};

/** 関係の端のクラス（`()` の側のクラスは、ロリポップの円で描くインターフェースにする） */
const relationEnd = ({
  reading,
  side,
}: {
  reading: ClassReading;
  side: {
    name: string;
    generic: string | undefined;
    end: ClassEndShape | "lollipop" | undefined;
  };
}): ClassItem => {
  const item = ensureClass({ reading, raw: side.name, generic: side.generic });
  if (side.end === "lollipop") item.interface = true;
  return item;
};

/** 端の形（ロリポップは端の形を持たない） */
const endShape = (
  end: ClassEndShape | "lollipop" | undefined,
): ClassEndShape | undefined => (end === "lollipop" ? undefined : end);

/** `class` の行の名前と注釈を当てる */
const applyClassTail = ({
  item,
  tail,
}: {
  item: ClassItem;
  tail: { label: string | undefined; annotation: string | undefined };
}): void => {
  if (tail.label !== undefined) item.label = toMultilineLabel(tail.label);
  if (tail.annotation !== undefined) item.annotation = tail.annotation;
};

/** 行の読み方（先に当たった読み方で読む） */
const READERS: Array<
  (args: { reading: ClassReading; text: string; line: number }) => boolean
> = [
  ({ reading, text, line }) => {
    const match = NAMESPACE_RE.exec(text);
    if (!match?.[1]) return false;
    if (!reading.namespaces.includes(match[1]))
      reading.namespaces.push(match[1]);
    reading.namespaceInfo[match[1]] = {
      parent: reading.spaces.at(-1)?.id,
      title: toMultilineLabel(match[2] ?? match[1]),
    };
    reading.spaces.push({ id: match[1], line });
    return true;
  },
  ({ reading, text, line }) => {
    const match = CLASS_OPEN_RE.exec(text);
    if (!match?.[1]) return false;
    const item = declareClass({ reading, raw: match[1], generic: match[2] });
    applyClassTail({ item, tail: { label: match[3], annotation: match[4] } });
    reading.open = { item, line };
    return true;
  },
  ({ reading, text }) => {
    const match = CLASS_RE.exec(text);
    if (!match?.[1]) return false;
    applyClassTail({
      item: declareClass({ reading, raw: match[1], generic: match[2] }),
      tail: {
        label: match[3],
        annotation: match[4],
      },
    });
    return true;
  },
  ({ reading, text }) => {
    const match = ANNOTATION_RE.exec(text);
    if (!match?.[1] || !match[2]) return false;
    ensureClass({ reading, raw: match[2] }).annotation = match[1];
    return true;
  },
  ({ reading, text }) => {
    const match = NOTE_RE.exec(text);
    if (!match || match[2] === undefined) return false;
    reading.notes.push({
      id: `note_${String(reading.notes.length + 1)}`,
      of:
        match[1] === undefined
          ? undefined
          : restore({ reading, text: match[1] }),
      text: toMultilineLabel(match[2].replaceAll("\\n", "\n")),
    });
    return true;
  },
  readRelation,
  ({ reading, text }) => {
    const match = MEMBER_RE.exec(text);
    if (!match?.[1] || !match[2]) return false;
    ensureClass({ reading, raw: match[1] }).members.push(parseMember(match[2]));
    return true;
  },
  ({ reading, text }) => {
    if (text !== "}" || reading.spaces.length === 0) return false;
    reading.spaces.pop();
    return true;
  },
];

/** 閉じの無いクラスと `namespace` の項目 */
const unclosedProblems = (reading: ClassReading): MapProblem[] => {
  const opened = [
    ...(reading.open
      ? [{ kind: "クラス", id: reading.open.item.id, line: reading.open.line }]
      : []),
    ...reading.spaces.map((space) => ({
      kind: "namespace",
      id: space.id,
      line: space.line,
    })),
  ];
  return opened.map(
    (item): MapProblem => ({
      kind: "map_invalid",
      line: item.line,
      message: `${item.kind} \`${item.id}\` の \`{\` に対応する \`}\` がありません。最後の行の後に \`}\` を記載してください。`,
    }),
  );
};

/** `classDiagram` の Mermaid を、クラス・メンバー・関係・`namespace`・ノートと読めない行の項目に読む */
export const parseClassDiagram = (source: string): ClassDiagram => {
  const reading: ClassReading = {
    classes: new Map(),
    namespaces: [],
    namespaceInfo: {},
    relations: [],
    notes: [],
    spaces: [],
    open: undefined,
    quoted: [],
  };
  const problems: MapProblem[] = [];
  const links: Record<string, string> = {};
  const linkLines: Record<string, number> = {};
  const addLink = ({
    link: [, , id = "", href = ""],
    line,
  }: {
    link: RegExpExecArray;
    line: number;
  }): void => {
    links[id] = href;
    linkLines[id] = line;
  };
  for (const [line, raw] of joinQuotedNotes(source.split("\n")).entries()) {
    const text = raw
      .replace(/%%.*$/, "")
      .trim()
      .replace(
        QUOTED_NAME_RE,
        (...[, name]: [_whole: string, name: string]) => {
          reading.quoted.push(name);
          return `\ue000${String(reading.quoted.length - 1)}\ue001`;
        },
      );
    if (line === 0 || text === "") continue;
    if (reading.open) {
      readInside({ reading, text });
      continue;
    }
    const link = LINK_RE.exec(text);
    if (link) {
      addLink({ link, line });
      continue;
    }
    if (IGNORED_RE.test(text)) continue;
    if (!READERS.some((read) => read({ reading, text, line })))
      problems.push(unreadable({ line, raw }));
  }
  problems.push(...unclosedProblems(reading));
  return {
    classes: [...reading.classes.values()],
    namespaces: reading.namespaces,
    namespaceInfo: reading.namespaceInfo,
    relations: reading.relations,
    notes: reading.notes,
    links,
    linkLines,
    styles: readMermaidStyles({
      lines: source.split("\n").slice(1),
      classTarget: "cssClass",
    }),
    problems,
  };
};

/** 引用符を閉じずに次の行へ続く `note` の文を、閉じの行までつないだ 1 行にする（つないだ後の行は空にする） */
const joinQuotedNotes = (lines: string[]): string[] => {
  const out = [...lines];
  for (let index = 0; index < out.length; index++) {
    let text = out[index] ?? "";
    if (!/^\s*note\b/.test(text)) continue;
    let next = index + 1;
    while ((text.match(/"/g) ?? []).length % 2 === 1 && next < out.length) {
      text = `${text}\n${out[next]?.trim() ?? ""}`;
      out[next] = "";
      next += 1;
    }
    out[index] = text;
  }
  return out;
};

/** クラスのノードに出す名前（名前が無ければ ID の改行のタグを改行にした文字）と型 */
const classLabelOf = (item: ClassItem): string => {
  const name = item.label ?? toMultilineLabel(item.id);
  return item.generic === undefined ? name : `${name}<${item.generic}>`;
};

/** クラスをノード、`namespace` をグループ、関係を線、ノートを破線でつないだノードにした、左から右の構成図の入力 */
export const classToFlowchart = (diagram: ClassDiagram): Flowchart => {
  const namespaceOf = new Map(
    diagram.classes.map((item) => [item.id, item.namespace]),
  );
  const nodes: FlowNode[] = diagram.classes.map((item) => ({
    id: item.id,
    label: classLabelOf(item),
    shape: "rect",
    classes: [
      item.interface === true
        ? "mdmark-class-interface"
        : item.annotation === undefined
          ? "mdmark-class"
          : "mdmark-class-annotated",
    ],
    parent: item.namespace,
  }));
  const edges: FlowEdge[] = diagram.relations.map((relation) => ({
    id: relation.id,
    from: relation.from,
    to: relation.to,
    arrow: relation.dashed ? "-.->" : "---",
    both: false,
    label: relation.label,
  }));
  diagram.notes.forEach((...[note, index]) => {
    nodes.push({
      id: note.id,
      label: note.text,
      shape: "rect",
      classes: ["mdmark-memo"],
      parent: note.of === undefined ? undefined : namespaceOf.get(note.of),
    });
    if (note.of !== undefined)
      edges.push({
        id: `n${String(index + 1)}`,
        from: note.of,
        to: note.id,
        arrow: "-.->",
        both: false,
        label: undefined,
      });
  });
  const groups: FlowGroup[] = diagram.namespaces.map((id) => ({
    id,
    title: diagram.namespaceInfo?.[id]?.title ?? id,
    parent: diagram.namespaceInfo?.[id]?.parent,
    direction: "TB",
  }));
  return {
    direction: "LR",
    nodes,
    groups,
    edges,
    links: { ...diagram.links },
    linkLines: {},
    styles: diagram.styles,
    problems: diagram.problems,
  };
};

/** 名前の行のうち、開閉のボタンとノードの右の余白の幅 */
const CLASS_NAME_ASIDE = 34;

/** 名前と種類のラベルの間 */
const CLASS_LABEL_GAP = 8;

/** 名前の行のうち、名前の文字に使用できない幅（左の余白・開閉のボタンの分・種類のラベル・間・左右の枠線） */
const classNameInset = ({
  item,
  measureLabel,
}: {
  item: ClassItem;
  measureLabel: MeasureText;
}): number => {
  const { padX, border } = LABEL_METRICS;
  const label =
    item.annotation === undefined
      ? MAP_CLASS_KINDS[
          item.interface === true ? "mdmark-class-interface" : "mdmark-class"
        ].label
      : `«${item.annotation}»`;
  const labelWidth = Math.min(
    MAP_CLASS.annotationMax,
    Math.ceil(measureLabel(label)),
  );
  return padX + CLASS_NAME_ASIDE + labelWidth + CLASS_LABEL_GAP + border * 2;
};

/** クラスの幅（補足の幅、無ければ名前と種類のラベルの並びとメンバーの行が 1 行に収まる幅を `MAP_CLASS.width` から `maxWidth` の間で） */
const classWidth = ({
  item,
  nameInset,
  view,
}: {
  item: ClassItem;
  nameInset: number;
  view: {
    widths: Record<string, number>;
    maxWidth: number;
    measureText: MeasureText;
  };
}): number => {
  const given = view.widths[item.id];
  if (given !== undefined) return given;
  const needed = Math.max(
    textWidth({ text: classLabelOf(item), measure: view.measureText }) +
      nameInset,
    ...item.members.map(
      (member) => mapClassTextWidth(member.text) + MAP_CLASS.memberInset,
    ),
  );
  return Math.min(
    Math.max(MAP_CLASS.width, view.maxWidth),
    Math.max(MAP_CLASS.width, Math.ceil(needed)),
  );
};

/** 改行で分けた行のうち、最も長い行の文字の数 */
const longestLine = (text: string): number =>
  Math.max(...text.split("\n").map((line) => line.length));

/** ラベルを持つ関係がつながるクラスの左右に空ける幅（ラベルと前後の空きが、要素の間と両側の空きに収まる幅） */
const labelAsides = (diagram: ClassDiagram): Map<string, number> => {
  const gap = Math.min(MAP_LAYOUT.gapRank, MAP_LAYOUT.gapItem);
  const asides = new Map<string, number>();
  for (const relation of diagram.relations) {
    if (relation.label === undefined || relation.label === "") continue;
    const need =
      longestLine(relation.label) * MAP_ER.labelChar + MAP_CLASS.labelGap * 2;
    const aside = Math.ceil(Math.max(0, need - gap) / 2);
    for (const id of [relation.from, relation.to])
      asides.set(id, Math.max(asides.get(id) ?? 0, aside));
  }
  return asides;
};

/** ノートのノードの大きさ（文の幅と左右の余白が収まる幅を minWidth から maxWidth の間で決め、その幅で折り返した行が全て入る高さ） */
const noteSize = ({
  text,
  fit,
}: {
  text: string;
  fit: { maxWidth: number; measureText: MeasureText };
}): { w: number; h: number } => {
  const { padX, padRight, border } = LABEL_METRICS;
  const { maxWidth, measureText } = fit;
  const inset = padX + padRight + border * 2;
  const w = Math.min(
    maxWidth,
    Math.max(
      MAP_LAYOUT.minWidth,
      Math.ceil(textWidth({ text, measure: measureText }) + inset),
    ),
  );
  return {
    w,
    h: leafHeight(
      splitLines({ text, width: w - inset, measure: measureText }).length,
    ),
  };
};

/** 部品に指定するクラスの中身・関係の端と、クラスの幅とメンバーの行の数と開閉で決まる大きさ・左右に空ける幅・ノートの大きさの上書き */
export const classPartInputs = ({
  diagram,
  view,
}: {
  diagram: ClassDiagram;
  view: {
    collapsed: ReadonlySet<string>;
    widths: Record<string, number>;
    maxWidth: number;
    /** クラスの名前とノートの文の 1 行の幅を測る関数（layoutMap の measureText と同じ） */
    measureText: MeasureText;
    /** 種類のラベルの 1 行の幅を測る関数 */
    measureLabel: MeasureText;
    /** 描いて測った、クラスの ID ごとの名前の行の数（無いクラスは見積もる） */
    nameLines?: Readonly<Record<string, number>>;
  };
}): {
  classes: MapClassNode[];
  ends: MapClassEnd[];
  overrides: Record<string, MapOverride>;
} => {
  const overrides: Record<string, MapOverride> = {};
  const asides = labelAsides(diagram);
  const classes: MapClassNode[] = diagram.classes.map((item) => {
    const nameInset = classNameInset({ item, measureLabel: view.measureLabel });
    const width = classWidth({ item, nameInset, view });
    // メンバーごとの、クラスの幅で折り返した行の数
    const members = item.members.map((member) => ({
      ...member,
      lines: mapClassMemberLines({ text: member.text, width }),
    }));
    const aside = asides.get(item.id) ?? 0;
    // 補足の幅が狭くても、1 文字は入る幅にする
    const nameWidth = Math.max(width - nameInset, LABEL_METRICS.nameSize);
    const nameLines = wrappedLineCount({
      text: classLabelOf(item),
      width: nameWidth,
      measure: view.measureText,
      drawn: view.nameLines?.[item.id],
    });
    const head = mapNameRowHeight(nameLines);
    overrides[item.id] = {
      size: mapClassNodeSize({
        width,
        lines: members.map((member) => member.lines),
        collapsed: view.collapsed.has(item.id),
        head,
      }),
      ...(aside > 0 ? { aside } : {}),
    };
    return {
      id: item.id,
      annotation: item.annotation,
      head,
      nameWidth,
      nameLines,
      members,
    };
  });
  // 閉じた namespace のノードは、タイトルと「クラス {数} 件」が収まる大きさにする
  for (const space of diagram.namespaces)
    overrides[space] = {
      size: mapClosedGroupSize(
        toSingleLineLabel(diagram.namespaceInfo?.[space]?.title ?? space),
      ),
    };
  // ノートのノードは、右の余白を除いた幅で折り返した文の行が全て入る大きさにする
  for (const note of diagram.notes)
    overrides[note.id] = { size: noteSize({ text: note.text, fit: view }) };
  const ends: MapClassEnd[] = diagram.relations.flatMap((relation) =>
    (
      [
        ["from", relation.fromEnd, relation.fromCardinality],
        ["to", relation.toEnd, relation.toCardinality],
      ] as const
    ).flatMap(([at, shape, card]) =>
      shape === undefined && card === undefined
        ? []
        : [{ wire: relation.id, at, shape, card }],
    ),
  );
  return { classes, ends, overrides };
};
