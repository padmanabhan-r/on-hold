// Public types of the menu tree, the call path, errors and reports (Req 1.1, 2.1 to 2.3).

export type NodeId = string; // 32 lowercase hex characters
export type TimeValue = number; // whole milliseconds, 0 to 2^53 - 1
export type OutcomeKind = 'queue' | 'person' | 'message' | 'cut_off' | 'unknown';

export type Action =
  | { readonly kind: 'connect' }
  | { readonly kind: 'key'; readonly keys: string } // '0'-'9', '*', '#'
  | { readonly kind: 'speech'; readonly phrase: string }
  | { readonly kind: 'wait' };
export type RouteAction = Exclude<Action, { readonly kind: 'connect' }>;

interface HeardBase {
  readonly heardAt: TimeValue;
  readonly confidence: number; // 0 to 1
  readonly goalLabels: readonly string[];
}
export type HeardItem =
  | (HeardBase & { readonly kind: 'prompt'; readonly text: string })
  | (HeardBase & { readonly kind: 'outcome'; readonly outcome: 'message'; readonly text: string })
  | (HeardBase & { readonly kind: 'outcome'; readonly outcome: Exclude<OutcomeKind, 'message'> });

export interface PathStep {
  readonly action: Action;
  readonly at: TimeValue; // when the Action was taken
  readonly heard: HeardItem;
}
export interface CallPath {
  readonly companyId: string;
  readonly steps: readonly PathStep[];
}

interface StoredHearing {
  readonly id: NodeId;
  readonly confidence: number;
  readonly heardAt: TimeValue;
  readonly labels: readonly string[]; // trimmed, lower case, ascending code-unit order
}
export type MenuNode =
  | { readonly kind: 'start'; readonly id: NodeId }
  | (StoredHearing & { readonly kind: 'prompt'; readonly text: string })
  | (StoredHearing & { readonly kind: 'outcome'; readonly outcome: 'message'; readonly text: string })
  | (StoredHearing & { readonly kind: 'outcome'; readonly outcome: Exclude<OutcomeKind, 'message'> });

export interface MenuEdge {
  readonly parent: NodeId;
  readonly child: NodeId;
  readonly action: Action;
  readonly firstHeard: TimeValue; // earliest Path_Step `at` merged through this Branch (not heardAt)
  readonly lastConfirmed: TimeValue; // latest Path_Step `at` merged through this Branch (not heardAt)
}

export interface MenuTree {
  readonly companyId: string;
  readonly nodes: readonly MenuNode[]; // canonical order, Start_Node first
  readonly edges: readonly MenuEdge[]; // same order as their child nodes
}

// Req 1.12 rules (a) to (f), in the order they are checked.
export type CompanyIdRule =
  | 'empty' // (a)
  | 'too_long' // (b)
  | 'bad_character' // (c)
  | 'must_start_with_letter' // (d)
  | 'ends_with_hyphen' // (e)
  | 'double_hyphen'; // (f)
export interface CompanyIdError {
  readonly code: 'invalid_company_id';
  readonly rule: CompanyIdRule;
}

export type PathError =
  | { readonly code: 'empty_path' | 'company_mismatch'; readonly stepIndex: null }
  | (CompanyIdError & { readonly stepIndex: null })
  | {
      readonly code:
        | 'malformed_step' // a value outside the declared types (JS callers)
        | 'misplaced_connect' // Req 2.6
        | 'outcome_not_last' // Req 2.7
        | 'invalid_keys' // Req 2.8
        | 'empty_text' // Req 2.9
        | 'invalid_confidence' // Req 2.10
        | 'invalid_time' // Req 2.11
        | 'time_order' // Req 2.12
        | 'not_in_tree'; // Map_View only, Req 8.6
      readonly stepIndex: number;
    };

export type LimitName = 'max_depth' | 'max_children' | 'max_text_length' | 'max_labels' | 'max_nodes';
export interface LimitReport {
  readonly limit: LimitName;
  readonly value: number;
  readonly stepIndex: number;
}
// Not a Limit_Report (Req 4.6, 11.9).
export interface CollisionReport {
  readonly nodeId: NodeId;
  readonly stepIndex: number;
}

export interface MergeOk {
  readonly tree: MenuTree;
  readonly limitReports: readonly LimitReport[]; // rising stepIndex, then LIMIT_REPORT_ORDER
  readonly collision: CollisionReport | null;
}

// Req 11.9: fixed order of reports for the same Path_Step.
export const LIMIT_REPORT_ORDER: readonly LimitName[] = Object.freeze([
  'max_text_length',
  'max_labels',
  'max_depth',
  'max_children',
  'max_nodes',
] as const);

// Branch_Status_Function (Req 5.6, 5.8). Status is computed, never stored (Req 5.5).
export interface BranchStatus {
  readonly status: 'current' | 'superseded';
  readonly firstHeard: TimeValue;
  readonly lastConfirmed: TimeValue;
}
export interface BranchStatusError {
  readonly code: 'unknown_node' | 'start_node';
  readonly nodeId: string;
}

// Route_Finder (Req 6, 7).
export interface SavedRoute {
  readonly kind: 'saved';
  readonly targetNodeId: NodeId;
  readonly actions: readonly RouteAction[];
  readonly lastConfirmed: TimeValue;
  readonly trustScore: number;
  readonly keysAndWaitsOnly: boolean; // Req 6.6
}
export interface NoRoute {
  readonly kind: 'none';
  readonly reason: 'no_matching_goal' | 'only_superseded';
}
export type RouteResult = SavedRoute | NoRoute;
export type RouteError = { readonly code: 'invalid_goal_label' } | { readonly code: 'invalid_time' };

// Map_View (Req 8). Every field is a string, a finite number, a boolean, null,
// an array or a plain object: no undefined values and no optional fields (Req 8.8).
export type MapViewAction =
  | { readonly kind: 'connect' }
  | { readonly kind: 'wait' }
  | { readonly kind: 'key'; readonly keys: string }
  | { readonly kind: 'speech'; readonly phrase: string };
export interface MapViewNode {
  readonly id: NodeId;
  readonly parentId: NodeId | null;
  readonly kind: 'start' | 'prompt' | 'outcome';
  readonly outcome: OutcomeKind | null; // Outcome_Nodes only
  readonly text: string | null; // prompt text or message text
  readonly confidence: number | null; // Prompt_Nodes only (Req 8.1)
  readonly labels: readonly string[];
  readonly depth: number;
  readonly active: boolean;
  readonly here: boolean; // the Node the call is at now
}
export interface MapViewEdge {
  readonly parentId: NodeId;
  readonly childId: NodeId;
  readonly action: MapViewAction;
  readonly firstHeard: TimeValue;
  readonly lastConfirmed: TimeValue;
  readonly status: 'current' | 'superseded';
  readonly active: boolean;
}
export interface MapView {
  readonly companyId: string;
  readonly nodes: readonly MapViewNode[];
  readonly edges: readonly MapViewEdge[];
}
export type ShapeReason =
  | 'missing_field'
  | 'unknown_field'
  | 'duplicate_field'
  | 'wrong_type'
  | 'out_of_range' // Confidence, time
  | 'invalid_company_id' // Req 1.12; names the field, not the rule
  | 'invalid_keys'
  | 'empty_text'
  | 'label_not_clean'
  | 'duplicate_label'
  | 'unknown_outcome'
  | 'text_not_allowed';
export type TreeRule =
  | 'duplicate_node_id'
  | 'unknown_node'
  | 'start_count'
  | 'start_has_parent'
  | 'no_parent'
  | 'two_parents'
  | 'cycle'
  | 'outcome_has_children'
  | 'misplaced_connect'
  | 'first_heard_after_last_confirmed'
  | 'matching_siblings'
  | 'node_id_mismatch';
export type LoadError =
  | { readonly code: 'invalid_json'; readonly offset: number }
  | { readonly code: 'missing_version' }
  | { readonly code: 'unsupported_version'; readonly version: number }
  | { readonly code: 'invalid_shape'; readonly path: readonly (string | number)[]; readonly reason: ShapeReason }
  | { readonly code: 'invalid_tree'; readonly rule: TreeRule; readonly nodeId: NodeId }
  | { readonly code: 'limit_exceeded'; readonly limit: LimitName; readonly value: number };
