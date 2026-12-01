// The App_Socket (call-engine Req 4.6 to 4.8): one WebSocket per open On Hold
// page. The upgrade carries the Anonymous_Id cookie; the socket then gets the
// Call_Events of the calls that Anonymous_Id started, and no others. Every
// event is checked with the Event_Parser before it is sent.
//
// From the page:
//   {"type":"resume","callId":"…","afterSeq":n}  the call's events after seq n, in order
//   {"type":"end","callId":"…"}                  end the call (only the Anonymous_Id that started it)
//   {"type":"listen","callId":"…","on":true}     Listen in on or off (task 16)
//   {"type":"take_over","callId":"…"}            put the user on the line before a person answers
//   {"type":"hand_back","callId":"…"}            leave the line and let On Hold wait again
// To the page, besides Call_Events, while Listen in is on:
//   {"type":"listen_audio","callId":"…","seq":n,"format":"mulaw_8000","payload":"…","speakers":{…}}  100 ms of the call's
//   audio, both sides, with who was talking in it
// Nothing the page sends ever reaches the call: binary messages are dropped,
// and the five text messages above are all the socket reads.
import { LISTEN_FRAMES_PER_MESSAGE, parseCallEvent, type CallEvent, type ListenAudio } from '@on-hold/protocol';
import type { WebSocket } from 'ws';
import type { EventLog } from './event-log.ts';
import type { CallRunner } from './runner.ts';

const CALL_ID = /^[a-z0-9-]{1,64}$/;
const MAX_MESSAGE_BYTES = 1_024;

export interface AppSocketDeps {
  readonly events: Pick<EventLog, 'since' | 'subscribe' | 'subscribeAudio'>;
  readonly runner: Pick<CallRunner, 'endByUser' | 'listenByUser' | 'takeOverByUser' | 'handBackByUser'>;
}

function sendEvent(ws: WebSocket, event: CallEvent): void {
  if (ws.readyState !== ws.OPEN) return;
  const checked = parseCallEvent(event);
  if (checked.ok) ws.send(JSON.stringify(checked.value));
}

export function handleAppSocket(deps: AppSocketDeps, ws: WebSocket, anonId: string): void {
  const unsubscribe = deps.events.subscribe(anonId, (event) => sendEvent(ws, event));
  // Listen in: Frames gathered into 100 ms messages, per call.
  const pending = new Map<string, { frames: Buffer[]; seq: number; assistant: boolean; company: boolean; known: boolean }>();
  const unsubscribeAudio = deps.events.subscribeAudio(anonId, (callId, ulaw, speakers) => {
    const batch = pending.get(callId) ?? { frames: [], seq: 0, assistant: false, company: false, known: false };
    pending.set(callId, batch);
    batch.frames.push(Buffer.from(ulaw, 'base64'));
    if (speakers !== undefined) {
      batch.known = true;
      batch.assistant ||= speakers.assistant;
      batch.company ||= speakers.company;
    }
    if (batch.frames.length < LISTEN_FRAMES_PER_MESSAGE) return;
    const message: ListenAudio = {
      type: 'listen_audio',
      callId,
      seq: batch.seq,
      format: 'mulaw_8000',
      payload: Buffer.concat(batch.frames).toString('base64'),
      ...(batch.known ? { speakers: { assistant: batch.assistant, company: batch.company } } : {}),
    };
    batch.frames = [];
    batch.assistant = false;
    batch.company = false;
    batch.known = false;
    batch.seq += 1;
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  });
  ws.on('message', (data: Buffer, isBinary: boolean) => {
    if (isBinary || data.length > MAX_MESSAGE_BYTES) return;
    let message: { type?: unknown; callId?: unknown; afterSeq?: unknown; on?: unknown };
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
    } else if (message.type === 'listen' && typeof message.on === 'boolean') {
      // Likewise, it lets only that Anonymous_Id listen in.
      deps.runner.listenByUser(message.callId, anonId, message.on);
    } else if (message.type === 'take_over') {
      // Only the Anonymous_Id that started the call can take it over, or hand it back.
      deps.runner.takeOverByUser(message.callId, anonId);
    } else if (message.type === 'hand_back') {
      deps.runner.handBackByUser(message.callId, anonId);
    }
  });
  ws.on('close', () => {
    unsubscribe();
    unsubscribeAudio();
  });
}
