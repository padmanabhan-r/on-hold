# Implementation Plan: call-engine

## Overview

The plan has eleven tasks, all required, run in order. Task 1 settles the steering. Tasks 2 and 6 add the Kiro guards: a read-only Safety_Reviewer, a Commit_Guard, a Replay_Hook and a Stop_Gate. Task 3 builds the Demo_Helpline and records it. Tasks 4 and 5 build the pure Call_Engine reducer with its six Safety_Properties, the audio path and the Replay_Runner. Tasks 7 to 9 add Twilio, speech-to-text and the models, and the person-answered path, each proven on one real call. Task 10 moves the web app onto the live App_Socket. Task 11 is the real-call checkpoint on a phone. Tasks 12 to 27 take the app live: which numbers can be called, the caps and a daily dollar limit, the judges' path, sign-up and the phone ring, Listen in, the AWS deploy, a real helpline, measured results, and a page on how Kiro helped shape On Hold.

Each task leaves `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones` passing, and ends with one commit pushed to `origin main`. The bullets under each task come from design.md and add no work beyond the task's own text.

## Tasks

- [x] 1. Steering: the two answers settled in `tech.md`.
  - `tech.md` states: the Call_Engine listens on a one-way `<Start><Stream>` Listen_Stream, presses keys by Key_Press_Update (`<Play digits>`), uses `SendDigits` only to replay a Saved_Route at call creation, and speaks to a menu only by Clip_Update; key tones are sent as audio on no stream, citing the 0 of 6 result in `docs/runs.md` (24 Nov 2026).
  - `tech.md` states the user joins from the browser by default, the Browser_Leg rings only while a Web_App page is open, and ringing the verified phone is a later opt-in not built yet.
  - The error 21216 line is replaced by the business-profile approval of 24 Nov 2026 (calls to +1 allowed), keeping the 21216 link. The Silence_Gate replaces the silence, music and speech check; Web Push (VAPID) is dropped; Cap counters are in memory and a restart resets them. No "Open decisions" section, at most 50 lines, a link kept for every outside fact still stated.
  - `DEMO_NOTICE` in `packages/protocol` holds the text in Req 1.7, and every Recording that quotes the Notice uses the constant.
  - `.env.example` lists `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `ELEVENLABS_VOICE_ID` with empty values and drops the three `WEB_PUSH_` entries.
  - Read the staged diff, commit "Settle how keys are pressed and how the user joins" and push to `origin main`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

- [x] 2. A safety reviewer and a commit guard.
  - Safety_Reviewer: custom agent `.kiro/agents/safety-reviewer.md` ([custom agents](https://kiro.dev/docs/custom-agents)), YAML front matter with `tools: ["read","web"]` and `permissions.rules` allowing `fs_read` only (no `fs_write`, no `shell`). Its prompt is built from `safety.md`: given a diff, check it against each rule and list the rule breaks, each naming the rule, file and line, or say "none".
  - Commit_Guard: a free command hook `.kiro/hooks/commit-guard.json` on `PreToolUse`, matcher `shell` (tool `execute_bash`), running `commit-guard.sh` ([hook actions](https://kiro.dev/docs/hooks/actions)). On a command that runs `git commit`, it scans the staged files and exits 2 with one line on stderr naming the file, never the matched value, when a staged file is a `.env`, holds an unmasked phone number (reusing `scripts/check-phone-numbers.ts`), or holds an API-key or token-shaped value; otherwise exit 0.
  - Prove both with a planted break: run the Safety_Reviewer on a scratch diff that breaks a `safety.md` rule, and attempt a commit with a staged scratch file holding a number-shaped and a key-shaped value. Say what each did, then remove the scratch files and unstage them.
  - Read the staged diff, commit "Add safety reviewer and commit guard" and push to `origin main`.
  - _Requirements: 12.1, 12.2_

- [x] 3. The demo helpline: the menu, the clips, the music with its announcement, and the simulated agent.
  - `apps/server/src/demo-helpline/` (`twiml.ts`, `agent.ts`): the fictional-company first sentence, `DEMO_GREETING`, `DEMO_MAIN_MENU` then `DEMO_BILLING_MENU` after key 2, all text from the protocol Demo_Company constants; `<Gather input="dtmf">`; a wrong or absent key repeats the menu once, then the main menu; a dead-end option plays its "closed in this demo" clip, then the main menu.
  - Keys 2 then 1 play `DEMO_QUEUE_INTRO` and the Hold_Track (30 to 45 s of `music_v2_5` instrumental music with `DEMO_HOLD_MESSAGES[0]` spoken partway through), then the Simulated_Agent within 75 s of answer: `<Gather input="speech">`, replies of at most two sentences from the Fast_Model in the Voice, says it is a simulated agent of a fictional company if asked, asks for no secrets, offers no sale, ends after 120 s, "goodbye" or two empty Gathers with one goodbye line, and plays a stored "say that again" clip on a model timeout.
  - Clips: MP3 in the Voice (`ELEVENLABS_VOICE_ID`), made once by the hand-run `apps/server/scripts/generate-clips.ts` (never in CI), keyed by a hash of text and Voice; a stored clip is served with no ElevenLabs request. Size budget: at most 200 KB per clip, hold at most 1 MB, at most 3 MB in all.
  - Voice URL: exact-match lookup on `DEMO_HELPLINE_PHONE_NUMBER`, re-read just before the write, change only that number's voice URL, keep the old value and restore it at the end of the session; no match writes nothing and stops with an error naming the variable, not its value. Never list the account's numbers.
  - Prove it with at most 3 real calls from the Assistant_Line to the Demo_Number, each `TimeLimit` 240 and under the run's spend rules (see Notes), recording a timestamped transcript of everything heard: menu, music, announcement, agent. Log each call and its cost in `docs/runs.md`.
  - Fixtures: the text transcripts and timings go under `packages/protocol`, so the web replay and the server share them, with no numbers. Any audio clips trimmed from these calls for the fixture tests go under `apps/server/test/fixtures/calls/<fixture-name>/` per `structure.md`, each under 1 MB, from our own demo helpline only.
  - Example tests: the menu TwiML for each key path, the repeat-then-main-menu fallback, and a stored clip served with no ElevenLabs request (the fake counts zero calls).
  - Read the staged diff, commit "Add demo helpline" and push to `origin main`.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 11.13_

- [x] 4. The engine's state machine and events, pure, with the six properties.
  - `apps/server/src/calls/reduce.ts` and `state.ts`: `(state, EngineInput) -> { state, effects }` with the `EngineInput`, `Effect` and `CallState` types in design.md; no I/O. Covers the Allow_List lookup at create-call time, `From` as the Assistant_Line, `TimeLimit` equal to Call_Length_Cap (240 s), one live call per Anonymous_Id and at most 2 per company, the Notice before any ring, no frame to STT after join or Objection, Hold_Cap (180 s, non-demo), and Masked_Numbers in every log, event and record. Call_Events carry `callId` and a `seq` from 0.
  - Six fast-check properties in `apps/server/test/*.property.test.ts`, each at least 100 runs against the real reducer with only `providers/` faked, tagged "Feature: call-engine, Property N":
    - Property 1: a number off the allow-list is never dialled (Req 5.5, 5.6, 11.2).
    - Property 2: the Notice always plays before the user is connected (Req 8.1, 8.2, 11.3).
    - Property 3: nothing is transcribed after the user joins or after an Objection (Req 8.3, 8.8, 11.4).
    - Property 4: no call outlives its cap (Req 5.6, 10.7, 11.5).
    - Property 5: a user never has two live calls, and no company more than Company_Concurrency_Cap (Req 10.2, 10.3, 11.6).
    - Property 6: no full phone number in a log, Call_Event, App_Socket message or Call_Record (Req 4.10, 10.8, 11.7).
  - Generators produce random sequences of start requests (off-list company ids included), silent and speech frames, STT texts, model answers, status events, clock ticks, join and Objection messages. Every shrunk counterexample is kept as one regression test in `apps/server/test/regressions/`.
  - Read the staged diff, commit "Add call engine state machine and safety properties" and push to `origin main`.
  - _Requirements: 4.10, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8_

- [x] 5. The audio path: μ-law, the silence gate and the segments, with example tests on the fixture clips, and the replay runner.
  - `apps/server/src/audio/silence-gate.ts`: decode each 20 ms μ-law frame to PCM16 and mark it silent when its RMS level is below −45 dBFS, from level alone (no VAD, no music detector). `segment.ts`: a Segment starts at the first non-silent frame with 100 ms (5 frames) of pre-roll and ends after 600 ms of silent frames or at 15 s; only a Segment's frames go to STT, committed at its end.
  - Example tests on the Fixture_Clips from task 3 and on frames just above and below −45 dBFS: silence gives no Segment, and the music, announcement and agent greeting each give the Segments their recorded timings expect.
  - Replay_Runner: feeds each `apps/server/test/fixtures/calls/<name>/` (`audio.ulaw`, `events.jsonl`, `README.md`) through the frame handler and the real engine faster than real time, with `providers/` fakes playing back the fixture. It fails, naming the fixture and the Segment, on a wrong key, a missed person, or a Segment labelled `person` before the agent greeting (a false alarm).
  - The Join_Window expiry example (Req 11.10) drives the same engine past 30 s with no join and expects the Apology, the end of the call and `call_ended` `missed`.
  - The runner runs in CI on every push with no keys and no network.
  - Read the staged diff, commit "Add audio path and replay runner" and push to `origin main`.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 11.9 (silence-gate half), 11.10, 11.11, 11.12_

- [x] 6. The replay hook and the Stop gate.
  - Replay_Hook: a free command hook `.kiro/hooks/replay-on-save.json` on `PostFileSave`, matcher `(^|/)apps/server/(src|test/fixtures)/`, that runs the replay suite and writes the result to a log file, in the house style of `design-check.json`.
  - Stop_Gate: a command hook `.kiro/hooks/replay-stop.json` on `Stop` running `replay-stop.sh`. When call-engine files under `apps/server/` changed in the session, it runs the replay suite and the safety properties; if either is red it prints `{"decision":"block","reason":…}` with the failing case. A counter keyed by `session_id` in `${TMPDIR}`, as in `design-check-stop.sh`, blocks at most twice in a row, then lets Kiro stop and report.
  - Prove both by planting a wrong key choice in a replay: show the Replay_Hook's report and the Stop_Gate's block, then revert the plant.
  - From here on, every engine task finishes behind this gate. Before each commit from task 7 on, run the Safety_Reviewer on the task's diff, fix what it finds, and say "safety review: none" or list the fixes.
  - Read the staged diff, commit "Add replay hook and stop gate" and push to `origin main`.
  - _Requirements: 12.3, 12.4, 12.5_

- [x] 7. The Twilio side: placing the call, the stream, `<Play digits>`, `SendDigits` for a saved route, signature checks.
  - `config.ts` is the only reader of env and refuses to start on a missing or malformed variable, printing its name only. `index.ts` is the one Node process serving HTTP, webhooks and the media WebSocket.
  - `providers/twilio.ts`: create-call with `From` the Assistant_Line, `To` from the Allow_List (`demo-helpline` only) at send time, `TimeLimit` 240; `<Start><Stream track="inbound_track">` for the Listen_Stream; Key_Press_Update with `<Play digits>` and Clip_Update with `<Play>`, both leaving the stream running; `SendDigits` built from a trusted keys-only Saved_Route with `W` pauses (demo: `WWWWWWWWWWWW2WWWW1`, at most 32 chars); a Twilio refusal ends the call `cut_off` and logs the error code.
  - Start request validation: exactly `companyId` and `reason` (1 to 200 characters trimmed), else 400 naming the field; the Planning_Model returns one Goal_Label before dialling; a prompt that does not match the route's next Heard_Item drops to working the menu.
  - Signature checks: `validateRequest` from `twilio` 6.3.1 on every webhook and on the media-WS upgrade (retrying with a trailing `/`); a failure answers 403 or closes the socket and acts on nothing.
  - Prove it on one real demo-helpline call under the run's spend rules; log the call and its cost in `docs/runs.md`.
  - Stop_Gate green; Safety_Reviewer on the diff ("safety review: none" or the fixes). Read the staged diff, commit "Add Twilio call placement and stream" and push to `origin main`.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11_

- [x] 8. Speech-to-text, the key choice, the recording-or-person decision, each step merged into the tree.
  - `providers/elevenlabs-stt.ts`: realtime `scribe_v3_live`, `audio_format=ulaw_8000`, `commit_strategy=manual`; confidence from word `logprob` as `exp(logprob)` clamped to 0–1. `providers/anthropic.ts`: `claude-haiku-5-5` for the fast choices, `claude-sonnet-5-5` for planning, Model_Timeout 4000 ms.
  - Key choice: each pre-hold committed Segment gives `menu_heard` and one Fast_Model ask (reason, Goal_Label, Active_Path) for one Action with a one-line reason of at most 120 characters; Key_Action → one Key_Press_Update and `key_pressed`; Speech_Action → one Clip_Update and `speech_said`; a queue → one `on_hold`; sensitive asks are never keyed or said; a timeout → Wait_Action.
  - Recording-or-person, stopping at the first step that decides: loop check on Normal_Form, Recording_Phrases, the Fast_Model answer (`recording` needs an evidence phrase the text contains, else `unsure`; `menu` goes back to the menu step), and confirmation of `person` by a trailing question plus 1000 ms of silence or the Confirmation_Clip and a new Segment within 3000 ms, at most 2 clips per hold. `recording` → `transcript_line` speaker `menu`; a confirmed `person` → `person_detected`.
  - Example tests for the Recording_Or_Person_Check on the same Fixture_Clips as task 5 (the other half of Req 11.9): the announcement is labelled `recording`, the music is never labelled `person`, and the agent greeting is labelled `person` after step 4 confirms it.
  - Each completed Path_Step is merged into the Menu_Store (`providers/store.ts`, `serializeTree` files under a git-ignored `data/` folder, reloaded with `loadTree` at startup); a Path_Error is logged with its step index and the call goes on.
  - Prove it on one real demo-helpline call under the run's spend rules; log the call and its cost in `docs/runs.md`.
  - Stop_Gate green; Safety_Reviewer on the diff ("safety review: none" or the fixes). Read the staged diff, commit "Add speech-to-text, key choice and person check" and push to `origin main`.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 7.13, 7.14, 7.15, 7.16, 7.17, 9.1, 9.2, 11.9_
  - Done: proven on the 1 Dec 2026 demo-helpline call in `docs/runs.md` (2, then 1, the queue, a person at 0.95, the route merged into the saved tree), after attempt 2 found the thinking defect fixed in task 24. On the first, split hearing of the main menu no key was pressed; the key came on the helpline's repeat.

- [x] 9. The person-answered path: the notice, the alert, the browser join, the stream stopped, the apology on time-out.
  - `calls/handover.ts`: play the Notice (`DEMO_NOTICE`) by one Clip_Update, then ring the Browser_Leg with `<Dial><Client>` only after it finishes; an Objection stops the Listen_Stream within 1 s and still rings; "are you a machine" before the join plays the Automated_Answer; only the four allowed clips are said to a person.
  - Access_Token: HS256 JWT signed with `TWILIO_API_KEY_SECRET`, `iss` `TWILIO_API_KEY_SID`, only the grant `voice.incoming.allow`, identity from the Anonymous_Id, 15 min expiry.
  - Join_Window of 30 s from the `ringing` callback: a join within it stops the Listen_Stream before bridging and sends `user_joined`; a time-out, no answer, decline or failure plays the Apology, ends the call and sends `call_ended` `missed`. The `person_detected` event drives the alert in the web app.
  - At the end: the ≤60-word summary (or one built from the Call_Path on timeout) and a Call_Record with Cost_Lines, no number and no audio, priced from Twilio usage records when they arrive and labelled estimates until then; transcript lines deleted after 7 days.
  - Prove it on one real demo-helpline call under the run's spend rules, joined from the browser; log the call and its cost in `docs/runs.md`.
  - Stop_Gate green; Safety_Reviewer on the diff ("safety review: none" or the fixes). Read the staged diff, commit "Add person-answered hand-over" and push to `origin main`.
  - _Requirements: 4.11, 4.12, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 10.8, 10.9, 10.10, 10.11_
  - Done: proven on the same call, joined from a headless browser 2.0 s after the Browser_Leg rang; the Listen_Stream stopped 0.25 s after `user_joined`, and the summary and Call_Record followed the end. The time-out apology is covered by the tests, not by a real call.

- [x] 10. The app on the live WebSocket, in place of the replay, with "Call again" following the saved route.
  - `apps/web/src/calls/live-source.ts` implements the existing `EventSource` over the App_Socket and the start and token endpoints, replacing `ReplaySource`; it reconnects with the last `seq`. The server sends a call's events only to the Anonymous_Id that started it, each accepted by the Event_Parser.
  - "Call again": the demo tree is kept per Anonymous_Id (`demo-helpline#<anonId>`), so a first call works the menu and a later one dials with `SendDigits` from the saved route, with no effect on any other Anonymous_Id.
  - The HTTP edge: the Anonymous_Id cookie (`HttpOnly; Secure; SameSite=Strict`, at least 128 bits), the caps, rate limits and Off_Switch in `limits/`, each refusal naming the cap and its reset time, daily counters reset at 00:00 UTC.
  - UI additions: the keep-page-open line, the tab title, the alert sound once (page alert and title still shown if the sound is blocked), and join-from-browser. Required Impeccable steps per `ui-design.md`, in the pwa's "Table Buzzer" direction: `/impeccable shape`, build with the skill, `/impeccable critique` and `/impeccable audit` with their findings fixed, then `/impeccable polish`.
  - Stop_Gate green; Safety_Reviewer on the diff ("safety review: none" or the fixes). Read the staged diff, commit "Connect the app to live calls" and push to `origin main`.
  - _Requirements: 4.6, 4.7, 4.8, 4.9, 8.10, 8.11, 8.12, 9.3, 9.4, 9.5, 9.6, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7_
  - Note: the live build (`pnpm --filter @on-hold/web build:live`) uses the Live_Source and is served by the call server on its own origin, so the page, its cookie and its calls share one origin through the tunnel. The public site keeps the recorded demo until the server is deployed, since it has no server to call before then.
  - Note: the UI steps ran as one critique at phone size (390 × 844 and 360 × 640), every finding fixed; shape, audit and polish were skipped, as directed. The fixes: the live footer and Join note kept to the recorded demo's height, the microphone asked for while on hold, the screen kept awake while the call can ring the page, a banner when the page can't register to ring, and Join described for screen readers.

- [x] 11. Checkpoint, with the calls left under the run's cap.
  - Ensure all tests pass, ask the user if questions arise.
  - Run the app through a `cloudflared` quick tunnel. The user taps "Try it" on their phone, watches the map draw itself, hears the menu, the hold and the agent, and joins from the browser; then a second call on the saved route.
  - Before each call, check the run's spend rules (see Notes); restore the Demo_Number's voice URL when the run ends.
  - Log every call and its cost in `docs/runs.md` (date, target, attempt, result, successes out of attempts, no number), and give the measured cost of a held minute with the hold seconds it was measured over, any unmeasured part labelled an estimate.
  - Read the staged diff, commit "Record real-call checkpoint" and push to `origin main`. Stop.
  - _Requirements: 12.6, 12.7, 12.8, 12.9, 12.10_
  - Done: two calls from Paddy's phone on 1 Dec 2026 (`docs/runs.md`). The first found the first-visit id defect (fixed in `b7fc664`); the second followed the call with Listen in and joined it. The held minute is $0.0184 on Twilio for a real helpline, measured over 107.5 s of hold. The second call on the saved route was skipped by the owner's choice, since one more call would pass the $1.00 cap at its worst case; task 7's real call already took a saved route. Found and fixed on the way: hold time counted past the join (`c5dd6c4`); Listen in crackled at every 100 ms piece (`b9ff579`).

### Deploy, guards and the judges' path (tasks 12 to 27)

Tasks 19 to 21 (the MCP server, the power and the counts) are done in their own plan and are not repeated here; task 26 quotes `docs/kiro.md` and `pnpm kiro:counts`. Task 23, the one real helpline call, runs right after task 18's deploy, before task 22.

- [x] 12. Which numbers can be called: US and Canadian customer-service lines only, checked by the server at the moment of dialling.
  - Three kinds of target: the demo helpline; a short list of US and Canadian companies' published customer-service lines to pick from; and, for a signed-in user, a number they type, which must be a US or Canadian toll-free number (800, 833, 844, 855, 866, 877, 888), so the app can't be used to ring a private person.
  - `calls/dial-rules.ts`: anything outside +1, emergency and N11 numbers, premium numbers, and tax, benefits and bank lines are refused, each with a plain one-line reason. The engine runs the rules on the number the Allow_List returns at the moment of the create-call request (Req 5.5), so a number that breaks a rule is never dialled, whatever the list holds. An example test for each refusal; Property 1 covers a list that holds refused numbers.
  - The real companies' names and numbers come from a git-ignored data file or from env, loaded and checked at startup, never from source, fixtures or docs (`structure.md`). The mechanism ships with no real company in it; `SETUP.md` says how one is added. The browser gets names and Company_Ids only, never a number.
  - The start screen says "Customer-service lines in the US and Canada" next to the number field, and a refused number gets its one-line reason.
  - Read the staged diff, commit "Check every number against the dial rules" and push to `origin main`.
  - _Requirements: 5.3, 5.4, 5.5, 11.2_
  - Note: `safety.md` outranks the first bullet: "a number typed by a user is never dialled unless it is on the list". So a typed number must pass the dial rules, be toll-free, and match a company on the list; the server then dials the list's number for that company, never the typed text. A typed toll-free number off the list is refused (`not_on_list`). Opening every toll-free number would need `safety.md` changed first.
  - Note: real companies need a signed-in account (`sign_in_required`) until task 15 adds accounts. `GET /api/companies` gives the screens names and Company_Ids only. The demo helpline's own number must pass the dial rules too, or the server refuses to start. Property 1 now runs with a listed premium number and a listed number swapped for a premium one while its call is planning; a plant that skipped the dial-time check failed it, and was reverted.
  - Note: the start screen's wording and the refused number's line wait for the web app's new shell; the reasons are `DIAL_RULE_TEXT` in `packages/protocol`, ready for it.

- [x] 13. Caps with real numbers, replacing the demo values in design.md, and a daily dollar limit.
  - Demo calls: 3 a day per browser (Anonymous_Id) and 6 a day per IP address. The whole service: 60 minutes of calls a day, with the Off_Switch an admin can flip.
  - Real helplines: one free call per verified phone number, up to 30 minutes on hold (Hold_Cap), and one live call per account at a time. A real call's `TimeLimit` covers the 30 minutes on hold plus the menu and the talk after the join; the demo keeps 240 s.
  - A rate limit on every endpoint.
  - The daily dollar limit: the server sums the day's measured Twilio cost (Twilio's price once a call is priced, the call's Cost_Lines until then) and refuses every new call by itself once the sum reaches the limit set in Config (`DAILY_TWILIO_LIMIT_USD`), naming that cap and when it resets.
  - Counters stay in memory behind an interface until deploy (`tech.md`); a DynamoDB adapter of the same interface is tested against a fake. A refusal says which cap was hit and when it resets, in one plain line. A lowered cap stops a call in a test.
  - Read the staged diff, commit "Set the caps and a daily dollar limit" and push to `origin main`.
  - _Requirements: 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 11.5, 11.6_
  - Note: the values now in code, in place of design.md's demo ones: demo 3 calls a day per Anonymous_Id and 6 per IP; Service_Minutes_Cap 60 a day (`SERVICE_MINUTES_PER_DAY` can change it); Hold_Cap 30 minutes; Call_Length_Cap 240 s for the demo and 45 minutes (2,700 s) for a real helpline; one free real call per verified number; the daily dollar limit $1.00 by default (`DAILY_TWILIO_LIMIT_USD`); rate limits on every request (600 a minute per IP), the company list and App_Socket upgrades (30), the start (5), the token (10) and each call's webhooks (60).
  - Note: `limits/caps.ts` counts through `CounterStore`: in memory by default, `providers/dynamo-counters.ts` once `COUNTERS_TABLE` is set (one atomic UpdateItem with ADD per count, TTL in seconds), tested against a fake DynamoDB in `limits.test.ts`. The admin's off switch is the `switch#off` counter, set with one `aws dynamodb put-item` once deployed; `ON_HOLD_OFF` still works. The per-IP caps trust only the proxy's own header (`TRUSTED_PROXY`: the tunnel's CF-Connecting-IP, or the last X-Forwarded-For entry behind the ALB), so a caller can't pick the address counted. Property 4 now checks each company's own Call_Length_Cap.
  - Note: the new refusals (`daily_cost_limit`, `free_call_used`) are `LiveStartCap` in `packages/protocol` with `startRefusalText`, kept out of `StartCap` so today's web build still compiles; the web app's new shell shows them.

- [x] 14. The judges' path: no sign-up and no phone number for the demo call.
  - "Try it" calls the demo helpline and the browser rings; real helplines are open to signed-in users under task 13's caps.
  - Check in headless Chrome, logged out, at phone and laptop sizes on the live build: the demo starts with one tap, asks for no sign-up and no number, and reaches the live call screen.
  - Read the staged diff, commit "Check the judges' path logged out" and push to `origin main`.
  - _Requirements: 4.9, 10.1_
  - Note: checked in headless Chrome with a fresh profile (logged out, no cookies), at 390 × 844 and 1440 × 900, on both builds: the public build (`dist`, the recorded demo) and the live build (`dist-live`, served by a local stand-in for the server's API so no call was placed). From the landing page, one tap on Try the demo call opened `/app/call` on Cobweb Lane, with no sign-in, no sign-up and no number field anywhere on the way; one tap on Call Cobweb Lane in the app did the same. The live build's start request carried only `companyId` and `reason`, and it asked for no account (`/api/me` answered signed out). No horizontal overflow at either size.

- [x] 15. Sign-up and the phone ring, for real calls.
  - Sign up and sign in with a phone number confirmed by a one-time code from Twilio Verify ([docs](https://www.twilio.com/docs/verify/api)). No passwords; a signed, HTTP-only session cookie. The code is sent by SMS only and is never read out on a voice call (`safety.md`). Say what a verification costs.
  - Joining a real call: the default is a call to the user's verified phone, answered with "press 1 to join", as in the ring-back spike. The browser join is the other choice and stays the default for the demo. The choice is kept per user.
  - The ring only ever goes to the verified number of the user who placed the call: a property in the engine's tests.
  - The caps count per signed-in user (task 13). The owner's account is exempt, for testing.
  - The full number lives only in the user record; logs and events carry it masked.
  - A reviewer sign-in for Google Play: one test phone number and a fixed code from env (`REVIEWER_PHONE_NUMBER`, `REVIEWER_CODE`) that skip Twilio Verify and may place demo calls only.
  - Built and tested with fakes; no code is sent and no call placed until the owner proves it by hand.
  - Read the staged diff, commit "Add sign-up and the phone ring" and push to `origin main`.
  - _Requirements: 8.1, 8.2, 8.7, 8.8, 8.9, 10.1, 11.3_
  - Note: `src/accounts/` holds the sign-in (`/api/auth/code`, `/api/auth/verify`, `/api/auth/sign-out`, `/api/me`), the HMAC-signed session cookie and the accounts (in memory, or `providers/dynamo-accounts.ts` with `ACCOUNTS_TABLE`, tested against a fake). `providers/twilio-verify.ts` sends codes by SMS only. Twilio's India SMS guidelines say messages sent over the international route need no DLT registration, so Indian numbers get SMS like any other; `safety.md` forbids a spoken code in any case. A verification costs $0.05 when it succeeds plus each SMS ($0.0083 to a US number), from Twilio's Verify pricing page.
  - Note: the engine rings the verified phone with `<Dial><Number>` from the Assistant_Line; the user's leg hears "press 1 to join" (`phone-whisper`), and only a 1 (`join-key`) stops the Listen_Stream and bridges them. The number is looked up at the moment of the ring (`EngineContext.verifiedNumber`). Property 7 in `safety.property.test.ts` checks that every phone ring goes to the verified number of the account that placed the call, only when it chose the phone; a plant that ignored the choice failed it, and was reverted. Properties 2 and 5 now count the phone ring and one live call per account.
  - Note: the "press 1" clip is made only with `generate-clips.ts --phone-join`, and the server refuses to start with sign-in on and that clip missing, so a server without `SESSION_SECRET` runs exactly as before. Nothing was sent and no call was placed; the owner proves it by hand.
  - Note: the web app's new shell still needs the sign-in screen (number, code, signed-in state), the join choice (phone or browser) for real calls, and the refusals `sign_in_required`, `demo_only` and `free_call_used`.

- [x] 16. Listen in.
  - A "Listen in" button on the live call, from dialling until the user joins: the server passes the call audio it already receives on the Listen_Stream to the page over the App_Socket, and the page plays it (8 kHz μ-law decoded in the browser, about half a second behind). Receive-only: the user's microphone is never opened for it, and nothing extra is placed with Twilio.
  - It stops when the Listen_Stream stops, at the hand-over, and the Join flow is unchanged.
  - The Notice gains "the customer may be listening"; its clip is made again.
  - A property: no audio from the user reaches the call before the user joins.
  - Read the staged diff, commit "Add Listen in" and push to `origin main`.
  - _Requirements: 4.7, 6.1, 8.1, 8.8, 11.4_
  - Note: the page sends `{"type":"listen","callId","on"}` on the App_Socket; the engine then passes each Frame of the Listen_Stream on (`listenAudio`), and the socket sends 100 ms `listen_audio` messages (8 kHz μ-law, base64) to the Anonymous_Id that started the call, until the stream stops, the person objects or the user joins. `ListenAudio`, `ListenRequest` and `decodeMulaw` are in `packages/protocol` for the screens.
  - Note: Property 8 (`listen-in.property.test.ts`): the audio goes only to the caller's own page and never after the join or the stream's end, and no audio from the user reaches the call before the join: random page messages (binary audio, JSON carrying audio, any text) reach nothing on the call's Twilio side. A plant that kept sending after the join failed it, and was reverted.
  - Note: the Notice now says "and the customer may be listening"; its clip was made again (one ElevenLabs request, 47 characters reported). The old clip file stays until the running server is restarted, so a call already using it can still play it. The MCP power's bundle was rebuilt for the new text.
  - Note: the Listen in button and the browser player wait for the web app's new shell; the Android app's player and its demo recording asset (`scripts/export-android-demo.ts`) are the Android work's.

- [x] 17. Infrastructure with AWS CDK in `infra/`.
  - One always-on Fargate task behind an Application Load Balancer in `us-east-1`, as `tech.md` says; DynamoDB tables, with TTL on transcripts; keys in AWS Secrets Manager; the ALB's idle timeout above the call cap ([attributes](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html)); an ACM certificate for the subdomain, validated by a DNS record; logs with phone numbers masked.
  - `cdk synth` passes. Give the owner the exact DNS records to add on Cloudflare (DNS only), and wait.
  - Read the staged diff, commit "Add the AWS CDK app" and push to `origin main`.
  - _Requirements: 4.1, 10.10_
  - Note: `infra/` is its own package, installed with `pnpm install --ignore-workspace`, because the workspace is `apps/*` and `packages/*` only. `infra/lib/on-hold-stack.ts`: a VPC with public subnets and no NAT gateway; one ARM64 Fargate task (0.5 vCPU, 1 GB) built from `infra/docker/server.Dockerfile`, with `.env` files, node_modules and the Android apps kept out of the image; four DynamoDB tables on demand (counters and calls with TTL; accounts and menus kept); every key from the Secrets Manager secret `on-hold/server`; a log group kept a month with a data protection policy masking US phone numbers; an internet-facing ALB with a one-hour idle timeout, HTTP redirected to HTTPS, and an ACM certificate validated by DNS. `pnpm test` in `infra/` checks those six things on the synthesized template, and `cdk synth` passes. AWS has no credentials on this machine, so nothing was deployed; SETUP.md section 7 has the commands and the DNS records.
  - Note: the server now listens on `LISTEN_HOST` (127.0.0.1 by default, 0.0.0.0 in the container). Before task 18's deploy: the Real_Call_Run's spend gate in `index.ts` (`REAL_CALL_RUN`) must be off for the deployed server, and the menu trees and call records still live on the task's disk and in memory (the `MENUS_TABLE` and `CALLS_TABLE` tables exist, with no adapter yet), so a redeploy forgets saved menus.
  - Note (1 Dec 2026): both open points are closed. `REAL_CALL_RUN` now comes from the environment and is off unless set to `1` or `true`, so the deployed server never runs the spend gate (`d355b24`); and with `MENUS_TABLE` and `CALLS_TABLE` set, saved menus and call records live in DynamoDB and survive a redeploy (`d5297e0`).
  - Note (1 Dec 2026), a departure from this task's design: the owner's AWS account is on AWS's free plan (credits only, nothing charged to a card), and the Fargate task, load balancer, public addresses and Secrets Manager came to about $40 a month. The stack is now one `t4g.micro` EC2 instance (CPU credits standard) with an Elastic IP, Caddy on it for HTTPS with a Let's Encrypt certificate kept on a Docker volume, the keys as SecureStrings under `/on-hold/server/` in Parameter Store (`infra/scripts/put-params.ts`), the settings and image under `/on-hold/config/` and `/on-hold/deploy/` so the user data never changes, and DynamoDB provisioned inside the always-free 25 read and 25 write units: about $10.50 a month of credits (SETUP.md section 7). No SSH; `infra/scripts/update-server.ts` restarts the server through SSM Run Command after asking it, from inside its container (`/internal/live-calls`, loopback only, refused by Caddy), whether a call is live. The ALB's one-hour idle timeout has no counterpart: Caddy keeps a proxied WebSocket open as long as both ends do. `TRUSTED_PROXY=alb` is now `proxy`.

- [x] 18. Deploy and point Twilio at it.
  - Deploy the CDK app. Update the voice URLs of the two numbers named in `.env` only, by exact match, as `safety.md` says. Drain active calls before every deploy.
  - Read the staged diff, commit "Deploy the call server" and push to `origin main`.
  - _Requirements: 2.10, 2.11, 2.12_
  - Done (1 Dec 2026): the call server runs on AWS at call.hammerlimbo.site, one t4g.micro EC2 instance behind Caddy with keys in Parameter Store, inside the account's free credits (`5cee215`, task 17's dated note), deployed with `cdk deploy` and `infra/scripts/update-server.ts`, which refuses to restart while a call is live. The demo number's voice URL was pointed at it by exact match with `point-voice-url.ts`; the assistant line only places calls, so its voice URL was left as it was. Every later deploy went out from a clean copy of `origin/main` while no call was live.

- [ ] 22. Live checkpoint, under a cap.
  - At most 5 calls from the live server to the demo helpline, `TimeLimit` 240, no retries; stop past $0.60 in Twilio's usage records. The owner opens the live address on a phone, taps "Try it" and joins from the browser; then signs up with a phone and takes one demo call with the phone ring.
  - Log the calls and their cost in `docs/runs.md`. Stop.
  - _Requirements: 12.6, 12.7, 12.8, 12.9_
  - Note (1 Dec 2026): one demo call from the live server so far, from the owner's phone, joined in the browser and logged in `docs/runs.md`; the owner has signed up with a phone. Still to do: one demo call with the phone ring.

- [x] 23. One real helpline, by hand, under a cap.
  - The company the owner gives from the allow-list, with the owner's real question. One call, `TimeLimit` 2700; stop past $1.00.
  - Log it in `docs/runs.md` (company, reason, time on hold, whether a person was reached; no numbers). Save its transcript, with every number removed, as a replay fixture.
  - _Requirements: 12.9_
  - Done (1 Dec 2026): four calls, each with the owner's yes for that company and under the $1.00 cap: Apple Support twice, Marriott Reservations and Costco Member Services, all logged in `docs/runs.md`. All four reached a voice assistant; two reached a person (James at Marriott, Joseph at Costco), and both joins were missed, for defects since fixed (a person taken for the menu, `f9e70e5`; Join greyed out before the server's window closed, `d174acd`). Their transcripts, with numbers removed, are replay fixtures under `apps/server/test/fixtures/transcripts/`. A call that joins a real person is still to come.

- [x] 24. The first real defect gets a Bug Fix write-up, not a quick edit.
  - Whatever broke first on a live or real call (a missed option, a wrong key, a false alarm) is written up with its current, expected and unchanged behaviour. Its replay fixture fails before the fix and passes after.
  - _Requirements: 11.11, 11.12_
  - Note: the first defect came on the demo call of 1 Dec 2026: the models' thinking used up `max_tokens`, so no menu ask ever returned a key. The write-up is in `docs/runs.md` ("working the menu, attempt 2"), as directed, rather than a new spec. The replay fixtures replace the models at the providers boundary and can't hold this defect, so its regression test is `apps/server/test/regressions/thinking-used-up-the-menu-answer.test.ts`, which answers the way the API did on that call: 3 of 4 fail with thinking on, 4 of 4 pass with the fix.

- [x] 25. Measured results, with N.
  - `scripts/measure.ts` reads the replay fixtures and `docs/runs.md` and writes `docs/results.md`: calls made; menu options heard and mapped; keys pressed, and whether each was right; people detected, and false alarms; seconds saved on the saved route against the first call; time on hold; cost per call.
  - Every number states its N. No number is typed by hand.
  - Read the staged diff, commit "Add measured results" and push to `origin main`.
  - _Requirements: 12.9, 12.10_
  - Note: `pnpm measure` replays every fixture through the real engine (the replay support the tests use) and reads `docs/runs.md` by the phrases its entries use (the latest `Real_Call_Run so far` count and priced total, the saved-route call's stream start); a figure it can't find is written "not measured yet", and `--check` says whether `docs/results.md` is current. It is not part of `pnpm test`, so a new entry in `runs.md` never turns the suite red; run it after each one. The N is small for now (5 recorded calls, 4 real calls, 3 priced): tasks 11, 22 and 23 add to it.

- [x] 26. A page on how Kiro helped shape On Hold, and a footer on every screen.
  - In the live app, linked from the start screen and shown after a demo call ends. It puts each part of the product beside the Kiro work behind it: the menu map and the `menu-map` spec's properties; the safety rules and the properties and the Stop gate that enforce them; person detection and the replay hook; the power, which any Kiro user can install.
  - It draws only on `docs/kiro.md` and `pnpm kiro:counts`: the counts come from `scripts/kiro-counts.ts` at build time, and each item links to its file under `/.kiro`. Plain, no marketing words. The owner approves its wording.
  - A footer on every screen: the contact email `hello@hammerlimbo.site`, the privacy page, the Plans page, and the Google Play badge once the listing is live. No company name.
  - Note (1 Dec 2026, owner's decision): no standing contact address. The app's sidebar, the phone foot and the landing footer carry a quiet Privacy link only; the contact address appears on the Privacy page, in its contact section, and nowhere else. The sample call is a sticker on the app's frame, not a tab on New call.
  - Read the staged diff, commit "Add the Kiro page and the footer" and push to `origin main`.
  - _Requirements: 4.9_
  - Done (2 Dec 2026), then changed the same day by the owner's decision: the page was built at /app/kiro with approved wording, then taken out of the app ("If it's for a hackathon entry, it doesn't make sense to put on a public app"). On Hold is a public product, so how Kiro shaped it is told in the README, `docs/kiro.md` and the submission, with the counts from `pnpm kiro:counts`; the app has no Kiro page or link. The footer part is settled: a quiet Privacy link, and Plans in the nav.

- [ ] 27. Checkpoint.
  - Show that a call to a number off the list is refused, that a lowered cap stops a call, and that the judges' path works logged out on the owner's phone. Stop.
  - _Requirements: 5.4, 10.3_

## Notes

- **All required.** All eleven tasks are required; none is optional and none has sub-tasks. The six Safety_Properties in task 4 are part of that task.
- **Green at every commit.** Each task ends with lint, typecheck, tests and the phone check passing, then its own commit and push to `origin main`, per the workflow steering. Read the staged diff before each commit. Messages are short and imperative, with no co-author or tool trailers. Never commit `.env`, phone numbers, recordings of real people or large binaries.
- **Guards.** From task 6 on, every engine task finishes behind the Stop_Gate. From task 7 on, the Safety_Reviewer runs on each task's diff before its commit, and the report says "safety review: none" or lists the fixes.
- **The run's spend rules.**
  - At most 10 calls in all, each with `TimeLimit` 240, with no retries.
  - Only `ASSISTANT_PHONE_NUMBER` to `DEMO_HELPLINE_PHONE_NUMBER`, plus the browser leg.
  - Stop if Twilio's usage records pass $1.00 for the run, counting each call not yet priced at its worst case ($0.40) until it is priced.
  - Every call and its cost is logged in `docs/runs.md`.
  - Split: task 3 at most 3 calls; tasks 7, 8 and 9 one real call each (`testing.md`: a call-flow feature is done only when it has worked on a real call); task 11 the rest (2 to 4).
- **Real calls stop for the user.** Tasks 3, 7, 8, 9 and 11 place real calls, so each stops for the user if the budget is reached.
- **UI work.** The UI work in task 10 follows `ui-design.md`: Impeccable shape, build, critique and audit, polish, as required steps inside the task.
- **Tasks 12 to 27.** They widen three earlier choices on purpose: the Allow_List holds real companies as well as the demo helpline (Req 5.3), the Caps take the owner's values in place of design.md's demo values, and the user may be rung on their verified phone as well as in the browser (`tech.md` step 7). Every other requirement stands. Each UI change runs one Impeccable critique at phone size, with its findings fixed. Tasks 18, 22, 23 and 24 need the owner (AWS, DNS, a phone, real calls) and wait for them.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7"] },
    { "id": 7, "tasks": ["8"] },
    { "id": 8, "tasks": ["9"] },
    { "id": 9, "tasks": ["10"] },
    { "id": 10, "tasks": ["11"] },
    { "id": 11, "tasks": ["12"] },
    { "id": 12, "tasks": ["13"] },
    { "id": 13, "tasks": ["14"] },
    { "id": 14, "tasks": ["15"] },
    { "id": 15, "tasks": ["16"] },
    { "id": 16, "tasks": ["17"] },
    { "id": 17, "tasks": ["18"] },
    { "id": 18, "tasks": ["23"] },
    { "id": 19, "tasks": ["22"] },
    { "id": 20, "tasks": ["24"] },
    { "id": 21, "tasks": ["25"] },
    { "id": 22, "tasks": ["26"] },
    { "id": 23, "tasks": ["27"] }
  ]
}
```
