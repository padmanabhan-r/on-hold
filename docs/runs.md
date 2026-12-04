# Runs

Real calls: date, target, attempts, result, measured numbers. No phone numbers.

## 24 Nov 2026: how the assistant presses a key (spike `2026-11-23-press-keys`)

- **Target:** the test menu on the demo helpline's number, called from the assistant's line. Both are my own numbers. No real helpline was called (`REAL_IVR_NUMBER` not set).
- **Server:** a laptop in India behind a Cloudflare quick tunnel, not AWS.
- **Tested:** four ways to press a key while listening. ConversationRelay was not tested.
- **Results:** a key counts only when the test menu logged it.

  | Candidate | Keys landed | Delay, request to key logged | Gap in the audio at the press |
  |---|---|---|---|
  | Tones sent as audio on `<Connect><Stream>` | 0 of 6 | – | – |
  | `<Play digits>` update, then a new `<Connect><Stream>` | 5 of 5 | 564–1,220 ms | 385–459 ms |
  | One-way `<Start><Stream>` plus `<Play digits>` updates | 5 of 5 | 522–1,225 ms | none |
  | `SendDigits` on call creation | 5 of 5 | key 8.76–8.81 s after answer (7 s of pauses) | none, but nothing was heard until the digits had been sent |

- **Speaking a recorded TTS clip:** worked on all 21 calls. It took 382–442 ms on a stream, and 803–1,607 ms by `<Play>` update.
- **Spend:** $0.6793 for the 21 calls, from Twilio's usage records. This covers both legs and 47 stream minutes.
- **Cost per held minute:** still not measured.
- **Details:** [`spikes/2026-11-23-press-keys/RESULTS.md`](../spikes/2026-11-23-press-keys/RESULTS.md).

## 24 Nov 2026: bringing the user into the call (spike `2026-11-24-ring-back`)

- **Target:** the test menu on the demo helpline's number, called from the assistant's line. Its "person" is an echo. The user was the test user's Indian mobile (rung from the US line), then Chrome on the laptop. No real helpline was called.
- **Server:** a laptop in India behind a Cloudflare quick tunnel, not AWS.
- **Calls:** 7. Two dry runs with my own lines and a headless browser. Three to the user's phone: one ended by a bug in my join timer, one joined, one declined. Two from the browser.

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

## 28 Nov 2026: web app on a phone-sized screen (`pwa` task 5 checkpoint)

- **Target:** the recorded demo call (Cobweb Lane Power and Light, fictional) played in the browser. No phone call was placed, no server or outside service was called, and no real helpline was involved.
- **Served by:** the Vite dev server on the laptop behind a Cloudflare quick tunnel. `/`, `/call`, `/manifest.webmanifest` and `/sw.js` all returned 200 over HTTPS. The first tunnel dropped while the Mac slept, and a new one (new address) was started.
- **Checked by:** headless Chrome over the tunnel, scripted to tap Try it, read the map's nodes and edges from the page every 100 ms, and screenshot at set moments. Once at 390 × 844 (phone, touch), once at 1280 × 800. Not yet on a real phone.
- **Map changes, seconds after Try it** (the same at both widths, ±0.1 s from the 100 ms polling):

  | Time | Nodes | Edges | What appeared | Status line |
  |---|---|---|---|---|
  | 0.1 s | 1 | 0 | Call start | Dialling |
  | 2.1 s | 2 | 1 | Main menu | In the menu, pressing keys |
  | 6.1 s | 3 | 2 | Billing menu, edge labelled 2 | In the menu, pressing keys |
  | 14.1 s | 4 | 3 | Queue, edge labelled 1 | Hold music, listening for a person |
  | 50.1 s | 4 | 3 | Queue node becomes Person | A person answered (hold 0:36) |

- **Nodes stayed in place:** 0 of 4 nodes changed position in the map at either width. The view zooms out as nodes arrive (phone scale 1.40, then 1.09, then 0.79), so on screen the whole map shrinks and shifts.
- **Page width:** 390 px at every sample, so no sideways scrolling. No console errors.
- **Looked wrong (left for task 7):**
  - Edges drop out of the page on the 1 s tick. The 100 ms polling saw no edges in 21 samples, about once a second. A later run of 200 samples, 25 ms apart during the hold, saw no edges in any of them, but every screenshot showed all edges. The cause is not found. An unconfirmed guess: the map's nodes are rebuilt on every tick, and React Flow hides edges until it measures the new nodes.
  - The line from Call start stops short of the main menu node, at both widths.
  - At 390 × 844, when a person answers, the join panel covers the hold time and the status line.
  - At 390 × 844, the transcript line runs under the bottom bar.
  - The key pressed shows on the map only when the next menu arrives: key 2 was pressed at 3.5 s and appeared at 6.1 s.
  - The ring of dots around the current node looks like selection handles.
- **Still to check on the phone:** the map draws itself and its lines stay visible; time from opening the link to a live call (target under a minute); Add to Home Screen; Notify me asks only when tapped, and the notification arrives when the person answers; Join, and the missed ending if the 30 s run out; the layout with the browser's own bars showing.

## 30 Nov 2026: web app after three checkpoint fixes (recheck)

- **Target:** the same recorded demo call (Cobweb Lane Power and Light, fictional) in the browser. No phone call was placed and no real helpline was involved.
- **Served by:** the Vite dev server on the laptop behind a new Cloudflare quick tunnel (HTTPS returned 200). Both run in the user's own Terminal windows.
- **Checked by:** headless Chrome on the local review page, which renders the real app with the recording delivered up to the hold, person-answered or saved moment. Screenshots at 390 × 844, 360 × 640 and 1280 × 800 for each, plus DOM measurements. Not yet on a real phone.
- **Fixes checked** (commits `a1b58f4`, `afb4c10`, `2d40b1d`, `31a2aa9`):
  - **The map branches.** Each menu's options fan out in one row under it: main menu 1, 2 (taken), 3; billing menu 1 (taken), 2, 3. Options not taken are faint dashed stubs, from the prompt text only, so the Saved map branches too.
  - **Short names.** Nodes read Call start, Main menu, Billing and refunds, Refund queue (then Person). Head line: "Main menu › Billing and refunds › Refund queue". Full prompts stay in "The path so far" and in each node's accessible name.
  - **Person answered.** Status, hold time and Join are all visible with no overlap at 390 × 844 and 360 × 640. The transcript ends above the bottom bar in every state measured.
  - **Saved dates.** Dates use the device's own time zone. "Nov 29" came from the review page, which stamped the saved tree a day early, not from the app; it now shows Nov 30, 2026 in IST.
- **Measured** (on-screen boxes, px from the top):

  | State | Viewport | Map height | Smallest map label | Overlaps | Under the bottom bar |
  |---|---|---|---|---|---|
  | hold | 390 × 844 | 380 | 11.8 px | none | none |
  | hold | 360 × 640 | 225 | about 6 px | none | none |
  | person | 390 × 844 | 365 | 11.8 px | none | none |
  | person | 360 × 640 | 161 | about 4 px | none | none |
  | person | 1280 × 800 | 460 | 13.2 px | none | none |

- **Looked wrong (left for task 7):**
  - At 360 × 640 the map is too small to read (161 px tall when a person answers). Requirement 9.6 names only 390 × 844, which holds.
  - Stub labels are cut off mid-word ("Report a power cut or flickerin…").
  - On the phone the zoom bar covers part of the bottom row's stubs.
  - On the Saved map at 390 × 844 the "Billing and…" node is cut short because the date takes two lines.
  - The first-run edge flicker from 28 Nov was not rechecked.
- **Still to check on the phone:** everything listed on 28 Nov.
## 30 Nov 2026: web app redesign ("the lab at night") and deploy
- **Target:** the recorded demo call to Cobweb Lane Power and Light (fictional) in the browser. No phone call was placed and no real helpline was involved.
- **Checked by:** headless Chrome on the local review page (the real app with the recording delivered up to a chosen moment), then on the deployed site at `https://onhold.hammerlimbo.site` driven through one whole demo call (tap Call Cobweb Lane, hold, a person answers, Join, the call ends, Saved menus, Plans). Not yet on a real phone.
- **Map lines (the old "lines disappear"):** the cause was the 1 s tick rebuilding the map's nodes. React Flow drops a rebuilt node's handle bounds and hides its edges until it measures the node again, which a node of unchanged size never triggers. Nodes now carry their size and handles, the layout is built once per map view, and a line draws once. Sampled every 50 ms for 10 s on hold: 3 of 3 lines drawn and solid in 200 of 200 samples at 390 × 844 and 200 of 200 at 1280 × 800. The same check passed on the fix alone, in the old look.
- **Map fits its box:** no node outside the map and none under the zoom buttons on hold, when a person answers or after the call ends, at 390 × 844, 1280 × 800 and 360 × 640. When a person answers on a phone the map shows its last two rows (the current node, its menu and that menu's options), cropped between rows; after the call every node shows, Call start included.
- **Map label size, as rendered:**
  | State | 390 × 844 | 360 × 640 |
  |---|---|---|
  | On hold | 11.3 px | 9.2–9.5 px |
  | A person answered | 10.6 px | 8.4 px |
  | Call ended | 10.6 px | 9.2 px |
  9 px at 360 × 640 is kept for now (decided 30 Nov): the whole four-row menu has to fit the box after the call, and the hold timer has to stay above the footer.
- **360 × 640, a person answered:** timer 371–423 px, Join panel from 470 px, Join 72 px tall; nothing overlaps. At 390 × 844 the timer ends at 569 px and the panel starts at 578 px, with an 88 px Join.
- **Option labels:** end on a whole word ("Report a power cut", "Your meter is moving", "Pay a bill", "A bill sent"); the full option is the label's title.
- **Checks:** web lint, typecheck, 168 of 168 tests and build pass; the phone-number check passes.
- **Deploy:** Cloudflare Pages deployment `c00d19ff`. `/`, `/plans`, `/saved`, `/call`, `/privacy` and `/.well-known/assetlinks.json` return 200.
- **Digital Asset Links:** `/.well-known/assetlinks.json` lists both SHA-256 fingerprints for `site.hammerlimbo.onhold`, the upload key's (`3A:2A:…:05:07`) and Play's app-signing key (`24:CB:…:9B:70`). Google's Digital Asset Links API (`statements:list` for the site, `delegate_permission/common.handle_all_urls`) returns both statements. Opening the Play-installed app without a browser bar is not checked yet; that needs the phone.
- **Still to check on the phone:** the map lines, the motion at 60 fps, the person-answered chime and tab title, Join, and the Play-installed app opening without a browser bar.
## 30 Nov 2026: demo helpline proof calls (`call-engine` task 3)
- **Target:** the demo helpline (Cobweb Lane Power and Light, fictional), called from the assistant's line. Both are my own numbers. No real helpline was called.
- **Server:** the laptop in India behind a Cloudflare quick tunnel, the demo number's voice URL pointed at it for the run and restored afterwards (an exact-match lookup after the run found it no longer points at the tunnel).
- **How:** the hand-run `apps/server/scripts/call-demo.ts`, one call at a time, `TimeLimit` 240, no retries, each placed only after the spend gate passed. The recording call pressed 2 then 1 and recorded the helpline over a one-way `<Start><Stream>`; ElevenLabs batch STT (`scribe_v3`) wrote the timestamped transcript.
- **Calls:** 2 of the 3 allowed for this task. Both reached the simulated agent: 2 of 2.
  | Call | Pressed by | Heard | Agent's first word | Twilio cost |
  |---|---|---|---|---|
  | 1 | `SendDigits` 2 then 1 | queue line, music, the announcement, agent, goodbye; not the menus | 71.9 s after answer (stream started 33.2 s after answer, agent 38.7 s later) | $0.0530 |
  | 2 | `<Play digits>` after each prompt | fictional-company line, greeting, main menu, billing menu, queue line, music, announcement, agent, goodbye | 72.9 s into the recording, at most 74.1 s after answer | $0.0530 |
- **Why call 1 missed the menus:** Twilio plays `SendDigits` once the call connects and runs the call's TwiML only after the last digit, so the stream started after both menus had played. Call 2 pressed its keys with `<Play digits>` from TwiML that had already started the stream.
- **Hold on call 2:** 30.9 s of music (41.2–72.2 s), with the announcement 13.6 s into it. Neither call had speech from the caller, so the agent's two speech Gathers heard nothing and it said goodbye (89.8 s on call 2). No model call was made on either.
- **Cost per call:** outbound leg $0.0280 (91 s and 94 s), helpline's inbound leg $0.0170, from Twilio's prices on each call; the stream's $0.0080 is an estimate, since the Call resource carries no stream price. Outside Twilio: batch STT of 59.5 s and 93.6 s of audio, not priced here.
- **Real_Call_Run so far:** 2 of 10 calls, $0.1060 of the $1.00 cap.
- **Fixtures:** call 2's text and timings are `DEMO_HELPLINE_CALL` in `packages/protocol`. Five clips cut from its audio are in `apps/server/test/fixtures/calls/` (whole call 749 KB; hold music, announcement, agent greeting, silence 40–100 KB each). The untrimmed recordings were deleted.
## 30 Nov 2026: the engine's first call, on a saved route (`call-engine` task 7)
- **Target:** the demo helpline (Cobweb Lane Power and Light, fictional), from the assistant's line, through the server's own call engine. No real helpline was called.
- **Server:** the laptop in India behind the same Cloudflare quick tunnel, restarted on port 8787 with the engine's code; the demo number's voice URL pointed at it.
- **How:** `POST /api/calls` on the server with `{"companyId":"demo-helpline","reason":"I was charged twice for my electricity bill and need a refund"}`. The browser's demo tree was saved first from task 3's recorded call (`seed-demo-tree.ts`), so the engine took the saved route. STT and the menu model were not wired in yet (task 8), so the call could only follow the route and listen.
- **Calls:** 1 (task 7's one). Spend gate before placing: $0.106 priced plus $0.57 worst case for this call, $0.676 of $1.00.
- **What happened** (seconds after the helpline answered):
  - Goal label from the Planning_Model before dialling: `refunds`, in about 1.2 s (the same model took 0.9–1.4 s on two hand-run asks).
  - `SendDigits` `WWW2WWW1`. The stream started 8.2 s after the answer, after the last digit, as call 1 of task 3 showed it would.
  - The first Segment was 2.92 s long: the queue line ("Thank you. Please hold…", 2.1 s, plus 0.6 s of silence and 0.1 s of pre-roll). So both keys landed. Then 15 s, 15 s and 5.56 s Segments over the hold music, its announcement and the agent's greeting, about 43 s after the answer.
  - The stream carried 2,858 media messages (57.2 s, no gap) and stopped when the helpline hung up at 65.4 s. The engine ended the call `cut_off` and wrote a summary built from the path ("Pressed 2, then 1. The call was cut off.").
  - Every webhook and the media WebSocket passed the `X-Twilio-Signature` check; none was refused.
- **Not shown on this call:** a key pressed with `<Play digits>` (it needs STT and the Fast_Model to choose a key; task 8's call works the menu with it).
- **Cost:** $0.0530 from Twilio's prices, about an hour after the call: outbound $0.0280 (66 s), inbound $0.0170 (66 s), and the stream's $0.0080 as an estimate. Outside Twilio: one Planning_Model ask (about 157 tokens in, 16 out); no STT.
- **Real_Call_Run so far:** 3 of 10 calls, $0.1590 of the $1.00 cap.
## 30 Nov 2026: working the menu, attempt 1 (`call-engine` task 8)
- **Target:** the demo helpline, from the assistant's line, through the engine with realtime STT and the Fast_Model, from a browser id with no saved tree.
- **Result:** 0 of 1. Twilio reported the call `busy`, 0 s. The Cloudflare quick tunnel to the server had stopped before the call (its process was gone and the public URL no longer answered), so the demo helpline's webhook could not be reached, and none of the call's status callbacks reached the server. Nothing was heard, keyed or transcribed.
- **Spend gate before placing:** $0.159 priced plus $0.57 worst case, $0.729 of $1.00.
- **After:** the demo number's voice URL was restored (to its earlier, empty value), since it pointed at the dead tunnel.
- **Cost:** not priced by Twilio at the time of writing (a busy call has no talk time).
- **Real_Call_Run so far:** 4 of 10 calls.
- **Later:** Twilio never priced the busy call (still empty 15 hours on; it never connected). With the owner's yes, the run's ledger counts it at $0.00, a settlement the spend gate accepts only for a call that ended unanswered with 0 s of talk.
## 1 Dec 2026: working the menu, attempt 2 (`call-engine` task 8)
- **Target:** the demo helpline (Cobweb Lane Power and Light, fictional), from the assistant's line, through the engine with realtime STT and the Fast_Model, from a new browser id with no saved tree. A headless browser was registered to take the call if a person answered. No real helpline was called.
- **Spend gate before placing:** $0.159 priced, the busy call at $0.00, plus $0.57 worst case for this call: $0.729 of $1.00.
- **Result:** 0 of 1 reached the agent. No key was pressed.
- **What happened** (seconds after the start request):
  - Goal label from the Planning_Model before dialling: `billing`, at 0.98 s.
  - STT heard every line: the fictional-company line, the greeting and the start of the main menu as one 15 s Segment (21.0 s), then the rest of the menu (27.7 s), then the main menu three more times (46.4 s, 64.6 s, 81.7 s) as the helpline repeated it for want of a key.
  - The helpline hung up at 91.7 s; the engine ended the call `cut_off` and the Planning_Model wrote the summary (93.9 s). The stream carried 4,341 media messages with no gap; every webhook passed its signature check.
- **The defect (task 24):**
  - *Current behaviour:* the Fast_Model thinks before it answers, and thinking counts toward `max_tokens`. On the menu asks it spent the whole 200-token cap on thinking and wrote no answer (`stop_reason: max_tokens`, one empty thinking block), so each ask was read as "wait" and nothing was logged.
  - *Expected behaviour:* each menu ask returns an Action within Model_Timeout (4 s), so the engine presses 2 for billing and refunds, then 1 for a refund, and reaches the queue.
  - *Unchanged behaviour:* a reply that really is invalid, or a timeout, still means "wait" for the menu, "unsure" on hold and a summary built from the Call_Path at the end.
  - *Measured on the same menu text, with the real models:* thinking off answered 3 of 3 in 1.1 to 2.5 s, pressing 2 once the whole menu was heard; adaptive thinking at effort `low` with room to finish took 4.4 s on the whole menu, past Model_Timeout. The Planning_Model answered the goal ask in 0.75 s with thinking off.
  - *Fix:* every ask made during a call runs with thinking off (Haiku 5.5 `disabled`, Sonnet 5.5 `between_tools`), with more room in `max_tokens`, and the simulated agent's replies the same; a reply with no usable answer is now logged with its stop reason. `apps/server/test/regressions/thinking-used-up-the-menu-answer.test.ts` answers the way the API did on this call: 3 of its 4 tests fail with thinking on, and all 4 pass with the fix. The replay fixtures can't hold this defect, since they replace the model at the providers boundary.
- **After:** the demo number's voice URL was restored to its earlier, empty value.
- **Cost:** not priced by Twilio at the time of writing. Outside Twilio: STT of the Segments, one Planning_Model goal ask, five Fast_Model menu asks, one summary.
- **Real_Call_Run so far:** 5 of 10 calls; $0.159 priced, one busy call settled at $0.00, this call unpriced.
- **Later:** Twilio priced the call: outbound $0.0280 and the helpline's inbound $0.0170, 87 s each, with the stream estimated at $0.0080, $0.0530 in all.
## 1 Dec 2026: menu, hold and a person, joined from the browser (`call-engine` tasks 8 and 9)
- **Target:** the demo helpline (Cobweb Lane Power and Light, fictional), from the assistant's line, through the engine with thinking off for every model ask, from a new browser id with no saved tree. A headless browser with a fake microphone was registered to take the Browser_Leg and tapped Join 2 s after it rang. No real helpline was called.
- **Spend gate before placing:** $0.212 priced over 5 calls, plus $0.57 worst case for this call: $0.782 of $1.00.
- **Result:** 1 of 1. Two keys pressed, the queue reached, a person detected, the notice said, the browser joined.
- **What happened** (seconds after the start request):
  - STT heard the fictional-company line, the greeting and the main menu as two Segments (26.3 s and 32.9 s). No key was pressed on that split first hearing; on the helpline's repeat (50.5 s) the Fast_Model pressed 2 for billing and refunds, 1.4 s after the Segment.
  - The billing menu (65.6 s): it pressed 1 for a refund, 1.4 s after the Segment, with the reason "Caller needs a refund for a double charge; refund option is press one."
  - "Please hold for the refunds team" (71.4 s), then `on_hold` (72.6 s). Two hold announcements were labelled `menu` and never taken for a person.
  - The agent's greeting (109.1 s) was taken for a person at 0.95 confidence; the notice was said by one clip, and the Browser_Leg rang only after it finished (122.2 s).
  - The browser joined 2.0 s after the ring (124.2 s); the server sent `user_joined` and stopped the Listen_Stream 0.25 s later, after 5,764 media messages with no gap. The browser heard the far end at 125.8 s.
  - The call ended at 156.9 s (`ended`), and the Planning_Model wrote the summary 1.6 s later. The Call_Record holds 84 s on hold, no number and no audio.
  - The route (2, then 1, then the queue, then a person) was merged into this browser's saved tree. No model reply came back without an answer; every webhook passed its signature check.
- **After:** the demo number's voice URL was restored to its earlier, empty value.
- **Cost:** $0.0795 for the Twilio legs the run counts, priced by Twilio: outbound $0.0420 and the helpline's inbound $0.0255, 147 s each, with the stream estimated at $0.0120. Outside Twilio: STT of the Segments, one Planning_Model goal ask, the Fast_Model menu and hold asks, one summary.
- **Real_Call_Run so far:** 6 of 10 calls, $0.2915 of the $1.00 cap.
## 1 Dec 2026: the phone checkpoint, first call (`call-engine` task 11)
- **Target:** the demo helpline (Cobweb Lane Power and Light, fictional), started from the app on a phone, on its first visit to the server's address. No real helpline was called.
- **Spend gate before placing:** $0.2915 priced over 6 calls, plus $0.57 worst case for this call: $0.8615 of $1.00.
- **Result:** the engine worked the call: it pressed 2 (51.4 s), then 1 (67.1 s), was on hold at 72.8 s, and took the agent's greeting for a person at 0.93 (108.1 s). The phone never showed any of it: the page stayed on "Connecting", nothing rang, and the call ended `missed` at 120.9 s, 0.3 s after the Browser_Leg was rung. 48 s on hold.
- **The defect:**
  - *Current behaviour:* a first visit has no Anonymous_Id cookie. Starting a call sent the token request and the start request at once, with the App_Socket beside them, and the server gave each cookie-less request its own new id. The call belonged to one id, the page registered for the Browser_Leg under another, and the App_Socket (refused once for having no cookie) came back with whichever cookie arrived last. So the page got none of the call's events, and the Browser_Leg rang an identity no page had registered, which Twilio ended at once.
  - *Expected behaviour:* the call, the Browser_Leg registration and the App_Socket share one id, so the page follows the call and rings when a person answers.
  - *Unchanged behaviour:* a browser that already has its id starts as before; a call is still started with only the Company_Id (or the typed number) and the reason.
  - *Fix:* the page asks for its Access_Token first, which gives a first visit its id, then opens the App_Socket, registers with that same token and sends the start request. If the token request fails, the start request gives the id and the rest follow it. `apps/web/test/regressions/first-visit-one-identity.test.ts` answers the way the server does, with a new id for every request without a cookie: it failed with two ids before the fix and passes with one after.
- **Cost:** $0.0795 for the Twilio legs the run counts, priced by Twilio: outbound $0.0420 and the helpline's inbound $0.0255, 122 s each, with the stream estimated at $0.0120.
- **Real_Call_Run so far:** 7 of 10 calls, $0.3710 of the $1.00 cap.
## 1 Dec 2026: the phone checkpoint, second call (`call-engine` task 11)
- **Target:** the demo helpline again, from the same phone after the first-visit fix was live and the page reloaded. No real helpline was called.
- **Spend gate before placing:** $0.3710 priced over 7 calls, plus $0.57 worst case for this call: $0.9410 of $1.00.
- **Result:** 1 of 1. The phone followed the call from start to end and joined it.
- **What happened** (seconds after the start request):
  - Listen in was turned on before the helpline answered, so the menu, the hold and the agent played on the phone.
  - The main menu came in two Segments (27.0 s, 33.7 s); no key on that split first hearing. On the repeat (51.8 s) it pressed 2, 1.4 s after the Segment.
  - The billing menu (67.4 s): it pressed 1 for a refund, 1.3 s after the Segment.
  - "Thank you. Please hold for the refunds team." (73.1 s), then `on_hold` (74.5 s). The two hold announcements were labelled `menu`.
  - The agent's greeting (110.2 s) was taken for a person at 0.95, and the notice was said. The Browser_Leg rang after the notice (123.0 s), and the phone was in the call 1.1 s later; the Listen_Stream stopped 0.7 s after that, after 5,699 media messages.
  - Paddy talked with the agent for about a minute and ended the call from the app (183.3 s, `ended`). The summary followed 2.5 s later.
- **No saved route on this call:** the first phone call's route was saved under the other id the first-visit defect gave out, so this phone's id had no tree yet; this call saved one.
- **Found on this call, fixed since:**
  - *Hold time:* the Call_Record counted hold from `on_hold` to the end of the call, so it said 109 s where the hold was 35.7 s (to `person_detected`); the proof call before it said 84 s for 36.5 s. The app's own timer was right. The record and the summary request now count the hold the way the app does, and the summary is given the hold length (it had written "The lines show no hold length"). Regression: `apps/server/test/regressions/hold-time-stops-when-a-person-answers.test.ts`, 4 tests that failed before the fix.
  - *Listen in:* the call's audio played with a light crackle on the phone. Each 100 ms piece was an 8 kHz buffer the browser resampled on its own, so the edge of every piece clicked, 10 times a second (an error of 0.55 at the edges on a signal peaking at 0.51, measured in headless Chrome). The player now resamples the stream itself as one unbroken signal. Regression: `apps/web/test/regressions/listen-in-crackle.test.ts`.
- **After:** the demo number's voice URL was restored to its earlier, empty value. The run ends here, with $0.55 of the cap left: less than one more call's $0.57 worst case.
- **Cost:** $0.0795 for the Twilio legs the run counts, priced by Twilio: outbound $0.0420 and the helpline's inbound $0.0255, 173 s each, with the stream estimated at $0.0120. The phone's own leg (about 1 minute) is about $0.004 at Twilio's list price.
- **Real_Call_Run so far:** 8 of 10 calls, $0.4505 of the $1.00 cap.
## The cost of a held minute (`call-engine` task 11)
- **Measured over:** 107.5 s on hold across three calls today: the proof call (36.5 s), and the two phone calls (35.3 s and 35.7 s), each from `on_hold` to `person_detected`.
- **From Twilio's prices for those calls' legs:** the outbound leg bills $0.0420 for 3 started minutes, $0.0140 a minute; the demo helpline's inbound leg $0.0255 for 3, $0.0085 a minute. Twilio bills a leg by the started minute, so a held minute costs a leg's minute rate.
- **Estimate:** the Media Stream at $0.0044 a minute (Twilio prices it only in the account's usage totals, not per call).
- **A held minute, Twilio:** $0.0184 on a real helpline (outbound and stream); $0.0269 on the demo helpline, which also pays for its own inbound leg.
- **Outside Twilio:** speech-to-text of the hold at $0.22 an hour, $0.0037 a minute; the Fast_Model's hold asks come to under $0.001 a call.
- **The saved-route call the checkpoint names** was not repeated: one more call would have passed the run's $1.00 cap at its worst case, and the owner chose to skip it. A real call on a saved route was made on 30 Nov (task 7, above).
## 1 Dec 2026: the first demo call from the AWS server (`call-engine` task 22)
- **Target:** the demo helpline, from the app at call.hammerlimbo.site on the owner's phone, after the call server moved to AWS (one t4g.micro EC2 instance behind Caddy, `5cee215`) and the demo number's voice URL was pointed at it. One call; Twilio's own `TimeLimit` and the server's daily limit applied.
- **What happened** (seconds after the start request): the stream started at once; Listen in on at 6 s; the main menu was heard and 2 pressed at 41 s, 1 at 54 s; on hold at 71 s; Morgan taken for a person at 94 s; the browser rung at 105 s and joined 0.9 s later, with the stream stopped 0.04 s after the join; the owner ended the call at 157 s. 23 s on hold.
- **The owner's notes:** the call sounded clean, with no crackle; the first key waited for the menu to repeat; the page said "Dialing" after the line had answered. Both were fixed the same afternoon: the split menu is now read as pieces and keyed on its first hearing (`daea53b`), and the page says "Connected, listening to the menu" the moment the line answers (`3c150a5`).
- **Cost:** not priced by Twilio before the server was redeployed; at list price, outbound 3 min $0.042, the demo line's inbound 3 min $0.0255, the stream $0.013 and the browser leg about $0.004: about $0.085.
- **Not done yet for task 22:** a demo call with the phone ring after signing up.

## 1 Dec 2026: the first real helplines, from the AWS server (`call-engine` task 23)
- **How:** three calls placed from the app at call.hammerlimbo.site by the owner, signed in, joining in the browser, each with the owner's yes for that company. Every number was checked on the company's own site and sits only in the server's company list. Each call ran under the $1.00 cap.
- **Apple Support, 16:33 IST:** reason "I have a question about AppleCare+ coverage for my iPhone". Apple answered with a voice assistant, not a keypad menu. On Hold answered it only after Apple's "Are you still there?" (51 s), Apple understood it, and On Hold then stayed silent through Apple's follow-up question until the owner ended the call (131 s). Twilio: outbound $0.042 priced, stream $0.013 estimated.
- **Apple Support, 17:39 IST:** On Hold explained the problem and asked for an advisor; Apple tried to transfer, then said its advisors were closed (open 8 a.m. to 9 p.m. Central) and hung up (82 s). On Hold answered twice, 3 s apart, the second over Apple's re-prompt. Twilio: $0.028 priced, stream $0.009 estimated.
- **Marriott Reservations, 17:43 IST:** reason "I have a question about booking a room in Chicago next month". A voice assistant again. On Hold answered statements as well as questions and repeated its request for an advisor; after the transfer, a survey offer (On Hold declined it with a key) and 25 s on hold, a person, James, answered. On Hold took him for the menu and spoke to him instead of giving the notice and ringing the owner, who ended the call (166 s). Twilio: $0.042 priced, stream $0.013 estimated.
- **Result:** 3 of 3 calls connected and worked a voice assistant; 1 of 3 reached a person, who was missed. No number was spoken or keyed for the caller.
- **Fixed since, each with a regression test built from these transcripts:**
  - Answering a voice assistant at once, answering its follow-up questions, and a reply parser that reads the first JSON object only (`ada14f7`).
  - Listen in plays both sides of the call, with a light for who is talking (`14536ae`).
  - The summary says who said what and how the call really ended (`ad6204f`).
  - Waiting for the line to fall quiet before speaking, and never answering what was said over On Hold (`6720cde`).
  - Answering only questions, never repeating a sentence, and looking for a person at every step of the call, including after a survey key (`f9e70e5`).
  - A voice assistant drawn as one step on the map, so calls through it merge (`b9229a7`).
  - A voice agent that talks to voice assistants while the engine keeps listening and takes the line back for a person, with the engine's own answers as the fallback (`23b1c24`, `7ce7168`); explaining the problem before asking for a person (`1185b68`); never answering with a fact the reason doesn't state (`61e4a24`).
## 1 Dec 2026: a real helpline through the voice agent, from the AWS server (`call-engine` task 23)
- **Costco Member Services, 20:45 IST:** placed from the app at call.hammerlimbo.site by the owner, signed in, joining in the browser, with the owner's yes for this company and the number checked on Costco's own site. Reason: "I'd like to ask about upgrading my membership to Executive and how the annual reward works." Under the $1.00 cap.
- **What happened** (seconds after the start request):
  - The line answered at 9 s with a hold-volume message, then Costco's AI virtual assistant ("not a live agent") asked "Tell me, how can I help you?".
  - At 45 s the engine handed the line to On Hold's voice agent, which explained the question. Costco's assistant answered it itself (an Executive member earns a 2% annual reward, mailed with the renewal notice), asked twice whether the caller had a membership and asked for the phone number on file; nothing was given, and it transferred the call ("Your estimated wait time is 20 minutes").
  - At 115 s the hold began and the engine took the line back from the agent. After 30 s on hold a person answered: "Thank you for calling Costco Membership Services. My name is Joseph. How can I assist?" (146 s). The engine knew him for a person at once, played the notice, and rang the owner's page 13 s later, when the notice ended (159 s).
  - Joseph said nothing after the notice and waited. The owner tried to join, but the page's Join button had already gone grey, and the server's 30 s window passed at 189 s. On Hold apologised to Joseph and ended the call (`missed`); 30 s on hold.
- **Defects found, fixed since:**
  - *Join greyed out early:* the page counted its 30 s from the person, the server from the ring, 13 s later, so Join was disabled 13 s before the server stopped waiting. The server now sends when its window opens, the page counts from that, Join works while the notice plays and after the count reaches 0, and the page rings and buzzes while the window is open (`d174acd`).
  - *No apology through Listen in:* the server stopped the audio stream the moment the window passed, while the apology was only starting. Listen in now carries the notice and the apology until the line hangs up, and the apology reads "I'm sorry, the customer isn't available right now, so I'll end the call here. Thank you for your time, and goodbye." (`d174acd`).
  - *Voices over each other at the hand-off:* the agent started about a second after taking the line, as Costco's assistant went on talking, and its turn settings let it reply before the other side finished. The line now goes to the agent only after a full second of quiet, the agent waits for the other side to finish and stops if spoken over, and only one On Hold voice is ever on the line (`b712880`).
- **Cost:** Twilio's prices for this call weren't recorded before the server was redeployed, so these are estimates at list price: outbound 3 min $0.042, the listening stream $0.013, plus about $0.006 for the agent's stream while it held the line (about 70 s). Outside Twilio: speech-to-text of 90 s of audio ($0.0055), the models ($0.007) and the voice agent's minutes on ElevenLabs.
- **Result:** the voice agent worked a real company's voice assistant to a transfer, the engine took the line back for the hold and found the person within a second of his greeting, and the notice was given. The join was missed, for the reason fixed above. No number was spoken or keyed for the caller.

## 2 Dec 2026: Sonnet 5.5 for the decisions during a call

- **What:** the Fast_Model moved from Claude Haiku 5.5 to Claude Sonnet 5.5, so one model makes every decision. Thinking stays off (`between_tools`).
- **Measured:** three menu asks on the demo helpline's menus, straight to the Anthropic API from this machine. Main menu: key 2 in 1.75 s and 1.51 s. Billing menu: key 1 in 1.73 s. 3 of 3 chose the right key, all well inside the 4 s Model_Timeout.
- **Tokens:** a menu ask is about 2,350 in and 130 out, about 0.6¢. A hold check is about 360 in and 45 out, about 0.1¢.
- **Cost:** about 4¢ to 12¢ of Claude a call, depending on the hold's length (`docs/business-model.md`).

## 2 Dec 2026: Air India's US line, worked call by call

- **What:** eight test calls from a laptop run of the server to Air India's US toll-free line, with the owner's yes, one
  at a time, each ended at the hold or at a time limit. The reason each time: a baggage question for a New York to Delhi
  trip, with no ticket booked yet. Twilio cost about 3 to 4 cents a call; the run stands at $0.81 of its $3.00 cap.
- **What each call taught, and the fix:**
  - The baggage option asks for a 13-digit ticket number and hangs up without one, and 0 there hangs up too. The model
    now skips self-service lookups when the caller has no booking, and never makes a new booking for a caller who only
    has a question ("new booking" sends a text link and ends the call).
  - A refused key now gets an answer again at once, told which keys the line offers, instead of waiting out the line's
    few seconds.
  - A key is never pressed on a notice that offers none ("This call may be recorded…").
  - Hold music with no words now counts as the hold after 20 seconds.
  - A menu is named by the option that led to it, read from the whole menu heard.
  - With a short checklist read on every menu ask, the call went 3 (international), 6 (any other queries), 5 (general
    inquiries) and reached a person.
- **The biggest defect:** the person greeted the caller by name ("My name is Nidhi. How may I assist you?") and the
  engine answered her as a voice assistant for about 90 seconds instead of giving the notice and ringing the user.
  Someone who gives their name is now taken as a person whatever the model answers, unless the line called itself a
  virtual assistant. Each fix has its regression test.

## 2 Dec 2026: WestJet, Apple Support, Marriott Reservations and Costco, one test call each

- **What:** one call to each from a laptop test run with the voice agent on, as in the live app, each ended at the hold
  (the owner's yes; about 4 cents of Twilio each; the run stands at $0.99 of its $3.00 cap). It was after midnight on
  the US West Coast.
- **WestJet** (a baggage question, no booking): pressed 1 for English at once; the agent explained the question to the
  voice assistant, declined the website, asked for a person once, said honestly it had no Rewards ID or reservation code,
  and reached the queue.
- **Marriott** (a room in Chicago next month): explained, declined the text link, asked for a person, answered "I'm not
  sure" about membership, and reached the queue.
- **Costco** (adding a household member): explained, said it had no membership number to hand, asked for a person, held
  its ground politely when the assistant pushed back, and reached the queue.
- **Apple Support** (AppleCare+ coverage): advisors were closed for the night and the assistant said to call back. Two
  faults: the agent spoke over the assistant when it paused mid-sentence, and it restated the reason when asked what it
  wanted to know. Both are now in the agent's instructions (wait out a sentence left hanging; ask for an advisor instead
  of restating), with a test.

## 2 Dec 2026: Apple Support again, after the agent's two fixes

- **What:** one call from a laptop test run (the owner's yes; $0.054 of Twilio; the run stands at $1.04 of its $3.00
  cap), at 3 a.m. Central, so Apple's advisors were closed again.
- **Result:** half fixed. The agent explained the question, then later asked for an advisor in the new words ("That is
  all the detail I have. Could I speak with an advisor, please?"), and Apple said to call back from 8 a.m. Central.
  But when Apple's assistant trailed off mid-question ("…how to make a claim, or-") the agent spoke into the pause and
  said its opening line again word for word, then a shorter form of it once more, before asking for the advisor.
- **Why:** the voice-assistant agent runs on a small, fast model with a long list of rules, and on this call it did not
  follow two of them.

## 3 Dec 2026: Apple Support on the larger voice model

- **What:** one call from a laptop test run (the owner's yes; $0.036 of Twilio; the run stands at $1.08 of its $3.00
  cap), at 8 p.m. Central, inside Apple's advisor hours, after the voice-assistant agent moved to a larger model.
- **Result:** reached the advisor queue in about two minutes. The agent stated the question once, did not repeat its
  opening line, and asked for an advisor when Apple's assistant checked in. Apple's assistant said warranty questions
  need an advisor and put the call in the queue ("Please hold for an Apple advisor"). The call was ended at the queue
  as planned.

## 3 Dec 2026: Air India, from the app page

- **What:** one call from a laptop test run (the owner's yes; $0.054 of Twilio), started from the app's own New call
  page in a browser on the laptop, with Listen in on, so the page and the call's sound could be checked together.
- **Result:** reached a person in about 1 minute 45 seconds: 3 for international travel, 6 for any other queries, 5 for
  general inquiries, the recording notice, then an agent. On Hold told her an automated assistant was calling for a
  customer. No one joined, so when the join window closed it said the customer wasn't available, thanked her and ended
  the call.

## 4 Dec 2026: Delta, placed as a typed toll-free number

- **What:** one call from a laptop test run (the owner's yes) to Delta's toll-free reservations line, taken from
  delta.com and placed as a typed number, not a listed company, so it ran under its own `number-1…` Company_Id. The
  reason: a question about checked bag fees on domestic flights, with no booking or account number. Friday, 11 a.m.
  Eastern. Ended at 5 minutes, in the queue, as planned.
- **Result:** reached the queue in about 1 minute 25 seconds. Delta's AI voice assistant answered, the voice agent took
  the line and gave the reason, turned down the text link without giving a number, and asked for someone. Delta
  transferred the call. Its assistant then asked for the full name on the account, and the agent said honestly it was
  an automated assistant calling for a customer. Delta put the call in the queue anyway: a survey notice, then SkyMiles
  adverts until the call was ended. No person answered in the 3½ minutes on hold.
- **Defects seen:**
  - *Repeats answered with the topic:* after the name question, Delta asked three times "Sorry, can you please repeat
    that?" and the agent answered "Checked bag fees.", "Baggage fees." and "Could I speak with someone, please?", then
    Delta said "Sorry, I could not understand."
  - *The agent stayed on through the queue:* the engine took the line back at the first transfer ("Transfer your call
    now."), handed it to the agent again for the name question, and did not take it back when the queue began. The
    survey notice and the adverts were each judged a wait, not the queue, so the agent's line stayed open for about
    3½ minutes of hold, until the call ended.
- **Cost:** Twilio hadn't priced the call within 7 minutes of its end. At list price, 288 s outbound is about $0.070
  plus about $0.020 of streams, so about $0.09. The run's real Twilio spend is about $1.32 of its $4.00 cap, but the
  spend gate counts four demo calls and this one at the $0.57 worst case until they are priced ($3.98 now, about $3.50
  once this call is priced), so it will refuse the next test call.
- **Since:** the agent is no longer handed the line once a call has reached the queue; an assistant that speaks
  from the queue gets the engine's own answer (f8a5526, with a test built from this call). The repeated-topic replies
  are still open.
