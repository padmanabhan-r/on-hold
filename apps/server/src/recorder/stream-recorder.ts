// The recording route for the hand-run demo call (task 3). The call script's
// one-way <Start><Stream> sends the inbound audio (8 kHz μ-law, ~20 ms a
// frame) here, and it is written to the git-ignored `apps/server/.recordings/`
// as `<CallSid>.ulaw`, with `<CallSid>.json` beside it. Only a call listed in
// the run ledger is recorded; any other stream is closed at its start message.
// It carries only our own demo helpline's generated voices and music.
// https://www.twilio.com/docs/voice/media-streams/websocket-messages
import { closeSync, mkdirSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_ROOT } from '../config.ts';
import { CALL_SID } from '../real-call-run/ledger.ts';

export const RECORDINGS_DIR = join(SERVER_ROOT, '.recordings');

const BYTES_PER_MS = 8; // 8000 samples a second, one byte each
const ULAW_SILENCE = 0xff;

export interface RecordingMeta {
  readonly callSid: string;
  readonly streamSid: string;
  readonly startedAtMs: number; // wall clock at the stream's start message
  readonly stoppedAtMs: number;
  readonly bytes: number;
  readonly seconds: number;
  readonly gapFilledMs: number; // silence written where a frame was missing
}

export interface StreamSocket {
  on(event: 'message', listener: (data: Buffer) => void): void;
  on(event: 'close', listener: () => void): void;
  close(code?: number, reason?: string): void;
}

interface StreamMessage {
  event?: string;
  start?: { callSid?: string; streamSid?: string; customParameters?: Record<string, string> };
  media?: { payload?: string; timestamp?: string | number; track?: string };
}

export function recordStream(
  socket: StreamSocket,
  opts: { isRunCall: (sid: string) => boolean; now: () => number; dir?: string; log: (line: string) => void },
): void {
  const dir = opts.dir ?? RECORDINGS_DIR;
  let fd: number | null = null;
  let callSid = '';
  let streamSid = '';
  let startedAtMs = 0;
  let written = 0;
  let gapFilledMs = 0;

  const finish = (): void => {
    if (fd === null) return;
    closeSync(fd);
    fd = null;
    const meta: RecordingMeta = {
      callSid,
      streamSid,
      startedAtMs,
      stoppedAtMs: opts.now(),
      bytes: written,
      seconds: written / (BYTES_PER_MS * 1000),
      gapFilledMs,
    };
    writeFileSync(join(dir, `${callSid}.json`), `${JSON.stringify(meta, null, 2)}\n`);
    opts.log(`recorder: saved ${meta.seconds.toFixed(1)} s for ${callSid}`);
  };

  socket.on('message', (data) => {
    let message: StreamMessage;
    try {
      message = JSON.parse(data.toString('utf8')) as StreamMessage;
    } catch {
      return;
    }
    if (message.event === 'start') {
      const sid = message.start?.callSid ?? '';
      if (fd !== null || !CALL_SID.test(sid) || !opts.isRunCall(sid)) {
        opts.log('recorder: refused a stream that is not a run call');
        socket.close(1008, 'not a run call');
        return;
      }
      callSid = sid;
      streamSid = message.start?.streamSid ?? '';
      startedAtMs = opts.now();
      mkdirSync(dir, { recursive: true });
      fd = openSync(join(dir, `${callSid}.ulaw`), 'w');
      opts.log(`recorder: recording ${callSid}`);
    } else if (message.event === 'media' && fd !== null) {
      const payload = message.media?.payload;
      if (payload === undefined) return;
      const frame = Buffer.from(payload, 'base64');
      // Fill any gap with silence, so the file's time matches the call's.
      const at = Number(message.media?.timestamp ?? NaN);
      if (Number.isFinite(at)) {
        const expected = Math.round(at * BYTES_PER_MS);
        if (expected - written >= 160) {
          const gap = Buffer.alloc(expected - written, ULAW_SILENCE);
          writeSync(fd, gap);
          written += gap.length;
          gapFilledMs += gap.length / BYTES_PER_MS;
        }
      }
      writeSync(fd, frame);
      written += frame.length;
    } else if (message.event === 'stop') {
      finish();
    }
  });
  socket.on('close', finish);
}
