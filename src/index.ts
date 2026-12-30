// ここで export する関数・定数・型のみを公開する
// 公開の型は、markdown-it・sanitize-html の型を参照しない。利用側が、その型を入れずに型を検査できるようにするため
export type {
  MdmarkComment,
  MdmarkCommentDraft,
  MdmarkCommentStore,
  MdmarkCommentsHandle,
} from "./comments/spec.ts";
export type { MdmarkConfig } from "./config.ts";
export type {
  MdmarkChartDefinition,
  MdmarkParamDefinition,
} from "./diagram/definition.ts";
export type { DiffMode, DiffRevision, DiffSource } from "./diff/source.ts";
export { diffModes } from "./diff/source.ts";
export type {
  MdmarkExtension,
  MdmarkExtensionModule,
  MdmarkMarkArgs,
} from "./extensions.ts";
export { registerExtension } from "./extensions.ts";
export type {
  MdmarkAlias,
  MdmarkAliasDetail,
  MdmarkAliasProblem,
  MdmarkAliasSource,
  MdmarkAliasType,
} from "./knowledge/aliases.ts";
export { buildAliases } from "./knowledge/aliases.ts";
export type { MdmarkIndexIssue } from "./knowledge/check.ts";
export { checkIndex } from "./knowledge/check.ts";
export type {
  MdmarkIndex,
  MdmarkIndexDocTag,
  MdmarkIndexRelated,
  MdmarkRelationType,
} from "./knowledge/index-shape.ts";
export type {
  MdmarkAvoidedMatch,
  MdmarkMatch,
  MdmarkMatches,
  MdmarkMatchTarget,
} from "./knowledge/matches.ts";
export { collectMatches } from "./knowledge/matches.ts";
export type { MdmarkReferences } from "./knowledge/references.ts";
export { collectReferences } from "./knowledge/references.ts";
export type {
  FigureToMarkdown,
  MdmarkFigure,
  PureMarkdownOptions,
  PureMarkdownResult,
} from "./markdown/pure-markdown.ts";
export { toPureMarkdown } from "./markdown/pure-markdown.ts";
export { setDefaultTimeouts } from "./module-limit.ts";
export type {
  MdmarkColumnsChange,
  MdmarkRendered,
  MountHandle,
  MountOptions,
  RenderForMountOptions,
} from "./mount.ts";
export { mount, renderForMount } from "./mount.ts";
export { mountComments, mountView } from "./mount-parts.ts";
export { setPartModuleLoader } from "./part-modules.ts";
export { render } from "./render/index.ts";
export type { MdmarkIconNode } from "./shared/icon-node.logic.ts";
export type { StandardSchemaV1 } from "./standard-schema.ts";
export type { MdmarkViewHandle, MdmarkViewOptions } from "./views/spec.ts";

import type {
  MdmarkCommentDeleteDetail,
  MdmarkCommentEditRequestDetail,
  MdmarkCommentListElement,
  MdmarkCommentLocateDetail,
  MdmarkCommentRestoreDetail,
  MdmarkCommentsActionDetail,
  MdmarkCommentsSelectDetail,
} from "./comments/mdmark-comment-list.element.ts";
import type {
  MdmarkCommentEditDetail,
  MdmarkCommentQuoteDetail,
  MdmarkCommentRemoveDetail,
  MdmarkCommentsElement,
  MdmarkSelectionActionDetail,
} from "./comments/mdmark-comments.element.ts";
import type { MdmarkCommentDraft } from "./comments/spec.ts";

export type { MdmarkSelectionAction } from "./comments/spec.ts";

import type {
  MdmarkGraphElement,
  MdmarkParamChangeDetail,
  MdmarkParamGraphElement,
} from "./diagram/mdmark-graph.element.ts";
import { defineElements } from "./elements.ts";
import type {
  MdmarkMapElement,
  MdmarkNodeClickDetail,
} from "./map/mdmark-map.element.ts";
import type {
  MdmarkTableCellEditDetail,
  MdmarkTableElement,
  MdmarkTableRowAddDetail,
  MdmarkTableRowClickDetail,
} from "./table/mdmark-table.element.ts";
import type { MdmarkTableState } from "./table/mdmark-table.logic.ts";
import type {
  MdmarkViewElement,
  MdmarkViewItemClickDetail,
} from "./views/mdmark-view.element.ts";

export type {
  MdmarkCommentDeleteDetail,
  MdmarkCommentEditRequestDetail,
  MdmarkCommentListAction,
  MdmarkCommentListElement,
  MdmarkCommentListItem,
  MdmarkCommentListRenderBody,
  MdmarkCommentListRenderRow,
  MdmarkCommentLocateDetail,
  MdmarkCommentRestoreDetail,
  MdmarkCommentsActionDetail,
  MdmarkCommentsSelectDetail,
} from "./comments/mdmark-comment-list.element.ts";
export type {
  MdmarkCommentEditDetail,
  MdmarkCommentQuoteDetail,
  MdmarkCommentRemoveDetail,
  MdmarkCommentsElement,
  MdmarkSelectionActionDetail,
} from "./comments/mdmark-comments.element.ts";
export type {
  MdmarkGraphElement,
  MdmarkParamChangeDetail,
  MdmarkParamGraphElement,
} from "./diagram/mdmark-graph.element.ts";
export type {
  MdmarkMapElement,
  MdmarkNodeClickDetail,
} from "./map/mdmark-map.element.ts";
export type { MdmarkScrollPosition } from "./shared/scroll-position.logic.ts";
export type {
  MdmarkTableCellEditDetail,
  MdmarkTableElement,
  MdmarkTableRowAddDetail,
  MdmarkTableRowClickDetail,
} from "./table/mdmark-table.element.ts";
export type {
  MdmarkTableAddFeature,
  MdmarkTableColumn,
  MdmarkTableEditCaret,
  MdmarkTableFeatures,
  MdmarkTableRow,
  MdmarkTableState,
  MdmarkTableValidateKey,
  MdmarkTableValue,
} from "./table/mdmark-table.logic.ts";
export type {
  MdmarkViewElement,
  MdmarkViewItem,
  MdmarkViewItemClickDetail,
  MdmarkViewRenderCard,
} from "./views/mdmark-view.element.ts";
export type { MdmarkViewBoardColumn } from "./views/spec.ts";

declare global {
  interface HTMLElementTagNameMap {
    "mdmark-table": MdmarkTableElement;
    "mdmark-view": MdmarkViewElement;
    "mdmark-comments": MdmarkCommentsElement;
    "mdmark-comment-list": MdmarkCommentListElement;
    "mdmark-graph": MdmarkGraphElement;
    "mdmark-param-graph": MdmarkParamGraphElement;
    "mdmark-map": MdmarkMapElement;
  }
  interface HTMLElementEventMap {
    "mdmark-row-click": CustomEvent<MdmarkTableRowClickDetail>;
    "mdmark-cell-edit": CustomEvent<MdmarkTableCellEditDetail>;
    "mdmark-row-add": CustomEvent<MdmarkTableRowAddDetail>;
    "mdmark-table-state": CustomEvent<MdmarkTableState>;
    "mdmark-item-click": CustomEvent<MdmarkViewItemClickDetail>;
    "mdmark-comment-save": CustomEvent<MdmarkCommentDraft>;
    "mdmark-comment-edit": CustomEvent<MdmarkCommentEditDetail>;
    "mdmark-comment-remove": CustomEvent<MdmarkCommentRemoveDetail>;
    "mdmark-comment-quote": CustomEvent<MdmarkCommentQuoteDetail>;
    "mdmark-selection-action": CustomEvent<MdmarkSelectionActionDetail>;
    "mdmark-param-change": CustomEvent<MdmarkParamChangeDetail>;
    "mdmark-node-click": CustomEvent<MdmarkNodeClickDetail>;
    "mdmark-comments-select": CustomEvent<MdmarkCommentsSelectDetail>;
    "mdmark-comments-action": CustomEvent<MdmarkCommentsActionDetail>;
    "mdmark-comment-locate": CustomEvent<MdmarkCommentLocateDetail>;
    "mdmark-comment-delete": CustomEvent<MdmarkCommentDeleteDetail>;
    "mdmark-comment-edit-request": CustomEvent<MdmarkCommentEditRequestDetail>;
    "mdmark-comment-restore": CustomEvent<MdmarkCommentRestoreDetail>;
  }
}

declare const __MDMARK_VERSION__: string;

/** ビルドで埋めたバージョン（`v{MAJOR}.{MINOR}.{PATCH}`）を返却する */
export const version = (): string => {
  return __MDMARK_VERSION__;
};
export type { PageSettings as MdmarkPageSettings } from "./config.ts";

defineElements();
