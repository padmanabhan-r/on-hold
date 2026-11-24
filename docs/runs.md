# Runs

Real calls: date, target, attempts, result, measured numbers. No phone numbers.

## 24 Nov 2026: how the assistant presses a key (spike `2026-11-23-press-keys`)

- **Target:** the test menu on the demo helpline's number, called from the assistant's line. Both are our own numbers. No real helpline was called (`REAL_IVR_NUMBER` not set).
- **Server:** a laptop in India behind a Cloudflare quick tunnel, not AWS.
- **Tested:** four ways to press a key while listening. ConversationRelay was not tested.
- **Results:** a key counts only when the test menu logged it.

  | Candidate | Keys landed | Delay, our request to key logged | Gap in our audio at the press |
  |---|---|---|---|
  | Tones sent as audio on `<Connect><Stream>` | 0 of 6 | – | – |
  | `<Play digits>` update, then a new `<Connect><Stream>` | 5 of 5 | 564–1,220 ms | 385–459 ms |
  | One-way `<Start><Stream>` plus `<Play digits>` updates | 5 of 5 | 522–1,225 ms | none |
  | `SendDigits` on call creation | 5 of 5 | key 8.76–8.81 s after answer (7 s of pauses) | none, but we heard nothing until the digits had been sent |

- **Speaking our own TTS clip:** worked on all 21 calls. It took 382–442 ms on a stream, and 803–1,607 ms by `<Play>` update.
- **Spend:** $0.6793 for the 21 calls, from Twilio's usage records. This covers both legs and 47 stream minutes.
- **Cost per held minute:** still not measured.
- **Details:** [`spikes/2026-11-23-press-keys/RESULTS.md`](../spikes/2026-11-23-press-keys/RESULTS.md).

## 24 Nov 2026: bringing the user into the call (spike `2026-11-24-ring-back`)

- **Target:** the test menu on the demo helpline's number, called from the assistant's line. Its "person" is an echo. The user was the test user's Indian mobile (rung from the US line), then Chrome on the laptop. No real helpline was called.
- **Server:** a laptop in India behind a Cloudflare quick tunnel, not AWS.
- **Calls:** 7. Two dry runs with our own lines and a headless browser. Three to the user's phone: one ended by a bug in my join timer, one joined, one declined. Two from the browser.

  | | Phone (part A) | Browser (part B) |
  |---|---|---|
  | Reached the user | 3 of 3 rang; 1 joined, as planned | 2 of 2 joined |
  | Hand-over to ringing | 9.05–10.90 s (6.2 s of it is the notice) | 7.23–7.77 s |
  | To joined | answer, then 6.5 s for "press 1" | click to accepted 0.16 s, or 2.67 s with the microphone prompt |
  | Audio (the user's judgement) | 5/5 both ways, no delay or echo | 5/5 both ways on both calls |
  | Price of the user's leg | $0.0496/min | $0.0040/min |

- **Listening stopped at the hand-over:** 7 of 7, with Twilio's `stream-stopped` event 335–764 ms after it started.
- **Declined call:** Twilio reported `no-answer` after the 30 s ring. The far end heard the apology 38.2 s after the hand-over.
- **Spend:** $0.2685 in the usage records at the time of writing. The phone and browser legs were not yet priced; with them, the expected total is about $0.38 (an estimate from the price lists).
- **Details:** [`spikes/2026-11-24-ring-back/RESULTS.md`](../spikes/2026-11-24-ring-back/RESULTS.md).
