THROWAWAY spike result. Settles nothing in `tech.md` until the user has reviewed it.

# Press keys during a streamed call: results

**Date:** 24 Nov 2026 (02:36–02:52 UTC).
**Path:** the assistant's line called the test menu (both numbers on our own Twilio account). The server ran on a laptop in India, reached by Twilio through a Cloudflare quick tunnel (edge in Chennai), not on AWS in `us-east-1`.
**Calls:** 21, one at a time, each with a 60 s `TimeLimit`: 6 for tones (the first was a shakedown call, counted below), 5 each for the others. ConversationRelay was not tested, as asked, because other candidates worked. No real helpline was called: `REAL_IVR_NUMBER` is not set.
**Ground truth:** a key counts only when the test menu's `<Gather>` logged it. The test menu waits for one key after "Press 1 for sales, 2 for refunds, 3 for anything else", says "You pressed N", then reads a known sentence (2.82 s of speech).

Each call pressed one key from the sequence 2, 1, 3, 2, 1 (2, 2, 1, 3, 2, 1 for tones). The caller pressed 2 s after it heard the prompt end, except `senddigits`, where the key was sent by Twilio 7 s after connect.

## Results

| | 1. Tones as audio on `<Connect><Stream>` | 2. `<Play digits>` update, then a new `<Connect><Stream>` | 3. `<Start><Stream>` plus `<Play digits>` updates | 5. `SendDigits` on call creation |
|---|---|---|---|---|
| **1. Key arrived** | **0 of 6.** The tone reached the test menu's inbound audio every time (200 ms of tone), but `<Gather>` logged no key. | **5 of 5**, right key each time, no doubles | **5 of 5**, right key each time, no doubles | **5 of 5**, right key each time, no doubles |
| **2. Delay** (our request to key logged) | none (no key) | 564–1,220 ms, median 578. Of that, the REST call took 266–963 ms; key logged 257–312 ms after it returned. | 522–1,225 ms, median 672. REST call 302–686 ms; key logged 169–703 ms after it returned. | No request during the call. With `WWWWWWW` + key, the key was logged 8,755–8,814 ms after the test menu answered (spread 59 ms over 5 calls). |
| **3. What we missed** | No gap in our audio; nothing to miss after a key, since no key landed | One gap of 385–459 ms (median 439) in our audio at each key press, while the new stream connected. The menu was silent then, so 0 ms of its speech was lost. Known sentence heard in full 5 of 5. | No gap: the one stream ran through every TwiML update (1,139–1,150 frames, one stream per call). 0 ms of menu speech lost. Known sentence heard in full 5 of 5. | Nothing at all until the digits finished: our stream started ~1.1–1.3 s after the key, so we missed the whole 3.86 s prompt and the first 120–280 ms of "You pressed N". Known sentence heard in full 5 of 5. |
| **4. Raw audio** | Yes: 8 kHz μ-law, inbound track | Yes, with a ~0.4 s hole per key press | Yes, continuous, inbound track | Yes, but only after the digits have been sent |
| **5. Speaking with our own TTS** | Yes, 6 of 6: clip sent as media on the stream reached the menu 382–442 ms after we sent it | Yes, 5 of 5, on the new stream: 401–437 ms | Yes, 5 of 5, by a call update to `<Play>` our clip's URL: 803–1,607 ms (median 1,002). Needs the clip served over HTTPS. | Yes, 5 of 5, on the stream: 393–440 ms |
| **6. Bringing the user in** (not measured) | A call update to `<Dial>` or `<Conference>` replaces the TwiML and so ends `<Connect><Stream>`: our listening stops when the user joins. | Same as 1. | The same update; the one-way stream survived every update in these calls, so it may keep running through a `<Dial>` until we `<Stop>` it, which we must do when the user joins (transcription stops). Not tested with `<Dial>`. | Same as 1, since listening is a `<Connect><Stream>`. |
| **7. Cost added** | Media Streams $0.0044/min on top of the $0.0140/min outbound call | $0.0044/min, and each key press starts a new stream. Twilio billed every stream as at least one minute (see below), so each press adds at least $0.0044. | $0.0044/min | Nothing extra. A `SendDigits` call also needs a stream to listen: $0.0044/min. |

ConversationRelay (candidate 4): not tested. It adds $0.07/min to every minute of the call, hold included, and needs onboarding first.

Prices are from [Twilio's US voice pricing page](https://www.twilio.com/en-us/voice/pricing/us), read today: outbound local calls $0.0140/min, inbound local $0.0085/min, Media Streams $0.0044/min, ConversationRelay $0.07/min.

**Measured spend for these 21 calls** (Twilio usage records for today): $0.6793 in total. That is $0.294 for 21 outbound minutes, $0.1785 for 21 inbound minutes to the test menu, and $0.2068 for 47 Media Stream minutes. Every 23–33 s call was billed as one minute per leg. 47 stream minutes equals 2 streams per call (the caller's and the test menu's own) plus one extra for each reconnect call, which is how we read "each stream is billed at least a minute". The test menu's leg and its stream exist only in this test.

All Twilio webhooks and WebSockets passed `X-Twilio-Signature` validation; Twilio recorded no errors or warnings on any of the 21 calls.

## Recommendation

Use candidate 3: listen with a one-way `<Start><Stream>` and press keys with a call update to `<Play digits>`. It landed 5 of 5 keys in 522–1,225 ms, the stream survived every update with no gap in the audio, and it adds nothing beyond the $0.0044/min stream. Its weak point is speaking, which goes through `<Play>` of a hosted clip and took 0.8–1.6 s, so use `SendDigits` only to replay a saved route at the start of a call, and drop tones as audio, which never registered as a key.

## Still unproven

- **A real outside helpline.** `REAL_IVR_NUMBER` is not set, so every call was between our own two numbers, which may not take the same path as a call to another company. Tones in particular may behave differently on a real carrier path.
- **Tones in other shapes.** Only one tone was tried: 200 ms, each frequency at about −13 dBFS. Longer or quieter tones were not tested.
- **Delay from AWS.** The server was in India. From `us-east-1`, near Twilio's US1 region, the REST part of the delay (266–963 ms here) should be shorter; not measured.
- **Menus that keep talking.** Our menu went silent while it waited for a key, so the reconnect gap cost no speech. A menu that talks over the key press would lose about 0.4 s of it.
- **Longer calls.** Every call lasted under 35 s, with one key press. Several presses, `*` and `#`, and an hour on hold were not tried.
- **Bringing the user in.** Not tested for any candidate, including whether `<Start><Stream>` survives a `<Dial>` or `<Conference>` update.
- **Stream billing.** "At least a minute per stream" is inferred from the usage totals, not from Twilio's documentation.
- **Cost per held minute.** Still not measured: no hold was simulated, and no speech-to-text or model calls were made.
- **Speech-to-text.** The ConversationRelay column was not run, and no transcript was checked; the "known sentence heard" result is from audio levels on both ends of the call.

## How these numbers were worked out

- `results/results.jsonl`: one line per call from `src/analyse.ts` (keys, delays, gaps in our audio, speaking).
- `src/segments.ts`: what we missed of the menu's speech, segment by segment, from the test menu's own stream. For `senddigits` it replaces `analyse.ts`'s "missed" figures, which align the two clocks on the first speech we hear and so are wrong when we never hear the prompt.
- `src/summarise.ts`: answer-to-key times. `src/cost.ts` and Twilio's usage records: spend.
- The per-call timelines in `data/calls/` hold energy levels and times only, no audio, and stay local (git-ignored).
