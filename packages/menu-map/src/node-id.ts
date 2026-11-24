// Node_Ids from content (Req 4.6; design.md, "Node_Ids"). The hash input is a
// list of string fields. Each field is its length in UTF-16 code units (4
// bytes, big-endian) followed by each code unit (2 bytes, big-endian), so lone
// surrogates stay distinct. The Node_Id is the first 16 bytes of the SHA-256
// digest as 32 lowercase hex characters.
import { sha256 } from './hash/sha256.ts';
import { normalForm } from './text/normal-form.ts';
import type { Action, NodeId, OutcomeKind } from './types.ts';

// A Heard_Item after preparation (trimmed and cut). Only these fields feed the id.
export type PreparedHeard =
  | { readonly kind: 'prompt'; readonly text: string }
  | { readonly kind: 'outcome'; readonly outcome: 'message'; readonly text: string }
  | { readonly kind: 'outcome'; readonly outcome: Exclude<OutcomeKind, 'message'> };

function encodeRecord(fields: readonly string[]): Uint8Array {
  const size = fields.reduce((total, field) => total + 4 + 2 * field.length, 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const field of fields) {
    view.setUint32(offset, field.length);
    offset += 4;
    for (let i = 0; i < field.length; i += 1) {
      view.setUint16(offset, field.charCodeAt(i));
      offset += 2;
    }
  }
  return bytes;
}

function idOf(fields: readonly string[]): NodeId {
  let hex = '';
  for (const byte of sha256(encodeRecord(fields)).subarray(0, 16)) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

function actionValue(action: Action): string {
  switch (action.kind) {
    case 'key':
      return action.keys;
    case 'speech':
      return normalForm(action.phrase);
    case 'connect':
    case 'wait':
      return '';
  }
}

export function startNodeId(companyId: string): NodeId {
  return idOf(['menu-map start v1', companyId]);
}

export function childNodeId(parent: NodeId, action: Action, heard: PreparedHeard): NodeId {
  const outcome = heard.kind === 'prompt' ? '' : heard.outcome;
  const text = heard.kind === 'prompt' || heard.outcome === 'message' ? normalForm(heard.text) : '';
  return idOf(['menu-map node v1', parent, action.kind, actionValue(action), heard.kind, outcome, text]);
}
