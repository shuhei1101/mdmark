import type { IconNode } from "lucide";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronUp,
  CircleAlert,
  CircleQuestionMark,
  Cloud,
  CodeXml,
  Columns3,
  Copy,
  CornerUpLeft,
  Database,
  Download,
  Ellipsis,
  Equal,
  Expand,
  Eye,
  EyeOff,
  File,
  FileDiff,
  Flag,
  Folder,
  Funnel,
  Globe,
  GripHorizontal,
  GripVertical,
  HardDrive,
  Info,
  Lightbulb,
  Link,
  ListTree,
  Maximize2,
  Menu,
  MessageCircleQuestionMark,
  MessageSquareWarning,
  Minus,
  Move,
  MoveHorizontal,
  MoveVertical,
  OctagonAlert,
  PanelRight,
  PanelRightDashed,
  Pause,
  Pencil,
  Pin,
  Play,
  Plug,
  Plus,
  RotateCcw,
  Server,
  Settings2,
  Sigma,
  Split,
  Square,
  Table,
  TextWrap,
  Trash2,
  TriangleAlert,
  User,
  Volume2,
  Wrench,
  X,
} from "lucide";
import { entryOf } from "./narrow.logic.ts";

/** wide の範囲を広げるアイコン（`|←→|`）。Lucide に無い構造を Lucide と同じ IconNode の構造で持つ */
export const WideExpand: IconNode = [
  ["path", { d: "M3 5v14" }],
  ["path", { d: "M21 5v14" }],
  ["path", { d: "M7 12h10" }],
  ["path", { d: "m10 9-3 3 3 3" }],
  ["path", { d: "m14 9 3 3-3 3" }],
];

/** wide の範囲を縮めるアイコン（`→|←`）。Lucide に無い構造を Lucide と同じ IconNode の構造で持つ */
export const WideShrink: IconNode = [
  ["path", { d: "M12 5v14" }],
  ["path", { d: "M2 12h7" }],
  ["path", { d: "m6 9 3 3-3 3" }],
  ["path", { d: "M22 12h-7" }],
  ["path", { d: "m18 9-3 3 3 3" }],
];

/** 図と記法で使用する lucide のアイコン */
const ICONS = {
  plus: Plus,
  minus: Minus,
  "rotate-ccw": RotateCcw,
  expand: Expand,
  x: X,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chevron-up": ChevronUp,
  "chevron-down": ChevronDown,
  bot: Bot,
  split: Split,
  square: Square,
  "code-xml": CodeXml,
  plug: Plug,
  database: Database,
  globe: Globe,
  cloud: Cloud,
  "hard-drive": HardDrive,
  "circle-question-mark": CircleQuestionMark,
  wrench: Wrench,
  flag: Flag,
  server: Server,
  sigma: Sigma,
  info: Info,
  "grip-horizontal": GripHorizontal,
  copy: Copy,
  download: Download,
  "corner-up-left": CornerUpLeft,
  "columns-3": Columns3,
  check: Check,
  "circle-alert": CircleAlert,
  lightbulb: Lightbulb,
  "message-square-warning": MessageSquareWarning,
  "message-circle-question": MessageCircleQuestionMark,
  "triangle-alert": TriangleAlert,
  user: User,
  "octagon-alert": OctagonAlert,
  pencil: Pencil,
  "trash-2": Trash2,
  pin: Pin,
  "panel-right": PanelRight,
  "panel-right-dashed": PanelRightDashed,
  "chevrons-up-down": ChevronsUpDown,
  "chevrons-down-up": ChevronsDownUp,
  ellipsis: Ellipsis,
  equal: Equal,
  "arrow-up": ArrowUp,
  "arrow-up-to-line": ArrowUpToLine,
  "arrow-down": ArrowDown,
  "arrow-right": ArrowRight,
  "arrow-left": ArrowLeft,
  "move-horizontal": MoveHorizontal,
  "move-vertical": MoveVertical,
  funnel: Funnel,
  link: Link,
  "list-tree": ListTree,
  file: File,
  "file-diff": FileDiff,
  folder: Folder,
  menu: Menu,
  "maximize-2": Maximize2,
  pause: Pause,
  play: Play,
  "volume-2": Volume2,
  table: Table,
  "settings-2": Settings2,
  "grip-vertical": GripVertical,
  eye: Eye,
  "eye-off": EyeOff,
  "wrap-text": TextWrap,
  move: Move,
  "wide-expand": WideExpand,
  "wide-shrink": WideShrink,
} satisfies Record<string, IconNode>;

/** 図と記法で使用する lucide のアイコンの名前 */
export type IconName = keyof typeof ICONS;

/** Lucide に無い構造のアイコンの名前（行内のアイコンのまとめた名前に含めない） */
const OWN_ICON_NAMES = new Set(["wide-expand", "wide-shrink"]);

/** 配布物にまとめた Lucide のアイコンの形状を名前で参照する。まとめていない名前は `undefined` */
export const bundledIconNode = (name: string): IconNode | undefined =>
  OWN_ICON_NAMES.has(name) ? undefined : entryOf({ table: ICONS, key: name });

/** 要素 1 つを属性つきの開始タグと閉じタグの文字にする */
const renderNode = ([tag, attributes]: IconNode[number]): string => {
  const attrs = Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${String(value)}"`)
    .join("");
  return `<${tag}${attrs}></${tag}>`;
};

/** lucide のアイコンの形状を、24 の格子・`stroke="currentColor"`・`aria-hidden="true"` の svg の文字にする */
export const iconSvg = (name: IconName): string => {
  const body = ICONS[name].map(renderNode).join("");
  return `<svg class="mdmark-diagram-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
};
