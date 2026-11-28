// Plain words for map things, shared by the map, its head line and the Map_List.
import type { HeardItem, MapViewAction, OutcomeKind } from '@on-hold/menu-map';

export const OUTCOME_WORDS: Readonly<Record<OutcomeKind, string>> = Object.freeze({
  queue: 'Queue',
  person: 'Person',
  message: 'Message',
  cut_off: 'Cut off',
  unknown: 'Unknown',
});

// What the assistant did, for the Map_List: "Pressed 2" for a key (Req 4.7).
export function actionWords(action: MapViewAction): string {
  switch (action.kind) {
    case 'connect':
      return 'Connected';
    case 'wait':
      return 'Waited';
    case 'key':
      return `Pressed ${action.keys}`;
    case 'speech':
      return `Said “${action.phrase}”`;
  }
}

// What was heard after it.
export function heardWords(heard: HeardItem): string {
  if (heard.kind === 'prompt') return `“${heard.text}”`;
  switch (heard.outcome) {
    case 'queue':
      return 'Reached the queue';
    case 'person':
      return 'A person answered';
    case 'message':
      return `Message: “${heard.text}”`;
    case 'cut_off':
      return 'The call was cut off';
    case 'unknown':
      return 'Something it couldn’t tell';
  }
}
