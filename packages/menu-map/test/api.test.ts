// The public API (Req 1.1, 2.1 to 2.3, 3.1, 5.6, 10.13, 11.1; design.md,
// "Components and Interfaces").
import { describe, expect, expectTypeOf, it } from 'vitest';
import * as api from '../src/index.ts';
import type {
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
  Result,
  RouteAction,
  RouteError,
  RouteResult,
  SavedRoute,
  ShapeReason,
  TimeValue,
  TreeRule,
} from '../src/index.ts';

const VALUES = [
  'CURRENT_SCHEMA_VERSION',
  'LIMIT_REPORT_ORDER',
  'MAX_CHILDREN',
  'MAX_DEPTH',
  'MAX_LABELS',
  'MAX_NODES',
  'MAX_TEXT_LENGTH',
  'TRUST_HALF_AGE_MS',
  'branchStatus',
  'buildMapView',
  'emptyTree',
  'findRoute',
  'loadTree',
  'merge',
  'normalForm',
  'sameText',
  'serializeTree',
  'treesEqual',
];

describe('the public API', () => {
  it('exports exactly the names in design.md', () => {
    expect(Object.keys(api).sort()).toEqual([...VALUES].sort());
  });

  it('freezes every exported value, the functions included', () => {
    for (const [name, value] of Object.entries(api)) expect([name, Object.isFrozen(value)]).toEqual([name, true]);
  });

  it('exports each Limit as a whole number of at least 1 (Req 11.1)', () => {
    for (const limit of [api.MAX_DEPTH, api.MAX_CHILDREN, api.MAX_TEXT_LENGTH, api.MAX_LABELS, api.MAX_NODES]) {
      expect(Number.isInteger(limit) && limit >= 1).toBe(true);
    }
  });

  it('sets the Current_Schema_Version to 1 (Req 10.13)', () => {
    expect(api.CURRENT_SCHEMA_VERSION).toBe(1);
  });

  it('lists the same-step report order of Req 11.9', () => {
    expect(api.LIMIT_REPORT_ORDER).toEqual(['max_text_length', 'max_labels', 'max_depth', 'max_children', 'max_nodes']);
  });

  it('exports the tree, path, error and result types (Req 1.1, 2.1 to 2.3)', () => {
    const step: PathStep = {
      action: { kind: 'connect' },
      at: 0,
      heard: { kind: 'prompt', text: 'press one', heardAt: 0, confidence: 1, goalLabels: [] },
    };
    const path: CallPath = { companyId: 'company-a', steps: [step] };
    expect(path.steps).toHaveLength(1);

    expectTypeOf<CallPath['steps']>().toEqualTypeOf<readonly PathStep[]>();
    expectTypeOf<PathStep['action']>().toEqualTypeOf<Action>();
    expectTypeOf<PathStep['heard']>().toEqualTypeOf<HeardItem>();
    expectTypeOf<MenuTree['nodes']>().toEqualTypeOf<readonly MenuNode[]>();
    expectTypeOf<MenuTree['edges']>().toEqualTypeOf<readonly MenuEdge[]>();
    expectTypeOf<NodeId>().toEqualTypeOf<string>();
    expectTypeOf<TimeValue>().toEqualTypeOf<number>();
    expectTypeOf<OutcomeKind>().toEqualTypeOf<'queue' | 'person' | 'message' | 'cut_off' | 'unknown'>();
    expectTypeOf<RouteAction>().toEqualTypeOf<Exclude<Action, { readonly kind: 'connect' }>>();
    expectTypeOf<CompanyIdError['rule']>().toEqualTypeOf<CompanyIdRule>();
    expectTypeOf<LimitReport['limit']>().toEqualTypeOf<LimitName>();
    expectTypeOf<MergeOk['collision']>().toEqualTypeOf<CollisionReport | null>();
    expectTypeOf<RouteResult>().toEqualTypeOf<SavedRoute | NoRoute>();
    expectTypeOf<MapView['nodes']>().toEqualTypeOf<readonly MapViewNode[]>();
    expectTypeOf<MapView['edges']>().toEqualTypeOf<readonly MapViewEdge[]>();
    expectTypeOf<MapViewEdge['action']>().toEqualTypeOf<MapViewAction>();
    expectTypeOf<Extract<LoadError, { readonly code: 'invalid_shape' }>['reason']>().toEqualTypeOf<ShapeReason>();
    expectTypeOf<Extract<LoadError, { readonly code: 'invalid_tree' }>['rule']>().toEqualTypeOf<TreeRule>();
  });

  it('gives every exported function the signature in design.md (Req 3.1, 5.6)', () => {
    expectTypeOf(api.emptyTree).toEqualTypeOf<(companyId: string) => Result<MenuTree, CompanyIdError>>();
    expectTypeOf(api.merge).toEqualTypeOf<(tree: MenuTree, path: CallPath) => Result<MergeOk, PathError>>();
    expectTypeOf(api.normalForm).toEqualTypeOf<(text: string) => string>();
    expectTypeOf(api.sameText).toEqualTypeOf<(a: string, b: string) => boolean>();
    expectTypeOf(api.branchStatus).toEqualTypeOf<
      (tree: MenuTree, childId: NodeId) => Result<BranchStatus, BranchStatusError>
    >();
    expectTypeOf(api.findRoute).toEqualTypeOf<
      (tree: MenuTree, goalLabel: string, now: TimeValue) => Result<RouteResult, RouteError>
    >();
    expectTypeOf(api.buildMapView).toEqualTypeOf<(tree: MenuTree, activePath?: CallPath) => Result<MapView, PathError>>();
    expectTypeOf(api.serializeTree).toEqualTypeOf<(tree: MenuTree) => string>();
    expectTypeOf(api.loadTree).toEqualTypeOf<(text: string) => Result<MenuTree, LoadError>>();
    expectTypeOf(api.treesEqual).toEqualTypeOf<(a: MenuTree, b: MenuTree) => boolean>();

    // The Text_Matcher returns only "same" or "not same" (Req 3.1).
    expect(api.sameText('Press one.', 'press 1')).toBe(true);
    expect(api.sameText('press 1', 'press 2')).toBe(false);
  });
});
