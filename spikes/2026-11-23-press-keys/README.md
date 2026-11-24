THROWAWAY spike. Not product code; nothing outside `spikes/` may import it.

# Press keys during a streamed call

Settles open decision 1 in `tech.md`: how the assistant presses a key while it listens to a call.

## What it does
One Node process (`src/main.ts`) serves both ends of a call between our own two lines:

- **The test menu**, answered on the demo helpline's number. It says "Press 1 for sales, 2 for refunds, 3 for anything else", waits for one key, says which key it heard, reads a known sentence ("The pumpkin lantern glows on the old stone wall.") and repeats the menu. Every key it receives is logged with a time: that log is the ground truth. It also runs a one-way stream of both its tracks, so we know what it said and when, and whether our own audio reached it.
- **The caller**, on the assistant's line. It calls the test menu, listens with the candidate's method, presses the key 2 s after the menu's prompt ends, then plays a clip of our own text-to-speech (made once with our ElevenLabs key) and hangs up.

Candidates (`--candidate`):

| Name | Listening | Pressing a key | Speaking |
|---|---|---|---|
| `tones` | `<Connect><Stream>` | the key's two-frequency tone sent as audio on the stream | audio on the stream |
| `reconnect` | `<Connect><Stream>` | call update to `<Play digits>`, then a new `<Connect><Stream>` | audio on the new stream |
| `fork` | `<Start><Stream>` (one-way) | call update to `<Play digits>` | call update to `<Play>` |
| `senddigits` | `<Connect><Stream>` | `SendDigits` on call creation: `--pauses` 1 s pauses (default 7), then the key | audio on the stream |
| `relay` | `<Start><Stream>` plus `<Connect><ConversationRelay>` | `sendDigits` message | `play` message |

Each call writes one line to `results/results.jsonl` (measures only) and a timeline of energy levels and times to `data/calls/` (git-ignored). No call audio is kept, and phone numbers are masked in all output.

## Run it
Needs Node 24, and in the repository's `.env`: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `ASSISTANT_PHONE_NUMBER`, `DEMO_HELPLINE_PHONE_NUMBER`, and optionally `ELEVENLABS_API_KEY`.

```sh
pnpm install --ignore-workspace
node src/selftest.ts                              # offline: key tones and the voice clip
cloudflared tunnel --url http://localhost:8787    # note the https URL it prints
node src/main.ts --base https://<tunnel> --candidate tones --calls 5
node src/main.ts --base https://<tunnel> --candidate reconnect --calls 5
node src/main.ts --base https://<tunnel> --candidate fork --calls 5
node src/main.ts --base https://<tunnel> --candidate senddigits --calls 5 --pauses 7
node src/main.ts --base https://<tunnel> --candidate relay --calls 5   # only if the others fail; needs onboarding
node src/main.ts --restore                        # put the test menu's number back
node src/diagnose.ts                              # read-only account checks if calls are blocked
node src/summarise.ts                             # answer-to-key times from data/calls
node src/segments.ts                              # menu speech we missed, per segment
node src/cost.ts <yyyy-mm-dd>                     # read-only: billed price of that day's spike calls
```

The first run, on 23 Nov 2026 when this spike was made, was blocked by Twilio error 21216 before any call connected. The measured run, on 24 Nov 2026 after the business profile was approved, is in `RESULTS.md`.

The voice clip is cached in `data/clip.ulaw` from the first run. `src/clip.ts` picks the first voice in the account when it has to make a new one; product code must use a premade voice chosen by ID instead (`tech.md`).

`main.ts` points only the test menu's number at the tunnel. It finds that number by exact match, re-checks it before every write, and never lists or touches any other number. It dials only the test menu (or `REAL_IVR_NUMBER` with `--target real`), one call at a time, with a 60 s `TimeLimit`.
