// TwiML for a Live_Call's own leg (call-engine Req 4.4, 5.6, 6.1, 6.5 to 6.7,
// 8.1, 8.2; tech.md "Call pipeline"). Pure.
//
// - The call opens a one-way <Start><Stream> of both tracks, the
//   Listen_Stream, then waits. STT hears only the inbound track (the company);
//   the outbound track (On Hold's own clips) is mixed in for Listen in alone. The stream keeps running through every later
//   call update until it is stopped by name.
//   https://www.twilio.com/docs/voice/twiml/stream
// - A Key_Press_Update is <Play digits>, then the wait again.
//   https://www.twilio.com/docs/voice/twiml/play (digits)
// - A Clip_Update is <Play> of a stored clip, then a <Redirect> to the
//   clip-done webhook, which tells the engine the clip has finished.
// - The Browser_Leg is <Dial><Client> with its status callbacks.
//   https://www.twilio.com/docs/voice/twiml/client
// - The phone ring (task 15) is <Dial><Number> to the user's verified phone.
//   Its `url` runs on the user's leg once they answer: a one-key <Gather>
//   says "press 1 to join", as in the ring-back spike; only a 1 bridges them.
//   https://www.twilio.com/docs/voice/twiml/number
import twilio from 'twilio';
import { REAL_CALL_LENGTH_CAP_S } from './state.ts';

const { VoiceResponse } = twilio.twiml;

export const LISTEN_STREAM_NAME = 'listen';
export const JOIN_RING_SECONDS = 30; // the Join_Window; the engine also keeps its own

export interface EngineUrls {
  readonly mediaWss: string; // wss:// URL of the media WebSocket
  readonly streamStatus: (callId: string) => string;
  readonly clipDone: (callId: string, clipId: number) => string;
  readonly dialStatus: (callId: string, dialId: number) => string;
  readonly dialDone: (callId: string, dialId: number) => string;
  readonly whisper: (callId: string, dialId: number) => string;
  readonly phoneWhisper: (callId: string, dialId: number) => string;
  readonly joinKey: (callId: string, dialId: number) => string;
  // Where the call comes back when the voice-assistant agent's stream ends on its own.
  readonly agentDone?: (callId: string) => string;
}

// How long the user has to press 1 once their phone is answered.
export const JOIN_KEY_SECONDS = 8;

function hold(response: InstanceType<typeof VoiceResponse>): void {
  // The call waits here; Twilio's TimeLimit ends it at Call_Length_Cap at the latest.
  response.pause({ length: REAL_CALL_LENGTH_CAP_S });
}

// The create-call TwiML: start listening, then wait.
export function listenTwiml(urls: EngineUrls, callId: string): string {
  const response = new VoiceResponse();
  const stream = response.start().stream({
    name: LISTEN_STREAM_NAME,
    url: urls.mediaWss,
    track: 'both_tracks',
    statusCallback: urls.streamStatus(callId),
    statusCallbackMethod: 'POST',
  });
  stream.parameter({ name: 'callId', value: callId });
  hold(response);
  return response.toString();
}

export function waitTwiml(): string {
  const response = new VoiceResponse();
  hold(response);
  return response.toString();
}

export function keysTwiml(keys: string): string {
  if (!/^[0-9*#]{1,32}$/.test(keys)) throw new Error('keys must be 1 to 32 of 0-9, * and #');
  const response = new VoiceResponse();
  response.play({ digits: keys });
  hold(response);
  return response.toString();
}

export function clipTwiml(urls: EngineUrls, callId: string, clipId: number, clipUrl: string): string {
  const response = new VoiceResponse();
  response.play(clipUrl);
  response.redirect({ method: 'POST' }, urls.clipDone(callId, clipId));
  return response.toString();
}

export function dialTwiml(urls: EngineUrls, callId: string, dialId: number, identity: string): string {
  const response = new VoiceResponse();
  const dial = response.dial({ timeout: JOIN_RING_SECONDS, action: urls.dialDone(callId, dialId), method: 'POST' });
  dial.client(
    {
      statusCallback: urls.dialStatus(callId, dialId),
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
      statusCallbackMethod: 'POST',
      // Runs on the browser's leg once it answers and before the two are
      // bridged: the engine stops listening there (Req 8.8).
      url: urls.whisper(callId, dialId),
      method: 'POST',
    },
    identity,
  );
  return response.toString();
}

// Rings the user's verified phone from the Assistant_Line.
export function phoneDialTwiml(urls: EngineUrls, callId: string, dialId: number, to: string, callerId: string): string {
  const response = new VoiceResponse();
  const dial = response.dial({ timeout: JOIN_RING_SECONDS, action: urls.dialDone(callId, dialId), method: 'POST', callerId });
  dial.number(
    {
      statusCallback: urls.dialStatus(callId, dialId),
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
      statusCallbackMethod: 'POST',
      url: urls.phoneWhisper(callId, dialId),
      method: 'POST',
    },
    to,
  );
  return response.toString();
}

// On the user's own leg once they answer: "press 1 to join", or hang up.
export function phoneWhisperTwiml(urls: EngineUrls, callId: string, dialId: number, promptUrl: string): string {
  const response = new VoiceResponse();
  const gather = response.gather({ input: ['dtmf'], numDigits: 1, timeout: JOIN_KEY_SECONDS, action: urls.joinKey(callId, dialId), method: 'POST' });
  gather.play(promptUrl);
  response.hangup();
  return response.toString();
}

// The voice-assistant agent's TwiML (ElevenLabs' <Connect><Stream>), with a
// <Redirect> after it: when the agent's stream ends on its own, the call
// comes back to the engine instead of running out of TwiML and hanging up.
export function agentTwiml(urls: EngineUrls, callId: string, twiml: string): string {
  if (urls.agentDone === undefined) return twiml;
  const redirect = `<Redirect method="POST">${urls.agentDone(callId).replace(/&/g, '&amp;')}</Redirect>`;
  return twiml.replace(/<\/Response>\s*$/, `${redirect}</Response>`);
}

export function hangUpTwiml(): string {
  const response = new VoiceResponse();
  response.hangup();
  return response.toString();
}

export function emptyTwiml(): string {
  return new VoiceResponse().toString();
}
