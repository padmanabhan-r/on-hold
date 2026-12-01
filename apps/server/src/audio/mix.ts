// Listen in hears both sides (1 Dec 2026, from the first real helpline call,
// where the owner heard the company's voice assistant but nothing On Hold
// said to it). The Listen_Stream carries both tracks: inbound is the company
// and is the only track STT hears; outbound is what the call plays to the
// company, so On Hold's own clips. For Listen in alone, each inbound Frame is
// mixed with the next outbound Frame, and each side's Silence_Gate says who
// is talking, for the page's "who's talking" light.
// https://www.twilio.com/docs/voice/twiml/stream (track="both_tracks")
import { FrameSplitter } from './frames.ts';
import { decodeUlaw, FRAME_BYTES, isSilentFrame } from './silence-gate.ts';

// Outbound Frames kept waiting for their inbound partner: 0.5 s. Older ones
// are dropped, so a late track never puts Listen in behind the call.
export const MAX_WAITING_FRAMES = 25;

const BIAS = 0x84;
const CLIP = 32_635;

// A linear 16-bit sample to a G.711 μ-law byte (the inverse of ulawToPcm).
export function pcmToUlaw(sample: number): number {
  let s = Math.max(-CLIP, Math.min(CLIP, Math.round(sample)));
  const sign = s < 0 ? 0x80 : 0;
  if (s < 0) s = -s;
  s += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exponent > 0; mask >>= 1) exponent -= 1;
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

// Two Frames summed sample by sample, clipped, back to μ-law.
export function mixFrames(a: Uint8Array, b: Uint8Array): Uint8Array {
  const pa = decodeUlaw(a);
  const pb = decodeUlaw(b);
  const out = new Uint8Array(Math.max(pa.length, pb.length));
  for (let i = 0; i < out.length; i += 1) out[i] = pcmToUlaw((pa[i] ?? 0) + (pb[i] ?? 0));
  return out;
}

export interface Speakers {
  readonly assistant: boolean; // On Hold's own audio is playing on the call
  readonly company: boolean; // the company's side is making sound
}

export interface MixedFrame {
  readonly ulaw: Uint8Array; // for Listen in only
  readonly speakers: Speakers;
}

// The voice-assistant agent's audio arrives from ElevenLabs faster than it
// plays (bursts of seconds), and Twilio plays it out in real time: it waits
// here up to this long, paired one Frame per inbound Frame as the call plays
// it. An interruption clears it, as Twilio clears its playback.
export const MAX_AGENT_FRAMES = 1500; // 30 s

// One call's outbound track, cut into Frames and paired with inbound ones.
export class TrackMixer {
  private readonly splitter = new FrameSplitter();
  private waiting: Uint8Array[] = [];
  private readonly agentSplitter = new FrameSplitter();
  private agent: Uint8Array[] = [];

  // The voice-assistant agent's audio, relayed by the agent bridge: it plays
  // on the call, so Listen in hears it as On Hold speaking.
  pushAgent(bytes: Uint8Array): void {
    this.agent.push(...this.agentSplitter.push(bytes));
    if (this.agent.length > MAX_AGENT_FRAMES) this.agent = this.agent.slice(-MAX_AGENT_FRAMES);
  }

  clearAgent(): void {
    this.agent = [];
  }

  pushOutbound(bytes: Uint8Array): void {
    this.waiting.push(...this.splitter.push(bytes));
    if (this.waiting.length > MAX_WAITING_FRAMES) this.waiting = this.waiting.slice(-MAX_WAITING_FRAMES);
  }

  // The inbound Frame as Listen in plays it: mixed with the next outbound
  // Frame if one is waiting, with who is talking in it.
  mix(inbound: Uint8Array, inboundSilent: boolean): MixedFrame {
    const fromAgent = this.agent.shift();
    const fromTrack = this.waiting.shift();
    const out = fromAgent ?? fromTrack;
    if (out === undefined || out.length !== FRAME_BYTES) return { ulaw: inbound, speakers: { assistant: false, company: !inboundSilent } };
    const assistant = !isSilentFrame(out);
    return { ulaw: assistant ? mixFrames(inbound, out) : inbound, speakers: { assistant, company: !inboundSilent } };
  }
}
