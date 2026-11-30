// The App_Socket (call-engine Req 4.6 to 4.8): one WebSocket per open On Hold
// page. The upgrade carries the Anonymous_Id cookie; the socket then gets the
// Call_Events of the calls that Anonymous_Id started, and no others. Every
// event is checked with the Event_Parser before it is sent.
//
// From the page:
//   {"type":"resume","callId":"…","afterSeq":n}  the call's events after seq n, in order
//   {"type":"end","callId":"…"}                  end the call (only the Anonymous_Id that started it)
import { parseCallEvent, type CallEvent } from '@on-hold/protocol';
import type { WebSocket } from 'ws';
import type { EventLog } from './event-log.ts';
import type { CallRunner } from './runner.ts';

const CALL_ID = /^[a-z0-9-]{1,64}$/;
const MAX_MESSAGE_BYTES = 1_024;

export interface AppSocketDeps {
  readonly events: Pick<EventLog, 'since' | 'subscribe'>;
  readonly runner: Pick<CallRunner, 'endByUser'>;
}

function sendEvent(ws: WebSocket, event: CallEvent): void {
  if (ws.readyState !== ws.OPEN) return;
  const checked = parseCallEvent(event);
  if (checked.ok) ws.send(JSON.stringify(checked.value));
}

export function handleAppSocket(deps: AppSocketDeps, ws: WebSocket, anonId: string): void {
  const unsubscribe = deps.events.subscribe(anonId, (event) => sendEvent(ws, event));
  ws.on('message', (data: Buffer, isBinary: boolean) => {
    if (isBinary || data.length > MAX_MESSAGE_BYTES) return;
    let message: { type?: unknown; callId?: unknown; afterSeq?: unknown };
    try {
      message = JSON.parse(data.toString('utf8')) as typeof message;
    } catch {
      return;
    }
    if (typeof message.callId !== 'string' || !CALL_ID.test(message.callId)) return;
    if (message.type === 'resume') {
      const afterSeq = typeof message.afterSeq === 'number' && Number.isInteger(message.afterSeq) ? message.afterSeq : -1;
      for (const event of deps.events.since(anonId, message.callId, afterSeq)) sendEvent(ws, event);
    } else if (message.type === 'end') {
      // The engine ends only a call this Anonymous_Id started.
      deps.runner.endByUser(message.callId, anonId);
    }
  });
  ws.on('close', unsubscribe);
}
