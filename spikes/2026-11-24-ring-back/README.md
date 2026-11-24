THROWAWAY spike. Not product code; nothing outside `spikes/` may import it.

# Ring back: bring the user into a live call

Answers open decision 2 in `tech.md`: once a person answers the helpline, how does the user join? Part A rings the user's phone. Part B joins from a browser with Twilio's Voice JavaScript SDK. Listening and key presses follow the press-keys spike's recommendation: a one-way `<Start><Stream>` and key presses by a call update to `<Play digits>`.

## What it does
One Node process (`src/main.ts`) runs one call per run:

- **The test menu**, answered on the demo helpline's number. It offers "4 to speak to a person". Key 4 plays a generated 425 Hz hold tone for 10 s (no music file), then "picks up": a bidirectional stream that echoes back whatever it hears, so one person can judge both directions alone. When someone is connected, it first speaks a short greeting from our own text-to-speech (premade voice chosen by ID). Its stream also logs what the far end heard while it waited.
- **The assistant's call**, from the assistant's line. It listens with `<Start><Stream name="listen">`, presses 4 by a call update, and when the test menu picks up starts the hand-over (automatic, or `node src/handover.ts` with `--handover manual`).
- **The hand-over** is one call update: `<Stop><Stream name="listen">` (transcription stops when the user joins, `safety.md`), the notice to the person who answered (automated assistant, calling for a customer, may have been transcribed, please hold), then `<Dial>`:
  - Part A dials the test user's phone from the assistant's line. A whisper (`<Number url>`) asks whoever answers to press 1, so voicemail is never joined.
  - Part B dials `<Client>` for the page at `http://localhost:8788/`, which has one button, "Join the call".
- **If the user doesn't join:** the user has 40 s from the moment their phone or browser starts ringing (30 s of ringing, then 10 s to press 1). After that, or when `<Dial>` ends without them, the person who answered hears an apology and the call ends.

## Guards
- Dials only the assistant's line, the test menu and `TEST_USER_PHONE_NUMBER`, all from `.env`. One call at a time.
- `TimeLimit` 60 s, or 90 s for part A's join call, which the user approved so their leg could last 30 s or more.
- Before every call, `src/budget.ts` reads today's usage records (read-only) and refuses the call if the session could pass $0.50. It also stops after two failed calls in a row, and after the allowed number of calls to the user's phone.
- Changes only the voice URL of the test menu's number (and, in the `dry-a` run, the assistant line's), found by exact match, and restores them with `--restore`.
- No recordings, no speech-to-text, no ConversationRelay. No call audio is kept; `data/` (git-ignored) holds energy levels, events, the generated clips and the session ledger.

## Run it
Needs Node 24, Chrome, and in the repository's `.env`: the Twilio credentials, `ASSISTANT_PHONE_NUMBER`, `DEMO_HELPLINE_PHONE_NUMBER`, `TEST_USER_PHONE_NUMBER` and `ELEVENLABS_API_KEY`.

```sh
pnpm install --ignore-workspace
node src/selftest.ts                               # offline: token, tones, signatures, budget, clips
node src/browser-key.ts create                     # part B: the one Twilio resource it needs
node src/main.ts --base https://no-call.invalid --mode b --no-call --serve 45 &
node src/headless.ts 15                            # free check: the page registers with Twilio
cloudflared tunnel --url http://localhost:8787     # note the https URL
node src/main.ts --base https://<tunnel> --mode dry-a              # part A with our own lines as the user
node src/main.ts --base https://<tunnel> --mode dry-b & node src/headless.ts 85 auto   # part B, headless
node src/main.ts --base https://<tunnel> --mode a --expect join --time-limit 90       # rings the user's phone
node src/main.ts --base https://<tunnel> --mode a --expect decline                    # the user declines
node src/main.ts --base https://<tunnel> --mode b   # then open http://localhost:8788/ and click Join the call
node src/main.ts --restore                         # put the voice URLs back
node src/browser-key.ts delete                     # remove the API key
node src/analyse.ts [name]                         # timeline and what the far end heard
node src/spend.ts                                  # read-only: this session's spend by category
```

The measured run is in `RESULTS.md`.
