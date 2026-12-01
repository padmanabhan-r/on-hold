# Design Document: call-engine

## Overview

`apps/server` (`@on-hold/server`) is one long-running Node.js 24 process. It places outbound calls through Twilio, listens on a one-way Media Stream, presses keys, tells a recording from a person, gives the honesty notice and bridges the user in from the browser. It also answers its own number as the Demo_Helpline. `@on-hold/menu-map` and `@on-hold/protocol` are reused unchanged; the server adds I/O around them. The web app swaps its `ReplaySource` for a `LiveSource` behind the same `EventSource` interface, so no screen changes except the four UI additions in Requirement 8 (task 10).

The call logic is a **pure reducer** (`calls/reduce.ts`): `(state, EngineInput) -> { state, effects }`. The reducer never does I/O; a thin runner carries out `Effect`s (Twilio REST, clip playback, STT send/commit, model calls, App_Socket sends, timers) and feeds results back as inputs. This is what lets the six fast-check properties and the replay runner drive the real engine with only `providers/` faked (Req 11.1).

### Facts checked against current documentation (Nov 2026)

- **Models** ([overview](https://platform.claude.com/docs/en/about-claude/models/overview), [pricing](https://platform.claude.com/docs/en/about-claude/pricing)): `claude-haiku-5-5` and `claude-sonnet-5-5` are current pinned IDs; both as named in `tech.md`. Haiku $0.10/$0.50 per MTok (≤100k-token prompts), Sonnet $2/$10. Used via `@anthropic-ai/sdk` 1.14.0 Messages API.
- **ElevenLabs STT realtime** ([ref](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime)): WebSocket `GET /v1/speech-to-text/realtime`, query `model_id=scribe_v3_live`, `audio_format=ulaw_8000`, `commit_strategy=manual`. Client sends `input_audio_chunk` `{audio_base_64, commit, sample_rate:8000}`; server returns `partial_transcript` then `committed_transcript {text}`. Confidence is a per-word `logprob` (≤0), not a 0–1 field; we map it to a 0–1 confidence (`exp(logprob)`, clamped) for Call_Events. Auth `xi-api-key` header.
- **ElevenLabs batch STT** ([create transcript](https://elevenlabs.io/docs/api-reference/speech-to-text/convert)): `POST /v1/speech-to-text` (multipart), `model_id=scribe_v3`, `file_format=other`, `timestamps_granularity=word`. Used only by task 3's recording script, on the saved μ-law wrapped in a WAV header.
- **ElevenLabs TTS** ([convert](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)): clips are MP3 (`output_format=mp3_44100_128`, Req 2.8), stored and played with `<Play>`, which needs a playable file. `ulaw_8000` is used only for the inbound STT feed and the fixtures. Task 1 rewrites `tech.md` step 5 (which says "ulaw_8000 output" and "a premade voice") to say this, with the Voice below and its reason (Req 1.9).
- **ElevenLabs Music** ([compose](https://elevenlabs.io/docs/api-reference/music/compose)): `POST /v1/music`, `model_id=music_v2_5`, `force_instrumental=true`, `music_length_ms` 30000–45000, MP3 out.
- **Voice**: `ELEVENLABS_VOICE_ID = 6WwXjDDEMyNmFG95zycZ` ("Eldrin — Crisp British Baritone", an **Infinity** voice). **Contradiction with the brief:** the ElevenLabs default/premade voices (e.g. George `JBFqnCBsd6RMkjVDRZzb`) [expire 31 Dec 2026](https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices), before the judges' window ends 30 Jan 2027, so a premade default would stop working mid-contest. Eldrin is the documented replacement for George, has an infinite notice period, and stays in the Voice Library. Chosen by fixed ID, never "first voice in the account".
- **Voices, from 1 Dec 2026** (the owner's call after his first live call: the menu should sound like an automated phone system, and Morgan like a real person): three voices, one per speaker, in `apps/server/src/demo-helpline/voices.ts`. Menu `pgGZD0CfzFUtOSy9yJef` (made with Voice Design, saved to the account), assistant `HdI8DDQNjJGf1UOh1gG0` (Adam Cross), agent `DODLEQrClDo8wCz460ld` (Lauren). A Clip's file name hashes its text, voice ID and voice settings. Eldrin is no longer used.
- **Twilio** ([Calls](https://www.twilio.com/docs/voice/api/call-resource), [Stream TwiML](https://www.twilio.com/docs/voice/twiml/stream), [Media Streams](https://www.twilio.com/docs/voice/media-streams), [WS messages](https://www.twilio.com/docs/voice/media-streams/websocket-messages), [Play](https://www.twilio.com/docs/voice/twiml/play), [Gather](https://www.twilio.com/docs/voice/twiml/gather), [Client](https://www.twilio.com/docs/voice/twiml/client), [Stream resource](https://www.twilio.com/docs/voice/api/stream-resource), [security](https://www.twilio.com/docs/usage/security)): `SendDigits` max 32 chars of `0-9 A-D # *`, `w`=0.5 s / `W`=1 s pause; `TimeLimit` seconds. `<Start><Stream track="inbound_track">` survives TwiML updates and is stopped by `<Stop><Stream name>` or the Stream resource `status=stopped`; its `statusCallback` fires `stream-started`/`stream-stopped`. WS `start.mediaFormat` is always `audio/x-mulaw` 8000 Hz 1 ch; `media.payload` is base64, ~20 ms/frame. `<Play digits="…">` sends DTMF; `<Gather input="dtmf"|"speech">` with `numDigits`, `timeout`, `actionOnEmptyResult`, `speechTimeout`. `<Dial><Client>` with `statusCallbackEvent="initiated ringing answered completed"` rings the browser leg; incoming-only access token via `grants.voice.incoming.allow`. Validate `X-Twilio-Signature` with `twilio` 6.3.1 `validateRequest(authToken, header, url, params)` (HMAC-SHA1 over URL + sorted params); for the WS upgrade, validate the handshake URL and **append a trailing `/`** if it fails (per Twilio's note). Usage: category `calls`/`calls-outbound`/`calls-inbound`/`calls-client`/`calls-media-stream-minutes` via the [Usage Records API](https://www.twilio.com/docs/usage/api/usage-record).
- **Twilio Voice JS SDK** `@twilio/voice-sdk` 2.19.0 (`Device`, incoming-only token), as in the ring-back spike.
- **Node libs**: `twilio` 6.3.1, `ws` 8.23.1 (+`@types/ws` 8.18.2), `@anthropic-ai/sdk` 1.14.0, `@twilio/voice-sdk` 2.19.0, `@elevenlabs/elevenlabs-js` 2.80.0 (or thin `fetch`/`ws` wrappers; the providers layer hides it). `fast-check` 4.11.0 (pinned in `menu-map`).
- **Kiro** ([custom agents](https://kiro.dev/docs/custom-agents/configuration-reference/), [hook triggers](https://kiro.dev/docs/hooks/types/), [actions](https://kiro.dev/docs/hooks/actions)): agent `.md` with YAML front matter, `tools: ["read","web"]`, `permissions.rules`; hooks `.kiro/hooks/*.json` v1, `PreToolUse` matcher on tool ID (`shell`/`execute_bash`), exit 2 blocks with stderr to the agent; `Stop` hook blocks with `{"decision":"block","reason":…}` on stdout.

## Architecture

```
apps/server/src/
  config.ts            only reader of env; validates at startup (Req 4.2, 4.3)
  index.ts             HTTP + WS server; routes webhooks, media WS, app WS
  providers/           twilio.ts, elevenlabs-stt.ts, elevenlabs-tts.ts, anthropic.ts, store.ts (Menu_Store; fakes in test)
  calls/               reduce.ts (pure), runner.ts, state.ts, route.ts, handover.ts
  audio/               silence-gate.ts (μ-law→PCM16, RMS dBFS), segment.ts
  demo-helpline/       twiml.ts, agent.ts, clips/*.mp3, hold.mp3
  limits/              caps.ts (in-memory counters), rate-limit.ts, off-switch.ts
```

The server is stateless per request at the HTTP edge; all live-call state lives in the reducer state map keyed by `callId`. One App_Socket per browser carries Call_Events for the calls its Anonymous_Id started (Req 4.7).

## Components and interfaces

### Config (`config.ts`)
Reads and validates every variable once (Req 4.2). Names, no values, in errors (Req 4.3). Variables: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `ASSISTANT_PHONE_NUMBER`, `DEMO_HELPLINE_PHONE_NUMBER`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ANTHROPIC_API_KEY`, `AWS_REGION`, `PUBLIC_BASE_URL`, and the Off_Switch `ON_HOLD_OFF` (Req 10.4). The three `WEB_PUSH_` entries are dropped from `.env.example` (Req 1.8). No value reaches the browser (Req 4.10).

### Providers boundary (`providers/`)
Thin wrappers over Twilio REST, ElevenLabs STT (WS) and TTS/Music (HTTP), Anthropic Messages, and the Menu_Store. The engine calls only this boundary, so replay and the properties replace exactly these with fakes that play a fixture (Req 11.11). `twilio.ts` reuses the spike's exact-match number lookup and re-check before write ([spike `twilio.ts`](../../../spikes/2026-11-23-press-keys/src/twilio.ts)); it never lists the account's numbers (`safety.md`).

### Signature validation (`index.ts`)
Every Twilio webhook and the media-WS upgrade are checked with `validateRequest` against `TWILIO_AUTH_TOKEN` and the public URL (Req 4.4). Failure → HTTP 403 or WS close, nothing acted on (Req 4.5). The WS handshake retries with a trailing `/` per the docs.

### Silence_Gate and segmentation (`audio/`)
Each 20 ms μ-law frame is decoded to PCM16 and its **RMS level in dBFS** compared to `Silence_Level = −45 dBFS` (Req 7.1, 7.2); no VAD, no music detector. A Segment starts on the first non-silent frame (with 100 ms, 5 frames, of pre-roll) and ends after `Segment_Gap = 600 ms` of silent frames or at `Max_Segment_Length = 15 s`. Only a Segment's frames reach STT (Req 7.3); STT is committed at the Segment's end (Req 6.2). No frame is read after an Objection or after the user joins (Req 8.3, 8.8, safety property 3).

### Call_Engine reducer (`calls/reduce.ts`)
`EngineInput` = Twilio status event | stream `start`/`media`/`stop` | STT committed text | model answer | App_Socket message (`join`/`end`) | clock tick. `Effect` = create-call | key-press update | clip update | stop-stream | start-STT/commit-STT | model-ask | dial-browser | emit Call_Event | set/clear timer | merge-path | write-record. Call_Events carry `callId` and a `seq` from 0 up by 1 (Req 4.6, delivered only to the starting Anonymous_Id's App_Socket, resumable by last seq, Req 4.7, 4.8).

**Placing a call (Req 5).** Validate the start request: exactly `companyId` and `reason` (1–200 chars trimmed), else 400 naming the field (Req 5.1, 5.2). Allow_List holds only `demo-helpline → DEMO_HELPLINE_PHONE_NUMBER` (Req 5.3), looked up at the moment of create-call; that number is the only `To` (Req 5.5, safety property 1). `From = ASSISTANT_PHONE_NUMBER`, `TimeLimit = Call_Length_Cap` (Req 5.6). Planning_Model returns one Goal_Label before dialling (Req 5.7); if it gives none within Model_Timeout, the call is created with no saved route and works the menu, `call_started` carries `unknown`, and the Goal_Label becomes the reason of the Fast_Model's first Key_Action, or stays `unknown` (Req 5.12). `findRoute(tree, goalLabel, now)`: a SavedRoute that is `keysAndWaitsOnly` with `trustScore ≥ Route_Trust_Threshold` → create with `SendDigits` (Req 5.8); otherwise no `SendDigits` and work the menu (Req 5.9). A prompt the Text_Matcher can't match to the route's next Heard_Item drops to live working (Req 5.10). Twilio refusal → `call_ended` `cut_off`, log the code (Req 5.11).

**Saved route with a spoken step (1 Dec 2026).** `planRoute` keeps the route's leading Key_Actions up to the first other Action; `SavedRouteRun.continueAt` holds the prompt there, which is left out of the route's passed prompts so the engine answers it live, and hearing it ends the route without marking the path broken.

**SendDigits pattern.** Saved keys are joined with `W` (1 s) pauses, with a leading run of `W`s sized from the saved tree's `firstHeard` offsets so each key lands while its Gather is open, capped to 32 chars. The demo saved route (keys 2 then 1) is `WWWWWWWWWWWW2WWWW1` (≈12 s to the main menu, ≈4 s to the billing menu). DTMF barge-in means early tones are tolerated; the pause only avoids sending before the first Gather exists.

**Working the menu (Req 6).** On connect, start one Listen_Stream and keep it to Hand_Over (Req 6.1). Both tracks (1 Dec 2026, from the first real helpline call, where the owner listening in never heard On Hold answer): the Listen_Stream is `track="both_tracks"`; STT hears only the inbound track (the company), while the outbound track (On Hold's own clips) is mixed into Listen in alone (`audio/mix.ts`), and each 100 ms Listen in message carries `speakers` (each track's Silence_Gate) for the page's who's-talking light. Still one stream, so Twilio's stream minutes are unchanged. Each pre-hold committed Segment → `menu_heard` (text + confidence) and a Fast_Model ask for one Action given reason, Goal_Label and Active_Path, with a ≤120-char one-line reason (Req 6.3, 6.4). Key_Action → one Key_Press_Update (`<Play digits>`), `key_pressed` event (Req 6.5, 6.6). Speech_Action → one Clip_Update, `speech_said` (Req 6.7). Voice assistants (1 Dec 2026): the menu ask tells the model how many spoken answers it has given and how to answer a spoken question (at once, from the reason only, an advisor request when the reason has no answer, the automated-assistant line when asked), and the engine turns a repeated answer into `ADVISOR_PHRASE`, so a line that asks again always gets something new. Taking turns (1 Dec 2026, Apple call 2a76eb21, where the engine answered the assistant's re-prompt 3 s after its first answer and spoke over its reply): `CallState.speaking` holds a chosen answer `waiting` until the line is quiet (no sound for `QUIET_BEFORE_SPEAKING_MS` = 700 ms, no Segment open, no Segment awaiting its text) or `SPEAK_WAIT_CAP_MS` = 6 s has passed, then `playing` until its clip-done; `spokeUntilMs` keeps when it finished. A menu Segment that began before the answer finished playing (with a 250 ms grace for pre-roll) is a transcript line only. A Segment that began after the answer was chosen but before it played drops the answer (it was never said or counted) and asks again with the restored pieces plus the new one. Turns and the person (1 Dec 2026, Marriott call 3786dfaf): the menu ask carries `said` (what On Hold has said, masked) and may answer `person`; `person` runs `confirmPerson` from the menu step, so a greeting after a hold that went back to the menu (a survey offer) still reaches the Notice. The engine refuses a phrase whose Normal_Form was said before, and keeps a request for a person (`AGENT_ASK`) only on the first ask, or on a second when the heard text matches `ASKS_AGAIN`; otherwise it takes that sentence out and says the rest, or nothing. The ADVISOR_PHRASE substitution for repeats is gone. A voice assistant is one step on the map (1 Dec 2026, Apple call 2a76eb21, where the second call drew a second "main menu"): a Speech_Action marks the line as a voice assistant; the engine emits one `menu_heard` with `VOICE_ASSISTANT_PROMPT` and adds one Prompt_Node step with that text, and while it is the last step, later spoken answers, waits and account answers add no step and leave a Wait_Action pending, so the next stage hangs off it by a wait. `toCallPath` in `@on-hold/protocol` does the same from the events, so the page's map and the stored tree agree. A Saved_Route whose keys lead to it hands over there (`continueAt`). A phrase may be up to `MAX_PHRASE_CHARS` (140) characters: an answer plus a request for a person. The reply's `reason` comes first in the JSON, and the parser reads the first balanced object, so a model that adds a note after its answer still parses. A queue judgement → one `on_hold` and Requirement 7 (Req 6.8). Sensitive asks (card, DOB, ID, password, payment, purchase) are never keyed or said; the engine waits or picks a person route (Req 6.9, safety). Each completed Path_Step is merged into the tree; a Path_Error is logged with its step index and the call continues (Req 6.10, 6.11). Model timeout → Wait_Action (Req 6.12).

**Recording-or-person (Req 7).** Only on a committed Segment during hold does a model run (Req 7.4). Steps in order, stopping at the first that labels or hands off: (1) loop check — Normal_Form equals an earlier Segment or a hold Heard_Item → `recording`; (2) `Recording_Phrases` containment → `recording`; (3) Fast_Model one of `person|recording|menu|unsure`, a `recording` needing a quoted evidence phrase the text contains else treated `unsure`, `menu` → Requirement 6; (4) a `person` is confirmed only by a trailing question + `Question_Silence`, or by playing the Confirmation_Clip and a new Segment within `Confirmation_Wait`, else `unsure` (Req 7.5–7.15). `recording` → `transcript_line` speaker `menu`, stay on hold (Req 7.16). Confirmed `person` → `person_detected` and Hand_Over (Req 7.17).

**Hand_Over (Req 8).** Play the Notice (`DEMO_NOTICE`) by one Clip_Update first (Req 8.1); ring the Browser_Leg only after it finishes (Req 8.2, safety property 2). An Objection stops the Listen_Stream within 1 s and sends no more frames to STT, but still rings the browser (Req 8.3). An "are you a machine" question before join → Automated_Answer clip (Req 8.4). The engine says only Confirmation_Clip, Notice, Automated_Answer, Apology to a person (Req 8.5). Access_Token: HS256 JWT signed with `TWILIO_API_KEY_SECRET`, `iss = TWILIO_API_KEY_SID`, grant `voice.incoming.allow` only, identity from the Anonymous_Id, 15 min TTL (Req 8.6; shape from [spike `token.ts`](../../../spikes/2026-11-24-ring-back/src/token.ts)). `Join_Window = 30 s` from the `ringing` status callback (Req 8.7). Accept within the window → stop the Listen_Stream before bridging, send no post-join frame to STT, `user_joined` (Req 8.8). Window passes / unanswered / declined / failed → Apology clip, end, `call_ended` `missed` (Req 8.9). `<Dial><Client>` bridges per the ring-back spike.

**Take over and hand back (Req 8.13 to 8.17; added 1 Dec 2026, the owner's request).** App_Socket messages `{"type":"take_over"}` and `{"type":"hand_back"}` from the Anonymous_Id that started the call. Three phases: `taking_over` (the user's leg is rung), `taken_over` (the user has the line), `handing_back` (their leg is being dropped). `take_over` is accepted in `menu` or `hold` once answered, at most `TAKE_OVER_LIMIT` (3, `@on-hold/protocol`) a call: stop-stream and STT close first, the pending ask and queued Segments dropped, `pathBroken` set so nothing more is merged, then dial-browser or dial-phone exactly as a join (no Notice: no person is on the line; no Join_Window: the Dial's own 30 s timeout ends an unanswered ring). The whisper or join-key `in-progress` → `user_took_over`. `hand_back` → a `dropUserLeg` Effect (the runner ends the user's leg by its SID, noted per Dial from its status callbacks; if the leg isn't known yet the runner ends the Dial itself and the call is updated). Only the Dial's end decides (`browserLeg` with `via: 'action'`, from the Dial's action URL, the one report the call's next TwiML answers; the leg's own status callbacks change nothing in these phases): in `taking_over` or `handing_back` → a `listenAgain` Effect (a new `<Start><Stream>` and the wait, as the webhook's reply), `handed_back`, and `on_hold` when the hold isn't open, with the Notice, Join_Window and confirmation state reset so a later person gets the whole hand-over; in `taken_over` (the user left without handing back) → `call_ended` `ended`. A late action for a take-over Dial that is already over is answered by a `waitAgain` Effect (the wait, stream untouched), never a hang-up. `user_took_over` ends the hold the app shows; the Hold_Cap counts again from a hand-back, and applies while a take-over rings or is handed back. The summary ask carries `tookOver`, and the fallback summary says "You took over the call." `toCallPath` stops at `user_took_over`, so the app's map and saved menus stop there too.

**End (Req 4.11, 4.12, 10.8).** Planning_Model writes a ≤60-word summary from transcript lines and Call_Path; on timeout a summary is built from the Call_Path and final Call_Status. Every completed Path_Step incl. the outcome is merged before the call ends (Req 9.2). A Call_Record stores companyId, Goal_Label, reason, final status, hold seconds, transcript lines, summary and Cost_Lines — no number, no audio (Req 10.8, 10.11). Hold seconds are counted as the app counts them (pwa Req 5.3): each hold runs from `on_hold` to the next Call_Event that changes the status, so a person answering ends it, and the summary ask is given that hold length.

**The Account_Number (added 1 Dec 2026, the owner's decision; safety.md "The account or reference number").** The start request may carry `accountNumber`. `start-request.ts` checks it with `checkAccountNumber` (protocol), and the runner keeps the cleaned value in a map keyed by Call_Id, in memory, for the call's life: it never enters `EngineState`, an `EngineInput`, an Effect, a Call_Event, a Call_Record, the Menu_Store or a model ask. The engine knows only `accountKind` (`none`, `digits`, `mixed`), and the menu ask says only whether one was given. The Fast_Model may answer `{"action": "account", "how": "key" | "say", "suffix": "#" | ""}`; the reducer refuses it unless a number was given, the menu's words ask for an account, reference, customer or membership number, and nothing sensitive (card, PIN, password, birth date, ID, phone number, payment) is asked. Keyed, it is an `accountKeys` Effect, and the runner presses the digits and suffix; said, it is a Clip_Update for `{ name: 'account' }`, and the runner fills in the characters one at a time for a one-time clip in the assistant's voice (`calls/once-clips.ts`: in memory, an unguessable name, gone after 3 fetches or 2 minutes). Either way the page gets the transcript line "Keyed in your account number." or "Said your account number.", and the Call_Path records a Wait_Action, so no saved route carries it. STT text and error messages are masked with "[account number]" before the engine or a log sees them, and the runner drops the number when the Call_Record is written. Measured on the real Fast_Model (3 runs each): "enter your account number followed by the pound key" → keyed with `#`, 3 of 3; "say or enter your account number" → keyed, 3 of 3; "say your customer reference number" with letters → said, 3 of 3; a card number or a PIN → `wait`, 3 of 3 each; no number given → not used, 3 of 3; the billing menu → key 2, 3 of 3.

**The voice-assistant agent (added 1 Dec 2026, the owner's decision after the Marriott call; safety.md "The assistant is honest").** `calls/voice-agent.ts` defines an ElevenLabs agent, "On Hold – voice assistant line", in the assistant's voice (made and updated by `scripts/setup-voice-agent.ts`; `ELEVENLABS_ASSISTANT_AGENT_ID`, or `off`). On a real company's line the reducer's first Speech_Action for a talking voice assistant becomes a `connectAgent` Effect instead of a Clip_Update. The runner adds the Assistant_Line, the company's number and whether an Account_Number exists (never the number), and asks ElevenLabs' register-call (`direction: outbound`) for the TwiML that connects the call to the agent, with the company, the reason, the bot's last words and the phrase as dynamic variables; the agent opens with the phrase. The TwiML comes back as an `agentReady` input; once the line is quiet (as a spoken answer waits) the reducer emits `agentTwiml`, and the Twilio control updates the call with it plus a `<Redirect>` to `/twilio/calls/:id/agent-done`, so a stream that ends on its own brings the call back to the wait instead of hanging up. The `<Start><Stream>` Listen_Stream runs on through the update, so the engine keeps listening and the agent's own audio reaches Listen in on the outbound track. While the agent has the line, the reducer still asks the Fast_Model on each Segment but acts only on `queue`, `account` and `person`; any Effect of its own that replaces the call's TwiML (a key, a clip, the Notice, a ring, the wait, the hang-up) ends the agent, and the queue or a person takes the line back with the wait if nothing else did. `agentFailed` (an ElevenLabs error, more than 3 s, or a control without agent support) makes the engine say the phrase itself and answer the rest of the call itself; at most three hand-offs a call. The agent's model is never Claude (Gemini Flash-Lite, with non-Claude backups), it has only the keypad-tone and skip-turn system tools (no way to end the call), and ElevenLabs keeps no recording or transcript (zero retention). The laptop's Real_Call_Run never hands over, since its spend gate wraps every call update. From the owner's Costco call (1 Dec 2026, 4f9931c), where two voices overlapped at the hand-off: the agent opens about a second after its TwiML lands, so the reducer hands the line over only after a full second of quiet with no Segment open (`AGENT_QUIET_MS`, capped at `SPEAK_WAIT_CAP_MS`); a hand-off clears any spoken answer of the engine's own still waiting, and none is played while the agent has or is taking the line; the agent makes no speculative replies, doesn't re-prompt a quiet bot for 30 s, and stops its opening line if the bot speaks over it. Tests: `test/regressions/voice-agent-talks-to-the-voice-assistant.test.ts`. Changed after the owner's Apple call (1 Dec 2026, eee1b729), where Apple's line never fell quiet, the wait ran to its 6 s cap and the agent came in as the bot re-prompted: the reducer now applies `agentTwiml` the moment ElevenLabs is ready, and the agent joins silent (an empty first message). Its own turn detection (patient, no speculative turn) gives the first reply, the phrase carried in its prompt, about a second after the bot's turn ends, or after 2 s of silence (`turn_timeout`) when the bot has already asked and is waiting; after that, silence gets `skip_turn`. A company whose saved tree begins with the Voice assistant step, reached without keys, gets the agent as the line answers, so it hears the bot from its first word (`startsWithVoiceAssistant`). The live call screen leaves out superseded branches the call isn't on and fades what is kept from earlier calls, with a legend (`apps/web/src/map/focus.ts`).

### Demo_Helpline (`demo-helpline/`)
Answers the Demo_Number with a fictional-company first sentence, then `DEMO_GREETING`, then the main menu (Req 2.1). Prompts/options/queue/hold text come from the protocol Demo_Company constants; two levels `DEMO_MAIN_MENU` then `DEMO_BILLING_MENU` after key 2 (Req 2.2). Choices via `<Gather input="dtmf">` (Req 2.3); a wrong/absent key repeats the menu once, then falls to the main menu (Req 2.4, 2.5); a dead-end option plays a "closed in this demo" clip then the main menu (Req 2.6). Keys 2 then 1 → `DEMO_QUEUE_INTRO` + Hold_Track, agent within 75 s of answer (Req 3.1, 3.4). Hold_Track: 30–45 s of Music (`music_v2_5`, instrumental) with one `DEMO_HOLD_MESSAGES[0]` announcement in the Voice partway through (Req 3.2). Simulated_Agent uses `<Gather input="speech" timeout="5" speechTimeout="auto">`, replies ≤2 sentences from the Fast_Model spoken as a Voice clip, says it is a simulated agent of a fictional company if asked, asks for no secrets, offers no sale, and ends after 120 s / "goodbye" / two empty Gathers / Agent_Gather_Limit (6) Gathers with one goodbye line; a model timeout plays a stored "say that again" clip (Req 3.3, 3.5–3.9). The Gather limit bounds Twilio's speech-recognition charge in Worst_Case_Cost.

**Task 3's server and recording script.** Task 3 builds the parts of `apps/server` the Demo_Helpline needs: `config.ts` with only the variables it uses (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `ASSISTANT_PHONE_NUMBER`, `DEMO_HELPLINE_PHONE_NUMBER`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ANTHROPIC_API_KEY`, `PUBLIC_BASE_URL`), the HTTP server for the Demo_Helpline's TwiML webhooks and clips with `X-Twilio-Signature` checks (Req 4.2, 4.4, 4.5), and the voice-URL pointing. Its ≤3 proof calls come from a hand-run `apps/server/scripts/record-demo-call.ts` (not in `spikes/`, never in CI). The script applies the spend gate (Req 12.7, 12.8), then places the call from the Assistant_Line to the Demo_Number with `TimeLimit` 240, `SendDigits` for keys 2 then 1, and a one-way `<Start><Stream>` to a signature-checked recording route on the server. That route writes the inbound μ-law to the git-ignored `apps/server/.recordings/`; the script then writes the timestamped transcript with batch STT. Fixtures are trimmed from that audio, and the untrimmed files are deleted once trimmed. These are not Live_Calls, and the audio holds only our own generated voices (Req 10.11, 11.13). Task 7 builds the engine's own Twilio side (create-call, Listen_Stream, key and clip updates, the media WebSocket) on this server.

**Clips and music.** Live under `apps/server/src/demo-helpline/clips/*.mp3` and `hold.mp3`, generated once by a hand-run `apps/server/scripts/generate-clips.ts` (never in CI). Each clip is keyed by a hash of its text + Voice; an existing file is served and no ElevenLabs request is made (Req 2.8, 2.9). Served over HTTPS under `PUBLIC_BASE_URL`. Size budget: ≤200 KB per clip, hold ≤1 MB, total ≤3 MB.

**Pointing the Demo_Number's voice URL** (Req 2.10–2.12). Exact-match lookup on `DEMO_HELPLINE_PHONE_NUMBER`, re-read immediately before the write, change only that number's voice URL, keep the prior value, and restore it on session/run end. No match → write nothing and stop with an error naming the variable (not its value). Never lists the account's numbers (`safety.md`).

### Menu_Store (`providers/store.ts`)
In-memory map persisted as one `serializeTree` JSON file per key under a git-ignored `data/` dir, reloaded with `loadTree` at startup, so trees survive a restart (Req 9.1). **Demo tree choice: a tree per Anonymous_Id**, keyed `demo-helpline#<anonId>` (real companies key by `companyId`). A first-ever demo caller starts from `emptyTree`, so the engine always works the menu and emits one `menu_heard` per level (Req 9.3); after they reach the queue, their next call finds a trusted keys-only SavedRoute and dials with `SendDigits` (Req 9.4). Because the route's age is the gap between that user's two calls (not the calendar date) and trust `= c·H/(H+age)` with `H = 30 days`, a recent confirmation keeps trust ≥ threshold for every Anonymous_Id on every date through 30 Jan 2027 (Req 9.5). Per-Anonymous keys give isolation for free (Req 9.6).

### Caps, identity, rate limits (`limits/`)
In-memory counters, daily ones reset at 00:00 UTC (Req 10.6); a restart resets them (`tech.md`). A browser with no valid Anonymous_Id gets a new ≥128-bit id in an `HttpOnly; Secure; SameSite=Strict` cookie (Req 10.1). One live call per Anonymous_Id at a time (Req 10.2, safety property 5). A start request that would pass a cap is refused naming the cap and its reset time (Req 10.3); the Off_Switch refuses naming itself (Req 10.4). The Protocol `StartRefusal` type names each cap and the Off_Switch (Req 10.5). Non-demo calls end after `Hold_Cap` on hold with `call_ended` `ended` (Req 10.7). Cost_Lines priced from Twilio usage records once available, labelled estimates until then (Req 10.9). Until deploy, Menu_Trees are JSON files on the Server and counters and Call_Records are in memory; they move to DynamoDB at deploy (Req 1.10). Transcript lines are deleted after `Retention_Period` by a server sweep (Req 10.10); at deploy, DynamoDB TTL replaces the sweep, as `safety.md` requires, and no deployed service runs before then.

### LiveSource (web, task 10)
`apps/web/src/calls/live-source.ts` implements the existing `EventSource` (`start`/`onEvent`/`onConnection`/`join`/`end`) over the App_Socket and the start/token HTTP endpoints, replacing `ReplaySource` (Req 4.9). It reconnects with the last seq (Req 4.8). The four UI additions (keep-page-open line, tab title, alert sound, join-from-browser) go through the Impeccable steps in `ui-design.md` — shape, build, critique and audit, polish — reusing the pwa design's "Table Buzzer" direction; the design doc records this and the task list carries the steps as required tasks (Req 8.10–8.12).

## Chosen values

| Name | Value | Note |
|---|---|---|
| Call_Length_Cap | 240 s | `TimeLimit` always equals it; matches the Real_Call_Run's 240 (Req 12.6) |
| Hold_Cap (non-demo) | 180 s | demo-helpline exempt (Req 10.7) |
| Calls_Per_User_Cap | 20 / day | per Anonymous_Id |
| Per_IP_Cap | 40 / day | |
| Company_Concurrency_Cap | 2 | ≤2 live calls to one company (Req 10.3) |
| Service_Minutes_Cap | 120 min / day | whole service; Off_Switch `ON_HOLD_OFF` |
| Endpoint rate limits | start 5/min·IP, token 10/min·IP, webhooks 60/min (signature-gated) | clear refusal naming the limit |
| Silence_Level | −45 dBFS RMS (PCM16) | per 20 ms frame |
| Segment_Gap | 600 ms | silent-frame hangover; 100 ms pre-roll |
| Max_Segment_Length | 15 s | |
| Model_Timeout | 4000 ms | every model ask, incl. Goal_Label and summary (Req 4.12) |
| Question_Silence | 1000 ms | |
| Confirmation_Wait | 3000 ms | after the Confirmation_Clip ends |
| Confirmation_Limit | 2 | per hold |
| Agent_Gather_Limit | 6 | speech Gathers per call by the Simulated_Agent (Req 3.8) |
| Route_Trust_Threshold | 0.5 | trust `= c·H/(H+age)`, `H` = 30 days |
| Retention_Period | 7 days | ≤30 (Req 10.10) |
| Worst_Case_Cost | $0.57 / call, Twilio only | see below; part of it is an estimate |
| Masked_Number | `*` except last ≤2 digits | every log/event/record |

**Recording_Phrases:** "your call is important to us", "please continue to hold", "calls may be recorded", "all of our agents are busy", "your call may be monitored", "thank you for your patience", "please stay on the line", "the next available agent".

**Worst_Case_Cost (TimeLimit 240 = ≤4 min/leg).** Outbound 4×$0.0140 = $0.056; Listen stream 4×$0.0044 (≥1 min/stream) = $0.0176; browser leg 4×$0.0040 = $0.016; demo inbound leg 4×$0.0085 = $0.034; STT ≤4 min = 4/60 h×$0.22 = $0.015; TTS (live agent clips, uncached) ≈$0.12; model tokens ≈$0.05. Sum ≈$0.31; rounded up to **$0.40** for the spend gate. Prices from the spikes and [US voice pricing](https://www.twilio.com/en-us/voice/pricing/us), [ElevenLabs API pricing](https://elevenlabs.io/pricing/api). The gate counts every not-yet-priced call at Worst_Case_Cost until Twilio prices it (the ring-back spike's flaw); the run's cap is $1.00 over ≤10 calls (Req 12.6, 12.7).

**Cost_Lines** recorded per call: outbound minutes, stream minutes, demo inbound minutes, browser-leg minutes, STT seconds, TTS characters, Haiku in/out tokens, Sonnet in/out tokens — each with its price, Twilio ones as estimates until usage records price them (Req 10.9).

## Data Models

Reused from the packages: `MenuTree`, `CallPath`, `PathStep`, `Action`, `HeardItem`, `SavedRoute`/`NoRoute`, `MapView` (`@on-hold/menu-map`); `CallEvent` (+`CallEventBody`, `Speaker`, `FinalCallStatus`), `StartRequest`, `StartRefusal`, `StartResult`, `Recording`, `DEMO_*` constants (`@on-hold/protocol`). New server types:

```ts
type EngineInput =                       // one input to the pure reducer
  | { kind: 'start'; callId: string; anonId: string; ip: string; req: StartRequest }
  | { kind: 'twilioStatus'; callId: string; status: string }      // initiated|ringing|answered|completed|no-answer|…
  | { kind: 'streamStart' | 'streamStop'; callId: string }
  | { kind: 'frame'; callId: string; pcm16: Int16Array; atMs: number }
  | { kind: 'sttCommitted'; callId: string; text: string; confidence: number }
  | { kind: 'modelAnswer'; callId: string; answer: ModelAnswer }
  | { kind: 'appMessage'; callId: string; message: 'join' | 'end' }  // an Objection arrives as a modelAnswer
  | { kind: 'tick'; nowMs: number };
type Effect =
  | { kind: 'createCall'; to: string; from: string; timeLimit: number; sendDigits?: string }
  | { kind: 'keyUpdate'; callId: string; keys: string } | { kind: 'clipUpdate'; callId: string; clip: ClipName }
  | { kind: 'startStream' | 'stopStream'; callId: string }
  | { kind: 'sttSend'; callId: string; ulaw: string } | { kind: 'sttCommit'; callId: string }
  | { kind: 'askModel'; callId: string; model: 'fast' | 'planning'; purpose: ModelPurpose }
  | { kind: 'dialBrowser'; callId: string; identity: string }
  | { kind: 'emit'; callId: string; body: CallEventBody }
  | { kind: 'setTimer' | 'clearTimer'; callId: string; name: TimerName; ms?: number }
  | { kind: 'merge'; callId: string } | { kind: 'writeRecord'; callId: string };
interface CallState {                     // per callId, the only live-call state
  phase: 'dialling' | 'menu' | 'hold' | 'handover' | 'joined' | 'ended';
  companyId: string; anonId: string; goalLabel: string; activePath: CallPath;
  createdAtMs: number; holdStartedAtMs: number | null;
  noticePlayed: boolean; confirmationsUsed: number; sttOpen: boolean;
  status: CallStatus; costLines: CostLine[]; transcript: { speaker: Speaker; text: string }[];
}
interface CostLine { category: string; quantity: number; unit: string; priceUsd: number; estimate: boolean }
interface CallRecord {                    // stored at end; no number, no audio (Req 10.8, 10.11)
  callId: string; companyId: string; goalLabel: string; reason: string;
  status: FinalCallStatus; holdSeconds: number; transcript: { speaker: Speaker; text: string }[];
  summary: string; costLines: CostLine[]; createdAtMs: number; retentionEndsMs: number;
}
```

The Menu_Store value is a `serializeTree` JSON string keyed `demo-helpline#<anonId>` (demo) or `<companyId>` (real). Daily counters are `Map<string, { count: number; dayUtc: string }>` in memory.

## Error Handling

- **Twilio refusal** on create-call → `call_ended` `cut_off`, log the error code, no further call (Req 5.11). **Bad signature** → 403 / WS close, nothing acted on (Req 4.5). **Missing/malformed env** → refuse to start, print the variable name only (Req 4.3).
- **Model timeout** (Model_Timeout) → Wait_Action during the menu (Req 6.12), `unsure` during hold (Req 7.9), a built-from-Call_Path summary at end (Req 4.12), the "say that again" clip for the agent (Req 3.9).
- **Merge Path_Error** → log reason + step index, continue the call (Req 6.11). **Demo number not found** by exact match → write nothing, stop with an error naming `DEMO_HELPLINE_PHONE_NUMBER` (Req 2.12).
- **Join failure** (window passes, unanswered, declined, failed) → Apology, end, `missed` (Req 8.9). **Cap/Off_Switch** → refusal naming the cap/switch and reset time, no call (Req 10.3, 10.4). Errors and logs mask every number to its last ≤2 digits.

## Testing Strategy

Dual approach: fast-check **properties** for the universal invariants below (≥100 runs each, real engine, only `providers/` faked), and **example/replay tests** for concrete timelines and the demo menu. The Replay_Runner and the properties run in CI with no keys and no network.

### Tests

**Six Safety_Properties** (fast-check, ≥100 runs, real engine, only `providers/` faked; generators produce random `EngineInput` sequences: start requests, frames of silence/speech, STT texts, model answers, status events, clock ticks, joins, Objection answers). Files are `apps/server/test/*.property.test.ts`. Shrunk counterexamples saved under `apps/server/test/regressions/` (Req 11.8).

1. **A number off the allow-list is never dialled** — every create-call `To` is the Allow_List number for its Company_Id looked up at send time, every `From` is the Assistant_Line, no other number dialled (Req 11.2). Generator: random company ids incl. off-list.
2. **Notice before connect** — no Browser_Leg rung or bridged before the Notice finished on that call (Req 11.3).
3. **Nothing is transcribed after the user joins** — no frame reaches STT after `user_joined` or an Objection (Req 11.4).
4. **No call outlives its cap** — every `TimeLimit ≤ Call_Length_Cap`; no call live past Call_Length_Cap from its create-call; no non-demo call live past Hold_Cap on hold (Req 11.5).
5. **A user never has two live calls** — never two live calls for one Anonymous_Id, never more than Company_Concurrency_Cap for one company (Req 11.6).
6. **No full phone number in a log** — no log line, Call_Event, App_Socket message or Call_Record holds a number except as a Masked_Number (Req 11.7).

**Example tests:** Silence_Gate on Fixture_Clips and on frames just above and below Silence_Level (a frame is silent exactly when its RMS dBFS is below −45; silence → no Segment) (Req 7.1, 7.2); Recording_Or_Person_Check on Fixture_Clips (announcement → `recording`, music → no `person`, agent greeting → `person` after step 4) (Req 11.9); Join_Window expiry → Apology, end, `missed` (Req 11.10); a Clip already stored for its text and Voice is served with no ElevenLabs request (fake counts zero calls) (Req 2.9).

**Replay_Runner** replays every `apps/server/test/fixtures/calls/<name>/` (`audio.ulaw` + `events.jsonl` + `README.md`, <1 MB/file, demo-only, no number, no key) through the real engine with `providers/` fakes, no keys, no network, on every CI run; it fails naming the fixture and Segment if a wrong key is pressed, a person is missed, or a Segment is labelled `person` before the agent greeting (Req 11.11–11.13). The runner is built in task 5; fixtures are recorded in task 3 (≤3 real demo calls).

## Correctness Properties

*A property is a behaviour that should hold across all valid executions of the system.* These are the six Safety_Properties of Requirement 11, and no others. Each is checked with fast-check (≥100 runs) against the real Call_Engine with only `providers/` faked; tag format **Feature: call-engine, Property N: …**.

### Property 1: A number off the allow-list is never dialled
For any sequence of Engine_Inputs, every create-call request's `To` equals the Allow_List number for its Company_Id looked up at the moment of sending, every request's `From` is the Assistant_Line, and the Call_Engine sends a create-call to no other number.
**Validates: Requirements 5.5, 5.6, 11.2**

### Property 2: The Notice always plays before the user is connected
For any sequence that reaches a person, no Browser_Leg is rung or bridged on a Live_Call before that call's Notice has finished playing.
**Validates: Requirements 8.1, 8.2, 11.3**

### Property 3: Nothing is transcribed after the user joins
For any sequence, no Frame is sent to STT for a Live_Call after that call's `user_joined` or after an Objection on it.
**Validates: Requirements 8.3, 8.8, 11.4**

### Property 4: No call outlives its cap
For any sequence, every create-call request sets `TimeLimit` no greater than the Call_Length_Cap, no Live_Call remains live in the engine's state once the Call_Length_Cap has passed since its create-call request, and no Live_Call to a Company_Id other than `demo-helpline` remains live once it has been on hold for the Hold_Cap.
**Validates: Requirements 5.6, 10.7, 11.5**

### Property 5: A user never has two live calls
For any sequence, at no reducer step does one Anonymous_Id hold more than one Live_Call, nor one Company_Id more than the Company_Concurrency_Cap.
**Validates: Requirements 10.2, 10.3, 11.6**

### Property 6: No full phone number in a log
For any sequence, no log line, Call_Event, App_Socket message or Call_Record holds a phone number other than as a Masked_Number.
**Validates: Requirements 4.10, 10.8, 11.7**

Added 1 Dec 2026 with take over and hand back: Property 2 lets a take-over's ring go without a Notice (no person has answered; it is accepted only from the menu or the hold) and asks for the Notice again after a hand-back; Property 3 also forbids a Frame to STT from the take-over until the call listens again; Property 4 ends the hold at `user_took_over`. Property 9 (`safety.property.test.ts`, "While the user has the line, On Hold leaves it alone"): in `taking_over`, `taken_over` and `handing_back` no key, clip, STT Frame, Listen in audio or model ask (but the summary) goes out; nothing is merged after a take-over; a call is taken over at most `TAKE_OVER_LIMIT` times; and only the caller's own Anonymous_Id can take over or hand back.

## Kiro guards (Req 12)

- **Safety_Reviewer** — `.kiro/agents/safety-reviewer.md`, YAML front matter `tools: ["read","web"]`, `permissions.rules` allowing `fs_read` only (no `fs_write`, no `shell`), body prompt: check a given diff against each rule in `safety.md` and return a pass or findings that each name the rule, file and line (Req 12.1). Read-only by construction.
- **Commit_Guard** — `.kiro/hooks/commit-guard.json`, `PreToolUse`, matcher `shell` (tool `execute_bash`), runs `commit-guard.sh`. The script reads the command on stdin; if it runs `git commit`, it scans staged files and exits 2 (stderr to the agent, one line naming the file, not the matched value) when a staged file is a `.env`, holds an unmasked phone number (reusing `scripts/check-phone-numbers.ts`), or holds an API-key/token-shaped value; else exit 0 (Req 12.2).
- **Replay_Hook** — `.kiro/hooks/replay-on-save.json`, `PostFileSave`, matcher `(^|/)apps/server/(src|test/fixtures)/`, runs the Replay_Runner and writes the result to a log file (Req 12.3). House style follows the existing `design-check.json` hook.
- **Stop_Gate** — `.kiro/hooks/replay-stop.json`, `Stop`, runs `replay-stop.sh`: if files under `apps/server/` changed this session, run the Replay_Runner and the Safety_Properties and, on any failure, block with `{"decision":"block","reason":<failing test names>}` on stdout (Req 12.4). A counter keyed by `session_id` in `${TMPDIR}` allows the next stop after two blocks in a row (Req 12.5), mirroring `design-check-stop.sh`.
- **Real_Call_Run** — a hand-run script, ≤10 calls each `TimeLimit` 240 from the Assistant_Line to the Demo_Number plus its Browser_Leg, no auto-retry (Req 12.6). Before each call it reads the run's Twilio usage records, counts each not-yet-priced call at Worst_Case_Cost, and places the call only if the total is ≤$1.00 (Req 12.7). Each call is logged in `docs/runs.md` (date, target, attempt, result, measured cost, no number) (Req 12.8); at least one call works the menu, reaches the Simulated_Agent and is joined from the browser, recorded as successes out of attempts (Req 12.9); the held-minute cost is measured from the calls' hold-time Cost_Lines with the hold seconds it was measured over, estimates labelled (Req 12.10).

## Task map

Real-call budget: task 3 ≤3 calls, tasks 7, 8, 9 one each, task 11 the rest (2–4); total ≤10, stop at $1.00. Every engine task from task 6 on finishes behind the Stop_Gate, and from task 7 on each commit follows a Safety_Reviewer pass on the task's diff.

| Task | Scope | Requirements | Design sections |
|---|---|---|---|
| 1 | Steering: settle how keys are pressed and how the user joins in `tech.md`; `DEMO_NOTICE`; `.env.example` names. Commit "Settle how keys are pressed and how the user joins" | 1 | Overview, Facts checked, Config |
| 2 | Safety_Reviewer agent and Commit_Guard hook, proven with a planted break, scratch files removed | 12.1, 12.2 | Kiro guards |
| 3 | Demo_Helpline menu, clips, music with announcement, Simulated_Agent, voice-URL pointing; ≤3 calls with a timestamped transcript; transcripts and timings saved as fixtures under `packages/protocol`, no numbers | 2, 3, 11.13 | Demo_Helpline, Clips and music, Pointing the voice URL |
| 4 | Pure reducer, state and events: allow-list lookup, caps and one live call per user, notice before ring, no frames after join, `TimeLimit`/Call_Length_Cap, masking; the six Safety_Properties | 4.10, 11.1–11.8 | Call_Engine reducer, Data Models, Correctness Properties |
| 5 | Audio path (μ-law, Silence_Gate, Segments) with example tests on Fixture_Clips; Replay_Runner faster than real time, in CI with no keys | 7.1–7.4, 11.9–11.12 | Silence_Gate and segmentation, Tests |
| 6 | Replay_Hook (PostFileSave) and Stop_Gate, proven with a planted wrong key choice, then reverted | 12.3–12.5 | Kiro guards |
| 7 | Twilio side: placing the call, Listen_Stream, `<Play digits>`, `SendDigits` for a saved route, signature checks, one server process, config (**one call**) | 4.1–4.5, 5 | Config, Providers, Signature validation, Placing a call, SendDigits pattern |
| 8 | STT, key choice, recording-or-person decision, each Path_Step merged (**one call**) | 6, 7.5–7.17, 9.1–9.2, 11.9 | Working the menu, Recording-or-person, Menu_Store |
| 9 | Person-answered path: Notice, alert, browser join, stream stopped, Apology on time-out; summary, Call_Record and Cost_Lines (**one call**) | 4.11–4.12, 8.1–8.9, 10.8–10.11 | Hand_Over, End, Cost_Lines |
| 10 | App on the live App_Socket in place of replay, "Call again" on the saved route, caps and identity on HTTP; UI through Impeccable shape, build, critique and audit, polish | 4.6–4.9, 8.10–8.12, 9.3–9.6, 10.1–10.7 | LiveSource, Menu_Store, Caps/identity/rate limits |
| 11 | Checkpoint (2–4 calls): `cloudflared` quick tunnel, Try it on a phone, menu, hold, agent, browser join; second call on the saved route; calls and cost in `docs/runs.md`; measured held-minute cost | 12.6–12.10 | Real_Call_Run, Worst_Case_Cost |
