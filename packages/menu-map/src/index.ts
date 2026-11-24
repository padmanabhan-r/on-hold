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
  OutcomeKind,
  PathError,
  PathStep,
  RouteAction,
  ShapeReason,
  TimeValue,
  TreeRule,
} from './types.ts';
export { normalForm, sameText } from './text/normal-form.ts';
export { emptyTree, merge } from './merge.ts';
export { treesEqual } from './tree/equal.ts';
