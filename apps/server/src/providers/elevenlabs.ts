// Thin wrapper over the ElevenLabs HTTP API: text-to-speech for the clips,
// Eleven Music for the hold track, and batch speech-to-text for the hand-run
// demo call's transcript. Each request sends the key in the `xi-api-key`
// header; no key or phone number is ever logged.
const API = 'https://api.elevenlabs.io';

export interface AudioResult {
  readonly audio: Uint8Array;
  // Characters ElevenLabs charged for the request, when it reports them.
  readonly characterCost: number | null;
}

export class ElevenLabsError extends Error {
  readonly status: number;
  constructor(what: string, status: number, detail: string) {
    super(`ElevenLabs ${what} failed with HTTP ${status}${detail === '' ? '' : `: ${detail.slice(0, 300)}`}`);
    this.name = 'ElevenLabsError';
    this.status = status;
  }
}

async function fail(what: string, res: Response): Promise<never> {
  const detail = await res.text().catch(() => '');
  throw new ElevenLabsError(what, res.status, detail);
}

function characterCost(res: Response): number | null {
  const raw = res.headers.get('character-cost') ?? res.headers.get('x-character-count');
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
}

// Create speech: https://elevenlabs.io/docs/api-reference/text-to-speech/convert
export async function textToSpeech(opts: {
  apiKey: string;
  voiceId: string;
  // Stability, similarity and speaker boost for this voice (voices.ts).
  voiceSettings?: Readonly<Record<string, number | boolean>>;
  text: string;
  modelId: string;
  outputFormat: string;
  signal?: AbortSignal;
}): Promise<AudioResult> {
  const url = `${API}/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}?output_format=${opts.outputFormat}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: opts.text, model_id: opts.modelId, ...(opts.voiceSettings === undefined ? {} : { voice_settings: opts.voiceSettings }) }),
    ...(opts.signal === undefined ? {} : { signal: opts.signal }),
  });
  if (!res.ok) return fail('text-to-speech', res);
  return { audio: new Uint8Array(await res.arrayBuffer()), characterCost: characterCost(res) };
}

// Compose music: https://elevenlabs.io/docs/api-reference/music/compose
export async function composeMusic(opts: {
  apiKey: string;
  prompt: string;
  lengthMs: number;
  modelId: string;
  outputFormat: string;
}): Promise<AudioResult> {
  const res = await fetch(`${API}/v1/music?output_format=${opts.outputFormat}`, {
    method: 'POST',
    headers: { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: opts.prompt,
      music_length_ms: opts.lengthMs,
      model_id: opts.modelId,
      force_instrumental: true,
    }),
  });
  if (!res.ok) return fail('music compose', res);
  return { audio: new Uint8Array(await res.arrayBuffer()), characterCost: characterCost(res) };
}

export interface TranscriptWord {
  readonly text: string;
  readonly type: string; // 'word', 'spacing' or 'audio_event'
  readonly start: number | null; // seconds
  readonly end: number | null;
}

export interface Transcript {
  readonly text: string;
  readonly words: readonly TranscriptWord[];
}

// Create transcript (batch): https://elevenlabs.io/docs/api-reference/speech-to-text/convert
export async function transcribe(opts: {
  apiKey: string;
  audio: Uint8Array;
  fileName: string;
  mimeType: string;
  modelId: string;
}): Promise<Transcript> {
  const form = new FormData();
  form.append('model_id', opts.modelId);
  form.append('file', new Blob([opts.audio], { type: opts.mimeType }), opts.fileName);
  form.append('file_format', 'other');
  form.append('timestamps_granularity', 'word');
  form.append('tag_audio_events', 'true');
  form.append('language_code', 'en');
  const res = await fetch(`${API}/v1/speech-to-text`, {
    method: 'POST',
    headers: { 'xi-api-key': opts.apiKey },
    body: form,
  });
  if (!res.ok) return fail('speech-to-text', res);
  const body = (await res.json()) as { text?: unknown; words?: unknown };
  const words = Array.isArray(body.words) ? (body.words as TranscriptWord[]) : [];
  return { text: typeof body.text === 'string' ? body.text : '', words };
}

export interface Subscription {
  readonly characterCount: number;
  readonly characterLimit: number;
}

// The account's character (credit) count, to measure what a run used.
// https://elevenlabs.io/docs/api-reference/user/subscription/get
export async function getSubscription(apiKey: string): Promise<Subscription | null> {
  const res = await fetch(`${API}/v1/user/subscription`, { headers: { 'xi-api-key': apiKey } });
  if (!res.ok) return null;
  const body = (await res.json()) as { character_count?: unknown; character_limit?: unknown };
  if (typeof body.character_count !== 'number' || typeof body.character_limit !== 'number') return null;
  return { characterCount: body.character_count, characterLimit: body.character_limit };
}
