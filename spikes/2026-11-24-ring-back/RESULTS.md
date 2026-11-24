THROWAWAY spike result. Settles nothing in `tech.md` until the user has reviewed it.

# Ring back: results

**Date:** 24 Nov 2026, 03:56–04:29 UTC.
**Path:** the assistant's line called the test menu on our own demo helpline number. The test user's phone is an Indian mobile, rung from the assistant's US line. The browser was Chrome on the user's laptop. The server ran on that laptop in India behind a Cloudflare quick tunnel, not on AWS.
**Calls:** 7, one at a time.
- 2 dry runs with no person: our own assistant line stood in for the phone, and headless Chrome with a fake microphone for the browser.
- 3 to the test user's phone: one ended by a bug (below), one joined, one declined.
- 2 from the browser.

**Far end:** the test menu, not a person. After a 10 s generated hold tone it "picks up". It speaks a short greeting when someone joins, then echoes back whatever it hears. Audio scores are the user's own judgement, by ear.

## Hand-over (every call)

The hand-over is one call update on the assistant's call. It stops the listen stream, plays the notice to the person who answered, then dials the user.

| | Result |
|---|---|
| **Listen stream stopped** (`safety.md`: transcription stops when the user joins) | **7 of 7.** Twilio's `stream-stopped` status event came 335–764 ms after the hand-over started (median 346), and the stream's own `stop` message 284–713 ms after. The Streams resource can't be read back: `GET` returns 405, error 20004. The status event is the confirmation. |
| **Notice** to the person who answered | Played on every call before the user's phone or browser rang. The clip is 6.2 s. |

## Part A: ring the user's phone

| Measure | Result |
|---|---|
| **1. Did the phone ring?** | **3 of 3.** Twilio sent a `ringing` event each time, and the user confirmed it rang. |
| **2. Hand-over to ringing** (Twilio's `ringing` event) | 9.05–10.90 s (3 calls). Of that, 6.2 s is our notice. The leg was `initiated` 7.5–7.9 s after the hand-over, and `ringing` 1.1–3.4 s after that. |
| **2. Pressing 1 to hearing the far end** | Not measured on the phone. Twilio bridges the call as soon as our "press 1" step ends. Our test helpline sends its greeting 0.8 s after the press (a delay we chose), and the user heard it. |
| **Answering to joined** (joined call) | 6.5 s: the 3.2 s "Press 1 to join" clip, then the user pressing 1. |
| **3. What the phone showed** (the user) | "An international call", with a number shown. |
| **4. Audio** (the user's judgement, one joined call of 39 s) | Hearing the helpline **5/5**. Own voice coming back **5/5**. No delay or echo got in the way. |
| **5. What the far end heard while it waited** (from the test menu's stream) | The notice, then a ringing tone (energy near 440–480 Hz, about 2 s on and 4 s off) until the user answered. Then about 6.5 s of silence while the user heard "Press 1 to join". Then the user. It heard no hold audio: `<Dial>` plays the ringing tone. |
| **6. Our listening** | Stopped at the hand-over, as above. |

**Declined call.** The user pressed the red button, but Twilio did not see a reject. The leg stayed `ringing` until the 30 s `<Dial timeout>` ran out and ended as `no-answer` (0 s). The apology started 38.2 s after the hand-over (29.1 s after ringing began), and the call ended at 43.6 s. That is inside the join window this spike states, 40 s from ringing.

**Let it ring out (from the docs, not called).** [`<Dial>`](https://www.twilio.com/docs/voice/twiml/dial) waits `timeout` seconds (default 30), then requests the `action` URL with `DialCallStatus=no-answer`. Our action URL plays the apology and hangs up. The declined call ended with `no-answer` and went down exactly this path. A separate join timer, 40 s from ringing, plays the apology if neither happens first.

**The first call to the phone failed because of my bug.** The 30 s join timer started at the hand-over, not when the phone rang. The user answered after 19.8 s of ringing, just as the timer fired, so the leg lasted 1 s. The timer now starts at `ringing`. With the user's approval, that call counts as the "failed to connect" one.

## Part B: join from the browser

| Measure | Browser call 1 | Browser call 2 |
|---|---|---|
| **2. Hand-over to the browser ringing** (the SDK's `incoming` event) | 7.77 s (Twilio `ringing` event: 8.41 s) | 7.23 s (Twilio `ringing` event: 7.51 s) |
| **2. Click to call accepted** | 2.67 s, including Chrome's microphone prompt | 0.16 s (microphone already allowed) |
| **2. Accepted to first sound in the speaker** (the SDK's output level above 0.02) | 1.90 s | 0.62 s |
| **4. Audio** (the user's judgement) | Helpline **5/5**, own voice back **5/5**, no delay or echo in the way. Hearing the echo while still talking felt like an echo at first; it is the test helpline's design. | Helpline **5/5**, own voice back **5/5**, no delay or echo |
| **5. What the far end heard while it waited** | The notice, then the ringing tone until the click. No silent "press 1" step. | Same |
| **6. Our listening** | Stopped 556 ms after the hand-over | Stopped 346 ms after the hand-over |
| **Permissions asked** | Microphone only. It was asked when the user clicked "Join the call", not when the page loaded. | None: Chrome remembered the microphone for `localhost` |
| **What failed** | Nothing | The tab from call 1 was still open and still registered, so **both tabs rang**. The tab the user clicked took the call, and Twilio cancelled the other ("cancelled before joining"). |

- The headless dry run went the same way: ringing 7.35 s after the hand-over, accepted 0.17 s after the auto-click, sound 0.56 s after that.
- The SDK connected through Twilio's `singapore` edge, chosen automatically from India.
- **Twilio resources created for part B:** one Standard API key, "on-hold ring-back spike (throwaway)". It signs the page's 15-minute access token, which grants incoming calls only, to one client identity. No TwiML App was needed, because the browser only receives calls. The key was deleted at the end of the session.

## Price per minute of each leg

From [US voice pricing](https://www.twilio.com/en-us/voice/pricing/us) and [India voice pricing](https://www.twilio.com/en-us/voice/pricing/in), read 24 Nov 2026. Twilio bills each leg by the started minute.

| Leg | Price |
|---|---|
| Assistant's line to the helpline (US outbound local) | $0.0140/min |
| Listen stream until the hand-over (Media Streams) | $0.0044/min |
| **Part A:** the user's Indian mobile | **$0.0496/min** |
| **Part B:** the user's browser (Browser/app) | **$0.0040/min** |
| Test only: the test menu's inbound leg $0.0085/min, and its echo stream $0.0044/min | |

So, per minute while the user and the helpline talk, from the price lists: about $0.064 by phone and $0.018 by browser.

## Spend for this session

- **Usage records** (read-only, today's records minus the $0.6793 spent before the session): **$0.2685** when this was written. That is 9 outbound minutes ($0.126), 9 inbound minutes ($0.0765) and 15 Media Stream minutes ($0.066).
- **Not yet priced** by Twilio at the time of writing: the three legs to the user's phone and the three browser legs.
  - By the price lists (an estimate, not a measurement): $0.0992 for the 1 s and 39 s phone legs, $0 for the 0 s declined leg, and $0.012 for the browser legs.
  - Expected session total: about **$0.38**, under the $0.50 cap.

**Spend gate, a flaw to report.** Before each call, the gate added today's usage records to the worst case of every call placed in the last 10 minutes. The India legs went unpriced for more than 10 minutes, so before the last browser call the gate's bound left out two of them.

| Before the last browser call | Amount |
|---|---|
| Spend bound the gate used | $0.365 |
| Spend bound counting the unpriced India legs at their worst case | $0.4642 |
| Strict worst case with the last call added | $0.503 |

Its true worst case was therefore just over the cap. The expected actual spend is about $0.38. A gate that relies on usage records must count every placed call at its worst case until Twilio has priced it.

## Recommendation

Make joining from the browser the default. It joined 0.16–2.67 s after the click and scored 5/5 both ways on both calls. It costs $0.004 a minute against $0.0496 for an Indian mobile, and it needs no phone number, so a hackathon judge can try the whole flow without giving one. Offer ringing the user's phone as an opt-in fallback for a user who has verified their number and stepped away from the screen. It also scored 5/5 both ways, but it shows up as "an international call", adds about 11 s of ringing and 6.5 s of "press 1" before the user is connected, and calls to India carry the carrier-block risk Twilio warns about.

## Still unproven

- **A real person on the far end.** Every far end was our test echo. What a real agent hears, and how long they wait before hanging up, are not tested.
- **Phone browsers, background tabs and locked screens.** Not tested, as agreed. A browser can only take the call while the page is open and registered. Whether web push can bring a user back in time is unproven.
- **Several open tabs.** Both tabs rang and the first to accept won. The product must decide whether that is wanted.
- **Rejecting on an Indian mobile.** The reject reached Twilio as `no-answer` after the full 30 s, not as `busy`, on one call. Other carriers and phones are untested.
- **Voicemail.** The "press 1" gate should keep voicemail out, but no call reached a voicemail box.
- **Caller ID.** The phone showed "an international call". Whether users ignore or screen such calls is unknown.
- **Latency from AWS.** The server ran in India behind a tunnel. One-way audio delay was not measured, only judged by ear.
- **Hold audio while ringing.** The far end hears a ringing tone and then silence during "press 1". Playing hold audio instead would need a conference, which was not tested.
- **The join window.** This spike states 40 s from ringing; the `call-engine` spec sets the real value.
- **The final bill.** The India and browser legs were not yet in the usage records when this was written.
