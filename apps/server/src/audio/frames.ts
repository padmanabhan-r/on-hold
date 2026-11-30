// Inbound audio cut into 20 ms Frames. Twilio's Media Stream sends about one
// Frame a message, but the size is not promised, so bytes are buffered per
// stream and cut on 160-byte boundaries.
import { FRAME_BYTES } from './silence-gate.ts';

export class FrameSplitter {
  private rest: Uint8Array = new Uint8Array(0);

  // Every whole Frame in what has arrived so far, oldest first.
  push(bytes: Uint8Array): Uint8Array[] {
    const all = new Uint8Array(this.rest.length + bytes.length);
    all.set(this.rest, 0);
    all.set(bytes, this.rest.length);
    const frames: Uint8Array[] = [];
    let at = 0;
    for (; at + FRAME_BYTES <= all.length; at += FRAME_BYTES) frames.push(all.slice(at, at + FRAME_BYTES));
    this.rest = all.slice(at);
    return frames;
  }
}
