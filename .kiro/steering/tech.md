---
inclusion: always
---
# Tech

## Rules
- **Kiro is the build tool only.** The running app never calls Kiro. Runtime services: Twilio, ElevenLabs, the Anthropic API (our own key) and AWS.
- Keys live server-side only: `.env` locally, AWS Secrets Manager in the deployed task. Never committed, logged or sent to the browser. Validate `X-Twilio-Signature` on every Twilio webhook and stream.
- Check model IDs, SDK versions and API shapes against current docs before relying on them, and link the docs in the design.

## Stack
- TypeScript throughout. Node.js 24 LTS, pnpm workspaces, Vitest, fast-check.
- Server: one long-running Node process serving HTTP, Twilio webhooks, Twilio media WebSockets and the app WebSocket.
- Web: installable PWA in React and Vite. React Flow draws the menu map. Live updates over WebSocket. Web Push (VAPID) when a person answers.
- Storage: DynamoDB (menu trees, users, call records, daily usage counters).
- AWS region: `us-east-1` (N. Virginia), because the helplines we call are in the US and Twilio handles their calls in its default region, US1, in the eastern US; a server next to US1 keeps the audio round trip short. [regions]
- Hosting: one always-on Fargate task behind an Application Load Balancer, defined with AWS CDK. Serverless functions can't hold a call's WebSocket for an hour.

## Call pipeline
1. The server creates the outbound call from the assistant's number with Twilio's REST API, setting `TimeLimit` as a hard backstop on call length. [call]
2. Twilio sends the call audio (8 kHz μ-law) over a Media Stream. [streams]
3. A free, local audio check on the server labels audio as silence, music or speech. Only speech goes to ElevenLabs realtime speech-to-text (`scribe_v3_live`, which accepts `ulaw_8000`, so no transcoding). [stt]
4. Claude Haiku 5.5 (`claude-haiku-5-5`) makes the fast choices during a call: which key, is this a person. Claude Sonnet 5.5 (`claude-sonnet-5-5`) plans the route before dialling and writes the end-of-call summary. [models]
5. ElevenLabs text-to-speech (`ulaw_8000` output, a premade voice chosen by its ID in config, never "the first voice in the account") speaks only when a menu demands speech, plus the notice and apology required by `safety.md`. [tts]
6. When a person answers: web push plus on-page alert, then the user joins (open decision 2).
- The menu map is `packages/menu-map`: a pure library with no I/O. The server merges each call's path into the stored tree and reads the tree to plan the next call.

## Known limits (checked 22 Nov 2026)
- A bidirectional stream (`<Connect><Stream>`) reports key presses only inbound, from Twilio to us. Sending a key press on the stream is not supported. It carries only the inbound track, and a call can have one at a time. [streams]
- A bidirectional stream stops only when the call ends or the call's TwiML is replaced by a call update, so replacing TwiML ends `<Connect><Stream>`. [twiml]
- ConversationRelay has a `sendDigits` message (characters `0-9`, `w`, `#`, `*`). It brings its own speech recognition, which would change step 3. [relay]
- India: calls to Indian numbers only from non-Indian numbers; Indian toll-free numbers unreachable; voice one-time codes may be blocked. So helplines called are outside India, an Indian user's mobile is rung from our US number, and no code is ever spoken. [india]
- Load balancer idle timeout defaults to 60 s (max 4000 s). Set it above the call cap and keep sockets busy. [alb]
- One task means a deploy drops calls in flight. Drain active calls before deploying.
- Twilio refuses calls to +1 numbers from this account (error 21216) until it approves a **business** profile. Accounts created outside the US and Canada need one, and Support can't lift the block. Inbound calls, and calls to numbers outside +1, are not affected. Until approval, no session places an outbound call to a +1 number, and that includes our own demo helpline. [e21216] [us-calling]
- A Twilio SIP domain can't stand in for a phone number: dialling a `.sip.twilio.com` address is refused unless a SIP phone is registered on it (error 13255). [e13255]

## Open decisions (a later session settles each with a measured test; do not pick one now)
1. **How the assistant presses a key during a streamed call.** Candidates to measure: ConversationRelay `sendDigits`; a call update with `<Play digits>` followed by a new `<Connect><Stream>` (measure the gap in audio); a one-way `<Start><Stream>` for listening plus TwiML updates for keys and speech; key tones sent as audio on the stream; `SendDigits` when the call is created, which fires only on connect, so it can't react to a menu but may play a **saved route** the menu map already knows. [call]
   - ConversationRelay needs onboarding and acceptance of Twilio's AI/ML features addendum in the console first, and it adds $0.07 a minute to every minute of the call, hold included. Test it only if the other candidates fail. [relay-twiml] [pricing]
2. **How the user joins:** we ring their verified phone and bridge them in, they join from the browser, or both.

## Cost and caps
- A hold can last an hour, so a held minute must stay cheap: no hold music to speech-to-text, model calls only on new speech segments.
- Cost per held minute: **not measured yet.** Measure it on a real demo-helpline call (Twilio minutes, speech-to-text seconds, tokens, Fargate share), record it in `docs/runs.md`, and quote only that figure.
- Caps (values set in the `call-engine` spec): call length, calls per user per day, minutes for the whole service per day, a rate limit on every endpoint, and a clear message when a cap is hit. Daily counters live in DynamoDB so a restart doesn't reset them.
- If replies feel slow, the fallback is a realtime speech model from another provider. Note it; don't build it.

[call]: https://www.twilio.com/docs/voice/api/call-resource
[streams]: https://www.twilio.com/docs/voice/media-streams
[twiml]: https://www.twilio.com/docs/voice/twiml/stream
[relay]: https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
[relay-twiml]: https://www.twilio.com/docs/voice/twiml/connect/conversationrelay
[pricing]: https://www.twilio.com/en-us/voice/pricing/us
[e21216]: https://www.twilio.com/docs/api/errors/21216
[us-calling]: https://help.twilio.com/articles/42720101060379
[e13255]: https://www.twilio.com/docs/api/errors/13255
[india]: https://www.twilio.com/en-us/guidelines/in/voice
[stt]: https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
[tts]: https://elevenlabs.io/docs/api-reference/text-to-speech/stream
[models]: https://platform.claude.com/docs/en/about-claude/models/overview
[regions]: https://www.twilio.com/docs/global-infrastructure/understanding-twilio-regions
[alb]: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html
