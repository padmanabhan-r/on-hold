// Public exports of @on-hold/menu-map: only the names in design.md's function
// and type lists (Req 1.1, 3.1, 5.6, 11.1). Every exported value is frozen,
// the functions included, so no caller can hang state on them (Req 12.5).
import { branchStatus } from './branch-status.ts';
import { buildMapView } from './map-view.ts';
import { emptyTree, merge } from './merge.ts';
import { findRoute } from './route.ts';
import { loadTree } from './schema/load.ts';
import { serializeTree } from './schema/serialize.ts';
import { normalForm, sameText } from './text/normal-form.ts';
import { treesEqual } from './tree/equal.ts';

for (const fn of [
  branchStatus,
  buildMapView,
  emptyTree,
  findRoute,
  loadTree,
  merge,
  normalForm,
  sameText,
  serializeTree,
  treesEqual,
]) {
  Object.freeze(fn);
}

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
  MapView,
  MapViewAction,
  MapViewEdge,
  MapViewNode,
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
export {
  branchStatus,
  buildMapView,
  emptyTree,
  findRoute,
  loadTree,
  merge,
  normalForm,
  sameText,
  serializeTree,
  treesEqual,
};
