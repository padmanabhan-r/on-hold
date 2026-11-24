// Preparing a Path_Step before matching (design.md, "Preparing a Path_Step").
// - keys: checked and not changed; more than Max_Text_Length keys stops the
//   Merge at that step before anything else is prepared (Req 11.8).
// - text and phrase: trim(), then cut to Max_Text_Length code points.
// - Goal_Labels: trim(), toLowerCase(), cut, trim() again, duplicates removed.
// - Any cut marks the step for one max_text_length report (Req 11.4).
// - A Confidence or Time_Value of -0 becomes 0.
import { MAX_TEXT_LENGTH } from '../limits.ts';
import type { PreparedHeard } from '../node-id.ts';
import { codePointLength, cutToCodePoints } from '../text/code-points.ts';
import type { Action, PathStep, TimeValue } from '../types.ts';

export interface PreparedStep {
  readonly action: Action;
  readonly at: TimeValue;
  readonly heard: PreparedHeard;
  readonly confidence: number;
  readonly heardAt: TimeValue;
  readonly labels: readonly string[]; // cleaned, no duplicates, in the order given
  readonly textCut: boolean; // some text, phrase or label of the step was cut
}

// Req 11.8: the step's keys alone stop the Merge; its texts are not prepared.
export function hasTooManyKeys(action: Action): boolean {
  return action.kind === 'key' && action.keys.length > MAX_TEXT_LENGTH;
}

interface Cut {
  readonly text: string;
  readonly cut: boolean;
}

function cutText(text: string): Cut {
  return codePointLength(text) > MAX_TEXT_LENGTH
    ? { text: cutToCodePoints(text, MAX_TEXT_LENGTH), cut: true }
    : { text, cut: false };
}

function positiveZero(value: number): number {
  return value === 0 ? 0 : value;
}

function prepareAction(action: Action): { readonly action: Action; readonly cut: boolean } {
  switch (action.kind) {
    case 'connect':
    case 'wait':
      return { action: { kind: action.kind }, cut: false };
    case 'key':
      return { action: { kind: 'key', keys: action.keys }, cut: false };
    case 'speech': {
      const phrase = cutText(action.phrase.trim());
      return { action: { kind: 'speech', phrase: phrase.text }, cut: phrase.cut };
    }
  }
}

function prepareHeard(heard: PathStep['heard']): { readonly heard: PreparedHeard; readonly cut: boolean } {
  if (heard.kind === 'prompt') {
    const text = cutText(heard.text.trim());
    return { heard: { kind: 'prompt', text: text.text }, cut: text.cut };
  }
  if (heard.outcome === 'message') {
    const text = cutText(heard.text.trim());
    return { heard: { kind: 'outcome', outcome: 'message', text: text.text }, cut: text.cut };
  }
  return { heard: { kind: 'outcome', outcome: heard.outcome }, cut: false };
}

function prepareLabels(labels: readonly string[]): { readonly labels: readonly string[]; readonly cut: boolean } {
  const seen = new Set<string>();
  let anyCut = false;
  for (const label of labels) {
    const cut = cutText(label.trim().toLowerCase());
    anyCut ||= cut.cut;
    seen.add(cut.text.trim());
  }
  return { labels: [...seen], cut: anyCut };
}

export function prepareStep(step: PathStep): PreparedStep {
  const action = prepareAction(step.action);
  const heard = prepareHeard(step.heard);
  const labels = prepareLabels(step.heard.goalLabels);
  return {
    action: action.action,
    at: positiveZero(step.at),
    heard: heard.heard,
    confidence: positiveZero(step.heard.confidence),
    heardAt: positiveZero(step.heard.heardAt),
    labels: labels.labels,
    textCut: action.cut || heard.cut || labels.cut,
  };
}
