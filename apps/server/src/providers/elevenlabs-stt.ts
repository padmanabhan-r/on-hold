// ElevenLabs realtime speech-to-text (call-engine Req 6.2, 7.3; tech.md step 3):
// one WebSocket per Live_Call, opened when its first Segment starts, with
// `scribe_v3_live`, μ-law at 8 kHz as Twilio sends it (no transcoding) and
// manual commits, one at the end of each Segment. Only a Segment's Frames
// are sent; silence never is.
// https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
//
// Retention: every session asks for zero retention (`enable_logging=false`).
// On this account's plan ElevenLabs answers with a warning that it was not
// applied (checked 30 Nov 2026: only enterprise and trial tiers get it), so
// ElevenLabs keeps the audio it is sent in its history. The warning is logged.
//
// Confidence: each word carries a `logprob` (≤ 0). A Segment's confidence is
// exp of the mean over its words, clamped to 0–1.
//
// Every commit gets exactly one result back (the runner relies on it): the
// committed text, or '' when nothing comes within COMMIT_TIMEOUT_MS or the
// socket failed.
import WebSocket from 'ws';
import type { Logger } from '../log.ts';
import type { SpeechToText, SttSession } from './ports.ts';

export const STT_MODEL_ID = 'scribe_v3_live';
const URL_BASE = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime';
const COMMIT_TIMEOUT_MS = 4_000;

export function sttUrl(): string {
  const query = new URLSearchParams({
    model_id: STT_MODEL_ID,
    audio_format: 'ulaw_8000',
    commit_strategy: 'manual',
    include_timestamps: 'true',
    language_code: 'en',
    enable_logging: 'false',
  });
  return `${URL_BASE}?${query}`;
}

interface Word {
  readonly text?: string;
  readonly type?: string;
  readonly logprob?: number;
}

interface ServerMessage {
  readonly message_type?: string;
  readonly text?: string;
  readonly words?: readonly Word[] | null;
  readonly error?: string;
}

export function confidenceOf(words: readonly Word[] | null | undefined): number {
  const scored = (words ?? []).filter((w) => w.type !== 'spacing' && typeof w.logprob === 'number' && Number.isFinite(w.logprob));
  if (scored.length === 0) return 0;
  const mean = scored.reduce((sum, w) => sum + (w.logprob ?? 0), 0) / scored.length;
  return Math.min(1, Math.max(0, Math.exp(mean)));
}

export interface SttSocket {
  send(data: string): void;
  close(): void;
  on(event: 'open', listener: () => void): void;
  on(event: 'message', listener: (data: Buffer) => void): void;
  on(event: 'close', listener: () => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
}

export interface SttDeps {
  readonly apiKey: string;
  readonly log: Logger;
  // Opens the socket; a test passes a fake.
  readonly connect?: (url: string, apiKey: string) => SttSocket;
}

const realConnect = (url: string, apiKey: string): SttSocket => new WebSocket(url, { headers: { 'xi-api-key': apiKey } }) as unknown as SttSocket;

export function elevenLabsStt(deps: SttDeps): SpeechToText {
  const connect = deps.connect ?? realConnect;
  return {
    open(callId, onCommitted): SttSession {
      let socket: SttSocket | null = null;
      let ready = false;
      let closed = false;
      const waiting: string[] = []; // messages sent before the session started
      const pending: ReturnType<typeof setTimeout>[] = []; // one timer per commit not yet answered
      const settle = (text: string, confidence: number): void => {
        const timer = pending.shift();
        if (timer === undefined) return;
        clearTimeout(timer);
        onCommitted(text, confidence);
      };
      const write = (message: object): void => {
        const data = JSON.stringify(message);
        if (socket === null) open();
        if (ready && socket !== null) socket.send(data);
        else waiting.push(data);
      };
      const open = (): void => {
        if (closed) return;
        ready = false;
        const s = connect(sttUrl(), deps.apiKey);
        socket = s;
        s.on('message', (data) => {
          let message: ServerMessage;
          try {
            message = JSON.parse(data.toString('utf8')) as ServerMessage;
          } catch {
            return;
          }
          switch (message.message_type) {
            case 'session_started':
              ready = true;
              for (const queued of waiting.splice(0)) s.send(queued);
              return;
            case 'committed_transcript_with_timestamps':
              settle((message.text ?? '').trim(), confidenceOf(message.words));
              return;
            case 'warning':
              deps.log.warn('STT warning', { callId, warning: (message as { warning?: string }).warning?.slice(0, 160) ?? '' });
              return;
            case 'partial_transcript':
            case 'committed_transcript': // the with-timestamps message carries the same text
              return;
            default:
              if (message.message_type !== undefined && /error/i.test(message.message_type)) {
                deps.log.warn('STT error', { callId, type: message.message_type, error: message.error ?? '' });
              }
          }
        });
        s.on('error', (error) => deps.log.warn('STT socket error', { callId, error: error.message }));
        s.on('close', () => {
          if (socket === s) {
            socket = null;
            ready = false;
          }
          // Commits the closed socket never answered come back empty.
          while (pending.length > 0) settle('', 0);
        });
      };
      return {
        send(ulawBase64) {
          if (closed) return;
          write({ message_type: 'input_audio_chunk', audio_base_64: ulawBase64, commit: false, sample_rate: 8000 });
        },
        commit() {
          if (closed) {
            onCommitted('', 0);
            return;
          }
          pending.push(setTimeout(() => settle('', 0), COMMIT_TIMEOUT_MS));
          write({ message_type: 'input_audio_chunk', audio_base_64: '', commit: true, sample_rate: 8000 });
        },
        close() {
          closed = true;
          waiting.length = 0;
          socket?.close();
          socket = null;
        },
      };
    },
  };
}
