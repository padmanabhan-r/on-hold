// The four read-only tools of the on-hold-calls MCP server. Each takes the
// call sources and its arguments and answers with plain text, or an error
// message the agent can act on. Nothing here writes, dials or reads the network.
import {
  branchStatus,
  emptyTree,
  findRoute,
  merge,
  type MenuEdge,
  type MenuNode,
  type MenuTree,
  type RouteAction,
} from '../../../packages/menu-map/src/index.ts';
import { parseMenuOptions, toCallPath } from '../../../packages/protocol/src/index.ts';
import type { CallSource, Company, SourceCall } from './source.ts';

export type ToolResult = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly text: string };

const ok = (text: string): ToolResult => ({ ok: true, text });
const fail = (text: string): ToolResult => ({ ok: false, text });

function allCalls(sources: readonly CallSource[]): SourceCall[] {
  return sources.flatMap((source) => source.calls());
}

function findCompany(sources: readonly CallSource[], companyId: string): Company | undefined {
  return sources.flatMap((source) => source.companies()).find((company) => company.id === companyId);
}

function knownCompanies(sources: readonly CallSource[]): string {
  return sources
    .flatMap((source) => source.companies())
    .map((company) => company.id)
    .join(', ');
}

function companyLine(company: Company): string {
  return `${company.name} (${company.id})${company.fictional ? ', a fictional company' : ''}`;
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function quoteText(text: string): string {
  return `"${text}"`;
}

// list_calls
export function listCalls(sources: readonly CallSource[], companyId?: string): ToolResult {
  if (companyId !== undefined && findCompany(sources, companyId) === undefined) {
    return fail(`No company ${quoteText(companyId)}. Known companies: ${knownCompanies(sources)}.`);
  }
  const calls = allCalls(sources).filter((call) => companyId === undefined || call.companyId === companyId);
  const sourceNames = sources.map((source) => source.name).join(', ');
  const lines = [`${calls.length} call(s) from ${sourceNames}:`];
  for (const call of calls) {
    const when = call.recordedOn ?? 'scripted, no date';
    const kind = call.callEvents === null ? 'heard lines' : 'call events';
    lines.push(
      `- ${call.id}: ${call.title}. Company ${call.companyId}; ${when}; ${seconds(call.durationMs)}; ` +
        `${call.events.length} ${kind}.`,
    );
  }
  return ok(lines.join('\n'));
}

// call_events
export function callEvents(sources: readonly CallSource[], callId: string): ToolResult {
  const call = allCalls(sources).find((candidate) => candidate.id === callId);
  if (call === undefined) {
    const ids = allCalls(sources)
      .map((candidate) => candidate.id)
      .join(', ');
    return fail(`No call ${quoteText(callId)}. Known calls: ${ids}.`);
  }
  const width = Math.max(...call.events.map((event) => event.type.length));
  const lines = [`${call.id}: ${call.title}. ${call.events.length} events; times from the start of the call.`];
  for (const event of call.events) {
    lines.push(`${seconds(event.atMs).padStart(8)}  ${event.type.padEnd(width)}  ${event.detail}`);
  }
  return ok(lines.join('\n'));
}

interface BuiltTree {
  readonly tree: MenuTree;
  readonly merged: number; // calls merged into the tree
  readonly skipped: number; // calls with no Call_Events or no Call_Path
  readonly goals: readonly string[]; // goal labels from call started, latest last
}

// The company's menu tree: every call with Call_Events, turned into a Call_Path
// and merged in the order the sources list them.
function buildTree(sources: readonly CallSource[], companyId: string): BuiltTree | string {
  const empty = emptyTree(companyId);
  if (!empty.ok) return `${quoteText(companyId)} is not a valid company id (${empty.error.rule}).`;
  let tree = empty.value;
  let merged = 0;
  let skipped = 0;
  const goals: string[] = [];
  for (const call of allCalls(sources)) {
    if (call.companyId !== companyId) continue;
    const path = call.callEvents === null ? null : toCallPath(call.callEvents);
    if (path === null) {
      skipped += 1;
      continue;
    }
    const result = merge(tree, path);
    if (!result.ok) return `Call ${call.id} could not be merged (${result.error.code}).`;
    tree = result.value.tree;
    merged += 1;
    for (const event of call.callEvents ?? []) if (event.type === 'call_started') goals.push(event.goalLabel);
  }
  return { tree, merged, skipped, goals };
}

function actionText(action: MenuEdge['action'] | RouteAction): string {
  switch (action.kind) {
    case 'connect':
      return 'connect';
    case 'key':
      return `key ${action.keys}`;
    case 'speech':
      return `say ${quoteText(action.phrase)}`;
    case 'wait':
      return 'wait';
  }
}

// Connect first, then keys in key order, then speech, then wait.
function actionOrder(edge: MenuEdge): string {
  const rank = { connect: '0', key: '1', speech: '2', wait: '3' }[edge.action.kind];
  const detail = edge.action.kind === 'key' ? edge.action.keys : edge.action.kind === 'speech' ? edge.action.phrase : '';
  return `${rank}${detail}`;
}

function nodeText(node: MenuNode): string {
  if (node.kind === 'start') return 'start';
  const labels = node.labels.length > 0 ? ` [${node.labels.join(', ')}]` : '';
  if (node.kind === 'prompt') return `menu ${quoteText(node.text)}${labels}`;
  const message = node.outcome === 'message' ? ` ${quoteText(node.text)}` : '';
  return `outcome ${node.outcome}${message}${labels}`;
}

// menu_tree
export function menuTree(sources: readonly CallSource[], companyId: string): ToolResult {
  const company = findCompany(sources, companyId);
  if (company === undefined) return fail(`No company ${quoteText(companyId)}. Known companies: ${knownCompanies(sources)}.`);
  const built = buildTree(sources, companyId);
  if (typeof built === 'string') return fail(built);
  const { tree } = built;
  const nodes = new Map(tree.nodes.map((node) => [node.id, node]));
  const children = new Map<string, MenuEdge[]>();
  for (const edge of tree.edges) children.set(edge.parent, [...(children.get(edge.parent) ?? []), edge]);
  const skipped = built.skipped > 0 ? `; ${built.skipped} call(s) without call events left out` : '';
  const lines = [
    `Menu tree for ${companyLine(company)}, merged from ${built.merged} call(s)${skipped}.`,
    `${tree.nodes.length} nodes. Each line: the action taken, what it led to, its confidence and branch status.`,
  ];
  const start = tree.nodes[0];
  if (start === undefined) return ok(lines.join('\n'));
  lines.push('start');
  const walk = (parentId: string, depth: number): void => {
    const edges = [...(children.get(parentId) ?? [])].sort((a, b) => (actionOrder(a) < actionOrder(b) ? -1 : 1));
    for (const edge of edges) {
      const node = nodes.get(edge.child);
      if (node === undefined || node.kind === 'start') continue;
      const status = branchStatus(tree, node.id);
      const statusText = status.ok ? status.value.status : 'unknown';
      const indent = '  '.repeat(depth);
      lines.push(
        `${indent}${actionText(edge.action)} -> ${nodeText(node)} (confidence ${node.confidence.toFixed(2)}, ${statusText})`,
      );
      if (node.kind === 'prompt') {
        const taken = new Set(
          (children.get(node.id) ?? []).flatMap((child) => (child.action.kind === 'key' ? [child.action.keys] : [])),
        );
        const options = parseMenuOptions(node.text);
        if (options.length > 0) {
          const listed = options.map((option) => `${option.key} ${option.label}${taken.has(option.key) ? ' (taken)' : ''}`);
          lines.push(`${indent}  offers: ${listed.join('; ')}`);
        }
      }
      walk(node.id, depth + 1);
    }
  };
  walk(start.id, 1);
  return ok(lines.join('\n'));
}

const OUTCOME_TEXT = {
  queue: 'the hold queue',
  person: 'a person',
  message: 'a recorded message',
  cut_off: 'a cut-off line',
  unknown: 'an unknown end',
} as const;

function reachedText(node: Exclude<MenuNode, { readonly kind: 'start' }>): string {
  const what = node.kind === 'prompt' ? `the menu ${quoteText(node.text)}` : OUTCOME_TEXT[node.outcome];
  return node.labels.length > 0 ? `${what}, labelled ${node.labels.join(', ')}` : what;
}

// The label a prompt gives a key, read from the prompt's text.
function keyLabel(prompt: MenuNode | undefined, keys: string): string | null {
  if (prompt === undefined || prompt.kind !== 'prompt') return null;
  return parseMenuOptions(prompt.text).find((option) => option.key === keys)?.label ?? null;
}

// saved_route
export function savedRoute(sources: readonly CallSource[], companyId: string, goal?: string): ToolResult {
  const company = findCompany(sources, companyId);
  if (company === undefined) return fail(`No company ${quoteText(companyId)}. Known companies: ${knownCompanies(sources)}.`);
  const built = buildTree(sources, companyId);
  if (typeof built === 'string') return fail(built);
  const { tree } = built;
  const goalLabel = goal ?? built.goals.at(-1);
  if (goalLabel === undefined) return fail(`No goal given, and no call to ${companyId} names one.`);
  // The route does not depend on `now`, only its Trust_Score does (menu-map
  // Req 6.13). The recorded calls carry no date, so trust is read at the
  // route's own Last_Confirmed: no age is counted.
  const first = findRoute(tree, goalLabel, 0);
  if (!first.ok) return fail(`${quoteText(goalLabel)} is not a valid goal (${first.error.code}).`);
  const found = first.value.kind === 'saved' ? findRoute(tree, goalLabel, first.value.lastConfirmed) : first;
  if (!found.ok) return fail(`${quoteText(goalLabel)} is not a valid goal (${found.error.code}).`);
  const route = found.value;
  if (route.kind === 'none') {
    const why =
      route.reason === 'only_superseded'
        ? 'every branch that reached it has been superseded since'
        : 'no call has reached a node with that label';
    return ok(`No saved route to ${quoteText(goalLabel)} for ${companyLine(company)}: ${why}.`);
  }
  const nodes = new Map(tree.nodes.map((node) => [node.id, node]));
  const parentEdge = new Map(tree.edges.map((edge) => [edge.child, edge]));
  const hops: { edge: MenuEdge; node: MenuNode }[] = [];
  for (let id = route.targetNodeId; ; ) {
    const node = nodes.get(id);
    const edge = parentEdge.get(id);
    if (node === undefined || edge === undefined) break;
    hops.unshift({ edge, node });
    id = edge.parent;
  }
  const keys = route.actions.flatMap((action) => (action.kind === 'key' ? [action.keys] : []));
  const steps = hops.flatMap((hop) => {
    if (hop.edge.action.kind === 'connect') return [];
    const label = hop.edge.action.kind === 'key' ? keyLabel(nodes.get(hop.edge.parent), hop.edge.action.keys) : null;
    return [label === null ? actionText(hop.edge.action) : `${actionText(hop.edge.action)} for ${label}`];
  });
  const target = nodes.get(route.targetNodeId);
  const reached = target === undefined || target.kind === 'start' ? 'the goal' : reachedText(target);
  const pressText = keys.length > 0 ? `press ${keys.join(', then ')}` : 'no key presses';
  return ok(
    [
      `Saved route to ${quoteText(goalLabel)} for ${companyLine(company)}: ${pressText}.`,
      `Reason: ${steps.join(', then ')}, which reached ${reached}.`,
      `Keys: ${keys.join(' ') || 'none'}. Actions: ${route.actions.map(actionText).join(', ')}. Keys and waits only: ${route.keysAndWaitsOnly ? 'yes' : 'no'}.`,
      `Trust: ${route.trustScore.toFixed(2)}, the lowest confidence on the route, read at its last confirmation ` +
        `(the recorded calls carry no date, so no age is counted).`,
    ].join('\n'),
  );
}
