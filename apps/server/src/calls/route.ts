// A Saved_Route turned into Send_Digits (call-engine Req 5.8, 5.9; design.md,
// "SendDigits pattern"). Pure.
//
// The route is used when its Trust_Score is at least Route_Trust_Threshold and
// it starts with Key_Actions. A route that later needs speech (the demo asks
// what the refund is for) sends only its leading keys and hands over at that
// prompt, which the engine then answers live (owner, 1 Dec 2026). Each key is sent after a run
// of `W` (1 s) pauses sized from the saved tree: the time from the Action
// before it to the moment its prompt was first heard, rounded up, plus one
// second so the menu's Gather exists. The demo helpline nests its prompts in
// a barge-in Gather, so a key that lands while the prompt plays is taken.
// Twilio starts sending about 1.7 s after the far end answers (press-keys
// spike: `WWWWWWW` + key logged 8.76–8.81 s after answer), which adds margin.
// https://www.twilio.com/docs/voice/api/call-resource (SendDigits: at most 32
// of 0-9, A-D, #, *, w and W)
import { findRoute, type Action, type MenuEdge, type MenuNode, type MenuTree, type PathStep, type TimeValue } from '@on-hold/menu-map';
import { ROUTE_TRUST_THRESHOLD, SEND_DIGITS_MAX, type SavedRouteRun } from './state.ts';

export type { SavedRouteRun };

const MAX_PAUSE_S = 15; // a longer gap means the saved times don't belong together
const MARGIN_S = 1;

interface Hop {
  readonly edge: MenuEdge;
  readonly node: MenuNode;
}

function hopsTo(tree: MenuTree, target: string): Hop[] | null {
  const parentEdge = new Map(tree.edges.map((edge) => [edge.child, edge]));
  const nodes = new Map(tree.nodes.map((node) => [node.id, node]));
  const hops: Hop[] = [];
  for (let id = target; ; ) {
    const node = nodes.get(id);
    if (node === undefined) return null;
    if (node.kind === 'start') break;
    const edge = parentEdge.get(id);
    if (edge === undefined) return null;
    hops.unshift({ edge, node });
    id = edge.parent;
  }
  return hops;
}

// The seconds of pause before each key, or null when the saved times don't
// fit (a prompt missing, a gap too long, or more than 32 characters).
function pauses(hops: readonly Hop[]): number[] | null {
  // hops: connect → prompt, key → prompt, …, key → outcome. Key i answers prompt i.
  const result: number[] = [];
  for (let i = 1; i < hops.length; i += 1) {
    const prompt = hops[i - 1];
    const key = hops[i];
    if (prompt === undefined || key === undefined || prompt.node.kind !== 'prompt' || key.edge.action.kind !== 'key') return null;
    const gapMs = prompt.node.heardAt - prompt.edge.lastConfirmed;
    if (gapMs < 0 || gapMs > MAX_PAUSE_S * 1000) return null;
    result.push(Math.max(1, Math.ceil(gapMs / 1000)) + MARGIN_S);
  }
  return result;
}

export function planRoute(tree: MenuTree | null, goalLabel: string, nowMs: TimeValue): SavedRouteRun | null {
  if (tree === null) return null;
  const found = findRoute(tree, goalLabel, nowMs);
  if (!found.ok || found.value.kind !== 'saved') return null;
  const route = found.value;
  if (route.trustScore < ROUTE_TRUST_THRESHOLD || route.actions.length === 0) return null;
  const allHops = hopsTo(tree, route.targetNodeId);
  if (allHops === null || allHops[0]?.edge.action.kind !== 'connect') return null;
  // Up to the first Action that is not a key: the prompt it answers is where
  // the route hands over.
  const firstOther = allHops.findIndex((hop, i) => i > 0 && hop.edge.action.kind !== 'key');
  const hops = firstOther === -1 ? allHops : allHops.slice(0, firstOther);
  const handOver = firstOther === -1 ? null : hops[hops.length - 1]?.node;
  if (handOver !== null && (handOver === undefined || handOver.kind !== 'prompt' || hops.length < 2)) return null;
  const waits = pauses(hops);
  if (waits === null) return null;
  const keys = hops.slice(1).map((hop) => (hop.edge.action.kind === 'key' ? hop.edge.action.keys : ''));
  const sendDigits = keys.map((k, i) => 'W'.repeat(waits[i] ?? 1) + k).join('');
  if (sendDigits.length > SEND_DIGITS_MAX || !/^[0-9*#W]+$/.test(sendDigits)) return null;
  // The prompts the keys answer; a hand-over prompt is left for the engine.
  const prompts = hops.slice(0, -1).flatMap((hop) => (hop.node.kind === 'prompt' ? [hop.node.text] : []));
  // The route's Path_Steps up to its last prompt, and its last key, timed
  // from the answer (0) as the pauses send them.
  const steps: PathStep[] = [];
  let actionAt = 0;
  for (let i = 0; i < hops.length - 1; i += 1) {
    const hop = hops[i];
    if (hop === undefined || hop.node.kind !== 'prompt') return null;
    const gapMs = hop.node.heardAt - hop.edge.lastConfirmed;
    const action: Action = i === 0 ? { kind: 'connect' } : hop.edge.action;
    steps.push({
      action,
      at: actionAt,
      heard: { kind: 'prompt', text: hop.node.text, heardAt: actionAt + gapMs, confidence: hop.node.confidence, goalLabels: [] },
    });
    actionAt += (waits[i] ?? 1) * 1000;
  }
  const lastAction = hops[hops.length - 1]?.edge.action;
  if (lastAction === undefined) return null;
  return {
    sendDigits,
    prompts,
    steps,
    lastKey: { action: lastAction, at: actionAt },
    continueAt: handOver === null || handOver === undefined || handOver.kind !== 'prompt' ? null : handOver.text,
  };
}

// The route's steps moved from the answer (0) to the call's own clock.
export function shiftSteps(steps: readonly PathStep[], byMs: TimeValue): PathStep[] {
  return steps.map((step) => ({ ...step, at: step.at + byMs, heard: { ...step.heard, heardAt: step.heard.heardAt + byMs } }));
}
