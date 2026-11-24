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
