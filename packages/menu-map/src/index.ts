// Public exports of @on-hold/menu-map. Each module task adds its names here.
export {
  CURRENT_SCHEMA_VERSION,
  MAX_CHILDREN,
  MAX_DEPTH,
  MAX_LABELS,
  MAX_NODES,
  MAX_TEXT_LENGTH,
  TRUST_HALF_AGE_MS,
} from './limits.ts';
export type { Result } from './result.ts';
export { LIMIT_REPORT_ORDER } from './types.ts';
export type {
  Action,
  BranchStatus,
  BranchStatusError,
  CallPath,
  CollisionReport,
  CompanyIdError,
  CompanyIdRule,
  HeardItem,
  LimitName,
  LimitReport,
  LoadError,
  MenuEdge,
  MenuNode,
  MenuTree,
  MergeOk,
  NodeId,
  NoRoute,
  OutcomeKind,
  PathError,
  PathStep,
  RouteAction,
  RouteError,
  RouteResult,
  SavedRoute,
  ShapeReason,
  TimeValue,
  TreeRule,
} from './types.ts';
export { normalForm, sameText } from './text/normal-form.ts';
export { emptyTree, merge } from './merge.ts';
export { treesEqual } from './tree/equal.ts';
export { branchStatus } from './branch-status.ts';
export { findRoute } from './route.ts';
