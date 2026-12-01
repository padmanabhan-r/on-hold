// toCallPath (design.md, "toCallPath"): the Call_Path so far, built from the
// Call_Events of one call in delivery order, for menu-map's Merge and Map_View.
import type { Action, CallPath, HeardItem, PathStep, TimeValue } from '@on-hold/menu-map';
import type { CallEvent } from './events.ts';
import { isVoiceAssistantPrompt } from './voice-assistant.ts';

// An on hold Call_Event has no Confidence of its own; being on hold is taken as certain.
const ON_HOLD_CONFIDENCE = 1;

interface Pending {
  readonly action: Action;
  readonly at: TimeValue;
}

// Returns null until a call started and then a menu heard Call_Event have arrived.
export function toCallPath(events: readonly CallEvent[]): CallPath | null {
  let companyId: string | null = null;
  let startedAt: TimeValue = 0;
  let goalLabels: readonly string[] = [];
  const steps: PathStep[] = [];
  let pending: Pending | null = null;
  let outcome: 'queue' | 'person' | null = null; // the outcome of the last step, once one is set

  // Closes a step with the pending Action, or a Wait_Action if none is pending.
  // The last step is a voice assistant: its further turns add no step.
  function inVoiceAssistant(): boolean {
    const last = steps[steps.length - 1];
    return last !== undefined && last.heard.kind === 'prompt' && isVoiceAssistantPrompt(last.heard.text);
  }

  function close(heard: HeardItem, at: TimeValue): void {
    steps.push({ action: pending?.action ?? { kind: 'wait' }, at: pending?.at ?? at, heard });
    pending = null;
  }

  for (const event of events) {
    // Once the user takes over, they press their own keys, which are never
    // sent or kept: the path stops where they took the line.
    if (event.type === 'user_took_over' && companyId !== null) break;
    if (event.type === 'call_started') {
      if (companyId !== null) continue;
      companyId = event.companyId;
      startedAt = event.at;
      goalLabels = [event.goalLabel];
      continue;
    }
    // Nothing is placed before the call started, and nothing follows an outcome
    // except a person replacing the queue.
    if (companyId === null || (outcome !== null && event.type !== 'person_detected')) continue;

    switch (event.type) {
      case 'menu_heard': {
        if (isVoiceAssistantPrompt(event.text) && inVoiceAssistant()) break;
        const heard: HeardItem = {
          kind: 'prompt',
          text: event.text,
          heardAt: event.at,
          confidence: event.confidence,
          goalLabels: [],
        };
        if (steps.length === 0) steps.push({ action: { kind: 'connect' }, at: startedAt, heard });
        else close(heard, event.at);
        break;
      }
      case 'key_pressed':
        if (steps.length > 0) pending = { action: { kind: 'key', keys: event.keys }, at: event.at };
        break;
      case 'speech_said':
        // A voice assistant's next stage hangs off it by a wait, whatever was said.
        if (inVoiceAssistant()) pending = { action: { kind: 'wait' }, at: event.at };
        else if (steps.length > 0) pending = { action: { kind: 'speech', phrase: event.text }, at: event.at };
        break;
      case 'on_hold':
        if (steps.length === 0) break;
        close(
          { kind: 'outcome', outcome: 'queue', heardAt: event.at, confidence: ON_HOLD_CONFIDENCE, goalLabels },
          event.at,
        );
        outcome = 'queue';
        break;
      case 'person_detected': {
        if (steps.length === 0 || outcome === 'person') break;
        const heard: HeardItem = {
          kind: 'outcome',
          outcome: 'person',
          heardAt: event.at,
          confidence: event.confidence,
          goalLabels,
        };
        const last = steps[steps.length - 1];
        // An outcome must be the last step (menu-map Req 2.7), so a person
        // after the hold replaces the queue outcome.
        if (outcome === 'queue' && last !== undefined) steps[steps.length - 1] = { ...last, heard };
        else close(heard, event.at);
        outcome = 'person';
        break;
      }
      default:
        break;
    }
  }

  if (companyId === null || steps.length === 0) return null;
  return { companyId, steps };
}
