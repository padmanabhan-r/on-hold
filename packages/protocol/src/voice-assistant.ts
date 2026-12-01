// A voice assistant on the line is one step on the map (1 Dec 2026, from the
// real Apple and Marriott calls). The engine records the whole spoken
// exchange as one Prompt_Node with this reserved text, and the stage after it
// (a queue, a person, a keyed menu, a cut-off) hangs off it by a Wait_Action.
// The words themselves stay in the transcript. So every call through the same
// assistant merges into the same node, whatever it asked and whatever On Hold
// answered, and a saved route hands over to the live engine there.
import { sameText } from '@on-hold/menu-map';

export const VOICE_ASSISTANT_PROMPT = 'Voice assistant';

export function isVoiceAssistantPrompt(text: string): boolean {
  return sameText(text, VOICE_ASSISTANT_PROMPT);
}
